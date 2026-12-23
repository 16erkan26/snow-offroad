// Derin kar: el değmemiş yüzeye göre yükseklik farkını (iz, yarma, yığın) tutar.
// Fizik buradan zemin okur, görünüm aynı veriyi ekran kartına yükler. Three.js'e bağımlı değildir.
//
// Aracın çevresindeki 64x64 m'lik pencere, 8 m'lik karolardan oluşan sarmal (toroidal) bir
// dizidir. Pencereden çıkan değişmiş karolar saklanır: izler geri dönünce yerinde durur.
import { SNOW } from '../config.js';
import { clamp, lerp, moveToward, smoothstep, len2 } from '../core/math.js';
import { trailOffset, trailFrame } from '../world/path.js';

const TILE = 64, SLOTS = 8, N = TILE * SLOTS, Q = 8000, MAX_TILES = 1600;

const hash = (a, b) => { const h = Math.imul(a, 374761393) + Math.imul(b, 668265263); return (((h ^ (h >>> 13)) * 1274126177) >>> 0) / 4294967296; };

/** Patikada önceden var olan eski tekerlek izleri (gölgelendirici aynı formülü kullanır). */
export const oldRut = (t) => -0.3 * Math.exp(-(((Math.abs(t) - 0.85) / 0.26) ** 2));

export class SnowField {
  /** world: köprü tabliyeleri ve yol sınırı için (testte boş olabilir). */
  constructor(hf, { trail = true, world = null, type = null } = {}) {
    this.hf = hf;
    this.world = world;
    this.type = type;            // (x, z) -> 0 sert kabuk .. 1 toz kar; verilmezse her yer orta
    this.cover = 0;              // yeni yağan kar örtüsü (0..1)
    this.cold = 0;               // gece ayazı (0..1)
    this.fall = 0;               // şimdiye kadar yağan kar: pencere dışında kalan izleri örter
    this.virgin = 0;             // aracın önü ne kadar el değmemiş (Vehicle yazar)
    this.wind = { x: 0, z: 0 };  // araca etki eden rüzgâr kuvveti (N)
    this.decks = [];             // çevredeki köprü tabliyeleri
    this.refY = 1e9;             // aracın yüksekliği: köprünün altında mı üstünde mi
    this.trail = trail;
    this.res = SNOW.res;
    this.size = N;
    this.data = new Float32Array(N * N);
    this.keys = new Array(SLOTS * SLOTS).fill(null);
    this.dirtyTile = new Uint8Array(SLOTS * SLOTS);
    this.store = new Map();
    this.rows = null;            // görünüm için değişen satır aralığı [min,max] ya da 'all'
    this.lastPose = null;
    this.plow = null;            // küreme aracının açtığı şerit {a, b, o}
    this._n = { x: 0, y: 1, z: 0 };
  }

  /** Noktanın üstündeki tabliye yüksekliği ya da -1e9. */
  deckAt(x, z) {
    for (const d of this.decks) {
      const dx = x - d.x, dz = z - d.z, u = dx * d.fx + dz * d.fz;
      if (Math.abs(u) > d.half || Math.abs(dx * d.lx + dz * d.lz) > d.hw) continue;
      const y = d.y(u);
      if (this.refY > y - 1.2) return y;
    }
    return -1e9;
  }

  /** Ahşap köprünün üstünde mi? (ses için) */
  onWood(x, z) { return this.decks.some((d) => d.wood) && this.deckAt(x, z) > -1e8; }

