// Karın çizimi. Üç katman aynı gölgelendiriciyi kullanır ve köşeleri yükseklik dokusundan alır:
//  - ufuk: 8 m'lik geniş pencere (3.5 km), yakın pencerenin dışında kalan yer
//  - yakın arazi: 2 m'lik pencere, 128 m'lik karolar + LOD
//  - yama: aracı izleyen iç içe üç ızgara (12.5 / 25 / 50 cm); SnowField izlerini gerçek geometri
//    olarak kabartır. Yamanın altında kalan arazi aşağı çekilir.
// Gölgelendirici "yerel" koordinatla çalışır (dünya - uOrg): yüzlerce km'de bile titremez.
import * as THREE from 'three';
import { LAYER } from '../core/layers.js';
import { SKY_GLSL, PAL, MOOD } from '../world/atmosphere.js';
import { WAVES } from '../world/path.js';
import { NOISE, NOISE_N } from '../world/noise.js';
import { TEX } from '../world/textures.js';
import { toHalf, len2 } from '../core/math.js';

const LODS = [1, 2, 4, 8], SKIRT = 16, GLOWS = 8, ORG = 1024;
const PATCH_N = 96;            // her düzeyde kenar başına hücre
const HOLE = 21;               // arazinin yama altına indirildiği yarıçap
const _f = new THREE.Frustum(), _pm = new THREE.Matrix4(), _s = new THREE.Sphere();

export class TerrainMesh {
  constructor(near, far, snow) {
    this.near = near; this.farField = far; this.snow = snow;
    this.group = new THREE.Group();
    this.lodScale = 1;
    this.org = new THREE.Vector2(0, 0);
    this._trackTexture();
    this.uniforms = {
      uTrack: { value: this.trackTex }, uOrg: { value: this.org },
      uCenter: { value: new THREE.Vector2(1e6, 1e6) },        // yamanın (1 m'ye oturtulmuş) merkezi
      uCar: { value: new THREE.Vector4(0, 0, 0, 1) },         // x, z, sin(yön), cos(yön)
      uCarFx: { value: new THREE.Vector4(0, 0, 0, 0) },       // ön yığın, fren ışığı, far, kar oranı
      uGlow: { value: Array.from({ length: GLOWS }, () => new THREE.Vector4(0, 0, 0, 0.001)) },
      uTex: TEX, uNoise: NOISE, uNoiseN: NOISE_N, uTime: { value: 0 }, uCover: { value: 0 }, uNight: MOOD.night, uStorm: MOOD.storm, uWin: { value: new THREE.Vector4() },
      uPhase: { value: new THREE.Vector3() }, uLoc: { value: new THREE.Vector3(...WAVES.map((w) => 1 / w[1])) },
      uRock0: { value: new THREE.Color(PAL.rock) }, uRock1: { value: new THREE.Color(PAL.rock) }, uRockZ: { value: 0 },
    };
    this.nearU = this._layer(near); this.farU = this._layer(far);
    const T = near.tile; this.row = T + 1; this.cc = T;
    this.geos = LODS.map((s) => this._grid(this._index(s)));
    this.tiles = [];
    for (const [hf, mat] of [[near, this._material('near')], [far, this._material('far')]]) {
      const W = hf.slots - 1; // son karonun dış kenarı komşu ister: bir eksik çizilir
      for (let k = 0; k < W * W; k++) {
        const mesh = new THREE.Mesh(this.geos[3], mat);
        mesh.receiveShadow = hf === near; mesh.frustumCulled = false; mesh.matrixAutoUpdate = false;
        this.group.add(mesh);
        this.tiles.push({ hf, mesh, i: k % W, j: (k / W) | 0 });
      }
    }
    this.patch = new THREE.Mesh(this._patchGeometry(), this._material('patch'));
    this.patch.renderOrder = -1; // ekranın yarısını kaplar: önce çizilir, altında kalanlar boyanmaz
    this.patch.frustumCulled = false; this.patch.receiveShadow = true;
    this.group.add(this.patch);
    // Aynada aynı karın seyrek ağı: ince olanı ayna süresinin büyük bölümünü alıyordu
    this.rearPatch = new THREE.Mesh(this._patchGeometry(4), this.patch.material); this.rearPatch.frustumCulled = false; this.rearPatch.receiveShadow = true;
    this.patch.layers.set(LAYER.MAIN); this.rearPatch.layers.set(LAYER.MIRROR); this.group.add(this.rearPatch);
    this._setOrigin(0, 0);
  }

