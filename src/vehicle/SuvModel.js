// Oval hatlı, kırmızı-beyaz jeep. Gövde kabukları SDF'ten (keskin kenar yok), ayrıntılar
// yuvarlatılmış parçalardan oluşur. Model uzayı: y=0 tekerlek altı, +Z ileri, +X sol.
import * as THREE from 'three';
import { MeshBuilder } from '../core/MeshBuilder.js';
import { sdfGeometry, box, box2, poly, smin, smax } from '../core/Sdf.js';

const C = {
  red: 0xd9282f, redDark: 0x9c1d28, white: 0xf7f5f6, dark: 0x2b3042, black: 0x1b1f2e, grey: 0x5f6783, silver: 0xc3cadd,
  tan: 0xc99f7c, tanDark: 0x8a6650, orange: 0xf07a22, green: 0x3f7257, tire: 0x20242f, snow: 0xf4f6ff, snowLow: 0xc3cdf6,
};
const AX = 1.4;

// --- Gövde kabukları -------------------------------------------------------
const planTaper = (z) => { const k = Math.max(0, Math.abs(z) - 1.15) / 0.98; return 0.12 * k * k; };

function lowerBody(x, y, z) {
  const ax = Math.abs(x), hood = Math.max(0, z - 0.85);
  let d = box(ax, y - 0.8 + hood * 0.035, z, 0.87 - planTaper(z), 0.36, 2.12, 0.2);
  d = smin(d, box(ax, y - 1.14 + hood * 0.05, z - 1.4, 0.5, 0.075, 0.62, 0.07), 0.12);          // kaput kabartması
  d = smin(d, box(ax - 0.89, y - 0.99, z + 0.35, 0.03, 0.035, 1.25, 0.03), 0.09);               // omuz çizgisi
  for (const w of [AX, -AX]) {
    const r = Math.hypot(z - w, y - 0.5), q = [r - 0.52, ax - 0.86];                            // şişkin çamurluk
    const f = Math.hypot(Math.max(q[0], 0), Math.max(q[1], 0)) + Math.min(Math.max(q[0], q[1]), 0) - 0.1;
    d = smin(d, smax(f, 0.42 - y, 0.05), 0.14);
  }
  for (const w of [AX, -AX]) d = smax(d, -Math.max(Math.hypot(z - w, y - 0.46) - 0.5, 0.52 - ax), 0.05); // tekerlek boşluğu
  return smax(d, 0.44 - y, 0.08);
}
const CAB = [[0.78, 1.0], [0.27, 1.72], [-1.86, 1.75], [-1.95, 1.0]];
function cabin(x, y, z) {
  const side = Math.abs(x) - (0.86 - 0.13 * Math.max(0, y - 1.08));
  let d = smax(poly(z, y, CAB) - 0.17, side, 0.24);
  // Tavan oluğu: ince, yumuşak bir hat
  return smin(d, smax(Math.abs(y - 1.79) - 0.022, Math.max(side - 0.018, poly(z, y, CAB) - 0.185), 0.03), 0.04);
}
const WIN = [
  [[0.58, 1.25], [0.27, 1.66], [-0.1, 1.66], [-0.1, 1.25]],
  [[-0.3, 1.25], [-0.3, 1.66], [-0.94, 1.66], [-0.94, 1.25]],
  [[-1.14, 1.25], [-1.14, 1.66], [-1.76, 1.66], [-1.76, 1.25]],
];
function glass(x, y, z) {
  let w = 1e9;
  for (const p of WIN) w = Math.min(w, poly(z, y, p) - 0.055);
  const taper = 0.1 * (y - 1.2), s = Math.abs(x);
  w = Math.max(w, 0.5 - s);
  w = Math.min(w, Math.max(box2(x, y - 1.47, 0.72 - taper, 0.27, 0.1), 0.15 - z));   // ön cam
  w = Math.min(w, Math.max(box2(x, y - 1.46, 0.66 - taper, 0.26, 0.1), z + 1.85));   // arka cam
  return Math.max(cabin(x, y, z) - 0.012, w);
}
function flares(x, y, z) {
  let d = 1e9;
  for (const w of [AX, -AX]) {
    const r = Math.hypot(z - w, y - 0.48);
    d = Math.min(d, box2(r - 0.565, Math.abs(x) - 0.9, 0.055, 0.085, 0.045));
  }
  return smax(d, 0.4 - y, 0.03);
}
const bumper = (z0, s) => (x, y, z) => box(x, y - 0.57, z - z0 + s * 0.13 * x * x, 0.88, 0.115, 0.13, 0.1);

