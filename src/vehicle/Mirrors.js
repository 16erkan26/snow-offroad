// Çalışan aynalar: dünya, aracın arkasına bakan tek bir geniş kameradan küçük bir hedefe çizilir.
// Dikiz aynası ve iki yan ayna bu görüntüyü sürücünün gözünden gerçek yansıma yönüyle okur;
// kabin içi ve gövde yanı, ışının nereye çarptığı hesaplanarak eklenir.
import * as THREE from 'three';
import { MOOD } from '../world/atmosphere.js';
import { CABIN_GLSL } from './Interior.js';
import { LAYER } from '../core/layers.js';
import { UPRIGHT } from '../camera/CameraRig.js';

const TILT = new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.035, 0, 0)), AT = new THREE.Vector3(0, 1.62, -0.9);
const EYE = new THREE.Vector3(0.38, 1.52, -0.2);
/** Dikiz aynasının yeri; kalp de buradan asılır. */
export const MIRROR = { x: 0, y: 1.69, z: 0.345, w: 0.29, h: 0.082 };

/** Ayna yüzünün normali: gözden gelen ışığı istenen yöne yansıtan açı. */
function aim(at, dir) { return EYE.clone().sub(at).normalize().add(dir.normalize()).normalize(); }
export const MIRROR_N = aim(new THREE.Vector3(MIRROR.x, MIRROR.y, MIRROR.z), new THREE.Vector3(0, 0.0, -1));

function glassGeometry() {
  const P = [], N = [], U = [], K = [];
  const put = (c, n, w, h, bend, kind) => {
    const r = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), n).normalize(), u = new THREE.Vector3().crossVectors(n, r);
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) {
      P.push(...c.clone().addScaledVector(r, a * w / 2).addScaledVector(u, b * h / 2).toArray()); U.push(a, b, w / h); K.push(kind);
      N.push(...n.clone().addScaledVector(r, a * bend).addScaledVector(u, (b * bend * h) / w).toArray()); // hafif bombe: geniş görüş
    }
  };
  const c = new THREE.Vector3(MIRROR.x, MIRROR.y, MIRROR.z).addScaledVector(MIRROR_N, 0.0245); put(c, MIRROR_N, MIRROR.w - 0.02, MIRROR.h - 0.016, 0.085, 0);
  for (const s of [1, -1]) { const at = new THREE.Vector3(s * 1.08, 1.35, s > 0 ? 0.575 : 0.558); put(at, aim(at, new THREE.Vector3(s * 0.2, -0.03, -1)), 0.155, 0.2, 0.09, s); }
  const g = new THREE.BufferGeometry();
  for (const [n, a, k] of [['position', P, 3], ['normal', N, 3], ['info', U, 3], ['kind', K, 1]]) g.setAttribute(n, new THREE.Float32BufferAttribute(a, k));
  return g;
}

