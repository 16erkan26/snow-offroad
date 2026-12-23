// Lastik-zemin kuvveti: tekerlekten ve zeminden bağımsız saf fonksiyon. Zeminin tutuşu SnowField.surfaceAt'ten gelir.

/** Birleşik kayma eğrisi: s=1'de tepe, sonrasında kayma sürtünmesine iner. */
import { len2 } from '../core/math.js';
export function gripCurve(s, slide) {
  if (s <= 1) return s * (2 - s);
  return Math.max(slide, 1 - 0.07 * (s - 1));
}

/**
 * @param out {fx, fy, slip} boyuna / yanal kuvvet (N) ve birleşik kayma
 * limitX/limitY: bu adımda kaymayı sıfırlayacak kuvvet; aşılmaması sayısal kararlılık sağlar.
 */
export function tireForce(tire, muFz, vLong, vLat, wheelSpeed, limitX, limitY, out) {
  const ref = Math.max(Math.abs(vLong), Math.abs(wheelSpeed) * 0.6, 1);
  const sx = (wheelSpeed - vLong) / ref / tire.peakX;
  const sy = -vLat / ref / tire.peakY;
  const s = len2(sx, sy);
  out.slip = s;
  if (s < 1e-7) { out.fx = out.fy = 0; return out; }
  const f = (muFz * gripCurve(s, tire.slide)) / s;
  const fx = f * sx, fy = f * sy;
  out.fx = Math.sign(fx) * Math.min(Math.abs(fx), limitX);
  out.fy = Math.sign(fy) * Math.min(Math.abs(fy), limitY);
  return out;
}
