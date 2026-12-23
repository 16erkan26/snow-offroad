// Yolun canlıları: karşıdan gelen kar küreme aracı ve tepede dönen kartallar.
import * as THREE from 'three';
import { MeshBuilder } from '../core/MeshBuilder.js';
import { clamp, lerp, moveToward, mulberry32, smoothstep } from '../core/math.js';
import { trailFrame } from './path.js';
import { truck } from './Places.js';
import { onlyMain } from '../core/layers.js';

const LANE = 3.4, BODY = [-2.9, -0.9, 1.1, 3.0], SEG = 640;

/** Küreme aracının sürüşü. Three.js nesnesi içermez: testte de koşar. */
export class PlowSim {
  constructor(world, snowField, colliders, seed = 7) {
    Object.assign(this, { world, snow: snowField, colliders, r: mulberry32(seed), on: false, wait: 45, z: 0, dir: -1, v: 0, spin: 0, answer: 0 });
    this.balls = BODY.map(() => ({ x: 0, y: 0, z: 0, r: 1.28, h: 6 })); this.pos = { x: 0, y: 0, z: 0, h: 0, pitch: 0 };
  }
  /** a..b arasında köprü, tünel, göl geçişi ya da devrik ağaç var mı? */
  blocked(a, b) {
    for (let q = Math.floor(a / 60) * 60; q <= b + 60; q += 60) for (const s of this.world.near(q, 60)) if (!s.road && (s.deck || ['cross', 'tunnel', 'fallen', 'stream', 'chasm'].includes(s.kind)) && s.z > a - (s.half || s.along || 0) - 14 && s.z < b + (s.half || s.along || 0) + 14) return true;
    return false;
  }
  spawn(z, dir, ahead = 210) {
    const at = z + dir * ahead, lo = Math.min(at, z - dir * 170), hi = Math.max(at, z - dir * 170); if (this.blocked(lo, hi)) return false;
    this.on = true; this.dir = -dir; this.z = at; this.v = 8; this.end = z - dir * 170; this.cut = at; this.colliders.moving = this.balls; this._pose(); this.snow.plow = { a: at, b: at, o: this.lane }; return true;
  }
  stop() { this.on = false; this.colliders.moving = null; this.wait = 110 + this.r() * 90; }
  get lane() { return -this.dir * LANE; }
  _pose() {
    const f = trailFrame(this.z), p = this.pos, o = this.lane; p.x = f.x + f.lx * o; p.z = this.z + f.lz * o; p.h = f.heading + (this.dir < 0 ? Math.PI : 0); const s = Math.sin(p.h), c = Math.cos(p.h), H = (u) => this.snow.hf.heightAt(p.x + s * u, p.z + c * u);
    const a = H(2.2), b = H(-2.2); p.y = (a + b) / 2 - 0.72; p.pitch = Math.atan2(b - a, 4.4); this.balls.forEach((q, i) => { q.x = p.x + s * BODY[i] * 1.0; q.z = p.z + c * BODY[i]; q.y = p.y - 1; });
  }
  /** car: {x, z, v, dir (1/-1)}; horn: korna çalındı */
  update(dt, car, horn) {
    if (dt <= 0) return;
    if (!this.on) { if (Math.abs(car.off) < 9 && (this.wait -= dt) <= 0 && !this.spawn(car.z, car.dir)) this.wait = 4; return; }
    const p = this.pos, s = Math.sin(p.h), c = Math.cos(p.h), dx = car.x - p.x, dz = car.z - p.z, u = dx * s + dz * c, w = Math.abs(dx * c - dz * s); this.near = Math.hypot(dx, dz);
    const jam = u > 0 && u < 15 && w < 2.9; let goal = 8; if (jam) goal = u < 9.5 ? 0 : 2.5;
    this.v = moveToward(this.v, goal, (goal < this.v ? 9 : 2.2) * dt); this.z += this.dir * this.v * dt / Math.hypot(1, 0); this.spin += dt * 5.2;
    this.jam = jam && this.v < 0.5 ? (this.jam || 0) + dt : 0; this.honk = false;
    if (horn && this.near < 130) this.answer = 0.55; if (this.answer > 0 && (this.answer -= dt) <= 0) this.honk = true; if (this.jam > 3) { this.jam = -5; this.honk = true; }
    this._pose(); this.snow.plowTo(this.z + this.dir * 4.4, this.dir, this.lane);
    if ((this.z - this.end) * this.dir > 0 || this.near > 330) this.stop();
  }
}

