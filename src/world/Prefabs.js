// Hazır modeller: köprüler, şelaleler, yapılar, kaya ve buz kütleleri. Her model bir kez üretilir,
// dünyanın her yerinde örneklenir. Yerel eksen: +Z ileri / yola bakan yüz, y=0 kar yüzeyi.
import * as THREE from 'three';
import { MeshBuilder, coarse } from '../core/MeshBuilder.js';
import { mulberry32, createNoise2D, smoothstep, lerp, clamp } from '../core/math.js';
import { sdfGeometry, smin } from '../core/Sdf.js';
import { PAL } from './atmosphere.js';
import { pineGeometry } from './Pine.js';
import { DECK_DROP } from './World.js';
import { places } from './Places.js';

const SNOW = new THREE.Color(0xf1f4ff), SNOW2 = new THREE.Color(0xbcc8f6), ROCK = new THREE.Color(0x5a638f), _t = new THREE.Color();
const shadeSnow = (c, n) => _t.copy(SNOW2).lerp(SNOW, smoothstep(-0.35, 0.65, n.y));
const shadeRock = (c, n) => _t.copy(ROCK).lerp(SNOW, smoothstep(0.34, 0.5, n.y));
const WOODS = [PAL.wood, 0x7d5038, 0x966549];

/** Yumuşak kar öbeği: basık küre. */
const blob = (b, x, y, z, sx, sy, sz, seg = 10) => b.add(new THREE.SphereGeometry(1, seg, Math.max(5, seg >> 1)), shadeSnow, { p: [x, y, z], s: [sx, sy, sz] }, true);
/** Kare kesitli, eğik kalas. */
const beam = (b, p, q, w, h, c) => { const d = [q[0] - p[0], q[1] - p[1], q[2] - p[2]], l = Math.hypot(...d); const g = new THREE.BoxGeometry(w, h, l).rotateX(-Math.asin(d[1] / l)).rotateY(Math.atan2(d[0], d[2])); g.userData.grain = new THREE.Vector3(d[0] / l, d[1] / l, d[2] / l); return b.add(g, c, { p: [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2] }); };

function cabin() {
  const b = new MeshBuilder(), g = new MeshBuilder();
  const W = 6.4, D = 5, H = 2.7;
  // Kütük duvarlar
  for (let i = 0; i < 8; i++) {
    const y = -0.7 + i * 0.42, c = i & 1 ? PAL.wood : 0x7d5038;
    for (const s of [1, -1]) {
      b.tube([-W / 2 - 0.25, y, (s * D) / 2], [W / 2 + 0.25, y, (s * D) / 2], 0.225, c, 6);
      b.tube([(s * W) / 2, y + 0.2, -D / 2 - 0.25], [(s * W) / 2, y + 0.2, D / 2 + 0.25], 0.225, c, 6);
    }
  }
  // Üçgen alınlıklar
  const gable = new THREE.Shape(); gable.moveTo(-W / 2, 0); gable.lineTo(W / 2, 0); gable.lineTo(0, 2.5); gable.closePath();
  const gg = new THREE.ExtrudeGeometry(gable, { depth: 0.3, bevelEnabled: false });
  for (const z of [D / 2 - 0.2, -D / 2 - 0.1]) b.add(gg, 0x74492f, { p: [0, H - 0.4, z] });
  // Çatı ve kalın kar örtüsü
  const a = Math.atan2(2.5, W / 2), L = Math.hypot(2.5, W / 2) + 0.75;
  for (const s of [1, -1]) {
    const cx = s * (Math.cos(a) * L) / 2, cy = H + 2.15 - (Math.sin(a) * L) / 2;
    b.rbox(L, 0.16, D + 1.3, cx, cy, 0, PAL.woodDark, 0.05, 0, 0, -s * a);
    b.rbox(L + 0.25, 0.62, D + 1.65, cx + s * 0.1, cy + 0.36, 0, shadeSnow, 0.3, 0, 0, -s * a, 4);
  }
  b.rbox(1.1, 0.6, D + 1.6, 0, H + 2.5, 0, shadeSnow, 0.29, 0, 0, 0, 4);
  // Baca
  b.rbox(0.8, 2.2, 0.8, -1.7, H + 1.9, -1, 0xa2584a, 0.06);
  b.rbox(1.0, 0.24, 1.0, -1.7, H + 3.0, -1, 0x7d463f, 0.06);
  blob(b, -1.7, H + 3.2, -1, 0.56, 0.2, 0.56);
  // Kapı, pencereler
  b.rbox(1.1, 2.05, 0.16, 0, 0.95, D / 2 + 0.24, PAL.woodDark, 0.06);
  b.add(new THREE.SphereGeometry(0.06, 6, 4), PAL.glow, { p: [0.36, 0.95, D / 2 + 0.36] });
  const win = (x, y, z, ry, w = 1.05, h = 0.95) => {
    const f = [Math.sin(ry), Math.cos(ry)];
    b.rbox(w + 0.28, h + 0.28, 0.16, x, y, z, PAL.woodDark, 0.05, 0, ry, 0, 1);
    g.box(w, h, 0.05, x + f[0] * 0.08, y, z + f[1] * 0.08, 0xffc561, 0, ry);
    b.box(0.07, h, 0.05, x + f[0] * 0.115, y, z + f[1] * 0.115, PAL.woodDark, 0, ry);
    b.box(w, 0.07, 0.05, x + f[0] * 0.115, y, z + f[1] * 0.115, PAL.woodDark, 0, ry);
    b.rbox(w + 0.4, 0.16, 0.3, x + f[0] * 0.1, y - h / 2 - 0.16, z + f[1] * 0.1, shadeSnow, 0.07, 0, ry, 0, 1);
  };
  win(-2, 1.15, D / 2 + 0.22, 0); win(2, 1.15, D / 2 + 0.22, 0); win(0, 3.4, D / 2 + 0.12, 0, 0.8, 0.75);
  for (const z of [-1.2, 1.2]) { win(W / 2 + 0.22, 1.15, z, Math.PI / 2); win(-W / 2 - 0.22, 1.15, z, -Math.PI / 2); }
  // Duvar dibi kar birikintisi
  for (let i = 0; i < 12; i++) { const t = (i / 12) * 6.283; blob(b, Math.cos(t) * 4, -0.25, Math.sin(t) * 3.4, 1.5, 0.75, 1.3, 8); }
  return { body: b.build(50), glow: g.build() };
}

function fencePiece(len) {
  const b = new MeshBuilder();
  b.add(new THREE.CylinderGeometry(0.15, 0.17, 2, 8), PAL.wood, { p: [0, 0.1, 0] }, true);
  blob(b, 0, 1.16, 0, 0.33, 0.26, 0.33, 12);
  for (const [y, k] of [[0.72, 0.1], [0.22, 0.085]]) {
    b.tube([0, y, 0], [0, y, len], k, PAL.wood, 6);
    b.add(new THREE.CapsuleGeometry(1, len / 0.15 - 2, 3, 8).rotateX(Math.PI / 2), shadeSnow, { p: [0, y + 0.1, len / 2], s: [0.15, 0.12, 0.15] }, true);
  }
  return b.build(60);
}

