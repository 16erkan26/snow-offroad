// İki kamera modu ve aralarında yumuşak geçiş.
// 0 = üçüncü şahıs (takip), 1 = birinci şahıs (sürücü gözü).
import * as THREE from 'three';
import { clamp, damp, lerp, smoothstep } from '../core/math.js';
import { SUN_XZ } from '../world/path.js';
import { HeadMotion } from './HeadMotion.js';
import { S } from '../physics/PhysicsRunner.js';

const EYE = new THREE.Vector3(0.38, 1.52, -0.2);
const VIA = new THREE.Vector3(3.4, 2.3, -1.6); // geçiş yolu sol camdan içeri girer, tavanı kesmez
const DURATION = 0.95;
const MENU_YAW = Math.atan2(SUN_XZ[0], SUN_XZ[1]) + 0.55; // menüde gün batımına bakılır

const _t = new THREE.Vector3(), _p = new THREE.Vector3(), _f = new THREE.Vector3(), _u = new THREE.Vector3(0, 1, 0);
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _inv = new THREE.Quaternion();
const FLIP = new THREE.Quaternion().setFromAxisAngle(_u, Math.PI);

export class CameraRig {
  constructor(camera, ground) {
    this.camera = camera; this.ground = ground;
    this.mode = 0; this.blend = 0; this.yaw = 0; this.orbit = 0;
    this.height = 0; this.dist = 7; this.speed = 0;
    this.menu = 1;                      // 1: başlangıç ekranında aracın çevresinde döner
    this.menuTarget = 1;
    this.lookY = 0;
    this.tpPos = new THREE.Vector3(); this.tpQ = new THREE.Quaternion(); this.fpQ = new THREE.Quaternion();
    this.ready = false;
    this.head = new HeadMotion();
    this.lookX = this.lookV = 0;        // parmak ya da fareyle etrafa bakış (radyan)
    this.gx = this.gy = 0; this.idle = 9; this.dragging = false;
  }

  /** Ekranda sürükleme: dx, dy ekran yüksekliğine oranla. */
  look(dx, dy) {
    const f = this.mode ? 1.7 : 2.6;
    this.gx = clamp(this.gx - dx * f, this.mode ? -1.75 : -Math.PI, this.mode ? 1.75 : Math.PI); this.gy = clamp(this.gy + dy * f * 0.7, this.mode ? -0.55 : -0.42, this.mode ? 0.5 : 0.75);
    this.idle = 0;
  }

  toggle() { this.mode = 1 - this.mode; this.gx = this.gy = 0; return this.mode; }
  start() { this.menuTarget = 0; }
  snap() { this.ready = false; this.head.reset(); this.gx = this.gy = this.lookX = this.lookV = 0; }

  /** Buz tünelinde kamera duvarın ve tavanın iç yüzünde kalır; ağızlarda sınır yumuşakça açılır. */
  _tunnel(p, car) {
    for (const s of this.ground.world?.near(car.z) || []) {
      if (s.kind !== 'tunnel') continue;
      const U = (q) => Math.abs((q.x - s.x) * s.fx + (q.z - s.zz) * s.fz), open = 30 * smoothstep(s.half + 1, s.half + 12, Math.min(U(p), U(car)));
      const v = (p.x - s.x) * s.lx + (p.z - s.zz) * s.lz, k = clamp(v, -5.2 - open, 5.2 + open);
      p.x += s.lx * (k - v); p.z += s.lz * (k - v);
      p.y = Math.min(p.y, s.base + Math.sqrt(Math.max(0, 6.1 ** 2 - Math.min(k * k, 27))) + open);
    }
  }

  /** 0..1 yumuşatılmış birinci şahıs oranı */
  get inside() { return smoothstep(0, 1, this.blend); }