  /** Pencerenin yükseklik (R32F) ve eğim+buz+gölge (RGBA16F) dokuları. */
  _layer(hf) {
    const n = hf.n, h = new THREE.DataTexture(hf.base, n, n, THREE.RedFormat, THREE.FloatType), g = new THREE.DataTexture(hf.ground, n, n, THREE.RGBAFormat, THREE.HalfFloatType);
    g.minFilter = g.magFilter = THREE.LinearFilter; g.wrapS = g.wrapT = THREE.RepeatWrapping;
    hf.pending = []; hf.changed.length = 0;
    g.onUpdate = () => { hf.pending = []; }; // iki doku aynı karede, zemin en son yüklenir
    h.needsUpdate = g.needsUpdate = true;
    return { uHeight: { value: h }, uGround: { value: g }, uOff: { value: new THREE.Vector2() } };
  }

  /** Yeni karoları parça parça ekran kartına gönder (bütün dokuyu değil). */
  _uploadLayer(hf, u) {
    if (!hf.changed.length) return;
    hf.pending.push(...hf.changed); hf.changed.length = 0;
    const T = hf.tile, n = hf.n, rows = new Map();
    for (const [ox, oz] of hf.pending) { if (!rows.has(oz)) rows.set(oz, new Set()); rows.get(oz).add(ox); }
    for (const t of [u.uHeight.value, u.uGround.value]) {
      t.clearUpdateRanges();
      if (rows.size * T < n) for (const [oz, xs] of rows) for (let j = oz; j < oz + T; j++) { // aralık birimi: 4 bileşen, tek satır
        if (xs.size === hf.slots) t.addUpdateRange(j * n * 4, n * 4); else for (const ox of xs) t.addUpdateRange((j * n + ox) * 4, T * 4);
      }
      t.needsUpdate = true;
    }
  }

  _trackTexture() {
    const { snow } = this;
    this.trackData = new Uint16Array(snow.size * snow.size);
    const t = this.trackTex = new THREE.DataTexture(this.trackData, snow.size, snow.size, THREE.RedFormat, THREE.HalfFloatType);
    t.onUpdate = () => { this.pending = null; };
    t.minFilter = t.magFilter = THREE.LinearFilter;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.unpackAlignment = 2;
    t.needsUpdate = true;
  }

  _index(step) {
    const { cc, row } = this, out = [], v = (i, j) => j * row + i;
    for (let j = 0; j < cc; j += step) for (let i = 0; i < cc; i += step) {
      const a = v(i, j), b = v(i + step, j), c = v(i, j + step), d = v(i + step, j + step);
      if (((i / step + j / step) & 1) === 0) out.push(a, d, b, a, c, d);
      else out.push(a, c, b, b, c, d);
    }
    // Etek: LOD farkından doğan çatlakları gizler. Üst kenarı yüzeye yapışık olmalı, yoksa sınırda gökyüzü sızar
    const base = row * row, T = (side, k) => base + side * row + k, B = (side, k) => base + (side + 4) * row + k;
    for (let k = 0; k < cc; k += step) {
      const e = k + step;
      for (const s of [0, 3]) out.push(T(s, k), T(s, e), B(s, k), T(s, e), B(s, e), B(s, k));
      for (const s of [1, 2]) out.push(T(s, k), B(s, k), T(s, e), T(s, e), B(s, k), B(s, e));
    }
    return new THREE.BufferAttribute(new Uint16Array(out), 1);
  }

  /** Karo ızgarası: x,z hücre numarası; y yüzeyden aşağı iniş (etek). Yükseklik dokudan okunur. */
  _grid(index) {
    const { row, cc } = this, P = [];
    for (let j = 0; j < row; j++) for (let i = 0; i < row; i++) P.push(i, 0, j);
    for (const d of [0, SKIRT]) for (let s = 0; s < 4; s++) for (let k = 0; k < row; k++) P.push(...[[k, d, 0], [k, d, cc], [0, d, k], [cc, d, k]][s]);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(index);
    return g;
  }