// --- Araç üstü kar -----------------------------------------------------------
const wob = (x, z) => 0.022 * Math.sin(x * 5.1 + z * 2.3) + 0.018 * Math.sin(z * 4.3 - x * 3.1);
function snowCaps(x, y, z) {
  const w = wob(x, z), e = 0.035 * Math.sin(z * 6 + 1) + 0.03 * Math.sin(x * 7);
  let d = box(x, y - 1.965 - w, z + 0.79, 0.77 + e, 0.075, 1.1 + e, 0.07);                      // tavan
  d = smin(d, box(x - 0.34, y - 2.375 - w, z + 0.86, 0.32 + e * 0.6, 0.065, 0.62 + e, 0.062), 0.05); // bagaj üstü
  d = smin(d, box(x + 0.34, y - 2.335 - w, z + 0.86, 0.33 + e * 0.6, 0.065, 0.62 + e, 0.062), 0.05);
  d = Math.min(d, box(x, y - 1.205 - w * 0.7, z - 0.98, 0.72 + e, 0.045, 0.1 + e * 0.6, 0.044));  // cam dibi
  d = Math.min(d, box(Math.abs(x) - 0.72, y - 1.13 - w * 0.6, z - 1.5, 0.11 + e * 0.5, 0.05, 0.42 + e, 0.048)); // çamurluk üstü
  d = Math.min(d, box(x, y - 0.71 - w * 0.6, z + 2.19 - 0.12 * x * x, 0.8, 0.055, 0.12, 0.05));  // arka tampon
  d = Math.min(d, box(x, y - 0.71 - w * 0.6, z - 2.2 + 0.12 * x * x, 0.78, 0.05, 0.11, 0.05));   // ön tampon
  const r = Math.hypot(x, y - 0.99), a = Math.atan2(x, y - 0.99);                                 // stepne tepesi
  d = Math.min(d, Math.max(Math.hypot(r - 0.38, (z + 2.33) * 0.75) - 0.075 - 0.02 * Math.sin(a * 5), Math.abs(a) - 1.15));
  return d;
}

function shells() {
  const out = {}, q = 0.066;
  const snowCol = (c, n) => (n.y > 0.35 ? C.snow : C.snowLow);
  const b = new MeshBuilder(), f = new MeshBuilder(), g = new MeshBuilder(), s = new MeshBuilder();
  const front = (x, y, z) => Math.max(lowerBody(x, y, z), 0.86 - z), rear = (x, y, z) => Math.max(lowerBody(x, y, z), z - 0.88);
  f.add(sdfGeometry(front, [-1.1, 0.34, 0.76], [1.1, 1.36, 2.3], q), C.red, {}, true);
  b.add(sdfGeometry(rear, [-1.1, 0.34, -2.3], [1.1, 1.36, 0.98], q), C.red, {}, true);
  b.add(sdfGeometry(cabin, [-1.05, 0.95, -2.3], [1.05, 2.05, 1.1], q), C.white, {}, true);
  g.add(sdfGeometry(glass, [-1.05, 1.1, -2.3], [1.05, 1.85, 1.1], 0.045), 0x18203a, {}, true);
  const fl = (lo, hi) => sdfGeometry(flares, [-1.08, 0.32, lo], [1.08, 1.2, hi], 0.052);
  f.add(fl(0.68, 2.1), C.dark, {}, true); b.add(fl(-2.1, -0.68), C.dark, {}, true);
  f.add(sdfGeometry(bumper(2.24, 1), [-1, 0.38, 1.9], [1, 0.76, 2.46], 0.058), C.dark, {}, true);
  b.add(sdfGeometry(bumper(-2.24, -1), [-1, 0.38, -2.46], [1, 0.76, -1.9], 0.058), C.dark, {}, true);
  s.add(sdfGeometry(snowCaps, [-1, 0.6, -2.56], [1, 2.55, 2.45], 0.064), snowCol, {}, true);
  return Object.assign(out, { b, f, g, s });
}