function sign(dir) {
  const b = new MeshBuilder(), g = new MeshBuilder();
  for (const x of [-0.5, 0.5]) b.rbox(0.14, 1.7, 0.14, x, 0.2, -0.05, PAL.woodDark, 0.04);
  for (let i = 0; i < 3; i++) b.rbox(1.75, 0.33, 0.12, (i - 1) * 0.03, 0.72 + i * 0.35, 0.05, i & 1 ? PAL.wood : 0x7d5038, 0.05);
  b.rbox(1.95, 0.3, 0.42, 0, 1.72, 0.03, shadeSnow, 0.14, 0, 0, 0, 4);
  blob(b, -0.6, 1.78, 0.03, 0.42, 0.2, 0.26); blob(b, 0.45, 1.8, 0.03, 0.5, 0.2, 0.26);
  // Çift ok: iki yöne bakan yüzde de görünür
  for (const x of [-0.3, 0.3]) for (const s of [1, -1]) g.rbox(0.48, 0.17, 0.05, x, 1.07 + s * 0.15, 0.13, 0xffb526, 0.02, 0, 0, -s * dir * 0.75);
  return { body: b.build(50), glow: g.build() };
}


/** Taş kemer köprü: derenin iki yanında oturur, tabliye karla kaplı değil. */
function stoneBridge() {
  const b = new MeshBuilder(), L = 11, R = 4.3, X = 5.1, base = -4.6, wy = -3.1, rnd = mulberry32(4);
  const deck = (z) => -DECK_DROP + 0.5 * (1 - (z / L) ** 2) ** 2, top = (z) => 0.62 + 0.62 * Math.cos((z / L) * Math.PI * 0.5);
  const s = new THREE.Shape();
  s.moveTo(-L - 1, base); s.lineTo(-R, base); s.lineTo(-R, wy);
  for (let i = 1; i <= 16; i++) { const a = Math.PI - (i / 16) * Math.PI; s.lineTo(Math.cos(a) * R, wy + Math.sin(a) * 2.05); }
  s.lineTo(R, base); s.lineTo(L + 1, base); s.lineTo(L + 1, 0.5);
  for (let i = 0; i <= 12; i++) { const x = L - (i / 12) * 2 * L; s.lineTo(x, top(x)); }
  s.lineTo(-L - 1, 0.5); s.closePath();
  const wall = new THREE.ExtrudeGeometry(s, { depth: 0.6, bevelEnabled: true, bevelSize: 0.06, bevelThickness: 0.06, bevelSegments: 1, curveSegments: 1 }).rotateY(-Math.PI / 2);
  for (const side of [1, -1]) {
    b.add(wall, PAL.stone, { p: [side * X + 0.3, 0, 0] });
    for (let i = 0; i <= 12; i++) { const a = (i / 12) * Math.PI; b.rbox(0.2, 0.5, 0.95, side * (X + 0.36), wy + Math.sin(a) * 2.35, -Math.cos(a) * (R + 0.35), i & 1 ? 0x8f95bd : 0x666c94, 0.08, -(a - Math.PI / 2), 0, 0, 1); }
    for (let i = 0; i < 26; i++) {
      const z = (rnd() - 0.5) * 2 * (L - 0.8), y = base + 0.8 + rnd() * 4;
      if (Math.hypot(z / (R + 1.1), (y - wy) / 3) < 1) continue;
      for (const f of [1, -1]) if (f > 0 || y > -0.2) b.rbox(0.18, 0.34 + rnd() * 0.2, 0.7 + rnd() * 0.5, side * (X + f * 0.34), y, z, rnd() > 0.5 ? 0x858bb3 : 0x6b7199, 0.08, 0, 0, 0, 1);
    }
    for (let i = 0; i < 15; i++) { const z = -L + ((i + 0.5) / 15) * 2 * L; blob(b, side * X, top(z) + 0.08, z, 0.52, 0.27 + rnd() * 0.1, 1.08); }
  }
  // Tabliye: kemerli taş döşeme, kenarlarda ezilmemiş kar
  const N = 22;
  for (let i = 0; i < N; i++) {
    const z0 = -L - 1 + ((2 * L + 2) * i) / N, z1 = z0 + (2 * L + 2) / N, a = deck(Math.max(-L, z0)), c = deck(Math.min(L, z1));
    beam(b, [0, a - 0.3, z0], [0, c - 0.3, z1 + 0.02], 2 * X, 0.6, i & 1 ? 0x9097c0 : 0x868db6);
    for (const side of [1, -1]) blob(b, side * (X - 0.75), (a + c) / 2 - 0.04, (z0 + z1) / 2, 0.75 + rnd() * 0.3, 0.3 + rnd() * 0.2, 0.9, 8);
    if (rnd() < 0.7) blob(b, (rnd() - 0.5) * 6, (a + c) / 2 - 0.05, (z0 + z1) / 2, 0.6 + rnd() * 0.7, 0.09, 0.5 + rnd() * 0.4, 8);
  }
  b.box(2 * X - 0.8, 1.2, 0.5, 0, -1.7, R + 0.1, 0x27305c).box(2 * X - 0.8, 1.2, 0.5, 0, -1.7, -R - 0.1, 0x27305c);
  return [['lam', b.build(45)]];
}

/** Ulu ormandaki kısa kütük köprü. */
function woodBridge() {
  const b = new MeshBuilder(), L = 9, X = 3.5, rnd = mulberry32(8), deck = (z) => -DECK_DROP + 0.15 * (1 - (z / L) ** 2) ** 2;
  for (const x of [-2.4, 0, 2.4]) b.tube([x, -1.32, -L - 1], [x, -1.32, L + 1], 0.32, PAL.woodDark, 7);
  for (let i = 0; i < 44; i++) { const z = -L - 0.4 + i * 0.427; b.box(2 * X + rnd() * 0.3, 0.13, 0.38, 0, deck(Math.max(-L, Math.min(L, z))) - 0.065, z, WOODS[Math.floor(rnd() * 3)], 0, (rnd() - 0.5) * 0.03); if (rnd() < 0.35) blob(b, (rnd() - 0.5) * 5, deck(z) - 0.02, z, 0.7, 0.07, 0.4, 7); }
  for (const s of [1, -1]) {
    for (let z = -L; z <= L + 0.1; z += 3) { b.tube([s * X, -1.6, z], [s * X, 0.5, z], 0.15, PAL.wood, 7); blob(b, s * X, 0.62, z, 0.3, 0.22, 0.3, 9); b.tube([s * X * 0.72, -4, z], [s * X * 0.72, -1.3, z], 0.2, PAL.woodDark, 6); }
    for (const y of [0.32, -0.2]) b.tube([s * X, y, -L], [s * X, y, L], 0.085, PAL.wood, 6);
    b.add(new THREE.CapsuleGeometry(1, 2 * L / 0.16 - 2, 3, 8).rotateX(Math.PI / 2), shadeSnow, { p: [s * X, 0.42, 0], s: [0.16, 0.12, 0.16] }, true);
  }
  return [['lam', b.build(45)]];
}

