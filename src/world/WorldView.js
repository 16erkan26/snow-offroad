// Yol boyunca dünya dilimlerini üretir, geride kalanları siler ve modelleri çizdirir.
import * as THREE from 'three';
import { InstancedLOD } from './InstancedLOD.js';
import { buildPrefabs } from './Prefabs.js';
import { buildSlab, SLAB } from './Slab.js';
import { region, REGION, nightAt, blendAt } from './regions.js';
import { MOOD, PAL, CLOCK } from './atmosphere.js';
import { Vapor } from './Vapor.js';
import { detail } from './detail.js';
import { lerp } from '../core/math.js';

const REACH = 7;                                      // ileri ve geri dilim sayısı (~900 m)
const ROCK = { buzul: 0x6aa6e0, kaya: 0x9c7480, kanyon: 0x66709c, gecit: 0x59628c };

export class WorldView {
  constructor(scene, world, colliders, density) {
    Object.assign(this, { scene, world, colliders, density });
    this.slabs = new Map(); this.job = null; this.frame = 0;
    this.near = { vapor: [], glows: [] };
    this.u = { uTime: { value: 0 }, uNight: MOOD.night };
    this.vapor = new Vapor(scene);
    this._materials();
    this.sets = {}; this.list = [];
    for (const [name, p] of Object.entries(buildPrefabs())) {
      this.sets[name] = p.parts.map((q) => { const s = new InstancedLOD(scene, this.mats[q.mat], q.levels, p.radius, this.fades[q.mat]); s.tree = p.tree; this.list.push(s); return s; });
    }
    this.boardGeo = new THREE.PlaneGeometry(2.95, 1.25);
  }