// --- Ayrıntılar ---------------------------------------------------------------
function frontDetails(b) {
  // Izgara: yuvarlak farlar arasında dikey yarıklar
  b.rbox(1.4, 0.34, 0.12, 0, 0.92, 2.1, C.white, 0.14, 0, 0, 0, 3);
  for (let i = -3; i <= 3; i++) b.rbox(0.055, 0.23, 0.05, i * 0.105, 0.92, 2.15, C.black, 0.026);
  for (const s of [1, -1]) {
    b.add(new THREE.TorusGeometry(0.135, 0.032, 8, 20), C.silver, { p: [s * 0.55, 0.92, 2.155] }, true);
    b.rbox(0.15, 0.075, 0.07, s * 0.56, 0.735, 2.1, C.orange, 0.035);
    b.tube([s * 0.36, 0.6, 2.36], [s * 0.36, 0.8, 2.33], 0.03, C.black);
    b.add(new THREE.TorusGeometry(0.055, 0.02, 6, 12), C.orange, { p: [s * 0.6, 0.55, 2.36], r: [0, Math.PI / 2, 0] }, true);
    // Yan aynalar
    b.tube([s * 0.86, 1.2, 0.66], [s * 1.02, 1.27, 0.66], 0.022, C.black);
    b.rbox(0.19, 0.24, 0.12, s * 1.08, 1.35, 0.66, C.black, 0.058, 0, 0, 0, 3);
  }
  b.tube([-0.36, 0.8, 2.33], [0.36, 0.8, 2.33], 0.03, C.black);
  b.rbox(0.42, 0.11, 0.03, 0, 0.575, 2.38, C.white, 0.014);
  // Kaput mandalları
  for (const s of [1, -1]) { b.rbox(0.05, 0.05, 0.13, s * 0.62, 1.15, 1.95, C.black, 0.02, 0.1); }
}

function rearDetails(b) {
  for (const s of [1, -1]) {
    for (const z of [0.66, -0.2, -1.04]) b.rbox(0.012, 0.5, 0.014, s * 0.876, 0.88, z, C.redDark, 0.005, 0, 0, 0, 1);
    for (const z of [-0.06, -0.9]) b.rbox(0.05, 0.05, 0.17, s * 0.895, 1.06, z, C.black, 0.022);
    b.rbox(0.12, 0.07, 1.5, s * 0.93, 0.47, 0, C.dark, 0.034);
    b.rbox(0.18, 0.3, 0.07, s * 0.72, 0.93, -2.1, C.black, 0.034, 0, s * -0.12);
    b.rbox(0.07, 0.07, 0.04, s * 0.42, 1.76, -2.06, C.black, 0.02);
    // Bagaj rayları
    b.tube([s * 0.74, 2.06, 0.2], [s * 0.74, 2.06, -1.78], 0.026, C.black); b.tube([s * 0.74, 2.2, 0.1], [s * 0.74, 2.2, -1.7], 0.026, C.black);
    for (const z of [0.16, -0.48, -1.12, -1.74]) b.tube([s * 0.74, 1.9, z], [s * 0.74, 2.2, z], 0.022, C.black, 6);
  }
  for (const z of [0.2, -1.78]) { b.tube([-0.74, 2.06, z], [0.74, 2.06, z], 0.026, C.black); b.tube([-0.74, 2.2, z > 0 ? 0.1 : -1.7], [0.74, 2.2, z > 0 ? 0.1 : -1.7], 0.026, C.black); }
  // Turuncu ve yeşil çantalar, kayışlar
  for (const z of [-0.55, -1.18]) {
    b.rbox(0.62, 0.34, 0.6, 0.34, 2.19, z, C.orange, 0.12, 0, 0, 0, 3);
    b.rbox(0.64, 0.3, 0.6, -0.34, 2.17, z, C.green, 0.12, 0, 0, 0, 3);
    for (const [x, h] of [[0.5, 0.35], [0.18, 0.35], [-0.18, 0.31], [-0.5, 0.31]]) b.rbox(0.05, h, 0.615, x, h === 0.35 ? 2.19 : 2.17, z, C.black, 0.12, 0, 0, 0, 3);
  }
  // Stepne: yuvarlak lastik, koyu kılıf, dağ amblemi
  const prof = [[0.0, 0.1], [0.3, 0.1], [0.36, 0.085], [0.39, 0.04], [0.395, -0.03], [0.37, -0.09], [0.3, -0.11], [0, -0.11]].map(([r, y]) => new THREE.Vector2(r, -y));
  b.add(new THREE.LatheGeometry(prof, 32).rotateX(-Math.PI / 2), C.tire, { p: [0, 0.99, -2.31] }, true);
  b.add(new THREE.TorusGeometry(0.29, 0.012, 6, 32), C.grey, { p: [0, 0.99, -2.418] }, true);
  const m = [[-0.2, -0.08], [-0.09, 0.07], [-0.045, 0.01], [0.03, 0.13], [0.2, -0.08]];
  for (let i = 0; i + 1 < m.length; i++) b.tube([m[i][0], 0.98 + m[i][1], -2.425], [m[i + 1][0], 0.98 + m[i + 1][1], -2.425], 0.011, C.white, 5);
  b.tube([-0.2, 0.9, -2.425], [0.2, 0.9, -2.425], 0.011, C.white, 5);
}