  update(dt, car, st) {
    if (this.photo) { this.photo(this.camera); return; } // fotoğraf modu kamerayı kendisi yerleştirir
    const cam = this.camera, portrait = cam.aspect < 0.9;
    _f.set(0, 0, 1).applyQuaternion(car.quaternion);
    const heading = Math.atan2(_f.x, _f.z);
    const first = !this.ready;
    if (first) { this.yaw = heading; this.ready = true; }

    this.speed = lerp(this.speed, Math.abs(st[S.SPEED]), damp(3, dt));
    const sp = clamp(this.speed / 27, 0, 1);

    this.head.update(dt, st, _m.makeRotationFromQuaternion(car.quaternion).elements);
    const hd = this.head;
    // Bakış: bırakınca araç yürüyorsa yavaşça yola döner, dururken baktığı yerde kalır
    if (!this.dragging) { this.idle += dt; if (this.idle > 1.6 && this.speed > 1.2) { const k = damp(1.7, dt); this.gx -= this.gx * k; this.gy -= this.gy * k; } }
    const ease = damp(13, dt); this.lookX += (this.gx - this.lookX) * ease; this.lookV += (this.gy - this.lookV) * ease;

    // --- Üçüncü şahıs ---
    const dy = Math.atan2(Math.sin(heading - this.yaw), Math.cos(heading - this.yaw));
    this.yaw += dy * damp(3.6 + sp * 2, dt);
    this.menu = lerp(this.menu, this.menuTarget, damp(2.6, dt));
    if (this.menu < 0.002) this.menu = 0; else this.orbit += dt * 0.16;
    const menuYaw = MENU_YAW + Math.sin(this.orbit) * 0.45;
    const yaw = this.yaw + this.lookX * (1 - this.menu) + this.menu * Math.atan2(Math.sin(menuYaw - this.yaw), Math.cos(menuYaw - this.yaw));
    const dist = lerp((portrait ? 9.4 : 7.3) + sp * 1.5 - clamp(hd.long.x * 7, -0.9, 0.9), portrait ? 9.5 : 6.6, this.menu); // gaza basınca araç öne atılır, frende yaklaşır
    const h = lerp((portrait ? 3.9 : 3.15) + sp * 0.3 + this.lookV * 6 * (1 - this.menu), 2.0, this.menu);
    _t.copy(car.position); _t.y += 1.55;
    this.lookY = first ? _t.y : lerp(this.lookY, _t.y, damp(14, dt)); // küçük sarsıntıları süz
    this.lookY = clamp(this.lookY, _t.y - 0.8, _t.y + 0.8);
    _t.y = this.lookY;
    _p.set(_t.x - Math.sin(yaw) * dist, 0, _t.z - Math.cos(yaw) * dist);
    // Zemine girmez ve araçla arasına tepe girerse yükselir
    let want = _t.y + h - 1.15;
    for (const k of [1, 0.66, 0.33]) {
      const g = this.ground.heightAt(lerp(_t.x, _p.x, k), lerp(_t.z, _p.z, k)) + 0.75;
      want = Math.max(want, _t.y + (g - _t.y) / k);
    }
    this.height = first ? want : lerp(this.height, want, damp(want > this.height ? 9 : 4, dt));
    _p.y = Math.max(this.height, this.ground.heightAt(_p.x, _p.z) + 0.5);
    this._tunnel(_p, car.position);
    this.tpPos.copy(_p);
    // Bakış noktası aracın biraz önünde
    const ah = 2.2 * (1 - this.menu) * Math.max(0, Math.cos(this.lookX)); _t.x += Math.sin(this.yaw) * ah; _t.z += Math.cos(this.yaw) * ah;
    _t.y += 0.25 * (1 - this.menu) - (portrait ? 0.15 : 0);
    _t.y += clamp(hd.vert.x, -0.1, 0.1) * 0.7 + hd.shakeY * 0.006;
    this.tpQ.setFromRotationMatrix(_m.lookAt(_p, _t, _u));
    this.tpQ.multiply(_q.setFromAxisAngle(_f.set(0, 0, 1), clamp(hd.lat.x * 0.45, -0.035, 0.035) + hd.shakeX * 0.0006)); // virajda hafif yatış

    // --- Birinci şahıs --- (kamera -Z'ye bakar; araç +Z ileri)
    _q.copy(car.quaternion).multiply(FLIP);
    _q.multiply(_inv.setFromAxisAngle(_u, -st[S.STEER] * 0.13 * (1 - Math.min(1, Math.abs(this.lookX) * 2)) + this.lookX));
    _q.multiply(_inv.setFromAxisAngle(_f.set(1, 0, 0), -0.075 - this.lookV + clamp(hd.long.x * 0.5, -0.03, 0.035)));
    _q.multiply(_inv.setFromAxisAngle(_f.set(0, 0, 1), clamp(hd.lat.x * 0.7, -0.045, 0.045)));
    if (first || this.blend === 0) this.fpQ.copy(_q); else this.fpQ.slerp(_q, damp(20, dt));

    // --- Geçiş ---
    this.blend = clamp(this.blend + (this.mode ? dt : -dt) / DURATION, 0, 1);
    const t = this.inside;
    if (t === 0) { cam.position.copy(this.tpPos); cam.quaternion.copy(this.tpQ); }
    else {
      // Araç uzayında Bezier: araç hareket ederken de yol tutarlı kalır
      _inv.copy(car.quaternion).invert();
      _p.copy(this.tpPos).sub(car.position).applyQuaternion(_inv);
      const a = (1 - t) * (1 - t), b = 2 * t * (1 - t), c = t * t;
      // Baş, omuz üstünde küçük bir yay gibi oynar
      const ex = EYE.x + clamp(hd.lat.x * 0.7, -0.045, 0.045) + hd.shakeX * 0.0012 + Math.sin(this.lookX) * 0.05, ey = EYE.y + clamp(hd.vert.x * 0.8, -0.05, 0.04) + hd.shakeY * 0.0016, ez = EYE.z - clamp(hd.long.x * 0.8, -0.05, 0.05);
      cam.position.set(_p.x * a + VIA.x * b + ex * c, _p.y * a + VIA.y * b + ey * c, _p.z * a + VIA.z * b + ez * c)
        .applyQuaternion(car.quaternion).add(car.position);
      cam.quaternion.copy(this.tpQ).slerp(this.fpQ, smoothstep(0.1, 1, t));
      if (t < 1) cam.position.y = Math.max(cam.position.y, this.ground.heightAt(cam.position.x, cam.position.z) + 0.4);
    }
    const tpFov = (portrait ? 66 : 52) + sp * 9, fpFov = portrait ? 78 : 66 + sp * 4;
    const fov = lerp(tpFov, fpFov, t);
    if (Math.abs(fov - cam.fov) > 0.01) { cam.fov = fov; cam.updateProjectionMatrix(); }
    cam.updateMatrixWorld();
  }
}