  _materials() {
    const L = (o) => new THREE.MeshLambertMaterial({ vertexColors: true, ...o });
    const m = (this.mats = {
      lam: detail(L()), lam2: detail(L({ side: THREE.DoubleSide })), pine: detail(L(), { sway: true, time: this.u.uTime }), glow: new THREE.MeshBasicMaterial({ vertexColors: true }),
      ice: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.38, metalness: 0.05, emissive: 0x4a78c8, emissiveIntensity: 0.3, side: THREE.DoubleSide }),
      iceIn: L({ side: THREE.DoubleSide }), water: L({ side: THREE.DoubleSide }), pool: new THREE.MeshBasicMaterial({ vertexColors: true }),
    });
    this.fades = { lam: detail(L(), { fade: true }), lam2: detail(L({ side: THREE.DoubleSide }), { fade: true }), pine: detail(L(), { sway: true, time: this.u.uTime, fade: true }) };
    // Tünel içi: buz kendi ışığıyla parlar
    m.iceIn.onBeforeCompile = (s) => { s.uniforms.uNight = this.u.uNight; s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uNight;').replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += diffuseColor.rgb * vec3(0.34, 0.52, 0.72) * (1.0 - 0.35 * uNight);'); };
    // Akan su: aşağı kayan köpük damarları
    const noise = `float h2(vec2 p){ p = mod(p, 64.0); return fract(sin(dot(p, vec2(12.99, 78.23))) * 43758.5); }
float n2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y); }\nuniform float uTime, uNight;`;
    m.water.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, this.u);
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vQ;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvQ = uv;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec2 vQ;\n${noise}`).replace('#include <color_fragment>', `
{ float t = mod(uTime, 64.0); float a = n2(vec2(vQ.x * 9.0, vQ.y * 3.0 + t * 3.0)), b = n2(vec2(vQ.x * 23.0 + 5.0, vQ.y * 5.0 + t * 5.0));
  float foam = smoothstep(0.35, 0.85, a * 0.6 + b * 0.5 + smoothstep(-1.4, -2.4, vQ.y) * 0.35);
  diffuseColor.rgb = mix(vec3(0.16, 0.42, 0.72), vec3(0.95, 0.98, 1.0), foam); }`).replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += diffuseColor.rgb * mix(0.22, 0.12, uNight);');
    };
    m.pool.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, this.u);
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vQ;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvQ = position.xz;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec2 vQ;\n${noise}`).replace('#include <color_fragment>', `#include <color_fragment>
{ float t = mod(uTime, 640.0) * 0.1; float w = n2(vQ * 7.0 + vec2(t, 0.0)) + n2(vQ * 9.0 - vec2(0.0, t));
  diffuseColor.rgb = diffuseColor.rgb * (0.7 + 0.35 * w) * mix(1.0, 0.75, uNight) + smoothstep(1.25, 1.5, w) * 0.22; }`);
    };
  }

  setDistance(s) { for (const l of this.list) l.scale = s; }

  _start(index) { this.job = { index, g: buildSlab(this.world, index, this.density, this.colliders) }; }
  _finish(d) {
    for (const [name, items] of Object.entries(d.sets)) for (const s of this.sets[name]) s.add(d.index, d.z0, items);
    d.meshes = d.boards.map((b) => this._board(b));
    this.slabs.set(d.index, d); this.listT = 0;
  }
  _drop(index) {
    const d = this.slabs.get(index); if (!d) return;
    for (const name of Object.keys(d.sets)) for (const s of this.sets[name]) s.remove(index);
    for (const m of d.meshes) { this.scene.remove(m); m.material.map.dispose(); m.material.dispose(); }
    this.colliders.remove(index); this.slabs.delete(index);
  }
  _next(z) {
    const c = Math.floor(z / SLAB);
    for (let r = 0; r <= REACH; r++) for (const i of [c + r, c - r]) if (!this.slabs.has(i)) return i;
    return null;
  }

  /** Bu konumun çevresini hemen hazırla. */
  focus(z) {
    if (this.job) { this.colliders.remove(this.job.index); this.job = null; } // yarım dilimin engelleri kalmasın
    for (let i = this._next(z); i !== null; i = this._next(z)) { this._start(i); let r = this.job.g.next(); while (!r.done) r = this.job.g.next(); this.job = null; this._finish(r.value); }
    this._trim(z);
  }
  _trim(z) { const c = Math.floor(z / SLAB); for (const i of [...this.slabs.keys()]) if (Math.abs(i - c) > REACH + 1) this._drop(i); }

  /** Kare bütçesiyle ilerle. */
  stream(z, until) {
    do {
      if (!this.job) { const i = this._next(z); if (i === null) return false; this._start(i); }
      const r = this.job.g.next();
      if (r.done) { this.job = null; this._finish(r.value); this._trim(z); return true; }
    } while (performance.now() < until);
    return true;
  }

  /** Ağaç/kaya dibine yumuşak temas gölgesi: arazi karosu üretilirken sorulur. */
  shade(x0, z0, a, hf) {
    const T = hf.tile, c = hf.cell, k = Math.floor(z0 / SLAB);
    for (let q = k - 1; q <= k + 1; q++) for (const [x, z, r] of this.slabs.get(q)?.shades || []) {
      const u = (x - x0) / c, v = (z - z0) / c, m = (r + 1) / c;
      if (u < -m || v < -m || u > T + m || v > T + m) continue;
      for (let j = Math.max(0, Math.ceil(v - m)); j <= Math.min(T - 1, v + m); j++) for (let i = Math.max(0, Math.ceil(u - m)); i <= Math.min(T - 1, u + m); i++) a[j * T + i] += Math.max(0, 1 - Math.hypot(i - u, j - v) / m);
    }
  }

  /** Bölge girişindeki ahşap tabelanın yazısı. */
  _board(b) {
    const c = document.createElement('canvas'), g = c.getContext('2d'); c.width = 512; c.height = 216;
    const words = region(b.k).name.split(' '), lines = words.length > 2 ? [words.slice(0, 2).join(' '), words.slice(2).join(' ')] : words;
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
    let px = 100; const font = () => { g.font = `800 ${px}px "Baloo 2", ui-rounded, system-ui, sans-serif`; };
    font(); while (px > 40 && Math.max(...lines.map((l) => g.measureText(l).width)) > 480) { px -= 4; font(); }
    lines.forEach((l, i) => { const y = 112 + (i - (lines.length - 1) / 2) * px * 0.98; g.strokeStyle = '#3b221b'; g.lineWidth = 12; g.strokeText(l, 256, y); g.fillStyle = '#ffe9c4'; g.fillText(l, 256, y); });
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
    const m = new THREE.Mesh(this.boardGeo, new THREE.MeshLambertMaterial({ map: t, transparent: true, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.35, polygonOffset: true, polygonOffsetFactor: -2 }));
    m.position.set(b.x + Math.sin(b.ry) * 0.21, b.y + 1.72, b.z + Math.cos(b.ry) * 0.21); m.rotation.y = b.ry;
    this.scene.add(m);
    return m;
  }

  update(dt, camera, px, env, terrain, pos, force, weather) {
    this.u.uTime.value = (this.u.uTime.value + dt) % CLOCK;
    // Setleri karelere yay: dört karede bir tur
    if (force) for (const s of this.list) s.update(camera); else { const k = this.frame++ & 3; this.list.forEach((s, i) => { if ((i & 3) === k) s.update(camera); }); }
    this.vapor.update(dt, px, camera.fov);
    // Ruh hâli
    const z = pos.z, night = nightAt(z), [a, b, w] = blendAt(z, 160);
    const open = 1 - this.world.coverAt(camera.position.z) * 0.85; env.setMood(night, lerp(a.t.fog, b.t.fog, w), weather.storm * open, weather.snow * open);
    this.mats.ice.emissiveIntensity = 0.3 - 0.1 * night;
    // Yakın ışık ve buhar kaynakları (saniyede birkaç kez)
    if (force || (this.listT = (this.listT || 0) - dt) <= 0) {
      this.listT = 0.3;
      const d = (g) => (g.x - pos.x) ** 2 + (g.z - z) ** 2, V = [], G = [];
      for (const s of this.slabs.values()) if (Math.abs(s.z0 + SLAB / 2 - z) < 480) { for (const v of s.vapor) { v.d = d(v); V.push(v); } for (const g of s.glows) { g.d = d(g); G.push(g); } }
      const by = (p, q) => p.d - q.d; V.sort(by); G.sort(by);
      this.vapor.set(V, G.filter((g) => g.size));
      this.lights = G.filter((g) => g.r > 0).slice(0, 8);
      const k = Math.round(z / REGION), rock = (i) => ROCK[region(i).type] || PAL.rock;
      this.rock = [k * REGION, rock(k - 1), rock(k)];
    }
    terrain.setGlows(this.lights); terrain.setRock(...this.rock);
  }
}
