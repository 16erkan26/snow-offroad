// Dünya fonksiyonu: (x, z) -> kar yüzeyi yüksekliği, buz, kar kalınlığı.
// Durum tutmaz (yalnızca önbellek); sonsuz arazi bu fonksiyonun örneklenmesidir.
// Three.js'e bağımlı değildir.
import { createNoise2D, smoothstep, lerp, clamp, len2 } from '../core/math.js';
import { trailX, trailDX, trailFrame } from './path.js';
import { region, blendAt, REGION } from './regions.js';
import { roadOffset, roadFrame } from './roads.js';

const PADS = new Set(['cabin', 'chapel', 'tower', 'alpine', 'ruin']); // altı düzleştirilen yapılar
const KEYS = ['floor', 'wallW', 'wallL', 'wallR', 'hill', 'pillow'];
export const DECK_DROP = 0.86;     // köprü tabliyesi kar yüzeyinin bu kadar altında: teker seviyesi değişmez

/** Uçurum, şelaleye doğru ileri kıvrılır: şelale köprüye yaklaşırken görünür. q: şelale yönünde yan uzaklık. */
export const chasmShift = (q) => 0.95 * clamp(q - 12, 0, 50);

export class World {
  constructor(seed) {
    this.seed = seed;
    this.n1 = createNoise2D(seed); this.n2 = createNoise2D(seed + 7);
    this.rows = new Map();
    this.sites = new Map();
    this._o = { h: 0, ice: 0, iceD: 99, snow: 1 }; this._r2 = {};
  }

  /** Yerlerin yalnızca bölge planına bağlı ham yol yüksekliği. */
  _rawP(z) {
    const n = this.n1;
    let e = 0;
    { const [a, b, w] = blendAt(z, 280); e = lerp(a.t.elev, b.t.elev, w); }
    return 21 * n(z / 560, 0.5) + 7 * n(z / 185 + 50, 3.5) + e;
  }

  /** Bölgenin yerleri: dünya çerçevesi ve su/tabliye seviyeleri eklenmiş. */
  regionSites(k) {
    let l = this.sites.get(k);
    if (l) return l;
    l = region(k).sites.map((s) => {
      const f = s.road ? roadFrame(s.road, s.z) : trailFrame(s.z), base = s.road ? this._roadP(s.road, s.z, this._rawP(s.z), region(k).t.hill) : this._rawP(s.z), q = { ...f, ...s, z: s.z, base, x: f.x + f.lx * s.o, zz: s.z + f.lz * s.o };
      if (s.kind === 'stream') Object.assign(q, { flat: s.half + 8, fade: 40, water: base - s.D, reach: 60 });
      else if (s.kind === 'chasm') Object.assign(q, { flat: s.half + 10, fade: 60, water: base - s.D, reach: 150 });
      else if (s.kind === 'cross') Object.assign(q, { flat: s.along + 10, fade: 90, water: base - 0.35, reach: s.along + 60 });
      else if (s.kind === 'tunnel') Object.assign(q, s.road ? { reach: s.half + 50 } : { flat: s.half + 4, fade: 40, reach: s.half + 40 });
      else if (s.kind === 'glaze') Object.assign(q, { reach: s.half + 14 });
      else if (s.kind === 'lake') Object.assign(q, { flat: 20, fade: 70, water: base - 2.4, reach: s.along + 60 });
      else if (s.kind === 'fall') Object.assign(q, { flat: 8, fade: 40, reach: 60, water: base - 0.2, half: 26, along: 44, across: 25, K: s.fall === 'big' ? 1.6 : 1.35, T: region(k).t.floor + 3 });
      else if (s.kind === 'pool') Object.assign(q, { reach: s.r + 14 });
      else if (PADS.has(s.kind)) Object.assign(q, { reach: s.road ? 40 : 24 });
      else q.reach = 0;
      if (q.flat) q.reach = Math.max(q.reach, q.flat + q.fade);
      if (q.half && (s.kind === 'stream' || s.kind === 'chasm')) q.deck = this._deck(q);
      return q;
    });
    const icy = k ? this._icy(k, l) : null; if (icy) l.push(icy);
    this.sites.set(k, l);
    if (this.sites.size > 40) this.sites.delete(this.sites.keys().next().value);
    return l;
  }

