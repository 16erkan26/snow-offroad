// Yavaş değişen hava: açık → kar yağışı → açık → tipi. Three.js'e bağımlı değildir.
// snow 0..1 yağış, storm 0..1 tipi. Geçişler yarım dakika sürer; yalnızca tipi birkaç saniyede bastırır.
import { mulberry32, clamp } from '../core/math.js';

export const MODES = {
  acik: { snow: 0.12, storm: 0, wind: 0.25, time: [80, 150] },
  kar: { snow: 0.75, storm: 0.22, wind: 0.45, time: [60, 110] },
  tipi: { snow: 1, storm: 1, wind: 1, time: [45, 75] },
};
const ORDER = ['acik', 'kar', 'acik', 'tipi', 'kar'];

export class Weather {
  constructor(seed = 1) { this.r = mulberry32(seed); this.i = 0; this.snow = 0.3; this.storm = 0; this.wind = 0.3; this.wx = 0; this.wz = 0; this._enter(); }
  _enter() { this.mode = ORDER[this.i % ORDER.length]; this.alert = this.mode === 'tipi'; const [a, b] = MODES[this.mode].time; this.left = a + (b - a) * this.r(); }
  /** Belirli bir havaya geç; now: beklemeden. */
  set(mode, now) { this.i = ORDER.indexOf(mode); this._enter(); if (now) Object.assign(this, { alert: false, snow: MODES[mode].snow, storm: MODES[mode].storm, wind: MODES[mode].wind }); }
  /** Rüzgârın anlık esintisi (0..1): düzensiz ama yumuşak. */
  get gust() { return clamp(0.5 + 0.32 * Math.sin(this.wx * 0.13) + 0.24 * Math.sin(this.wx * 0.047 + 1.3), 0, 1); }
  update(dt) {
    if ((this.left -= dt) <= 0) { this.i++; this._enter(); }
    const m = MODES[this.mode], s = dt / (this.mode === 'tipi' ? 8 : 26); // sabit hızla yaklaşır
    for (const k of ['snow', 'storm', 'wind']) this[k] += clamp(m[k] - this[k], -s, s);
    // Rüzgârın taşıdığı yol: hız değişince kar taneleri sıçramaz
    this.wx += dt * (0.9 + 9 * this.storm + 1.6 * this.wind); this.wz += dt * (0.35 + 3.2 * this.storm);
  }
}
