// Yan yolların modelleri: terk edilmiş evler, dağ kulübesi, kara gömülü kamyon, devrik çam, yol çubuğu
// ve kar küreme aracı. Yerel eksen: +Z yola bakan yüz (araçta ileri), y=0 kar yüzeyi.
import * as THREE from 'three';
import { MeshBuilder } from '../core/MeshBuilder.js';
import { mulberry32 } from '../core/math.js';
import { PAL } from './atmosphere.js';

const GREY = [0x6a5a55, 0x5a4b49, 0x776660], DARK = 0x201c28;

/** Çatısı çökmüş, camları kırık ev. v: üç ayrı yıkım. */
function ruin(v, { blob, shadeSnow }) {
  const b = new MeshBuilder(), r = mulberry32(31 + v * 7), W = [6, 5.2, 7.4][v], D = [5, 6, 4.8][v], H = [3, 2.7, 3.1][v], a = Math.atan2(2.1, W / 2), L = Math.hypot(2.1, W / 2) + 0.6;
  // Duvarlar: yer yer eksik kalaslar, kapı ve pencere boşlukları karanlık
  b.box(W - 0.3, H, D - 0.3, 0, H / 2 - 0.4, 0, DARK);
  const plank = (len, x, y, z, ry) => { if (r() < 0.10) return; const k = r() < 0.2 ? 0.45 + r() * 0.4 : 1; b.box(len * k, 0.34, 0.12, x + (r() - 0.5) * 0.05, y, z, GREY[Math.floor(r() * 3)], 0, ry, (r() - 0.5) * 0.03); };
  for (let i = 0; i < Math.floor(H / 0.37); i++) { const y = -0.3 + i * 0.37;
    for (const s of [1, -1]) { plank(D, s * W / 2, y, 0, Math.PI / 2); if (s < 0 || y > 1.95) plank(W, 0, y, s * D / 2, 0); else for (const q of [1, -1]) plank(W / 2 - 0.75, q * (W / 4 + 0.38), y, D / 2, 0); } }
  for (const x of [1, -1]) for (const z of [1, -1]) b.box(0.24, H + 0.5, 0.24, x * W / 2, H / 2 - 0.4, z * D / 2, PAL.woodDark, (r() - 0.5) * 0.05, 0, (r() - 0.5) * 0.05);
  // Çatı: bir yanı duruyor, öbür yanı içeri çökmüş; kirişler açıkta
  const side = v === 1 ? -1 : 1, cx = side * Math.cos(a) * L / 2, cy = H + 1.75 - Math.sin(a) * L / 2;
  b.rbox(L, 0.16, D + 0.8, cx, cy, 0, PAL.woodDark, 0.05, 0, 0, -side * a, 1); b.rbox(L + 0.15, 0.6, D + 1.0, cx + side * 0.1, cy + 0.34, 0, shadeSnow, 0.28, 0, 0, -side * a, 3);
  for (let i = 0; i < 5; i++) { const z = -D / 2 + 0.3 + (i / 4) * (D - 0.6); if (i === 2 && v) continue; b.tube([0, H + 1.6, z], [-side * (W / 2 + 0.2), H - 0.35 - (i === 1 ? 0.8 : 0), z], 0.09, PAL.woodDark, 5); }
  b.box(L * 0.75, 0.12, D * 0.55, -side * W * 0.22, H * 0.62, D * 0.12, GREY[1], 0.12, 0, side * 0.5); b.rbox(L * 0.7, 0.45, D * 0.5, -side * W * 0.22, H * 0.62 + 0.28, D * 0.12, shadeSnow, 0.2, 0.12, 0, side * 0.5, 3);
  // Yıkık baca, düşmüş kapı, çapraz çakılmış tahtalar
  if (v !== 2) { b.rbox(0.9, H + 1.6, 0.9, -side * (W / 2 + 0.35), H / 2 + 0.3, -1, 0x7d5f60, 0.08, 0, 0, side * 0.04, 1); blob(b, -side * (W / 2 + 0.35), H + 1.15, -1, 0.6, 0.22, 0.6); }
  b.box(1.05, 0.1, 2, 0.7, 0.12, D / 2 + 1.1, GREY[0], 0.12, 0.5); for (const q of [0.6, -0.6]) b.box(1.5, 0.16, 0.06, -W / 4 - 0.4, 1.2, D / 2 + 0.1, GREY[2], 0, 0, q);
  for (let i = 0; i < 11; i++) { const t = (i / 11) * 6.283; blob(b, Math.cos(t) * W * 0.62, -0.25, Math.sin(t) * D * 0.66, 2, 0.5 + r() * 0.45, 1.7, 9); }
  return [['lam', b.build(45)]];
}