/** Kartal: gövde ve iki kanat; kanat ucu x² ile kalkar. */
function eagle() {
  const b = new MeshBuilder(), D = 0x4b3528, L = 0x6d4f3a, W = 0xf5f1ec;
  b.add(new THREE.SphereGeometry(0.14, 10, 8), D, { s: [1, 0.9, 2.6] }, true).add(new THREE.SphereGeometry(0.1, 10, 8), W, { p: [0, 0.05, 0.4], s: [1, 1, 1.25] }, true).add(new THREE.ConeGeometry(0.04, 0.12, 6).rotateX(Math.PI / 2), 0xffb526, { p: [0, 0.03, 0.55] });
  b.add(new THREE.ConeGeometry(0.2, 0.42, 5).rotateX(Math.PI / 2), W, { p: [0, 0, -0.52], s: [1, 0.14, 1] });
  for (const s of [1, -1]) b.add(new THREE.SphereGeometry(1, 12, 6), (c) => (Math.abs(c.x) > 0.62 ? D : L), { p: [s * 0.62, 0.02, 0.02], s: [0.62, 0.03, 0.23], r: [0, s * 0.10, 0] }, true);
  for (const s of [1, -1]) for (let i = 0; i < 6; i++) { if (i > 2) b.box(0.05, 0.015, 0.36, s * (0.88 + (i - 3) * 0.13), 0.02, -0.18 + (i - 3) * 0.05, 0x2c2019, 0, s * (0.2 + (i - 3) * 0.3)); }
  return b.build(40);
}

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);

