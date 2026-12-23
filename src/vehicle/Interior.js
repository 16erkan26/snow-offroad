// Sürücü kabini: torpido, kapılar, koltuklar, tavan. Yalnızca sürücü kamerasında çizilir.
// Model uzayı: y=0 tekerlek altı, +Z ileri, +X sol (sürücü tarafı).
import * as THREE from 'three';
import { MeshBuilder } from '../core/MeshBuilder.js';
import { sdfGeometry, box, smin, smax } from '../core/Sdf.js';
import { NOISE } from '../world/noise.js';

const C = { pad: 0x262a36, panel: 0x343a49, black: 0x14161f, red: 0xc2242c, tan: 0xb98a62, tanDark: 0x5b4438, cream: 0xe6d9c6, trim: 0xa9a6ad, roof: 0xc9c3c1, carpet: 0x22242d, chrome: 0xd5dae6, belt: 0x3a3f4e };
/** Yüzey türleri: köşe verisinin dördüncü kanalında taşınır, dokusunu gölgelendirici üretir. */
export const KIND = { plastic: 0, leather: 1, fabric: 2, metal: 3, gloss: 4 };
export const setKind = (b, k) => { b.kind = KIND[k] * 25; return b; };

/** Güneş ya da bakış ışını kabinden bir camdan mı çıkıyor? 1: camdan, 0: gövdeye çarpıyor. (araç uzayı) */
export const CABIN_GLSL = `
float cBand(float v, float a, float b, float s){ return smoothstep(a - s, a + s, v) * (1.0 - smoothstep(b - s, b + s, v)); }
float cabinOpen(vec3 p, vec3 d, float s, out vec3 h){
  const vec3 F = vec3(0.0, 0.593, 0.805);
  float tx = abs(d.x) > 1e-4 ? (sign(d.x) * 0.80 - p.x) / d.x : 1e3, ty = d.y > 1e-4 ? (1.84 - p.y) / d.y : d.y < -1e-4 ? (0.55 - p.y) / d.y : 1e3, tb = d.z < -1e-4 ? (-1.93 - p.z) / d.z : 1e3, k = dot(F, d), tf = k > 1e-4 ? (1.429 - dot(F, p)) / k : 1e3;
  tx = max(tx, 0.0); ty = max(ty, 0.0); tb = max(tb, 0.0); tf = max(tf, 0.0); float t = min(min(tx, ty), min(tb, tf)); h = p + d * t;
  if (t == ty) return 0.0;
  if (t == tf) return cBand(h.y, 1.15, 1.78, s) * cBand(h.x, -0.71, 0.71, s);
  if (t == tb) return cBand(h.y, 1.20, 1.74, s) * cBand(h.x, -0.66, 0.66, s);
  return cBand(h.y, 1.215, 1.77, s) * max(cBand(h.z, -0.13, 0.80 - (h.y - 1.2) * 0.72, s), max(cBand(h.z, -0.95, -0.31, s), cBand(h.z, -1.79, -1.11, s)));
}`;

