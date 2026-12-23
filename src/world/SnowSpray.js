// Aracın savurduğu kar: tek draw call'lık halka tampon; hareket tamamen GPU'da.
import * as THREE from 'three';
import { NOISE } from './noise.js';
import { MOOD } from './atmosphere.js';
import { SUN_DIR } from './path.js';
import { S } from '../physics/PhysicsRunner.js';

const _p = new THREE.Vector3(), _v = new THREE.Vector3(), _q = new THREE.Quaternion();

export class SnowSpray {
  constructor(scene, max = 1100) {
    this.max = max; this.i = 0; this.acc = 0; this.t = 0;
    const g = this.g = new THREE.BufferGeometry();
    this.a = new THREE.BufferAttribute(new Float32Array(max * 3), 3);  // çıkış noktası
    this.v = new THREE.BufferAttribute(new Float32Array(max * 4), 4);  // hız + doğum anı
    this.s = new THREE.BufferAttribute(new Float32Array(max * 2), 2);  // boyut, ömür
    for (const b of [this.a, this.v, this.s]) b.setUsage(THREE.DynamicDrawUsage);
    for (let i = 0; i < max; i++) this.v.array[i * 4 + 3] = -100;
    g.setAttribute('position', this.a); g.setAttribute('vel', this.v); g.setAttribute('info', this.s);
    this.u = { t: { value: 0 }, px: { value: 800 }, uNoise: NOISE, uNight: MOOD.night, sunV: { value: new THREE.Vector3() } };
    this.points = new THREE.Points(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: this.u,
      vertexShader: `attribute vec4 vel; attribute vec2 info; uniform float t, px; varying float vA, vH; varying vec2 vR;
        void main(){ float a = t - vel.w, k = a / info.y; 
          if (k < 0.0 || k > 1.0) { gl_Position = vec4(2.0); return; }
          float soft = step(0.1, info.x); // büyük: savrulan toz, küçük: kar topağı
          float drag = mix(1.0, 0.45, soft);
          vec3 p = position + vel.xyz * (1.0 - exp(-a * 1.8)) / 1.8 * drag; p.y -= mix(4.9, 0.7, soft) * a * a;
          vec4 mv = viewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv;
          gl_PointSize = min(px * info.x * (1.0 + soft * k * 2.6) / max(-mv.z, 0.3), 420.0); vR = vec2(fract(vel.w * 7.31 + position.x), fract(position.z * 3.7)) + k * 0.06;
          vA = (1.0 - k) * mix(1.0, 0.62 * smoothstep(0.0, 0.12, k), soft) * smoothstep(0.4, 2.2, -mv.z); vH = soft; }`,
      fragmentShader: `uniform sampler2D uNoise; uniform float uNight; uniform vec3 sunV; varying float vA, vH; varying vec2 vR;
        void main(){ vec2 q = gl_PointCoord - 0.5; float r = length(q), n = texture2D(uNoise, gl_PointCoord * 0.42 + vR).r;
          float puff = smoothstep(0.5, 0.05, r + (0.5 - n) * 0.42) * smoothstep(0.5, 0.12, r) * (0.4 + n);  // dağılan toz: kenarı lif lif
          float a = mix(smoothstep(0.5, 0.36, r), puff, vH) * vA; if (a < 0.01) discard;
          vec2 s2 = normalize(sunV.xy + 1e-4); float lit = clamp(0.5 + dot(vec2(q.x, -q.y), s2) * 1.1 * (1.0 - 0.5 * abs(sunV.z)) + (n - 0.5) * 0.5, 0.0, 1.0), through = max(-sunV.z, 0.0);
          vec3 c = mix(vec3(0.44, 0.50, 0.86), mix(vec3(1.0, 0.90, 0.92), vec3(1.18, 0.84, 0.74), through), lit);
          gl_FragColor = vec4(mix(c, c * vec3(0.20, 0.27, 0.48), uNight), a);
          #include <colorspace_fragment>
        }`,
    }));
    this.points.frustumCulled = false; this.points.renderOrder = 15;
    scene.add(this.points);
  }

  _emit(x, y, z, vx, vy, vz, size, life) {
    const i = this.i++ % this.max;
    this.a.setXYZ(i, x, y, z); this.v.setXYZW(i, vx, vy, vz, this.t); this.s.setXY(i, size, life);
    this.dirty = true;
  }

  update(dt, st, car, pixelHeight, fov, camera) {
    this.u.sunV.value.set(...SUN_DIR).transformDirection(camera.matrixWorldInverse);
    this.t += dt; this.u.t.value = this.t;
    this.u.px.value = pixelHeight / (2 * Math.tan((fov * Math.PI) / 360));
    const v = Math.abs(st[S.SPEED]), fresh = st[S.FRESH], dir = Math.sign(st[S.SPEED]) || 1, loose = st[S.LOOSE];
    _v.set(st[S.VEL], st[S.VEL + 1], st[S.VEL + 2]).applyQuaternion(_q.copy(car.quaternion).invert()); const lat = Math.max(-6, Math.min(6, _v.x)); // yana kayma: kar o yana savrulur
    let spin = 0; for (let i = 0; i < 4; i++) spin = Math.max(spin, st[S.WHEEL + i * 5 + 3] * Math.min(3, st[S.WHEEL + i * 5 + 4]));
    this.acc += dt * Math.min(260, (v * 14 + Math.max(0, spin - 0.8) * 12 + Math.abs(lat) * v * 1.5) * (0.2 + 0.8 * fresh) * (0.45 + 1.1 * loose)) * (st[S.UP] > 0.5 ? 1 : 0);
    const R = Math.random;
    while (this.acc >= 1) {
      this.acc--;
      const front = R() < 0.55, side = R() < 0.5 + lat * 0.08 ? 1 : -1, soft = R() < 0.25 + 0.5 * loose;
      _p.set(side * (front ? 0.55 + R() * 0.5 : 0.95), 0.95 + R() * 0.15, front ? dir * (1.7 + R() * 0.7) : -dir * (1.5 + R() * 0.9)).applyQuaternion(car.quaternion).add(car.position);
      _v.set(side * (0.8 + R() * 1.6) * (0.5 + v * 0.07) + lat * (0.3 + R() * 0.5), 1.1 + R() * (1.3 + v * 0.11), dir * v * (0.45 + R() * 0.35)).applyQuaternion(car.quaternion);
      this._emit(_p.x, _p.y, _p.z, _v.x, _v.y, _v.z, soft ? 0.38 + R() * 0.5 : 0.03 + R() ** 2 * 0.07, soft ? 0.7 + R() * 0.9 : 0.5 + R() * 0.6);
    }
    if (this.dirty) { this.dirty = false; this.a.needsUpdate = this.v.needsUpdate = this.s.needsUpdate = true; }
  }
}
