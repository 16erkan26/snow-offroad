// Aracı izleyen sarmal (toroidal) yükseklik penceresi. Karolar dünya fonksiyonundan parça parça
// üretilir; hazır olunca tek seferde yerine konur, böylece ekranda yarım arazi görünmez.
// Three.js'e bağımlı değildir.
import { smoothstep, toHalf } from '../core/math.js';
import { SNOW } from '../config.js';

export class Heightfield {
  /** gen.sample(x, z, out) -> {h, ice, snow}. shade(x0, z0, arr, hf): isteğe bağlı dip gölgesi. */
  constructor(gen, { cell = 2, tile = 64, slots = 8, shade = null } = {}) {
    Object.assign(this, { gen, cell, tile, slots, shadeFn: shade });
    this.n = tile * slots; this.mask = this.n - 1;
    this.size = tile * cell;                 // karo kenarı (m)
    const s = this.n * this.n;
    this.base = new Float32Array(s); this.depth = new Float32Array(s); this.ice = new Float32Array(s);
    this.ground = new Uint16Array(s * 4);    // yarım duyarlık: eğim x, eğim z, buz, dip gölgesi
    this.keys = new Array(slots * slots).fill(null);
    this.range = new Float32Array(slots * slots * 2); // karo başına en alçak/en yüksek
    this.ready = new Map();                  // üretilmiş, henüz yerleşmemiş karolar
    this.job = null;
    this.changed = [];                       // görünümün yükleyeceği karolar
    this.cx = null; this.cz = null;          // pencere merkezi (karo)
  }

  key(tx, tz) { return tx * 1e7 + tz; }
  slot(tx, tz) { const m = this.slots - 1; return (tz & m) * this.slots + (tx & m); }
  _want(cx, cz) {
    const h = this.slots / 2, l = [];
    for (let tz = cz - h; tz < cz + h; tz++) for (let tx = cx - h; tx < cx + h; tx++) if (this.keys[this.slot(tx, tz)] !== this.key(tx, tz)) l.push([tx, tz]);
    return l;
  }

  *_build(tx, tz) {
    const { tile: T, cell: c, gen } = this, W = T + 2, H = new Float32Array(W * W), I = new Float32Array(W * W), S = new Float32Array(W * W), o = {};
    for (let j = 0; j < W; j++) {
      const z = (tz * T + j - 1) * c;
      for (let i = 0; i < W; i++) { gen.sample((tx * T + i - 1) * c, z, o); const k = j * W + i; H[k] = o.h; I[k] = o.ice; S[k] = o.snow; }
      if ((j & 3) === 3) yield;
    }
    const t = { tx, tz, lo: 1e9, hi: -1e9 };
    for (const a of ['base', 'depth', 'ice']) t[a] = new Float32Array(T * T);
    const G = (t.ground = new Uint16Array(T * T * 4)), shade = new Float32Array(T * T);
    this.shadeFn?.(tx * T * c, tz * T * c, shade, this);
    for (let j = 0; j < T; j++) for (let i = 0; i < T; i++) {
      const k = (j + 1) * W + i + 1, q = j * T + i, gx = (H[k + 1] - H[k - 1]) / (2 * c), gz = (H[k + W] - H[k - W]) / (2 * c), ny = 1 / Math.hypot(gx, 1, gz);
      t.base[q] = H[k]; t.ice[q] = I[k];
      G[q * 4] = toHalf(gx); G[q * 4 + 1] = toHalf(gz); G[q * 4 + 2] = toHalf(I[k]); G[q * 4 + 3] = toHalf(Math.min(1, shade[q]));
      t.depth[q] = SNOW.depth * (1 - I[k]) * S[k] * smoothstep(0.62, 0.82, ny);
      t.lo = Math.min(t.lo, H[k]); t.hi = Math.max(t.hi, H[k]);
    }
    return t;
  }

  _commit(cx, cz) {
    const { tile: T, n } = this;
    for (const [tx, tz] of this._want(cx, cz)) {
      const t = this.ready.get(this.key(tx, tz)), s = this.slot(tx, tz), ox = (tx & (this.slots - 1)) * T, oz = (tz & (this.slots - 1)) * T;
      for (const a of ['base', 'depth', 'ice']) for (let j = 0; j < T; j++) this[a].set(t[a].subarray(j * T, j * T + T), (oz + j) * n + ox);
      for (let j = 0; j < T; j++) this.ground.set(t.ground.subarray(j * T * 4, (j + 1) * T * 4), ((oz + j) * n + ox) * 4);
      this.keys[s] = this.key(tx, tz); this.range[s * 2] = t.lo; this.range[s * 2 + 1] = t.hi;
      this.changed.push([ox, oz]);
    }
    this.cx = cx; this.cz = cz;
    for (const [k, t] of this.ready) if (Math.abs(t.tx - cx) > this.slots || Math.abs(t.tz - cz) > this.slots || this.keys[this.slot(t.tx, t.tz)] === k) this.ready.delete(k);
  }