export function cabinMaterial(envMap, shared, local) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, envMap, roughness: 0.7, metalness: 0 });
  m.customProgramCacheKey = () => 'kabin';
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uNoise: NOISE, uSunC: shared.uSunC, uLocal: { value: local } });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 grain; uniform mat4 uLocal; varying vec3 vCp, vCn; varying float vK;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvCp = (uLocal * vec4(position, 1.0)).xyz; vCn = mat3(uLocal) * normal; vK = grain.w * 5.08;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vCp, vCn; varying float vK; uniform sampler2D uNoise; uniform vec3 uSunC; float kH, kR, kM, sunIn;${CABIN_GLSL}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
{ int k = int(vK + 0.5); vec3 a = abs(vCn); vec2 q = a.x > max(a.y, a.z) ? vCp.zy : a.y > a.z ? vCp.xz : vCp.xy; kM = 0.0;
  vec4 n1 = texture2D(uNoise, q * 5.0), n2 = texture2D(uNoise, q * 17.0), n0 = texture2D(uNoise, q * 0.9);
  if (k == 1) { kH = (n2.r * 0.7 + n1.b * 0.5) * 0.0011; kR = 0.46 + 0.16 * n1.r; diffuseColor.rgb *= 0.86 + 0.22 * n1.r + 0.10 * (n0.r - 0.5); }         // deri
  else if (k == 2) { vec2 w = q * 1500.0; float th = 0.5 + 0.5 * sin(w.x) * sin(w.y); float far = smoothstep(1.4, 0.5, length(fwidth(w))); kH = mix(0.5, th, far) * 0.0004 + n1.r * 0.0010; kR = 0.95; diffuseColor.rgb *= 0.88 + 0.14 * mix(0.5, th, far) + 0.10 * (n1.a - 0.5); } // kumaş
  else if (k == 3) { kH = 0.0; kR = 0.24 + 0.12 * n1.r; kM = 1.0; }                                                                                          // krom
  else if (k == 4) { kH = 0.0; kR = 0.10 + 0.10 * smoothstep(0.5, 0.8, n0.r); }                                                                              // parlak
  else { kH = n2.a * 0.0008 + n2.r * 0.0004; kR = 0.66 + 0.14 * n1.r; diffuseColor.rgb *= 0.92 + 0.14 * n1.r; }                                              // yumuşak plastik
  // Kapalı hacimde aşağı ve torpido altı karanlıktır
  float ao = mix(0.30, 1.0, smoothstep(0.55, 1.22, vCp.y)); ao *= mix(1.0, 0.55, smoothstep(0.42, 0.62, vCp.z) * smoothstep(1.02, 0.86, vCp.y)); ao *= mix(1.0, 0.72, smoothstep(0.3, -0.9, vCn.y) * smoothstep(1.7, 1.1, vCp.y));
  diffuseColor.rgb *= ao; vec3 h; sunIn = cabinOpen(vCp + vCn * 0.012, uSunC, 0.018, h); }`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = kR;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = kM;')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
{ vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition), r1 = cross(sy, normal), r2 = cross(normal, sx); float det = dot(sx, r1); normal = normalize(abs(det) * normal - sign(det) * (dFdx(kH) * r1 + dFdy(kH) * r2)); }`)
      .replace('#include <lights_fragment_begin>', THREE.ShaderChunk.lights_fragment_begin.replace('getDirectionalLightInfo( directionalLight, directLight );', 'getDirectionalLightInfo( directionalLight, directLight ); directLight.color *= sunIn;'));
  };
  return m;
}