  /** Görünen yüzey: kar ya da köprü tabliyesi. */
  heightAt(x, z) { return this.decks.length ? Math.max(this.hf.heightAt(x, z), this.deckAt(x, z)) : this.hf.heightAt(x, z); }
  normalAt(x, z, e, o) {
    for (const d of this.decks) { // tabliyede normal yalnızca köprü eğiminden gelir
      const y = this.deckAt(x, z);
      if (y < -1e8 || y < this._snowContact(x, z, 0.9) - 0.02) continue;
      const u = (x - d.x) * d.fx + (z - d.z) * d.fz, g = (d.y(u + 0.4) - d.y(u - 0.4)) / 0.8, l = 1 / len2(g, 1);
      o.x = -d.fx * g * l; o.y = l; o.z = -d.fz * g * l;
      return o;
    }
    return this.hf.normalAt(x, z, e, o);
  }
  depthAt(x, z) {
    if (this.decks.length && this.deckAt(x, z) > this._snowContact(x, z, 0.9)) return 0;
    return this.hf.sample(this.hf.depth, x, z);
  }
  _snowContact(x, z, sink) {
    const d = this.hf.sample(this.hf.depth, x, z);
    return this.hf.heightAt(x, z) - Math.min(d, Math.max(sink * d, -this.offsetAt(x, z)));
  }

  /** Yüzey farkı (m): <0 ezilmiş, >0 yığılmış. Pencere dışı 0. */
  offsetAt(x, z) {
    const i = Math.round(x / this.res), j = Math.round(z / this.res);
    return this.keys[this._slot(i >> 6, j >> 6)] === this._key(i >> 6, j >> 6) ? this.data[(j & (N - 1)) * N + (i & (N - 1))] : 0;
  }

  /** sink kadar batan tekerleğin bastığı sıkışmış kar yüzeyi. */
  contactHeight(x, z, sink) {
    const s = this._snowContact(x, z, sink);
    return this.decks.length ? Math.max(s, this.deckAt(x, z)) : s;
  }

  /** Gövdenin (devrilme, dalma) dayanacağı yarı sıkışmış seviye. */
  hullHeight(x, z, sink = 0.62) {
    const s = this.hf.heightAt(x, z) - this.hf.sample(this.hf.depth, x, z) * sink;
    return this.decks.length ? Math.max(s, this.deckAt(x, z)) : s;
  }

  surfaceAt(x, z, out) {
    const ice = this.decks.length && this.deckAt(x, z) > -1e8 ? 0 : this.hf.sample(this.hf.ice, x, z);
    const packed = SNOW.gripPacked - SNOW.gripFresh * this.cover - SNOW.gripCold * this.cold;
    out.friction = lerp(lerp(packed, lerp(SNOW.gripCrust, SNOW.gripPowder, this.loose(x, z)), this.virgin), SNOW.gripIce, ice);
    out.rolling = 1 + (this.depthAt(x, z) > 0.2 ? 1 : 0);
    return out;
  }

  /** Karın gevşekliği: 0 sert kabuk, 1 toz. Yeni yağan kar her yeri toza yaklaştırır. */
  loose(x, z) { const t = this.type ? this.type(x, z) : 0.5; return t + (1 - t) * 0.7 * this.cover; }

  /** Hava zemini değiştirir: tipi örtü biriktirir (yarım dakikada), açık havada rüzgâr yavaşça sıkıştırır. */
  setWeather(dt, { snow, storm, gust }, night, shelter) {
    const goal = clamp(0.3 * (snow - 0.12) + 0.75 * storm, 0, 1), w = SNOW.gust * storm * (0.35 + 0.65 * gust) * (1 - shelter);
    this.cover = moveToward(this.cover, goal, dt / (goal > this.cover ? 35 : 100));
    this.cold = night; this.fall += dt * Math.max(0, snow - 0.2);
    this.wind.x = w * 0.94; this.wind.z = w * 0.33; // yağan karın savrulduğu yön
  }

  _key(tx, tz) { return tx * 1e7 + tz; }
  _slot(tx, tz) { return (tz & (SLOTS - 1)) * SLOTS + (tx & (SLOTS - 1)); }

