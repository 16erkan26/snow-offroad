// Fizik anlık görüntüsünü görsel modele uygular. Fiziğe hiçbir şey yazmaz.
import * as THREE from 'three';
import { buildSuv, GAUGE } from './SuvModel.js';
import { Cockpit } from './Cockpit.js';
import { detail } from '../world/detail.js';
import { NOISE } from '../world/noise.js';
import { MOOD } from '../world/atmosphere.js';
import { S } from '../physics/PhysicsRunner.js';

const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _m = new THREE.Matrix4();
const _a = new THREE.Vector3(), _s = new THREE.Vector3(1, 1, 1);
const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0);

export class SuvView {
  constructor(scene, cfg, envMap) {
    this.cfg = cfg;
    const g = buildSuv();
    this.root = new THREE.Group();               // model uzayı (y=0 tekerlek altı)
    scene.add(this.root);
    const std = (o) => new THREE.MeshStandardMaterial({ vertexColors: true, envMap, ...o });
    this.dust = { value: 0.35 };                 // sürdükçe gövdeye yapışan kar
    const paint = this._dusty(new THREE.MeshPhysicalMaterial({ vertexColors: true, envMap, roughness: 0.42, metalness: 0.05, clearcoat: 1, clearcoatRoughness: 0.07, envMapIntensity: 0.95 }));
    const matte = std({ roughness: 0.78, envMapIntensity: 0.7 }), rubber = this._dusty(std({ roughness: 0.7, envMapIntensity: 0.7 }), true);
    const glass = this._dusty(std({ roughness: 0.05, metalness: 0.6, envMapIntensity: 1.25 }));
    const snow = detail(new THREE.MeshLambertMaterial({ vertexColors: true }), { scale: 2.2 });
    this.shiny = [[paint, 0.95], [matte, 0.7], [rubber, 0.7], [glass, 1.25]];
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
    add(g.hull, new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }), this.root).castShadow = true;
    add(g.lamps, new THREE.MeshBasicMaterial({ vertexColors: true }), this.root);
    add(g.rear, paint, this.exterior, true);
    add(g.glass, glass, this.exterior);
    add(g.snow, snow, this.exterior, true);
    add(g.tail, this.tailMat, this.exterior);
    add(g.interior, matte, this.cockpit);
    const column = new THREE.Group();
    column.position.set(0.38, 1.13, 0.31); column.rotation.x = 0.42;
    this.cockpit.add(column);
    this.steering = add(g.steering, matte, column);
    this.needle = add(g.needle, new THREE.MeshBasicMaterial({ vertexColors: true }), this.cockpit);
    this.needle.position.fromArray(GAUGE.center);

    const mirror = new THREE.MeshStandardMaterial({ envMap, color: 0xe8ecff, metalness: 1, roughness: 0.04 });
    add(g.mirrors, mirror, this.root); this.shiny.push([mirror, 1]);
    this.live = new Cockpit(this.root, this.cockpit);

    this.wheels = new THREE.InstancedMesh(g.wheel, rubber, 4);
    this.wheels.frustumCulled = false; this.wheels.receiveShadow = true;
    this.wheels.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.root.add(this.wheels);
    this.halo = this._halo();
    this.root.add(this.halo);

    const s = cfg.suspension, sag = (cfg.mass * 9.81) / 4 / s.stiffness;
    this.mountY = cfg.wheel.radius + s.rest - sag;
    this.sites = [[1, cfg.axleFront], [-1, cfg.axleFront], [1, cfg.axleRear], [-1, cfg.axleRear]];
    this.kmh = 0; this.brake = 0;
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
    this.hu = { px: { value: 800 }, brake: { value: 0 } };
    const p = new THREE.Points(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: this.hu,
      vertexShader: `attribute float kind; uniform float px, brake; varying vec3 vC;
        void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv;
          vec3 n = normalize(normalMatrix * vec3(0.0, 0.0, kind > 0.5 ? 1.0 : -1.0)); float f = smoothstep(0.0, 0.5, dot(n, normalize(-mv.xyz)));
          gl_PointSize = min(px * (kind > 0.5 ? 1.0 : 0.75 + brake * 0.45) / max(-mv.z, 0.3), 400.0);
          vC = (kind > 0.5 ? vec3(1.0, 0.78, 0.45) * 0.55 : vec3(1.0, 0.16, 0.08) * (0.4 + brake * 0.6)) * f; }`,
      fragmentShader: 'varying vec3 vC; void main(){ float r = length(gl_PointCoord - 0.5) * 2.0; float a = max(0.0, 1.0 - r); gl_FragColor = vec4(vC * a * a * 0.7, 1.0);\n#include <colorspace_fragment>\n}',
    }));
    p.frustumCulled = false; p.renderOrder = 14;
    return p;
  }

  update(st, dt, firstPerson, pixelHeight, fov, snowing, info) {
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
    this.live.update(dt, inside, Math.abs(st[S.SPEED]), snowing, info);
    this.steering.rotation.z = st[S.STEER] * 2.4;
    this.kmh += (Math.abs(st[S.SPEED]) * 3.6 - this.kmh) * Math.min(1, dt * 12);
    this.needle.rotation.z = GAUGE.angle(Math.min(120, this.kmh));
    this.brake += ((st[S.BRAKING] ? 1 : 0) - this.brake) * Math.min(1, dt * 14);
    this.tailMat.color.setRGB(1.0, 0.1 + this.brake * 0.22, 0.05 + this.brake * 0.12).multiplyScalar(0.75 + this.brake * 0.6);
    this.dust.value += (Math.min(1, 0.35 + Math.abs(st[S.SPEED]) * 0.06) - this.dust.value) * Math.min(1, dt * (0.02 + 0.06 * st[S.FRESH]));
    for (const [m, k] of this.shiny) m.envMapIntensity = k * (1 - 0.68 * MOOD.night.value);
    this.hu.brake.value = this.brake;
    this.hu.px.value = pixelHeight / (2 * Math.tan((fov * Math.PI) / 360));
    this.halo.visible = !inside;
  }
}
