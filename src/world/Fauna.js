// Yaban hayatı: geyik sürüleri, tilkiler, yol kenarındaki kuşlar. Yalnızca davranış; Three.js'e bağımlı değildir.
// Sürülerin yeri sıra numarasından türetilir (dünya gibi hep aynı). Araca hiçbir zaman çarpmazlar: önden kaçılırlar.
import { mulberry32, clamp, lerp, damp, len2 } from '../core/math.js';
import { trailFrame, trailOffset } from './path.js';
import { regionAt } from './regions.js';

export const SLOT = 280, RANGE = 2;               // sürü aralığı (m) ve çevrede tutulan aralık sayısı
const TAU = Math.PI * 2, wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
// Bölgeye göre olasılıklar: geyik, tilki, kuş (kalanı boş)
const ODDS = { orman: [0.5, 0.15, 0.25], derin: [0.6, 0.2, 0.15], koy: [0.15, 0.25, 0.5], gol: [0.3, 0.2, 0.4], gecit: [0.35, 0.15, 0.3], kaplica: [0.5, 0.1, 0.3], kaya: [0.3, 0.3, 0.25], ucurum: [0.3, 0.2, 0.3], buzul: [0, 0.45, 0.35], kanyon: [0, 0.4, 0.3] };
const FIRST = { 0: 'geyik', 1: 'kus', 2: 'tilki', 3: 'geyik' }; // ilk kilometrede hepsiyle karşılaşılır
export const KIND = {
  geyik: { walk: 0.9, run: 13, sink: 0.36, flee: 16, body: 1.2 },
  tilki: { walk: 1.1, run: 8.5, sink: 0.14, flee: 13, body: 0.75 },
  kus: { flee: 24 },
};

/** Aralık i'deki sürü ya da null. */
export function packAt(world, i) {
  const r = mulberry32(Math.imul(i ^ 0x3c6ef372, 2246822519) + world.seed), z0 = i * SLOT + 70 + r() * 150, odds = ODDS[regionAt(z0).type];
  let q = r(), kind = FIRST[i] || (q < odds[0] ? 'geyik' : (q -= odds[0]) < odds[1] ? 'tilki' : (q -= odds[1]) < odds[2] ? 'kus' : null);
  if (!kind) return null;
  for (let tries = 0; tries < 24; tries++) {
    const z = z0 + (r() - 0.5) * (70 + tries * 9), f = trailFrame(z), side = r() < 0.5 ? 1 : -1, d = kind === 'kus' ? 6 + r() * 4 : kind === 'tilki' ? 9 + r() * 6 : 11 + r() * 7, x = f.x + f.lx * side * d, zz = z + f.lz * side * d;
    if (world.near(z, 26).some((s) => ['chasm', 'tunnel', 'cross', 'stream', 'lake', 'pool', 'cabin', 'chapel', 'alpine', 'ruin', 'fallen', 'wreck'].includes(s.kind)) || Math.abs(world.sideOffset(x, zz)) < 9) continue;
    const y = world.gridY(x, zz); if (Math.abs(y - world.trailY(z)) > 7 || Math.abs(world.gridY(x + 4, zz) - y) > 2.4 || Math.abs(world.gridY(x, zz + 4) - y) > 2.4) continue;
    const n = kind === 'geyik' ? 3 + Math.floor(r() * 4) : kind === 'tilki' ? 1 + (r() < 0.3 ? 1 : 0) : 9 + Math.floor(r() * 8);
    return { i, kind, side, cross: kind === 'geyik' && (i === 3 || r() < 0.7), animals: Array.from({ length: n }, (_, k) => animal(world, kind, x, zz, k, r)) };
  }
  return null;
}
function animal(world, kind, x, z, k, r) {
  const a = r() * TAU, m = (kind === 'kus' ? 0.8 : 1.6) * Math.sqrt(k) * (0.8 + r() * 0.5), px = x + Math.sin(a) * m, pz = z + Math.cos(a) * m;
  return { x: px, z: pz, y: world.gridY(px, pz), hx: px, hz: pz, h: r() * TAU, v: 0, vy: 0, mode: 'graze', t: r() * 4, wait: r() * 0.55, phase: r() * TAU, gait: 0, down: 1, look: 0, size: kind === 'geyik' ? (k === 0 ? 1.12 : 0.82 + r() * 0.24) : 0.9 + r() * 0.2, male: k === 0, r: r() };
}