  /** Pencereyi araca göre kaydır; giren karoları yükle, çıkanları sakla. */
  focus(x, z) {
    if (this.world) this.decks = this.world.decks(z);
    const cx = Math.round(x / this.res / TILE), cz = Math.round(z / this.res / TILE);
    if (cx === this.cx && cz === this.cz) return;
    this.cx = cx; this.cz = cz;
    for (let tz = cz - 4; tz < cz + 4; tz++) for (let tx = cx - 4; tx < cx + 4; tx++) {
      const s = this._slot(tx, tz), key = this._key(tx, tz);
      if (this.keys[s] === key) continue;
      if (this.dirtyTile[s]) this._save(s);
      this.keys[s] = key;
      this.dirtyTile[s] = 0;
      this._load(tx, tz, key);
      this._mark((tz & (SLOTS - 1)) * TILE, (tz & (SLOTS - 1)) * TILE + TILE - 1);
    }
  }

  _save(s) {
    const t = new Int16Array(TILE * TILE), ox = (s % SLOTS) * TILE, oz = ((s / SLOTS) | 0) * TILE;
    for (let j = 0; j < TILE; j++) for (let i = 0; i < TILE; i++) t[j * TILE + i] = this.data[(oz + j) * N + ox + i] * Q;
    t.fall = this.fall;
    this.store.delete(this.keys[s]);
    this.store.set(this.keys[s], t);
    if (this.store.size > MAX_TILES) this.store.delete(this.store.keys().next().value); // en eski iz silinir
  }

  _load(tx, tz, key) {
    const ox = (tx & (SLOTS - 1)) * TILE, oz = (tz & (SLOTS - 1)) * TILE, t = this.store.get(key), r = this.res, keep = t ? Math.exp((t.fall - this.fall) * 0.005) : 0;
    const mx = (tx + 0.5) * TILE * r, mz = (tz + 0.5) * TILE * r, near = this.trail && Math.abs(trailOffset(mx, mz)) < 12, side = this.trail && !!this.world?.sideOffset && Math.abs(this.world.sideOffset(mx, mz)) < 11;
    const P = this.plow, W = this.world;
    for (let j = 0; j < TILE; j++) {
      // Yola uzaklık satır boyunca doğrusaldır: ilk hücre ve adım yeter
      const z = (tz * TILE + j) * r, x0 = tx * TILE * r, a0 = near || side ? trailOffset(x0, z) : 0, da = near || side ? trailOffset(x0 + 1, z) - a0 : 0, b0 = side ? W.sideOffset(x0, z) : 0, db = side ? W.sideOffset(x0 + 1, z) - b0 : 0, plow = near && P && z > P.a && z < P.b;
      for (let i = 0; i < TILE; i++) {
        let v = 0; const x = x0 + i * r, o = a0 + da * i * r;
        if (near) {
          if (o < 2 && o > -2) v = oldRut(o) * Math.min(1, this.hf.sample(this.hf.depth, x, z) / 0.7);
          if (plow && Math.abs(o - P.o) < 2.9) v = this._plowed(o, x, z, v);
        }
        if (side && !v && (o > 2 || o < -2)) { const q = b0 + db * i * r; if (q < 2 && q > -2) v = oldRut(q) * Math.min(1, this.hf.sample(this.hf.depth, x, z) / 0.7); } // yan yoldan da daha önce biri geçmiş
        if (t) v += (t[j * TILE + i] / Q - v) * keep; // uzaktayken yağan kar izi örter
        this.data[(oz + j) * N + ox + i] = v;
      }
    }
  }

