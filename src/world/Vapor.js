// Baca dumanı, kaplıca buharı, şelale püskürtüsü ve fener haleleri. İki draw call.
import * as THREE from 'three';
import { LAYER } from '../core/layers.js';
import { MOOD } from './atmosphere.js';

const EMIT = 26, PUFFS = 14, HALO = 40;

export class Vapor {
  constructor(scene) {
    const n = EMIT * PUFFS, seed = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) { seed[i * 2] = (i % PUFFS) / PUFFS; seed[i * 2 + 1] = (i * 0.618) % 1; }
    const g = (this.g = new THREE.BufferGeometry());
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('info', new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('seed', new THREE.BufferAttribute(seed, 2));
    this.u = { t: { value: 0 }, px: { value: 800 }, uNight: MOOD.night };
    this.puffs = new THREE.Points(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: this.u,
      vertexShader: `attribute vec2 seed; attribute vec3 info; uniform float t, px; varying float vA, vK;
        void main(){ float k = fract(t * mix(0.085, 0.16, info.z) + seed.x), s = info.x; vec3 p = position;
          p.y += k * info.y; p.x += sin(k * 5.0 + seed.y * 6.0) * s * k + k * k * info.y * mix(0.33, 0.12, info.z); p.z += cos(k * 4.0 + seed.y * 9.0) * s * k;
          p.xz += (vec2(fract(seed.y * 7.3), fract(seed.y * 13.7)) - 0.5) * s * 2.4 * info.z;
          vec4 mv = viewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv;
          gl_PointSize = min(px * s * (0.6 + k * 2.1) / max(-mv.z, 0.5), 300.0);
          vA = smoothstep(0.0, 0.12, k) * (1.0 - k) * (1.0 - smoothstep(170.0, 330.0, -mv.z)) * smoothstep(1.0, 5.0, -mv.z) * mix(1.0, 0.62, info.z); vK = info.z; }`,
      fragmentShader: `uniform float uNight; varying float vA, vK; void main(){ vec2 q = gl_PointCoord - 0.5; float r = length(q);
          float a = smoothstep(0.5, 0.12, r) * vA * 0.5; if (a < 0.01) discard;
          vec3 c = mix(mix(vec3(0.72, 0.7, 0.9), vec3(1.0, 0.9, 0.92), 0.5 - q.y), vec3(0.95, 0.96, 1.0), vK * 0.6);
          gl_FragColor = vec4(c * mix(vec3(1.0), vec3(0.42, 0.5, 0.72), uNight), a); gl_FragColor.rgb = pow(max(gl_FragColor.rgb, 0.0), vec3(2.2));
#include <colorspace_fragment>
}`,
    }));
    const h = (this.h = new THREE.BufferGeometry());
    h.setAttribute('position', new THREE.BufferAttribute(new Float32Array(HALO * 3), 3).setUsage(THREE.DynamicDrawUsage));
    h.setAttribute('size', new THREE.BufferAttribute(new Float32Array(HALO), 1).setUsage(THREE.DynamicDrawUsage));
    this.halos = new THREE.Points(h, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: this.u,
      vertexShader: `attribute float size; uniform float px, uNight; varying float vA;
        void main(){ vec4 mv = viewMatrix * vec4(position, 1.0); mv.z += 0.35; gl_Position = projectionMatrix * mv; gl_PointSize = min(px * size * 1.6 / max(-mv.z, 0.5), 260.0);
          vA = (0.26 + 0.34 * uNight) * smoothstep(1.0, 4.0, -mv.z) * (1.0 - smoothstep(250.0, 420.0, -mv.z)); }`,
      fragmentShader: `varying float vA; void main(){ float r = length(gl_PointCoord - 0.5) * 2.0; float a = pow(max(0.0, 1.0 - r), 2.2) * vA; if (a < 0.004) discard; gl_FragColor = vec4(vec3(1.0, 0.62, 0.25) * a, 1.0); gl_FragColor.rgb = pow(max(gl_FragColor.rgb, 0.0), vec3(2.2));
#include <colorspace_fragment>
}`,
    }));
    for (const p of [this.puffs, this.halos]) { p.layers.set(LAYER.MAIN); p.frustumCulled = false; p.renderOrder = 12; scene.add(p); }
  }

  /** En yakın kaynakları yerleştir. */
  set(vapor, halos) {
    const p = this.g.attributes.position, f = this.g.attributes.info; let k = 0;
    for (const v of vapor.slice(0, EMIT)) for (let i = 0; i < PUFFS; i++, k++) { p.setXYZ(k, v.x, v.y, v.z); f.setXYZ(k, v.size, v.rise, v.kind); }
    this.g.setDrawRange(0, k); p.needsUpdate = f.needsUpdate = true; this.puffs.visible = k > 0;
    const q = this.h.attributes.position, s = this.h.attributes.size, n = Math.min(HALO, halos.length);
    for (let i = 0; i < n; i++) { q.setXYZ(i, halos[i].x, halos[i].y, halos[i].z); s.setX(i, halos[i].size); }
    this.h.setDrawRange(0, n); q.needsUpdate = s.needsUpdate = true; this.halos.visible = n > 0;
  }

  update(dt, pixelHeight, fov) {
    this.u.t.value = (this.u.t.value + dt) % 10000;
    this.u.px.value = pixelHeight / (2 * Math.tan((fov * Math.PI) / 360));
  }
}
