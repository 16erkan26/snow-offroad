import test from 'node:test';
import assert from 'node:assert/strict';
import { WORLD, PHYSICS, VEHICLE, SNOW } from '../src/config.js';
import { Heightfield } from '../src/terrain/Heightfield.js';
import { World } from '../src/world/World.js';
import { buildSlab } from '../src/world/Slab.js';
import { region, typeOf, REGION } from '../src/world/regions.js';
import { trailFrame, trailX, trailOffset, routeLength } from '../src/world/path.js';
import { SnowField } from '../src/physics/SnowField.js';
import { PhysicsRunner, S } from '../src/physics/PhysicsRunner.js';
import { Fauna, packAt } from '../src/world/Fauna.js';
import { Weather } from '../src/world/Weather.js';
import { CLOCK } from '../src/world/atmosphere.js';
import { snowType } from '../src/world/noise.js';
import { roadFrame, roadOffset } from '../src/world/roads.js';
import { PlowSim } from '../src/world/Living.js';
import { CabinState } from '../src/vehicle/CabinState.js';
import { findAnchor } from '../src/vehicle/WinchView.js';
import { Colliders } from '../src/physics/Colliders.js';

// Test zemini: düz ya da eğimli, sonsuz. depth 0: sert zemin
const field = (depth, h = () => 0) => new SnowField(new Heightfield({ sample: (x, z, o) => { o.h = h(x, z); o.ice = 0; o.snow = depth / SNOW.depth; } }), { trail: false });
const flat = (depth = 0) => field(depth);
const mk = (g, col) => { const r = new PhysicsRunner(PHYSICS, VEHICLE, g, col); r.place(0, 0, 0); return r; };
const run = (r, s, c, cb) => { for (let i = 0; i < s * 60; i++) { r.advance(1 / 60, { steer: 0, throttle: 0, brake: 0, ...c }); r.stampSnow(); cb?.(r); } return r.vehicle; };

test('duruşta: tekerlekler zeminde, gövde sabit, yük = ağırlık', () => {
  const r = mk(flat()), v = run(r, 3, {});
  const load = v.wheels.reduce((a, w) => a + w.load, 0);
  assert.ok(Math.abs(load - VEHICLE.mass * 9.81) < 60, 'yük ' + load);
  assert.ok(v.wheels.every((w) => w.contact));
  assert.ok(Math.hypot(v.body.v.x, v.body.v.y, v.body.v.z) < 0.01);
  assert.ok(Math.abs(v.body.p.y - VEHICLE.com.y) < 0.03, 'y ' + v.body.p.y);
});

test('hızlanma, azami hız, fren mesafesi, geri vites', () => {
  const r = mk(flat());
  let v = run(r, 4, { throttle: 1 });
  console.log('  4 sn sonra', (v.speed * 3.6).toFixed(1), 'km/s');
  assert.ok(v.speed > 11 && v.body.p.z > 15);
  v = run(r, 9, { throttle: 1 });
  console.log('  13 sn sonra', (v.speed * 3.6).toFixed(1), 'km/s');
  assert.ok(v.speed > 22 && v.speed < 28);
  const z0 = v.body.p.z, s0 = v.speed;
  let t = 0; while (v.speed > 0.5 && t < 10) { run(r, 0.1, { brake: 1 }); t += 0.1; }
  console.log('  fren', (s0 * 3.6).toFixed(0), '-> 0:', (v.body.p.z - z0).toFixed(1), 'm', t.toFixed(1), 'sn');
  assert.ok(t > 2.5 && t < 5);
  v = run(r, 3, { brake: 1 });
  assert.equal(v.gear, -1); assert.ok(v.speed < -3);
  v = run(r, 3, { throttle: 1 });
  assert.equal(v.gear, 1); assert.ok(v.speed > 2);
});