/** Taş temelli, geniş saçaklı, ışıkları yanan dağ kulübesi. */
function alpine({ blob, shadeSnow }) {
  const b = new MeshBuilder(), g = new MeshBuilder(), W = 9, D = 7, H = 3.3, a = Math.atan2(4.2, W / 2 + 1), L = Math.hypot(4.2, W / 2 + 1) + 0.4;
  b.rbox(W + 0.5, 1.7, D + 0.5, 0, 0.25, 0, (c, n) => (Math.floor(c.y * 2.3) + Math.floor((c.x + c.z) * 1.4 + 90) & 1 ? 0x6f7596 : 0x7d83a4), 0.12, 0, 0, 0, 1); // taş su basmanı
  for (let i = 0; i < 6; i++) { const y = 1.3 + i * 0.4, c = i & 1 ? PAL.wood : 0x7d5038; for (const s of [1, -1]) { b.tube([-W / 2 - 0.3, y, s * D / 2], [W / 2 + 0.3, y, s * D / 2], 0.22, c, 6); b.tube([s * W / 2, y + 0.2, -D / 2 - 0.3], [s * W / 2, y + 0.2, D / 2 + 0.3], 0.22, c, 6); } }
  const gable = new THREE.Shape(); gable.moveTo(-W / 2, 0); gable.lineTo(W / 2, 0); gable.lineTo(0, 3.6); gable.closePath(); const gg = new THREE.ExtrudeGeometry(gable, { depth: 0.3, bevelEnabled: false });
  for (const z of [D / 2 - 0.15, -D / 2 - 0.15]) b.add(gg, 0x8a5a3e, { p: [0, H + 0.1, z] });
  for (const s of [1, -1]) { const cx = s * Math.cos(a) * L / 2, cy = H + 4.1 - Math.sin(a) * L / 2; b.rbox(L, 0.2, D + 2.6, cx, cy, 0.4, PAL.woodDark, 0.06, 0, 0, -s * a, 1); b.rbox(L + 0.3, 0.75, D + 2.9, cx + s * 0.12, cy + 0.44, 0.4, shadeSnow, 0.36, 0, 0, -s * a, 4); }
  b.rbox(1.3, 0.7, D + 2.9, 0, H + 4.5, 0.4, shadeSnow, 0.34, 0, 0, 0, 4);
  b.rbox(1.2, 4.6, 1.2, -2.6, H + 2.4, -1.4, 0x7a80a0, 0.1, 0, 0, 0, 1); blob(b, -2.6, H + 4.8, -1.4, 0.75, 0.26, 0.75);
  // Balkon ve korkuluk, kapı, merdiven, odunluk, kızak
  b.rbox(W + 0.6, 0.16, 1.9, 0, 1.1, D / 2 + 1.05, PAL.woodDark, 0.05, 0, 0, 0, 1); for (let i = 0; i <= 8; i++) if (i !== 4) b.tube([-W / 2 + (i * W) / 8, 1.1, D / 2 + 1.9], [-W / 2 + (i * W) / 8, 2.1, D / 2 + 1.9], 0.06, PAL.wood, 5);
  for (const s of [1, -1]) b.tube([s * W / 2, 2.1, D / 2 + 1.9], [s * 0.8, 2.1, D / 2 + 1.9], 0.07, PAL.wood, 5); for (let i = 0; i < 4; i++) b.rbox(1.5, 0.16, 0.4, 0, 0.9 - i * 0.28, D / 2 + 2.2 + i * 0.34, PAL.wood, 0.04, 0, 0, 0, 1);
  b.rbox(1.2, 2.1, 0.16, 0, 2.2, D / 2 + 0.24, 0xa3342f, 0.06);
  const win = (x, y, z, ry, w = 1.3, h = 1.1) => { const f = [Math.sin(ry), Math.cos(ry)]; b.rbox(w + 0.3, h + 0.3, 0.16, x, y, z, 0xe9ded6, 0.05, 0, ry, 0, 1); g.box(w, h, 0.05, x + f[0] * 0.09, y, z + f[1] * 0.09, 0xffc561, 0, ry); b.box(0.08, h, 0.05, x + f[0] * 0.13, y, z + f[1] * 0.13, PAL.woodDark, 0, ry); b.box(w, 0.08, 0.05, x + f[0] * 0.13, y, z + f[1] * 0.13, PAL.woodDark, 0, ry); };
  for (const x of [-2.8, 2.8]) { win(x, 2.3, D / 2 + 0.22, 0); win(x, 2.3, -D / 2 - 0.22, Math.PI); } win(0, H + 1.6, D / 2 + 0.2, 0, 1.6, 1.3);
  for (const s of [1, -1]) for (const z of [-1.8, 1.8]) win(s * (W / 2 + 0.22), 2.3, z, s * Math.PI / 2);
  for (let j = 0; j < 4; j++) for (let i = 0; i < 7 - j; i++) b.add(new THREE.CylinderGeometry(0.17, 0.17, 1.2, 7).rotateZ(Math.PI / 2), i + j & 1 ? 0x9a6a48 : 0x7d5038, { p: [W / 2 + 1.1, 0.25 + j * 0.31, -2.4 + i * 0.36 + j * 0.18] });
  blob(b, W / 2 + 1.1, 1.45, -1.3, 0.8, 0.25, 1.2); for (const s of [1, -1]) b.tube([-W / 2 - 1.4 + s * 0.3, 0.1, 1], [-W / 2 - 0.7 + s * 0.3, 2.5, 1], 0.05, s > 0 ? 0xd9282f : 0x3f7fd9, 5); // duvara dayalı kayaklar
  for (let i = 0; i < 14; i++) { const t = (i / 14) * 6.283; if (Math.sin(t) > 0.8) continue; blob(b, Math.cos(t) * 6, -0.2, Math.sin(t) * 5, 1.9, 0.95, 1.7, 8); }
  return [['lam', b.build(45)], ['glow', g.build()]];
}

