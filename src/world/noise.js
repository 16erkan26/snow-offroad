// Bütün gölgelendiricilerin paylaştığı, kenarları birleşen gürültü dokuları (256²).
// NOISE   R, G: bulut benzeri çok katmanlı; B: tel tel sırtlar; A: ince tane.
// NOISE_N R kanalının eğimi (kabartma için, 0.5 = düz).
// Beyaz gürültünün farklı yarıçaplarda bulanıklaştırılıp toplanmasıyla üretilir: ızgara izi taşımaz.
import * as THREE from 'three';
import { mulberry32 } from '../core/math.js';

const N = 256, M = N - 1;

/** Kenarları birleşen, üç kutu geçişiyle yaklaşık Gauss bulanıklığı. */
function blur(a, rad) {
  let s = a, d = new Float32Array(N * N); const w = 1 / (2 * rad + 1);
  for (let pass = 0; pass < 6; pass++) {
    const X = pass & 1, st = X ? N : 1, ln = X ? 1 : N;
    for (let l = 0; l < N; l++) {
      const o = l * ln; let sum = 0;
      for (let i = -rad; i <= rad; i++) sum += s[o + (i & M) * st];
      for (let i = 0; i < N; i++) { d[o + i * st] = sum * w; sum += s[o + ((i + rad + 1) & M) * st] - s[o + ((i - rad) & M) * st]; }
    }
    [s, d] = [d, s === a ? new Float32Array(N * N) : s];
  }
  return s;
}
function field(rnd, radii, pow, ridge) {
  const out = new Float32Array(N * N);
  for (const r of radii) {
    const b = blur(Float32Array.from({ length: N * N }, () => rnd() - 0.5), r); let v = 0; for (const x of b) v += x * x;
    const k = r ** pow / Math.sqrt(v / b.length); for (let i = 0; i < b.length; i++) out[i] += k * (ridge ? 0.8 - Math.abs(b[i] * (k / r ** pow)) : b[i]) ;
  }
  // Uçları kırparak 0..1 aralığına yay (ortalama 0.5)
  let m = 0, v = 0; for (const x of out) m += x; m /= out.length; for (const x of out) v += (x - m) ** 2; const q = 1 / (5.2 * Math.sqrt(v / out.length));
  return out.map((x) => Math.min(1, Math.max(0, 0.5 + (x - m) * q)));
}
function tex(d, ani = 1) {
  const t = new THREE.DataTexture(d, N, N, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.anisotropy = ani; t.needsUpdate = true;
  return t;
}

const r = mulberry32(77), L = [field(r, [1, 2, 4, 8, 16, 26], 0.9), field(r, [1, 3, 6, 12, 24], 0.85), field(r, [2, 5, 11], 0.8, true), field(r, [1], 1)];
const a = new Uint8Array(N * N * 4), b = new Uint8Array(N * N * 4), R = L[0];
let s = 0; for (let i = 0; i < R.length; i++) s += (R[i ^ 1] - R[i]) ** 2;
const g = 0.2 / (Math.sqrt(s / R.length) + 1e-6);
for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
  const k = j * N + i; for (let c = 0; c < 4; c++) a[k * 4 + c] = L[c][k] * 255;
  const e = (x) => Math.min(255, Math.max(0, Math.round(127.5 + 127.5 * x * g)));
  b[k * 4] = e(R[j * N + ((i + 1) & M)] - R[j * N + ((i - 1) & M)]); b[k * 4 + 1] = e(R[((j + 1) & M) * N + i] - R[((j - 1) & M) * N + i]); b[k * 4 + 2] = 128; b[k * 4 + 3] = 255;
}
const wide = blur(L[0], 7); // lastik genişliğinde yumuşatılmış: tekerlek ince taneyi değil yamayı hisseder
/** Karın türü: 0 rüzgârın sertleştirdiği kabuk, 1 toz kar. Arazi gölgelendiricisindeki yamalarla aynı formül: görünen neyse sürülen odur. */
const tap = (d, u, v) => { u = u * N - 0.5; v = v * N - 0.5; const i = Math.floor(u), j = Math.floor(v), f = u - i, g = v - j, q = (x, y) => d[(y & M) * N + (x & M)];
  return (q(i, j) * (1 - f) + q(i + 1, j) * f) * (1 - g) + (q(i, j + 1) * (1 - f) + q(i + 1, j + 1) * f) * g; };
export function snowType(x, z) {
  x /= 1024; z /= 1024;
  const t = Math.min(1, Math.max(0, (tap(L[0], 13 * x - 9 * z, 9 * x + 13 * z) * 0.6 + tap(wide, 50 * x - 34 * z, 22 * x + 71 * z) * 0.4 - 0.28) / 0.42));
  return t * t * (3 - 2 * t);
}
export const NOISE = { value: tex(a) }, NOISE_N = { value: tex(b, 2) };
