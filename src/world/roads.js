// Yan yollar: ana yoldan ayrılıp bir keşif yerine uğrayan ve yeniden ana yola bağlanan döngüler.
// Yalnızca bölge planına bağlıdır; Three.js'e bağımlı değildir.
import { smoothstep, len2 } from '../core/math.js';
import { trailX, trailDX, trailFrame, trailDDX } from './path.js';

/** Bölge türüne göre yan yolun götürdüğü yer (ilki sığmazsa ya da başka turda ikincisi). */
export const PLACES = {
  orman: ['alpine', 'lookout'], ucurum: ['ruins', 'lookout'], koy: ['cave', 'alpine'], derin: ['lookout', 'ruins'], kaplica: ['alpine', 'cave'], kaya: ['cave', 'lookout'], gol: ['alpine', 'ruins'],
};
export const PLACE_NAME = { alpine: 'Dağ Kulübesi', lookout: 'Gözetleme Kulesi', ruins: 'Terk Edilmiş Köy', cave: 'Buz Mağarası' };

/** Yan yolun ana yola dik uzaklığı (+ sol). */
export function roadOffset(r, z) {
  if (z <= r.a || z >= r.b) return 0;
  return r.side * r.O * smoothstep(r.a, r.a + r.ramp, z) * (1 - smoothstep(r.b - r.ramp, r.b, z));
}
/** Yan yolun z satırındaki noktası ve yönü. */
export function roadFrame(r, z) {
  const X = (q) => trailX(q) + roadOffset(r, q) * len2(1, trailDX(q)), d = (X(z + 1) - X(z - 1)) / 2, c = 1 / len2(1, d);
  return { x: X(z), z, fx: d * c, fz: c, lx: c, lz: -d * c, heading: Math.atan2(d, 1) };
}

/** Bir yer, verilen noktanın önünü keser mi? m: ek pay. */
function blocks(s, x, z, m) {
  const dx = x - s.X, dz = z - s.Z, u = dx * s.f.fx + dz * s.f.fz, v = dx * s.f.lx + dz * s.f.lz, d = len2(dx, dz), a = Math.abs(u);
  switch (s.kind) {
    case 'stream': return a < s.G + 26 + m && Math.abs(v) < 345;
    case 'chasm': return Math.abs(u - 24 * Math.sign(v * s.side)) < s.G + 45 + m;
    case 'cross': return len2(u / (s.along + 45), v / (s.across + 45)) < 1;
    case 'tunnel': return a < s.half + 45 && Math.abs(v) < 90;
    case 'lake': return a < s.along + 16 + m && v * s.side > -s.across - 14 - m;
    case 'fall': return a < 48 && v * s.side > -10;
    case 'pool': return d < s.r + 10 + m;
    case 'ship': return d < 24; case 'arch': case 'log': return d < 24; case 'flags': return d < 14;
    case 'cabin': case 'chapel': case 'tower': return d < 19 + m; default: return d < 8;
  }
}

/** Bölgede engellere takılmayan bir döngü arar; yoksa null. */
export function planRoad(k, z0, type, floor, sites, r) {
  const want = PLACES[type]; if (!want) return null;
  const S = sites.map((s) => { const f = trailFrame(s.z); return { ...s, f, X: f.x + f.lx * s.o, Z: s.z + f.lz * s.o }; }), flip = r() < 0.5 ? 1 : -1, lap = Math.abs(Math.floor(k / 10)), first = want[lap % want.length];
  const ok = (road, z, extra) => { const o = roadOffset(road, z); if (Math.abs(o) < 3) return S.every((s) => !(s.half || s.along) || s.kind === 'lake' || s.kind === 'fall' || Math.abs(z - s.z) > (s.half || s.along) + 16); const f = roadFrame(road, z), x = f.x + f.lx * extra, q = z + f.lz * extra; for (const s of S) if (blocks(s, x, q, 0)) return false; return true; };
  for (const L of [600, 540, 480, 430]) for (let i = 0; i < 24; i++) for (const side of [flip, -flip]) for (const O of [88, 70, 56]) {
    const a = 50 + ((i * 7 + Math.floor(lap * 5)) % 24) * (1000 - L) / 23; if (O + 72 > floor) continue;
    const road = { a: z0 + a, b: z0 + a + L, side, O, ramp: L * 0.37, k }; let fine = true;
    for (let z = road.a - 12; fine && z < road.b + 12; z += 6) fine = ok(road, z, 0);
    const mid = (road.a + road.b) / 2, w = L * 0.1; if (fine) for (const e of [-30, 30]) for (let z = mid - w; fine && z <= mid + w; z += 12) fine = ok(road, z, e);
    if (!fine) continue;
    // Yerin merkezi: düzlüğün en az kıvrılan noktası
    let at = mid, m = 1e9; for (let z = mid - w * 0.7; z <= mid + w * 0.7; z += 4) { const c = Math.abs(trailDDX(z)); if (c < m) { m = c; at = z; } }
    road.place = first; road.at = at; road.rise = first === 'lookout' ? 17 : 0;
    return road;
  }
  return null;
}

/** Yan yolun yerleri: road işaretli; o, yan yola göre yan uzaklıktır. */
export function roadSites(road, r, add) {
  const z = road.at, R = { road }, s = road.side;
  if (road.place === 'alpine') { add('alpine', z, s * 17, R); add('snowman', z + 17, s * 10, R); }
  else if (road.place === 'lookout') add('tower', z, s * 11, { ...R, size: 1.3 });
  else if (road.place === 'cave') add('tunnel', z, 0, { ...R, half: 27, cave: true });
  else { for (let i = 0; i < 7; i++) { const e = i & 1 ? 1 : -1; add('ruin', z - 54 + i * 18 + r() * 4, e * (14 + r() * 4), { ...R, v: i % 3, turn: (r() - 0.5) * 0.9 }); } add('wreck', z + 8, -s * 7.5, { ...R, turn: 0.5 }); }
  // Yol ayrımları, bir devrik çam ve bir buzlu yokuş
  const e = road.ramp;
  add('fallen', road.a + e * 0.98, s * 0.9, { ...R, side: s });
  add('glaze', road.b - e * 0.62, 0, { ...R, half: 16, ice: 0.86 });
}