  /** Kürenmiş şeritte yüzey farkı: ortası sıyrılmış, dış kenarında set. */
  _plowed(o, x, z, old) {
    const p = this.plow, d = this.hf.sample(this.hf.depth, x, z), q = (o - p.o) * Math.sign(p.o), k = 1 - smoothstep(1.55, 1.85, Math.abs(q)), cut = -0.72 * d + (hash(Math.round(x / this.res), Math.round(z / this.res)) - 0.5) * 0.03;
    const v = Math.min(old, old + (cut - old) * k); return q > 1.7 && old > -0.3 ? Math.max(v, 0.26 * Math.sin(Math.PI * clamp((q - 1.7) / 1.2, 0, 1)) * Math.min(1, d)) : v;
  }
  /** Küreme aracı z'ye kadar geldi: şerit uzar, penceredeki kar hemen açılır. */
  plowTo(z, dir, o) {
    const p = this.plow, from = dir < 0 ? p.a : p.b; if ((z - from) * dir < 0.25) return;
    if (dir < 0) p.a = z; else p.b = z;
    if (Math.abs(z / this.res / TILE - this.cz) > 5 || Math.abs(z - from) > 4) return;
    const f = trailFrame(z), x = f.x + f.lx * o, c = z + f.lz * o, a = Math.min(z, from), b = Math.max(z, from);
    this._edit(x - 3.4, c - 2.2, x + 3.4, c + 2.2, (cx, cz, old) => { const u = trailOffset(cx, cz); return Math.abs(u - o) > 2.9 || (cz - f.lz * u - a) < -0.15 || (cz - f.lz * u - b) > 0.15 ? old : this._plowed(u, cx, cz, old); });
  }

  /** Yol koridorunun dışına (sıradağların ardına) çıkmayı önler. */
  confine(p, v) {
    if (!this.world) return;
    const o = trailOffset(p.x, p.z);
    if (Math.abs(o) < 430) return;
    const f = trailFrame(p.z), s = Math.sign(o), e = Math.abs(o) - 430, vn = (v.x * f.lx + v.z * f.lz) * s;
    p.x -= f.lx * s * e; p.z -= f.lz * s * e;
    if (vn > 0) { v.x -= f.lx * s * vn; v.z -= f.lz * s * vn; }
  }

  _mark(a, b) {
    if (!this.rows) this.rows = [a, b];
    else { this.rows[0] = Math.min(this.rows[0], a); this.rows[1] = Math.max(this.rows[1], b); }
  }

  /** Dünya dikdörtgenindeki hücreleri gez; fn(x, z, eski) -> yeni değer. */
  _edit(x0, z0, x1, z1, fn) {
    const r = this.res;
    const i0 = Math.floor(x0 / r), i1 = Math.ceil(x1 / r), j0 = Math.floor(z0 / r), j1 = Math.ceil(z1 / r);
    for (let j = j0; j <= j1; j++) {
      let touched = false;
      for (let i = i0; i <= i1; i++) {
        const s = this._slot(i >> 6, j >> 6);
        if (this.keys[s] !== this._key(i >> 6, j >> 6)) continue;
        const k = (j & (N - 1)) * N + (i & (N - 1)), old = this.data[k], v = fn(i * r, j * r, old, i, j);
        if (v !== old) { this.data[k] = v; this.dirtyTile[s] = 1; touched = true; }
      }
      if (touched) this._mark(j & (N - 1), j & (N - 1));
    }
  }

  /**
   * Aracın bıraktığı iz. pose: {x,y,z (tekerlek altı seviyesi), R (3x3), wheels:[{x,z,y,contact}]}
   * Son konumdan bu yana 12 cm aralıklarla ara değerlenir; hız ne olursa olsun iz kesintisizdir.
   */
  stampVehicle(pose, size) {
    const l = this.lastPose, moved = l ? len2(pose.x - l.x, pose.z - l.z) : 99;
    if (moved < 0.01) return;
    const n = moved > 6 ? 1 : Math.max(1, Math.ceil(moved / 0.12));
    for (let s = 1; s <= n; s++) {
      const t = s / n;
      pose.wheels.forEach((w, i) => {
        const o = l && n > 1 ? l.wheels[i] : w;
        if (w.contact) this._wheel(o.x + (w.x - o.x) * t, o.z + (w.z - o.z) * t, o.y + (w.y - o.y) * t);
      });
    }
    this._body(pose, size, Math.min(moved, 1));
    this.lastPose = { x: pose.x, z: pose.z, wheels: pose.wheels.map((w) => ({ x: w.x, z: w.z, y: w.y })) };
  }