  /** Bölgede yol düzgün eğimle tırmanıyorsa bir parçası buz tutar. */
  _icy(k, l) {
    for (let i = 0; i < 40; i++) {
      const z = k * REGION + 130 + ((i * 17 + k * 7) % 40) * 21, g = Math.abs(this._rawP(z + 20) - this._rawP(z - 20)) / 40;
      if (g < 0.06 || g > 0.13 || l.some((s) => Math.abs(s.z - z) < (s.reach || 14) + 34)) continue;
      const f = trailFrame(z), base = this._rawP(z); return { ...f, kind: 'glaze', z, zz: z, o: 0, k, seed: k, base, half: 17, ice: 0.68, reach: 31 };
    }
    return null;
  }

  /** Yan yolun yüksekliği: arazinin yumuşak biçimini izler; gözetleme tepesine tırmanır. P: ana yolun yüksekliği. */
  _roadP(road, z, P, hill) {
    const S = roadOffset(road, z), x = trailX(z) + S * len2(1, trailDX(z));
    return P + hill * (this.n1(x / 230, z / 230) + 0.45 * this.n2(x / 105 + 9, z / 105)) * smoothstep(10, 120, Math.abs(S)) + road.rise * smoothstep(road.O * 0.35, road.O, Math.abs(S));
  }

  /** En yakın yan yola dik uzaklık (yoksa 1e9). */
  sideOffset(x, z) { const r = this.row2(z); return r.road ? ((x - r.X) * r.c - r.S) * r.sc : 1e9; }
  /** Kesirli z için hafif satır bilgisi (yalnızca yan yol). */
  row2(z) {
    const road = region(Math.floor(z / REGION)).road, o = this._r2;
    if (!road || z <= road.a || z >= road.b) { o.road = null; return o; }
    const d = (roadOffset(road, z + 1) - roadOffset(road, z - 1)) / 2; o.road = road; o.X = trailX(z); o.c = 1 / len2(1, trailDX(z)); o.S = roadOffset(road, z); o.sc = 1 / len2(1, d); return o;
  }

  _deck(s) {
    const hang = s.kind === 'chasm', wood = s.style === 'wood', y0 = s.base - DECK_DROP;
    return { x: s.x, z: s.zz, fx: s.fx, fz: s.fz, lx: s.lx, lz: s.lz, half: s.half, wood: hang || wood, hw: hang ? 2.9 : wood ? 3.3 : 4.6, y0,
      y: (u) => { const t = Math.min(1, Math.abs(u) / s.half); return y0 + (hang ? -1.5 : wood ? 0.15 : 0.5) * (1 - t * t) * (1 - t * t); } };
  }

  /** z çevresindeki yerler (komşu bölgeler dahil). */
  near(z, pad = 0) {
    const k = Math.floor(z / REGION), out = [];
    for (let q = k - 1; q <= k + 1; q++) for (const s of this.regionSites(q)) if (Math.abs(z - s.z) < s.reach + pad) out.push(s);
    return out;
  }

  /** Yol yüzeyinin yüksekliği. */
  trailY(z) { return this.row(z).P; }