function buildWheel() {
  const b = new MeshBuilder(), w = 0.15, R = 0.4;
  const lathe = (pts, seg) => new THREE.LatheGeometry(pts.map(([r, x]) => new THREE.Vector2(r, x)), seg).rotateZ(-Math.PI / 2);
  b.add(lathe([[0.24, -0.11], [0.3, -0.145], [0.36, -0.14], [0.392, -0.1], [R, -0.04], [R, 0.04], [0.392, 0.1], [0.36, 0.14], [0.3, 0.145], [0.24, 0.11]], 24), C.tire, {}, true);
  for (let i = 0; i < 20; i++) for (const [x, o, tw] of [[w * 0.52, 0, 0.3], [-w * 0.52, 0.5, -0.3]]) {
    b.add(new THREE.BoxGeometry(w * 0.9, 0.032, 0.062).rotateY(tw).translate(x, R, 0).rotateX(((i + o) / 20) * Math.PI * 2), 0x2f3442);
  }
  b.add(lathe([[0.255, 0.1], [0.235, 0.12], [0.215, 0.07], [0.12, 0.085], [0.09, 0.115], [0, 0.12]], 20), C.silver);
  b.add(lathe([[0, -0.06], [0.25, -0.06], [0.25, -0.11]], 14), C.grey);
  for (let i = 0; i < 8; i++) b.add(new THREE.CylinderGeometry(0.03, 0.03, 0.01, 8).rotateZ(Math.PI / 2).translate(0.08, 0.168, 0).rotateX((i / 8) * Math.PI * 2), C.black);
  b.add(new THREE.SphereGeometry(0.05, 10, 6), C.red, { p: [0.115, 0, 0], s: [0.5, 1, 1] }, true);
  return b.build(40);
}

// --- Sürücü kabini (yalnızca birinci şahıs kamerasında çizilir) -----------------
export const GAUGE = { angle: (kmh) => ((kmh - 60) / 60) * 2.1, center: [0.38, 1.2, 0.482] };