// --- Torpido -----------------------------------------------------------------
function dash(x, y, z) {
  let d = box(x, y - 1.045 + 0.05 * Math.max(0, z - 0.7), z - 0.74, 0.79, 0.085, 0.25, 0.065);                          // üst yastık
  d = smin(d, box(x - 0.38, y - 1.195, z - 0.63, 0.198, 0.1, 0.14, 0.07), 0.04);                                       // gösterge siperi
  d = smax(d, -box(x - 0.38, y - 1.195, z - 0.45, 0.172, 0.074, 0.075, 0.03), 0.012);                                    // içindeki oyuk
  return smin(d, box(x + 0.08, y - 1.12, z - 0.72, 0.17, 0.045, 0.10, 0.04), 0.06);                                      // ekranın oturduğu kabartı
}
function seat(b, x, z, w) {
  const bol = w * 0.5 - 0.035;
  setKind(b, 'leather').rbox(w - 0.1, 0.13, 0.5, x, 0.79, z, C.tan, 0.055, -0.06, 0, 0, 3).rbox(w - 0.12, 0.56, 0.12, x, 1.09, z - 0.31, C.tan, 0.055, -0.17, 0, 0, 3);
  for (const s of [1, -1]) {
    b.rbox(0.095, 0.17, 0.52, x + s * bol, 0.805, z, C.tanDark, 0.045, -0.06, 0, 0, 3).rbox(0.09, 0.52, 0.18, x + s * bol, 1.07, z - 0.285, C.tanDark, 0.042, -0.17, 0, 0, 3);
    b.tube([x + s * (bol - 0.05), 0.862, z + 0.2], [x + s * (bol - 0.05), 0.845, z - 0.2], 0.0022, C.cream, 5).tube([x + s * (bol - 0.05), 0.9, z - 0.215], [x + s * (bol - 0.05), 1.31, z - 0.286], 0.0022, C.cream, 5);
  }
  for (const y of [0.98, 1.08, 1.18]) b.rbox(w - 0.19, 0.006, 0.012, x, y, z - 0.227 - (y - 0.98) * 0.17, C.tanDark, 0.003, -0.17, 0, 0, 1);
  b.rbox(0.25, 0.17, 0.1, x, 1.485, z - 0.375, C.tan, 0.045, -0.12, 0, 0, 3);
  setKind(b, 'metal'); for (const s of [1, -1]) b.tube([x + s * 0.06, 1.33, z - 0.355], [x + s * 0.06, 1.42, z - 0.37], 0.007, C.chrome, 6);
}
function vent(b, x, y, z) {
  setKind(b, 'gloss').add(new THREE.CylinderGeometry(0.05, 0.05, 0.02, 20), C.black, { p: [x, y, z + 0.012], r: [Math.PI / 2, 0, 0] });
  setKind(b, 'metal').add(new THREE.TorusGeometry(0.052, 0.0075, 8, 28), C.chrome, { p: [x, y, z] }, true);
  setKind(b, 'plastic'); for (let i = -2; i <= 2; i++) b.rbox(2 * Math.sqrt(0.047 ** 2 - (i * 0.018) ** 2), 0.004, 0.018, x, y + i * 0.018, z + 0.002, C.panel, 0.0018, 0.45, 0, 0, 1);
  b.rbox(0.007, 0.03, 0.008, x, y, z - 0.008, C.red, 0.003, 0, 0, 0, 1);
}
function knob(b, x, y, z) {
  setKind(b, 'metal').add(new THREE.CylinderGeometry(0.0235, 0.0265, 0.022, 24), C.chrome, { p: [x, y, z], r: [Math.PI / 2, 0, 0] }, true);
  setKind(b, 'plastic').add(new THREE.CylinderGeometry(0.0195, 0.0195, 0.004, 20), C.black, { p: [x, y, z - 0.012], r: [Math.PI / 2, 0, 0] });
  b.box(0.0025, 0.012, 0.002, x, y + 0.01, z - 0.0145, 0xffffff);
}

