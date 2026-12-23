// Sesin tarayıcı tarafı: ilk dokunuşta açılır (iPhone kuralı), duraklatınca susar, tercihleri saklar.
import { Sound } from './Sound.js';
import { loadSettings, saveSettings } from '../core/Save.js';

export class SoundHost {
  constructor() { this.settings = loadSettings(); this.on = false; }

  /** Yalnızca bir dokunuş/tuş olayı içinden çağrılmalı. */
  start() {
    this.on = true;
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC || this.failed) return;
    try {
      if (!this.ctx) { this.ctx = new AC(); this.ctx.resume?.(); setTimeout(() => { try { this.sound = new Sound(this.ctx, this.settings); if (this.on) this.sound.volume(true); if (this.fire) this.ignite(); } catch (e) { this._fail(e); } }, 60); }
      else { this.ctx.resume?.(); this.sound?.volume(true); }
    } catch (e) { this._fail(e); }
  }
  _fail(e) { this.failed = true; console.warn('Ses açılamadı, oyun sessiz sürüyor:', e); }
  /** Marş sesi; ses henüz hazırlanıyorsa hazır olunca çalar. */
  ignite() { this.fire = !this.sound; this.sound?.ignite(); }
  /** Telefon araması vb. sonrasında ilk dokunuşta yeniden aç. */
  poke() { if (this.on && this.ctx && this.ctx.state !== 'running') this.ctx.resume?.(); }
  stop() { this.on = false; this.sound?.volume(false); clearTimeout(this.idle); this.idle = setTimeout(() => { if (!this.on) this.ctx?.suspend?.(); }, 400); }

  station(n) { this.settings.station = n; if (n && !this.settings.music) this.toggle('music'); saveSettings(this.settings); this.sound?.tune(n); }
  toggle(kind) { this.settings[kind] = !this.settings[kind]; saveSettings(this.settings); this.sound?.toggle(kind, this.settings[kind]); return this.settings[kind]; }
  update(dt, st, env) { if (this.sound && this.on && this.ctx.state === 'running') this.sound.update(dt, st, env()); }
}