test('direksiyon: sağ sağa, sol sola; devrilmez', () => {
  for (const s of [1, -1]) {
    const r = mk(flat());
    run(r, 2, { throttle: 0.6 });
    let minUp = 1;
    const v = run(r, 2, { throttle: 0.4, steer: s }, (q) => { minUp = Math.min(minUp, q.vehicle.upY); });
    assert.ok(Math.sign(v.body.p.x) === -s, 'x ' + v.body.p.x); // aracın sağı -X
    assert.ok(minUp > 0.95, 'yalpa ' + minUp);
    const f = v.wheels; // iç tekerlek daha fazla kırılır
    assert.ok(s > 0 ? Math.abs(f[1].angle) > Math.abs(f[0].angle) : Math.abs(f[0].angle) > Math.abs(f[1].angle));
  }
  const r = mk(flat()); run(r, 12, { throttle: 1 });
  let minUp = 1; run(r, 4, { throttle: 1, steer: 1 }, (q) => { minUp = Math.min(minUp, q.vehicle.upY); });
  assert.ok(minUp > 0.93, 'yüksek hızda yalpa ' + minUp);
});

const world = new World(WORLD.seed);
/** Gerçek dünya: arazi penceresi + yol boyu dilimlerin engelleri; oyundaki gibi akarak yenilenir. */
function trip(worst) {
  const col = new Colliders(), hf = new Heightfield(world), g = new SnowField(hf, { world, type: snowType }), slabs = new Set();
  if (worst) g.setWeather(1e6, { snow: 1, storm: 1, gust: 1 }, 1, 0);
  const r = new PhysicsRunner(PHYSICS, VEHICLE, g, col);
  const around = (z) => {
    const c = Math.floor(z / 128);
    for (let i = c - 2; i <= c + 2; i++) if (!slabs.has(i)) { slabs.add(i); const q = buildSlab(world, i, 1, col); while (!q.next().done); }
    for (const i of slabs) if (Math.abs(i - c) > 3) { slabs.delete(i); col.remove(i); }
  };
  return { r, g, hf, col, slabs, around, put(z, o = 0, turn = 0) { const f = trailFrame(z), x = f.x + f.lx * o; around(z); r.place(x, z + f.lz * o, f.heading + turn); } };
}

test('dünya: sınırsız, tekrar üretilebilir, arka arkaya aynı tür bölge yok', () => {
  const other = new World(WORLD.seed), names = new Set();
  for (let k = -300; k < 300; k++) { assert.notEqual(typeOf(k), typeOf(k + 1), 'bölge ' + k); names.add(region(k).name); }
  for (const z of [0, 5000, -7000, 98765, 1.2e6]) { const x = trailX(z) + 30, a = { ...world.sample(x, z, {}) }, b = other.sample(x, z, {}); assert.ok(Number.isFinite(a.h) && a.h === b.h); }
  console.log('  farklı bölge adı', names.size, '· 100 km yol', (routeLength(98000) / 1000).toFixed(1), 'km');
  assert.ok(names.size >= 50 && routeLength(1000) > 1000);
});

test('yol: her yerde sürülebilir eğimde, kesintisiz; iki yanı kapalı', () => {
  let max = 0, at = 0;
  for (let z = -3000; z < 60000; z += 4) { const g = Math.abs(world.trailY(z + 4) - world.trailY(z)) / 4; if (g > max) { max = g; at = z; } }
  console.log('  en dik yol %' + (max * 100).toFixed(0), 'z', at);
  assert.ok(max < 0.42);
  for (let z = 0; z < 22000; z += 2) {
    const onDeck = world.near(z).some((s) => s.deck && Math.abs(z - s.z) < s.half + 1);
    if (!onDeck) assert.ok(Math.abs(world.sample(trailX(z), z, {}).h - world.trailY(z)) < 1, 'kopuk yol ' + z);
  }
  for (let z = 100; z < 12000; z += 500) for (const s of [1, -1]) assert.ok(world.sample(trailX(z) + s * 720, z, {}).h > world.trailY(z) + 40);
});

test('yol üstünde engel yok (22 km)', () => {
  const col = new Colliders();
  for (let i = 0; i < 172; i++) { const q = buildSlab(world, i, 1, col); while (!q.next().done); }
  let bad = 0, near = [];
  for (const g of col.groups.values()) for (const l of g.map.values()) for (const c of l) {
    if (c.z < 0) continue;
    const o = Math.abs(trailOffset(c.x, c.z)) - c.r, y = world.trailY(c.z);
    if (o < 2.35 && c.y < y + 2.4) { bad++; near.push(Math.round(c.z)); }
  }
  console.log('  engel sayısı', col.count, 'yola taşan', bad, near.slice(0, 5).join());
  assert.equal(bad, 0);
});

