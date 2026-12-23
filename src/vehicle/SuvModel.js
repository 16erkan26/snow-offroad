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
  d = Math.min(d, box(x, y - 1.205 - w * 0.7, z - 0.98, 0.72 + e, 0.045, 0.1 + e * 0.6, 0.044));  // cam dibi
  d = Math.min(d, box(Math.abs(x) - 0.72, y - 1.13 - w * 0.6, z - 1.5, 0.11 + e * 0.5, 0.05, 0.42 + e, 0.048)); // çamurluk üstü
  d = Math.min(d, box(x, y - 0.71 - w * 0.6, z + 2.19 - 0.12 * x * x, 0.8, 0.055, 0.12, 0.05));  // arka tampon
  d = Math.min(d, box(x, y - 0.71 - w * 0.6, z - 2.2 + 0.12 * x * x, 0.78, 0.05, 0.11, 0.05));   // ön tampon
  const r = Math.hypot(x, y - 0.99), a = Math.atan2(x, y - 0.99);                                 // stepne tepesi
  d = Math.min(d, Math.max(Math.hypot(r - 0.38, (z + 2.33) * 0.75) - 0.075 - 0.02 * Math.sin(a * 5), Math.abs(a) - 1.15));
  return d;
}

/** Çantaların üstündeki kar. */
function bagSnow(x, y, z) {
  const w = wob(x, z), e = 0.035 * Math.sin(z * 6 + 1) + 0.03 * Math.sin(x * 7);
  return smin(box(x - 0.34, y - 2.375 - w, z + 0.86, 0.32 + e * 0.6, 0.065, 0.62 + e, 0.062), box(x + 0.34, y - 2.335 - w, z + 0.86, 0.33 + e * 0.6, 0.065, 0.62 + e, 0.062), 0.05);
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
  const t = new MeshBuilder(); t.add(sdfGeometry(bagSnow, [-0.8, 2.2, -1.7], [0.8, 2.55, 0], 0.064), snowCol, {}, true);
  return Object.assign(out, { b, f, g, s, t });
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

function rearDetails(b, k, a) { // b: gövde, k: bagaj rayı, a: çantalar
  for (const s of [1, -1]) {
    for (const z of [0.66, -0.2, -1.04]) b.rbox(0.012, 0.5, 0.014, s * 0.876, 0.88, z, C.redDark, 0.005, 0, 0, 0, 1);
    for (const z of [-0.06, -0.9]) b.rbox(0.05, 0.05, 0.17, s * 0.895, 1.06, z, C.black, 0.022);
    b.rbox(0.12, 0.07, 1.5, s * 0.93, 0.47, 0, C.dark, 0.034);
    b.rbox(0.18, 0.3, 0.07, s * 0.72, 0.93, -2.1, C.black, 0.034, 0, s * -0.12);
    b.rbox(0.07, 0.07, 0.04, s * 0.42, 1.76, -2.06, C.black, 0.02);
    // Bagaj rayları
    k.tube([s * 0.74, 2.06, 0.2], [s * 0.74, 2.06, -1.78], 0.026, C.black); k.tube([s * 0.74, 2.2, 0.1], [s * 0.74, 2.2, -1.7], 0.026, C.black);
    for (const z of [0.16, -0.48, -1.12, -1.74]) k.tube([s * 0.74, 1.9, z], [s * 0.74, 2.2, z], 0.022, C.black, 6);
  }
  for (const z of [0.2, -1.78]) { k.tube([-0.74, 2.06, z], [0.74, 2.06, z], 0.026, C.black); k.tube([-0.74, 2.2, z > 0 ? 0.1 : -1.7], [0.74, 2.2, z > 0 ? 0.1 : -1.7], 0.026, C.black); }
  // Turuncu ve yeşil çantalar, kayışlar
  for (const z of [-0.55, -1.18]) {
    a.rbox(0.62, 0.34, 0.6, 0.34, 2.19, z, C.orange, 0.12, 0, 0, 0, 3);
    a.rbox(0.64, 0.3, 0.6, -0.34, 2.17, z, C.green, 0.12, 0, 0, 0, 3);
    for (const [x, h] of [[0.5, 0.35], [0.18, 0.35], [-0.18, 0.31], [-0.5, 0.31]]) a.rbox(0.05, h, 0.615, x, h === 0.35 ? 2.19 : 2.17, z, C.black, 0.12, 0, 0, 0, 3);
  }
  // Stepne: yuvarlak lastik, koyu kılıf, dağ amblemi
  const prof = [[0.0, 0.1], [0.3, 0.1], [0.36, 0.085], [0.39, 0.04], [0.395, -0.03], [0.37, -0.09], [0.3, -0.11], [0, -0.11]].map(([r, y]) => new THREE.Vector2(r, -y));
  b.add(new THREE.LatheGeometry(prof, 32).rotateX(-Math.PI / 2), C.tire, { p: [0, 0.99, -2.31] }, true);
  b.add(new THREE.TorusGeometry(0.29, 0.012, 6, 32), C.grey, { p: [0, 0.99, -2.418] }, true);
  const m = [[-0.2, -0.08], [-0.09, 0.07], [-0.045, 0.01], [0.03, 0.13], [0.2, -0.08]];
  for (let i = 0; i + 1 < m.length; i++) b.tube([m[i][0], 0.98 + m[i][1], -2.425], [m[i + 1][0], 0.98 + m[i + 1][1], -2.425], 0.011, C.white, 5);
  b.tube([-0.2, 0.9, -2.425], [0.2, 0.9, -2.425], 0.011, C.white, 5);
}

/** style: gumus, siyah, altin (klasik sac jant) ya da kollu, kollu-siyah (altı kollu). */
export function buildWheel(style = 'gumus') {
  const rim = { siyah: 0x2a2e3a, altin: 0xd8a84a, 'kollu-siyah': 0x2a2e3a }[style] ?? C.silver;
  const b = new MeshBuilder(), w = 0.15, R = 0.4;
  const lathe = (pts, seg) => new THREE.LatheGeometry(pts.map(([r, x]) => new THREE.Vector2(r, x)), seg).rotateZ(-Math.PI / 2);
  b.add(lathe([[0.24, -0.11], [0.3, -0.145], [0.36, -0.14], [0.392, -0.1], [R, -0.04], [R, 0.04], [0.392, 0.1], [0.36, 0.14], [0.3, 0.145], [0.24, 0.11]], 24), C.tire, {}, true);
  for (let i = 0; i < 20; i++) for (const [x, o, tw] of [[w * 0.52, 0, 0.3], [-w * 0.52, 0.5, -0.3]]) {
    b.add(new THREE.BoxGeometry(w * 0.9, 0.032, 0.062).rotateY(tw).translate(x, R, 0).rotateX(((i + o) / 20) * Math.PI * 2), 0x2f3442);
  }
  if (style.startsWith('kollu')) {
    b.add(lathe([[0.262, 0.1], [0.24, 0.128], [0.222, 0.1], [0.22, 0.0], [0, -0.01]], 24), (c) => (c.y * c.y + c.z * c.z > 0.045 ? rim : 0x1b1f2e)); b.add(lathe([[0.078, 0.0], [0.074, 0.105], [0, 0.112]], 18), rim);
    for (let i = 0; i < 6; i++) b.add(new THREE.BoxGeometry(0.035, 0.18, 0.052).translate(0.088, 0.145, 0).rotateX((i / 6) * Math.PI * 2), rim);
  } else b.add(lathe([[0.255, 0.1], [0.235, 0.12], [0.215, 0.07], [0.12, 0.085], [0.09, 0.115], [0, 0.12]], 20), rim);
  b.add(lathe([[0, -0.06], [0.25, -0.06], [0.25, -0.11]], 14), C.grey);
  if (!style.startsWith('kollu')) for (let i = 0; i < 8; i++) b.add(new THREE.CylinderGeometry(0.03, 0.03, 0.01, 8).rotateZ(Math.PI / 2).translate(0.08, 0.168, 0).rotateX((i / 8) * Math.PI * 2), style === 'siyah' ? 0x565d72 : C.black);
  b.add(new THREE.SphereGeometry(0.05, 10, 6), C.red, { p: [0.115, 0, 0], s: [0.5, 1, 1] }, true);
  return b.build(40);
}

function buildMirrors() {
  const b = new MeshBuilder();
  for (const s of [1, -1]) b.rbox(0.15, 0.19, 0.01, s * 1.08, 1.35, 0.597, 0xffffff, 0.004);
  return b.build();
}

const lens = (list) => { const b = new MeshBuilder(); for (const [x, y, z, w, h, d, c, r] of list) b.rbox(w, h, d, x, y, z, c, r, 0, 0, 0, 3); return b.build(); };

/** Tavanın önündeki dört farlı ışık çubuğu. */
function lightBar() {
  const b = new MeshBuilder(), l = new MeshBuilder(); b.tube([-0.6, 2.06, 0.32], [0.6, 2.06, 0.32], 0.022, C.black, 8); for (const s of [1, -1]) b.tube([s * 0.58, 1.9, 0.26], [s * 0.58, 2.06, 0.32], 0.02, C.black, 6);
  for (const x of [-0.42, -0.14, 0.14, 0.42]) { b.add(new THREE.CylinderGeometry(0.095, 0.06, 0.09, 18).rotateX(Math.PI / 2), C.black, { p: [x, 2.13, 0.34] }, true); b.add(new THREE.TorusGeometry(0.09, 0.012, 6, 20), C.silver, { p: [x, 2.13, 0.385] }, true); l.add(new THREE.SphereGeometry(0.083, 14, 6), 0xfff3cf, { p: [x, 2.13, 0.38], s: [1, 1, 0.25] }, true); }
  return [b.build(), l.build()];
}

export function buildSuv() {
  const { b, f, g, s, t } = shells(), k = new MeshBuilder(), a = new MeshBuilder();
  frontDetails(f); rearDetails(b, k, a); const [bar, barLens] = lightBar(), bagHull = new MeshBuilder(); bagHull.rbox(1.32, 0.4, 1.24, 0, 2.17, -0.86, 0, 0.1);
  const lamps = new MeshBuilder();
  for (const x of [0.55, -0.55]) lamps.add(new THREE.SphereGeometry(0.118, 18, 8), 0xfff3cf, { p: [x, 0.92, 2.15], s: [1, 1, 0.3] }, true);
  // Gölge için sade kabuk: ayrıntılı gövde gölge geçişinde çizilmez
  const hull = (x, y, z) => Math.min(lowerBody(x, y, z), cabin(x, y, z), box(x, y - 0.99, z + 2.3, 0.36, 0.36, 0.1, 0.1));
  return {
    hull: sdfGeometry(hull, [-1.15, 0.3, -2.6], [1.15, 2.6, 2.4], 0.15),
    front: f.build(), rear: b.build(), glass: g.build(), snow: s.build(), rack: k.build(), bags: a.build(), bagSnow: t.build(), bagHull: bagHull.build(), bar, barLens,
    mirrors: buildMirrors(), lamps: lamps.build(),
    tail: lens([1, -1].flatMap((k) => [[k * 0.72, 0.985, -2.135, 0.14, 0.13, 0.05, 0xffffff, 0.024], [k * 0.72, 0.845, -2.13, 0.14, 0.09, 0.05, 0xd8b0a0, 0.024]])),
  };
}

const _c = new THREE.Color(), RED = new THREE.Color(C.red);
/** Geometrideki kırmızı boyayı seçilen renge çevirir; koyuluk farkları korunur. */
export function repaint(g, hex) {
  const a = g.attributes.color, base = (g.userData.base ||= a.array.slice()); _c.set(hex);
  for (let i = 0; i < base.length; i += 3) {
    const r = base[i], y = base[i + 1], b = base[i + 2]; if (!(r > 0.1 && y < r * 0.16 && b < r * 0.16 && b > y * 0.5)) continue;
    const k = r / RED.r; a.array[i] = _c.r * k; a.array[i + 1] = _c.g * k; a.array[i + 2] = _c.b * k;
  }
  a.needsUpdate = true;
}
