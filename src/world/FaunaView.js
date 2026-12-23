// Yaban hayatının görünümü: tür başına tek InstancedMesh. Bacak, boyun ve kanat hareketi köşe gölgelendiricisinde.
import * as THREE from 'three';
import { MeshBuilder } from '../core/MeshBuilder.js';
import { Fauna } from './Fauna.js';

const CAP = { geyik: 40, tilki: 12, kus: 90 };
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _c = new THREE.Color();

/** Parçaları hareket bilgisiyle birleştirir. limb: [tür, eksen y, eksen z, evre]; tür 1 bacak, 2 baş-boyun, 3 kuyruk, ±4 kanat. */
class Rig {
  constructor() { this.b = new MeshBuilder(); this.limb = []; }
  part(limb, fn) { const a = this.b.pos.length / 3; fn(this.b); for (let i = a; i < this.b.pos.length / 3; i++) this.limb.push(...limb); }
  build() { const g = this.b.build(60, true); g.setAttribute('limb', new THREE.Float32BufferAttribute(this.limb, 4)); return g; }
}
const ball = (b, x, y, z, r, s, color, rx = 0, seg = 9) => b.add(new THREE.SphereGeometry(r, seg, Math.max(5, seg - 2)), color, { p: [x, y, z], s, r: [rx, 0, 0] }, true);