test('akış: parça parça üretilen arazi, tek seferde üretilenle aynı', () => {
  const a = new Heightfield(world), b = new Heightfield(world);
  a.focus(0, 0); let z = 0, n = 0;
  for (; z < 1500; z += 1) { while (a.stream(0, z, 0, z + 90, 0) && n++ % 9); }
  b.focus(0, z); assert.equal(a.cz, b.cz);
  for (let i = 0; i < 4000; i++) { const x = (Math.random() - 0.5) * 700, q = z + (Math.random() - 0.5) * 700; assert.equal(a.heightAt(x, q), b.heightAt(x, q)); assert.ok(Math.abs(a.heightAt(x, q) - world.gridY(x, q)) < 0.02); }
  assert.ok(a.ready.size < 40);
});

test('derin kar: durunca kar tekerleğin biraz üstünde, hızda da tekerleği örter', () => {
  const r = mk(flat(SNOW.depth)), v = run(r, 2, {});
  const top = () => { const w = v.wheels[0]; return v.ground.heightAt(w.point.x, w.point.z) - w.point.y; };
  console.log('  duruşta kar yüksekliği', top().toFixed(2), 'm (tekerlek çapı 0.84)');
  assert.ok(top() > 0.86 && top() < 0.98);
  run(r, 12, { throttle: 1 });
  console.log('  hızda', top().toFixed(2), 'm,', (v.speed * 3.6).toFixed(0), 'km/s');
  assert.ok(top() > 0.7 && v.speed > 12);
});

test('kar izi: kalıcı, yanlarda set var, açılmış yolda direnç düşer', () => {
  const g = flat(SNOW.depth), r = mk(g);
  run(r, 9, { throttle: 1 });
  const z = r.vehicle.body.p.z; assert.ok(z > 70, 'z ' + z);
  g.focus(0, 0);
  const wheel = g.offsetAt(0.8, 20), mid = g.offsetAt(0, 20);
  let berm = 0; for (let x = 0.9; x < 1.7; x += 0.1) berm = Math.max(berm, g.offsetAt(x, 20));
  console.log('  tekerlek izi', wheel.toFixed(2), ' orta', mid.toFixed(2), ' yan set +' + berm.toFixed(2));
  assert.ok(wheel < -0.65 && mid < -0.2 && mid > wheel + 0.2 && berm > 0.04);
  const v1 = r.vehicle.speed;
  r.place(0, 0, 0); run(r, 5, { throttle: 1 }); // aynı izden tekrar
  const second = r.vehicle.speed, f = mk(flat(SNOW.depth)); run(f, 5, { throttle: 1 });
  console.log('  5 sn: taze kar', (f.vehicle.speed * 3.6).toFixed(0), '/ açılmış iz', (second * 3.6).toFixed(0), 'km/s');
  assert.ok(second > f.vehicle.speed * 1.08 && v1 > 0);
});

test('buz: karsız ve kaygan; köprü tabliyesi üstte, dere altta', () => {
  const t = trip(), k = [...Array(10).keys()].find((i) => typeOf(i) === 'gol'), L = world.regionSites(k).find((s) => s.kind === 'cross');
  t.put(L.z, 0); const x = L.x + L.lx * 30, z = L.zz + L.lz * 30, o = t.g.surfaceAt(x, z, {});
  assert.ok(o.friction < 0.25 && t.g.depthAt(x, z) < 0.01);
  for (const kind of ['stream', 'chasm']) {
    const s = world.regionSites(kind === 'chasm' ? 1 : 0).find((q) => q.kind === kind); t.put(s.z);
    const b = t.r.vehicle.body.p;
    assert.ok(Math.abs(b.y - s.deck.y(0) - VEHICLE.com.y) < 0.12, kind + ' tabliyede ' + (b.y - s.deck.y(0)));
    assert.ok(t.hf.heightAt(s.x, s.zz) < s.deck.y(0) - 1.5, 'altı boş');
    t.g.refY = s.water + 1; assert.ok(t.g.contactHeight(s.x, s.zz, 0) < s.deck.y(0) - 1.5, 'köprü altından geçilir');
  }
});