function buildInterior() {
  const b = new MeshBuilder();
  b.rbox(1.62, 0.26, 0.42, 0, 1.03, 0.72, C.dark, 0.1, 0, 0, 0, 3);
  b.rbox(1.58, 0.07, 0.03, 0, 1.0, 0.505, C.red, 0.03);
  b.rbox(0.46, 0.2, 0.22, 0.38, 1.18, 0.61, C.black, 0.09, 0, 0, 0, 3);
  b.rbox(0.36, 0.21, 0.07, -0.08, 1.16, 0.55, C.black, 0.05, -0.15, 0, 0, 3);
  b.rbox(0.3, 0.155, 0.012, -0.08, 1.158, 0.512, 0x1d2b57, 0.005, -0.15);
  for (const x of [-0.66, -0.44, 0.7]) { b.add(new THREE.TorusGeometry(0.06, 0.014, 6, 16), C.silver, { p: [x, 1.08, 0.505] }, true); b.add(new THREE.CylinderGeometry(0.055, 0.055, 0.02, 16), C.black, { p: [x, 1.08, 0.51], r: [Math.PI / 2, 0, 0] }); }
  // Kadran 0-120 km/s
  b.add(new THREE.CylinderGeometry(0.082, 0.082, 0.02, 28), 0x10142a, { p: [0.38, 1.2, 0.497], r: [Math.PI / 2, 0, 0] });
  b.add(new THREE.TorusGeometry(0.083, 0.008, 6, 28), C.silver, { p: [0.38, 1.2, 0.488] }, true);
  for (let i = 0; i <= 6; i++) { const a = GAUGE.angle(i * 20); b.box(0.006, 0.018, 0.004, 0.38 - Math.sin(a) * 0.065, 1.2 + Math.cos(a) * 0.065, 0.485, i > 4 ? 0xff5b52 : 0xffffff, 0, 0, a); }
  // Havalandırma, düğme sırası, gösterge dikişi, tutamak
  for (const x of [-0.66, -0.44, 0.7]) for (let i = -2; i <= 2; i++) b.box(0.094, 0.006, 0.01, x, 1.08 + i * 0.019, 0.497, C.grey, 0.5);
  for (let i = 0; i < 5; i++) { b.rbox(0.042, 0.03, 0.02, -0.175 + i * 0.048, 1.035, 0.497, C.black, 0.008); b.rbox(0.018, 0.004, 0.004, -0.175 + i * 0.048, 1.04, 0.486, i === 1 ? 0xffb526 : 0x9fb6ff, 0.001); }
  for (const x of [-0.21, 0.05]) { b.add(new THREE.CylinderGeometry(0.02, 0.023, 0.03, 16), C.silver, { p: [x, 0.985, 0.485], r: [Math.PI / 2, 0, 0] }); }
  for (let i = 0; i < 46; i++) b.box(0.016, 0.004, 0.004, -0.75 + i * 0.0333, 1.112, 0.515 + 0.0, 0xe9d6bc);
  b.tube([-0.7, 1.13, 0.5], [-0.36, 1.13, 0.5], 0.016, C.black, 8);
  b.add(new THREE.TorusGeometry(0.03, 0.007, 6, 16), C.orange, { p: [0.03, 1.62, 0.37], s: [1, 1.3, 1] }, true); b.tube([0.03, 1.7, 0.37], [0.03, 1.655, 0.37], 0.003, C.black, 4);
  // Kapılar, sütunlar, tavan
  for (const s of [1, -1]) {
    b.rbox(0.14, 0.66, 2.9, s * 0.83, 0.86, -0.5, C.redDark, 0.06);
    b.rbox(0.18, 0.09, 2.9, s * 0.82, 1.17, -0.5, C.dark, 0.044);
    b.rbox(0.07, 0.07, 0.7, s * 0.73, 1.0, -0.1, C.black, 0.03);
    b.tube([s * 0.79, 1.12, 0.94], [s * 0.7, 1.84, 0.42], 0.045, C.white, 10);
    b.tube([s * 0.79, 1.15, -0.2], [s * 0.72, 1.82, -0.2], 0.055, C.white, 10);
    b.rbox(0.1, 0.09, 2.6, s * 0.7, 1.82, -0.85, C.white, 0.044);
  }
  b.rbox(1.5, 0.08, 2.6, 0, 1.87, -0.85, 0xd8cfd2, 0.038);
  b.tube([-0.7, 1.835, 0.42], [0.7, 1.835, 0.42], 0.045, C.white, 10);
  b.rbox(1.66, 0.06, 0.14, 0, 1.135, 0.96, C.black, 0.028);
  b.box(1.6, 0.05, 1.9, 0, 0.6, 0, C.black);
  b.rbox(0.26, 0.3, 0.9, 0, 0.75, 0.15, C.dark, 0.08);
  b.tube([0, 0.86, 0.26], [0, 1.0, 0.2], 0.014, C.silver); b.add(new THREE.SphereGeometry(0.036, 10, 8), C.black, { p: [0, 1.02, 0.195] }, true);
  for (const x of [0.4, -0.4]) { b.rbox(0.5, 0.18, 0.52, x, 0.78, -0.22, C.tan, 0.08, 0, 0, 0, 3); b.rbox(0.48, 0.62, 0.16, x, 1.1, -0.54, C.tan, 0.075, -0.16, 0, 0, 3); }
  b.tube([0, 1.82, 0.4], [0, 1.74, 0.37], 0.012, C.black, 6);
  b.rbox(0.27, 0.085, 0.045, 0, 1.71, 0.36, C.black, 0.022, 0, 0, 0, 3);
  return b.build();
}