export class Mirrors {
  constructor(root, hdr) {
    this.cam = new THREE.PerspectiveCamera(36, 3.6, 0.6, 5200); this.cam.layers.set(0); this.cam.layers.enable(LAYER.MIRROR); this.cam.updateProjectionMatrix();
    this.hdr = hdr; this.n = 0; this.every = 1; this.w = 0;
    const m = new THREE.Matrix4().makeRotationFromQuaternion(TILT).invert().premultiply(this.cam.projectionMatrix);
    this.u = { t: { value: null }, uRear: { value: m }, uEye: { value: new THREE.Vector3() }, uNight: MOOD.night, uBody: { value: new THREE.Color(0xd9282f) } };
    this.mesh = new THREE.Mesh(glassGeometry(), new THREE.ShaderMaterial({
      uniforms: this.u, side: THREE.DoubleSide,
      vertexShader: 'attribute vec3 info; attribute float kind; varying vec3 vP, vN, vI; varying float vK; void main(){ vP = position; vN = normal; vI = info; vK = kind; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `varying vec3 vP, vN, vI; varying float vK; uniform sampler2D t; uniform mat4 uRear; uniform vec3 uEye, uBody; uniform float uNight;${CABIN_GLSL}
        float rbox(vec2 p, vec2 h, float r){ vec2 q = abs(p) - h + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
        void main(){
          vec2 e = vI.xy * vec2(vI.z, 1.0); float d = rbox(e, vec2(vI.z, 1.0), vK == 0.0 ? 0.62 : 0.42); if (d > 0.0) discard;
          vec3 R = reflect(normalize(vP - uEye), normalize(vN)); vec4 c = uRear * vec4(R, 0.0); vec2 uv = clamp(c.xy / max(c.w, 0.05) * 0.5 + 0.5, 0.003, 0.997);
          vec3 col = texture2D(t, uv).rgb * vec3(0.90, 0.94, 0.97), amb = mix(vec3(0.20, 0.17, 0.24), vec3(0.022, 0.028, 0.055), uNight);
          if (vK == 0.0) { // dikiz: koltuk başlıkları ve arka cam çerçevesi (tavan ufku kesmesin diye 10 cm alçaktan)
            vec3 h; float o = cabinOpen(vP - vec3(0.0, 0.10, 0.0), R, 0.006, h); vec3 w = amb * (0.35 + 0.8 * smoothstep(1.1, 1.8, h.y)); col = mix(w, col, o);
            vec3 b = vP + R * ((-1.56 - vP.z) / R.z); float s = min(rbox(b.xy - vec2(0.3, 1.40), vec2(0.115, 0.065), 0.04), rbox(b.xy - vec2(-0.3, 1.40), vec2(0.115, 0.065), 0.04)); col = mix(col, amb * vec3(0.55, 0.42, 0.33), smoothstep(0.006, -0.006, s));
            b = vP + R * ((-0.57 - vP.z) / R.z); s = min(rbox(b.xy - vec2(0.4, 1.485), vec2(0.125, 0.085), 0.045), rbox(b.xy - vec2(-0.4, 1.485), vec2(0.125, 0.085), 0.045)); col = mix(col, amb * vec3(1.05, 0.78, 0.55) * (0.8 + 2.0 * (b.y - 1.45)), smoothstep(0.005, -0.005, s));
          } else if (R.x * vK < 0.0) { // yan ayna: iç kenarda kendi gövdemiz
            vec3 b = vP + R * ((0.90 * vK - vP.x) / R.x); vec3 body = b.y < 1.12 ? uBody : b.y < 1.22 || b.y > 1.7 ? vec3(0.86, 0.85, 0.9) : vec3(0.06, 0.07, 0.13);
            float k = smoothstep(-2.12, -2.09, b.z) * smoothstep(1.86, 1.83, b.y) * smoothstep(0.42, 0.46, b.y); col = mix(col, body * mix(0.75, 0.10, uNight) * (0.7 + 0.3 * smoothstep(0.5, 1.1, b.y)), k);
          }
          col *= 1.0 - 0.75 * smoothstep(-0.09, 0.0, d);                                          // pahlı kenar
          gl_FragColor = vec4(col, 1.0);
          #include <colorspace_fragment>
        }`,
    }));
    this.mesh.frustumCulled = false; root.add(this.mesh);
  }

  setQuality(t) {
    this.every = t.every; if (this.w === t.w) return; this.w = t.w; this.rt?.dispose();
    this.rt = new THREE.WebGLRenderTarget(t.w, Math.round(t.w / 3.6), { type: this.hdr ? THREE.HalfFloatType : THREE.UnsignedByteType, samples: t.samples }); this.u.t.value = this.rt.texture; this.n = 0;
  }

  /** Sürücü kamerasındayken, ana çizimden önce. ctx: { renderer, scene, terrain, view, spray, camera, root, lean } */
  render(ctx) {
    const { root, camera, renderer, scene, terrain, view, spray } = ctx, c = this.cam;
    const e = root.worldToLocal(this.u.uEye.value.copy(camera.position)); e.x -= ctx.lean * UPRIGHT.x; e.z -= ctx.lean * UPRIGHT.z; // aynalar dik ekrandaki göze göre ayarlı sayılır
    if (this.n++ % this.every) return;
    c.position.copy(AT).applyQuaternion(root.quaternion).add(root.position); c.quaternion.copy(root.quaternion).multiply(TILT); c.updateMatrixWorld();
    view.updateRear(c, this.n === 1);
    terrain.cull(c, 0.4);
    const px = spray.u.px, old = px.value, auto = renderer.shadowMap.autoUpdate; px.value = this.rt.height / (2 * Math.tan((c.fov * Math.PI) / 360));
    renderer.shadowMap.autoUpdate = false; renderer.setRenderTarget(this.rt); renderer.render(scene, c);
    renderer.setRenderTarget(null); renderer.shadowMap.autoUpdate = auto; px.value = old;
    terrain.cull(camera, terrain.lodScale);
  }
}
