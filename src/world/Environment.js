// Gün batımı gökyüzü, güneş, sis, aracı izleyen gölge ve ufuktaki dağlar.
import * as THREE from 'three';
import { createNoise2D, smoothstep, mulberry32, lerp } from '../core/math.js';
import { PAL, SKY_GLSL, HORIZON_GLSL, MOOD, CLOCK, horizonJS } from './atmosphere.js';
import { SUN_DIR } from './path.js';
import { NOISE } from './noise.js';

const _c = new THREE.Color();

export class Environment {
  constructor(scene, renderer, seed) {
    this.scene = scene;
    this.sunDir = new THREE.Vector3(...SUN_DIR).normalize();
    scene.fog = new THREE.FogExp2(PAL.cool, 0.0017);

    this.hemi = new THREE.HemisphereLight(PAL.hemiSky, PAL.hemiGround, 2.35);
    this.sun = new THREE.DirectionalLight(PAL.sun, 3.4);
    this.sun.castShadow = true;
    const s = this.sun.shadow;
    this.extent = 58;
    Object.assign(s.camera, { left: -this.extent, right: this.extent, top: 40, bottom: -30, near: 10, far: 420 });
    s.bias = -0.0006; s.normalBias = 0.09; s.radius = 3; s.intensity = 0.9;
    scene.add(this.hemi, this.sun, this.sun.target);
    this.setShadowSize(2048);

    this.sky = this._sky();
    scene.add(this.sky);
    this.mountains = this._mountains(seed);
    scene.add(this.mountains);
    this.fog = 1;

    this.reflect(renderer);

    this._r = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), this.sunDir).normalize();
    this._u = new THREE.Vector3().crossVectors(this.sunDir, this._r);
  }

  /** Araç boyası için gökyüzünden üretilen küçük yansıma haritası. Yalnızca ekran kartında yaşar: bağlam kaybından sonra fresh ile sıfırdan kurulur. */
  reflect(renderer, fresh = false) {
    if (fresh) this.pm = this.envRT = null; // eski nesneler kaybolan bağlamla birlikte gitti
    if (!this.pm) { this.pm = new THREE.PMREMGenerator(renderer); this.envScene = new THREE.Scene(); this.envScene.add(this._sky(true)); }
    const old = this.envRT;
    this.small.uNight.value = this.envNight = MOOD.night.value; this.small.uStorm.value = this.envStorm = MOOD.storm.value;
    this.envRT = this.pm.fromScene(this.envScene, 0.02, 0.1, 100); old?.dispose();
    return (this.envMap = this.envRT.texture);
  }
  /** Gün batımı, gece ve tipi arasında yansıma haritası eskidiyse true. */
  get stale() { return Math.abs(MOOD.night.value - this.envNight) > 0.12 || Math.abs(MOOD.storm.value - this.envStorm) > 0.2; }

  setShadowSize(n) {
    const s = this.sun.shadow;
    if (s.mapSize.x === n) return;
    s.mapSize.set(n, n);
    s.map?.dispose(); s.map = null;
  }

  /** night: 0..1, fog: bölgenin sis çarpanı. */
  setMood(night, fog, storm = 0, snow = 0) {
    MOOD.night.value = night; MOOD.storm.value = storm; this.fog = fog;
    this.scene.fog.color.setRGB(night, 0, 0, THREE.SRGBColorSpace);
    this.scene.fog.color.g = (this.time.value * 0.045) % 64; this.scene.fog.color.b = (this.time.value * 0.02) % 64;
    this.scene.fog.color.r = Math.min(1, this.scene.fog.color.r) + 2 * Math.round(storm * 100);
    this.scene.fog.density = 0.0017 * fog * (1 - 0.12 * night) * (1 + 0.35 * snow + 2.7 * storm * storm + 0.7 * storm);
    this.hemi.color.set(PAL.hemiSky).lerp(_c.set(0x7f9cff), night); this.hemi.groundColor.set(PAL.hemiGround).lerp(_c.set(0x6f83d6), night);
    this.hemi.intensity = lerp(2.35, 1.15, night) * (1 - 0.06 * storm);
    this.sun.color.set(PAL.sun).lerp(_c.set(0xb9d0ff), night); this.sun.intensity = lerp(3.4, 1.7, night) * (1 - 0.72 * storm);
  }

  _sky(small = false) {
    const m = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { uStorm: small ? { value: 0 } : MOOD.storm, uNight: small ? { value: 0 } : MOOD.night, uTime: small ? { value: 0 } : (this.time = { value: 0 }), uNoise: NOISE, uSmall: { value: small ? 1 : 0 } },
      vertexShader: 'varying vec3 vD; void main(){ vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: `
        varying vec3 vD; uniform float uNight, uTime, uSmall, uStorm;
        ${SKY_GLSL}
        uniform sampler2D uNoise;
        float h(vec2 p){ return fract(sin(dot(p, vec2(12.99,78.23))) * 43758.5); }
        float n(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
        // Bulut yoğunluğu: iri kümeler + parçalı kenarlar
        float cloud(vec2 q){ float t = uTime * 0.0011;
          float a = texture2D(uNoise, q * vec2(0.055, 0.1) + vec2(t, 0.0)).r, b = texture2D(uNoise, q * vec2(0.17, 0.27) + vec2(t * 1.6, 0.31)).g, c = texture2D(uNoise, q * vec2(0.6, 0.85) - vec2(t * 1.2, 0.0)).r;
          return a * 0.62 + b * 0.27 + c * 0.13; }
        void main(){
          vec3 d = normalize(vD), c = skyColor(d, uNight);
          if (d.y > 0.012) {
            // Kabarık bulutlar: güneşe bakan kenar altın-pembe parlar, karnı mor gölgede kalır
            vec2 q = d.xz / (d.y + 0.11), sd = normalize(SUN.xz);
            float a = cloud(q), b = cloud(q + sd * 0.5), s = max(dot(normalize(d.xz), sd), 0.0), k = smoothstep(0.47, 0.70, a);
            float lit = clamp(0.5 + (a - b) * 4.5, 0.0, 1.0), edge = k * (1.0 - k) * 4.0, warm = smoothstep(-0.1, 0.95, s) * (1.0 - smoothstep(0.12, 0.6, d.y));
            vec3 dark = mix(vec3(0.21, 0.20, 0.46), vec3(0.55, 0.27, 0.44), warm), hi = mix(vec3(0.62, 0.48, 0.80), vec3(1.35, 0.66, 0.42), warm);
            vec3 cc = mix(dark, hi, lit) + edge * mix(vec3(0.10, 0.07, 0.12), vec3(0.75, 0.38, 0.16), warm * warm);
            cc = mix(cc, mix(vec3(0.02, 0.035, 0.10), vec3(0.12, 0.17, 0.34), lit) + edge * 0.05, uNight);
            c = mix(c, cc, k * mix(0.78, 0.6, uNight) * smoothstep(0.02, 0.16, d.y));
          }
          // Güneş batar, yerine ay doğar
          float day = 1.0 - smoothstep(0.0, 0.5, uNight), moon = smoothstep(0.5, 1.0, uNight);
          float s = max(dot(d, normalize(SUN - vec3(0.0, uNight * 0.55, 0.0))), 0.0), m = max(dot(d, normalize(SUN + vec3(0.0, 0.12 * moon - 0.06, 0.0))), 0.0);
          c = mix(c, vec3(5.0, 3.9, 2.2), smoothstep(0.99925, 0.99945, s) * day * step(0.0, d.y));
          c += vec3(1.0, 0.55, 0.22) * pow(s, 500.0) * 0.5 * day;
          if (uNight > 0.01) {
            vec2 q = d.xz / (abs(d.y) + 0.35);
            vec2 g = q * 90.0, id = floor(g); float r = h(id);
            float star = step(0.965, r) * smoothstep(0.34, 0.05, length(fract(g) - 0.5 - (vec2(h(id + 3.1), h(id + 7.7)) - 0.5) * 0.4)) * (0.6 + 0.4 * sin(uTime * 2.0 + r * 900.0));
            float high = uNight * smoothstep(0.05, 0.3, d.y);
            c += star * high * vec3(0.8, 0.88, 1.0);
            // İnce yıldız tozu ve Samanyolu şeridi
            vec2 g2 = q * 210.0, id2 = floor(g2); float r2 = h(id2 + 5.0), mw = d.x * 0.62 + d.z * 0.36 - d.y * 0.52 + 0.34, band = exp(-mw * mw * 17.0), dust = texture2D(uNoise, q * 0.55).r * 0.6 + texture2D(uNoise, q * 1.9 + 0.2).g * 0.4;
            c += step(0.975 - 0.05 * band, r2) * smoothstep(0.42, 0.08, length(fract(g2) - 0.5)) * (0.20 + 0.45 * h(id2 + 8.0)) * high * mix(vec3(1.0, 0.86, 0.72), vec3(0.72, 0.84, 1.0), h(id2 + 2.0));
            c += band * smoothstep(0.30, 0.72, dust) * high * vec3(0.13, 0.15, 0.27);
            // Kayan yıldız: on saniyede bir, yarım saniye
            float sk = floor(uTime / 9.0), st = (uTime - sk * 9.0 - 2.0 - 4.0 * h(vec2(sk, 3.0))) / 0.75;
            if (st > 0.0 && st < 1.0 && h(vec2(sk, 8.0)) > 0.35) { vec2 a0 = vec2(h(vec2(sk, 1.0)) - 0.5, h(vec2(sk, 2.0)) - 0.2) * 1.7, dr = normalize(vec2(h(vec2(sk, 4.0)) - 0.5, -0.45)), rel = q - a0 - dr * st * 0.75; float al = clamp(dot(rel, -dr), 0.0, 0.24);
              c += smoothstep(0.0055, 0.0, length(rel + dr * al)) * (1.0 - al / 0.24) * sin(st * 3.1416) * high * vec3(1.7, 1.9, 2.3); }
            // Kutup ışığı: kıvrılan iki perde
            for (int i = 0; i < 2; i++) {
              float k = float(i); vec2 u = d.xz / (d.y + 0.22);
              float w = u.x * 0.35 + k * 1.7 + 0.55 * n(vec2(u.y * 1.1 + uTime * 0.035, k * 9.0)) + 0.18 * sin(u.y * 2.3 + uTime * 0.12 + k);
              float band = abs(fract(w) - 0.5), rays = 0.55 + 0.45 * n(vec2(u.y * 9.0 + uTime * 0.25, w * 2.0));
              float a = exp(-band * band * (46.0 + 40.0 * k)) * rays * smoothstep(0.06, 0.3, d.y) * (1.0 - smoothstep(0.55, 1.0, d.y));
              c += a * uNight * mix(vec3(0.1, 0.85, 0.5), vec3(0.42, 0.25, 0.85), smoothstep(0.25, 0.75, d.y) + k * 0.25) * 0.62;
            }
            c = mix(c, vec3(1.5, 1.6, 1.8) * (0.72 + 0.4 * n(d.xy * 260.0)), smoothstep(0.99935, 0.99955, m) * moon);
            c += vec3(0.45, 0.58, 0.9) * (pow(m, 700.0) * 0.5 + pow(m, 60.0) * 0.12) * moon;
          }
          if (uStorm > 0.004) { // kapalı gök: ufuktaki sisle aynı renge kavuşur, bulut dokusu hafifçe seçilir
            float cl = texture2D(uNoise, d.xz / (max(d.y, 0.0) + 0.3) * 0.12 + uTime * 0.002).r;
            vec3 v = veil(horizonColor(d, uNight), uNight, uStorm) * (1.0 - (0.10 + 0.22 * cl) * smoothstep(0.02, 0.5, d.y));
            c = mix(c, v, smoothstep(0.0, 0.85, uStorm) * mix(1.0, 0.94, smoothstep(0.1, 0.5, d.y))); }
          if (uSmall > 0.5) { // yansıma haritası: karlı zemin ve ufukta ağaç silüeti
            float tl = 0.05 + 0.11 * n(vec2(atan(d.x, d.z) * 9.0, 2.0)); c = mix(c, vec3(0.10, 0.12, 0.26), smoothstep(tl, tl - 0.03, d.y));
            c = mix(c, vec3(0.52, 0.56, 0.86), smoothstep(-0.01, -0.12, d.y));
          }
          gl_FragColor = vec4(c, 1.0);
          #include <colorspace_fragment>
        }`,
    });
    if (small) this.small = m.uniforms;
    const o = new THREE.Mesh(new THREE.IcosahedronGeometry(small ? 50 : 4200, small ? 2 : 3), m);
    o.frustumCulled = false;
    o.renderOrder = 5; // en son çiz: arazi arkasındaki pikseller boyanmaz
    return o;
  }

  /** Işığı ve sisi köşe rengine gömülmüş üç sıra dağ (tek draw call). */
  _mountains(seed) {
    const n = createNoise2D(seed + 99), rnd = mulberry32(seed + 3), pos = [], col = [];
    const snow = new THREE.Color(0x8fa0e2), rock = new THREE.Color(0x4f5a94), sh = new THREE.Color(0x5563ae), lit = new THREE.Color(0xffb0a0), haze = new THREE.Color(), c = new THREE.Color();
    const a = new THREE.Vector3(), b = new THREE.Vector3(), nn = new THREE.Vector3();
    const layers = [{ r: 1950, w: 480, h: 560, seg: 380, z: 0.36 }, { r: 2650, w: 620, h: 800, seg: 330, z: 0.5 }, { r: 3400, w: 640, h: 1080, seg: 270, z: 0.62 }];
    for (const L of layers) {
      const off = rnd() * 50, rows = 20, P = [];
      for (let j = 0; j <= rows; j++) for (let i = 0; i <= L.seg; i++) {
        const k = i % L.seg, an = ((k + (j % 2) * 0.5) / L.seg) * Math.PI * 2, t = j / rows;
        const r = L.r + (t - 0.5) * L.w * 2, ca = Math.cos(an), sa = Math.sin(an), cx = ca * 5, cz = sa * 5;
        const wx = cx * (r / L.r) + off, wz = cz * (r / L.r); // gerçek düzlem: sırtlar perde gibi dikine uzamaz
        const ridge = 1 - Math.abs(n(cx * 1.1 + off, cz * 1.1)) * 1.5, fine = 1 - Math.abs(n(wx * 3.1, wz * 3.1)) * 2, rib = 1 - Math.abs(n(wx * 6.5 + 9, wz * 6.5)) * 2;
        const peak = 0.38 + 0.42 * Math.max(0, ridge) + 0.17 * fine + 0.045 * rib;
        const prof = Math.sin(Math.min(1, t * 1.05) * Math.PI) ** 1.15;
        const toSun = (ca * SUN_DIR[0] + sa * SUN_DIR[2]) / Math.hypot(SUN_DIR[0], SUN_DIR[2]), gap = 1 - 0.72 * smoothstep(0.9, 0.985, toSun);
        P.push(new THREE.Vector3(ca * r, -30 + L.h * prof * peak * gap + (n(wx * 8, wz * 8) * 0.10 + n(wx * 17, wz * 17) * 0.04) * L.h * prof * gap, sa * r));
      }
      const W = L.seg + 1;
      const tri = (p, q, s) => {
        nn.crossVectors(a.subVectors(q, p), b.subVectors(s, p)).normalize();
        if (nn.y < 0) return tri(p, s, q);
        const y = (p.y + q.y + s.y) / 3 / L.h, l = Math.max(0, nn.dot(this.sunDir));
        horizonJS(p.x, p.z, haze);
        c.copy(rock).lerp(snow, Math.max(smoothstep(0.5, 0.75, nn.y), smoothstep(0.3, 0.6, y)));
        c.lerp(sh, (1 - smoothstep(0, 0.35, l)) * 0.65).lerp(lit, smoothstep(0.3, 0.85, l) * 0.6);
        c.lerp(haze, Math.min(0.95, L.z + (1 - smoothstep(0, 0.5, y)) * 0.42));
        for (const v of [p, q, s]) { pos.push(v.x, v.y, v.z); col.push(c.r, c.g, c.b); }
      };
      for (let j = 0; j < rows; j++) for (let i = 0; i < L.seg; i++) {
        const p = P[j * W + i], q = P[j * W + i + 1], s = P[(j + 1) * W + i], u = P[(j + 1) * W + i + 1];
        if (j & 1) { tri(p, s, u); tri(p, u, q); } else { tri(p, s, q); tri(q, s, u); }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    const mat = new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, side: THREE.DoubleSide });
    mat.onBeforeCompile = (s) => { // gece: pembe tonlar ay ışığı mavisine döner
      s.uniforms.uNight = MOOD.night; s.uniforms.uStorm = MOOD.storm; s.uniforms.uNoise = NOISE;
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vMp;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvMp = position;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nuniform float uNight, uStorm; uniform sampler2D uNoise; varying vec3 vMp;${HORIZON_GLSL}`)
        .replace('#include <color_fragment>', '#include <color_fragment>\n{ vec2 mu = vec2(vMp.x - vMp.z, vMp.y * 1.3); float mg = texture2D(uNoise, mu * 0.0017).b * 0.6 + texture2D(uNoise, mu * 0.006 + 0.3).r * 0.4; diffuseColor.rgb *= 0.80 + 0.38 * mg; }\n{ float l = dot(diffuseColor.rgb, vec3(0.3, 0.4, 0.3)); diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.02, 0.05, 0.16), vec3(0.16, 0.27, 0.56), smoothstep(0.1, 0.6, l)), uNight); diffuseColor.rgb = mix(diffuseColor.rgb, veil(horizonColor(vMp, uNight), uNight, uStorm), smoothstep(0.0, 0.7, uStorm)); }');
    };
    const m = new THREE.Mesh(g, mat);
    m.frustumCulled = false; m.renderOrder = 4;
    return m;
  }

  update(camera, focus, dt = 0) {
    this.sky.position.copy(camera.position);
    this.time.value = (this.time.value + dt) % CLOCK;
    // Ufuk dağları aracı izler: yol ne kadar uzasa da ufuk hep doludur
    this.my = this.my === undefined || Math.abs(this.my - camera.position.y) > 60 ? camera.position.y : lerp(this.my, camera.position.y, 1 - Math.exp(-dt * 0.3));
    this.mountains.position.set(camera.position.x, this.my - 45, camera.position.z);
    // Gölge kutusunu doku pikseline oturt: hareket ederken gölge titremez
    const pr = (this.extent * 2) / this.sun.shadow.mapSize.x, pu = 70 / this.sun.shadow.mapSize.y, t = this.sun.target.position;
    const r = Math.round(focus.dot(this._r) / pr) * pr, u = Math.round(focus.dot(this._u) / pu) * pu;
    t.copy(this._r).multiplyScalar(r).addScaledVector(this._u, u).addScaledVector(this.sunDir, focus.dot(this.sunDir));
    this.sun.position.copy(t).addScaledVector(this.sunDir, 220);
    this.sun.target.updateMatrixWorld();
  }
}
