// Yolculuk planı: her 1100 metrede yeni bir bölge. Bölgenin arazi ayarları, adı ve içindeki
// yerler (köprü, şelale, göl, köy...) yalnızca sıra numarasından türetilir; dünya her
// açılışta aynıdır ve hiç bitmez. Three.js'e bağımlı değildir.
import { mulberry32, smoothstep } from '../core/math.js';
import { straightest, trailFrame } from './path.js';
import { planRoad, roadSites } from './roads.js';

export const REGION = 1100;

// floor: vadi tabanının yarı genişliği; wallL/wallR: sol/sağ yamaç yüksekliği; wallW: yamaç genişliği
export const TYPES = {
  orman: { floor: 210, wallW: 240, wallL: 85, wallR: 60, hill: 15, pillow: 1, trees: 0.55, big: 1, rocks: 0.5, elev: 0, snow: 1, fog: 1,
    names: ['Çam Vadisi', 'Kardelen Vadisi', 'Sessiz Vadi', 'Akçam Vadisi', 'Geyik Vadisi'] },
  ucurum: { floor: 190, wallW: 200, wallL: 70, wallR: 50, hill: 9, pillow: 0.9, trees: 0.45, big: 1, rocks: 0.7, elev: 12, snow: 1, fog: 1,
    names: ['Şelale Uçurumu', 'Yankı Uçurumu', 'Gümüş Şelale', 'Kartal Boğazı', 'Derin Boğaz'] },
  koy: { floor: 240, wallW: 240, wallL: 80, wallR: 60, hill: 6, pillow: 0.7, trees: 0.3, big: 1, rocks: 0.2, elev: 0, snow: 0.8, fog: 1,
    names: ['Fenerli Köy', 'Karlıca Köyü', 'Ocakbaşı Köyü', 'Beyazdere Köyü', 'Tütenbaca Köyü'] },
  buzul: { floor: 80, wallW: 130, wallL: 75, wallR: 55, hill: 7, pillow: 0.8, trees: 0.03, big: 1, rocks: 0.15, elev: 18, snow: 1.2, fog: 1.15,
    names: ['Mavi Buzul', 'Kristal Buzul', 'Buz Dişleri', 'Cam Buzulu', 'Safir Buzulu'] },
  kanyon: { floor: 25, wallW: 13, wallL: 48, wallR: 40, hill: 7, pillow: 0.6, trees: 0.35, big: 0.9, rocks: 0.5, elev: -6, snow: 0.7, fog: 1.1,
    names: ['Buz Şelalesi Kanyonu', 'Kurt Kanyonu', 'Fısıltı Kanyonu', 'Taş Koridor', 'Mavi Kanyon'] },
  derin: { floor: 230, wallW: 220, wallL: 70, wallR: 60, hill: 11, pillow: 1.1, trees: 1, big: 1.45, rocks: 0.3, elev: 0, snow: 0.8, fog: 1.3,
    names: ['Ulu Orman', 'Masal Ormanı', 'Baykuş Ormanı', 'Dev Çamlar', 'Gölge Orman'] },
  gol: { floor: 310, wallW: 260, wallL: 90, wallR: 70, hill: 4, pillow: 0.6, trees: 0.22, big: 1, rocks: 0.25, elev: -10, snow: 0.9, fog: 0.95,
    names: ['Ayna Gölü', 'Turna Gölü', 'Kayıp Gemi Gölü', 'Donuk Göl', 'Yıldız Gölü'] },
  gecit: { floor: 34, wallW: 190, wallL: 105, wallR: -62, hill: 8, pillow: 0.8, trees: 0.16, big: 0.9, rocks: 0.6, elev: 52, snow: 1.6, fog: 1.1,
    names: ['Rüzgâr Geçidi', 'Bulut Geçidi', 'Kartal Geçidi', 'Zirve Yolu', 'Kervan Geçidi'] },
  kaplica: { floor: 200, wallW: 220, wallL: 80, wallR: 60, hill: 6, pillow: 0.9, trees: 0.28, big: 1, rocks: 0.6, elev: 4, snow: 0.8, fog: 1.15,
    names: ['Buharlı Pınarlar', 'Turkuaz Kaplıca', 'Sıcak Göller', 'Sisli Pınar', 'Ilıca Düzü'] },
  kaya: { floor: 170, wallW: 200, wallL: 70, wallR: 60, hill: 11, pillow: 0.8, trees: 0.16, big: 0.95, rocks: 1, elev: 8, snow: 1, fog: 1,
    names: ['Taş Devler', 'Kemerli Kayalar', 'Peri Kuleleri', 'Kızıl Kayalar', 'Nöbetçi Kayalar'] },
};
const ORDER = ['orman', 'ucurum', 'koy', 'buzul', 'kanyon', 'derin', 'gol', 'gecit', 'kaplica', 'kaya'];