  /** grid.xy = merkeze göre x,z; z = dikiş yönü kodu (0 yok, 1: x boyunca, 2: z boyunca), w = adım */
  _patchGeometry(k = 1) {
    const pos = [], idx = [], N = PATCH_N / k; // k: seyreltme (aynadaki kopya)
    [0.125 * k, 0.25 * k, 0.5 * k].forEach((s, level) => {
      const h = (N / 2) * s, base = pos.length / 4, W = N + 1;
      for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) {
        // Dış kenarda, kaba düzeyde karşılığı olmayan köşeler iki komşunun ortasına oturur
        let e = 0;
        if (level < 2) { if ((j === 0 || j === N) && i & 1) e = 1; else if ((i === 0 || i === N) && j & 1) e = 2; }
        pos.push(i * s - h, j * s - h, e, s);
      }
      for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
        if (level && i >= N / 4 && i < (3 * N) / 4 && j >= N / 4 && j < (3 * N) / 4) continue;
        const a = base + j * W + i, b = a + 1, c = a + W, d = c + 1;
        // Arazi üçgenleriyle aynı köşegen düzeni gerekmez: yükseklik zaten aynı fonksiyondan gelir
        if ((i + j) & 1) idx.push(a, c, b, b, c, d); else idx.push(a, d, b, a, c, d);
      }
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(pos.length / 4 * 3), 3));
    g.setAttribute('grid', new THREE.Float32BufferAttribute(pos, 4));
    g.setIndex(idx);
    return g;
  }

  _material(mode) {
    const { snow } = this, patch = mode === 'patch', far = mode === 'far', hf = far ? this.farField : this.near, C = hf.cell.toFixed(1);
    const m = new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true });
    m.customProgramCacheKey = () => 'snow' + mode;
    const common = `
varying vec3 vWp;
uniform highp sampler2D uTrack; uniform vec2 uCenter; uniform vec4 uCar, uCarFx;
float trackAt(vec2 p){ return texture(uTrack, (p / ${snow.res.toFixed(4)} + 0.5) / ${snow.size.toFixed(1)}).r; }
float trackFade(vec2 p){ vec2 q = abs(p - uCenter); return 1.0 - smoothstep(20.0, 23.0, max(q.x, q.y)); }
// Aracın çevresine yığılan kar dalgası (önde yüksek, yanlarda alçak)
float bow(vec2 p){
  vec2 r = p - uCar.xy; if (dot(r, r) > 16.0) return 0.0;
  vec2 l = vec2(abs(r.x * uCar.w - r.y * uCar.z), r.x * uCar.z + r.y * uCar.w);
  vec2 q = vec2(l.x - 0.86, abs(l.y - 0.02) - 2.14);
  float o = length(max(q, 0.0)), front = smoothstep(-0.6, 2.2, l.y);
  float lump = 0.8 + 0.2 * sin(p.x * 7.0 + p.y * 3.0) * sin(p.y * 8.0 - p.x * 2.0);
  return (0.05 + front * uCarFx.x) * exp(-o * o * 7.0) * smoothstep(-0.05, 0.04, max(q.x, q.y)) * smoothstep(-2.4, -1.2, l.y) * lump * uCarFx.w;
}`;
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, this.uniforms, far ? this.farU : this.nearU);
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>${common}
uniform highp sampler2D uHeight; uniform vec2 uOrg; uniform vec4 uWin; uniform ivec2 uOff;
float hAt(ivec2 i){ return texelFetch(uHeight, (i + uOff) & ${hf.mask}, 0).r; }
${patch ? `attribute vec4 grid;
float baseHeight(vec2 p){
  vec2 g = p / ${C}, q = floor(g), f = g - q; ivec2 i = ivec2(q);
  float a = hAt(i), b = hAt(i + ivec2(1,0)), c = hAt(i + ivec2(0,1)), d = hAt(i + ivec2(1,1));
  if (((i.x + i.y) & 1) == 0) return f.x > f.y ? a + f.x*(b-a) + f.y*(d-b) : a + f.y*(c-a) + f.x*(d-c);
  return f.x + f.y < 1.0 ? a + f.x*(b-a) + f.y*(c-a) : d + (1.0-f.x)*(c-d) + (1.0-f.y)*(b-d);
}
float trackSoft(vec2 p){ const vec2 o = vec2(0.09, 0.0); return 0.25 * (trackAt(p + o.xy) + trackAt(p - o.xy) + trackAt(p + o.yx) + trackAt(p - o.yx)); }
float surf(vec2 p){ return baseHeight(p) + (trackSoft(p) + bow(p)) * trackFade(p); }` : ''}`)
        .replace('#include <begin_vertex>', patch ? `
vec2 gp = uCenter + grid.xy; float gh;
if (grid.z > 0.5) { vec2 o = grid.z < 1.5 ? vec2(grid.w, 0.0) : vec2(0.0, grid.w); gh = 0.5 * (surf(gp + o) + surf(gp - o)); }
else gh = surf(gp);
vec3 transformed = vec3(grid.x, gh, grid.y); vWp = vec3(gp.x, gh, gp.y);`
          : `