function door(b, s) {
  const X = (d) => s * (0.79 - d);
  setKind(b, 'plastic').rbox(0.07, 0.64, 2.86, X(0), 0.85, -0.5, C.panel, 0.03).rbox(0.15, 0.075, 1.98, X(-0.02), 1.165, 0.0, C.pad, 0.036, 0, 0, 0, 3).rbox(0.15, 0.075, 1.0, X(-0.02), 1.165, -1.46, C.pad, 0.036, 0, 0, 0, 3);
  setKind(b, 'gloss').rbox(0.02, 0.075, 1.0, X(0.036), 1.075, 0.2, C.red, 0.009).rbox(0.02, 0.075, 0.76, X(0.036), 1.075, -0.78, C.red, 0.009);
  setKind(b, 'leather').rbox(0.02, 0.17, 0.82, X(0.036), 0.945, 0.12, C.tan, 0.01).rbox(0.02, 0.17, 0.7, X(0.036), 0.945, -0.78, C.tan, 0.01).rbox(0.1, 0.055, 0.56, X(0.075), 0.915, -0.02, C.tanDark, 0.026, 0, 0, 0, 3);
  for (const y of [0.866, 1.024]) b.rbox(0.004, 0.004, 0.8, X(0.047), y, 0.12, C.cream, 0.0015, 0, 0, 0, 1);
  setKind(b, 'metal').tube([X(0.05), 1.075, 0.36], [X(0.066), 1.075, 0.24], 0.008, C.chrome, 8).add(new THREE.TorusGeometry(0.034, 0.005, 6, 22), C.chrome, { p: [X(0.046), 1.075, 0.345], r: [0, Math.PI / 2, 0], s: [1.5, 1, 1] }, true); // kapı kolu
  b.tube([X(0.085), 0.955, 0.2], [X(0.085), 0.955, 0.02], 0.007, C.chrome, 8);
  setKind(b, 'gloss').rbox(0.055, 0.008, 0.15, X(0.075), 0.945, -0.1, C.black, 0.003); setKind(b, 'plastic'); for (const z of [-0.06, -0.11, -0.15]) b.rbox(0.02, 0.012, 0.028, X(0.075), 0.95, z, C.panel, 0.004);
  // Hoparlör ve harita gözü
  setKind(b, 'metal').add(new THREE.TorusGeometry(0.078, 0.005, 6, 32), 0x8a90a0, { p: [X(0.036), 0.73, 0.4], r: [0, Math.PI / 2, 0] }, true); setKind(b, 'fabric').add(new THREE.CylinderGeometry(0.076, 0.076, 0.008, 28), C.black, { p: [X(0.034), 0.73, 0.4], r: [0, 0, Math.PI / 2] });
  setKind(b, 'plastic').rbox(0.05, 0.13, 0.6, X(0.05), 0.69, -0.08, C.pad, 0.02);
  // Sütunlar ve cam fitilleri
  setKind(b, 'fabric').tube([s * 0.785, 1.13, 0.93], [s * 0.7, 1.84, 0.43], 0.042, C.trim, 12).rbox(0.075, 0.72, 0.15, s * 0.755, 1.49, -0.22, C.trim, 0.034, 0, 0, s * 0.11, 3).rbox(0.075, 0.72, 0.14, s * 0.755, 1.49, -1.03, C.trim, 0.034, 0, 0, s * 0.11, 3).rbox(0.09, 0.72, 0.2, s * 0.75, 1.49, -1.86, C.trim, 0.04, 0, 0, s * 0.11, 3);
  b.rbox(0.13, 0.085, 2.5, s * 0.69, 1.825, -0.82, C.roof, 0.04, 0, 0, 0, 3);
  setKind(b, 'plastic').rbox(0.02, 0.016, 2.6, s * 0.735, 1.785, -0.86, C.black, 0.007).rbox(0.02, 0.014, 2.6, s * 0.785, 1.207, -0.5, C.black, 0.006).tube([s * 0.748, 1.2, 0.86], [s * 0.683, 1.79, 0.455], 0.008, C.black, 6);
  for (const z of [-0.135, -0.305, -0.95, -1.11, -1.76]) b.rbox(0.018, 0.58, 0.012, s * 0.757, 1.5, z, C.black, 0.005, 0, 0, s * 0.11);
  // Emniyet kemeri ve tutamak
  setKind(b, 'fabric').rbox(0.005, 0.86, 0.045, s * 0.706, 1.27, -0.235, C.belt, 0.002, 0, 0, s * 0.03, 1); setKind(b, 'plastic').rbox(0.03, 0.075, 0.06, s * 0.71, 1.7, -0.22, C.pad, 0.012, 0, 0, s * 0.11); setKind(b, 'metal').rbox(0.008, 0.05, 0.05, s * 0.696, 1.12, -0.235, C.chrome, 0.003);
  setKind(b, 'plastic').tube([s * 0.655, 1.755, 0.12], [s * 0.655, 1.755, -0.08], 0.011, C.pad, 8); for (const z of [0.13, -0.09]) b.rbox(0.03, 0.05, 0.03, s * 0.665, 1.775, z, C.pad, 0.012);
  // Arka tekerlek davlumbazı
  setKind(b, 'fabric').rbox(0.36, 0.5, 1.04, s * 0.68, 0.76, -1.42, C.carpet, 0.1, 0, 0, 0, 3);
}

