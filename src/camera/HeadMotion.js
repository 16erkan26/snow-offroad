// Araçtaki insanın hissettiği savrulma: ivmeyle öne-arkaya, virajda yana, tümsekte aşağı-yukarı.
// Kritik altı sönümlü üç yay; yalnızca kamerayı etkiler.
import { S } from '../physics/PhysicsRunner.js';
import { clamp } from '../core/math.js';

class Spring {
  constructor(freq, damping) { this.k = (freq * 6.283) ** 2; this.c = 2 * damping * freq * 6.283; this.x = 0; this.v = 0; }
  step(force, dt) { for (let n = Math.max(1, Math.ceil(dt / 0.012)), h = dt / n, i = 0; i < n; i++) { this.v += (force - this.k * this.x - this.c * this.v) * h; this.x += this.v * h; } return this.x; }
}

export class HeadMotion {
  constructor() {
    this.scale = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 1;
    this.reset();
  }
  reset() { this.long = new Spring(1.5, 0.55); this.lat = new Spring(1.3, 0.6); this.vert = new Spring(2.4, 0.42); this.pv = null; this.t = 0; this.ax = this.ay = this.az = 0; }

  /** dt süresince ivmeyi ölç. Çıktı metre ölçeğinde: this.long.x (+ geri), this.lat.x (+ sol), this.vert.x (+ yukarı) */
  update(dt, st, R) {
    if (dt <= 0) return;
    const v = [st[S.VEL], st[S.VEL + 1], st[S.VEL + 2]];
    if (this.pv && dt < 0.12) {
      const a = v.map((x, i) => (x - this.pv[i]) / dt), dot = (c) => a[0] * R[c] + a[1] * R[c + 1] + a[2] * R[c + 2], f = 1 - Math.exp(-dt * 14);
      this.ax += (clamp(dot(0), -9, 9) - this.ax) * f; this.ay += (clamp(dot(4), -14, 14) - this.ay) * f; this.az += (clamp(dot(8), -9, 9) - this.az) * f;
    }
    this.pv = v; this.t += dt;
    const k = this.scale;
    this.long.step(-this.az * k, dt); this.lat.step(-this.ax * k, dt); this.vert.step(-this.ay * 1.3 * k, dt);
    // Motor ve zemin titreşimi: hızla artar, gözle ancak seçilir
    const s = Math.min(1, Math.abs(st[S.SPEED]) / 14) * k, t = this.t;
    this.shakeX = s * (Math.sin(t * 23.1) + Math.sin(t * 37.7 + 1.3)) * 0.5; this.shakeY = s * (Math.sin(t * 29.3 + 0.7) + Math.sin(t * 43.9)) * 0.5;
  }
}
