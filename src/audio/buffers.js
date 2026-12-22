// Ses örnekleri: motor, marş, rüzgâr ve yankı kodla üretilir; kar ezme sesi gerçek kayıttır.
import { mulberry32 } from '../core/math.js';
import { SNOW_STEPS } from './snowSamples.js';

const TAU = Math.PI * 2;
const mono = (ctx, d) => { const b = ctx.createBuffer(1, d.length, ctx.sampleRate); b.copyToChannel(d, 0); return b; };
function norm(d, peak = 0.9) { let m = 1e-6; for (const x of d) m = Math.max(m, Math.abs(x)); for (let i = 0; i < d.length; i++) d[i] *= peak / m; return d; }
function rms(d, r) { let s = 0; for (const x of d) s += x * x; const k = r / Math.sqrt(s / d.length); for (let i = 0; i < d.length; i++) d[i] = Math.tanh(d[i] * k); return d; }

/** Dört silindirli motorun verilen devirdeki döngüsü. Vuruş rezonansları gövde tınısını verir. */
export function engine(ctx, rpm, rough, seed) {
  const r = mulberry32(seed), sr = ctx.sampleRate, cycles = 14, fire = (120 / rpm / 4) * sr, n = Math.round(fire * 4 * cycles), d = new Float32Array(n);
  const cyl = [1, 0.86, 0.95, 0.8], modes = [[58, 0.050, 1], [97, 0.036, 0.8], [163, 0.024, 0.5], [287, 0.014, 0.26 + rough * 0.3], [520, 0.008, 0.10 + rough * 0.3], [1150, 0.004, rough * 0.16]];
  for (let k = 0; k < cycles * 4; k++) {
    const at = Math.round(k * fire + (r() - 0.5) * fire * 0.035), a = cyl[k & 3] * (0.9 + r() * 0.2), len = Math.floor(0.16 * sr);
    let lp = 0;
    for (let i = 0; i < len; i++) {
      const t = i / sr, on = 1 - Math.exp(-t * 900); let v = 0;
      for (const [f, dec, g] of modes) v += g * Math.exp(-t / dec) * Math.sin(TAU * f * t * (1 - t * 0.6));
      lp += ((r() * 2 - 1) - lp) * 0.35; v += lp * Math.exp(-t / 0.011) * (0.25 + rough * 0.7);
      d[(((at + i) % n) + n) % n] += v * a * on;
    }
  }
  return mono(ctx, rms(d, 0.26));
}

/** Gömülü gerçek kar kayıtlarını çözer; baştaki sessizliği atar ve hepsini aynı yüksekliğe getirir. */
export async function snowSteps(ctx) {
  const out = [];
  for (const b64 of SNOW_STEPS) {
    const raw = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)).buffer;
    const buf = await new Promise((ok, no) => { ctx.decodeAudioData(raw, ok, no)?.catch?.(no); }), d = buf.getChannelData(0);
    let a = 0, e = d.length - 1; while (a < e && Math.abs(d[a]) < 0.02) a++; while (e > a && Math.abs(d[e]) < 0.008) e--;
    const x = d.slice(Math.max(0, a - 90), e), n = x.length, fade = Math.min(n, Math.floor(buf.sampleRate * 0.05));
    for (let i = 0; i < 90; i++) x[i] *= i / 90; for (let i = 0; i < fade; i++) x[n - 1 - i] *= i / fade;
    out.push(mono(ctx, rms(x, 0.2)));
  }
  return out;
}

/** Yürüyen tekerleğin kesintisiz kar ezişi: gerçek kayıtlardan kesilen kısa parçalar üst üste bindirilir. */
export function snowBed(ctx, steps, seconds = 9) {
  const sr = ctx.sampleRate, n = Math.floor(sr * seconds), b = ctx.createBuffer(2, n, sr);
  for (let c = 0; c < 2; c++) {
    const r = mulberry32(5 + c * 40), d = new Float32Array(n), S = steps.map((s) => s.getChannelData(0));
    for (let at = 0; at < n; at += sr * (0.022 + 0.05 * r())) {
      const s = S[Math.floor(r() * S.length)], rate = 0.78 + 0.4 * r(), len = Math.min(Math.floor(sr * (0.09 + 0.15 * r())), Math.floor((s.length - 2) / rate)), off = r() * (s.length - 2 - len * rate), g = 0.45 + 0.75 * r() ** 2, up = 0.12 + 0.2 * r(), o = Math.floor(at);
      for (let i = 0; i < len; i++) { const t = i / len, q = off + i * rate, k = q | 0, w = t < up ? Math.sin((t / up) * 1.5708) : Math.cos(((t - up) / (1 - up)) * 1.5708); d[(o + i) % n] += (s[k] + (s[k + 1] - s[k]) * (q - k)) * w * g; }
    }
    b.copyToChannel(rms(d, 0.17), c);
  }
  return b;
}