  row(z) {
    let r = this.rows.get(z);
    if (r) return r;
    const [a, b, w] = blendAt(z);
    r = { X: trailX(z), c: 1 / len2(1, trailDX(z)), sites: this.near(z, 12) };
    for (const q of KEYS) r[q] = lerp(a.t[q], b.t[q], w);
    let P = this._rawP(z) + 0.45 * this.n2(z / 27, 8.5);
    for (const s of r.sites) if (s.flat) P = lerp(s.base, P, smoothstep(s.flat, s.flat + s.fade, Math.abs(z - s.z)));
    r.P = P;
    const road = this.row2(z).road;
    if (road) {
      r.road = road; r.S = this._r2.S; r.sc = this._r2.sc; let Q = this._roadP(road, z, P, r.hill);
      for (const s of r.sites) if (s.cave) Q = lerp(s.base, Q, smoothstep(s.half + 4, s.half + 46, Math.abs(z - s.z)));
      r.P2 = Q;
    }
    r.canyon = Math.max(0, 1 - (r.floor - 25) / 60); // dar bölgelerde duvarlar basamaklı kayalık
    this.rows.set(z, r);
    if (this.rows.size > 700) { let n = 200; for (const k of this.rows.keys()) { this.rows.delete(k); if (!--n) break; } }
    return r;
  }