for (const worst of [false, true]) test(`otomatik sürüş${worst ? ' (gece, tipi, en sert rüzgâr)' : ''}: 12 km, on bölge, bütün köprü ve tüneller`, () => {
  const t = trip(worst), { r } = t; t.put(26);
  let air = 0, frames = 0, off = 0, minUp = 1, vmax = 0, slow = 0, tiles = 0, cols = 0, upAt = 0; const seen = new Set();
  while (r.vehicle.body.p.z < 12000) {
    const v = r.vehicle, b = v.body.p, f = trailFrame(b.z + 11);
    let d = Math.atan2(f.x - b.x, f.z - b.z) - v.heading(); d = Math.atan2(Math.sin(d), Math.cos(d));
    r.advance(1 / 60, { steer: Math.max(-1, Math.min(1, -d * 2.5)), throttle: v.speed < 15 ? 1 : 0, brake: 0 }); r.stampSnow();
    if (frames % 30 === 0) { t.around(b.z); seen.add(typeOf(Math.floor(b.z / REGION))); }
    t.hf.stream(b.x, b.z, b.x + v.body.v.x * 7, b.z + v.body.v.z * 7, 0);
    frames++; vmax = Math.max(vmax, v.speed); if (v.upY < minUp) { minUp = v.upY; upAt = b.z; } off = Math.max(off, Math.abs(trailOffset(b.x, b.z)));
    slow = v.speed < 1 && frames > 300 ? slow + 1 : 0; tiles = Math.max(tiles, t.hf.ready.size); cols = Math.max(cols, t.col.count);
    if (v.wheels.every((w) => !w.contact)) air++;
    assert.ok(Number.isFinite(b.y) && slow < 180, `takıldı z=${b.z.toFixed(0)} o=${trailOffset(b.x, b.z).toFixed(1)}`);
    assert.ok(b.y > world.trailY(b.z) - 3.2, 'yolun altına düştü z=' + b.z.toFixed(0));
  }
  console.log(`  ${(frames / 3600).toFixed(1)} dk, vmax ${(vmax * 3.6).toFixed(0)} km/s, havada %${((air / frames) * 100).toFixed(2)}, sapma ${off.toFixed(1)} m, minUp ${minUp.toFixed(2)} (z ${upAt.toFixed(0)}), bekleyen karo ${tiles}, engel ${cols}, iz karosu ${t.g.store.size}`);
  assert.equal(seen.size, 10); assert.ok(air / frames < 0.05 && off < 5 && minUp > 0.75 && tiles < 40);
});

test('yamaçta park: kaymaz', () => {
  const r = mk(field(0, (x, z) => z * 0.25)), z = r.vehicle.body.p.z, v = run(r, 10, {});
  console.log('  10 sn kayma', (v.body.p.z - z).toFixed(3), 'm');
  assert.ok(Math.abs(v.body.p.z - z) < 0.15);
});

test('engele çarpınca durur, içinden geçmez', () => {
  const col = new Colliders(); col.add({ x: 0.2, y: -1, z: 40, r: 0.3, h: 8 });
  const r = mk(flat(), col); let maxZ = 0;
  const v = run(r, 8, { throttle: 1 }, (q) => { if (Math.abs(q.vehicle.body.p.x) < 0.9) maxZ = Math.max(maxZ, q.vehicle.body.p.z); });
  assert.ok(maxZ < 38.5, 'z ' + maxZ);
  assert.ok(Number.isFinite(v.body.p.y) && v.upY > 0.5);
});

