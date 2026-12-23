// Aynı modelin bütün örneklerini uzaklığa göre birkaç InstancedMesh arasında dağıtır.
// Düzey sınırında örnek iki düzeyde birden çizilir ve biri diğerine erir: model bir anda değişmez.
// Örnekler dünya dilimleri hâlinde eklenip çıkarılır.
import * as THREE from 'three';
import { LAYER } from '../core/layers.js';

const _f = new THREE.Frustum(), _pm = new THREE.Matrix4(), _s = new THREE.Sphere();
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _c = new THREE.Color(), _p = new THREE.Vector3(), _k = new THREE.Vector3();
const BAND = 0.16;    // sınırdan önceki geçiş payı
const ORIGIN = 1024; // örnek matrisleri buraya göre yazılır: çok uzakta da titremez

export class InstancedLOD {
  /** levels: [{geometry, max, cast}] artan uzaklık. close: en yakın düzeyin [malzemesi, geçiş malzemesi]. */
  constructor(scene, material, levels, radius, fade, layer = LAYER.MAIN, close = null) {
    this.layer = layer;
    Object.assign(this, { scene, material, radius, fade, levels: levels.filter((l) => l.max > 0) });
    this.scale = 1; this.slabs = new Map();
    this.far = Math.max(...this.levels.map((l) => l.max));
    const n = (this.n = this.levels.length), geo = this.levels.map((l) => l.geometry);
    this.soft = geo.map((g, k) => !!fade && g !== geo[k + 1]); // aynı geometri arasında geçişe gerek yok
    // 0..n-1 düzeyler, n..2n-1 aynı düzeylerin geçiş hâlindeki örnekleri
    this.meshes = this.levels.map((l, i) => this._mesh(l, 16, (!i && close?.[0]) || material)); if (fade) this.levels.forEach((l, i) => this.meshes.push(this._mesh(l, 8, (!i && close?.[1]) || fade)));
    this.counts = new Int32Array(this.meshes.length);
  }

  _mesh(l, cap, material = this.material) {
    const im = new THREE.InstancedMesh(l.geometry, material, cap);
    im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    im.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3).setUsage(THREE.DynamicDrawUsage);
    im.frustumCulled = false; im.matrixAutoUpdate = false; im.matrixWorldAutoUpdate = false;
    im.castShadow = !!l.cast; im.receiveShadow = !!l.cast;
    im.count = 0; im.visible = false; im.cap = cap; im.layers.set(this.layer);
    this.scene.add(im);
    return im;
  }

  /** Aynalar için aynı örneklerin hafif modellerle çizilen ikizi. */
  twin() {
    const L = this.levels, n = L.length, a = L[Math.min(2, n - 1)], b = L[n - 1], far = Math.min(260, b.max);
    const t = new InstancedLOD(this.scene, this.material, a === b ? [{ geometry: b.geometry, max: far }] : [{ geometry: a.geometry, max: Math.min(45, far) }, { geometry: b.geometry, max: far }], this.radius, undefined, LAYER.MIRROR);
    t.slabs = this.slabs; return t;
  }

  /** items: [{x,y,z,rx,ry,rz,s,sy,sz,tint}] */
  add(index, z0, items) {
    const n = items.length, mat = new Float32Array(n * 16), col = new Float32Array(n);
    items.forEach((o, i) => {
      _m.compose(_p.set(o.x, o.y, o.z - z0), _q.setFromEuler(_e.set(o.rx || 0, o.ry || 0, o.rz || 0, 'YXZ')), _k.set(o.s, o.sy ?? o.s, o.sz ?? o.s)).toArray(mat, i * 16);
      col[i] = o.tint ?? 1;
    });
    this.slabs.set(index, { z0, items, mat, col });
    this.dirty = true;
  }
  remove(index) { if (this.slabs.delete(index)) this.dirty = true; }

  update(camera) {
    if (!this.slabs.size && !this.dirty) return;
    this.dirty = false;
    _f.setFromProjectionMatrix(_pm.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    const cp = camera.position, L = this.levels, counts = this.counts.fill(0), base = Math.round(cp.z / ORIGIN) * ORIGIN, reach = this.far * this.scale;
    for (const b of this.slabs.values()) {
      if (cp.z < b.z0 - reach || cp.z > b.z0 + 128 + reach) continue;
      for (let i = 0; i < b.items.length; i++) {
        const o = b.items[i], dx = o.x - cp.x, dz = o.z - cp.z, d = Math.sqrt(dx * dx + dz * dz) / this.scale;
        let k = 0;
        while (k < L.length && d > L[k].max) k++;
        if (k === L.length) continue;
        if (!L[k].cast) { // gölge veren yakın nesneler ekran dışında da tutulur
          _s.center.set(o.x, o.y + this.radius * 0.5, o.z); _s.radius = this.radius * Math.max(o.s, o.sz || 0) * 1.3 + 12 + d * 0.12; // birkaç karede bir güncellenir: geniş pay
          if (!_f.intersectsSphere(_s)) continue;
        }
        const f = this.soft[k] ? (L[k].max - d) / (L[k].max * BAND) : 1, t = b.col[i], shift = b.z0 - base;
        if (f >= 1) this._put(k, counts, b.mat, i, shift, t, t, t);
        else { this._put(k + this.n, counts, b.mat, i, shift, t, f, 1); if (k + 1 < L.length) this._put(k + 1 + this.n, counts, b.mat, i, shift, t, f, 0); }
      }
    }
    for (let k = 0; k < this.meshes.length; k++) {
      const im = this.meshes[k], c = counts[k]; im.count = c; im.visible = c > 0;
      if (!c) continue;
      im.matrix.makeTranslation(0, 0, base); im.matrixWorld.copy(im.matrix);
      this._send(im.instanceMatrix, c * 16); this._send(im.instanceColor, c * 3);
    }
  }

  _send(a, n) { const r = a.updateRanges; if (r.length === 1) { r[0].start = 0; r[0].count = n; } else { a.clearUpdateRanges(); a.addUpdateRange(0, n); } a.needsUpdate = true; }

  _put(k, counts, mat, i, shift, x, y, z) {
    let im = this.meshes[k]; const c = counts[k]++; if (c >= im.cap) im = this._grow(k);
    const a = im.instanceMatrix.array, h = im.instanceColor.array, q = c * 16; for (let e = 0; e < 16; e++) a[q + e] = mat[i * 16 + e];
    a[q + 14] += shift; h[c * 3] = x; h[c * 3 + 1] = y; h[c * 3 + 2] = z;
  }

  _grow(k) {
    const o = this.meshes[k], im = this._mesh(this.levels[k % this.n], o.cap * 2, o.material);
    im.instanceMatrix.array.set(o.instanceMatrix.array); im.instanceColor.array.set(o.instanceColor.array);
    this.scene.remove(o); o.dispose();
    return (this.meshes[k] = im);
  }
}