/** Marş: selenoid tıkırtısı, pistonların sıkıştırmasıyla yavaşlayıp hızlanan dişli uğultusu. */
export const CRANK = 1.12;
export function starter(ctx) {
  const r = mulberry32(9), sr = ctx.sampleRate, n = Math.floor(sr * (CRANK + 0.12)), d = new Float32Array(n), H = [0.55, 0.9, 1, 0.62, 0.5, 0.42, 0.26, 0.2, 0.12, 0.08], ph0 = H.map(() => r() * TAU);
  let gear = 0, stroke = 0, lp = 0, bp = 0, lo = 0;
  for (let i = 0; i < n; i++) {
    const t = i / sr, spin = 1 - Math.exp(-Math.max(0, t - 0.05) * 22), off = t > CRANK ? Math.exp(-(t - CRANK) * 45) : 1;
    stroke += ((7.2 + 2.6 * t) * spin) / sr; const c = (0.5 - 0.5 * Math.cos(TAU * stroke)) ** 1.6;   // sıkıştırma: motor zorlanır
    gear += (232 * spin * (0.95 + 0.1 * t) * (1 - 0.2 * c)) / sr;
    let v = 0; for (let h = 0; h < H.length; h++) v += H[h] * Math.sin(TAU * (h + 1) * gear + ph0[h]);
    const w = r() * 2 - 1; lp += (w - lp) * 0.42; bp += (lp - bp) * 0.12; lo += (w - lo) * 0.035;
    v = v * 0.2 * (0.55 + 0.6 * c) + (lp - bp) * 0.34 * (0.5 + 0.5 * c) + lo * 2.2 * (1 - c) * 0.5 + 0.55 * c * Math.sin(TAU * 58 * t);
    const k = t - 0.012, click = k > 0 ? Math.exp(-k * 95) * (Math.sin(TAU * 940 * k) + 0.7 * Math.sin(TAU * 2130 * k) + w * 0.8) : 0;
    d[i] = v * spin * off + click * 0.8;
  }
  return mono(ctx, rms(d, 0.2));
}

/** İki kanallı pembe gürültü (döngü ek yeri yumuşatılmış). */
export function pink(ctx, seconds = 5) {
  const sr = ctx.sampleRate, n = Math.floor(sr * seconds), x = Math.floor(sr * 0.4), b = ctx.createBuffer(2, n, sr);
  for (let c = 0; c < 2; c++) {
    const r = mulberry32(31 + c), t = new Float32Array(n + x); let a = 0, e = 0, f = 0;
    for (let i = 0; i < t.length; i++) { const w = r() * 2 - 1; a = 0.99765 * a + w * 0.099; e = 0.963 * e + w * 0.2965; f = 0.57 * f + w * 1.0527; t[i] = a + e + f + w * 0.1848; }
    const d = t.slice(0, n); for (let i = 0; i < x; i++) { const k = i / x; d[i] = t[i] * Math.sqrt(k) + t[n + i] * Math.sqrt(1 - k); }
    b.copyToChannel(rms(d, 0.2), c);
  }
  return b;
}

/** Karlı vadinin uzun, yumuşak yankısı. */
export function hall(ctx, seconds = 3.4) {
  const sr = ctx.sampleRate, n = Math.floor(sr * seconds), b = ctx.createBuffer(2, n, sr);
  for (let c = 0; c < 2; c++) { const r = mulberry32(71 + c), d = new Float32Array(n); let lp = 0; for (let i = 0; i < n; i++) { const t = i / n; lp += ((r() * 2 - 1) - lp) * (0.5 - 0.42 * t); d[i] = lp * (1 - t) ** 2.6 * Math.min(1, i / (sr * 0.012)); } b.copyToChannel(norm(d, 0.5), c); }
  return b;
}