test('zorlu rastgele sürüş: her bölgede yoldan çıkınca da patlamaz, koridordan taşmaz', () => {
  const t = trip(), { r } = t;
  let seed = 5; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let k = 0; k < 20; k++) {
    t.put((k % 10) * REGION + 150 + rnd() * 800, (rnd() - 0.5) * 60, rnd() * 6.28);
    let c = {};
    for (let i = 0; i < 60 * 25; i++) {
      if (i % 45 === 0) { c = { steer: Math.round(rnd() * 2 - 1), throttle: rnd() > 0.2 ? 1 : 0, brake: rnd() > 0.85 ? 1 : 0 }; t.around(r.vehicle.body.p.z); }
      r.advance(1 / 60, c); r.stampSnow();
      const b = r.vehicle.body; t.hf.stream(b.p.x, b.p.z, b.p.x, b.p.z, 0);
      assert.ok(Math.hypot(b.v.x, b.v.y, b.v.z) < 75 && b.p.y > t.hf.heightAt(b.p.x, b.p.z) - 2.4 && Math.abs(trailOffset(b.p.x, b.p.z)) < 434, `bölge ${k % 10} ${JSON.stringify(b.p)}`);
    }
  }
});

test('kare hızından bağımsız: 30 ve 120 FPS aynı sonuç', () => {
  const go = (fps) => { const r = mk(flat()); for (let i = 0; i < 6 * fps; i++) r.advance(1 / fps, { steer: i > 2 * fps ? 0.5 : 0, throttle: 1, brake: 0 }); return r.vehicle.body.p; };
  const a = go(30), b = go(120);
  assert.ok(Math.hypot(a.x - b.x, a.z - b.z) < 0.6, JSON.stringify([a, b]));
});

test('yaban hayatı: hep aynı yerde, yolun dışında; araca hiçbir hızda değmez', () => {
  const w = new World(WORLD.seed), kinds = new Set();
  for (let i = -20; i < 200; i++) {
    const p = packAt(w, i); assert.deepEqual(p, packAt(new World(WORLD.seed), i)); if (!p) continue;
    kinds.add(p.kind); for (const a of p.animals) assert.ok(Math.abs(trailOffset(a.x, a.z)) > 3.2, `${p.kind} ${i} yolda`);
  }
  assert.deepEqual([...kinds].sort(), ['geyik', 'kus', 'tilki']);
  let crossed = 0, flew = 0;
  for (const V of [3, 12, 24]) {
    const col = new Colliders(), f = new Fauna(w, col), made = new Set(), dt = 1 / 60;
    for (let z = 26; z < 3600;) {
      const s = Math.floor(z / 128); for (let i = Math.max(0, s - 2); i <= s + 3; i++) if (!made.has(i)) { made.add(i); for (const _ of buildSlab(w, i, 1, col)); }
      const t = trailFrame(z); f.update(dt, { x: t.x, z, h: t.heading, v: V });
      for (const p of f.packs.values()) if (p) for (const a of p.animals) {
        assert.ok(Number.isFinite(a.x + a.y + a.z + a.h));
        if (p.kind === 'kus') { if (a.mode === 'fly') flew++; continue; }
        const dx = a.x - t.x, dz = a.z - z, u = dx * Math.sin(t.heading) + dz * Math.cos(t.heading), q = dx * Math.cos(t.heading) - dz * Math.sin(t.heading);
        assert.ok(Math.abs(u) > 2.6 || Math.abs(q) > 1.2, `${p.kind} aracın içinde (hız ${V})`);
        const o = Math.sign(trailOffset(a.x, a.z)); if (a.o && a.o !== o) crossed++; a.o = o;
      }
      z += V * t.fz * dt;
    }
  }
  assert.ok(crossed > 0 && flew > 0);
});

test('hava: açık, kar ve tipi sırayla gelir, hiçbir zaman ani değişmez', () => {
  const w = new Weather(3), seen = new Set(); let max = 0, storm = 0, clear = 0;
  for (let i = 0; i < 60 * 900; i++) { const s = w.storm + w.snow; w.update(1 / 60); seen.add(w.mode); max = Math.max(max, Math.abs(w.storm + w.snow - s)); storm = Math.max(storm, w.storm); if (w.storm < 0.05) clear++; assert.ok(w.snow >= 0 && w.snow <= 1 && w.storm >= 0 && w.storm <= 1); }
  assert.deepEqual([...seen].sort(), ['acik', 'kar', 'tipi']);
  assert.ok(max < 0.0045 && storm === 1 && clear > 60 * 200, JSON.stringify({ max, storm, clear }));
});

