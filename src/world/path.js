// Bitmeyen yol. Yol +Z yönünde sonsuza uzanır; x = trailX(z) kıvrımlarıdır.
// Kapalı formül olduğu için her yerde (fizik, üretim, gölgelendirici) aynı sonuç çıkar.
// "Yan uzaklık" o: yolun solu (+X) pozitif, sağı negatif. Three.js'e bağımlı değildir.

/** [genlik, dalga boyu / 2π, faz] */
import { len2 } from '../core/math.js';
export const WAVES = [[88, 330, 0.4], [40, 139, 2.6], [8, 67, 1.1]];

export function trailX(z) { let x = 0; for (const [a, l, p] of WAVES) x += a * Math.sin(z / l + p); return x; }
export function trailDX(z) { let d = 0; for (const [a, l, p] of WAVES) d += (a / l) * Math.cos(z / l + p); return d; }
export function trailDDX(z) { let d = 0; for (const [a, l, p] of WAVES) d -= (a / (l * l)) * Math.sin(z / l + p); return d; }

/** Konum, ilerleme yönü (fx,fz), sol yön (lx,lz), pusula açısı. */
export function trailFrame(z) {
  const d = trailDX(z), c = 1 / len2(1, d), fx = d * c, fz = c;
  return { x: trailX(z), z, fx, fz, lx: fz, lz: -fx, heading: Math.atan2(fx, fz) };
}
export function trailOffset(x, z) { return (x - trailX(z)) / len2(1, trailDX(z)); }

/** Verilen z çevresinde yolun en düz yeri: köprüler buraya kurulur. */
export function straightest(z, range = 150) {
  let best = z, m = 1e9;
  for (let q = z - range; q <= z + range; q += 3) { const c = Math.abs(trailDDX(q)) + Math.abs(q - z) * 1e-7; if (c < m) { m = c; best = q; } }
  return best;
}

/** Başlangıçtan (z=0) itibaren yol uzunluğu, metre. */
const STEP = 32, arc = [0];
export function routeLength(z) {
  const a = Math.abs(z), s = Math.sign(z) || 1, k = Math.floor(a / STEP);
  const f = (q) => len2(1, trailDX(s * q));
  while (arc.length <= k + 1) { const i = arc.length - 1; arc.push(arc[i] + f((i + 0.5) * STEP) * STEP); }
  return arc[k] + (arc[k + 1] - arc[k]) * (a / STEP - k);
}

// Güneş hep ileri-sağda, ufka yakın
const k = 0.42, el = 0.235;
export const SUN_XZ = [-Math.sin(k), Math.cos(k)];
export const SUN_DIR = [SUN_XZ[0] * Math.cos(el), Math.sin(el), SUN_XZ[1] * Math.cos(el)];
