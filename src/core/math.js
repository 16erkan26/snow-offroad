// Saf matematik yardımcıları. Three.js'e bağımlı değildir (fizik/worker kullanabilir).

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smoothstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
/** Kare hızından bağımsız üstel yaklaşma katsayısı. */
export const damp = (rate, dt) => 1 - Math.exp(-rate * dt);
export const moveToward = (v, target, step) =>
  v < target ? Math.min(v + step, target) : Math.max(v - step, target);

export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Tohumlu 2B gradyan gürültüsü, yaklaşık -1..1. */
export function createNoise2D(seed) {
  const rnd = mulberry32(seed);
  const perm = new Uint8Array(512);
  const p = Array.from({ length: 256 }, (_, i) => i);
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [p[i], p[j]] = [p[j], p[i]];
  }
  for (let i = 0; i < 512; i++) perm[i] = p[i & 255];
  const gx = new Float32Array(256), gy = new Float32Array(256);
  for (let i = 0; i < 256; i++) {
    const a = rnd() * Math.PI * 2;
    gx[i] = Math.cos(a);
    gy[i] = Math.sin(a);
  }
  return (x, y) => {
    const xi = Math.floor(x), yi = Math.floor(y);
    const fx = x - xi, fy = y - yi;
    const X = xi & 255, Y = yi & 255;
    const a = perm[perm[X] + Y], b = perm[perm[X + 1] + Y];
    const c = perm[perm[X] + Y + 1], d = perm[perm[X + 1] + Y + 1];
    const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
    const v = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
    const n0 = gx[a] * fx + gy[a] * fy;
    const n1 = gx[b] * (fx - 1) + gy[b] * fy;
    const n2 = gx[c] * fx + gy[c] * (fy - 1);
    const n3 = gx[d] * (fx - 1) + gy[d] * (fy - 1);
    return lerp(lerp(n0, n1, u), lerp(n2, n3, u), v) * 1.5;
  };
}

const _f32 = new Float32Array(1), _u32 = new Uint32Array(_f32.buffer);
/** 32 bit -> 16 bit kayan nokta (ekran kartı dokuları için). */
export function toHalf(v) {
  _f32[0] = v;
  const x = _u32[0], s = (x >>> 16) & 0x8000, e = ((x >>> 23) & 255) - 112;
  if (e <= 0) return e < -10 ? s : s | (((x & 0x7fffff) | 0x800000) >> (14 - e));
  return e >= 31 ? s | 0x7bff : s | (e << 10) | ((x >>> 13) & 0x3ff);
}

/** Uzunluk. Math.hypot yavaştır ve her çağrıda çöp bırakır; sık koşan yerlerde bunlar kullanılır. */
export const len2 = (x, y) => Math.sqrt(x * x + y * y);
export const len3 = (x, y, z) => Math.sqrt(x * x + y * y + z * z);