function deer(male) {
  const g = new Rig(), coat = (p) => _c.set(0x9a6540).lerp(new THREE.Color(0xe9d5bd), Math.min(1, Math.max(0, (0.93 - p.y) * 3.2))), dark = 0x4b3026;
  g.part([0, 0, 0, 0], (b) => {
    ball(b, 0, 1.03, -0.30, 0.27, [0.88, 0.98, 1.25], coat); ball(b, 0, 1.03, 0.05, 0.25, [0.86, 0.98, 1.6], coat); ball(b, 0, 1.06, 0.36, 0.26, [0.82, 1.08, 1.1], coat);
    ball(b, 0, 1.27, -0.05, 0.13, [1.1, 0.35, 3.2], 0xf0f4ff, 0, 7); // sırtında kar
  });
  g.part([3, 1.14, -0.60, 0], (b) => ball(b, 0, 1.10, -0.63, 0.08, [0.8, 1.3, 0.7], 0xf6efe6, 0.3, 6));
  for (const [x, z, ph] of [[0.13, 0.40, 0], [-0.13, 0.40, 0.14], [0.13, -0.42, 0.5], [-0.13, -0.42, 0.64]]) g.part([1, 0.94, z, ph], (b) => {
    ball(b, x, 0.84, z, 0.11, [0.72, 1.7, 1.05], coat, 0, 7); b.tube([x, 0.74, z], [x, 0.40, z - 0.03], 0.042, 0x855537, 6); b.tube([x, 0.40, z - 0.03], [x, 0.07, z + 0.01], 0.03, 0x6d4530, 6); ball(b, x, 0.04, z + 0.025, 0.05, [0.8, 0.9, 1.2], 0x2c2020, 0, 6);
  });
  g.part([2, 1.16, 0.46, 0], (b) => {
    b.tube([0, 1.12, 0.46], [0, 1.55, 0.72], 0.115, 0x935f3d, 8); b.tube([0, 1.16, 0.53], [0, 1.42, 0.72], 0.095, 0xdcc3a8, 7);
    ball(b, 0, 1.63, 0.80, 0.115, [0.9, 0.95, 1.25], 0x9a6540); ball(b, 0, 1.575, 0.965, 0.07, [0.85, 0.8, 1.55], 0xb98d6c, 0.18, 8); ball(b, 0, 1.578, 1.075, 0.03, [1.1, 0.8, 0.8], 0x231a1c, 0, 6);
    for (const s of [1, -1]) {
      ball(b, s * 0.092, 1.665, 0.865, 0.021, [0.7, 1, 1], 0x100c12, 0, 6); b.add(new THREE.SphereGeometry(0.075, 7, 5), 0x8a5a3c, { p: [s * 0.165, 1.72, 0.735], s: [1.35, 0.5, 0.3], r: [0, 0, s * 0.45] }, true);
      if (male) { const t = (p, q, r) => b.tube([s * p[0], p[1], p[2]], [s * q[0], q[1], q[2]], r, 0xd8c3a5, 5); t([0.05, 1.72, 0.76], [0.17, 1.95, 0.62], 0.019); t([0.17, 1.95, 0.62], [0.32, 2.16, 0.62], 0.016); t([0.32, 2.16, 0.62], [0.27, 2.40, 0.72], 0.012); t([0.11, 1.84, 0.69], [0.14, 1.98, 0.84], 0.012); t([0.19, 1.98, 0.62], [0.17, 2.18, 0.74], 0.012); t([0.29, 2.11, 0.62], [0.42, 2.28, 0.60], 0.011); }
    }
  });
  return g.build();
}
function fox() {
  const g = new Rig(), coat = (p) => _c.set(0xd9692c).lerp(new THREE.Color(0xfff1e2), Math.min(1, Math.max(0, (0.36 - p.y) * 9)));
  g.part([0, 0, 0, 0], (b) => { ball(b, 0, 0.42, -0.10, 0.135, [0.85, 0.95, 1.5], coat); ball(b, 0, 0.42, 0.13, 0.135, [0.85, 1, 1.35], coat); });
  g.part([3, 0.44, -0.28, 0], (b) => { ball(b, 0, 0.41, -0.44, 0.095, [0.95, 0.95, 2.3], 0xd9692c, 0.12); ball(b, 0, 0.385, -0.65, 0.07, [0.9, 0.9, 1.5], 0xfff4ea, 0.12, 7); });
  for (const [x, z, ph] of [[0.065, 0.22, 0], [-0.065, 0.22, 0.14], [0.065, -0.22, 0.5], [-0.065, -0.22, 0.64]]) g.part([1, 0.38, z, ph], (b) => { b.tube([x, 0.36, z], [x, 0.2, z], 0.036, 0xc75c26, 6); b.tube([x, 0.2, z], [x, 0.03, z + 0.01], 0.025, 0x2b1d20, 6); });
  g.part([2, 0.47, 0.26, 0], (b) => {
    b.tube([0, 0.46, 0.22], [0, 0.56, 0.35], 0.08, coat, 7); ball(b, 0, 0.60, 0.40, 0.092, [1, 0.9, 1], 0xdd6c2e); ball(b, 0, 0.565, 0.50, 0.045, [0.85, 0.8, 1.7], 0xfff1e2, 0.12, 7); ball(b, 0, 0.568, 0.578, 0.016, [1, 1, 1], 0x15101a, 0, 5);
    for (const s of [1, -1]) { b.add(new THREE.ConeGeometry(0.038, 0.105, 5), (p) => (p.y > 0.72 ? 0x2b1d20 : 0xdd6c2e), { p: [s * 0.055, 0.70, 0.38], r: [0, 0, -s * 0.18] }); ball(b, s * 0.05, 0.615, 0.475, 0.012, [1, 1, 1], 0x100c12, 0, 5); }
  });
  return g.build();
}
function bird() {
  const g = new Rig();
  g.part([0, 0, 0, 0], (b) => { ball(b, 0, 0.13, 0, 0.075, [0.85, 0.85, 1.7], (p) => (p.y < 0.1 ? 0xf3ece6 : 0x39405f), 0.12, 8); b.add(new THREE.ConeGeometry(0.055, 0.17, 4), 0x2b3150, { p: [0, 0.125, -0.17], r: [-1.5, 0, 0], s: [1, 1, 0.35] }); });
  g.part([2, 0.16, 0.08, 0], (b) => { ball(b, 0, 0.205, 0.115, 0.048, [1, 1, 1.05], 0x2f3654, 0, 7); b.add(new THREE.ConeGeometry(0.015, 0.05, 4), 0xf0a53a, { p: [0, 0.2, 0.18], r: [1.57, 0, 0] }); });
  for (const s of [1, -1]) g.part([4 * s, 0.17, 0.03, 0], (b) => { // iki yüzlü ince kanat
    const P = [[0.03, 0.17, 0.10], [0.03, 0.17, -0.07], [0.22, 0.175, 0.075], [0.20, 0.17, -0.09], [0.40, 0.17, -0.05]].map(([x, y, z]) => [s * x, y, z]), T = [[0, 1, 2], [2, 1, 3], [2, 3, 4]], v = [];
    for (const t of T) v.push(...P[t[0]], ...P[t[1]], ...P[t[2]], ...P[t[0]].map((q, i) => q - (i === 1 ? 0.006 : 0)), ...P[t[2]].map((q, i) => q - (i === 1 ? 0.006 : 0)), ...P[t[1]].map((q, i) => q - (i === 1 ? 0.006 : 0)));
    b.add(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(v, 3)), (p) => (Math.abs(p.x) > 0.27 ? 0x1f2540 : 0x454e78));
  });
  return g.build();
}