export function buildInterior() {
  const b = new MeshBuilder();
  setKind(b, 'plastic').add(sdfGeometry(dash, [-0.86, 0.9, 0.42], [0.86, 1.36, 1.04], 0.026), (c, n) => (n.y > 0.45 ? C.pad : 0x2c3140), {}, true);
  b.rbox(1.6, 0.26, 0.36, 0, 0.85, 0.72, C.panel, 0.07, 0, 0, 0, 3).rbox(1.66, 0.06, 0.14, 0, 1.135, 0.96, C.black, 0.028).rbox(1.6, 0.6, 0.06, 0, 0.75, 0.94, C.carpet, 0.02);
  setKind(b, 'gloss').rbox(1.57, 0.075, 0.03, 0, 1.045, 0.492, C.red, 0.014);                                                                                    // gövde renginde bant
  setKind(b, 'metal').rbox(1.57, 0.005, 0.006, 0, 1.086, 0.4785, C.chrome, 0.002).rbox(1.57, 0.005, 0.006, 0, 1.004, 0.4785, C.chrome, 0.002);
  for (const x of [0.7, -0.38, -0.7]) vent(b, x, 1.045, 0.474);
  // Yolcu tutamağı ve dikişler
  setKind(b, 'leather').tube([-0.68, 1.165, 0.505], [-0.42, 1.165, 0.505], 0.015, C.tanDark, 10); setKind(b, 'metal'); for (const x of [-0.69, -0.41]) b.tube([x, 1.165, 0.505], [x, 1.14, 0.56], 0.011, C.chrome, 8);
  setKind(b, 'fabric'); for (let i = 0; i < 24; i++) b.rbox(0.011, 0.0025, 0.0025, -0.755 + i * 0.0195, 1.105, 0.4885, C.cream, 0.001, 0, 0, 0, 1);
  // Orta ekran çerçevesi, düğmeler, klima
  setKind(b, 'gloss').rbox(0.33, 0.182, 0.022, -0.08, 1.186, 0.4735, C.black, 0.01, 0.15, 0, 0, 2); setKind(b, 'plastic').rbox(0.14, 0.1, 0.1, -0.08, 1.15, 0.53, C.black, 0.02);
  for (let i = 0; i < 5; i++) { setKind(b, 'gloss').rbox(0.036, 0.024, 0.014, -0.164 + i * 0.042, 1.048, 0.474, C.black, 0.005); setKind(b, 'plastic').rbox(0.014, 0.003, 0.003, -0.164 + i * 0.042, 1.05, 0.4665, i === 2 ? 0xff5040 : 0x9fb6ff, 0.001, 0, 0, 0, 1); }
  setKind(b, 'plastic').rbox(0.36, 0.34, 0.16, -0.08, 0.83, 0.57, C.pad, 0.05, 0.12, 0, 0, 3); for (const x of [-0.18, -0.08, 0.02]) knob(b, x, 0.945, 0.476);
  setKind(b, 'gloss').rbox(0.27, 0.05, 0.012, -0.08, 0.86, 0.488, C.black, 0.005, 0.12);
  // Orta konsol: vites, arazi kolu, bardaklık, el freni, kolçak
  setKind(b, 'plastic').rbox(0.25, 0.24, 1.06, -0.01, 0.68, 0.02, C.pad, 0.06, 0, 0, 0, 3); setKind(b, 'gloss').rbox(0.18, 0.008, 0.4, -0.01, 0.802, 0.2, C.black, 0.003);
  setKind(b, 'leather').add(new THREE.ConeGeometry(0.052, 0.1, 18, 3, true), C.tanDark, { p: [0.02, 0.85, 0.27] }, true).add(new THREE.ConeGeometry(0.034, 0.07, 14, 2, true), C.tanDark, { p: [-0.06, 0.835, 0.17] }, true);
  setKind(b, 'metal').tube([0.02, 0.86, 0.27], [0.02, 0.975, 0.24], 0.0075, C.chrome, 8).tube([-0.06, 0.84, 0.17], [-0.06, 0.92, 0.155], 0.006, C.chrome, 8).add(new THREE.TorusGeometry(0.05, 0.004, 6, 24), C.chrome, { p: [0.02, 0.808, 0.27], r: [Math.PI / 2, 0, 0] }, true);
  setKind(b, 'gloss').add(new THREE.SphereGeometry(0.03, 18, 12), C.black, { p: [0.02, 0.995, 0.235], s: [1, 1.15, 1] }, true).add(new THREE.SphereGeometry(0.02, 14, 10), C.red, { p: [-0.06, 0.93, 0.153] }, true);
  for (const z of [0.03, -0.07]) { setKind(b, 'metal').add(new THREE.TorusGeometry(0.04, 0.005, 6, 24), C.chrome, { p: [-0.03, 0.806, z], r: [Math.PI / 2, 0, 0] }, true); setKind(b, 'plastic').add(new THREE.CylinderGeometry(0.038, 0.038, 0.004, 20), 0x07080c, { p: [-0.03, 0.805, z] }); }
  setKind(b, 'leather').rbox(0.2, 0.1, 0.34, -0.01, 0.87, -0.34, C.tanDark, 0.045, 0, 0, 0, 3).tube([0.07, 0.83, 0.08], [0.07, 0.89, -0.1], 0.014, C.tanDark, 10);
  // Zemin, bagaj kapısı, tavan
  setKind(b, 'fabric').box(1.64, 0.04, 2.9, 0, 0.545, -0.5, C.carpet); setKind(b, 'plastic').rbox(1.56, 0.66, 0.08, 0, 0.87, -1.95, C.panel, 0.03).rbox(1.5, 0.07, 0.12, 0, 1.185, -1.93, C.pad, 0.03);
  setKind(b, 'fabric').rbox(1.46, 0.12, 0.1, 0, 1.795, -1.9, C.roof, 0.04).rbox(1.44, 0.07, 2.5, 0, 1.885, -0.8, C.roof, 0.034, 0, 0, 0, 3).tube([-0.7, 1.835, 0.42], [0.7, 1.835, 0.42], 0.04, C.roof, 12);
  setKind(b, 'plastic'); for (const s of [1, -1]) b.rbox(0.014, 0.54, 0.014, s * 0.665, 1.47, -1.915, C.black, 0.006);
  // Güneşlikler ve tavan lambası
  setKind(b, 'fabric'); for (const s of [1, -1]) { b.rbox(0.46, 0.022, 0.17, s * 0.39, 1.822, 0.29, C.trim, 0.01, -0.12, 0, 0, 2); b.tube([s * 0.17, 1.83, 0.36], [s * 0.62, 1.83, 0.36], 0.006, C.black, 6); }
  setKind(b, 'plastic').rbox(0.22, 0.035, 0.2, 0, 1.845, 0.14, C.trim, 0.016); setKind(b, 'gloss').rbox(0.075, 0.012, 0.05, 0.05, 1.826, 0.13, C.cream, 0.005).rbox(0.075, 0.012, 0.05, -0.05, 1.826, 0.13, C.cream, 0.005);
  door(b, 1); door(b, -1);
  seat(b, 0.4, -0.2, 0.52); seat(b, -0.4, -0.2, 0.52);
  setKind(b, 'leather').rbox(1.0, 0.16, 0.46, 0, 0.8, -1.2, C.tan, 0.06, 0, 0, 0, 3).rbox(1.0, 0.56, 0.14, 0, 1.08, -1.5, C.tan, 0.06, -0.2, 0, 0, 3); for (const x of [0.3, -0.3]) b.rbox(0.23, 0.13, 0.08, x, 1.4, -1.565, C.tanDark, 0.036, -0.15, 0, 0, 3);
  // Direksiyon kolonu, sinyal ve silecek kolları
  setKind(b, 'plastic').rbox(0.12, 0.11, 0.24, 0.38, 1.12, 0.42, C.pad, 0.045, 0.42, 0, 0, 3); for (const s of [1, -1]) b.tube([0.38 + s * 0.05, 1.15, 0.375], [0.38 + s * 0.165, 1.185, 0.36], 0.0075, C.black, 8).rbox(0.035, 0.014, 0.016, 0.38 + s * 0.17, 1.187, 0.359, C.black, 0.006, 0, 0, s * 0.28);
  // Pedallar
  setKind(b, 'metal'); for (const [x, w] of [[0.3, 0.06], [0.42, 0.11]]) b.rbox(w, 0.1, 0.012, x, 0.66, 0.78, C.chrome, 0.005, -0.5);
  return b.build();
}