const rndOf = (k, salt = 0) => mulberry32(Math.imul(k ^ 0x5bd1e995, 2654435761) + salt * 7919);

/** Her on bölgede bir karılan sıra; aynı tür arka arkaya gelmez. */
const bags = new Map();
function shuffled(b) {
  if (b === 0) return [...ORDER];
  const r = rndOf(b, 3), a = [...ORDER];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  if (b === -1 && a[9] === ORDER[0]) [a[9], a[4]] = [a[4], a[9]];
  return a;
}
function bag(b) {
  if (bags.has(b)) return bags.get(b);
  const a = shuffled(b);
  if (a[0] === shuffled(b - 1)[9]) [a[0], a[5]] = [a[5], a[0]]; // son öğe değişmez: komşu torba etkilenmez
  if (bags.size > 50) bags.clear();
  bags.set(b, a);
  return a;
}
export function typeOf(k) { const b = Math.floor(k / 10); return bag(b)[k - b * 10]; }

const cache = new Map();
/**
 * Bölge k: {k, type, t (ayarlar), name, z0, sites[]}
 * Yer türleri: stream (dere+köprü), chasm (uçurum+asma köprü+akan şelale), lake (kıyı gölü+buz şelalesi),
 * cross (içinden geçilen göl), fall (yamaçta buz şelalesi), cabin, tunnel, arch, pool, tower, ship ...
 */