  // İz basma her karede binlerce hücre gezer: geri çağrısız, çöp bırakmayan düz döngüler
  _wheel(x, z, y) {
    if (this.depthAt(x, z) < 0.12) return;
    const r = this.res, D = this.data, i0 = Math.floor((x - 0.34) / r), i1 = Math.ceil((x + 0.34) / r), j0 = Math.floor((z - 0.34) / r), j1 = Math.ceil((z + 0.34) / r);
    for (let j = j0; j <= j1; j++) {
      let touched = false;
      for (let i = i0; i <= i1; i++) {
        const s = this._slot(i >> 6, j >> 6); if (this.keys[s] !== this._key(i >> 6, j >> 6)) continue;
        const cx = i * r, cz = j * r, d = len2(cx - x, cz - z); if (d > 0.33) continue;
        const k = (j & (N - 1)) * N + (i & (N - 1)), cut = y - this.hf.heightAt(cx, cz); if (!(cut < D[k])) continue;
        const v = Math.fround(D[k] + (cut - D[k]) * (1 - smoothstep(0.17, 0.33, d))); if (v !== D[k]) { D[k] = v; this.dirtyTile[s] = 1; touched = true; }
      }
      if (touched) this._mark(j & (N - 1), j & (N - 1));
    }
  }

  /** Gövde altı karı yarar; yanlara yumuşak bir set yığılır. */
  _body(p, size, moved) {
    const R = p.R, W = size.halfWidth, L = size.halfLength, up = R[4];
    if (up < 0.6 || this.depthAt(p.x, p.z) < 0.12) return;
    const e = L + 1.2, r = this.res, D = this.data, i0 = Math.floor((p.x - e) / r), i1 = Math.ceil((p.x + e) / r), j0 = Math.floor((p.z - e) / r), j1 = Math.ceil((p.z + e) / r);
    for (let j = j0; j <= j1; j++) {
      let touched = false;
      for (let i = i0; i <= i1; i++) {
        const cx = i * r, cz = j * r, dx = cx - p.x, dz = cz - p.z, lx = R[0] * dx + R[6] * dz, lz = R[2] * dx + R[8] * dz, ax = Math.abs(lx);
        if (ax > W + 0.75 || lz > L + 0.05 || lz < -L) continue;
        const s = this._slot(i >> 6, j >> 6); if (this.keys[s] !== this._key(i >> 6, j >> 6)) continue;
        const k = (j & (N - 1)) * N + (i & (N - 1)), old = D[k]; let v = old;
        if (ax < W) {
          // Gövde alt düzleminin dünya yüksekliği
          const cut = p.y + SNOW.belly / up - (R[1] * dx + R[7] * dz) / up + (hash(i, j) - 0.5) * 0.05 - this.hf.heightAt(cx, cz);
          if (cut < old) v = old + (cut - old) * (1 - smoothstep(W - 0.16, W, ax));
        } else if (lz > 0.4 && old > -0.35) {
          const u = (ax - W) / 0.75, prof = Math.sin(Math.PI * Math.min(1, u * 0.9 + 0.1));
          const cap = SNOW.berm * prof * (0.55 + 0.9 * hash(i >> 2, j >> 2) * 0.6 + 0.2);
          v = Math.max(old, Math.min(cap, old + moved * 0.1 * prof));
        }
        v = Math.fround(v); if (v !== old) { D[k] = v; this.dirtyTile[s] = 1; touched = true; }
      }
      if (touched) this._mark(j & (N - 1), j & (N - 1));
    }
  }

  /** Aracın önündeki karın tazeliği: 1 el değmemiş, 0 açılmış yol. */
  freshness(x, z, fx, fz, half) {
    let s = 0;
    for (const k of [-0.8, 0, 0.8]) {
      const px = x + fx * (half + 0.35) + fz * k, pz = z + fz * (half + 0.35) - fx * k;
      s += clamp(1 + this.offsetAt(px, pz) / 0.42, 0, 1) * clamp(this.depthAt(px, pz) / SNOW.depth, 0, 1);
    }
    return s / 3;
  }
}