/** Uçurumu geçen uzun asma köprü. Yarı boyu 32 m; gerçek boya z ölçeğiyle uyar. */
function hangBridge() {
  const b = new MeshBuilder(), L = 32, X = 2.95, rnd = mulberry32(9), P = PAL.woodDark, rope = 0xb99a7a;
  const y = (z) => { const t = Math.min(1, Math.abs(z) / L); return -DECK_DROP - 1.5 * (1 - t * t) * (1 - t * t); };
  const cable = (z) => { const t = z / (L - 1.5); return y(z) + 1.0 + 5.0 * t * t; }; // ana halat kulelere yükselir
  for (let i = 0; i < 128; i++) {
    const z = -L + 0.25 + i * 0.5; if (rnd() < 0.015 && Math.abs(z) < 26) continue;
    b.box(2 * X - 0.1 + rnd() * 0.3, 0.12, 0.43, 0, y(z) - 0.06, z, WOODS[Math.floor(rnd() * 3)], 0, (rnd() - 0.5) * 0.04);
    if (rnd() < 0.22) blob(b, (rnd() - 0.5) * 4.6, y(z) - 0.01, z, 0.5 + rnd() * 0.5, 0.06, 0.34, 7);
  }
  for (const s of [1, -1]) {
    for (let z = -L; z < L; z += 4) {
      beam(b, [s * 2.3, y(z) - 0.22, z], [s * 2.3, y(z + 4) - 0.22, z + 4], 0.2, 0.24, P);
      b.tube([s * X, y(z) + 1.0, z], [s * X, y(z + 4) + 1.0, z + 4], 0.045, rope, 5); b.tube([s * X, y(z) + 0.55, z], [s * X, y(z + 4) + 0.55, z + 4], 0.035, rope, 5);
      const c0 = Math.max(-L + 1.5, z), c1 = Math.min(L - 1.5, z + 4); if (c1 > c0) b.tube([s * X, cable(c0), c0], [s * X, cable(c1), c1], 0.075, rope, 6);
    }
    for (let z = -L + 2; z <= L - 2; z += 2) b.tube([s * X, y(z) - 0.1, z], [s * X, cable(z), z], 0.028, rope, 4);
    for (const e of [1, -1]) { // kuleler ve ankraj halatları
      const z = e * (L - 1.5); b.rbox(0.5, 9, 0.5, s * (X + 0.12), 1.6, z, P, 0.08, 0, 0, 0, 1); blob(b, s * (X + 0.12), 6.2, z, 0.5, 0.36, 0.5);
      b.tube([s * X, cable(L - 1.5), z], [s * (X + 0.6), 0, e * (L + 7)], 0.075, rope, 6);
    }
  }
  for (const e of [1, -1]) { const z = e * (L - 1.5); b.rbox(2 * X + 1.6, 0.42, 0.42, 0, 5.2, z, PAL.wood, 0.08, 0, 0, 0, 1); b.rbox(2 * X + 1.7, 0.3, 0.6, 0, 5.52, z, shadeSnow, 0.14, 0, 0, 0, 3); beam(b, [-X, 3.6, z], [0, 5.1, z], 0.22, 0.22, P); beam(b, [X, 3.6, z], [0, 5.1, z], 0.22, 0.22, P); }
  return [['lam', b.build(45)]];
}