/** Devrik çam: gerçek bir çam yana yatırılır; ucu x=0'da, kökü +X yönünde 11 m ötede. */
function fallen({ blob, pine }) {
  const b = new MeshBuilder(), r = mulberry32(17), g = pine(), P = g.attributes.position, N = g.attributes.normal, C = g.attributes.color, snow = new THREE.Color(0xf1f4ff), leaf = new THREE.Color(0x2f6660), dark = new THREE.Color(0x1f4a4c), bark = new THREE.Color(PAL.trunk), q = new THREE.Color(); g.computeBoundingBox(); const H = g.boundingBox.max.y;
  const at = (n, a, d) => new THREE.Matrix4().makeRotationZ(Math.PI / 2).premultiply(new THREE.Matrix4().makeScale(10.6 / H, 0.62, 0.8)).premultiply(new THREE.Matrix4().makeTranslation(10.6, 0.1, 0)); g.applyMatrix4(at());
  for (let i = 0; i < P.count; i++) { q.setRGB(C.getX(i), C.getY(i), C.getZ(i)); const white = q.r > 0.45 && q.b > 0.5; if (N.getY(i) > 0.35 && P.getY(i) > 0.12) q.copy(snow); else if (white) q.copy(N.getY(i) < 0 ? dark : leaf); C.setXYZ(i, q.r, q.g, q.b); }
  // Sökülmüş kök tablası
  for (let i = 0; i < 9; i++) { const t = (i / 9) * 6.283; b.tube([10.5, 0.1, 0], [11.2 + r() * 0.4, 0.15 + Math.sin(t) * 1.15, Math.cos(t) * 1.15], 0.09, 0x4a342c, 5); } b.add(new THREE.SphereGeometry(0.8, 9, 7), 0x54403a, { p: [10.9, 0.1, 0], s: [0.4, 1, 1] }, true); blob(b, 10.8, 0.85, 0, 0.5, 0.28, 0.75);
  return [['lam', g], ['lam', b.build(45)]];
}

/** Kırmızı-beyaz kar çubuğu: yan yolun kenarını gösterir. */
function pole() { const b = new MeshBuilder(); for (let i = 0; i < 5; i++) b.add(new THREE.CylinderGeometry(0.045, 0.045, 0.45, 6), i & 1 ? 0xf3f0f5 : 0xd9282f, { p: [0, -0.2 + i * 0.45, 0] }); return [['lam', b.build()]]; }