  /** out: {h, ice 0|1, iceD (buza uzaklık), snow (kar kalınlığı çarpanı)} */
  sample(x, z, out = this._o) {
    const r = this.row(z), n1 = this.n1, n2 = this.n2, o = (x - r.X) * r.c, t = Math.abs(o);
    const m = n2(x / 21, z / 21 + 11);
    const pillow = 2.4 * n1(x / 72 + 40, z / 72) + 1.9 * m * Math.abs(m) + 1.1 * Math.abs(m) + 0.5 * n1(x / 12, z / 12 + 70);
    let h = r.P + r.hill * (n1(x / 230, z / 230) + 0.45 * n2(x / 105 + 9, z / 105)) * smoothstep(10, 120, t) + pillow * r.pillow;
    const t2 = r.road ? Math.abs(o - r.S) * r.sc : 1e9;
    if (r.road && r.road.rise) h += r.road.rise * smoothstep(r.road.O * 0.35, r.road.O, Math.abs(r.S)) * Math.exp(-((t2 / 62) ** 2)) * smoothstep(12, 60, t);
    // Vadi yamaçları
    const wob = r.canyon ? 7 * n2(x / 60, z / 48) : 26 * n2(x / 170, z / 170 + 5), fl = Math.max(14, r.floor + wob);
    const w = clamp((t - fl) / r.wallW, 0, 1), H = o > 0 ? r.wallL : r.wallR;
    if (w > 0) {
      let k = w * w * (3 - 2 * w);
      if (r.canyon > 0.4) { const s = k * 3.0, f = s - Math.floor(s); k = lerp(k, (Math.floor(s) + smoothstep(0.15, 0.75, f)) / 3.0, 0.65); } // kaya basamakları
      h += H * k * (1 + 0.28 * n1(x / 85 + 3, z / 85));
    }
    // Uzak sıradağlar
    const e = clamp((t - 300) / 420, 0, 1);
    if (e > 0) h += e * e * (100 + 65 * n2(x / 130, z / 130 + 5)) + e * 22 * Math.abs(n1(x / 46, z / 46));

    let ice = 99, fixed = 0, snow = 1, glaze = 0;
    for (const s of r.sites) {
      if (!s.reach) continue;
      const dx = x - s.x, dz = z - s.zz, u = dx * s.fx + dz * s.fz, v = dx * s.lx + dz * s.lz;
      if (s.kind === 'stream') {
        // Dere yatağı: köprü altında düz, uzakta kıvrılır
        const bend = 11 * Math.sin(v / 34 + s.seed) * smoothstep(16, 60, Math.abs(v)), d = Math.abs(u + bend) - s.G * (1 + 0.15 * Math.sin(v / 9));
        if (d < 13 && Math.abs(v) < 330) {
          const end = smoothstep(250, 330, Math.abs(v)), bank = s.water + 0.3;
          h = lerp(lerp(bank, Math.max(h, bank), smoothstep(0, 5.4, d)), h, end);
          if (d < 0 && end < 0.3) h = s.water; if (end < 0.3) ice = Math.min(ice, d);
          if (d < 5.4) fixed = 1;
          // Köprü başı: kar tabliyenin ucuna dek düz gelir, sonra tabliyenin altına iner
          if (Math.abs(v) < 6.5) { const a = Math.abs(u); fixed = 1; if (a >= s.half - 1.6) h = s.base; else h = Math.min(h, s.base - 1.35); }
        }
      } else if (s.kind === 'chasm') {
        const q = v * s.side, d = Math.abs(u - chasmShift(q) + 5 * n1(v / 40, s.seed % 97) * smoothstep(14, 30, Math.abs(v)) * (1 - smoothstep(34, 48, q))) - s.G;
        const close = Math.max(smoothstep(60, 66, q), smoothstep(230, 300, -q));
        if (d < 1 && close < 1) {
          const wall = smoothstep(0, -8, d), D = s.D * wall * (1 - close);
          h = Math.max(h - D, s.water + 0.2); fixed = 1;
          if (d < -9 && close < 0.1) { h = s.water; ice = Math.min(ice, d + 9); }
          snow = Math.min(snow, 1 - wall * 0.8);
        }
        // Tabliyenin altında kenar taşı yükselmez: köprüye çıkış düz olur
        if (Math.abs(v) < 6.5 && Math.abs(u) < s.half + 2) { h = Math.abs(u) >= s.half - 1.6 ? s.base : Math.min(h, s.base - 1.35); fixed = 1; }
        // Şelaleyi besleyen dere
        if (q > 62 && q < 190) { const c = Math.abs(u - chasmShift(q) + 6 * Math.sin((q - 66) / 23) * smoothstep(66, 90, q)) - 4.2; if (c < 6) { h = lerp(s.base - 1.1, h, smoothstep(0, 6, c)); if (c < 0) { h = s.base - 1.3; ice = Math.min(ice, c); } fixed = 1; } }
      } else if (s.kind === 'cross') {
        const d = (len2(u / s.along, v / s.across) - 1) * s.across + 7 * n2(x / 40, z / 40);
        if (d < 40) {
          h = lerp(s.water + 0.35, Math.max(h, s.water + 0.35), smoothstep(0, 40, d));
          if (d < 0) { h = s.water; fixed = 1; if (t > 4.6) ice = Math.min(ice, d); else { h += 0.28 * smoothstep(4.6, 3.4, t); snow = 0.27; } }
        }
      } else if (s.kind === 'lake') {
        const q = v * s.side, wb = 2.2 * Math.sin(u * 0.13 + 1) + 1.4 * Math.sin(q * 0.21 + u * 0.07);
        const d = Math.max((len2(u / s.along, v / s.across) - 1) * s.across + wb, 12 - t);
        if (d < 26) { const bank = s.water + 0.5 + 0.05 * Math.max(0, d); h = lerp(bank, Math.max(h, bank), smoothstep(2, 26, d)); }
        if (d < 0) { h = s.water; ice = Math.min(ice, d); }
        this._cliff(s, u, q - s.across * Math.sqrt(Math.max(0, 1 - (u / s.along) ** 2)), q > 0, h, out); h = out.h; if (out.ice) fixed = 1;
      } else if (s.kind === 'fall') {
        // Buz şelalesinin arkasındaki kaya seti: hazır modelin biçimine oyulur
        const K = s.K, a = Math.abs(u) / K; if (a > s.half) continue;
        const q = v * s.side, e = (q - s.T) / K + s.across * (1 - Math.sqrt(1 - (a / s.along) ** 2)), side = 1 - smoothstep(s.half * 0.6, s.half, a);
        if (q > 9 && e < 30) h = lerp(h, lerp(s.water + (s.H * smoothstep(1.5, 6, e) + 0.2 * smoothstep(1, 0, e)) * K, Math.max(h, s.water + s.H * K), smoothstep(8, 26, e)), side * smoothstep(9, 14, q));
      } else if (s.kind === 'pool') {
        const d = len2(dx, dz) - s.r;
        if (d < 7) { const y = s.y ?? (s.y = r.P * 0 + this._padY(s)); h = d < 0 ? y - 0.75 * smoothstep(0, -1.6, d) : lerp(y + 0.05, h, smoothstep(0, 7, d)); if (d < 1.5) { snow = 0.1; fixed = 1; } }
      } else if (PADS.has(s.kind)) {
        const d = len2(dx, dz);
        if (d < 18) h = lerp(s.y ?? (s.y = this._padY(s)), h, smoothstep(6, 18, d));
      } else if (s.kind === 'tunnel') {
        // Tünelin iki yanında buz sırtı yükselir
        const e = s.road ? Math.abs(v) : t, k = (1 - smoothstep(s.half - 4, s.half + 22, Math.abs(u))) * smoothstep(8.5, 17, e) * (1 - smoothstep(30, s.road ? 60 : 75, e));
        h += 9.5 * k;
      } else if (s.kind === 'glaze') {
        const e = s.road ? t2 : t; if (e < 5 && Math.abs(u) < s.half) { glaze = s.ice * smoothstep(5, 4.2, e); snow = 0.3; }
      }
    }
    // Yol: yumuşak omuz. Dere ve uçurumda yol yoktur; oradan tabliye geçer.
    if (t < 34 && !fixed) {
      const k = 1 - smoothstep(5.6, Math.min(34, r.floor + 4), t);
      h = lerp(h, r.P, k);
    }
    if (t2 < 20 && !fixed) h = lerp(h, r.P2, (1 - smoothstep(4.6, 20, t2)) * (t < 34 ? smoothstep(3, 9, t) : 1));
    out.h = h; out.iceD = ice; out.ice = ice < 0 ? 1 : glaze; out.snow = snow;
    return out;
  }

