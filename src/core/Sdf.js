// İşaretli uzaklık fonksiyonlarından (SDF) yumuşak, oval yüzey üretimi (surface nets).
import * as THREE from 'three';

export const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };
export const smax = (a, b, k) => -smin(-a, -b, k);
/** Yuvarlatılmış kutu (merkez orijinde). */
export function box(x, y, z, hx, hy, hz, r) {
  const a = Math.abs(x) - hx + r, b = Math.abs(y) - hy + r, c = Math.abs(z) - hz + r;
  return Math.hypot(Math.max(a, 0), Math.max(b, 0), Math.max(c, 0)) + Math.min(Math.max(a, b, c), 0) - r;
}
export function box2(x, y, hx, hy, r) {
  const a = Math.abs(x) - hx + r, b = Math.abs(y) - hy + r;
  return Math.hypot(Math.max(a, 0), Math.max(b, 0)) + Math.min(Math.max(a, b), 0) - r;
}
/** Çokgen (işaretli). pts: [[x,y],...] */
export function poly(px, py, pts) {
  let d = 1e9, s = 1;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const ex = pts[j][0] - pts[i][0], ey = pts[j][1] - pts[i][1], wx = px - pts[i][0], wy = py - pts[i][1];
    const t = Math.max(0, Math.min(1, (wx * ex + wy * ey) / (ex * ex + ey * ey))), bx = wx - ex * t, by = wy - ey * t;
    d = Math.min(d, bx * bx + by * by);
    const c1 = py >= pts[i][1], c2 = py < pts[j][1], c3 = ex * wy > ey * wx;
    if ((c1 && c2 && c3) || (!c1 && !c2 && !c3)) s = -s;
  }
  return s * Math.sqrt(d);
}

/** f(x,y,z)=0 yüzeyini üçgenler. Normaller fonksiyonun gradyanından gelir: tamamen pürüzsüz. */
export function sdfGeometry(f, min, max, cell) {
  const nx = Math.ceil((max[0] - min[0]) / cell) + 1, ny = Math.ceil((max[1] - min[1]) / cell) + 1, nz = Math.ceil((max[2] - min[2]) / cell) + 1;
  const V = new Float32Array(nx * ny * nz).fill(1), B = 4, id = (i, j, k) => (k * ny + j) * nx + i;
  // Yüzeyden uzak bloklar atlanır
  const reach = cell * B * 1.5;
  for (let k = 0; k < nz; k += B) for (let j = 0; j < ny; j += B) for (let i = 0; i < nx; i += B) {
    const c = f(min[0] + (i + 2) * cell, min[1] + (j + 2) * cell, min[2] + (k + 2) * cell), far = Math.abs(c) > reach;
    for (let c2 = k; c2 < Math.min(k + B, nz); c2++) for (let b = j; b < Math.min(j + B, ny); b++) for (let a = i; a < Math.min(i + B, nx); a++)
      V[id(a, b, c2)] = far ? c : f(min[0] + a * cell, min[1] + b * cell, min[2] + c2 * cell);
  }
  const vert = new Int32Array(nx * ny * nz).fill(-1), P = [], N = [], I = [], e = cell * 0.35;
  const grad = (x, y, z) => { const a = f(x + e, y, z) - f(x - e, y, z), b = f(x, y + e, z) - f(x, y - e, z), c = f(x, y, z + e) - f(x, y, z - e), l = Math.hypot(a, b, c) || 1; return [a / l, b / l, c / l]; };
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    let m = 0;
    for (let q = 0; q < 8; q++) if (V[id(i + (q & 1), j + ((q >> 1) & 1), k + (q >> 2))] < 0) m |= 1 << q;
    if (m === 0 || m === 255) continue;
    let sx = 0, sy = 0, sz = 0, n = 0;
    for (let q = 0; q < 8; q++) for (const b of [1, 2, 4]) {
      if (q & b) continue;
      const u = V[id(i + (q & 1), j + ((q >> 1) & 1), k + (q >> 2))], r = q | b, w = V[id(i + (r & 1), j + ((r >> 1) & 1), k + (r >> 2))];
      if (u < 0 === w < 0) continue;
      const t = u / (u - w);
      sx += (q & 1) + (b === 1 ? t : 0); sy += ((q >> 1) & 1) + (b === 2 ? t : 0); sz += (q >> 2) + (b === 4 ? t : 0); n++;
    }
    let x = min[0] + (i + sx / n) * cell, y = min[1] + (j + sy / n) * cell, z = min[2] + (k + sz / n) * cell;
    let g = grad(x, y, z);
    const d = Math.max(-cell, Math.min(cell, f(x, y, z))) * 0.9;
    x -= g[0] * d; y -= g[1] * d; z -= g[2] * d;
    g = grad(x, y, z);
    vert[id(i, j, k)] = P.length / 3;
    P.push(x, y, z); N.push(...g);
  }
  const quad = (a, b, c, d, flip) => { if (a < 0 || b < 0 || c < 0 || d < 0) return; flip ? I.push(a, c, b, a, d, c) : I.push(a, b, c, a, c, d); };
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const v = V[id(i, j, k)] < 0;
    if (v !== V[id(i + 1, j, k)] < 0) quad(vert[id(i, j - 1, k - 1)], vert[id(i, j, k - 1)], vert[id(i, j, k)], vert[id(i, j - 1, k)], !v);
    if (v !== V[id(i, j + 1, k)] < 0) quad(vert[id(i - 1, j, k - 1)], vert[id(i - 1, j, k)], vert[id(i, j, k)], vert[id(i, j, k - 1)], !v);
    if (v !== V[id(i, j, k + 1)] < 0) quad(vert[id(i - 1, j - 1, k)], vert[id(i, j - 1, k)], vert[id(i, j, k)], vert[id(i - 1, j, k)], !v);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  g.setIndex(I);
  return g;
}