/** Kamyon gövdesi: rust doğruysa terk edilmiş, kara gömülü. blade: önünde kar küreği. */
export function truck({ rust = false } = {}) {
  const b = new MeshBuilder(), body = rust ? 0x7d5648 : 0xf07a22, body2 = rust ? 0x5f463f : 0xffb526, dark = 0x2b3042, snow = 0xf1f4ff;
  b.rbox(2.2, 0.35, 6.6, 0, 0.95, -0.4, dark, 0.08, 0, 0, 0, 1); b.rbox(2.3, 1.75, 1.75, 0, 2.05, 2.0, body, 0.22, 0, 0, 0, 3); b.rbox(2.1, 0.85, 0.9, 0, 1.45, 3.1, body, 0.2, 0, 0, 0, 3);
  b.rbox(1.95, 0.72, 0.06, 0, 2.42, 2.87, 0x18203a, 0.05, -0.08, 0, 0, 1); for (const s of [1, -1]) b.rbox(0.05, 0.66, 0.95, s * 1.14, 2.42, 2.05, 0x18203a, 0.02, 0, 0, 0, 1);
  b.rbox(2.35, 1.35, 3.6, 0, 1.95, -1.6, body2, 0.12, 0, 0, 0, 1); b.rbox(2.05, 0.5, 3.3, 0, 2.7, -1.6, rust ? snow : 0x9a8a7c, 0.24, 0, 0, 0, 3);
  for (const s of [1, -1]) { b.rbox(0.06, 0.3, 3.4, s * 1.19, 1.95, -1.6, rust ? body : 0xf3f0f5, 0.02, 0, 0, 0, 1); b.tube([s * 1.12, 2.0, 2.95], [s * 1.42, 2.3, 3.0], 0.03, dark, 5); b.rbox(0.1, 0.42, 0.22, s * 1.45, 2.4, 3.0, dark, 0.04, 0, 0, 0, 1);
    for (const z of [2.3, -1.2, -2.5]) { b.add(new THREE.CylinderGeometry(0.52, 0.52, 0.36, 18).rotateZ(Math.PI / 2), 0x20242f, { p: [s * 0.95, 0.52, z] }); b.add(new THREE.CylinderGeometry(0.26, 0.26, 0.38, 12).rotateZ(Math.PI / 2), 0xaab2c6, { p: [s * 0.95, 0.52, z] }); } }
  if (rust) { b.rbox(2.2, 0.4, 1.7, 0, 3.0, 2.0, snow, 0.19, 0, 0, 0.05, 3); b.rbox(1.9, 0.35, 0.9, 0, 1.95, 3.1, snow, 0.17, 0, 0, 0, 3); for (const [x, z, s] of [[1.6, 2.2, 1.2], [-1.6, 1.4, 1.4], [1.5, -1.6, 1.5], [-1.5, -2.4, 1.3], [0, 3.9, 1.3], [0, -3.9, 1.4]]) b.add(new THREE.SphereGeometry(1, 10, 6), snow, { p: [x, 0.35, z], s: [s, 0.75, s] }, true); return b; }
  // Kürek: V biçiminde kavisli iki kanat
  for (const s of [1, -1]) for (let j = 0; j < 4; j++) b.box(1.85, 0.36, 0.07, s * 0.86, 0.42 + j * 0.31, 4.35 - [0, 0.1, 0.1, 0][j] + 0.0, j === 3 ? 0xf3f0f5 : 0xffb526, [0.35, 0.12, -0.12, -0.35][j], s * 0.35);
  for (const s of [1, -1]) b.tube([s * 0.7, 0.9, 3.4], [s * 0.7, 0.8, 4.2], 0.08, dark, 6);
  b.tube([-0.7, 3.0, 2.0], [0.7, 3.0, 2.0], 0.05, dark, 6);
  return b;
}
function wreck() { return [['lam', truck({ rust: true }).build(45)]]; }

/** [ad, parçalar, yarıçap, yakın, uzak] listesi. */
export const places = (kit) => [
  ...[0, 1, 2].map((v) => ['ruin' + v, ruin(v, kit), 7, 80, 600]), ['alpine', alpine(kit), 10, 110, 820], ['fallen', fallen(kit), 12, 60, 380], ['pole', pole(), 2, 40, 300], ['wreck', wreck(), 5, 60, 420],
];