test('yeniden yerleştirme: eski ve yeni konum arasına iz çizilmez', () => {
  const f = flat(0.7), r = mk(f), idle = { steer: 0, throttle: 0, brake: 0 };
  for (let i = 0; i < 30; i++) { r.advance(1 / 60, idle); r.stampSnow(); }
  r.place(4.5, 0, 0); r.advance(1 / 60, idle); r.stampSnow();
  assert.ok(f.offsetAt(0.8, VEHICLE.axleFront) < -0.3 && f.offsetAt(4.5 - 0.8, VEHICLE.axleFront) < -0.3); // iki yerde de iz var
  assert.equal(f.offsetAt(2.25, VEHICLE.axleFront), 0);
});

test('görsel saat başa sararken desenler sıçramaz', () => {
  const whole = (v) => Math.abs(v - Math.round(v)) < 1e-6;
  for (const k of [0.045 / 64, 0.02 / 64, 3 / 64, 5 / 64, 1 / 640]) assert.ok(whole(CLOCK * k), 'katsayı ' + k); // bulut gölgesi, şelale, kaplıca
});

test('kar türü: toz yavaşlatır ve batırır, sert kabuk kayar, açılmış yol en iyi tutar', () => {
  const go = (type, ice) => { const g = field(SNOW.depth); g.type = () => type; const r = mk(g), v = run(r, 6, { throttle: 1 }), top = v.speed, sink = v.sink; const z = v.body.p.z; let t = 0;
    while (v.speed > 0.5 && t < 20) { run(r, 0.1, { brake: 1 }); t += 0.1; } return { top, sink, stop: (v.body.p.z - z) / top ** 2 }; };
  const crust = go(0), powder = go(1);
  console.log(`  6 sn sonra: sert ${(crust.top * 3.6).toFixed(0)}, toz ${(powder.top * 3.6).toFixed(0)} km/s; batma ${crust.sink.toFixed(3)} / ${powder.sink.toFixed(3)}; fren (m/v²) ${crust.stop.toFixed(3)} / ${powder.stop.toFixed(3)}`);
  assert.ok(crust.top > powder.top * 1.05 && powder.sink > crust.sink + 0.03 && crust.stop > powder.stop * 1.1);
  const g = field(SNOW.depth), o = {}, mu = (virgin, w) => { g.virgin = virgin; Object.assign(g, { cover: 0, cold: 0, ...w }); return g.surfaceAt(0, 0, o).friction; };
  assert.ok(mu(0) > mu(1) && mu(0, { cover: 1 }) < mu(0) && mu(0, { cold: 1 }) < mu(0) && mu(0, { cover: 1, cold: 1 }) > 0.55);
});

test('kar türü: dünyada hem sert hem toz yamalar var, geçiş yumuşak', () => {
  let hard = 0, soft = 0, jump = 0; const n = 20000; for (let i = 0; i < n; i++) { const x = (i * 7.31) % 900, z = i * 3.7 - 9000, t = snowType(x, z); if (t < 0.25) hard++; if (t > 0.75) soft++; jump = Math.max(jump, Math.abs(snowType(x + 0.5, z) - t)); }
  console.log(`  sert %${(hard / n * 100).toFixed(0)}, toz %${(soft / n * 100).toFixed(0)}, yarım metrede en çok ${jump.toFixed(2)}`);
  assert.ok(hard / n > 0.12 && soft / n > 0.12 && jump < 0.3); assert.ok(Math.abs(snowType(100, 200) - snowType(100 + 1024, 200 - 2048)) < 1e-6);
});

