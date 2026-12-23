// Klavye ve dokunmatik girdiyi tek bir kontrol durumunda birleştirir.
export class Input {
  constructor(root) {
    this.keys = new Set();
    this.touch = { left: false, right: false, gas: false, brake: false };
    this.controls = { steer: 0, throttle: 0, brake: 0 };
    this.handlers = {};
    this.enabled = false;
    this._keyboard();
    this._touchZones(root);
    const clear = () => this.releaseAll();
    addEventListener('blur', clear);
    document.addEventListener('visibilitychange', () => document.hidden && clear());
  }

  on(name, fn) { this.handlers[name] = fn; }

  _keyboard() {
    const drive = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space']);
    addEventListener('keydown', (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey || e.target.closest?.('input[type=text]')) return;
      if (drive.has(e.code)) { this.keys.add(e.code); if (this.enabled) e.preventDefault(); this.handlers.keyboard?.(); return; }
      if (e.repeat) return;
      if (e.code === 'KeyC') this.handlers.camera?.();
      if (e.code === 'KeyV') this.handlers.fov?.();
      if (e.code === 'KeyF') this.handlers.photo?.();
      if (e.code === 'KeyX') this.handlers.winch?.();
      if (e.code === 'KeyH') this.handlers.horn?.(true);
      if (/^Digit[1-4]$/.test(e.code)) this.handlers.key?.(+e.code[5] - 1);
      if (e.code === 'KeyR') this.handlers.reset?.();
      if (e.code === 'Escape' || e.code === 'KeyP') this.handlers.pause?.();
      if (e.code === 'Enter' && !e.target.closest?.('button, input')) this.handlers.start?.();
    });
    addEventListener('keyup', (e) => { this.keys.delete(e.code); if (e.code === 'KeyH') this.handlers.horn?.(false); });
  }

  /**
   * [data-zone] içindeki [data-hold] düğmeleri. Parmak bölge içinde kayınca en yakın
   * düğmeye geçer (sol <-> sağ). Her parmak ayrı izlenir: çoklu dokunma desteklenir.
   */
  _touchZones(root) {
    for (const zone of root.querySelectorAll('[data-zone]')) {
      const buttons = [...zone.querySelectorAll('[data-hold]')], active = new Map();
      const refresh = () => {
        const held = new Set(active.values());
        for (const b of buttons) { const on = held.has(b); this.touch[b.dataset.hold] = on; b.classList.toggle('on', on); }
      };
      const pick = (e) => {
        let best = null, bd = 1e9;
        for (const b of buttons) {
          const r = b.getBoundingClientRect(), dx = Math.max(r.left - e.clientX, 0, e.clientX - r.right), dy = Math.max(r.top - e.clientY, 0, e.clientY - r.bottom), d = Math.hypot(dx, dy);
          if (d < bd) { bd = d; best = b; }
        }
        return bd < 70 ? best : null;
      };
      const set = (e) => { const b = pick(e); if (b) active.set(e.pointerId, b); else active.delete(e.pointerId); refresh(); };
      zone.addEventListener('pointerdown', (e) => {
        if (e.button) return;
        e.preventDefault();
        try { zone.setPointerCapture(e.pointerId); } catch { /* yakalama desteklenmiyorsa olaylar yine gelir */ }
        set(e);
      });
      zone.addEventListener('pointermove', (e) => { if (active.has(e.pointerId)) set(e); });
      const end = (e) => { active.delete(e.pointerId); refresh(); };
      for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) zone.addEventListener(n, end);
      (this._zones ||= []).push(() => { active.clear(); refresh(); });
    }
  }

  /** Boş alanda sürükleme: etrafa bakış. Direksiyon ve pedallarla aynı anda çalışır. */
  drag(el, onMove, onHold, onTap) {
    let id = null, x = 0, y = 0, x0 = 0, y0 = 0, t0 = 0;
    el.addEventListener('pointerdown', (e) => { if (e.button || id !== null || !this.enabled) return; id = e.pointerId; x0 = x = e.clientX; y0 = y = e.clientY; t0 = e.timeStamp; try { el.setPointerCapture(id); } catch { /* önemsiz */ } onHold(true); });
    el.addEventListener('pointermove', (e) => { if (e.pointerId !== id) return; const h = Math.max(320, Math.min(innerWidth, innerHeight)); onMove((e.clientX - x) / h, (e.clientY - y) / h); x = e.clientX; y = e.clientY; });
    const end = (e) => { if (e.pointerId === id) { id = null; onHold(false); if (e.type === 'pointerup' && Math.hypot(e.clientX - x0, e.clientY - y0) < 12 && e.timeStamp - t0 < 450) onTap?.(e.clientX, e.clientY); } };
    for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(n, end);
    (this._zones ||= []).push(() => { if (id !== null) { id = null; onHold(false); } }); // parmağın kalktığı haber verilmezse bakış kilitli kalmasın
  }

  releaseAll() { this.keys.clear(); this._zones?.forEach((f) => f()); }

  read() {
    const k = this.keys, t = this.touch, c = this.controls, on = this.enabled ? 1 : 0;
    const right = t.right || k.has('KeyD') || k.has('ArrowRight'), left = t.left || k.has('KeyA') || k.has('ArrowLeft');
    c.steer = on * ((right ? 1 : 0) - (left ? 1 : 0));
    c.throttle = on * (t.gas || k.has('KeyW') || k.has('ArrowUp') ? 1 : 0);
    c.brake = on * (t.brake || k.has('KeyS') || k.has('ArrowDown') || k.has('Space') ? 1 : 0);
    return c;
  }
}