/** Donmuş şelale + iki yanında karlı kayalar. y=0 göl yüzeyi. Kaya setine (World._cliff) oturur. */
function iceFall({ H, along, across = 25, W = 10 }) {
  const n = createNoise2D(31), P = [], seg = 110, rows = 18;
  const edge = (u) => across * Math.sqrt(Math.max(0, 1 - (u / along) ** 2));
  const rise = (u, k) => edge(u) + 1.5 + 4.5 * (0.5 - Math.sin(Math.asin(1 - 2 * k) / 3)); // smoothstep tersi
  const b = new MeshBuilder(), ice = new MeshBuilder();
  ice.soft = true;
  // Donmuş sütunlar: farklı kalınlıkta yuvarlak oluklar, aşağı indikçe birleşir
  const column = (u, t) => {
    const w = u + n(u * 0.5, t * 1.6) * 0.5;
    return Math.max(Math.abs(Math.sin(w * 1.9)) ** 0.7, 0.8 * Math.abs(Math.sin(w * 3.7 + 1)) ** 0.7) * (0.75 + 0.25 * n(u * 1.4, t * 3));
  };
  for (let j = 0; j <= rows; j++) for (let i = 0; i <= seg; i++) {
    const u = (i / seg - 0.5) * 2 * W, t = j / rows, v0 = rise(0, 0.12) - 0.9;
    const col = column(u, t), wall = Math.min(1, t / 0.72), lip = Math.max(0, (t - 0.72) / 0.28);
    const y = 0 - 0.3 + (H + 0.5) * Math.sin(wall * Math.PI * 0.5) ** 0.8 + lip * 0.3;
    const v = v0 + wall * wall * 1.6 + lip * lip * 7 - (0.3 + col * 1.25) * (1 - lip * 0.85) * (0.6 + 0.4 * Math.sin(wall * 3.1)) + 1.1 * (u / W) ** 4;
    P.push([u, y, -v]);
  }
  const pos = [], S = seg + 1;
  for (let j = 0; j < rows; j++) for (let i = 0; i < seg; i++) {
    const a = P[j * S + i], c = P[j * S + i + 1], d = P[(j + 1) * S + i], e = P[(j + 1) * S + i + 1];
    pos.push(...a, ...c, ...d, ...c, ...e, ...d);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  const c0 = new THREE.Color(0x3f86d8), c1 = new THREE.Color(0xe4f5ff), cc = new THREE.Color();
  ice.add(g, (c) => {
    const t = (c.y - 0) / H;
    return cc.copy(c0).lerp(c1, Math.min(1, Math.max(0, column(c.x, t * 0.72) * 0.95 - 0.12 + smoothstep(0.82, 1, t) * 0.6 + smoothstep(0.14, 0, t) * 0.4)));
  });
  const rnd = mulberry32(12);
  // Sarkıtlar: dudağın önünde sıra sıra
  for (let i = 0; i < 44; i++) {
    const u = (i / 43 - 0.5) * 2 * (W - 0.4) + (rnd() - 0.5) * 0.4, l = 0.9 + rnd() * rnd() * 3.6;
    ice.add(new THREE.ConeGeometry(0.13 + rnd() * 0.12, l, 7), 0xd9efff, { p: [u, 0 + H * (0.9 - rnd() * 0.12) - l / 2, -(rise(0, 0.12) - 0.9) + 0.75 + rnd() * 0.35], r: [Math.PI, 0, 0] }, true);
  }
  // İki yanda yuvarlak, karla kaplı kayalar
  for (let i = 0; i < 34; i++) {
    const s = i & 1 ? 1 : -1, u = s * (W + 0.8 + rnd() * 13), k = 0.12 + rnd() * 0.75, v = rise(u, Math.min(0.9, k)), r = 1.7 + rnd() * 1.9;
    const y = 0 + H * k * (1 - smoothstep(18, 30, Math.abs(u)) * 0.7);
    b.add(new THREE.SphereGeometry(1, 16, 12), shadeRock, { p: [u, y, -v - 0.2], s: [r, r * 0.95, r * 0.8], r: [rnd(), rnd(), rnd() * 0.4] }, true);
    blob(b, u, y + r * 0.62, -v - 0.5, r * 0.95, r * 0.5, r * 0.85, 12);
  }
  for (let i = 0; i < 12; i++) { const u = -W - 3 + ((2 * W + 6) * i) / 11; blob(b, u, 0 + H + 0.4, -(rise(u, 0.9) + 1.7), 2.2, 0.9, 2, 12); }
  for (let i = 0; i < 9; i++) blob(b, (i / 8 - 0.5) * 2 * W, 0, -(rise(0, 0.12) - 2), 1.7, 0.5, 1.1, 10);
  return [['lam', b.build(50)], ['ice', ice.build(75)]];
}


/** Akan şelale: uçurumun başından 38 m aşağı dökülür. Doku kaydırılarak akar. */
function waterfall() {
  const pos = [], uv = [], b = new MeshBuilder(), rnd = mulberry32(17), n = createNoise2D(5), seg = 26, rows = 22, W = 5.2;
  const pt = (i, j) => { const s = (i / seg - 0.5) * 2, t = j / rows, top = Math.min(1, t / 0.16), f = Math.max(0, (t - 0.16) / 0.84);
    const wid = lerp(4.0, W, f) * (1 + 0.06 * n(f * 5, s * 2)); return [s * wid, -1.18 - 0.25 * top - 37.5 * f ** 1.5, -(74 - 11.5 * top - 5.2 * f ** 0.75) + 0.7 * (1 - s * s) * Math.min(1, f * 6) + 0.35 * n(s * 5, f * 3)]; };
  for (let j = 0; j < rows; j++) for (let i = 0; i < seg; i++) for (const [a, c] of [[0, 0], [1, 1], [1, 0], [0, 0], [0, 1], [1, 1]]) { pos.push(...pt(i + a, j + c)); uv.push(((i + a) / seg) * 2, -((j + c) / rows) * 2.4); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.computeVertexNormals();
  g.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(pos.length).fill(1), 3));
  for (let i = 0; i < 40; i++) {
    const s = i & 1 ? 1 : -1, y = -37 + rnd() * 36, r = 1.5 + rnd() * 2.2, x = s * (W + 0.7 + rnd() * 5 + Math.max(0, -y - 25) * 0.1);
    b.add(new THREE.SphereGeometry(1, 13, 9), shadeRock, { p: [x, y, -60.5 - rnd() * 3 + (y + 37) * -0.03], s: [r, r * 1.1, r], r: [rnd(), rnd(), rnd() * 0.4] }, true);
    if (rnd() < 0.7) blob(b, x, y + r * 0.75, -61.3, r * 0.95, r * 0.45, r * 0.9, 10);
  }
  for (let i = 0; i < 12; i++) { const a = rnd() * 3.14, r = 0.8 + rnd() * 1.3; b.add(new THREE.SphereGeometry(1, 12, 8), shadeRock, { p: [Math.cos(a) * (5 + rnd() * 4), -37.6, -57 + Math.sin(a) * 5], s: [r, r * 0.8, r] }, true); }
  const ice = new MeshBuilder();
  for (let i = 0; i < 34; i++) { const s = i & 1 ? 1 : -1, l = 2 + rnd() * 6; ice.add(new THREE.ConeGeometry(0.2 + rnd() * 0.3, l, 7), 0xcfeaff, { p: [s * (4.4 + rnd() * 4), -2 - rnd() * 16 - l / 2, -59.6 + rnd()], r: [Math.PI, 0, 0] }, true); }
  return [['water', g], ['lam', b.build(50)], ['ice', ice.build(50)]];
}

/** Buz tüneli: yolun üstünden geçen, içi mavi parlayan yarım boru. Yarı boyu 24 m. */
function tunnel() {
  const n = createNoise2D(12), n2 = createNoise2D(13), L = 24, A = 22, Z = 26, inn = new MeshBuilder(), out = new MeshBuilder(), rnd = mulberry32(3);
  const c0 = new THREE.Color(0x3b8fe0), c1 = new THREE.Color(0xc6ecff), cc = new THREE.Color();
  const shell = (r0, bump, ns) => (i, j) => { const a = lerp(-0.22, Math.PI + 0.22, i / A), z = lerp(-L, L, j / Z) + (r0 > 8 ? 1 : 0) * ns(i * 0.7, j > Z / 2 ? 9 : 3) * 1.2, r = r0 + bump * ns(Math.cos(a) * 2.4 + 5, z / 5) + bump * 0.5 * ns(a * 4, z / 2.2); return [Math.cos(a) * r * 1.02, Math.sin(a) * r * 0.98 - 0.9, z]; };
  const quads = (f, flip) => { const p = []; for (let j = 0; j < Z; j++) for (let i = 0; i < A; i++) { const a = f(i, j), b = f(i + 1, j), c = f(i, j + 1), d = f(i + 1, j + 1); flip ? p.push(...a, ...b, ...c, ...b, ...d, ...c) : p.push(...a, ...c, ...b, ...b, ...c, ...d); } return p; };
  const geo = (p) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); return g; };
  const I = shell(7.1, 0.7, n), O = shell(10.4, 1.5, n2);
  inn.soft = true; out.soft = true;
  inn.add(geo(quads(I, true)), (c) => cc.copy(c0).lerp(c1, Math.min(1, Math.max(0, 0.45 + 0.6 * n(c.y * 0.7 + c.x * 0.3, c.z * 0.45)))));
  out.add(geo(quads(O, false)), (c, m) => cc.copy(c0).lerp(c1, 0.55).lerp(SNOW, smoothstep(0.05, 0.55, m.y)));
  const rim = []; // ağız halkaları
  for (const [j, f] of [[0, 1], [Z, 0]]) for (let i = 0; i < A; i++) { const a = I(i, j), b = I(i + 1, j), c = O(i, j), d = O(i + 1, j); f ? rim.push(...a, ...c, ...b, ...b, ...c, ...d) : rim.push(...a, ...b, ...c, ...b, ...d, ...c); }
  out.add(geo(rim), (c, m) => cc.copy(c1).lerp(c0, 0.35 + 0.3 * n(c.x, c.y)));
  for (let i = 0; i < 46; i++) { const a = 0.5 + rnd() * 2.1, z = (rnd() - 0.5) * 2 * (L - 1) , l = 0.5 + rnd() ** 2 * 1.9, x = Math.cos(a) * 6.7, y = Math.sin(a) * 6.6 - 0.8; inn.add(new THREE.ConeGeometry(0.1 + rnd() * 0.13, l, 6), 0xd9f1ff, { p: [x, y - l / 2 + 0.2, z], r: [Math.PI, 0, 0] }, true); }
  return [['iceIn', inn.build(80)], ['ice', out.build(70)]];
}