test('tipi: örtü birikir ve yavaş kalkar, rüzgâr iter ama yolda tutulur, uzaktaki iz kapanır', () => {
  const g = field(SNOW.depth), storm = { snow: 1, storm: 1, gust: 1 }, clear = { snow: 0.12, storm: 0, gust: 0 };
  let last = 0; for (let i = 0; i < 600; i++) { g.setWeather(0.1, storm, 0, 0); assert.ok(g.cover - last < 0.01); last = g.cover; } assert.ok(g.cover > 0.95);
  for (let i = 0; i < 300; i++) g.setWeather(0.1, clear, 0, 0); assert.ok(g.cover > 0.5 && g.cover < 0.8);
  g.setWeather(0.1, storm, 0, 1); assert.equal(g.wind.x, 0); // tünelde rüzgâr yok
  const side = (w) => { const q = flat(); q.setWeather(1e6, w, 0, 0); const r = mk(q), v = run(r, 6, { throttle: 0.6 }); return v.body.p.x; };
  const dx = side(storm) - side(clear); console.log(`  tipide 6 sn'de yana kayma ${dx.toFixed(2)} m`); assert.ok(dx > 0.05 && dx < 2.5);
  const park = flat(); park.setWeather(1e6, storm, 0, 0); assert.ok(Math.abs(run(mk(park), 8, {}).body.p.x) < 0.05, 'park hâlinde sürüklenmez');
  const cut = (fall) => { const q = field(SNOW.depth), r = mk(q); run(r, 2, {}); const a = q.offsetAt(0, 0); q.focus(0, 400); q.fall += fall; q.focus(0, 0); return q.offsetAt(0, 0) / a; };
  assert.ok(cut(0) > 0.99, 'açık havada iz kalıcı'); assert.ok(cut(300) < 0.3, 'tipiden sonra iz kapanır');
});

test('yan yollar: köprü ve tünellere değmez, her yerde sürülebilir eğimde, bir şerit hep açık', () => {
  let n = 0, steep = 0; const places = new Set();
  for (let k = -20; k < 60; k++) {
    const R = region(k).road; if (!R) continue; n++; places.add(R.place);
    for (const s of world.regionSites(k)) if (!s.road && (s.deck || ['cross', 'tunnel'].includes(s.kind))) assert.ok(R.a > s.z + (s.half || s.along) || R.b < s.z - (s.half || s.along) || Math.abs(roadOffset(R, s.z)) > 40, `${k} ${s.kind}`);
    let p = null; for (let z = Math.ceil(R.a / 2) * 2; z < R.b; z += 2) { const f = roadFrame(R, z), h = world.sample(f.x, z, {}).h; if (p) steep = Math.max(steep, Math.abs(h - p.h) / Math.hypot(f.x - p.x, 2)); p = { h, x: f.x }; }
  }
  const col = new Colliders(); let bad = 0; for (let k = 0; k < 4; k++) { const R = region(k).road; if (!R) continue; for (let i = Math.floor(R.a / 128); i <= Math.floor(R.b / 128); i++) { const q = buildSlab(world, i, 1, col); while (!q.next().done); }
    for (const g of col.groups.values()) for (const l of g.map.values()) for (const c of l) { if (c.z < R.a + 40 || c.z > R.b - 40) continue; const o = world.sideOffset(c.x, c.z); if (Math.abs(o) - c.r < 2.2 && !world.regionSites(k).some((s) => s.kind === 'fallen' && s.road && Math.hypot(s.x - c.x, s.zz - c.z) < 12)) bad++; } }
  console.log(`  ${n} yan yol, en dik %${(steep * 100).toFixed(0)}, yolda engel ${bad}, yerler ${[...places]}`);
  assert.ok(n > 25 && steep < 0.45 && bad === 0); assert.deepEqual([...places].sort(), ['alpine', 'cave', 'lookout', 'ruins']);
});

test('otomatik sürüş: dört yan yol baştan sona geçilir', () => {
  const seen = new Set();
  for (let k = 0; k < 40 && seen.size < 4; k++) {
    const R = region(k).road; if (!R || seen.has(R.place)) continue; seen.add(R.place);
    const t = trip(), { r } = t, log = world.regionSites(k).find((s) => s.kind === 'fallen' && s.road); t.put(R.a - 10); let n = 0, off = 0, up = 1, slow = 0;
    while (r.vehicle.body.p.z < R.b + 6 && n < 60 * 240) {
      const v = r.vehicle, b = v.body.p, z = b.z + 9, f = roadFrame(R, z), w = -Math.sign(log.o) * 3.4 * Math.max(0, 1 - Math.max(0, Math.abs(z - log.z) - 9) / 14);
      let d = Math.atan2(f.x + f.lx * w - b.x, f.z + f.lz * w - b.z) - v.heading(); d = Math.atan2(Math.sin(d), Math.cos(d));
      r.advance(1 / 60, { steer: Math.max(-1, Math.min(1, -d * 2.5)), throttle: v.speed < 9 ? 1 : 0, brake: 0 }); r.stampSnow(); if (n % 30 === 0) t.around(b.z); t.hf.stream(b.x, b.z, b.x, b.z, 0);
      n++; up = Math.min(up, v.upY); off = Math.max(off, Math.abs(world.sideOffset(b.x, b.z)) % 1e9); if (n > 180 && Math.abs(v.speed) < 0.4) slow++;
    }
    console.log(`  ${R.place}: bölge ${k}, ${(n / 60).toFixed(0)} sn, sapma ${off.toFixed(1)} m, minUp ${up.toFixed(2)}, duraklama ${(slow / 60).toFixed(1)} sn`);
    assert.ok(n < 60 * 240 && off < 7 && up > 0.75 && slow < 120, R.place);
  }
  assert.equal(seen.size, 4);
});

