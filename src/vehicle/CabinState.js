// Kabindeki düğmelerin durumu: radyo, silecek, far, ısıtma; camın buğusu ve üstünde biriken kar.
import { clamp, moveToward } from '../core/math.js';

export const STATIONS = ['kapalı', 'Dağ FM', 'Yol FM', 'Gece FM'];
const WIPE = ['otomatik', 'hızlı', 'kapalı'], LAMP = ['otomatik', 'kısa', 'uzun', 'kapalı'];

export class CabinState {
  constructor(station = 1) { this.radio = station; this.wiper = 0; this.lamp = 0; this.heat = false; this.fog = 0.25; this.pile = 0; }

  /** Düğmeye basıldı; ekranda gösterilecek metni döndürür. */
  press(k) {
    if (k === 0) { this.radio = (this.radio + 1) % STATIONS.length; return `Radyo: ${STATIONS[this.radio]}`; }
    if (k === 1) { this.wiper = (this.wiper + 1) % 3; return `Silecek: ${WIPE[this.wiper]}`; }
    if (k === 2) { this.lamp = (this.lamp + 1) % 4; return `Far: ${LAMP[this.lamp]}`; }
    this.heat = !this.heat; return this.heat ? 'Isıtma açık: camlar açılıyor' : 'Isıtma kapalı';
  }
  /** Ekrandaki düğmeler: yanıyor mu? */
  lit(k) { return k === 0 ? this.radio > 0 : k === 1 ? this.wiper < 2 : k === 2 ? this.lamp < 3 : this.heat; }
  /** Farın gücü. */
  beam(night, bar) { const m = this.lamp; return m === 3 ? 0 : (m === 0 ? 0.7 + 1.6 * night : m === 1 ? 0.9 + 1.4 * night : 1.5 + 2.2 * night) * (bar ? 1.3 : 1); }

  update(dt, { night, storm, snowing }) {
    // Soğukta nefes camı buğular; sıcak hava on saniyede açar
    this.fog = this.heat ? moveToward(this.fog, 0, dt / 10) : moveToward(this.fog, 0.85, dt / (95 - 35 * Math.max(night, storm)));
    if (this.wiper === 2) this.pile = clamp(this.pile + (dt * snowing) / 45, 0, 1);
  }
}