/** Buz dişleri. */
function spire(seed) {
  const r = mulberry32(seed), b = new MeshBuilder(); b.soft = true;
  const c0 = new THREE.Color(0x4c97e2), c1 = new THREE.Color(0xe6f6ff), c = new THREE.Color();
  for (let i = 0; i < 6; i++) {
    const h = i ? 3 + r() * 5 : 10.5, w = h * (0.13 + r() * 0.05), a = r() * 6.28, d = i ? 0.9 + r() * 1.1 : 0;
    b.add(new THREE.CylinderGeometry(w * 0.16, w, h, 6, 3).translate(0, h / 2 - 0.4, 0), (p, m) => c.copy(c0).lerp(c1, Math.min(1, Math.max(0, p.y / 9 * 0.8 + m.y * 0.5 + 0.1 * Math.sin(p.x * 9 + p.y * 2)))), { p: [Math.cos(a) * d, 0, Math.sin(a) * d], r: [Math.sin(a) * d * 0.16, r() * 3, -Math.cos(a) * d * 0.16] });
  }
  blob(b, 0, 0.2, 0, 2.3, 0.7, 2.2, 12);
  return [['ice', b.build(28)]];
}

/** Yumuşak hatlı kaya kütlesi (SDF): tepeleri karlı, gövdesi katmanlı. */
const strata = (c, m) => _t.copy(ROCK).multiplyScalar(1.12 + 0.24 * Math.sin(c.y * 2.6 + Math.sin(c.x * 0.7) * 0.8)).lerp(SNOW, smoothstep(0.7, 0.86, m.y));
function arch() {
  const n = createNoise2D(21), f = (x, y, z) => {
    const a = Math.hypot(x / 1.08, y * 1.03), k = clamp(1.05 + 0.32 * n(x * 0.23 + 3, y * 0.23) + 0.16 * n(x * 0.6, z * 0.6 + y * 0.3), 0.8, 1.4);
    const ring = Math.hypot(a - 10.4, z * 0.82) - 2.1 * k, foot = Math.hypot(Math.abs(x) - 11.4, z * 0.8) - 2.6 * k - Math.max(0, 3 - y) * 0.35;
    return Math.max(smin(ring, Math.max(foot, y - 6.5), 2.4), -y - 3) * 0.5; // 0.5: gradyan 1'i aşmasın, blok atlama delik bırakmasın
  };
  return [['lam', new MeshBuilder().add(sdfGeometry(f, [-19.5, -3.4, -6.8], [19.5, 15.5, 6.8], 0.62), strata, {}, true).build()]];
}
function hoodoo(seed) {
  const n = createNoise2D(seed), H = 11 + seed % 3, f = (x, y, z) => {
    const q = 1.5 + 0.55 * Math.sin(y * 1.15 + seed) + 0.5 * n(y * 0.35, seed) + 0.35 * n(x * 0.8 + y * 0.2, z * 0.8), cap = Math.hypot(x / 2.5, (y - H + 1.2) / 1.25, z / 2.4) - 1;
    return Math.max(smin(Math.hypot(x, z) - q - Math.max(0, 2 - y) * 0.4, cap * 1.25, 0.9), y - H, -y - 1) * 0.5;
  };
  return [['lam', new MeshBuilder().add(sdfGeometry(f, [-3.6, -1.4, -3.6], [3.6, H + 0.6, 3.6], 0.5), strata, {}, true).build()]];
}
function rock(seed, detail) {
  const CAP = new THREE.Color(0xeff3ff), STONE = new THREE.Color(0x747ba6), DARK = new THREE.Color(0x4d547e);
  const g = new THREE.IcosahedronGeometry(1, detail), n = createNoise2D(seed), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 0.94 + 0.2 * n(x * 1.3 + 5, z * 1.3 + y), cap = y > 0.3 ? 1.12 : 1;
    p.setXYZ(i, x * k * 1.15 * cap, Math.max(-0.5, y * k * 0.85), z * k * cap);
  }
  const b = new MeshBuilder(); b.soft = true;
  return b.add(g, (c, m) => _t.copy(DARK).lerp(STONE, m.y * 0.5 + 0.5).lerp(CAP, smoothstep(0.16, 0.3, c.y))).build(70);
}

/** Yola devrilmiş dev ağaç: altından geçilir. */
function log() {
  const b = new MeshBuilder(), rnd = mulberry32(2);
  b.add(new THREE.CylinderGeometry(1.25, 1.55, 34, 12, 6).rotateZ(Math.PI / 2 + 0.07), (c, m) => _t.setHex(m.y > 0.2 ? 0x96694f : 0x7a5240), { p: [1, 1.1, 0] }, true);
  for (let i = 0; i < 12; i++) { const x = -14 + i * 2.5; blob(b, x, 2.28 + x * 0.07, (rnd() - 0.5) * 0.4, 1.8, 0.45, 1.0, 10); }
  for (let i = 0; i < 9; i++) { const x = -13 + i * 3.2, s = i & 1 ? 1 : -1; if (Math.abs(x) < 6) continue; b.tube([x, 1 + x * 0.07, s * 0.8], [x + 0.6, 1.6 + x * 0.07 + rnd() * 1.4, s * (2.4 + rnd())], 0.16, 0x6b4a3b, 6); }
  for (let i = 0; i < 9; i++) { const a = (i / 9) * 6.28; b.tube([17.6, 2.2, 0], [18.6, 2.2 + Math.sin(a) * 2.7, Math.cos(a) * 2.7], 0.24, 0x5a3d33, 6); }
  return [['lam', b.build(50)]];
}

