// Vinç halatı: tampondan ağaca uzanan çelik tel ve ağaca sarılan kayış.
import * as THREE from 'three';
import { onlyMain } from '../core/layers.js';

const _a = new THREE.Vector3(), _b = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);

export class WinchView {
  constructor(scene) {
    this.g = new THREE.Group(); this.g.visible = false; const wire = new THREE.MeshLambertMaterial({ color: 0x3a3f4e }), strap = new THREE.MeshLambertMaterial({ color: 0xf07a22 });
    this.rope = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 1, 6).translate(0, 0.5, 0), wire); this.strap = new THREE.Mesh(new THREE.TorusGeometry(1, 0.12, 6, 18).rotateX(Math.PI / 2), strap); this.g.add(this.rope, this.strap); scene.add(this.g); onlyMain(this.g);
  }
  update(v, root) {
    const w = v.winch; this.g.visible = !!w; if (!w) return;
    _a.set(0, 0.62, w.rear ? -2.36 : 2.36).applyQuaternion(root.quaternion).add(root.position); _b.set(w.x, w.y, w.z);
    this.rope.position.copy(_a); this.rope.scale.y = _a.distanceTo(_b); this.rope.quaternion.setFromUnitVectors(UP, _b.sub(_a).normalize());
    this.strap.position.set(w.x, w.y, w.z); this.strap.scale.set(w.r, 1, w.r);
  }
}

/** Kancanın takılacağı ağacı seçer: önde (yoksa arkada) 5-30 m, gidiş yönüne en yakın. */
export function findAnchor(colliders, vehicle, heightAt) {
  const p = vehicle.body.p, h = vehicle.heading(), s = Math.sin(h), c = Math.cos(h); let best = null, score = 1e9;
  for (const g of colliders.groups.values()) { if (p.z < g.z0 - 34 || p.z > g.z1 + 34) continue;
    for (const l of g.map.values()) for (const o of l) {
      if (!(o.h >= 5) || o.r > 0.7) continue; const dx = o.x - p.x, dz = o.z - p.z, d = Math.hypot(dx, dz); if (d < 6.5 || d > 31) continue;
      const u = (dx * s + dz * c) / d, k = Math.acos(Math.min(1, Math.abs(u))); if (k > 1.15) continue;
      const q = k * 12 + d * 0.4 + (u < 0 ? 26 : 0); if (q < score) { score = q; best = { x: o.x, z: o.z, y: heightAt(o.x, o.z) + 0.55, r: o.r + 0.12, rear: u < 0 }; }
    } }
  return best;
}
