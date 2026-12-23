// Dalları kar yüklü çam. Her kat tek tek dallardan oluşur: üstte sarkan yumuşak kar yastığı,
// uçlarda ve altta görünen koyu yeşil iğne yapraklar.
import * as THREE from 'three';
import { MeshBuilder } from '../core/MeshBuilder.js';
import { mulberry32, lerp } from '../core/math.js';
import { PAL } from './atmosphere.js';

const TOP = new THREE.Color(0xf6f8ff), EDGE = new THREE.Color(0xaebcf0), _c = new THREE.Color(), _g = new THREE.Color();
const PINE = new THREE.Color(PAL.pine), DARK = new THREE.Color(PAL.pineDark), TIP = new THREE.Color(0x4a8a78);

export function pineGeometry({ seed, tiers, width, height }, lod) {
  const r = mulberry32(seed), b = new MeshBuilder();
  b.soft = true; // renk geçişleri de yumuşak
  if (lod === 3) far(b, { seed, tiers, width, height }); else branches(b, r, { seed, tiers, width, height }, lod);
  return b.build(lod === 3 ? 75 : lod ? 70 : 62).deleteAttribute('grain'); // ağaçta ahşap kaplaması yok
}

/** Dal halkaları. Bütün ayrıntı düzeyleri aynı halkaları kullanır: uzaktaki ağaç yaklaşınca şekil değiştirmez. */
function whorl(i, n, { width, height }, ph) {
  const t = i / (n - 1); return { t, L0: width * lerp(1.06, 0.2, t ** 0.9), y: lerp(1.3, height * 0.9, t ** 0.94), nb: Math.round(lerp(9, 5, t)), ph: i * 2.4 + ph };
}

/** Ufuktaki çam: her halka, dal uçları sivri iki yıldız etek (altta yeşil, üstte kar). */
function far(b, k) {
  const r = mulberry32(k.seed), n = Math.round(k.tiers * 1.7), P = [], G = [], ph = r();
  b.add(new THREE.ConeGeometry(k.width * 0.5, k.height * 0.84, 5, 1, true), 0x33596a, { p: [0, 1.0 + k.height * 0.42, 0] });
  for (let i = 0; i < n; i += i > n - 3 ? 1 : 2) {
    const w = whorl(i, n, k, ph), m = w.nb, at = (a, d, y) => [Math.sin(a) * d, w.y + y, Math.cos(a) * d];
    for (let j = 0; j < m; j++) {
      const a = w.ph + (j / m) * 6.2832, h = 3.1416 / m, L = w.L0 * (0.9 + r() * 0.24), top = at(a, 0, w.L0 * 0.42 + 0.12);
      for (const [q, s, o] of [[G, 1.1, -0.2], [P, 0.98, 0.03]]) { const tip = at(a, L * s, -L * 0.42 + o), v0 = at(a - h, L * 0.62 * s, -L * 0.2 + o), v1 = at(a + h, L * 0.62 * s, -L * 0.2 + o); q.push(...top, ...v0, ...tip, ...top, ...tip, ...v1); }
    }
  }
  const geo = (q) => new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(q, 3));
  b.add(geo(G), 0x3b6472); b.add(geo(P), (c, m) => _c.copy(TOP).lerp(EDGE, Math.min(1, Math.max(0, 0.95 - m.y) * 0.75)));
  b.add(new THREE.ConeGeometry(0.17, 0.9, 4, 1, true), TOP, { p: [0, k.height * 0.97, 0] });
}