function buildSteeringWheel() {
  const b = new MeshBuilder();
  b.add(new THREE.TorusGeometry(0.18, 0.02, 10, 36), C.black, {}, true);
  b.add(new THREE.SphereGeometry(0.062, 16, 8), C.dark, { s: [1, 1, 0.45] }, true);
  b.add(new THREE.SphereGeometry(0.03, 12, 6), C.red, { p: [0, 0, -0.022], s: [1, 1, 0.4] }, true);
  for (const a of [0, Math.PI, Math.PI * 1.5]) b.tube([Math.cos(a) * 0.05, Math.sin(a) * 0.05, 0], [Math.cos(a) * 0.17, Math.sin(a) * 0.17, 0], 0.014, C.silver, 8);
  b.rbox(0.035, 0.045, 0.046, 0, 0.18, 0, C.red, 0.018);
  return b.build();
}

function buildMirrors() {
  const b = new MeshBuilder();
  for (const s of [1, -1]) b.rbox(0.15, 0.19, 0.01, s * 1.08, 1.35, 0.597, 0xffffff, 0.004);
  b.rbox(0.24, 0.064, 0.004, 0, 1.71, 0.335, 0xffffff, 0.002);
  return b.build();
}

const lens = (list) => { const b = new MeshBuilder(); for (const [x, y, z, w, h, d, c, r] of list) b.rbox(w, h, d, x, y, z, c, r, 0, 0, 0, 3); return b.build(); };

export function buildSuv() {
  const { b, f, g, s } = shells();
  frontDetails(f); rearDetails(b);
  const lamps = new MeshBuilder();
  for (const x of [0.55, -0.55]) lamps.add(new THREE.SphereGeometry(0.118, 18, 8), 0xfff3cf, { p: [x, 0.92, 2.15], s: [1, 1, 0.3] }, true);
  // Gölge için sade kabuk: ayrıntılı gövde gölge geçişinde çizilmez
  const hull = (x, y, z) => Math.min(lowerBody(x, y, z), cabin(x, y, z), box(x, y - 2.17, z + 0.86, 0.66, 0.2, 0.62, 0.1), box(x, y - 0.99, z + 2.3, 0.36, 0.36, 0.1, 0.1));
  return {
    hull: sdfGeometry(hull, [-1.15, 0.3, -2.6], [1.15, 2.6, 2.4], 0.15),
    front: f.build(), rear: b.build(), glass: g.build(), snow: s.build(), wheel: buildWheel(),
    interior: buildInterior(), steering: buildSteeringWheel(), mirrors: buildMirrors(), lamps: lamps.build(),
    tail: lens([1, -1].flatMap((k) => [[k * 0.72, 0.985, -2.135, 0.14, 0.13, 0.05, 0xffffff, 0.024], [k * 0.72, 0.845, -2.13, 0.14, 0.09, 0.05, 0xd8b0a0, 0.024]])),
    needle: new MeshBuilder().box(0.007, 0.062, 0.003, 0, 0.024, 0, 0xff5b52).build(),
  };
}
