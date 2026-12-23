// Garaj: aracın rengi, jantı, tavanı, tepe farları ve aynadaki kalp. Seçimler anında görünür ve saklanır.
import * as THREE from 'three';
import { clamp } from '../core/math.js';
import { loadGarage, saveGarage, GARAGE } from '../core/Save.js';

const $ = (id) => document.getElementById(id), _t = new THREE.Vector3(), _u = new THREE.Vector3(0, 1, 0), _m = new THREE.Matrix4();

export class Garage {
  constructor(game) {
    this.g = game; this.on = false; this.set = loadGarage(); this.yaw = 0; this.pitch = 0.2; this.id = null;
    for (const [key, list] of Object.entries(GARAGE)) {
      const box = $('g-' + key); for (const [id, name, color] of list) {
        const b = document.createElement('button'); b.type = 'button'; b.dataset.v = id; b.setAttribute('role', 'radio');
        if (color) { b.className = 'sw'; b.style.background = color; b.setAttribute('aria-label', name); b.title = name; } else b.textContent = name;
        box.append(b);
      }
      box.addEventListener('click', (e) => { const v = e.target.closest('button')?.dataset.v; if (v) { this.set[key] = v; this.apply(true); } });
    }
    const t = $('g-text'); t.value = this.set.text; t.addEventListener('input', () => { this.set.text = t.value.trim().slice(0, 12) || 'mikomeli'; this.apply(true); });
    t.addEventListener('keydown', (e) => { if (e.key === 'Enter') t.blur(); else if (e.key === 'Escape') this.close(); });
    for (const id of ['garage', 'garage2']) $(id).addEventListener('click', () => this.open());
    $('garageClose').addEventListener('click', () => this.close());
    const c = game.renderer.domElement;
    c.addEventListener('pointerdown', (e) => { if (this.on && this.id === null) { this.id = e.pointerId; this.x = e.clientX; this.y = e.clientY; } });
    c.addEventListener('pointermove', (e) => { if (!this.on || e.pointerId !== this.id) return; this.yaw -= (e.clientX - this.x) * 0.008; this.pitch = clamp(this.pitch + (e.clientY - this.y) * 0.005, 0.02, 0.9); this.x = e.clientX; this.y = e.clientY; });
    for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) c.addEventListener(n, (e) => { if (e.pointerId === this.id) this.id = null; });
    this.apply(false);
  }

  /** Seçimleri araca uygula. */
  apply(save) {
    const s = this.set, col = (k) => GARAGE[k].find((q) => q[0] === s[k])[2];
    this.g.suv.dress({ ...s, bodyColor: col('body'), heartColor: col('heart') });
    for (const k of Object.keys(GARAGE)) for (const b of $('g-' + k).children) b.setAttribute('aria-checked', b.dataset.v === s[k]);
    const p = $('heartPic').getContext('2d'); p.clearRect(0, 0, 160, 160); p.drawImage(this.g.suv.charm.canvas, 0, 0, 160, 160);
    if (save) { saveGarage(s); this.g.dirty = true; }
  }

  open() {
    const g = this.g; if (this.on || g.photo.on) return; if (g.playing && !g.paused) g.setPaused(true);
    this.on = true; this.id = null; this.yaw = g.physics.vehicle.heading() + 0.62; this.pitch = 0.2;
    document.body.classList.add('garaging'); $('garagePanel').hidden = false; this.apply(false); g.rig.photo = (cam) => this.place(cam);
  }
  close() {
    if (!this.on) return; const g = this.g;
    this.on = false; g.rig.photo = null; g.dirty = true; document.body.classList.remove('garaging'); $('garagePanel').hidden = true; document.activeElement?.blur?.(); g.rig.snap(); g.tick(0, true);
  }

  /** Araç, panelin boş bıraktığı alanın ortasında durur. */
  place(cam) {
    const p = this.g.suv.root.position, tall = cam.aspect < 0.9, d = tall ? 8.4 : 6.9, k = Math.cos(this.pitch); _t.set(p.x, p.y + 1.1, p.z);
    cam.position.set(_t.x + Math.sin(this.yaw) * k * d, _t.y + Math.sin(this.pitch) * d, _t.z + Math.cos(this.yaw) * k * d);
    cam.position.y = Math.max(cam.position.y, this.g.snowField.heightAt(cam.position.x, cam.position.z) + 0.35);
    if (tall) _t.y -= 1.9; else { _t.x += Math.cos(this.yaw) * 1.75; _t.z -= Math.sin(this.yaw) * 1.75; }
    cam.quaternion.setFromRotationMatrix(_m.lookAt(cam.position, _t, _u)); const fov = tall ? 58 : 44; if (cam.fov !== fov) { cam.fov = fov; cam.updateProjectionMatrix(); } cam.updateMatrixWorld();
  }
}