  /** Konum çevresini hemen hazır et (başlangıç, ışınlanma). */
  focus(x, z) {
    const cx = Math.round(x / this.size), cz = Math.round(z / this.size);
    if (cx === this.cx && cz === this.cz) return;
    this.job = null;
    for (const [tx, tz] of this._want(cx, cz)) {
      if (this.ready.has(this.key(tx, tz))) continue;
      const g = this._build(tx, tz); let r = g.next(); while (!r.done) r = g.next();
      this.ready.set(this.key(tx, tz), r.value);
    }
    this._commit(cx, cz);
  }

  /** Kare bütçesiyle ilerle. (px,pz): birazdan bulunulacak yer. true: yapılacak iş kaldı. */
  stream(x, z, px, pz, until) {
    const L = this.size, cx = Math.round(x / L), cz = Math.round(z / L);
    if (Math.abs(cx - this.cx) > 1 || Math.abs(cz - this.cz) > 1) { this.focus(x, z); return true; } // çok geride kaldı
    const wantMove = cx !== this.cx || cz !== this.cz, tx = wantMove ? cx : Math.round(px / L), tz = wantMove ? cz : Math.round(pz / L);
    if (tx === this.cx && tz === this.cz) return false;
    do {
      if (!this.job) {
        const next = this._want(tx, tz).find(([a, b]) => !this.ready.has(this.key(a, b)));
        if (!next) { if (wantMove) this._commit(cx, cz); return false; }
        this.job = { g: this._build(...next), k: this.key(...next) };
      }
      const r = this.job.g.next();
      if (r.done) { this.ready.set(this.job.k, r.value); this.job = null; }
    } while (performance.now() < until);
    return true;
  }

  /** Hücre köşegenleri dama düzeninde değişir; ekran kartındaki mesh ile aynı üçgenler. */
  heightAt(x, z) {
    const gx = x / this.cell, gz = z / this.cell, i = Math.floor(gx), j = Math.floor(gz), fx = gx - i, fz = gz - j, m = this.mask, n = this.n, b = this.base;
    const i0 = i & m, i1 = (i + 1) & m, j0 = (j & m) * n, j1 = ((j + 1) & m) * n;
    const h00 = b[j0 + i0], h10 = b[j0 + i1], h01 = b[j1 + i0], h11 = b[j1 + i1];
    if (((i + j) & 1) === 0) return fx > fz ? h00 + fx * (h10 - h00) + fz * (h11 - h10) : h00 + fz * (h01 - h00) + fx * (h11 - h01);
    return fx + fz < 1 ? h00 + fx * (h10 - h00) + fz * (h01 - h00) : h11 + (1 - fx) * (h01 - h11) + (1 - fz) * (h10 - h11);
  }

  /** Köşe dizisinden çift doğrusal örnek (depth, ice...). */
  sample(a, x, z) {
    const gx = x / this.cell, gz = z / this.cell, i = Math.floor(gx), j = Math.floor(gz), fx = gx - i, fz = gz - j, m = this.mask, n = this.n;
    const i0 = i & m, i1 = (i + 1) & m, j0 = (j & m) * n, j1 = ((j + 1) & m) * n;
    return (a[j0 + i0] * (1 - fx) + a[j0 + i1] * fx) * (1 - fz) + (a[j1 + i0] * (1 - fx) + a[j1 + i1] * fx) * fz;
  }

  /** eps yarıçapında yumuşatılmış normal (üçgen kenarlarında sıçramayı önler). */
  normalAt(x, z, eps, out) {
    const dx = this.heightAt(x - eps, z) - this.heightAt(x + eps, z), dz = this.heightAt(x, z - eps) - this.heightAt(x, z + eps), l = 1 / Math.hypot(dx, 2 * eps, dz);
    out.x = dx * l; out.y = 2 * eps * l; out.z = dz * l;
    return out;
  }
}