export class Living {
  constructor(scene, world, snowField, colliders, spray) {
    this.world = world; this.spray = spray; this.sim = new PlowSim(world, snowField, colliders); this.t = 0; this.cryT = 9; this.cry = 0;
    // Küreme aracı
    const g = (this.g = new THREE.Group()); g.visible = false; g.rotation.order = 'YXZ'; const body = new THREE.Mesh(truck().build(45), new THREE.MeshLambertMaterial({ vertexColors: true })); body.castShadow = body.receiveShadow = true; g.add(body);
    const l = new MeshBuilder(); for (const s of [1, -1]) l.add(new THREE.SphereGeometry(0.13, 12, 8), 0xfff3cf, { p: [s * 0.72, 1.45, 3.54], s: [1, 1, 0.4] }, true).add(new THREE.SphereGeometry(0.1, 10, 8), 0xff3a22, { p: [s * 0.95, 1.4, -3.42], s: [1, 1, 0.4] }, true);
    g.add(new THREE.Mesh(l.build(), new THREE.MeshBasicMaterial({ vertexColors: true })));
    this.beacon = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.15, 0.22, 12), new THREE.MeshBasicMaterial({ color: 0xff9a1f })); this.beacon.position.set(0, 3.12, 2); g.add(this.beacon);
    const hg = new THREE.BufferGeometry(); hg.setAttribute('position', new THREE.Float32BufferAttribute([0, 3.2, 2, 0.72, 1.45, 3.7, -0.72, 1.45, 3.7], 3)); hg.setAttribute('kind', new THREE.Float32BufferAttribute([0, 1, 1], 1));
    this.hu = { px: { value: 800 }, uB: { value: 1 } };
    const halo = new THREE.Points(hg, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: this.hu,
      vertexShader: 'attribute float kind; uniform float px, uB; varying vec3 vC; void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv; vec3 n = normalize(normalMatrix * vec3(0.0, 0.0, 1.0)); float f = kind > 0.5 ? smoothstep(0.1, 0.8, dot(n, normalize(-mv.xyz))) : uB; gl_PointSize = min(px * (kind > 0.5 ? 1.7 : 2.6) / max(-mv.z, 0.5), 300.0); vC = (kind > 0.5 ? vec3(1.0, 0.85, 0.6) : vec3(1.0, 0.5, 0.08)) * f; }',
      fragmentShader: 'varying vec3 vC; void main(){ float a = max(0.0, 1.0 - length(gl_PointCoord - 0.5) * 2.0); gl_FragColor = vec4(vC * a * a * 0.85, 1.0);\n#include <colorspace_fragment>\n}' }));
    halo.frustumCulled = false; halo.renderOrder = 14; g.add(halo); scene.add(g); onlyMain(halo); this.glow = { x: 0, y: 0, z: 0, r: 11 };
    // Kartallar
    this.flap = { value: 0 }; const m = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }); m.customProgramCacheKey = () => 'kartal';
    m.onBeforeCompile = (s) => { s.uniforms.uFlap = this.flap; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uFlap;').replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed.y += transformed.x * transformed.x * uFlap;'); };
    this.eagles = new THREE.InstancedMesh(eagle(), m, 2); this.eagles.frustumCulled = false; scene.add(this.eagles); this.high = [0, 0];
  }

  /** env: { night, storm, px, fov, horn, off (yoldan uzaklık), v, dir } */
  update(dt, pos, env) {
    this.t += dt; const S = this.sim; S.update(dt, { x: pos.x, z: pos.z, off: env.off, dir: env.dir }, env.horn);
    this.g.visible = S.on;
    if (S.on) {
      const p = S.pos, b = Math.max(0, Math.cos(S.spin)) ** 4; this.g.position.set(p.x, p.y, p.z); this.g.rotation.set(p.pitch, p.h, 0); this.hu.uB.value = 0.25 + b; this.hu.px.value = env.px / (2 * Math.tan((env.fov * Math.PI) / 360)); this.beacon.material.color.setRGB(1, 0.35 + 0.3 * b, 0.05).multiplyScalar(0.7 + b * 1.2);
      Object.assign(this.glow, { x: p.x, y: p.y + 2.6, z: p.z, r: 5 + b * 7 });
      if (dt > 0 && S.v > 2 && S.near < 90) for (let i = 0; i < 3; i++) { // kürekten sağa savrulan kar
        const s = Math.sin(p.h), c = Math.cos(p.h), k = Math.random(); this.spray._emit(p.x + s * 4.4 - c * (0.6 + k), p.y + 0.8 + k * 0.5, p.z + c * 4.4 + s * (0.6 + k), s * 3 - c * (3 + 3 * k), 2.4 + 2 * Math.random(), c * 3 + s * (3 + 3 * k), 0.45 + Math.random() * 0.6, 0.8 + Math.random() * 0.8); }
    }
    // Kartallar yolun iki yanındaki sabit yerlerin üstünde döner
    const k = Math.round(pos.z / SEG); let near = 999;
    for (let i = 0; i < 2; i++) {
      const n = i ? k + (pos.z > k * SEG ? 1 : -1) : k, h = Math.abs(Math.sin(n * 12.9898) * 43758.5453) % 1, f = trailFrame(n * SEG + 40), side = h > 0.5 ? 1 : -1, cx = f.x + f.lx * side * 34, cz = f.z + f.lz * side * 34;
      if (this.high[i] !== n) { this.high[i] = n; this['y' + i] = this.world.gridY(cx, cz) + 27 + h * 12; }
      const R = 20 + h * 12, a = (this.t * 7.5) / R + h * 40, x = cx + Math.cos(a) * R, z = cz + Math.sin(a) * R, y = this['y' + i] + Math.sin(this.t * 0.31 + h * 9) * 3, d = Math.hypot(x - pos.x, z - pos.z), show = (1 - smoothstep(330, 420, d)) * (1 - env.storm) * (1 - smoothstep(0.6, 0.9, env.night)); near = Math.min(near, show > 0.5 ? d : 999);
      this.eagles.setMatrixAt(i, _m.compose(_p.set(x, y, z), _q.setFromEuler(_e.set(-0.05, -a, 0.42, 'YXZ')), _s.setScalar(Math.max(0.0001, show * 1.5))));
    }
    this.eagles.instanceMatrix.needsUpdate = true;
    const w = (this.t * 0.11) % 1; this.flap.value = 0.16 + (w < 0.2 ? Math.sin(w * 5 * Math.PI) * 0.45 * Math.sin(this.t * 9) : 0);
    this.cry = 0; if ((this.cryT -= dt) <= 0) { this.cryT = 11 + Math.random() * 16; if (near < 130) this.cry = 1 - near / 180; }
  }
}
