// 128 m'lik dünya dilimi: içindeki ağaç, kaya, yapı, engel, ışık ve buhar listeleri.
// Yalnızca veri üretir (Three.js yok); parça parça ilerleyebilsin diye üreteç fonksiyondur.
import { mulberry32, lerp, clamp } from '../core/math.js';
import { trailFrame, trailOffset, trailX, trailDX } from './path.js';
import { chasmShift } from './World.js';
import { blendAt, regionAt, region, REGION } from './regions.js';
import { roadFrame, roadOffset, PLACE_NAME } from './roads.js';

export const SLAB = 128;
const TAU = Math.PI * 2;

export function* buildSlab(world, index, density, colliders) {
  const z0 = index * SLAB, rnd = mulberry32(Math.imul(index ^ 0x2545f491, 1597334677) + world.seed), W = world;
  const out = { index, z0, sets: {}, shades: [], glows: [], vapor: [], boards: [] };
  const put = (name, o) => (out.sets[name] || (out.sets[name] = [])).push(o);
  const hit = (c) => colliders.add(c, index);
  const Y = (x, z) => W.gridY(x, z);
  const near = W.near(z0 + SLAB / 2, SLAB / 2 + 30), sites = near.filter((s) => s.z >= z0 && s.z < z0 + SLAB);
  const o = {};
  // Yerlerin yakınına ağaç/kaya dikme
  const CLEAR = { cabin: 9, chapel: 11, tower: 7, pool: 0, arch: 13, tunnel: 0, ship: 16, hut: 5, log: 6, cairn: 3, flags: 4, snowman: 3, fall: 14, alpine: 14, ruin: 7, wreck: 6, fallen: 7, glaze: 0 };
  const blocked = (x, z, m) => {
    W.sample(x, z, o);
    if (o.iceD < m || Math.abs(W.sideOffset(x, z)) < 5.4 + m) return true;
    for (const s of near) {
      const dx = x - s.x, dz = z - s.zz;
      if (s.kind === 'lake') { const u = dx * s.fx + dz * s.fz, v = (dx * s.lx + dz * s.lz) * s.side; if (Math.abs(u) < 27 && v > 0 && v < 44) return true; }
      else if (s.kind === 'pool') { if (Math.hypot(dx, dz) < s.r + m + 2) return true; }
      else if (s.kind === 'tunnel') { const u = dx * s.fx + dz * s.fz; if (Math.abs(u) < s.half + 4 && Math.abs(dx * s.lx + dz * s.lz) < 13) return true; }
      else if (s.kind === 'chasm') { const u = dx * s.fx + dz * s.fz; if (Math.abs(u - chasmShift((dx * s.lx + dz * s.lz) * s.side)) < s.G + 5 && Math.abs(dx * s.lx + dz * s.lz) < 320) return true; }
      else if (s.kind === 'fall') { if (Math.abs(dz) < 24 && (dx * s.lx + dz * s.lz) * s.side > 11 && Math.abs(dx) < 90) return true; }
      else if (Math.hypot(dx, dz) < (CLEAR[s.kind] || 0) + m) return true;
    }
    return false;
  };
  const taken = new Map();
  const free = (x, z, d) => {
    if (Math.abs(trailOffset(x, z)) < 28) d = Math.max(d, 3.7); // yol yakınında iki gövde arasına araç sıkışmaz
    const i = Math.floor(x / 8), j = Math.floor(z / 8);
    for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (const q of taken.get((i + a) * 9999 + j + b) || []) if ((q[0] - x) ** 2 + (q[1] - z) ** 2 < (d + q[2]) ** 2) return false;
    const k = i * 9999 + j; if (!taken.has(k)) taken.set(k, []);
    taken.get(k).push([x, z, d]);
    return true;
  };
  // Eğimde boşlukta kalmasın diye model, tabanının altındaki en alçak noktaya oturur
  const low = (x, z, r) => Math.min(Y(x, z), Y(x + r, z), Y(x - r, z), Y(x, z + r), Y(x, z - r));
  const steep = (x, z, y) => Math.max(Math.abs(Y(x + 2, z) - y), Math.abs(Y(x, z + 2) - y)) / 2;
  const plant = (x, z, s) => {
    const y = Y(x, z); if (steep(x, z, y) > 0.72) return false;
    put('pine' + Math.floor(rnd() * 3), { x, y: low(x, z, 0.45 * s) - 0.2, z, ry: rnd() * TAU, s, sy: s * (0.92 + rnd() * 0.22), rx: (rnd() - 0.5) * 0.05, tint: 0.9 + rnd() * 0.12 });
    hit({ x, y: y - 2, z, r: 0.33 * s, h: 8 * s });
    out.shades.push([x, z, 2.3 * s]);
    return true;
  };

  // --- Yerler ---------------------------------------------------------------
  for (const s of sites) { placeSite(W, s, { put, hit, out, rnd, Y }); yield; }

  // --- Yol kenarı -----------------------------------------------------------
  const decks = near.filter((s) => s.deck || s.kind === 'cross' || (s.kind === 'tunnel' && !s.road));
  const clearRoad = (z, m) => decks.every((s) => Math.abs(z - s.z) > (s.half || s.along) + m);
  const type = regionAt(z0 + SLAB / 2).type, sides = type === 'kanyon' || type === 'gecit' ? 13 : 9;
  const [A, B, w] = blendAt(z0 + SLAB / 2), mix = (k) => lerp(A.t[k], B.t[k], w);
  for (let z = z0 + rnd() * 8; z < z0 + SLAB; z += 8.5) {
    if (rnd() > 0.2 + mix('trees') * 0.7) continue;
    const f = trailFrame(z), side = rnd() < 0.55 ? 1 : -1, d = side * (10.5 + rnd() * sides), x = f.x + f.lx * d, zz = z + f.lz * d;
    if (blocked(x, zz, 2.5) || (index === 0 && z < 14) || !free(x, zz, 2.6)) continue;
    plant(x, zz, (1.0 + rnd() * 0.45) * mix('big'));
  }
  yield;
  // Çitler
  if (['orman', 'koy', 'gol', 'kaplica', 'derin'].includes(type) && rnd() < 0.75) {
    for (const side of [1, -1]) {
      if (rnd() < 0.35) continue;
      const a = z0 + rnd() * 40, b = a + 36 + rnd() * 46;
      let prev = null;
      for (let z = a; z < b; z += 0.25) {
        const f = trailFrame(z), x = f.x + f.lx * side * 7, zz = z + f.lz * side * 7;
        if (!clearRoad(z, 9) || blocked(x, zz, 2)) { prev = null; continue; }
        if (!prev) { prev = [x, zz]; continue; }
        const d = Math.hypot(x - prev[0], zz - prev[1]); if (d < 2.6) continue;
        const y0 = Y(...prev), y1 = Y(x, zz);
        put('fence', { x: prev[0], y: y0 - 0.08, z: prev[1], ry: Math.atan2(x - prev[0], zz - prev[1]), rx: -Math.atan2(y1 - y0, d), s: 1, sz: (d + 0.02) / 2.6 });
        for (const k of [0, 0.5]) hit({ x: lerp(prev[0], x, k), z: lerp(prev[1], zz, k), y: y0 - 2, r: 0.2, h: 3.2 });
        prev = [x, zz];
      }
      yield;
    }
  }
  // Kıvrım tabelaları: ok, yolun döneceği yönü gösterir
  for (const z of [z0 + 30, z0 + 94]) {
    const turn = trailDX(z + 60) - trailDX(z); // >0: sola (+X)
    if (Math.abs(turn) < 0.2 || !clearRoad(z, 7) || type === 'gol') continue;
    const f = trailFrame(z), side = turn > 0 ? -1 : 1, x = f.x + f.lx * 7.6 * side, zz = z + f.lz * 7.6 * side; // dış kenarda
    if (blocked(x, zz, 1)) continue;
    const y = Y(x, zz);
    put(turn > 0 ? 'signL' : 'signR', { x, y, z: zz, ry: f.heading + Math.PI + 0.25 * side, s: 1.05 });
    hit({ x, z: zz, y: y - 1, r: 0.5, h: 4 });
  }
  // Fenerler: köyde sık, ulu ormanda seyrek
  const gap = type === 'koy' ? 24 : type === 'derin' ? 64 : 0;
  if (gap) for (let z = Math.ceil(z0 / gap) * gap, i = 0; z < z0 + SLAB; z += gap, i++) {
    if (!clearRoad(z, 4)) continue;
    const side = (z / gap) & 1 ? 1 : -1, f = trailFrame(z), x = f.x + f.lx * 6.2 * side, zz = z + f.lz * 6.2 * side;
    if (blocked(x, zz, 1)) continue;
    const y = Y(x, zz);
    put('lantern', { x, y, z: zz, ry: f.heading + (side > 0 ? Math.PI / 2 : -Math.PI / 2), s: 1 });
    out.glows.push({ x: x - f.lx * side * 0.7, y: y + 2.5, z: zz - f.lz * side * 0.7, r: 9, size: 1.3 }); hit({ x, z: zz, y: y - 1, r: 0.22, h: 4 });
  }
  // Bölge adı tabelası
  const bz = Math.ceil((z0 - 34) / REGION) * REGION + 34;
  if (bz >= z0 && bz < z0 + SLAB) {
    const f = trailFrame(bz), x = f.x - f.lx * 7.4, zz = bz - f.lz * 7.4, y = Y(x, zz);
    put('board', { x, y, z: zz, ry: f.heading + Math.PI - 0.32, s: 1 });
    out.boards.push({ x, y, z: zz, ry: f.heading + Math.PI - 0.32, text: region(Math.floor(bz / REGION)).name });
    out.glows.push({ x, y: y + 2.9, z: zz - 0.6, r: 7, size: 0 });
    for (const q of [-1.1, 1.1]) hit({ x: x + q * Math.cos(f.heading), z: zz - q * Math.sin(f.heading), y: y - 1, r: 0.25, h: 4 });
  }
  yield;
  // Yan yol: iki ağzında yön tabelası, kenarlarında kar çubukları
  const board = (z, side, ry, text) => {
    const f = trailFrame(z), x = f.x + f.lx * side * 7.6, zz = z + f.lz * side * 7.6, y = Y(x, zz), a = f.heading + ry; put('board', { x, y, z: zz, ry: a, s: 0.8 }); out.boards.push({ x, y, z: zz, ry: a, text, s: 0.8 });
    for (const q of [-0.95, 0.95]) hit({ x: x + q * Math.cos(a), z: zz - q * Math.sin(a), y: y - 1, r: 0.22, h: 4 });
  };
  const road = regionAt(z0 + SLAB / 2).road, inside = (z) => z >= z0 && z < z0 + SLAB;
  for (const R of new Set([regionAt(z0).road, road, regionAt(z0 + SLAB - 0.01).road])) if (R) {
    const name = PLACE_NAME[R.place]; if (inside(R.a - 4) && clearRoad(R.a - 4, 4)) board(R.a - 4, -R.side, Math.PI + 0.3 * R.side, `${name} ${R.side > 0 ? '←' : '→'}`); if (inside(R.b + 4) && clearRoad(R.b + 4, 4)) board(R.b + 4, -R.side, -0.3 * R.side, `${name} ${R.side > 0 ? '→' : '←'}`);
    for (let z = Math.ceil(Math.max(z0, R.a + 30) / 18) * 18; z < Math.min(z0 + SLAB, R.b - 30); z += 18) for (const side of [1, -1]) {
      const f = roadFrame(R, z), x = f.x + f.lx * side * 5, zz = z + f.lz * side * 5; if (Math.abs(roadOffset(R, z)) < 11.5 || near.some((s) => s.road && s.kind !== 'glaze' && Math.hypot(x - s.x, zz - s.zz) < (s.half || 7))) continue;
      put('pole', { x, y: Y(x, zz), z: zz, s: 1, rz: (rnd() - 0.5) * 0.12 }); }
  }
  for (const s of sites) if (s.kind === 'glaze' && !s.road) for (const e of [1, -1]) { const z = s.z + e * (s.half + 9); if (clearRoad(z, 4)) board(z, e, e > 0 ? 0.3 : Math.PI + 0.3, 'Buzlu Yokuş'); }
  yield;

  // --- Orman ve kayalar -------------------------------------------------------
  const N = Math.round(520 * density);
  for (let i = 0; i < N; i++) {
    if (i % 24 === 23) yield;
    const z = z0 + rnd() * SLAB, side = rnd() < 0.5 ? 1 : -1, t = 12 + rnd() * 5 + 370 * rnd() ** 1.35, [a, b, q] = blendAt(z), tr = lerp(a.t.trees, b.t.trees, q);
    const x = trailX(z) + (side * t) / Math.cos(Math.atan(trailDX(z))), f = W.n2(x / 95, z / 95 + 40);
    if (rnd() > tr * (f > 0.1 ? 1.25 : f > -0.15 ? 0.6 : 0.22) || blocked(x, z, 2.5) || !free(x, z, 1.7)) continue;
    plant(x, z, (0.62 + rnd() * 0.66) * lerp(a.t.big, b.t.big, q));
  }
  const R = Math.round(56 * density);
  for (let i = 0; i < R; i++) {
    if (i % 16 === 15) yield;
    const z = z0 + rnd() * SLAB, t = 9 + 260 * rnd() ** 1.6, x = trailX(z) + (rnd() < 0.5 ? 1 : -1) * t / Math.cos(Math.atan(trailDX(z))), [a, b, q] = blendAt(z);
    if (rnd() > lerp(a.t.rocks, b.t.rocks, q) || trailOffset(x, z) ** 2 < 72 || blocked(x, z, -2) || !free(x, z, 1.7)) continue;
    const s = 0.5 + rnd() ** 3 * 2.4, y = Y(x, z); if (steep(x, z, y) > 0.9) continue;
    put('rock' + (rnd() < 0.5 ? 0 : 1), { x, y: Math.min(y + s * 0.12, low(x, z, s * 0.85) + s * 0.3), z, ry: rnd() * TAU, s, rx: (rnd() - 0.5) * 0.3, tint: 0.92 + rnd() * 0.1 });
    if (s > 0.55) hit({ x, y: y - s * 0.1, z, r: s * 0.92 });
    out.shades.push([x, z, 1.4 * s]);
  }
  // Bölgeye özgü kütleler: buz dişleri, taş kuleler
  const kind = { buzul: ['spire', 30, 1], kaya: ['hoodoo', 11, 1], kanyon: ['spire', 5, 0.55], gol: ['spire', 3, 0.5] }[type];
  if (kind) for (let i = 0; i < kind[1]; i++) {
    const z = z0 + rnd() * SLAB, t = 12 + 95 * rnd() ** 1.3, x = trailX(z) + (rnd() < 0.5 ? 1 : -1) * t, s = kind[2] * (0.6 + rnd() * 0.75) * clamp(0.55 + t / 60, 0.6, 1.4);
    if (regionAt(z).type !== type || Math.abs(trailOffset(x, z)) < 8 + s * 2 || blocked(x, z, type === 'gol' ? -99 : 1) || !free(x, z, 1.6 + s * 1.6)) continue;
    const y = Y(x, z); if (steep(x, z, y) > 1) continue;
    put(kind[0] + (rnd() < 0.5 ? 0 : 1), { x, y: y - 0.4, z, ry: rnd() * TAU, s, rz: (rnd() - 0.5) * 0.14, tint: 0.9 + rnd() * 0.14 });
    hit({ x, y: y - 2, z, r: 1.25 * s, h: 12 * s }); out.shades.push([x, z, 2.2 * s]);
    yield;
  }
  return out;
}