export class Fauna {
  constructor(world, colliders) { this.world = world; this.colliders = colliders; this.packs = new Map(); this.near = []; this.flap = 0; this.rnd = mulberry32(71); }

  /** car: {x, z, h (yön), v (hız)} */
  update(dt, car) {
    const c = Math.floor(car.z / SLOT);
    if (c !== this.c) {
      this.c = c;
      for (const i of [...this.packs.keys()]) if (Math.abs(i - c) > RANGE) this.packs.delete(i);
      for (let i = c - RANGE; i <= c + RANGE; i++) if (!this.packs.has(i)) this.packs.set(i, packAt(this.world, i));
    }
    this.flap = 0;
    if (dt > 0) for (const p of this.packs.values()) if (p) this._pack(p, dt, car);
  }

  _pack(p, dt, car) {
    const K = KIND[p.kind]; let near = 1e9;
    for (const a of p.animals) if (a.mode !== 'gone') near = Math.min(near, len2(a.x - car.x, a.z - car.z));
    if (near > 330) return;
    // Hızlı araç daha uzaktan ürkütür; yavaş yaklaşan daha çok sokulabilir
    const v = Math.abs(car.v), scare = near < K.flee * (0.45 + Math.min(1.1, v / 11)) || near < 9 || (this.horn && near < 75), across = p.cross && !p.fled && near < 32 + v * 2 && near > 24 && v > 3;
    if ((scare || across) && !p.fled) {
      p.fled = true; const d = across ? -p.side : p.side;
      for (const a of p.animals) { a.mode = p.kind === 'kus' ? 'fly' : 'startle'; a.t = 0; a.rt = 0; a.dir = d; a.along = p.kind === 'geyik' && !across ? 3.5 + a.r * 2 : 0; }
    }
    if (p.fled && near > 95 && p.kind !== 'kus') { p.fled = false; p.cross = false; p.side = Math.sign(trailOffset(p.animals[0].x, p.animals[0].z)) || 1; for (const a of p.animals) { a.mode = 'graze'; a.hx = a.x; a.hz = a.z; a.t = 1 + a.r * 3; } }
    for (const a of p.animals) if (p.kind === 'kus') this._bird(a, dt, car); else this._walker(a, dt, car, K, near);
  }

  _walker(a, dt, car, K, near) {
    a.t += dt; let goal = 0, down = 0, look = 0; const dx = a.x - car.x, dz = a.z - car.z, d = len2(dx, dz);
    if (a.mode === 'startle' && a.t > a.wait) { a.mode = 'run'; a.t = 9; }
    if (a.mode === 'run') {
      a.rt += dt;
      goal = K.run * (0.9 + a.r * 0.2);
      if (a.t > 9.22) { a.t = 9; a.h2 = this._escape(a, car, d); }
      if (a.h2 === undefined) a.h2 = this._escape(a, car, d);
      a.h += clamp(wrap(a.h2 - a.h), -5 * dt, 5 * dt);
    } else if (near < 62 || a.mode === 'startle') { // başını kaldırıp araca bakar
      look = clamp(wrap(Math.atan2(-dx, -dz) - a.h), -1.3, 1.3);
    } else {
      a.h2 = undefined;
      const cyc = (a.t + a.r * 9) % 11; // otlar, arada birkaç adım yürür
      if (cyc < 3) { goal = K.walk; const home = len2(a.x - a.hx, a.z - a.hz) > 6 ? Math.atan2(a.hx - a.x, a.hz - a.z) : a.h + Math.sin(a.t * 0.7 + a.r * 20) * 0.6; a.h += clamp(wrap(home - a.h), -dt, dt); } else if (cyc < 9.5) down = 1;
    }
    a.v += (goal - a.v) * damp(goal > a.v ? 3.2 : 2.2, dt); if (a.v < 0.02) a.v = 0;
    a.x += Math.sin(a.h) * a.v * dt; a.z += Math.cos(a.h) * a.v * dt;
    this._apart(a, car, K);
    a.gait = lerp(a.gait, clamp(a.v / K.run, 0, 1), damp(8, dt)); a.phase = (a.phase + dt * (a.v > 2.5 ? 2 + a.v * 1.05 : a.v * 4.2)) % (TAU * 1000);
    a.down = lerp(a.down, down, damp(3, dt)); a.look = lerp(a.look, look, damp(4, dt));
    a.y = lerp(a.y, this.world.gridY(a.x, a.z) - K.sink, damp(14, dt));
  }

