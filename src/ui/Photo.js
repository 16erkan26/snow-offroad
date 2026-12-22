// Fotoğraf modu: dünya durur, kamera aracın çevresinde serbestçe döner, resim telefona kaydedilir.
import * as THREE from 'three';
import { clamp, lerp } from '../core/math.js';

const $ = (id) => document.getElementById(id);
const _t = new THREE.Vector3(), _u = new THREE.Vector3(0, 1, 0), _m = new THREE.Matrix4();

export class Photo {
  constructor(game) {
    this.g = game; this.on = false; this.yaw = 0; this.pitch = 0.2; this.z = 55; this.pts = new Map();
    $('photo').addEventListener('click', () => this.open());
    $('shootBack').addEventListener('click', () => this.close());
    $('shutter').addEventListener('click', () => this.take());
    $('zoom').addEventListener('input', (e) => { this.z = +e.target.value; });
    $('shotClose').addEventListener('click', () => { $('shot').hidden = true; });
    $('shotSave').addEventListener('click', () => this.save());
    // Claude görüntüleyicisinde dosya yalnızca onun kendi kaydetme penceresiyle verilebilir
    try { window.claude?.use?.('downloads').then((d) => { this.dl = d; }, () => {}); } catch { /* normal tarayıcı */ }
    // Bir parmak döndürür, iki parmak yaklaştırır
    const c = game.renderer.domElement;
    c.addEventListener('pointerdown', (e) => { if (this.on) { this.pts.set(e.pointerId, [e.clientX, e.clientY]); try { c.setPointerCapture(e.pointerId); } catch { /* önemsiz */ } } });
    c.addEventListener('pointermove', (e) => {
      const p = this.pts.get(e.pointerId); if (!this.on || !p) return;
      const span = () => { const [a, b] = [...this.pts.values()]; return Math.hypot(a[0] - b[0], a[1] - b[1]); }, d0 = this.pts.size > 1 ? span() : 0, h = Math.max(320, Math.min(innerWidth, innerHeight));
      if (!d0) { this.yaw -= ((e.clientX - p[0]) / h) * 2.8; this.pitch = clamp(this.pitch + ((e.clientY - p[1]) / h) * 1.8, -0.12, 1.25); }
      this.pts.set(e.pointerId, [e.clientX, e.clientY]);
      if (d0) this.zoom(((span() - d0) / h) * 110);
    });
    for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) c.addEventListener(n, (e) => this.pts.delete(e.pointerId));
    c.addEventListener('wheel', (e) => { if (this.on) { e.preventDefault(); this.zoom(-Math.sign(e.deltaY) * 4); } }, { passive: false });
  }

  zoom(d) { this.z = clamp(this.z + d, 0, 100); $('zoom').value = this.z; }

  open() {
    const g = this.g; if (!g.playing || this.on) return;
    if (!g.paused) g.setPaused(true);
    this.on = true; this.pts.clear();
    // Bulunduğu bakıştan başla
    const c = g.camera.position, p = g.suv.root.position; this.yaw = Math.atan2(c.x - p.x, c.z - p.z);
    if (g.rig.inside > 0.5) this.yaw = g.physics.vehicle.heading() + Math.PI - 0.6;
    this.pitch = 0.2; this.zoom(55 - this.z); document.body.classList.add('shooting'); $('shoot').hidden = false;
    g.rig.photo = (cam) => this.place(cam);
  }

  close() {
    if (!this.on) return;
    this.on = false; this.pts.clear(); this.g.rig.photo = null; this.g.dirty = true; document.body.classList.remove('shooting'); $('shoot').hidden = true; $('shot').hidden = true;
    this.g.tick(0, true);
  }

  place(cam) {
    const p = this.g.suv.root.position, d = lerp(34, 3.6, Math.sqrt(this.z / 100)), k = Math.cos(this.pitch);
    _t.set(p.x, p.y + 0.95, p.z);
    cam.position.set(_t.x + Math.sin(this.yaw) * k * d, _t.y + Math.sin(this.pitch) * d, _t.z + Math.cos(this.yaw) * k * d);
    cam.position.y = Math.max(cam.position.y, this.g.snowField.heightAt(cam.position.x, cam.position.z) + 0.35);
    cam.quaternion.setFromRotationMatrix(_m.lookAt(cam.position, _t, _u));
    const fov = cam.aspect < 0.9 ? 60 : 46; if (cam.fov !== fov) { cam.fov = fov; cam.updateProjectionMatrix(); }
    cam.updateMatrixWorld();
  }

  /** Bir kareyi yüksek çözünürlükte çizip resme çevirir. */
  take() {
    if (!this.on) return;
    const g = this.g, q = g.quality, old = q.pixelRatio;
    try {
      q.pixelRatio = (w, h) => clamp(Math.sqrt((q.mobile ? 3.2e6 : 4.5e6) / (w * h)), 0.5, 3); g.resize(true);
      g.tick(0, true); g.draw();
      this.data = g.renderer.domElement.toDataURL('image/jpeg', 0.92);
    } finally { q.pixelRatio = old; g.resize(true); }
    $('shotImg').src = this.data; $('shot').hidden = false; $('shotTip').textContent = g.hud.touch ? 'Kaydet’e dokun ya da resme basılı tut.' : 'Kaydet’e tıkla ya da resme sağ tıkla.';
  }

  async save() {
    const raw = atob(this.data.split(',')[1]), u = new Uint8Array(raw.length); for (let i = 0; i < u.length; i++) u[i] = raw.charCodeAt(i);
    const file = new File([u], `snow-offroad-${Date.now()}.jpg`, { type: 'image/jpeg' });
    if (this.dl) {
      try { await this.dl.save({ filename: file.name, data: file }); $('shotTip').textContent = 'Resim hazır!'; } catch (e) {
        $('shotTip').textContent = e?.code === 'declined' ? 'Kaydetmekten vazgeçtin.' : e?.code === 'rate_limited' ? 'Birkaç saniye bekleyip yeniden dene.' : 'Burada kaydedilemedi: resme basılı tutmayı dene.';
      }
      return;
    }
    if (this.g.hud.touch && navigator.canShare?.({ files: [file] })) {
      try { await navigator.share({ files: [file] }); $('shotTip').textContent = 'Tamam!'; return; } catch (e) { if (e.name === 'AbortError') return; }
      $('shotTip').textContent = 'Burada paylaşım kapalı: resme basılı tutup kaydet.'; return;
    }
    const a = document.createElement('a'), url = URL.createObjectURL(file); a.href = url; a.download = file.name; a.click(); setTimeout(() => URL.revokeObjectURL(url), 5000);
    $('shotTip').textContent = this.g.hud.touch ? 'İnmediyse resme basılı tutup kaydet.' : 'Resim indiriliyor.';
  }
}