/** Tek bir yerin modeli, engelleri, ışığı ve buharı. */
function placeSite(W, s, { put, hit, out, rnd, Y }) {
  const at = (u, v) => [s.x + s.fx * u + s.lx * v, s.zz + s.fz * u + s.lz * v];
  const post = (u, v, r, y0, h) => { const [x, z] = at(u, v); hit({ x, z, y: y0, r, h }); };
  const face = (side) => Math.atan2(-side * s.lx, -side * s.lz); // yola bakan yön
  const K = s.kind;
  if (s.deck) {
    const d = s.deck, name = K === 'chasm' ? 'hangBridge' : s.style === 'wood' ? 'woodBridge' : 'stoneBridge';
    put(name, { x: s.x, y: s.base, z: s.zz, ry: s.heading, s: 1, sz: K === 'chasm' ? s.half / 32 : 1 });
    for (let u = -s.half + 0.4; u <= s.half; u += 0.8) for (const v of [d.hw + 0.35, -d.hw - 0.35]) post(u, v, 0.45, d.y(u) - 0.4, 3);
  }
  if (K === 'chasm') {
    const [x, z] = at(chasmShift(62), 0), [mx, mz] = at(chasmShift(55), s.side * 55);
    put('waterfall', { x, y: s.base, z, ry: face(s.side), s: 1 });
    for (let i = 0; i < 3; i++) out.vapor.push({ x: mx + s.fx * (i - 1) * 4, y: s.water + 1, z: mz + s.fz * (i - 1) * 4, size: 3.2, rise: 13, kind: 1 });
    for (const [u, v] of [[-s.half - 1, 1], [s.half + 1, 1], [-s.half - 1, -1], [s.half + 1, -1]]) { // köprü başı fenerleri
      const [lx, lz] = at(u, v * 3.9), y = Y(lx, lz); put('lantern', { x: lx, y, z: lz, ry: s.heading + (v > 0 ? 1.57 : -1.57), s: 1 });
      out.glows.push({ x: lx - s.lx * v * 0.7, y: y + 2.5, z: lz - s.lz * v * 0.7, r: 9, size: 1.3 }); hit({ x: lx, z: lz, y: y - 1, r: 0.22, h: 4 });
    }
  } else if (K === 'lake') {
    put(s.fall === 'big' ? 'iceBig' : 'iceMid', { x: s.x, y: s.water, z: s.zz, ry: face(s.side), s: 1 });
  } else if (K === 'fall') {
    const c = s.T - s.across * s.K, [x, z] = at(0, s.side * c);
    put(s.fall === 'big' ? 'iceBig' : 'iceMid', { x, y: s.water, z, ry: face(s.side), s: s.K });
    for (let u = -18; u <= 18; u += 3) post(u, s.side * (s.T + 2.2), 1.6, s.base - 2, 16);
  } else if (K === 'cabin' || K === 'chapel') {
    const y = Y(s.x, s.zz), side = Math.sign(s.o), ry = face(side) + (s.turn || 0) * 0.4, c = Math.cos(ry), n = Math.sin(ry);
    put(K, { x: s.x, y, z: s.zz, ry, s: 1 });
    const L = (a, b) => [s.x + c * a + n * b, s.zz - n * a + c * b];
    const [gx, gz] = L(0, K === 'cabin' ? 4.2 : 6.4); out.glows.push({ x: gx, y: y + 1.2, z: gz, r: 11, size: 2.2 });
    if (K === 'cabin') { const [vx, vz] = L(-1.7, -1); out.vapor.push({ x: vx, y: y + 6, z: vz, size: 0.8, rise: 9, kind: 0 }); }
    for (const a of [-2.4, 0, 2.4]) for (const b of K === 'cabin' ? [-1.6, 1.6] : [-3.6, 0, 3.6]) { const [x, z] = L(a, b); hit({ x, z, y: y - 2, r: 1.5, h: 9 }); }
    out.shades.push([s.x, s.zz, 5]);
  } else if (K === 'tunnel') {
    put('tunnel', { x: s.x, y: s.base, z: s.zz, ry: s.heading, s: 1, sz: s.half / 24 });
    for (let u = -s.half; u <= s.half; u += 1.2) for (const v of [6.3, -6.3]) post(u, v, 0.9, s.base - 3, 9);
    for (const u of [-0.6, 0, 0.6]) { const [x, z] = at(u * s.half, 4.2); out.glows.push({ x, y: s.base + 1, z, r: 9, size: 0, ice: 1 }); }
    if (s.cave) for (let i = 0; i < 16; i++) { const e = i & 1 ? 1 : -1, [x, z] = at((i / 15 - 0.5) * 2 * (s.half - 3), e * (5.3 + rnd() * 0.5)); put('spire' + (i % 3 ? 0 : 1), { x, y: s.base - 0.2, z, ry: rnd() * TAU, s: 0.14 + rnd() * 0.12, rz: e * 0.25, tint: 1.05 }); }
  } else if (K === 'alpine') {
    const y = Y(s.x, s.zz), ry = face(Math.sign(s.o)), c = Math.cos(ry), n = Math.sin(ry), L = (a, b) => [s.x + c * a + n * b, s.zz - n * a + c * b]; put('alpine', { x: s.x, y, z: s.zz, ry, s: 1 });
    for (const a of [-3.4, 0, 3.4]) for (const b of [-2.4, 0, 2.6]) { const [x, z] = L(a, b); hit({ x, z, y: y - 2, r: 1.9, h: 10 }); } { const [x, z] = L(5.6, -1.3); hit({ x, z, y: y - 1, r: 1.1, h: 3 }); }
    const [vx, vz] = L(-2.6, -1.4), [gx, gz] = L(0, 6); out.vapor.push({ x: vx, y: y + 8.3, z: vz, size: 1, rise: 11, kind: 0 }); out.glows.push({ x: gx, y: y + 2, z: gz, r: 14, size: 2.6 }); out.shades.push([s.x, s.zz, 7]);
  } else if (K === 'ruin') {
    const y = Y(s.x, s.zz), ry = face(Math.sign(s.o)) + s.turn, c = Math.cos(ry), n = Math.sin(ry); put('ruin' + s.v, { x: s.x, y, z: s.zz, ry, s: 1, rz: (rnd() - 0.5) * 0.06, tint: 0.95 });
    for (const a of [-2, 0, 2]) for (const b of [-1.4, 1.4]) hit({ x: s.x + c * a + n * b, z: s.zz - n * a + c * b, y: y - 2, r: 1.5, h: 7 }); out.shades.push([s.x, s.zz, 4.5]);
  } else if (K === 'wreck') {
    const ry = s.heading + s.turn, y = Y(s.x, s.zz); put('wreck', { x: s.x, y: y - 0.75, z: s.zz, ry, s: 1, rz: 0.12 }); for (const u of [-2.4, -0.8, 0.8, 2.4]) hit({ x: s.x + Math.sin(ry) * u, z: s.zz + Math.cos(ry) * u, y: y - 2, r: 1.15, h: 5 });
  } else if (K === 'fallen') {
    const e = s.side, ry = Math.atan2(-s.lz * e, s.lx * e) + (rnd() - 0.5) * 0.3 * (s.road ? 1 : 0), c = Math.cos(ry), n = Math.sin(ry), y0 = Y(s.x, s.zz), y1 = Y(s.x + c * 10, s.zz - n * 10); // gövde +X boyunca yolun dışına
    const t = Math.atan2(y1 - y0, 10); put('fallen', { x: s.x, y: y0 + 0.1, z: s.zz, ry, rz: t, s: 1 });
    for (let u = 0.45; u < 11; u += 0.9) { const x = s.x + c * u, z = s.zz - n * u; hit({ x, z, y: y0 + Math.tan(t) * u - 2.4, r: 0.45, h: 2.9 }); }
  } else if (K === 'arch') {
    const y = W.trailY(s.z); put('arch', { x: s.x, y: y - 0.4, z: s.zz, ry: s.heading, s: s.size || 1, tint: 0.95 });
    for (const v of [1, -1]) for (const u of [-1, 1]) post(u * 1.3, v * 10.2 * (s.size || 1), 2.3, y - 3, 12);
  } else if (K === 'log') {
    const y = W.trailY(s.z); put('log', { x: s.x, y: y + 4.3, z: s.zz, ry: s.heading + 0.25, s: 1 });
    for (const v of [13, -13.5]) { const [x, z] = at(-v * 0.25, v), h = Y(x, z); put('rock' + (v > 0 ? 0 : 1), { x, y: h + 0.8, z, ry: v, s: 4.4, sy: (y + 4.6 - h) / 0.78 }); hit({ x, z, y: h - 2, r: 4, h: 8 }); }
  } else if (K === 'pool') {
    const y = s.y ?? W.sample(s.x, s.zz).h + 0.7;
    put('pool', { x: s.x, y: y - 0.16, z: s.zz, ry: rnd() * TAU, s: s.r, sy: 1 });
    for (let i = 0; i < 3; i++) out.vapor.push({ x: s.x + (rnd() - 0.5) * s.r, y, z: s.zz + (rnd() - 0.5) * s.r, size: 2.6, rise: 8, kind: 1 });
    out.glows.push({ x: s.x, y: y + 0.6, z: s.zz, r: s.r + 5, size: 0, ice: 1 });
  } else if (K === 'ship') {
    put('ship', { x: s.x, y: W.sample(s.x, s.zz).h - 0.7, z: s.zz, ry: s.heading + 0.7 * s.side, rz: 0.17, rx: -0.05, s: 1 });
    const h = s.heading + 0.7 * s.side; for (let u = -12; u <= 12; u += 2) hit({ x: s.x + Math.sin(h) * u, z: s.zz + Math.cos(h) * u, y: s.base - 3, r: 3.1 - Math.abs(u) * 0.1, h: 9 });
  } else if (K === 'hut') {
    const y = Y(s.x, s.zz); put('hut', { x: s.x, y, z: s.zz, ry: s.turn, s: 1, tint: 1 }); hit({ x: s.x, z: s.zz, y: y - 1, r: 1.6, h: 5 });
    out.vapor.push({ x: s.x + 0.5, y: y + 3.3, z: s.zz, size: 0.5, rise: 6, kind: 0 }); out.glows.push({ x: s.x + Math.sin(s.turn) * 1.9, y: y + 1, z: s.zz + Math.cos(s.turn) * 1.9, r: 6, size: 1.2 });
  } else if (K === 'tower') {
    const y = Y(s.x, s.zz); put('tower', { x: s.x, y, z: s.zz, ry: face(Math.sign(s.o)), s: s.size || 1 }); const k = 1.7 * (s.size || 1);
    for (const a of [-k, k]) for (const b of [-k, k]) hit({ x: s.x + a, z: s.zz + b, y: y - 1, r: 0.35, h: 12 });
    out.glows.push({ x: s.x, y: y + 9.6 * (s.size || 1), z: s.zz, r: 0, size: 3 });
  } else if (K === 'flags') {
    const y = Math.max(...[-8.5, 8.5].map((v) => Y(...at(0, v)))); put('flags', { x: s.x, y, z: s.zz, ry: s.heading, s: 1 });
    for (const v of [8.5, -8.5]) post(0, v, 0.2, y - 3, 8);
  } else if (K === 'cairn' || K === 'snowman') {
    const y = Y(s.x, s.zz); put(K, { x: s.x, y: y - 0.1, z: s.zz, ry: face(Math.sign(s.o)), s: 1 }); hit({ x: s.x, z: s.zz, y: y - 1, r: K === 'cairn' ? 0.9 : 0.6, h: 3 });
  }
}