function chapel() {
  const b = new MeshBuilder(), g = new MeshBuilder(), W = 0xe9e0df;
  b.rbox(6, 5, 11, 0, 2, 0, W, 0.12, 0, 0, 0, 1); b.rbox(3.4, 10.5, 3.4, 0, 4.4, 5, 0xf1e9e6, 0.12, 0, 0, 0, 1);
  const a = Math.atan2(3, 3), L = 4.9;
  const gable = new THREE.Shape(); gable.moveTo(-3, 0); gable.lineTo(3, 0); gable.lineTo(0, 3); gable.closePath();
  b.add(new THREE.ExtrudeGeometry(gable, { depth: 10.9, bevelEnabled: false }), W, { p: [0, 4.4, -5.45] });
  for (const s of [1, -1]) { b.rbox(L, 0.16, 12, s * 1.62, 5.9, -0.2, PAL.woodDark, 0.05, 0, 0, -s * a, 1); b.rbox(L + 0.2, 0.55, 12.3, s * 1.75, 6.2, -0.2, shadeSnow, 0.25, 0, 0, -s * a, 3); }
  b.add(new THREE.ConeGeometry(2.9, 5.2, 4).rotateY(Math.PI / 4), 0x7d4a52, { p: [0, 12.1, 5] }); b.add(new THREE.ConeGeometry(2.3, 4.2, 4).rotateY(Math.PI / 4), SNOW, { p: [0, 12.9, 5] });
  blob(b, 0, 15.0, 5, 0.3, 0.3, 0.3); b.tube([0, 15, 5], [0, 16.4, 5], 0.06, 0xd9b45a, 6); b.tube([-0.1, 16.4, 5], [0.7, 16.4, 5], 0.05, 0xd9b45a, 6);
  g.rbox(0.9, 1.6, 0.1, 0, 7.6, 6.72, 0xffc561, 0.05, 0, 0, 0, 1); g.rbox(1.3, 2, 0.1, 0, 1.3, 6.74, 0xd98a3a, 0.05, 0, 0, 0, 1);
  for (const s of [1, -1]) for (const z of [-3.6, -0.8, 2]) g.rbox(0.1, 1.9, 0.8, s * 3.03, 2.4, z, 0xffc561, 0.05, 0, 0, 0, 1);
  for (let i = 0; i < 14; i++) { const t = (i / 14) * 6.283; blob(b, Math.cos(t) * 3.7, -0.2, Math.sin(t) * 6.6, 1.5, 0.75, 1.5, 8); }
  return [['lam', b.build(40)], ['glow', g.build()]];
}
/** Dağ geçidindeki gözetleme kulesi. */
function tower() {
  const b = new MeshBuilder(), g = new MeshBuilder(), D = PAL.woodDark;
  for (const x of [1, -1]) for (const z of [1, -1]) b.tube([x * 1.9, -1, z * 1.9], [x * 1.45, 8, z * 1.45], 0.17, PAL.wood, 7);
  for (const [y, w] of [[2.2, 1.75], [5, 1.6]]) for (const s of [1, -1]) { b.tube([-w, y, s * w], [w, y + 2.4, s * w], 0.08, D, 5); b.tube([s * w, y + 2.4, -w], [s * w, y, w], 0.08, D, 5); b.tube([-w, y, s * w], [w, y, s * w], 0.09, D, 5); b.tube([s * w, y, -w], [s * w, y, w], 0.09, D, 5); }
  b.rbox(4.6, 0.2, 4.6, 0, 8, 0, D, 0.05, 0, 0, 0, 1); b.rbox(3.2, 2.5, 3.2, 0, 9.3, 0, PAL.wood, 0.08, 0, 0, 0, 1);
  for (const [x, z, r] of [[0, 1.62, 0], [0, -1.62, 0], [1.62, 0, 1.571], [-1.62, 0, 1.571]]) g.box(2.1, 0.95, 0.04, x, 9.6, z, 0xffc561, 0, r);
  for (const s of [1, -1]) for (const y of [8.6, 9.05]) { b.tube([-2.2, y, s * 2.2], [2.2, y, s * 2.2], 0.06, D, 5); b.tube([s * 2.2, y, -2.2], [s * 2.2, y, 2.2], 0.06, D, 5); }
  b.add(new THREE.ConeGeometry(3.3, 1.9, 4).rotateY(Math.PI / 4), D, { p: [0, 11.4, 0] }); b.add(new THREE.SphereGeometry(1, 14, 8), shadeSnow, { p: [0, 11.5, 0], s: [2.5, 1.1, 2.5] }, true);
  b.tube([0, 12, 0], [0, 15, 0], 0.05, D, 5); b.add(new THREE.BoxGeometry(1.3, 0.7, 0.03), 0xd9282f, { p: [0.68, 14.5, 0] });
  for (let i = 0; i < 12; i++) b.box(0.7, 0.06, 0.08, 1.0, i * 0.68, 2.1 - i * 0.02, D);
  return [['lam', b.build(40)], ['glow', g.build()]];
}
/** Göldeki renkli balıkçı kulübesi. */
function hut() {
  const b = new MeshBuilder(), g = new MeshBuilder();
  b.rbox(2.2, 2, 2.6, 0, 1.05, 0, 0xc9473f, 0.08, 0, 0, 0, 2); b.rbox(0.8, 1.5, 0.08, 0, 0.85, 1.32, 0xf3e6df, 0.03, 0, 0, 0, 1); g.box(0.42, 0.42, 0.03, 0, 1.2, 1.37, 0xffc561);
  b.rbox(2.7, 0.34, 3.1, 0, 2.2, 0, shadeSnow, 0.16, 0, 0, 0, 3); b.tube([0.6, 2, -0.6], [0.6, 3.2, -0.6], 0.09, 0x3a3f55, 7);
  for (const s of [1, -1]) b.tube([s * 0.9, 0.04, -1.7], [s * 0.9, 0.04, 1.7], 0.07, PAL.woodDark, 5);
  b.tube([1.9, 0, 1.3], [2.3, 1.2, 2.2], 0.03, PAL.wood, 5); b.add(new THREE.CylinderGeometry(0.45, 0.45, 0.02, 14), 0x1c3a78, { p: [2.6, 0.03, 2.7] });
  return [['lam', b.build(45)], ['glow', g.build()]];
}
/** Göle hapsolmuş eski yelkenli. Boyu 28 m, +Z baş. */
function ship() {
  const b = new MeshBuilder(), rnd = mulberry32(6), N = 28, M = 8, P = [];
  const half = (t) => 3.1 * Math.pow(Math.sin(Math.PI * Math.min(1, 0.12 + t * 0.88)), 0.62) * (t > 0.86 ? 1 - (t - 0.86) * 5 : 1), sheer = (t) => 3.6 + 2.6 * (t - 0.45) ** 2 * 4;
  for (let j = 0; j <= N; j++) { const t = j / N, z = -13 + 27 * t, w = Math.max(0.06, half(t)); for (let i = 0; i <= M; i++) { const s = (i / M - 0.5) * 2, k = Math.abs(s); P.push([Math.sign(s) * w * Math.pow(k, 0.45), -1.4 + (sheer(t) + 1.4) * k ** 1.7, z + (t > 0.8 ? k * (t - 0.8) * 6 : 0)]); } }
  const pos = [], S = M + 1; for (let j = 0; j < N; j++) for (let i = 0; i < M; i++) { const a = P[j * S + i], c = P[j * S + i + 1], d = P[(j + 1) * S + i], e = P[(j + 1) * S + i + 1]; if (j > 9 && j < 13 && i > 5 && i < 7) continue; pos.push(...a, ...d, ...c, ...c, ...d, ...e); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  b.add(g, (c) => _t.setHex(Math.floor(c.y * 1.6 + 20) & 1 ? 0x6d4a3c : 0x5a3c33));
  b.rbox(4.5, 5.4, 0.4, 0, 2.2, -12.2, 0x6d4a3c, 0.15, 0, 0, 0, 1);
  b.rbox(4.6, 0.2, 19, 0, 2.7, -1.5, 0x8a6650, 0.05, 0, 0, 0, 1); b.rbox(4.2, 2.1, 4.4, 0, 4.2, -9.6, 0x74503f, 0.15, 0, 0, 0, 1); b.rbox(4.6, 0.5, 4.9, 0, 5.5, -9.6, shadeSnow, 0.24, 0, 0, 0, 3);
  for (let i = 0; i < 16; i++) blob(b, (rnd() - 0.5) * 3.4, 2.8, -6 + rnd() * 15, 1 + rnd(), 0.35, 1.2, 9);
  for (const [z, h] of [[-3, 14], [5, 12]]) { b.tube([0, 2, z], [0.2, h + 2, z], 0.2, PAL.woodDark, 7); for (const y of [h * 0.55, h * 0.85]) { b.tube([-3.2, y + 1.4, z], [3.2, y + 0.9, z], 0.11, PAL.woodDark, 6); b.add(new THREE.CapsuleGeometry(0.24, 5.4, 3, 7).rotateZ(Math.PI / 2 - 0.08), 0xd8cfe6, { p: [0, y + 1.0, z + 0.1] }, true); blob(b, 0, y + 1.34, z, 2.6, 0.12, 0.2, 8); } b.tube([0, h + 1, z], [2.9, 3.6, z - 2.2], 0.03, 0x3a3f55, 4); b.tube([0, h + 1, z], [-2.9, 3.6, z - 2.2], 0.03, 0x3a3f55, 4); }
  b.tube([0, 4.4, 12.6], [0, 7, 18.5], 0.16, PAL.woodDark, 6); b.tube([0.2, 13.5, 5], [0, 7, 18.4], 0.03, 0x3a3f55, 4);
  for (let i = 0; i < 22; i++) { const t = (i / 22) * 6.283; blob(b, Math.cos(t) * 3.9, 0.55, Math.sin(t) * 13.6, 1.7, 0.8, 2.2, 8); }
  return [['lam2', b.build(40)]];
}
function lantern() {
  const b = new MeshBuilder(), g = new MeshBuilder();
  b.tube([0, -0.8, 0], [0, 3.0, 0], 0.09, PAL.woodDark, 7); b.tube([0, 2.85, 0], [0, 2.95, 0.75], 0.055, PAL.woodDark, 6); blob(b, 0, 3.1, 0, 0.22, 0.16, 0.22, 9);
  g.rbox(0.26, 0.36, 0.26, 0, 2.5, 0.72, 0xffc561, 0.06, 0, 0, 0, 1); b.rbox(0.36, 0.08, 0.36, 0, 2.72, 0.72, 0x2b3042, 0.03, 0, 0, 0, 1); b.rbox(0.32, 0.06, 0.32, 0, 2.3, 0.72, 0x2b3042, 0.02, 0, 0, 0, 1); blob(b, 0, 2.8, 0.72, 0.22, 0.1, 0.22, 8);
  return [['lam', b.build(45)], ['glow', g.build()]];
}
function board() {
  const b = new MeshBuilder();
  for (const x of [-1.25, 1.25]) { b.tube([x, -1, 0], [x, 2.7, 0], 0.11, PAL.woodDark, 7); blob(b, x, 2.82, 0, 0.24, 0.18, 0.24, 9); }
  for (let i = 0; i < 3; i++) b.rbox(3.2, 0.46, 0.12, 0, 1.25 + i * 0.47, 0.12, WOODS[i], 0.05, 0, 0, (i - 1) * 0.012, 1);
  b.rbox(3.4, 0.3, 0.4, 0, 2.62, 0.1, shadeSnow, 0.14, 0, 0, 0, 3); blob(b, -0.7, 2.7, 0.1, 0.7, 0.2, 0.26); blob(b, 0.8, 2.7, 0.1, 0.6, 0.18, 0.26);
  return [['lam', b.build(45)]];
}
function flags() {
  const b = new MeshBuilder(), C = [0xd9282f, 0xffb526, 0x3f9a6a, 0x3f7fd9, 0xf3f0f5], S = 17, f = (s) => [s * 8.5, 5.2 - 1.5 * (1 - s * s), 0];
  for (const s of [1, -1]) { b.tube([s * 8.5, -2, 0], [s * 8.5, 5.4, 0], 0.11, PAL.wood, 7); blob(b, s * 8.5, 5.5, 0, 0.26, 0.2, 0.26, 9); }
  for (let i = 0; i < S; i++) { const p = f((i / S - 0.5) * 2), q = f(((i + 1) / S - 0.5) * 2); b.tube(p, q, 0.025, 0x5f3d30, 4); const g = new THREE.BoxGeometry(0.62, 0.7, 0.02, 1, 2, 1).rotateX(0.25 * Math.sin(i * 2.1)); b.add(g, C[i % 5], { p: [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2 - 0.38, 0.08 * Math.sin(i * 2.1)] }); }
  return [['lam', b.build(45)]];
}
function cairn() { const b = new MeshBuilder(), r = mulberry32(4); let y = -0.2; for (let i = 0; i < 7; i++) { const s = 0.95 - i * 0.11; b.add(new THREE.SphereGeometry(1, 10, 7), (c, m) => (m.y > 0.55 && i > 4 ? SNOW : i & 1 ? 0x747ba6 : 0x5d6590), { p: [(r() - 0.5) * 0.16, y, (r() - 0.5) * 0.16], s: [s, s * 0.42, s * 0.9], r: [0, r() * 3, (r() - 0.5) * 0.15] }, true); y += s * 0.66; } blob(b, 0, y - 0.12, 0, 0.3, 0.13, 0.3, 9); blob(b, 0, -0.1, 0, 1.5, 0.45, 1.4, 11); return [['lam', b.build()]]; }
function snowman() {
  const b = new MeshBuilder(), S = (y, r) => blob(b, 0, y, 0, r, r * 0.95, r, 16); S(0.5, 0.75); S(1.5, 0.54); S(2.25, 0.39);
  for (const x of [-0.13, 0.13]) b.add(new THREE.SphereGeometry(0.045, 8, 6), 0x20242f, { p: [x, 2.36, 0.35] }, true);
  b.add(new THREE.ConeGeometry(0.06, 0.42, 8).rotateX(Math.PI / 2), 0xf07a22, { p: [0, 2.25, 0.55] }, true);
  b.add(new THREE.TorusGeometry(0.36, 0.09, 8, 18).rotateX(Math.PI / 2), 0xd9282f, { p: [0, 1.98, 0] }, true); b.rbox(0.18, 0.6, 0.1, 0.24, 1.66, 0.48, 0xd9282f, 0.05, -0.2);
  b.add(new THREE.CylinderGeometry(0.3, 0.32, 0.42, 14), 0x2b3042, { p: [0, 2.76, 0] }); b.add(new THREE.CylinderGeometry(0.48, 0.48, 0.06, 16), 0x2b3042, { p: [0, 2.56, 0] });
  for (const s of [1, -1]) { b.tube([s * 0.45, 1.6, 0], [s * 1.25, 2.1, 0.1], 0.035, PAL.woodDark, 5); b.tube([s * 1.05, 1.97, 0.07], [s * 1.3, 1.95, 0.2], 0.025, PAL.woodDark, 5); }
  return [['lam', b.build(45)]];
}
/** Turkuaz sıcak pınar: birim yarıçap, yatayda ölçeklenir. */
function pool() {
  const b = new MeshBuilder(), r = mulberry32(11), c0 = new THREE.Color(0x1aa7b8), c1 = new THREE.Color(0x9ff2e4), c = new THREE.Color(), w = new MeshBuilder(); w.soft = true;
  w.add(new THREE.RingGeometry(0.001, 1.0, 30, 5).rotateX(-Math.PI / 2), (p) => c.copy(c0).lerp(c1, Math.hypot(p.x, p.z) ** 2.2));
  for (let i = 0; i < 26; i++) { const a = (i / 26) * 6.283, s = 0.1 + r() * 0.08, k = 1.03 + r() * 0.05; b.add(new THREE.SphereGeometry(1, 9, 6), (p, m) => (m.y > 0.5 ? SNOW : i % 3 ? 0x7d7f9f : 0xb08f7c), { p: [Math.cos(a) * k, 0.03, Math.sin(a) * k], s: [s, 0.42 + r() * 0.3, s] }, true); }
  return [['pool', w.build()], ['lam', b.build()]];
}
/** Uzaktan görünen sade kulübe. */
function cabinFar() {
  const b = new MeshBuilder(), a = Math.atan2(2.5, 3.2), L = 4.8; b.box(6.6, 3.4, 5.2, 0, 1.2, 0, PAL.wood);
  for (const s of [1, -1]) b.box(L, 0.7, 6.6, s * 1.82, 4.0, 0, SNOW, 0, 0, -s * a); b.box(0.8, 2.2, 0.8, -1.7, 4.7, -1, 0xa2584a);
  return b.build();
}

/** Bütün model kümeleri: ad -> { radius, parts: [{ mat, levels:[{geometry,max,cast}] }] } */
export function buildPrefabs() {
  const out = {}, one = (name, list, radius, near, far, cast = true) => {
    // Uzak düzey: gözün seçemeyeceği ayrıntılar birleştirilmiş kopya
    const soft = (mat, g) => { const n = (q) => (q.index || q.attributes.position).count, l = coarse(g, Math.max(0.12, (near || 60) / 340)); return n(l) && n(l) < n(g) * 0.8 ? l : g; };
    out[name] = { radius, parts: list.map(([mat, g]) => ({ mat, levels: mat === 'glow' || mat === 'water' || mat === 'pool' || mat === 'iceIn' ? [{ geometry: g, max: far }] : near ? [{ geometry: g, max: near, cast }, { geometry: soft(mat, g), max: far }] : [{ geometry: g, max: 150 }, { geometry: soft(mat, g), max: far }] })) };
  };
  [{ seed: 5, tiers: 5, width: 2.0, height: 7.4 }, { seed: 6, tiers: 4, width: 2.5, height: 6.6 }, { seed: 7, tiers: 6, width: 1.9, height: 9 }].forEach((k, i) => {
    out['pine' + i] = { radius: k.height, tree: true, parts: [{ mat: 'pine', levels: [{ geometry: pineGeometry(k, 0), max: 23, cast: true }, { geometry: pineGeometry(k, 1), max: 84, cast: true }, { geometry: pineGeometry(k, 2), max: 270 }, { geometry: pineGeometry(k, 3), max: 820 }] }] };
  });
  for (const i of [0, 1]) out['rock' + i] = { radius: 2, tree: true, parts: [{ mat: 'lam', levels: [{ geometry: rock(i + 2, 2), max: 60, cast: true }, { geometry: rock(i + 2, 1), max: 400 }] }] };
  const c = cabin(); out.cabin = { radius: 7, parts: [{ mat: 'lam', levels: [{ geometry: c.body, max: 110, cast: true }, { geometry: cabinFar(), max: 760 }] }, { mat: 'glow', levels: [{ geometry: c.glow, max: 700 }] }] };
  const fg = fencePiece(2.6); one('fence', [['lam', fg]], 3, 55, 220);
  for (const [k, d] of [['signL', -1], ['signR', 1]]) { const s = sign(d); one(k, [['lam', s.body], ['glow', s.glow]], 2, 60, 380); }
  one('stoneBridge', stoneBridge(), 12, 90, 500); one('woodBridge', woodBridge(), 10, 90, 420); one('hangBridge', hangBridge(), 36, 130, 700);
  one('iceMid', iceFall({ H: 11, along: 44 }), 24, 0, 720, false); one('iceBig', iceFall({ H: 17, along: 57, W: 12 }), 28, 0, 780, false); one('waterfall', waterfall(), 60, 0, 700, false);
  one('tunnel', tunnel(), 26, 60, 700); for (const i of [0, 1]) { one('spire' + i, spire(i + 3), 8, 55, 700); one('hoodoo' + i, hoodoo(i + 4), 10, 75, 780); }
  one('arch', arch(), 18, 95, 780); one('log', log(), 18, 80, 400); one('chapel', chapel(), 12, 120, 780); one('tower', tower(), 12, 100, 780); one('hut', hut(), 3, 60, 500); one('ship', ship(), 18, 120, 780);
  one('lantern', lantern(), 3, 50, 420); one('board', board(), 3, 60, 300); one('flags', flags(), 9, 60, 380); one('cairn', cairn(), 2, 60, 320); one('snowman', snowman(), 2, 60, 300); one('pool', pool(), 9, 0, 600, false);
  for (const q of places({ blob, shadeSnow, pine: () => pineGeometry({ seed: 23, tiers: 5, width: 1.9, height: 9 }, 1) })) one(...q);
  return out;
}