  /** Aracın gövdesine ve ağaç gövdelerine girmez. */
  _apart(a, car, K) {
    const s = Math.sin(car.h), c = Math.cos(car.h), dx = a.x - car.x, dz = a.z - car.z, u = dx * s + dz * c, w = dx * c - dz * s, W = 1.5 + K.body, L = 2.9 + K.body;
    if (Math.abs(u) < L && Math.abs(w) < W) { const q = (w < 0 ? -W : W) - w; a.x += c * q; a.z -= s * q; }
    for (const o of this.colliders.query(a.x, a.z, (this._q ||= []))) { const ex = a.x - o.x, ez = a.z - o.z, e = len2(ex, ez), R = o.r + 0.45 * K.body; if (e < R && e > 1e-4 && (o.h || Math.abs(o.y - a.y) < R + 1)) { a.x += (ex / e) * (R - e); a.z += (ez / e) * (R - e); } }
  }

  /** Kaçış yönü: yolun dışına ve araçtan öteye; sarp yer ve uçurum varsa en yakın geçilebilir yön. */
  _escape(a, car, d) {
    const f = trailFrame(a.z), side = a.dir;
    const s = Math.sin(car.h), c = Math.cos(car.h), dx = a.x - car.x, dz = a.z - car.z, ahead = dx * s + dz * c, lat = dx * c - dz * s;
    let x = f.lx * side, z = f.lz * side;
    if (a.rt < a.along) { const near = Math.abs(lat) < 10 ? 0.75 : 0.3; x = x * near + s * 1.5; z = z * near + c * 1.5; } // bir süre aracın yanında koşar, sonra uzaklaşır
    x += (dx / (d + 0.1)) * 0.55; z += (dz / (d + 0.1)) * 0.55;
    if (ahead > -3 && ahead < 8 + Math.abs(car.v) * 1.1 && Math.abs(lat) < 6) { const q = lat < 0 ? -1 : 1; x = c * q + s * 0.25; z = -s * q + c * 0.25; } // tam önündeyse yana sıçrar
    const base = Math.atan2(x, z), y = this.world.gridY(a.x, a.z); let best = base, bs = 1e9;
    for (const e of [0, 0.5, -0.5, 1, -1, 1.6, -1.6, 2.2, -2.2]) {
      const h = base + e; let g = 0; for (const m of [4, 9]) g = Math.max(g, Math.abs(this.world.gridY(a.x + Math.sin(h) * m, a.z + Math.cos(h) * m) - y) / m);
      const cost = Math.abs(e) * 0.4 + Math.max(0, g - 0.45) * 8; if (cost < bs) { bs = cost; best = h; }
      if (cost === 0) break;
    }
    return best;
  }

  _bird(a, dt, car) {
    if (a.mode === 'gone') return;
    a.t += dt;
    if (a.mode === 'graze') { a.gait = 0; a.phase += dt; a.down = Math.sin(a.t * 2.3 + a.r * 40) > 0.35 ? 1 : 0; if (Math.sin(a.t * 0.9 + a.r * 70) > 0.96) a.h += dt * 4; return; }
    if (a.t < a.wait) return;
    // Aracın önünden, yolun üstünden süzülür
    if (a.gait === 0) { a.gait = 1; a.v = 4; a.vy = 4 + a.r * 1.5; a.h = Math.atan2(a.x - car.x, a.z - car.z) - Math.sign((a.x - car.x) * Math.cos(car.h) - (a.z - car.z) * Math.sin(car.h)) * 0.35 + (this.rnd() - 0.5) * 0.6; a.turn = (this.rnd() - 0.5) * 0.12; }
    const t = a.t - a.wait; if (t < 1.6) this.flap++;
    a.v = lerp(a.v, 17, damp(1.4, dt)); a.vy = lerp(a.vy, 1.5, damp(0.9, dt)); a.h += a.turn * dt;
    a.x += Math.sin(a.h) * a.v * dt; a.z += Math.cos(a.h) * a.v * dt; a.y += a.vy * dt; a.phase += dt * (15 + a.r * 4);
    const g = this.world.gridY(a.x, a.z); if (a.y < g + 5 && t > 1) a.y += (g + 5 - a.y) * damp(3, dt);
    if (t > 16) a.mode = 'gone';
  }
}