test('vinç: derin karda gaza basmadan çeker, ağaca varınca durur, halat gevşekken itmez', () => {
  const col = new Colliders(); col.add({ x: 0, y: -1, z: 20, r: 0.4, h: 10 }); const r = mk(flat(SNOW.depth), col), v = r.vehicle, a = findAnchor(col, v, () => 0); assert.ok(a && !a.rear);
  v.winch = a; let vmax = 0; run(r, 20, {}, () => { vmax = Math.max(vmax, v.speed); }); console.log(`  ${v.body.p.z.toFixed(1)} m, en hızlı ${vmax.toFixed(2)} m/s`);
  assert.ok(v.winch === null && v.body.p.z > 12 && v.body.p.z < 17 && vmax < 2.2 && v.upY > 0.97); assert.equal(findAnchor(new Colliders(), v, () => 0), null);
  r.place(0, 30, 0); assert.ok(findAnchor(col, v, () => 0).rear, 'önde ağaç yoksa arkadaki');
});

test('küreme aracı: sağdan gelir, yolu tıkayana çarpmaz, karı açar, köprü olan yerde çıkmaz', () => {
  const t = trip(), sim = new PlowSim(world, t.g, t.col); let z = 0; for (let q = 100; q < 9000 && !z; q += 40) if (!sim.blocked(q - 175, q + 215)) z = q; assert.ok(z);
  const br = world.regionSites(1).find((s) => s.deck); assert.ok(!sim.spawn(br.z - 60, 1)); t.put(z); assert.ok(sim.spawn(z, 1)); let near = 99;
  const step = (o) => { const f = trailFrame(z); sim.update(1 / 60, { x: f.x + f.lx * o, z: z + f.lz * o, off: o, v: 0, dir: 1 }); t.g.focus(f.x, z); near = Math.min(near, sim.near ?? 99); };
  for (let i = 0; i < 60 * 40; i++) step(3.4); assert.ok(sim.on && sim.v === 0 && near > 7, 'önündeki aracı bekler ' + near); for (let i = 0; i < 60 * 60 && sim.on; i++) step(0);
  assert.ok(!sim.on && t.col.moving === null, 'geçip gider'); const f = trailFrame(z), D = (o) => t.g.offsetAt(f.x + f.lx * o, z + f.lz * o); console.log(`  bekleme uzaklığı ${near.toFixed(1)} m, açılan kar ${D(3.4).toFixed(2)} m`); assert.ok(D(3.4) < -0.5 && D(-3.4) > -0.1);
});

test('kabin: buğu soğukta artar, ısıtma açar; silecek kapalıyken kar birikir; far kapanır', () => {
  const c = new CabinState(), W = { night: 1, storm: 0, snowing: 1 }; for (let i = 0; i < 60 * 80; i++) c.update(1 / 60, W); assert.ok(c.fog > 0.8 && c.pile === 0);
  c.press(3); for (let i = 0; i < 60 * 11; i++) c.update(1 / 60, W); assert.equal(c.fog, 0); c.press(1); c.press(1); for (let i = 0; i < 60 * 30; i++) c.update(1 / 60, W); assert.ok(c.pile > 0.5);
  assert.ok(Math.abs(c.beam(0, false) - 0.7) < 1e-9); c.press(2); c.press(2); assert.ok(c.beam(1, true) > 4); c.press(2); assert.equal(c.beam(1, true), 0);
});