vec2 at = modelMatrix[3].xz - uOrg;             // karo köşesi: tam sayı, duyarlık kaybı yok
float hh = hAt(ivec2(round(at / ${C})) + ivec2(position.xz));
vec3 transformed = vec3(position.x * ${C}, hh - position.y, position.z * ${C});
vWp = vec3(transformed.x + at.x, transformed.y, transformed.z + at.y);
${far ? 'if (vWp.x > uWin.x + 1.0 && vWp.x < uWin.z - 1.0 && vWp.z > uWin.y + 1.0 && vWp.z < uWin.w - 1.0) transformed.y -= 45.0;' // yakın pencere burayı çizer
            : `{ vec2 q = abs(vWp.xz - uCenter); if (max(q.x, q.y) < ${HOLE.toFixed(1)}) transformed.y -= 2.5; }`}`);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>${common}
uniform highp sampler2D uGround; uniform sampler2D uNoise, uNoiseN, uTex; uniform vec4 uGlow[${GLOWS}]; uniform float uTime, uNight, uStorm, uRockZ, uCover; uniform vec3 uPhase, uRock0, uRock1, uLoc; uniform vec2 uOrg; uniform ivec2 uOff;
#define horizonColor horizonColorS
#define veil veilS
${SKY_GLSL}
#undef horizonColor
#undef veil
float h21(vec2 p){ p = mod(p, 256.0); p = fract(p * vec2(0.1031, 0.1137)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x * 7.13); }
// Frekanslar 0.25'in katı: desen 1024 m'de bir tekrarlar, yerel başlangıç kayınca dikiş görünmez
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
  return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y); }
// Doku eğimi: tamsayı matrisle döndürülür, böylece 1024 m'lik yerel başlangıç kayınca dikiş çıkmaz
vec2 tsoft(mat2 m, vec2 p, float b){ return (texture(uNoiseN, m * p / 1024.0, b).rg * 2.0 - 1.004) * m / length(m[0]); }
vec2 tgrad(mat2 m, vec2 p){ return (texture(uNoiseN, m * p / 1024.0).rg * 2.0 - 1.004) * m / length(m[0]); }
vec4 kaya(vec3 px, vec3 py, float n, float wx){ float s = n / 1024.0; vec4 r = vec4(0.0); if (wx > 0.0) r += textureGrad(uTex, vWp.zy * s, px.zy * s, py.zy * s) * wx; if (wx < 1.0) r += textureGrad(uTex, vWp.xy * s, px.xy * s, py.xy * s) * (1.0 - wx); return r; }
vec4 gGround; vec2 gGrad; float gCut, gNear, gIce, gDist;`)
        .replace('#include <color_fragment>', `
{ vec2 p = vWp.xz; gDist = length(vViewPosition);
  gGround = texture(uGround, (p / ${C} + vec2(uOff) + 0.5) / ${hf.n.toFixed(1)});
  gGrad = gGround.xy; gIce = smoothstep(0.45, 0.6, gGround.z); gCut = 0.0;
  gNear = 1.0 - smoothstep(12.0, 45.0, gDist);
  // Rüzgârın yonttuğu dalgalar, yakında ince tane
  float farK = 1.0 - smoothstep(60.0, 220.0, gDist);
  if (gNear > 0.0) gGrad += tgrad(mat2(310.0, 170.0, -170.0, 310.0), p) * 0.13 * gNear;
  float tf = trackFade(p), calm = 1.0; // calm: iz kenarında rüzgâr dalgası kesilir, kenar tüylenmez
  if (tf > 0.0) {
    const float e = ${(snow.res * 1.1).toFixed(4)};
    float c = trackAt(p);
    vec2 g = vec2(trackAt(p + vec2(e, 0.0)) - trackAt(p - vec2(e, 0.0)), trackAt(p + vec2(0.0, e)) - trackAt(p - vec2(0.0, e)));
    vec2 b = vec2(bow(p + vec2(e, 0.0)) - bow(p - vec2(e, 0.0)), bow(p + vec2(0.0, e)) - bow(p - vec2(0.0, e)));
    gGrad += clamp((g + b) / (2.0 * e), -2.6, 2.6) * tf;
    gCut = c * tf; calm = 1.0 - 0.9 * tf * smoothstep(0.015, 0.16, abs(c) + length(g) * 0.6);
    float broken = smoothstep(0.02, 0.2, abs(c)) * tf;
    if (broken > 0.0) { gGrad += (tgrad(mat2(410.0, 230.0, -230.0, 410.0), p) * 0.62 + tgrad(mat2(1330.0, 410.0, -410.0, 1330.0), p) * 0.28 * gNear) * broken; } // kırılmış kar topakları
  }
  if (tf < 1.0 && gDist < 190.0) {
    // Pencere dışında kalan yolun eski izleri: SnowField.oldRut ile aynı formül
    vec3 an = p.y * uLoc + uPhase; vec3 A = vec3(${WAVES.map((w) => w[0].toFixed(1)).join()});
    float dx = dot(A * uLoc, cos(an)), k = inversesqrt(1.0 + dx * dx), t = (p.x + uOrg.x - dot(A, sin(an))) * k;
    if (abs(t) < 4.0) {
      float u = (abs(t) - 0.85) / 0.26, c = -0.3 * exp(-u * u) * (1.0 - gIce);
      float w = (1.0 - tf) * (1.0 - smoothstep(110.0, 190.0, gDist));
      gGrad += vec2(k, -dx * k) * sign(t) * c * (-2.0 * u / 0.26) * w * 0.8; gCut += c * w; calm = min(calm, 1.0 - 0.9 * w * smoothstep(1.9, 1.3, abs(t)));
    }
  }
  if (farK * calm > 0.12) {
    vec2 wv = tsoft(mat2(20.0, 14.0, -26.0, 42.0), p, 0.6) * 0.075; float md = 1.0 - smoothstep(35.0, 80.0, gDist); // ince dalga uzakta seçilmez
    if (md > 0.0) wv += tsoft(mat2(62.0, 30.0, -58.0, 96.0), p, 1.1) * 0.05 * md;
    gGrad += wv * farK * calm; }
}
diffuseColor.rgb = vec3(0.93, 0.95, 1.0);
{ vec2 mp = vWp.xz / 1024.0; float mc = texture(uNoise, mat2(13.0, 9.0, -9.0, 13.0) * mp).r * 0.6 + texture(uNoise, mat2(50.0, 22.0, -34.0, 71.0) * mp).r * 0.4; // rüzgârın sertleştirdiği ve taze kar yamaları
  diffuseColor.rgb *= mix(vec3(0.84, 0.88, 0.96), vec3(1.05, 1.045, 1.02), mix(smoothstep(0.28, 0.70, mc), 1.0, 0.7 * uCover)); }
{ float cut = clamp(-gCut, 0.0, 1.0);
  diffuseColor.rgb *= mix(vec3(1.0), vec3(0.6, 0.68, 0.9), smoothstep(0.03, 0.8, cut));       // iz içi mavi gölge
  diffuseColor.rgb *= mix(vec3(1.0), vec3(0.62, 0.7, 0.9), clamp(gGround.w, 0.0, 1.0) * 0.75); // ağaç dibi
}`)
        .replace('#include <normal_fragment_begin>', `
vec3 wN = normalize(vec3(-gGrad.x, 1.0, -gGrad.y));
{ float ny = normalize(vec3(-gGround.x, 1.0, -gGround.y)).y;
  float rk = ny > 0.86 ? 0.0 : smoothstep(0.7, 0.55, ny + (vn(vWp.xz * 0.25 + vWp.y * 0.1) - 0.5) * 0.3);
  float rt = 1.0; vec3 wpx = dFdx(vWp), wpy = dFdy(vWp);
  float rh = 0.0;
  if (rk > 0.0 && gDist < 260.0) { // gerçek kaya yüzeyi: duvarın baktığı yöne oturur, üç boyda çatlak ve kabartma
    float wx = smoothstep(0.44, 0.56, gGround.x * gGround.x / (dot(gGround.xy, gGround.xy) + 1e-5));
    vec4 k0 = kaya(wpx, wpy, 19.0, wx), k1 = kaya(wpx, wpy, 72.0, wx), k2 = gDist < 50.0 ? mix(kaya(wpx, wpy, 256.0, wx), vec4(0.5), smoothstep(30.0, 50.0, gDist)) : vec4(0.5);
    rt = mix(1.0, (0.4 + 1.1 * k0.r) * (0.35 + 1.3 * k1.r) * (0.5 + k2.r), 1.0 - smoothstep(160.0, 260.0, gDist));
    rh = (k0.g * 1.1 + k1.g * 0.5 + k2.g * 0.12) * (1.0 - smoothstep(90.0, 200.0, gDist)) * rk; }
  float hx = dFdx(rh), hy = dFdy(rh);
  if (rk > 0.0) { vec3 r1 = cross(wpy, wN), r2 = cross(wN, wpx); float det = dot(wpx, r1); wN = normalize(abs(det) * wN - sign(det) * (hx * r1 + hy * r2) + wN * 1e-7); }
  if (rk > 0.0) diffuseColor.rgb = mix(diffuseColor.rgb, rt * mix(uRock0, uRock1, smoothstep(uRockZ - 60.0, uRockZ + 60.0, vWp.z)) * (0.62 + 0.45 * vn(vWp.xy * vec2(0.5, 0.5) + vWp.z * 0.5) + 0.32 * vn(vec2(vWp.y * 1.4 + vn(vWp.xz * 0.25) * 2.0, 3.0))), rk);
  if (gIce > 0.0) wN = normalize(mix(wN, normalize(vec3((vn(vWp.xz * 1.0) - 0.5) * 0.05, 1.0, (vn(vWp.zx * 1.0 + 7.0) - 0.5) * 0.05)), gIce)); }
vec3 normal = normalize((viewMatrix * vec4(wN, 0.0)).xyz);
vec3 nonPerturbedNormal = normal;`)
        .replace('#include <emissivemap_fragment>', `
vec3 V = normalize((vec4(vViewPosition, 0.0) * viewMatrix).xyz);
if (gIce > 0.0) {
  // Donmuş göl: gökyüzü yansıması, çatlaklar ve kar yamaları
  float patchy = smoothstep(0.6, 0.72, vn(vWp.xz * 0.25) * 0.7 + vn(vWp.xz * 1.0) * 0.3);
  vec2 cr = vWp.xz * 0.25 + vn(vWp.xz * 0.75) * 0.8;
  float crack = smoothstep(0.03, 0.0, abs(vn(cr) - 0.5)) * 0.35 + smoothstep(0.02, 0.0, abs(vn(cr * 2.0 + 9.0) - 0.48)) * 0.2;
  float fr = 0.12 + 0.88 * pow(1.0 - max(dot(V, wN), 0.0), 3.0);
  vec3 R = reflect(-V, wN); R.y = abs(R.y);
  float gl = pow(max(dot(normalize(R + vec3(0.0, 0.03, 0.0)), SUN), 0.0), 60.0);
  vec3 ice = mix(vec3(0.03, 0.10, 0.26) * (1.0 - 0.5 * uNight), mix(skyColor(R, uNight), veil(horizonColor(R, uNight), uNight, uStorm) * 0.9, smoothstep(0.0, 0.8, uStorm)), fr) + (1.0 - uStorm) * mix(vec3(1.0, 0.5, 0.2), vec3(0.3, 0.45, 0.7), uNight) * gl * 0.8 + crack * vec3(0.4, 0.55, 0.8) * (1.0 - 0.6 * uNight);
  ice += vec3(0.03, 0.2, 0.14) * uNight * smoothstep(0.35, 0.9, vn(R.xz / (R.y + 0.3) * 1.5)) * fr;
  float k = gIce * (1.0 - patchy);
  diffuseColor.rgb *= 1.0 - k * 0.92; totalEmissiveRadiance += ice * k;
} else {
  float day = (1.0 - uNight) * (1.0 - uStorm), face = max(dot(-V, SUN), 0.0), gz = 1.0 - max(dot(V, wN), 0.0);
  totalEmissiveRadiance += vec3(1.0, 0.45, 0.25) * pow(face, 3.0) * (1.0 - wN.y * 0.6) * 0.12 * day;                // karın içinden sızan ışık
  float sheen = pow(max(dot(normalize(V + SUN), wN), 0.0), 26.0) * gz;                                              // güneşe karşı ipeksi parlaklık
  totalEmissiveRadiance += mix(vec3(1.0, 0.56, 0.30) * 0.30, vec3(0.2, 0.3, 0.5) * 0.25, uNight) * sheen * smoothstep(0.0, 0.2, wN.y) * (1.0 - uStorm);
  // Bakış açısı değiştikçe yanıp sönen kristaller, iki ayrı boyda
  for (int i = 0; i < 2; i++) { float f = i == 0 ? 44.0 : 24.0, reach = i == 0 ? 12.0 : 34.0; if (gDist > reach) continue;
    vec2 sc = vWp.xz * f, id = floor(sc); float q = h21(id + float(i) * 17.0); if (q < 0.978) continue;
    float a = h21(id + 41.0) * 60.0, tw = pow(0.5 + 0.5 * sin(a + dot(V, vec3(63.0, 37.0, 51.0))), 18.0);
    totalEmissiveRadiance += tw * smoothstep(0.32, 0.05, length(fract(sc) - 0.5)) * smoothstep(reach, reach * 0.35, gDist) * mix(vec3(2.6, 2.1, 1.8), vec3(0.6, 0.8, 1.2), uNight); }
  // Yüzeyi yalayarak akan ince savruntu
  if (gDist < 150.0 && gDist > 3.0) { vec2 u = vWp.xz / 1024.0; float t = uTime;
    float st = texture(uNoise, vec2(u.x * 22.0 - t * 0.05, u.y * 40.0)).r; st = st > 0.4 ? st * texture(uNoise, vec2(u.x * 60.0 - t * 0.115, u.y * 210.0 - u.x * 30.0 + t * 0.02)).b : 0.0;
    float k = smoothstep(0.36, 0.62, st) * smoothstep(3.0, 12.0, gDist) * (1.0 - smoothstep(80.0, 150.0, gDist)) * smoothstep(0.35, 1.0, gz);
    totalEmissiveRadiance += k * mix(mix(vec3(0.10, 0.11, 0.17), vec3(0.42, 0.22, 0.14), pow(face, 2.0)), vec3(0.04, 0.06, 0.12), uNight) * (1.0 + 1.6 * uStorm); }
}
{ vec2 r = vWp.xz - uCar.xy; float d2 = dot(r, r);
  if (d2 < 500.0) {
    vec2 l = vec2(r.x * uCar.w - r.y * uCar.z, r.x * uCar.z + r.y * uCar.w);
    vec2 a = vec2(abs(l.x) - 0.7, l.y + 2.35);
    totalEmissiveRadiance += vec3(1.0, 0.08, 0.05) * uCarFx.y * exp(-dot(a, a) * 0.9) * diffuseColor.rgb;
    if (l.y > 1.5) { float w = 0.7 + (l.y - 2.0) * 0.3; float s = abs(l.x) / w;
      totalEmissiveRadiance += vec3(1.0, 0.72, 0.4) * uCarFx.z * exp(-s * s * 1.6) * smoothstep(1.8, 3.6, l.y) / (1.0 + l.y * l.y * 0.018) * diffuseColor.rgb * 0.5;
      if (uNight > 0.05 && uCarFx.z > 0.1 && s < 2.2) { vec2 sc = vWp.xz * 30.0, id = floor(sc); float q = h21(id + 71.0); // farda tek tek parıldayan kar
        if (q > 0.93) totalEmissiveRadiance += vec3(1.0, 0.85, 0.6) * uNight * uCarFx.z * pow(0.5 + 0.5 * sin(h21(id) * 60.0 + dot(V, vec3(63.0, 37.0, 51.0)) + dot(uCar.xy, vec2(5.0, 7.0))), 14.0) * smoothstep(0.38, 0.05, length(fract(sc) - 0.5)) * exp(-s * s) * smoothstep(20.0, 5.0, l.y) * smoothstep(1.8, 3.6, l.y); } }
    vec2 q = abs(l) - vec2(0.7, 1.95);
    diffuseColor.rgb *= 1.0 - 0.3 * exp(-pow(length(max(q, 0.0)), 2.0) * 5.0);
  } }
for (int i = 0; i < ${GLOWS}; i++) {
  vec3 d = uGlow[i].xyz - vWp; float r = length(d), R = abs(uGlow[i].w); // eksi yarıçap: mavi buz/su ışığı
  if (r < R) totalEmissiveRadiance += (uGlow[i].w > 0.0 ? vec3(1.0, 0.5, 0.16) : vec3(0.1, 0.5, 0.75)) * (0.6 + uNight) * pow(1.0 - r / R, 2.0) * (0.35 + 0.65 * max(dot(wN, d / r), 0.0)) * diffuseColor.rgb * 1.3;
}`);
    };
    return m;
  }

  _setOrigin(x, z) {
    const o = this.org; o.set(Math.round(x / ORG) * ORG, Math.round(z / ORG) * ORG);
    for (const [hf, u] of [[this.near, this.nearU], [this.farField, this.farU]]) u.uOff.value.set((o.x / hf.cell) & hf.mask, (o.y / hf.cell) & hf.mask);
    const T = Math.PI * 2;
    this.uniforms.uPhase.value.fromArray(WAVES.map((w) => { const a = o.y / w[1] + w[2]; return a - Math.floor(a / T) * T; }));
  }

  /** c: araç görünüm durumu {pos, heading, bow, brake, lamp, snow} */
  setCar(c) {
    const u = this.uniforms, o = this.org;
    if (Math.abs(c.pos.x - o.x) > ORG * 0.6 || Math.abs(c.pos.z - o.y) > ORG * 0.6) this._setOrigin(c.pos.x, c.pos.z);
    u.uCar.value.set(c.pos.x - o.x, c.pos.z - o.y, Math.sin(c.heading), Math.cos(c.heading));
    u.uCarFx.value.set(c.bow, c.brake, c.lamp, c.snow);
    const cx = Math.round(c.pos.x - Math.sin(c.heading) * 0.8), cz = Math.round(c.pos.z - Math.cos(c.heading) * 0.8);
    u.uCenter.value.set(cx - o.x, cz - o.y);
    this.patch.position.set(cx, 0, cz); this.rearPatch.position.copy(this.patch.position);
  }

  /** En yakın ışıklar: [{x,y,z,r,ice}] */
  setGlows(list) {
    this.uniforms.uGlow.value.forEach((v, i) => { const g = list[i]; g ? v.set(g.x - this.org.x, g.y, g.z - this.org.y, g.ice ? -g.r : g.r) : v.set(0, -1e4, 0, 0.001); });
  }

  /** Sınırın iki yanındaki kaya renkleri. */
  setRock(z, a, b) { const u = this.uniforms; u.uRockZ.value = z - this.org.y; u.uRock0.value.set(a); u.uRock1.value.set(b); }

  update(camera, dt) {
    const n = this.near, o = this.org;
    this.uniforms.uTime.value += dt;
    this._uploadLayer(n, this.nearU); this._uploadLayer(this.farField, this.farU);
    const h = n.slots / 2, S = n.size, x0 = (n.cx - h) * S, z0 = (n.cz - h) * S, w = (n.slots - 1) * S;
    this.uniforms.uWin.value.set(x0 - o.x, z0 - o.y, x0 + w - o.x, z0 + w - o.y);
    this.cull(camera, this.lodScale);
    this._uploadTracks();
  }

  /** Kameranın gördüğü karoları ve ayrıntı düzeylerini seçer. */
  cull(camera, lod) {
    const cam = camera.position, n = this.near, h = n.slots / 2, S = n.size, x0 = (n.cx - h) * S, z0 = (n.cz - h) * S, w = (n.slots - 1) * S;
    _f.setFromProjectionMatrix(_pm.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    for (const t of this.tiles) {
      const { hf, mesh } = t, L = hf.size, tx = hf.cx - hf.slots / 2 + t.i, tz = hf.cz - hf.slots / 2 + t.j, x = tx * L, z = tz * L, s = hf.slot(tx, tz) * 2, lo = hf.range[s], hi = hf.range[s + 1];
      _s.center.set(x + L / 2, (lo + hi) / 2, z + L / 2); _s.radius = len2(L * 0.72, (hi - lo) / 2 + 6);
      const hidden = hf !== n && x >= x0 && z >= z0 && x + L <= x0 + w && z + L <= z0 + w;
      if (!(mesh.visible = !hidden && _f.intersectsSphere(_s))) continue;
      if (mesh.position.x !== x || mesh.position.z !== z) { mesh.position.set(x, 0, z); mesh.updateMatrix(); mesh.matrixWorldNeedsUpdate = true; }
      const d = len2(Math.max(x - cam.x, 0, cam.x - x - L), Math.max(z - cam.z, 0, cam.z - z - L)) / lod;
      mesh.geometry = this.geos[hf === n ? (d < 45 ? 0 : d < 190 ? 1 : 2) : d < 900 ? 1 : 2];
    }
  }

  /** Yalnızca değişen satırları ekran kartına gönder. */
  _uploadTracks() {
    const r = this.snow.rows;
    if (!r) return;
    this.snow.rows = null;
    const n = this.snow.size, a = r[0] * n, b = (r[1] + 1) * n, src = this.snow.data;
    for (let k = a; k < b; k++) this.trackData[k] = src[k] ? toHalf(src[k]) : 0;
    // Three.js aralıkları RGBA (4 bileşen) sayar ve her aralığı tek satır olarak yükler
    // Yüklenmemiş satırlar birikir: çizim atlanan karede iz kaybolmaz
    const p = this.pending;
    this.pending = p ? [Math.min(p[0], r[0]), Math.max(p[1], r[1])] : r;
    const [j0, j1] = this.pending;
    this.trackTex.clearUpdateRanges();
    if (j1 - j0 < 140) for (let j = j0; j <= j1; j++) this.trackTex.addUpdateRange(j * n * 4, n * 4);
    this.trackTex.needsUpdate = true;
  }
}
