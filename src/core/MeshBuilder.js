// Birçok parçayı tek, köşe renkli geometride birleştirir (draw call azaltır).
// build(açı) verilirse o açıdan yumuşak kenarlar oval gölgelenir.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const _c = new THREE.Color(), _n = new THREE.Vector3(), _a = new THREE.Vector3(), _b = new THREE.Vector3();
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler();
const _p = new THREE.Vector3(), _s = new THREE.Vector3(), _g = new THREE.Vector3();

export class MeshBuilder {
  constructor() { this.pos = []; this.nor = []; this.col = []; this.grain = []; this.kind = 0; }

  /**
   * color: hex ya da (nokta, normal) => hex; yumuşak parçalarda köşe başına değerlendirilir
   * t: {p:[x,y,z], r:[rx,ry,rz], s:[sx,sy,sz]}  smooth: true ise geometrinin normalleri korunur
   */
  add(geometry, color, t = {}, smooth = false) {
    const g = geometry.index ? geometry.toNonIndexed() : geometry.clone();
    _m.compose(_p.fromArray(t.p || [0, 0, 0]), _q.setFromEuler(_e.fromArray(t.r || [0, 0, 0])), _s.fromArray(t.s || [1, 1, 1]));
    // Ahşap damarı parçanın uzun ekseni boyunca akar
    if (geometry.userData.grain) _g.copy(geometry.userData.grain);
    else { g.computeBoundingBox(); g.boundingBox.getSize(_g).multiply(_s); const m = Math.max(_g.x, _g.y, _g.z); _g.set(_g.x === m && _g.y < m ? 1 : 0, _g.y === m ? 1 : 0, _g.z === m && _g.y < m && _g.x < m ? 1 : 0).applyQuaternion(_q); }
    const gx = Math.round(_g.x * 127), gy = Math.round(_g.y * 127), gz = Math.round(_g.z * 127);
    g.applyMatrix4(_m);
    const p = g.attributes.position.array, n = g.attributes.normal?.array;
    for (let i = 0; i < p.length; i += 9) {
      _a.set(p[i + 3] - p[i], p[i + 4] - p[i + 1], p[i + 5] - p[i + 2]);
      _b.set(p[i + 6] - p[i], p[i + 7] - p[i + 1], p[i + 8] - p[i + 2]);
      _n.crossVectors(_a, _b);
      if (_n.lengthSq() < 1e-14) continue;
      _n.normalize();
      const cx = (p[i] + p[i + 3] + p[i + 6]) / 3, cy = (p[i + 1] + p[i + 4] + p[i + 7]) / 3, cz = (p[i + 2] + p[i + 5] + p[i + 8]) / 3;
      const fn = typeof color === 'function', soft = fn && (smooth || this.soft);
      if (!soft) _c.set(fn ? color(_p.set(cx, cy, cz), _n) : color);
      for (let k = 0; k < 9; k += 3) {
        if (soft) {
          if (smooth && n) _a.set(n[i + k], n[i + k + 1], n[i + k + 2]); else _a.copy(_n);
          _c.set(color(_p.set(p[i + k], p[i + k + 1], p[i + k + 2]), _a));
        }
        this.pos.push(p[i + k], p[i + k + 1], p[i + k + 2]);
        if (smooth && n) this.nor.push(n[i + k], n[i + k + 1], n[i + k + 2]);
        else this.nor.push(_n.x, _n.y, _n.z);
        this.col.push(_c.r, _c.g, _c.b); this.grain.push(gx, gy, gz, this.kind);
      }
    }
    return this;
  }

  box(w, h, d, x, y, z, color, rx = 0, ry = 0, rz = 0) {
    return this.add(new THREE.BoxGeometry(w, h, d), color, { p: [x, y, z], r: [rx, ry, rz] });
  }

  /** Köşeleri tamamen yuvarlak kutu. */
  rbox(w, h, d, x, y, z, color, r = 0.06, rx = 0, ry = 0, rz = 0, seg = 2) {
    return this.add(new RoundedBoxGeometry(w, h, d, seg, Math.min(r, w / 2.02, h / 2.02, d / 2.02)), color, { p: [x, y, z], r: [rx, ry, rz] }, true);
  }

  /** İki nokta arasında yuvarlak boru. */
  tube(p, q, r, color, seg = 8) {
    const a = new THREE.Vector3(...p), c = new THREE.Vector3(...q), d = c.clone().sub(a), l = d.length();
    const g = new THREE.CapsuleGeometry(r, l, 2, seg).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()));
    a.add(c).multiplyScalar(0.5); g.userData.grain = d;
    return this.add(g, color, { p: a.toArray() }, true);
  }

  build(crease) {
    if (crease) this._smooth(Math.cos((crease * Math.PI) / 180));
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('grain', new THREE.BufferAttribute(new Int8Array(this.grain), 4, true));
    g.computeBoundingSphere();
    return g;
  }

  /** Aynı noktayı paylaşan, aralarındaki açı küçük yüzlerin normallerini ortala. */
  _smooth(cos) {
    const { pos, nor } = this, map = new Map(), n = pos.length / 3, keys = new Array(n);
    for (let i = 0; i < n; i++) {
      const k = `${Math.round(pos[i * 3] * 2000)},${Math.round(pos[i * 3 + 1] * 2000)},${Math.round(pos[i * 3 + 2] * 2000)}`;
      keys[i] = k;
      const l = map.get(k); if (l) l.push(i); else map.set(k, [i]);
    }
    const out = new Array(nor.length);
    for (let i = 0; i < n; i++) {
      let x = 0, y = 0, z = 0; const a = nor[i * 3], b = nor[i * 3 + 1], c = nor[i * 3 + 2];
      for (const j of map.get(keys[i])) {
        const p = nor[j * 3], q = nor[j * 3 + 1], r = nor[j * 3 + 2];
        if (a * p + b * q + c * r >= cos) { x += p; y += q; z += r; }
      }
      const l = Math.hypot(x, y, z) || 1;
      out[i * 3] = x / l; out[i * 3 + 1] = y / l; out[i * 3 + 2] = z / l;
    }
    this.nor = out;
  }
}
