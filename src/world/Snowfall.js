// Kamera etrafında sarmalanan sürekli kar yağışı. Tek draw call, tamamı GPU'da.
import * as THREE from 'three';
import { mulberry32 } from '../core/math.js';
import { MOOD } from './atmosphere.js';

const BOX = [44, 26, 44];

export class Snowfall {
  constructor(scene, max = 7500) {
    const r = mulberry32(8), p = new Float32Array(max * 3), a = new Float32Array(max * 2);
    for (let i = 0; i < max; i++) {
      p[i * 3] = r() * BOX[0]; p[i * 3 + 1] = r() * BOX[1]; p[i * 3 + 2] = r() * BOX[2];
      a[i * 2] = r(); a[i * 2 + 1] = r() * 6.28;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    g.setAttribute('seed', new THREE.BufferAttribute(a, 2));
    this.u = { t: { value: 0 }, wind: { value: new THREE.Vector2() }, storm: { value: 0 }, cam: { value: new THREE.Vector3() }, box: { value: new THREE.Vector3(...BOX) }, px: { value: 1 }, nearCut: { value: 1.2 }, cover: { value: 0 }, uNight: MOOD.night, uCar: { value: new THREE.Vector3() }, uDir: { value: new THREE.Vector3(0, 0, 1) }, uLamp: { value: 0 } };
    const m = new THREE.ShaderMaterial({
      uniforms: this.u, transparent: true, depthWrite: false,
      vertexShader: `
        attribute vec2 seed; uniform float t, px, nearCut, cover, storm; uniform vec2 wind; uniform vec3 cam, box, uCar, uDir; uniform float uNight, uLamp; varying float vA, vL; varying vec3 vS;
        void main(){
          vec3 q = position;
          q.y -= t * (1.5 + seed.x * 1.3);
          q.x += wind.x + sin(t * 0.8 + seed.y) * 0.7;
          q.z += wind.y + cos(t * 0.6 + seed.y * 1.7) * 0.6;
          q = mod(q - cam + box * 0.5, box) - box * 0.5;
          float d = length(q);
          vec4 mv = vec4(mat3(viewMatrix) * q, 1.0); // kameraya göre: çok uzakta da titremez
          gl_Position = projectionMatrix * mv;
          gl_PointSize = clamp(px * (0.04 + seed.x * seed.x * 0.075) / max(-mv.z, 0.1), 1.0, 18.0 * px / 900.0);
          vec2 dir = (mat3(viewMatrix) * vec3(11.0, -2.2, 4.0)).xy; float dl = length(dir) / 11.9; // rüzgârın ekrandaki yönü
          vS = vec3(normalize(dir + 1e-4), 1.0 + storm * 1.7 * dl); gl_PointSize *= mix(1.0, vS.z, 0.75);
          vA = smoothstep(nearCut, nearCut + 1.2, d) * (1.0 - smoothstep(box.x * 0.3, box.x * 0.5, d)) * 0.9 * (1.0 - cover);
          vec3 e = q - uCar; float ah = dot(e, uDir), side = length(e - uDir * ah); vL = uLamp * smoothstep(0.4, 1.6, ah) * smoothstep(22.0, 6.0, ah) * smoothstep(1.35, 0.65, side / (1.0 + ah * 0.30)); // far ışığında parlayan taneler
          if (vA <= 0.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
        }`,
      fragmentShader: `
        varying float vA, vL; varying vec3 vS; uniform float uNight;
        void main(){ vec2 p = vec2(gl_PointCoord.x - 0.5, 0.5 - gl_PointCoord.y); float r = length(vec2(dot(p, vS.xy), dot(p, vec2(-vS.y, vS.x)) * vS.z)); float a = smoothstep(0.5, 0.2, r) * vA; if (a < 0.02) discard; gl_FragColor = vec4(mix(vec3(1.0), vec3(0.50, 0.58, 0.82), uNight * 0.85) + vec3(1.5, 1.15, 0.7) * vL, a * 0.95);
#include <colorspace_fragment>
}`,
    });
    this.points = new THREE.Points(g, m);
    this.points.frustumCulled = false; this.points.renderOrder = 20;
    this.max = max;
    scene.add(this.points);
  }

  /** Aracın farı: konum, ileri yön (birim), güç. */
  light(pos, dir, k, cam) { this.u.uCar.value.set(pos.x - cam.x, pos.y + 0.9 - cam.y, pos.z - cam.z); this.u.uDir.value.copy(dir); this.u.uLamp.value = k; }
  setCount(n) { this.count = n; }

  /** inside: 0..1 araç içi; kabine kar girmesini önler. */
  update(dt, camera, pixelHeight, inside, cover = 0, weather) {
    // Açık havada tek tük, tipide yoğun ve rüzgârla çizgi gibi uzayan taneler
    this.points.geometry.setDrawRange(0, Math.min(this.max, Math.round(this.count * (0.3 + 0.9 * weather.snow + 2.6 * weather.storm))));
    this.u.storm.value = weather.storm;
    this.u.wind.value.set(weather.wx % (BOX[0] * 100), weather.wz % (BOX[2] * 100));
    this.u.cover.value = cover;
    this.u.t.value = (this.u.t.value + dt) % 3600;
    const c = camera.position; this.u.cam.value.set(((c.x % BOX[0]) + BOX[0]) % BOX[0], ((c.y % BOX[1]) + BOX[1]) % BOX[1], ((c.z % BOX[2]) + BOX[2]) % BOX[2]);
    this.u.px.value = pixelHeight / (2 * Math.tan((camera.fov * Math.PI) / 360));
    this.u.nearCut.value = 1.2 + inside * 2;
  }
}
