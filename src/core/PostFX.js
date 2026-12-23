// Sinema hattı: sahne geniş ışık aralığında (HDR) çizilir; ışıma, güneş huzmesi, yumuşak parlaklık
// eğrisi, hafif keskinlik ve kenar kararması tek son geçişte uygulanır.
import * as THREE from 'three';
import { SUN_DIR } from '../world/path.js';
import { MOOD } from '../world/atmosphere.js';

const VERT = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const _v = new THREE.Vector3(), _f = new THREE.Vector3();

/** Cihaz geniş aralıklı hedefe çizebiliyor mu? (Bütün WebGL2'li iPhone'lar çizebilir.) */
export function hdrSupported() {
  const gl = document.createElement('canvas').getContext('webgl2');
  const ok = !!gl && !!(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'));
  gl?.getExtension('WEBGL_lose_context')?.loseContext();
  return ok;
}

export class PostFX {
  constructor(renderer) {
    this.r = renderer; this.w = this.h = 0;
    this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2));
    this.quad = new THREE.Mesh(g); this.quad.frustumCulled = false;
    this.scene = new THREE.Scene(); this.scene.add(this.quad); this.scene.matrixWorldAutoUpdate = false;
    const mat = (frag, u, o) => new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: `varying vec2 vUv;\n${frag}`, uniforms: u, depthTest: false, depthWrite: false, toneMapped: false, ...o });
    const tex = () => ({ value: null }), v2 = () => ({ value: new THREE.Vector2() });
    // Parlak bölgeleri ayır; tek piksellik parıltılar titremesin diye ağırlıklı ortala
    this.pre = mat(`uniform sampler2D t; uniform vec2 px;
      vec4 s(vec2 o){ vec3 c = min(texture2D(t, vUv + o * px).rgb, vec3(12.0)); float m = max(c.r, max(c.g, c.b)); c *= smoothstep(0.62, 1.25, m); return vec4(c, 1.0) / (1.0 + m); }
      void main(){ vec4 a = s(vec2(-1.0)) + s(vec2(1.0, -1.0)) + s(vec2(-1.0, 1.0)) + s(vec2(1.0)); gl_FragColor = vec4(a.rgb / a.a, 1.0); }`, { t: tex(), px: v2() });
    this.down = mat(`uniform sampler2D t; uniform vec2 px;
      void main(){ vec3 c = texture2D(t, vUv).rgb * 0.5; for (int i = 0; i < 4; i++) { vec2 o = vec2(i < 2 ? -1.0 : 1.0, (i & 1) == 0 ? -1.0 : 1.0); c += texture2D(t, vUv + o * px).rgb * 0.125; } gl_FragColor = vec4(c, 1.0); }`, { t: tex(), px: v2() });
    this.up = mat(`uniform sampler2D t; uniform vec2 px; uniform float k;
      void main(){ vec3 c = texture2D(t, vUv).rgb * 0.25; for (int i = 0; i < 4; i++) { vec2 o = vec2(i < 2 ? -1.0 : 1.0, (i & 1) == 0 ? -1.0 : 1.0); c += texture2D(t, vUv + o * px).rgb * 0.125 + texture2D(t, vUv + vec2(o.x + o.y, o.x - o.y) * 0.5 * px).rgb * 0.0625; } gl_FragColor = vec4(c * k, 1.0); }`, { t: tex(), px: v2(), k: { value: 1 } }, { blending: THREE.AdditiveBlending, transparent: true });
    // Güneşten dışarı doğru iki geçişli ışınsal bulanıklık: ağaçların arasından süzülen huzmeler
    this.ray = mat(`uniform sampler2D t; uniform vec2 sun; uniform float len, asp;
      void main(){ vec2 d = (sun - vUv) * len / 8.0; vec3 c = vec3(0.0); vec2 p = vUv; float w = 1.0, s = 0.0;
        for (int i = 0; i < 8; i++) { vec2 e = (p - sun) * vec2(asp, 1.0); c += texture2D(t, p).rgb * w * exp(-dot(e, e) * 5.0); s += w; w *= 0.92; p += d; }
        gl_FragColor = vec4(c / s, 1.0); }`, { t: tex(), sun: v2(), len: { value: 1 }, asp: { value: 1 } });
    // Temas gölgesi: derinlikten yarı çözünürlükte hesaplanır; ağaç dibi, araç altı, kaya kenarı yere oturur
    const DEPTH = `uniform highp sampler2D td; uniform vec4 proj; float lin(vec2 u){ return proj.x / (texture2D(td, u).x * 2.0 - 1.0 + proj.y); }
      vec3 pos(vec2 u){ u = (clamp(floor(u / px), vec2(0.0), floor(1.0 / px + 0.5) - 1.0) + 0.5) * px; float z = lin(u); // piksel ortası: yoksa düz yer kendini gölgeler
        return vec3((u * 2.0 - 1.0) * proj.zw * z, -z); }`;
    this.ao = mat(`uniform vec2 px; ${DEPTH} uniform sampler2D t;
      void main(){
        vec2 c0 = (floor(gl_FragCoord.xy) * 2.0 + 0.5) * px; // tam bir piksel ortası: tek sayılı ekranlarda çizgilenme olmaz
        vec3 p = pos(c0); float z = -p.z; if (z > 70.0) { gl_FragColor = vec4(1.0, 1.0, 1.0, 1.0); return; }
        vec3 l = pos(c0 - vec2(px.x, 0.0)), r = pos(c0 + vec2(px.x, 0.0)), d = pos(c0 - vec2(0.0, px.y)), u = pos(c0 + vec2(0.0, px.y));
        vec3 n = normalize(cross(abs(l.z - p.z) < abs(r.z - p.z) ? p - l : r - p, abs(d.z - p.z) < abs(u.z - p.z) ? p - d : u - p));
        float R = 0.35 + z * 0.035, s = 0.0; ivec2 g = ivec2(gl_FragCoord.xy) & 3; float j = float(((g.x ^ g.y) & 1) * 8 + (g.y & 1) * 4 + ((g.x ^ g.y) >> 1) * 2 + (g.y >> 1)) / 16.0, a = 6.2832 * j; // 4×4 desen: bulanıklık tam bir deseni ortalar
        vec2 k = min(R / (proj.zw * z) * 0.5, vec2(0.12));
        for (int i = 0; i < 9; i++) { float f = (float(i) + 0.25 + 0.5 * fract(j * 7.0 + 0.4)) / 9.0; a += 2.39996; vec3 v = pos(c0 + vec2(cos(a), sin(a)) * k * sqrt(f)) - p;
          float q = dot(v, v); s += max(dot(v, n) - 0.0025 * z - 0.015, 0.0) / (q + 0.02) * smoothstep(R * R * 2.2, 0.0, q) * R; }
        gl_FragColor = vec4(mix(clamp(1.0 - s * 0.30, 0.0, 1.0), 1.0, smoothstep(35.0, 70.0, z)), min(z / 70.0, 1.0), 0.0, 1.0); }`, { t: tex(), td: tex(), px: v2(), proj: { value: new THREE.Vector4() } });
    this.aoBlur = mat(`uniform sampler2D t; uniform vec2 px;
      void main(){ vec2 c = texture2D(t, vUv).rg; float s = c.r, w = 1.0; for (int y = -2; y < 2; y++) for (int x = -2; x < 2; x++) { if (x == 0 && y == 0) continue;
        vec2 q = texture2D(t, vUv + vec2(float(x), float(y)) * px).rg; float k = max(0.0, 1.0 - abs(q.g - c.g) / (0.004 + c.g * 0.04)); s += q.r * k; w += k; } gl_FragColor = vec4(s / w, c.g, 0.0, 1.0); }`, { t: tex(), px: v2() });
    this.fin = mat(`uniform sampler2D ta; uniform float ao; uniform sampler2D t, tb, tr; uniform vec2 px; uniform float rays, night, sharp;
      float ign(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
      vec3 soft(vec3 c){ float m = max(c.r, max(c.g, c.b)); if (m <= 0.68) return c; float n = 0.68 + 0.32 * (1.0 - exp(-(m - 0.68) / 0.46)); return mix(c * n / m, vec3(n), smoothstep(1.0, 6.0, m) * 0.6); }
      void main(){
        vec3 c = texture2D(t, vUv).rgb;
        if (sharp > 0.0) {
          vec3 a = texture2D(t, vUv + vec2(px.x, 0.0)).rgb, b = texture2D(t, vUv - vec2(px.x, 0.0)).rgb, d = texture2D(t, vUv + vec2(0.0, px.y)).rgb, e = texture2D(t, vUv - vec2(0.0, px.y)).rgb;
          vec3 lo = min(c, min(min(a, b), min(d, e))), hi = max(c, max(max(a, b), max(d, e)));
          c = clamp(c + (c - (a + b + d + e) * 0.25) * sharp, lo, hi);                       // halka yapmayan keskinlik
        }
        if (ao > 0.0) c *= mix(vec3(1.0), vec3(0.34, 0.38, 0.56), (1.0 - texture2D(ta, vUv).r) * ao * (1.0 - smoothstep(0.9, 1.6, max(c.r, max(c.g, c.b))))); // ışıklı yer kararmaz
        c += texture2D(tb, vUv).rgb * mix(0.10, 0.17, night);
        if (rays > 0.0) c += texture2D(tr, vUv).rgb * rays * vec3(1.0, 0.8, 0.62);
        float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
        c = max(mix(vec3(l), c, 1.10), 0.0);
        c = mix(c, c * c * (3.0 - 2.0 * min(c, vec3(1.0))), 0.22 * (1.0 - smoothstep(0.45, 1.0, l)));             // hafif karşıtlık
        vec2 q = vUv - 0.5; c *= 1.0 - dot(q, q) * 0.34;
        gl_FragColor = vec4(soft(c), 1.0);
        #include <colorspace_fragment>
        gl_FragColor.rgb += (ign(gl_FragCoord.xy) - 0.5) / 255.0;                              // gökyüzünde renk bantlarını önler
      }`, { ta: tex(), ao: { value: 0 }, t: tex(), tb: tex(), tr: tex(), px: v2(), rays: { value: 0 }, night: MOOD.night, sharp: { value: 0.35 } });
  }

  /** Piksel boyutu ve kalite: samples kenar yumuşatma, rays huzme, ao temas gölgesi açık/kapalı. */
  setSize(w, h, samples, rays, ao) {
    this.useRays = rays;
    if (w === this.w && h === this.h && samples === this.samples && ao === this.useAO) return;
    this.w = w; this.h = h; this.useAO = ao; this.samples = samples;
    this.dispose();
    const rt = (s, o) => new THREE.WebGLRenderTarget(Math.max(2, Math.ceil(w / s)), Math.max(2, Math.ceil(h / s)), { type: THREE.HalfFloatType, depthBuffer: false, ...o });
    this.main = rt(1, { depthBuffer: true, samples, ...(ao ? { depthTexture: new THREE.DepthTexture(Math.max(2, Math.ceil(w)), Math.max(2, Math.ceil(h))) } : {}) });
    this.aoT = ao ? [0, 1].map(() => rt(2, { type: THREE.UnsignedByteType })) : null;
    this.mip = [4, 8, 16, 32, 64].map((s) => rt(s));
    this.half = rt(2);
    this.rays = [rt(4), rt(4)];
  }
  dispose() { this.main?.depthTexture?.dispose(); for (const t of [this.main, ...(this.aoT || []), this.half, ...(this.mip || []), ...(this.rays || [])]) t?.dispose(); }

  _pass(m, src, dst, clear = true) {
    this.quad.material = m; m.uniforms.t.value = src.texture; m.uniforms.px?.value.set(1 / src.width, 1 / src.height);
    this.r.setRenderTarget(dst); const a = this.r.autoClear; this.r.autoClear = clear;
    this.r.render(this.scene, this.cam); this.r.autoClear = a;
  }

  render(scene, camera) {
    const { r, mip } = this, night = MOOD.night.value;
    r.setRenderTarget(this.main); r.render(scene, camera);
    r.shadowMap.autoUpdate = false;
    if (this.useAO) {
      const e = camera.projectionMatrix.elements, u = this.ao.uniforms;
      u.td.value = this.main.depthTexture; u.proj.value.set(e[14], e[10], 1 / e[0], 1 / e[5]);
      this._pass(this.ao, this.main, this.aoT[0]); this._pass(this.aoBlur, this.aoT[0], this.aoT[1]);
      this.fin.uniforms.ta.value = this.aoT[1].texture;
    }
    this.fin.uniforms.ao.value = this.useAO ? 0.85 : 0;
    this._pass(this.pre, this.main, this.half);
    this._pass(this.down, this.half, mip[0]);
    for (let i = 1; i < mip.length; i++) this._pass(this.down, mip[i - 1], mip[i]);
    // Huzme: güneş önümüzdeyse
    _f.set(0, 0, -1).applyQuaternion(camera.quaternion);
    const face = _f.x * SUN_DIR[0] + _f.y * SUN_DIR[1] + _f.z * SUN_DIR[2];
    let k = this.useRays ? Math.max(0, Math.min(1, (face - 0.25) / 0.4)) * (1 - 0.75 * night) * (1 - MOOD.storm.value) * 0.5 : 0;
    if (k > 0.004) {
      _v.set(...SUN_DIR).normalize().multiplyScalar(1000).add(camera.position).project(camera);
      const u = this.ray.uniforms; u.sun.value.set(_v.x * 0.5 + 0.5, _v.y * 0.5 + 0.5); u.asp.value = this.w / this.h;
      u.len.value = 0.75; this._pass(this.ray, mip[0], this.rays[0]);
      u.len.value = 0.75 / 8; this._pass(this.ray, this.rays[0], this.rays[1]);
    } else k = 0;
    for (let i = mip.length - 1; i > 0; i--) { this.up.uniforms.k.value = 0.9; this._pass(this.up, mip[i], mip[i - 1], false); }
    const f = this.fin.uniforms; f.tb.value = mip[0].texture; f.tr.value = this.rays[1].texture; f.rays.value = k;
    this._pass(this.fin, this.main, null);
    r.shadowMap.autoUpdate = true;
  }
}