export function buildSteeringWheel() {
  const b = new MeshBuilder(), R = 0.185;
  setKind(b, 'leather').add(new THREE.TorusGeometry(R, 0.0165, 14, 64), C.black, {}, true);
  for (const a of [0.18, 2.96]) b.add(new THREE.SphereGeometry(0.0205, 14, 10), C.black, { p: [Math.cos(a) * R, Math.sin(a) * R, 0], s: [1, 2.1, 1], r: [0, 0, a > 2 ? 0.18 : -0.18] }, true); // başparmak yatağı
  for (let i = 0; i < 90; i++) { const a = (i / 90) * 6.2832; b.box(0.0016, 0.006, 0.0016, Math.cos(a) * (R - 0.0166), Math.sin(a) * (R - 0.0166), -0.002, C.red, 0, 0, a + 0.5); }
  setKind(b, 'plastic').add(sdfGeometry((x, y, z) => smin(box(x, y, z, 0.066, 0.052, 0.022, 0.03), box(x, y + 0.01, z - 0.012, 0.13, 0.024, 0.012, 0.012), 0.03), [-0.16, -0.08, -0.05], [0.16, 0.08, 0.05], 0.011), C.pad, {}, true);
  setKind(b, 'metal').rbox(0.028, 0.115, 0.012, 0, -0.115, 0.008, C.chrome, 0.005); for (const s of [1, -1]) b.rbox(0.075, 0.03, 0.012, s * 0.14, -0.006, 0.012, C.chrome, 0.005);
  b.add(new THREE.TorusGeometry(0.02, 0.0028, 8, 28), C.chrome, { p: [0, 0.004, -0.0225] }, true); for (const [x, y] of [[-0.007, -0.002], [0.006, 0.003]]) b.add(new THREE.ConeGeometry(0.008, 0.014, 4), C.chrome, { p: [x, y + 0.002, -0.0225], s: [1, 1, 0.3] });
  setKind(b, 'gloss'); for (const s of [1, -1]) for (const [y, c] of [[0.008, 0x9fb6ff], [-0.014, 0x9fb6ff]]) { b.rbox(0.03, 0.017, 0.006, s * 0.108, y, -0.004, C.black, 0.0025); b.rbox(0.01, 0.0025, 0.002, s * 0.108, y, -0.0078, c, 0.001, 0, 0, 0, 1); }
  setKind(b, 'leather').add(new THREE.TorusGeometry(R, 0.0172, 12, 6, 0.13).rotateZ(Math.PI / 2 - 0.065), C.red, {}, true);
  return b.build();
}