/** Gövdeden halka halka çıkan dallar: iğneli yeşil yelpaze + üstünde kabarık kar. */
function branches(b, r0, k0, lod) {
  const { seed, tiers, width, height } = k0, near = lod === 0, mid = lod === 1, whorls = Math.round(tiers * 1.7), y0 = 0.95, ph0 = r0();
  b.add(new THREE.CylinderGeometry(0.06, 0.29, height * 0.8, near ? 9 : mid ? 5 : 3, near ? 4 : 1, true), (c) => _g.set(PAL.trunk).multiplyScalar(0.7 + 0.4 * Math.min(1, Math.max(0, c.y / 1.2))), { p: [0, height * 0.4 - 0.45, 0] });
  // Dalların arasından gökyüzü değil koyu iç yapraklar görünür
  b.add(new THREE.ConeGeometry(width * (near ? 0.56 : 0.5), height * 0.84, near ? 9 : mid ? 6 : 5, 1, true), (c) => _g.copy(DARK).lerp(PINE, near ? 0 : 0.45).multiplyScalar((near ? 0.6 : 0.85) + 0.35 * Math.min(1, Math.max(0, c.y / height))), { p: [0, y0 + 0.12 + height * 0.42, 0] });
  for (let i = 0; i < whorls; i++) {
    const { t, L0, y, nb, ph } = whorl(i, whorls, k0, ph0);
    for (let k = 0; k < nb; k++) {
      const r = mulberry32(seed * 9973 + i * 131 + k * 7); // dalın biçimi her düzeyde aynı
      const a = ph + ((k + (r() - 0.5) * 0.35) / nb) * 6.2832, L = L0 * (0.86 + r() * 0.26), W = Math.max(0.16, (L0 * 6.2832 * 0.62 / nb) * 0.6), rise = 0.1 * L, drop = L * lerp(0.62, 0.42, t) * (0.85 + r() * 0.4), sa = Math.sin(a), ca = Math.cos(a), yb = y + (r() - 0.5) * 0.16;
      const at = (s, u, h) => { const d = s * L, q = u * W; return [sa * d + ca * q, yb + rise * Math.sin(s * 2.2) - drop * s * s - Math.abs(u) ** 1.5 * W * 0.4 + h, ca * d - sa * q]; };
      const wid = (s) => Math.sin(Math.min(1, s * 0.86 + 0.13) * Math.PI) ** 0.7;
      // Yelpaze: orta damar + iki yana taranmış iğneler
      const P = [], n = near ? 9 : mid ? 3 : 1, tri = (p, q, o) => P.push(...p, ...q, ...o);
      if (!near && !mid) { const w = 0.95; tri(at(0.05, 0, 0), at(0.62, w, -0.1), at(1.1, 0, -0.06)); tri(at(0.05, 0, 0), at(1.1, 0, -0.06), at(0.62, -w, -0.1)); }
      else for (let j = 0; j < n; j++) {
        const s0 = 0.08 + 0.94 * (j / n), s1 = 0.08 + 0.94 * ((j + 1) / n);
        for (const e of [1, -1]) {
          const w = 1.16 * wid((s0 + s1) / 2) * (0.9 + r() * 0.25), m0 = at(s0, 0, 0), m1 = at(s1, 0, 0), i0 = at(s0, e * w * 0.62, -0.02), i1 = at(s1, e * w * 0.62, -0.02), tip = at(Math.min(1.1, s1 + 0.1), e * w * 1.06, -0.09 - r() * 0.06);
          if (e > 0) { tri(m0, i0, m1); tri(m1, i0, i1); tri(i0, tip, i1); } else { tri(m0, m1, i0); tri(m1, i1, i0); tri(i0, i1, tip); }
        }
      }
      if (near || mid) tri(at(0.98, 0.16, 0), at(1.14, 0, -0.05), at(0.98, -0.16, 0));
      // Yelpazenin altı da görünür: ters yüzleri ekle
      const F = P.slice(); for (let j = 0; j < P.length; j += 9) F.push(P[j], P[j + 1] - 0.012, P[j + 2], P[j + 6], P[j + 7] - 0.012, P[j + 8], P[j + 3], P[j + 4] - 0.012, P[j + 5]);
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(near ? F : P, 3));
      b.add(g, (c, m) => { const e = Math.hypot(c.x, c.z) / L; return _g.copy(DARK).lerp(PINE, Math.min(1, e * 1.05)).lerp(TIP, e > 0.9 ? 0.5 : 0).multiplyScalar(m.y < 0 ? 0.62 : 1); });
      // Kar: dal boyunca yığılmış yumuşak yastık
      const nu = near ? 6 : 2, ns = near ? 6 : mid ? 3 : 2, S = [], fat = near ? 1 : mid ? 1.12 : 1.2, th = (0.10 + 0.13 * r()) * Math.min(1, 0.45 + L * 0.35), lump = r() * 6, grid = [];
      for (let j = 0; j <= ns; j++) { const s = 0.05 + (0.93 + 0.05 * r()) * (j / ns), w = wid(s) * (0.84 + 0.1 * Math.sin(s * 9 + lump)), end = Math.sin(Math.min(1, (1 - j / ns) * 1.6 + 0.06) * 1.5708);
        grid.push(Array.from({ length: nu + 1 }, (_, q) => { const u = (q / nu) * 2 - 1; return at(s, u * w * end * fat, 0.015 + th * Math.sqrt(Math.max(0, 1 - u * u)) * end * (1 + 0.22 * Math.sin(s * 13 + lump + u * 2)) - (Math.abs(u) > 0.99 ? 0.035 : 0)); })); }
      for (let j = 0; j < ns; j++) for (let q = 0; q < nu; q++) { const A = grid[j][q], B = grid[j][q + 1], C = grid[j + 1][q], D = grid[j + 1][q + 1]; S.push(...A, ...C, ...B, ...B, ...C, ...D); }
      const f = new THREE.BufferGeometry(); f.setAttribute('position', new THREE.Float32BufferAttribute(S, 3));
      b.add(f, (c, m) => _c.copy(TOP).lerp(EDGE, Math.min(1, Math.max(0, 0.95 - m.y) * 0.75)));
    }
  }
  b.add(new THREE.SphereGeometry(0.2, near ? 10 : mid ? 6 : 4, near ? 8 : mid ? 4 : 3), (c, m) => _c.copy(TOP).lerp(EDGE, m.y < 0 ? 0.5 : 0), { p: [0, height * 0.955, 0], s: [0.85, 2.1, 0.85] });
}