const MOVE = `
{ vec4 A = anim; float ty = limb.x, amp = A.y;              // anim: evre, tempo 0..1, baş aşağı, bakış
  float run = smoothstep(0.25, 0.5, amp);
  if (ty > 0.5 && ty < 1.5) { // bacak: yürüyüşte çapraz, koşuda ön ve arka çift
    float a = sin(A.x + limb.w * 6.2832) * mix(min(amp * 5.0, 0.42), 0.95, run); float k = smoothstep(limb.y, 0.0, transformed.y); a += k * max(0.0, cos(A.x + limb.w * 6.2832)) * run * 0.5;
    vec2 q = transformed.yz - limb.yz; float c = cos(a), s = sin(a); transformed.yz = limb.yz + vec2(q.x * c + q.y * s, q.y * c - q.x * s);
  } else if (ty > 1.5 && ty < 2.5) { // boyun
    float a = A.z * uDown + run * 0.28 + sin(A.x) * 0.10 * run; vec2 q = transformed.yz - limb.yz; float c = cos(a), s = sin(a); transformed.yz = limb.yz + vec2(q.x * c - q.y * s, q.y * c + q.x * s);
    float w = A.w * smoothstep(limb.y, limb.y + 0.25 * uDown, position.y); vec2 p = vec2(transformed.x, transformed.z - limb.z); c = cos(w); s = sin(w); transformed.x = p.x * c + p.y * s; transformed.z = limb.z + p.y * c - p.x * s;
  } else if (ty > 2.5 && ty < 3.5) { transformed.y += (limb.z - transformed.z) * run * 0.9; }
  else if (abs(ty) > 3.5) { // kanat: konmuşken kapalı
    float sd = sign(ty), x = abs(transformed.x), a = sin(A.x) * 0.95 + 0.15; vec3 f = vec3(sd * x * 0.16, transformed.y - x * 0.18, transformed.z - x * 0.75);
    vec3 o = vec3(sd * x * cos(a), transformed.y + x * sin(a) + smoothstep(0.18, 0.4, x) * 0.09 * cos(A.x), transformed.z); transformed = mix(f, o * vec3(1.0), smoothstep(0.0, 0.3, amp)); }
  if (uDown > 0.9) { float t = (sin(A.x + 1.2)) * 0.10 * run; transformed.y += abs(sin(A.x * 0.5 + 0.4)) * 0.22 * run * uHop + transformed.z * t; } }`;

export class FaunaView {
  constructor(scene, world, colliders) {
    this.sim = new Fauna(world, colliders); this.sets = {};
    for (const [k, geo, down, hop] of [['geyik', deer(true), 1.55, 1], ['disi', deer(false), 1.55, 1], ['tilki', fox(), 0.95, 0.45], ['kus', bird(), 0.8, 0]]) {
      const cap = CAP[k] || CAP.geyik, mat = new THREE.MeshLambertMaterial({ vertexColors: true }), depth = new THREE.MeshDepthMaterial();
      for (const q of [mat, depth]) q.customProgramCacheKey = () => 'fauna', q.onBeforeCompile = (s) => {
        s.uniforms.uDown = { value: down }; s.uniforms.uHop = { value: hop };
        s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 limb, anim; uniform float uDown, uHop;').replace('#include <begin_vertex>', `#include <begin_vertex>${MOVE}`);
      };
      geo.setAttribute('anim', new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4).setUsage(THREE.DynamicDrawUsage));
      const m = new THREE.InstancedMesh(geo, mat, cap); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.frustumCulled = false; m.castShadow = k !== 'kus'; m.receiveShadow = true; m.customDepthMaterial = depth; m.count = 0; m.visible = false;
      this.sets[k] = m; scene.add(m);
    }
  }

  update(dt, car, base) {
    this.sim.update(dt, car);
    const n = { geyik: 0, disi: 0, tilki: 0, kus: 0 }, z0 = Math.round(car.z / 1024) * 1024;
    for (const p of this.sim.packs.values()) if (p) for (const a of p.animals) {
      if (a.mode === 'gone') continue;
      const k = p.kind === 'geyik' && !a.male ? 'disi' : p.kind, m = this.sets[k], i = n[k]; if (i >= m.instanceMatrix.count) continue; n[k]++;
      const fly = p.kind === 'kus' && a.gait > 0, grow = p.kind === 'kus' ? 2.1 * (fly ? Math.max(0, Math.min(1, (16 - a.t + a.wait) / 3)) : 1) : 1.22;
      _m.compose(_p.set(a.x, a.y, a.z - z0), _q.setFromEuler(_e.set(fly ? -0.25 : 0, a.h, 0, 'YXZ')), _s.setScalar(a.size * grow)).toArray(m.instanceMatrix.array, i * 16);
      m.geometry.attributes.anim.setXYZW(i, a.phase % (Math.PI * 4), a.gait, a.down, a.look);
    }
    for (const [k, m] of Object.entries(this.sets)) {
      m.count = n[k]; m.visible = n[k] > 0; if (!n[k]) continue;
      m.position.z = z0; m.updateMatrixWorld(); m.instanceMatrix.needsUpdate = m.geometry.attributes.anim.needsUpdate = true;
    }
  }
}
