// Fizik anlık görüntüsünü görsel modele uygular. Fiziğe hiçbir şey yazmaz.
import * as THREE from 'three';
import { buildSuv, buildWheel, repaint } from './SuvModel.js';
import { buildInterior, buildSteeringWheel, cabinMaterial, setKind } from './Interior.js';
import { Mirrors, MIRROR, MIRROR_N } from './Mirrors.js';
import { Charm } from './Charm.js';
import { MeshBuilder } from '../core/MeshBuilder.js';
import { onlyMain } from '../core/layers.js';
import { SUN_DIR } from '../world/path.js';
import { Cockpit } from './Cockpit.js';
import { detail } from '../world/detail.js';
import { NOISE } from '../world/noise.js';
import { MOOD, REFLECT_GLSL } from '../world/atmosphere.js';
import { S } from '../physics/PhysicsRunner.js';

const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _m = new THREE.Matrix4();
const _a = new THREE.Vector3(), _s = new THREE.Vector3(1, 1, 1);
const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0);

export class SuvView {
  constructor(scene, cfg, envMap, hdr) {
    this.cfg = cfg;
    const g = buildSuv();
    this.root = new THREE.Group();               // model uzayı (y=0 tekerlek altı)
    scene.add(this.root);
    const std = (o) => new THREE.MeshStandardMaterial({ vertexColors: true, envMap, ...o });
    this.dust = { value: 0.35 };                 // sürdükçe gövdeye yapışan kar
    const paint = this._dusty(new THREE.MeshPhysicalMaterial({ vertexColors: true, envMap, roughness: 0.42, metalness: 0.05, clearcoat: 1, clearcoatRoughness: 0.07, envMapIntensity: 0.95 }));
    const rubber = this._dusty(std({ roughness: 0.7, envMapIntensity: 0.7 }), true);
    const glass = this._glass(std({ roughness: 0.05, metalness: 0.6, envMapIntensity: 0.35 }));
    const snow = detail(new THREE.MeshLambertMaterial({ vertexColors: true }), { scale: 2.2, real: false });
    this.shiny = [[paint, 0.95], [rubber, 0.7], [glass, 0.35]];
    this.tailMat = new THREE.MeshBasicMaterial({ vertexColors: true });

    this.exterior = new THREE.Group(); this.cockpit = new THREE.Group();
    this.root.add(this.exterior, this.cockpit);
    const add = (geo, mat, parent, lit = false) => {
      const m = new THREE.Mesh(geo, mat);
      m.receiveShadow = lit;
      parent.add(m);
      return m;
    };
    add(g.front, paint, this.root, true);
    const ghost = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }); add(g.hull, ghost, this.root).castShadow = true;
    this.bags = [add(g.bags, paint, this.exterior, true), add(g.bagSnow, snow, this.exterior, true), add(g.bagHull, ghost, this.root)]; this.bags[2].castShadow = true; this.rack = add(g.rack, paint, this.exterior, true);
    this.lampMat = new THREE.MeshBasicMaterial({ vertexColors: true }); this.bar = [add(g.bar, paint, this.exterior, true), add(g.barLens, this.lampMat, this.exterior)];
    add(g.lamps, this.lampMat, this.root);
    add(g.rear, paint, this.exterior, true);
    add(g.glass, glass, this.exterior);
    add(g.snow, snow, this.exterior, true);
    add(g.tail, this.tailMat, this.exterior);
    const column = new THREE.Group();
    column.position.set(0.38, 1.152, 0.305); column.rotation.x = 0.42; column.updateMatrix(); this.column = column;
    this.cockpit.add(column);
    const shared = (this.cabinU = { uSunC: { value: new THREE.Vector3(0, 1, 0) } }), inner = cabinMaterial(envMap, shared, new THREE.Matrix4()), wheelMat = cabinMaterial(envMap, shared, (this.wheelLocal = new THREE.Matrix4()));
    this.shiny.push([inner, 0.75], [wheelMat, 0.75]);
    const interior = add(buildInterior(), inner, this.cockpit); this.painted = [g.front, g.rear, interior.geometry];
    this.steering = add(buildSteeringWheel(), wheelMat, column);
    // Dikiz aynasının gövdesi: camı sürücüye dönük
    const shell = new MeshBuilder(); setKind(shell, 'gloss').rbox(MIRROR.w, MIRROR.h, 0.042, 0, 0, 0, 0x14161f, 0.02, 0, 0, 0, 3);
    const stem = new MeshBuilder(); setKind(stem, 'plastic').tube([0, MIRROR.y + 0.02, MIRROR.z + 0.015], [0, 1.815, 0.42], 0.011, 0x14161f, 8);
    const body = add(shell.build(), cabinMaterial(envMap, shared, new THREE.Matrix4()), this.cockpit); body.position.set(MIRROR.x, MIRROR.y, MIRROR.z); body.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, -1), MIRROR_N); body.updateMatrix(); this.shiny.push([body.material, 0.75]);
    body.material.onBeforeCompile = ((old) => (s) => { old(s); s.uniforms.uLocal.value = body.matrix; })(body.material.onBeforeCompile);
    add(stem.build(), inner, this.cockpit);
    this.mirrors = new Mirrors(this.cockpit, hdr);
    this.charm = new Charm(this.cockpit, envMap); this.shiny.push([this.charm.mat, 0.9], [this.charm.ring.material, 1]);

    const mirror = new THREE.MeshStandardMaterial({ envMap, color: 0xe8ecff, metalness: 1, roughness: 0.04 });
    add(g.mirrors, mirror, this.exterior); this.shiny.push([mirror, 1]);
    this.live = new Cockpit(this.root, this.cockpit);

    this.wheels = new THREE.InstancedMesh((this.rims = { gumus: buildWheel() }).gumus, rubber, 4);
    this.wheels.frustumCulled = false; this.wheels.receiveShadow = true;
    this.wheels.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.root.add(this.wheels);
    this.halo = this._halo();
    this.root.add(this.halo); this.beams = this._beams(); this.root.add(this.beams); this.lamp = 0.7;

    const s = cfg.suspension, sag = (cfg.mass * 9.81) / 4 / s.stiffness;
    this.mountY = cfg.wheel.radius + s.rest - sag;
    this.sites = [[1, cfg.axleFront], [-1, cfg.axleFront], [1, cfg.axleRear], [-1, cfg.axleRear]];
    this.brake = 0; this.rpm = 0;
    onlyMain(this.root); // aynalar aracın kendisini çizmez
    this.cockpit.traverse((o) => { if (o.isMesh && !o.material.transparent) o.renderOrder = -2; }); // kabin önce çizilir: arkasında kalan kar boşuna boyanmaz
  }

  /** Garaj seçimlerini uygula: { bodyColor, rim, rack, bar, heartColor, text } */
  dress(o) {
    this.barOn = o.bar === 'var';
    if (this.color !== o.bodyColor) { this.color = o.bodyColor; for (const g of [...this.painted, ...Object.values(this.rims)]) repaint(g, o.bodyColor); this.mirrors.u.uBody.value.set(o.bodyColor).multiplyScalar(0.9); }
    if (!this.rims[o.rim]) { this.rims[o.rim] = buildWheel(o.rim); repaint(this.rims[o.rim], o.bodyColor); }
    this.wheels.geometry = this.rims[o.rim]; for (const m of this.bags) m.visible = o.rack === 'dolu'; this.rack.visible = o.rack !== 'yok'; for (const m of this.bar) m.visible = this.barOn;
    this.charm.dress(o.heartColor, o.text);
  }

  /** Yağan karda ve sisli havada görünen iki ışık huzmesi. */
  _beams() {
    const P = [], N = [], T = [], n = 22, L = 13; for (const x of [0.55, -0.55]) for (let i = 0; i < n; i++) { const v = (a, z) => { const t = (a / n) * 6.2832, r = 0.11 + z * 2.0; P.push(x * (1 + z * 1.2) + Math.cos(t) * r, 0.92 - z * 0.35 + Math.sin(t) * r * 0.72, 2.2 + z * L); N.push(Math.cos(t), Math.sin(t), 0); T.push(z); }; v(i, 0); v(i + 1, 0); v(i + 1, 1); v(i, 0); v(i + 1, 1); v(i, 1); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('along', new THREE.Float32BufferAttribute(T, 1)); this.bu = { k: { value: 0 } };
    const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: this.bu,
      vertexShader: 'attribute float along; varying float vZ, vF; void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); vZ = along; vF = abs(dot(normalize(normalMatrix * normal), normalize(mv.xyz))); gl_Position = projectionMatrix * mv; }',
      fragmentShader: 'varying float vZ, vF; uniform float k; void main(){ float a = k * pow(1.0 - vZ, 2.2) * vF * vF; gl_FragColor = vec4(vec3(1.0, 0.82, 0.55) * a, 1.0);\n#include <colorspace_fragment>\n}' }));
    m.frustumCulled = false; m.renderOrder = 13; return m;
  }

  /** Cam: bakış açısına göre güçlenen net çevre yansıması; altta tozlanan kar. */
  _glass(m) {
    this._dusty(m); const base = m.onBeforeCompile;
    m.customProgramCacheKey = () => 'cam';
    m.onBeforeCompile = (s) => {
      base(s); s.uniforms.uNight = MOOD.night; s.uniforms.uStorm = MOOD.storm;
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nuniform float uNight, uStorm;${REFLECT_GLSL}`)
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
{ vec3 V = normalize((vec4(vViewPosition, 0.0) * viewMatrix).xyz), N = normalize((vec4(normal, 0.0) * viewMatrix).xyz); float f = 0.24 + 0.76 * pow(1.0 - clamp(dot(V, N), 0.0, 1.0), 3.0);
  vec3 R = reflect(-V, N); R.y = R.y * 0.45 + (vOp.y - 1.42) * 1.1 + 0.10; // hafif bombeli cam: altta orman, üstte gökyüzü görünür
  totalEmissiveRadiance += min(mirrorWorld(normalize(R), uNight, uStorm), vec3(1.6)) * f * (1.0 - gDust); }`);
    };
    return m;
  }

  /** Yansıma haritası yeniden üretildiğinde bütün parlak malzemelere ver. */
  setEnv(map) { for (const [m] of this.shiny) m.envMap = map; }

  /** Boyanın alt yanına ve arkasına yapışan toz kar; yakında ince metalik pul. */
  _dusty(m, wheel = false) {
    m.customProgramCacheKey = () => 'dusty' + wheel;
    m.onBeforeCompile = (s) => {
      s.uniforms.uNoise = NOISE; s.uniforms.uDust = this.dust;
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vOp, vOn;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvOp = position; vOn = normal;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vOp, vOn; uniform sampler2D uNoise; uniform float uDust; float gDust;')
        .replace('#include <color_fragment>', `#include <color_fragment>
{ vec3 w = abs(vOn); vec2 q = w.x > max(w.y, w.z) ? vOp.zy : w.y > w.z ? vOp.xz : vOp.xy; float n = texture2D(uNoise, q * 0.31).r * 0.6 + texture2D(uNoise, q * 1.7).a * 0.4;
  ${wheel ? 'gDust = smoothstep(0.62, 0.40, 1.0 - n) * smoothstep(0.27, 0.36, length(vOp.yz)) * uDust * 0.85;'
    : 'float low = smoothstep(1.02, 0.52, vOp.y) * 0.62 + smoothstep(-1.5, -2.25, vOp.z) * 0.40 + smoothstep(0.55, 0.95, vOn.y) * smoothstep(0.9, 1.2, vOp.y) * 0.22; gDust = smoothstep(0.60, 1.05, low * uDust + n * 0.62);'}
  diffuseColor.rgb = mix(diffuseColor.rgb * (0.9 + 0.14 * smoothstep(0.4, 1.0, vOp.y)), vec3(0.86, 0.89, 1.0), gDust * 0.8); }`)
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.95, gDust);')
        .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor *= 1.0 - gDust;')
        .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n#ifdef USE_CLEARCOAT\nmaterial.clearcoat *= 1.0 - gDust;\n#endif');
    };
    return m;
  }

  /** Far ve stop lambalarının yumuşak ışık halesi (tek draw call). */
  _halo() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([0.72, 0.95, -2.2, -0.72, 0.95, -2.2, 0.55, 0.92, 2.26, -0.55, 0.92, 2.26], 3));
    g.setAttribute('kind', new THREE.Float32BufferAttribute([0, 0, 1, 1], 1));
    this.hu = { px: { value: 800 }, brake: { value: 0 }, lamp: { value: 1 } };
    const p = new THREE.Points(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: this.hu,
      vertexShader: `attribute float kind; uniform float px, brake, lamp; varying vec3 vC;
        void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv;
          vec3 n = normalize(normalMatrix * vec3(0.0, 0.0, kind > 0.5 ? 1.0 : -1.0)); float f = smoothstep(0.0, 0.5, dot(n, normalize(-mv.xyz)));
          gl_PointSize = min(px * (kind > 0.5 ? 1.0 : 0.75 + brake * 0.45) / max(-mv.z, 0.3), 400.0);
          vC = (kind > 0.5 ? vec3(1.0, 0.78, 0.45) * 0.55 * lamp : vec3(1.0, 0.16, 0.08) * (0.4 + brake * 0.6)) * f; }`,
      fragmentShader: 'varying vec3 vC; void main(){ float r = length(gl_PointCoord - 0.5) * 2.0; float a = max(0.0, 1.0 - r); gl_FragColor = vec4(vC * a * a * 0.7, 1.0);\n#include <colorspace_fragment>\n}',
    }));
    p.frustumCulled = false; p.renderOrder = 14;
    return p;
  }

  /** head: araçtakilerin hissettiği ivme (HeadMotion) */
  update(st, dt, firstPerson, pixelHeight, fov, snowing, info, head, cabin, beamK = 0) {
    const r = this.root, c = this.cfg;
    r.quaternion.set(st[S.QUAT], st[S.QUAT + 1], st[S.QUAT + 2], st[S.QUAT + 3]);
    // Fizik konumu ağırlık merkezidir; model kökü tekerlek altı hizasındadır
    r.position.set(-c.com.x, -c.com.y, -c.com.z).applyQuaternion(r.quaternion);
    r.position.x += st[0]; r.position.y += st[1]; r.position.z += st[2];

    this.sites.forEach(([side, z], i) => {
      const k = S.WHEEL + i * S.WHEEL_STRIDE;
      // Önce direksiyon (Y), sonra dönüş (X). Sağ taraf 180° çevrilir, dönüş işareti tersine döner.
      _q.setFromAxisAngle(Y, st[k + 1] + (side < 0 ? Math.PI : 0));
      _q2.setFromAxisAngle(X, st[k + 2] * side);
      this.wheels.setMatrixAt(i, _m.compose(_a.set(side * c.halfTrack, this.mountY - st[k], z), _q.multiply(_q2), _s));
    });
    this.wheels.instanceMatrix.needsUpdate = true;

    // Kamera camdan geçerken dış kabuk ile kabin yer değiştirir
    const inside = firstPerson > 0.86;
    this.exterior.visible = !inside; this.cockpit.visible = inside;
    const v = Math.abs(st[S.SPEED]);
    this.live.update(dt, inside, v, snowing, info, st[S.GEAR] < 0 ? 'R' : 'D', this.rpm || 800 + (v / 27) * 2800, cabin);
    this.steering.rotation.z = st[S.STEER] * 2.4;
    if (inside) {
      this.steering.updateMatrix(); this.wheelLocal.multiplyMatrices(this.column.matrix, this.steering.matrix);
      this.cabinU.uSunC.value.set(...SUN_DIR).normalize().applyQuaternion(_q.copy(r.quaternion).invert());
    }
    this.charm.update(Math.min(dt, 0.1), r.quaternion, head.ax, head.ay, head.az, v);
    this.brake += ((st[S.BRAKING] ? 1 : 0) - this.brake) * Math.min(1, dt * 14);
    this.tailMat.color.setRGB(1.0, 0.1 + this.brake * 0.22, 0.05 + this.brake * 0.12).multiplyScalar(0.75 + this.brake * 0.6);
    this.dust.value += (Math.min(1, 0.35 + Math.abs(st[S.SPEED]) * 0.06) - this.dust.value) * Math.min(1, dt * (0.02 + 0.06 * st[S.FRESH]));
    for (const [m, k] of this.shiny) m.envMapIntensity = k;
    this.hu.brake.value = this.brake; this.hu.lamp.value = Math.min(1.5, this.lamp / 0.8); this.lampMat.color.setScalar(this.lamp ? 0.85 + Math.min(0.6, this.lamp * 0.2) : 0.34); this.bu.k.value = beamK; this.beams.visible = beamK > 0.01;
    this.hu.px.value = pixelHeight / (2 * Math.tan((fov * Math.PI) / 360));
    this.halo.visible = !inside;
  }
}