export function region(k) {
  const hit = cache.get(k); if (hit) return hit;
  const type = typeOf(k), t = TYPES[type], r = rndOf(k), z0 = k * REGION, lap = Math.floor(k / 10);
  const name = t.names[((lap % 5) + 5) % 5], sites = [];
  const flip = k === 0 ? -1 : r() < 0.5 ? 1 : -1;
  const add = (kind, at, o = 0, x = {}) => { const s = { kind, z: z0 + at, o, k, seed: Math.floor(r() * 1e6), ...x }; sites.push(s); return s; };
  const bridge = (at, style) => add('stream', straightest(z0 + at) - z0, 0, { style, half: style === 'stone' ? 11 : 9, G: style === 'stone' ? 5.6 : 4.6, D: 3.1 });
  const lakeFall = (at, side, size = 1, extra = {}) => add('lake', at, side * (47 + 6 * size), { side, along: 44 * size, across: 25, fall: size > 1.2 ? 'big' : 'mid', H: size > 1.2 ? 17 : 11, half: 32, ...extra });
  const cabin = (at, o, turn = 0) => add('cabin', at, o, { turn });
  const J = (n) => (r() - 0.5) * n; // rastgele oynama

  if (type === 'orman') {
    cabin(k === 0 ? 215 : 190 + J(80), -flip * 27, 0.5); lakeFall(345, flip); bridge(545, 'stone');
    if (r() < 0.6) cabin(790 + J(60), flip * 30, -0.4);
    if (k !== 0 && r() < 0.6) lakeFall(860, -flip, 0.8);
  } else if (type === 'ucurum') {
    const G = 25 + r() * 7;
    add('chasm', straightest(z0 + 520, 170) - z0, 0, { G, D: 38, side: flip, half: G + 4 });
    cabin(215 + J(50), -flip * 25, 0.3); if (r() < 0.6) add('tower', 830 + J(60), flip * 24);
  } else if (type === 'koy') {
    bridge(300, 'stone');
    const n = 9 + Math.floor(r() * 4);
    for (let i = 0; i < n; i++) { const s = i & 1 ? 1 : -1; cabin(410 + (i * 420) / n + J(8), s * (19 + r() * 5 + (i % 3 === 2 ? 22 : 0)), J(0.9)); }
    add('chapel', 865, flip * 27); add('snowman', 470, 11.5 * flip); add('snowman', 640, -11 * flip);
  } else if (type === 'buzul') {
    add('tunnel', straightest(z0 + 380, 130) - z0, 0, { half: 24 }); lakeFall(640, flip, 1.3); add('tunnel', straightest(z0 + 900, 90) - z0, 0, { half: 16 });
  } else if (type === 'kanyon') {
    for (const [at, s, big] of [[180, 1, 0], [300, -1, 1], [395, 1, 0], [610, -1, 0], [720, 1, 1], [850, -1, 0], [930, 1, 0]]) if (k === 4 || r() < 0.8) add('fall', at + J(30), s, { side: s, fall: big ? 'big' : 'mid', H: big ? 17 : 11 });
    bridge(505, 'stone'); add('arch', 235, 0, { size: 1.25 }); add('arch', 800, 0, { size: 1.35 });
  } else if (type === 'derin') {
    bridge(330, 'wood'); bridge(790, 'wood'); cabin(560 + J(60), flip * 22, 0.2); add('log', 480 + J(60), 0); add('log', 930, 0);
  } else if (type === 'gol') {
    add('cross', 520, 0, { along: 285, across: 150 }); add('ship', 560 + J(60), flip * 52, { side: flip });
    for (let i = 0; i < 3; i++) add('hut', 370 + i * 95 + J(40), -flip * (20 + r() * 34), { turn: r() * 6 });
    cabin(960, flip * 25, 0.2);
  } else if (type === 'gecit') {
    add('tower', 330 + J(60), -20); add('cairn', 210, 9.5); add('flags', 470, 0); add('cairn', 610, -10); add('flags', 760, 0); add('fall', 560, 1, { side: 1, fall: 'mid', H: 11, o: 46 });
  } else if (type === 'kaplica') {
    for (let i = 0; i < 9; i++) { const s = i & 1 ? 1 : -1; if (i !== 5 && i !== 6) { const R = 5.5 + r() * 4; add('pool', 210 + i * 78 + J(26), s * (R + 8 + r() * 5), { r: R }); add('pool', 236 + i * 78 + J(12), s * (R + 24 + r() * 12), { r: 4 + r() * 5 }); } }
    bridge(640, 'wood'); cabin(880, -flip * 25);
  } else {
    add('arch', 220 + J(40), 0, { size: 1.15 }); add('arch', 420 + J(40), 0, { size: 1.4 }); bridge(600, 'stone'); add('arch', 800 + J(40), 0, { size: 1.25 });
  }
  // Yan yol ve yoldaki doğal engeller kendi rastgele dizilerini kullanır: önceki sürümlerin dünyası yerinde kalır
  const seed = Math.floor(r() * 1e6), r2 = rndOf(k, 11), road = planRoad(k, z0, type, t.floor, sites, r2);
  const more = (kind, z, o, x) => sites.push({ kind, z, o, k, seed: Math.floor(r2() * 1e6), ...x });
  if (road) roadSites(road, r2, more);
  if (k !== 0 && ['orman', 'derin', 'kaplica', 'kaya', 'ucurum'].includes(type)) { const side = r2() < 0.5 ? 1 : -1; for (let i = 0; i < 20; i++) { const z = z0 + 120 + r2() * 860; if (sites.every((s) => Math.abs(s.z - z) > (s.half || s.along || 0) + (s.road ? 45 : 32)) && !(road && (Math.abs(z - road.a) < 70 || Math.abs(z - road.b) < 70))) { more('fallen', z, side * 3.1, { side }); break; } } }
  const out = { k, type, t, name, z0, sites, road, seed };
  cache.set(k, out);
  if (cache.size > 60) cache.delete(cache.keys().next().value);
  return out;
}
/** Bölgede görülecek yerlerin kısa adları (yol günlüğü için). */
const SIGHTS = [[(s) => s.kind === 'ruin', 'terk edilmiş köy'], [(s) => s.kind === 'alpine', 'dağ kulübesi'], [(s) => s.kind === 'tower' && s.road, 'gözetleme kulesi'], [(s) => s.cave, 'buz mağarası'], [(s) => s.kind === 'chasm', 'şelale ve asma köprü'], [(s) => s.kind === 'tunnel' && !s.cave, 'buz tüneli'], [(s) => s.kind === 'chapel', 'köy meydanı'], [(s) => s.kind === 'ship', 'buzda kalmış gemi'], [(s) => s.kind === 'pool', 'sıcak pınarlar'], [(s) => s.kind === 'arch', 'taş kemerler'], [(s) => s.kind === 'fall' || s.kind === 'lake', 'buz şelalesi'], [(s) => s.kind === 'cross', 'donmuş göl'], [(s) => s.kind === 'flags', 'dua bayrakları'], [(s) => s.kind === 'log', 'devrik dev çamlar'], [(s) => s.kind === 'tower', 'gözetleme kulesi'], [(s) => s.style === 'stone', 'taş köprü'], [(s) => s.style === 'wood', 'ahşap köprü'], [(s) => s.kind === 'cabin', 'kulübe']];
export function sightsOf(k) { const S = region(k).sites; return SIGHTS.filter(([f]) => S.some(f)).slice(0, 3).map((q) => q[1]).join(', '); }
export const regionAt = (z) => region(Math.floor(z / REGION));

/** Sınırda yumuşak geçiş: [bölge a, bölge b, b'nin ağırlığı] */
export function blendAt(z, w = 110) {
  const k = Math.round(z / REGION), e = z - k * REGION;
  if (Math.abs(e) >= w) { const r = regionAt(z); return [r, r, 0]; }
  return [region(k - 1), region(k), smoothstep(-w, w, e)];
}

/** Zaman yol boyunca akar: gün batımı → kutup ışıklı gece → yeniden alacakaranlık. 0..1 */
export function nightAt(z) {
  const p = ((z % 9400) + 9400) % 9400;
  return smoothstep(4300, 5100, p) * (1 - smoothstep(7500, 8300, p));
}
export { trailFrame };