  /** Şelalenin döküldüğü kaya seti. v: kıyıdan içeri uzaklık. */
  _cliff(s, u, v, inside, h, out) {
    out.h = h; out.ice = 0;
    if (!inside) return;
    const w = 1 - smoothstep(s.half * 0.6, s.half, Math.abs(u));
    if (w > 0 && v > 0 && v < 75) {
      const k = smoothstep(1.5, 6, v), flat = w * k * (1 - smoothstep(20, 75, v));
      out.h = lerp(h, s.water + s.H, flat); // set üstü düz: hazır şelale modeli tam oturur
    }
  }

  _padY(s) { if (s.road) return this.row(Math.round(s.z / 2) * 2).P2 + 0.25; const r = this.row(s.zz); return r.P + r.hill * 0.35 * this.n1(s.x / 230, s.zz / 230) + 0.7; }

  /** Yakın arazinin 2 m'lik üçgenlerindeki yükseklik (mesh ile birebir). */
  gridY(x, z) {
    const gx = x / 2, gz = z / 2, i = Math.floor(gx), j = Math.floor(gz), fx = gx - i, fz = gz - j, S = (a, b) => this.sample(a * 2, b * 2).h;
    const p = S(i, j), q = S(i + 1, j + 1);
    if (((i + j) & 1) === 0) {
      if (fx > fz) { const b = S(i + 1, j); return p + fx * (b - p) + fz * (q - b); }
      const c = S(i, j + 1); return p + fz * (c - p) + fx * (q - c);
    }
    const b = S(i + 1, j), c = S(i, j + 1);
    return fx + fz < 1 ? p + fx * (b - p) + fz * (c - p) : q + (1 - fx) * (c - q) + (1 - fz) * (b - q);
  }

  /** 0 açık hava, 1 buz tünelinin içi. */
  coverAt(z, x) { let c = 0; for (const s of this.near(z)) if (s.kind === 'tunnel' && !(s.road && !(Math.abs((x - s.x) * s.lx + (z - s.zz) * s.lz) < 13))) c = Math.max(c, 1 - smoothstep(s.half - 7, s.half + 1, Math.abs(z - s.z))); return c; }

  /** z çevresindeki köprü tabliyeleri. */
  decks(z) { return this.near(z, 0).filter((s) => s.deck).map((s) => s.deck); }
}
