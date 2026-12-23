// Uçtan uca tarayıcı testi: dist çıktısını gerçek oyun döngüsü ve gerçek girdi olaylarıyla dener.
// Kullanım: node tests/browser.mjs [desktop|phone|portrait] [surus|yeni|v12]   ikinci söz verilmezse hepsi; ikisi aynı anda koşabilir
//   (Playwright gerekir)
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const { chromium } = createRequire('/')('playwright');
const root = new URL('../', import.meta.url).pathname;
const V = readFileSync(root + 'src/config.js', 'utf8').match(/VERSION = '(v\d+)'/)[1];
const which = process.argv[2] || 'desktop', part = process.argv[3];
const view = { desktop: [960, 540, false], phone: [844, 390, true], portrait: [390, 844, true] }[which];

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await browser.newContext({ viewport: { width: view[0], height: view[1] }, hasTouch: view[2], isMobile: view[2] });
const page = await ctx.newPage(), errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => { if (m.type() === 'error' && !/ERR_FAILED/.test(m.text())) errors.push(m.text()); });
await page.route(/jsdelivr|unpkg/, (r) => r.fulfill({ body: readFileSync(root + 'node_modules/three/build/' + r.request().url().split('/').pop()), contentType: 'text/javascript', headers: { 'access-control-allow-origin': '*' } }));
await page.route(/fonts\.g/, (r) => r.abort());
if (which === 'phone') await page.addInitScript(() => { window.claude = { use: async (n) => (n === 'downloads' ? { save: async (r) => { window.__saved = [r.filename, r.data.size]; return { status: 'saved' }; } } : null) }; }); // Claude görüntüleyicisi gibi
await page.goto(`file://${root}dist/SNOW_OFFROAD_${V}.html?q=low`);
await page.waitForFunction(() => window.__game && !document.getElementById('go').disabled, null, { timeout: 60000 });

// Yazılımla çizim yavaş: testte çözünürlük küçük tutulur, akış aynıdır
const small = () => page.evaluate(() => { __game.quality.pixelRatio = () => 0.42; __game.resize(true); });
await small();

const st = () => page.evaluate(() => { const g = __game, v = g.physics.vehicle; return { speed: v.speed, x: v.body.p.x, z: v.body.p.z, head: v.heading(), steer: v.steer, gear: v.gear, blend: g.rig.blend, c: { ...g.input.controls }, contact: v.wheels.filter((w) => w.contact).length, calls: g.renderer.info.render.calls, tris: g.renderer.info.render.triangles, t: g.time }; });
const until = (fn, arg) => page.waitForFunction(fn, arg, { timeout: 40000, polling: 100 });
const ok = (m, c) => { assert.ok(c, m); console.log('  ✓', m); };
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

let press, release;
if (view[2]) {
  const cdp = await ctx.newCDPSession(page), pts = new Map();
  const send = (type) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: [...pts.values()] });
  const at = async (sel, id) => { const b = await page.locator(sel).boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2, id }; };
  const ids = { gas: 1, brake: 2, left: 3, right: 3 };
  press = async (k) => { const had = pts.has(ids[k]); pts.set(ids[k], await at(`[data-hold=${k}]`, ids[k])); await send(had ? 'touchMove' : 'touchStart'); };
  release = async (k) => { pts.delete(ids[k]); await send('touchEnd'); };
  await page.locator('#go').tap();
} else {
  const key = { gas: 'w', brake: 's', left: 'a', right: 'ArrowRight' };
  press = (k) => page.keyboard.down(key[k]); release = (k) => page.keyboard.up(key[k]);
  await page.locator('#go').click();
}
await until(() => __game.playing);
ok('Başla düğmesi oyunu açar', !(await page.evaluate(() => document.body.classList.contains('menu'))));
const a = await st();
ok('araç dört tekerleğiyle zeminde ve duruyor', a.contact === 4 && Math.abs(a.speed) < 0.1);

const tap = (s) => (view[2] ? page.locator(s).tap() : page.locator(s).click());
if (!part || part === 'surus') {
await until(() => __game.crank <= 0); ok('marş bitince motor çalışır', true);
await press('gas'); await until(() => __game.physics.vehicle.speed > 6);
const b = await st();
ok(`gaz: ${(b.speed * 3.6).toFixed(0)} km/s, ${Math.hypot(b.x - a.x, b.z - a.z).toFixed(1)} m yol`, Math.hypot(b.x - a.x, b.z - a.z) > 3);

await press('left'); await until(() => __game.physics.vehicle.steer < -0.5);
const h0 = (await st()).head; await until((h) => { const d = __game.physics.vehicle.heading() - h; return Math.atan2(Math.sin(d), Math.cos(d)) > 0.12; }, h0);
ok('gaz + sol aynı anda: araç sola döner', (await st()).c.throttle === 1);
if (!view[2]) await release('left');
await press('right'); await until(() => __game.physics.vehicle.steer > 0.5);
ok(view[2] ? 'parmak soldan sağa kayınca yön değişir' : 'sağ ok tuşu sağa döndürür', (await st()).c.steer === 1);
await release('right'); await release('gas'); await until(() => __game.input.controls.throttle === 0 && __game.input.controls.steer === 0);
ok('bırakınca kontroller sıfırlanır', true);

// Dönüşlerde yoldan çıkmış olabilir: geri giderken arkasında ağaç kalmasın diye frene yolda basılır
await page.evaluate(() => { __game.placeOnRoad(60); __game.rig.snap(); }); await press('gas'); await until(() => __game.physics.vehicle.speed > 5); await release('gas');
const c0 = (await st()).speed; await press('brake'); await until(() => Math.abs(__game.physics.vehicle.speed) < 0.6);
ok(`fren: ${(c0 * 3.6).toFixed(0)} km/s -> 0`, true);
await until(() => __game.physics.vehicle.speed < -1.5); ok('fren basılı kalınca geri vites', (await st()).gear === -1);
await release('brake');

await tap('#cam'); await until(() => __game.rig.blend === 1);
const inside = await page.evaluate(() => { const g = __game, p = g.suv.root.worldToLocal(g.camera.position.clone()); return p.toArray(); });
ok('birinci şahıs: kamera sürücü gözünde', Math.hypot(inside[0] - (view[1] > view[0] ? 0.23 : 0.38), inside[1] - 1.52, inside[2] + (view[1] > view[0] ? 0.44 : 0.2)) < 0.05);
ok('dikiz aynası ve kalp ekranda', await page.evaluate(() => { const g = __game, c = g.camera, V = c.position.constructor; return [g.suv.charm.heart, null].every((h) => { const p = h ? h.getWorldPosition(new V()) : g.suv.root.localToWorld(new V(0, 1.69, 0.345)); p.project(c); return Math.abs(p.x) < 0.9 && Math.abs(p.y) < 0.95 && p.z < 1; }); }));
ok('kabin görünür, dış gövde gizlenir, ayna çiziliyor', await page.evaluate(() => { const s = __game.suv; return s.cockpit.visible && !s.exterior.visible && s.mirrors.n > 0; }));
await tap('#cam'); await until(() => __game.rig.hood === 1);
ok('kaput kamerası: kabin kapanır, dış gövde açılır', await page.evaluate(() => { const g = __game, p = g.suv.root.worldToLocal(g.camera.position.clone()); return p.z > 0.8 && Math.abs(p.x) < 0.1 && !g.suv.cockpit.visible && g.suv.exterior.visible; }));
if (view[2]) await tap('#cam'); else await page.keyboard.press('c');
await until(() => __game.rig.blend === 0); ok('üçüncü şahsa geri döner', true);

// Etrafa bakma: boş alanda sürükleme kamerayı döndürür, düğmeler etkilenmez
{ const y0 = await page.evaluate(() => __game.rig.lookX), X = view[0] * 0.5, Y = view[1] * 0.42;
  if (view[2]) { const cdp = await ctx.newCDPSession(page), t = (type, x) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: x === null ? [] : [{ x, y: Y, id: 9 }] }); await t('touchStart', X); await t('touchMove', X + 60); await t('touchMove', X + 120); await until((v) => Math.abs(__game.rig.lookX - v) > 0.3, y0); await t('touchEnd', null); }
  else { await page.mouse.move(X, Y); await page.mouse.down(); await page.mouse.move(X + 120, Y, { steps: 3 }); await until((v) => Math.abs(__game.rig.lookX - v) > 0.3, y0); await page.mouse.up(); }
  ok('ekranı sürükleyince etrafa bakılır', await page.evaluate(() => !__game.rig.dragging && __game.input.controls.throttle === 0)); }
ok('ses açıldı', await page.evaluate(() => !!__game.audio.sound && !__game.audio.failed && __game.audio.ctx.state === 'running' && __game.audio.sound.rpm > 700));
await until(() => __game.audio.sound.steps.length === 5 && !!__game.audio.sound.snow); ok('gerçek kar kayıtları çözüldü', true);
// Derin kar ve iz
const snow = await page.evaluate(() => { const g = __game, v = g.physics.vehicle, s = g.snowField, p = v.body.p; let bottom = 1e9; const st = g.physics.state;
  for (let i = 0; i < 4; i++) bottom = Math.min(bottom, p.y - 0.66 + (g.suv.mountY - st[16 + i * 5]) - 0.42);
  return { over: s.hf.heightAt(p.x, p.z) - bottom, cut: s.data.reduce((m, x) => Math.min(m, x), 0), size: 1 }; });
ok(`kar tekerleğin üstüne çıkıyor (lastik altından ${snow.over.toFixed(2)} m, tekerlek çapı 0.84 m)`, snow.over > 0.8);
ok(`araç kalıcı iz bırakıyor (${snow.cut.toFixed(2)} m derin)`, snow.cut < -0.6);
// Yolculuk: yeni bölge, bitmeyen dünya, uçurumdan kurtarma
await page.evaluate(() => __game.placeOnRoad(1100 - 22)); await press('gas');
await until(() => __game.physics.vehicle.body.p.z > 1104); await release('gas');
ok('yeni bölgeye girince adı görünür: ' + await page.locator('#placeName').textContent(), (await page.locator('#placeName').textContent()) === 'Şelale Uçurumu' && await page.evaluate(() => document.getElementById('place').classList.contains('show')));
ok('gidilen yol göstergesi: ' + await page.locator('#dist').textContent(), /^1,[12] km$/.test(await page.locator('#dist').textContent()));
const far = await page.evaluate(() => { const g = __game, o = []; for (const z of [35000, 250000, -4000]) { g.placeOnRoad(z); g.tick(1 / 60); const v = g.physics.vehicle; o.push(v.wheels.every((w) => w.contact) && Math.abs(v.body.p.y - g.world.trailY(z)) < 1.5 && g.view.slabs.size <= 17); } return o; });
ok('35 km, 250 km ve geriye 4 km uzakta da dünya var', far.every(Boolean));
await page.evaluate(() => { const g = __game, s = g.world.regionSites(1).find((q) => q.kind === 'chasm'); g.placeOnRoad(s.z); const b = g.physics.vehicle.body.p; b.x += s.lx * 9; b.z += s.lz * 9; b.y -= 6; });
await until(() => __game._below()); await until(() => !__game._below() && __game.physics.vehicle.wheels.every((w) => w.contact));
ok('uçuruma düşen araç köprü başına döner', true);
// Duraklatma
await tap('#pause'); await page.waitForTimeout(200);
const p0 = (await st()).t; await page.waitForTimeout(400);
ok('sürüm ve FPS yalnızca duraklatınca görünür', await page.locator('#info').isVisible());
ok('duraklatınca oyun donar', (await st()).t === p0 && await page.locator('#paused').isVisible());
await tap('#music'); ok('Müzik düğmesi kapatır ve saklar', await page.evaluate(() => document.getElementById('music').getAttribute('aria-checked') === 'false' && JSON.parse(localStorage.getItem('snow-offroad-ses')).music === false));
// Grafik modu ve görüş açısı: hemen uygulanır ve saklanır
{ const q = () => page.evaluate(() => { const g = __game; return { l: g.quality.name, k: g.quality.locked, m: g.suv.mirrors.w, s: g.env.sun.shadow.mapSize.x, v: JSON.parse(localStorage.getItem('snow-offroad-goruntu')) }; });
  await tap('#gfx [data-v=high]'); const h = await q(); await tap('#gfx [data-v=low]'); const l = await q();
  ok(`grafik modu: yüksek (ayna ${h.m}, gölge ${h.s}), düşük (ayna ${l.m}, gölge ${l.s})`, h.l === 'high' && l.l === 'low' && h.k && l.k && h.m > l.m && h.s > l.s && l.v.gfx === 'low' && await page.locator('#gfx [data-v=low]').getAttribute('aria-checked') === 'true');
  await tap('#gfx [data-v=auto]'); ok('otomatik mod kilidi açar', !(await q()).k); await tap('#gfx [data-v=low]'); await small();
  await tap('#fov [data-v=genis]'); }
const f0 = await page.evaluate(() => __game.camera.fov);
await tap('#resume'); await until((t) => __game.time > t, p0); await until((f) => __game.camera.fov > f + 9, f0); ok('geniş görüş açısına kayarak geçer', await page.evaluate(() => __game.look.fov === 'genis')); ok('Devam et oyunu sürdürür', !(await page.locator('#paused').isVisible()));
await page.evaluate(() => { __game.quality.pixelRatio = () => 1; __game.resize(true); });
const px = await page.evaluate(() => { const g = __game; g.draw(); const gl = g.renderer.getContext(), w = gl.drawingBufferWidth, h = gl.drawingBufferHeight, d = new Uint8Array(w * h * 4); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, d); const s = new Set(); for (let i = 0; i < d.length; i += 1604) s.add((d[i] >> 3) << 10 | (d[i + 1] >> 3) << 5 | d[i + 2] >> 3); return s.size; });
ok(`ekran boş değil (${px} farklı renk)`, px > 40);
}
if (!part || part === 'yeni') {
// Kalp: ivmeyle savrulur, ip boyu değişmez, durunca durulur. Ayna: arkadaki dünyayı gösterir, sol-sağ doğru.
{ const c = await page.evaluate(() => { const g = __game, ch = g.suv.charm, q = g.suv.root.quaternion.clone().identity(), L = ch.p.length(), o = {}; ch.reset(); for (let i = 0; i < 20; i++) ch.update(1 / 60, q, 4, 0, 0, 0); o.side = ch.p.x / L; ch.reset(); for (let i = 0; i < 20; i++) ch.update(1 / 60, q, 0, 0, -6, 0); o.brake = ch.p.z / L; let bad = 0; for (let i = 0; i < 900; i++) { ch.update(1 / 60, q, (Math.random() - 0.5) * 18, (Math.random() - 0.5) * 28, (Math.random() - 0.5) * 18, 20); if (!(Math.abs(ch.p.length() - L) < 1e-4)) bad++; } o.bad = bad; for (let i = 0; i < 400; i++) ch.update(1 / 60, q, 0, 0, 0, 0); o.rest = Math.hypot(ch.p.x, ch.p.z) / L; return o; });
  ok(`kalp: sola ivmede sağa ${(-c.side).toFixed(2)}, frende öne ${c.brake.toFixed(2)}, durunca ${c.rest.toFixed(3)}`, c.side < -0.25 && c.brake > 0.25 && c.bad === 0 && c.rest < 0.05);
  const m = await page.evaluate(() => { const g = __game, r = g.renderer, m = g.suv.mirrors, w = m.rt.width, h = m.rt.height, B = g.suv.root.position.constructor, G = g.suv.root; g.placeOnRoad(300); g.rig.mode = 1; g.rig.blend = 1; g.rig.snap(); g.tick(1 / 60, true); g.tick(1 / 60, true);
    const rd = () => { m.n = 0; g.draw(); const f = new Uint16Array(w * h * 4); r.readRenderTargetPixels(m.rt, 0, 0, w, h, f); return f; };
    rd(); // ışınlanınca ilk ayna karesi önceki yerin gölgesini taşır
    const a = rd(), set = new Set(); for (let i = 0; i < a.length; i += 44) set.add((a[i] >> 7) << 14 | (a[i + 1] >> 7) << 7 | a[i + 2] >> 7);
    // Aracın solunun arkasına bir işaret konur: arkaya bakan kameranın görüntüsünde sağ yarıya düşer
    const mk = g.suv.charm.heart.clone(); mk.material = g.suv.live.needles[0].material; mk.layers.set(0); mk.scale.setScalar(16); mk.position.copy(new B(4, 0.6, -14)).applyQuaternion(G.quaternion).add(G.position); g.scene.add(mk); const b = rd(); g.scene.remove(mk); let L = 0, R = 0; for (let i = 0; i < b.length; i += 4) if (Math.abs(b[i] - a[i]) > 400) ((i / 4) % w < w / 2 ? L++ : R++);
    g.rig.mode = 0; g.rig.blend = 0; g.rig.snap(); g.tick(1 / 60, true); return { colors: set.size, L, R }; });
  ok(`aynada dünya var (${m.colors} renk), soldaki cisim doğru yarıda (${m.L}/${m.R})`, m.colors > 60 && m.R > 30 && m.L === 0); }
// Yaban hayatı ve hava
const wild = await page.evaluate(() => { const g = __game; g.placeOnRoad(40); g.tick(1 / 60); const k = {}; for (const p of g.fauna.sim.packs.values()) if (p) k[p.kind] = (k[p.kind] || 0) + p.animals.length; return { k, drawn: Object.values(g.fauna.sets).reduce((n, m) => n + m.count, 0) }; });
ok(`yol kenarında hayvanlar var: ${JSON.stringify(wild.k)}`, wild.k.geyik > 0 && wild.k.kus > 0 && wild.k.tilki > 0 && wild.drawn >= 10);
const sky = await page.evaluate(() => { const g = __game, o = []; for (const m of ['acik', 'tipi']) { g.weather.set(m, true); g.tick(1 / 60); o.push([g.scene.fog.density, g.env.sun.intensity, g.snow.points.geometry.drawRange.count]); } g.weather.set('acik', true); g.tick(1 / 60); return o; });
ok('tipide sis ve kar artar, güneş kısılır', sky[1][0] > sky[0][0] * 2 && sky[1][1] < sky[0][1] * 0.5 && sky[1][2] > sky[0][2] * 4);
// Fotoğraf modu
await tap('#pause'); await tap('#photo'); await until(() => __game.photo.on);
ok('fotoğraf modunda göstergeler gizlenir', !(await page.locator('#pause').isVisible()) && await page.locator('#shutter').isVisible());
{ const y0 = await page.evaluate(() => [__game.photo.yaw, __game.camera.position.x]), X = view[0] * 0.4, Y = view[1] * 0.4;
  if (view[2]) { const cdp = await ctx.newCDPSession(page), t = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, id]) => ({ x, y: Y, id })) }); await t('touchStart', [[X, 1]]); await t('touchMove', [[X + 90, 1]]); await t('touchEnd', []);
    const z = await page.evaluate(() => __game.photo.z); await t('touchStart', [[X - 30, 1], [X + 30, 2]]); await t('touchMove', [[X - 80, 1], [X + 80, 2]]); await t('touchEnd', []); await until((v) => __game.photo.z > v + 5, z); }
  else { await page.mouse.move(X, Y); await page.mouse.down(); await page.mouse.move(X + 90, Y, { steps: 3 }); await page.mouse.up(); }
  await until(([y, x]) => Math.abs(__game.photo.yaw - y) > 0.3 && Math.abs(__game.camera.position.x - x) > 0.5, y0); ok('kaydırınca fotoğraf kamerası döner' + (view[2] ? ', iki parmakla yaklaşır' : ''), true); }
await tap('#shutter'); await page.waitForFunction(() => document.getElementById('shotImg').naturalWidth > 0);
const shot = await page.evaluate(() => { const i = document.getElementById('shotImg'), c = document.createElement('canvas'); c.width = c.height = 48; const g = c.getContext('2d'); g.drawImage(i, 0, 0, 48, 48); const d = g.getImageData(0, 0, 48, 48).data, s = new Set(); for (let k = 0; k < d.length; k += 4) s.add((d[k] >> 3) << 10 | (d[k + 1] >> 3) << 5 | d[k + 2] >> 3); return [i.naturalWidth, i.naturalHeight, s.size]; });
ok(`çekilen resim dolu: ${shot[0]}×${shot[1]}, ${shot[2]} renk`, shot[0] * shot[1] > 1e6 && shot[2] > 40);
if (which === 'phone') { await tap('#shotSave'); await until(() => window.__saved); const s = await page.evaluate(() => window.__saved); ok(`Claude içinde kaydetme penceresi açılır: ${s[0]}, ${(s[1] / 1024).toFixed(0)} KB`, /\.jpg$/.test(s[0]) && s[1] > 50000); await until(() => document.getElementById('shotTip').textContent === 'Resim hazır!'); }
else { const [d] = await Promise.all([page.waitForEvent('download'), tap('#shotSave')]); ok('resim dosyası iner: ' + d.suggestedFilename(), /^snow-offroad-\d+\.jpg$/.test(d.suggestedFilename())); }
await tap('#shotClose'); await tap('#shootBack'); ok('Geri duraklatma ekranına döner', await page.locator('#paused').isVisible() && await page.evaluate(() => !__game.photo.on && __game.paused));
await small();
// Yol günlüğü
await page.evaluate(() => { __game.journal.book.seen = [0, 1, 2, 5]; }); await tap('#book');
ok('günlükte gezilen yerler listelenir', await page.locator('#bookList li').count() === 5 && (await page.locator('#bookList b').allTextContents())[1] === 'Şelale Uçurumu' && await page.locator('#bookList .here').count() === 1);
await tap('#bookList [data-go="2"]'); await until(() => !__game.paused && __game.time > 0);
ok('Git seçilen yere götürür', await page.evaluate(() => { const z = __game.physics.vehicle.body.p.z; return z > 2200 && z < 2280 && document.getElementById('journal').hidden; }));
}
if (!part || part === 'surus') {
// Kayıt: sayfa yenilenince yolculuk kaldığı yerden sürer
await page.evaluate(() => { __game.placeOnRoad(5400); __game.save(); });
await page.reload(); await page.waitForFunction(() => window.__game && !document.getElementById('go').disabled, null, { timeout: 60000 });
await small();
const go = await page.locator('#go').textContent(), z1 = (await st()).z;
ok(`kayıt: "${go}"`, /^Devam et · 5,\d km$/.test(go) && Math.abs(z1 - 5400) < 5);
await tap('#fresh'); await until(() => __game.playing); ok('Baştan başla ilk bölgeye döner', Math.abs((await st()).z - 26) < 5);
}
if (!part || part === 'v12') {
await until(() => __game.crank <= 0);
const T = () => page.locator('#toast').textContent(), G = (f, a) => page.evaluate(f, a);
// Araç içi ekran: gerçek dokunuş
await G(() => { __game.placeOnRoad(300); __game.rig.snap(); }); await tap('#cam'); await until(() => __game.rig.blend === 1); await page.waitForTimeout(250);
const names = ['Radyo: Yol FM', 'Silecek: hızlı', 'Far: kısa', 'Isıtma açık: camlar açılıyor'];
for (let k = 0; k < 4; k++) {
  if (which === 'phone') { await page.locator('#keys button').nth(k).tap(); await until((t) => document.getElementById('toast').textContent === t, names[k]); ok(`sağ üst düğme: ${await T()}`, true); continue; }
  const q = await G((k) => { const g = __game, v = g.suv.live.keyAt(k, g.camera.position.clone()).project(g.camera); return [(v.x + 1) / 2 * g.w, (1 - v.y) / 2 * g.h]; }, k);
  assert.ok(q[0] > 0 && q[0] < view[0] && q[1] > 0 && q[1] < view[1], 'düğme ekranda ' + q); if (view[2]) await page.touchscreen.tap(...q); else await page.mouse.click(...q);
  await until((t) => document.getElementById('toast').textContent === t, names[k]); ok(`ekrana dokununca: ${await T()}`, true);
}
await G(() => { __game.cabin.fog = 0.6; }); await until(() => __game.cabin.fog < 0.45); ok('ısıtma camın buğusunu açar', true);
const hb = await page.locator('#horn').boundingBox(); await page.mouse.move(hb.x + 30, hb.y + 30); await page.mouse.down(); await until(() => document.getElementById('horn').classList.contains('on')); await page.mouse.up(); await until(() => !document.getElementById('horn').classList.contains('on') && !__game.audio.sound?.hornN); ok('korna basılı tutulunca çalar, bırakınca susar', true);
await tap('#cam'); await tap('#cam'); await until(() => __game.rig.blend === 0 || __game.rig.mode === 0);
// Vinç: yoldan çıkınca düğme belirir ve araç ağaca doğru çekilir
await G(() => { const g = __game; let best; for (const e of g.colliders.groups.values()) for (const l of e.map.values()) for (const o of l) if (o.h >= 5 && o.r < 0.7 && Math.abs(o.z - 330) < 60 && Math.abs(o.x - g.world.row(Math.round(o.z / 2) * 2).X) > 34) best ||= o; const s = Math.sign(best.x - g.world.row(Math.round(best.z / 2) * 2).X); g.place(best.x - s * 14, best.z, s * Math.PI / 2); g.rig.snap(); });
await page.locator('#winch').waitFor({ state: 'visible' }); await tap('#winch'); await until(() => __game.physics.vehicle.winch); const p0 = await st();
await until((q) => { const b = __game.physics.vehicle.body.p; return Math.hypot(b.x - q.x, b.z - q.z) > 2; }, p0); ok('vinç gaza basmadan aracı çeker', (await page.locator('#winch').textContent()) === 'Vinci bırak');
await tap('#winch'); await until(() => !__game.physics.vehicle.winch); ok('vinç bırakılır', true);
// Garaj: seç, kapat, yenile, seçim durur
await tap('#pause'); await tap('#garage2'); await page.locator('#garagePanel').waitFor({ state: 'visible' });
for (const q of ['#g-body [data-v=mavi]', '#g-rim [data-v=kollu]', '#g-rack [data-v=yok]', '#g-bar [data-v=var]', '#g-heart [data-v=pembe]']) await tap(q);
await page.fill('#g-text', 'Cç <b>&x'); const dressed = () => G(() => { const s = __game.suv; return [s.color, s.barOn, s.rack.visible, s.bags[0].visible, s.charm.text, s.charm.color, s.wheels.geometry === s.rims.kollu].join(); });
const want = '#2f7cc0,true,false,false,Cç <b>&x,#e64f93,true'; assert.equal(await dressed(), want); ok('garaj: renk, jant, bagaj, tepe farı, kalp rengi ve yazısı değişir', true);
await page.keyboard.press('Escape'); await until(() => !__game.garage.on); ok('garaj kapanınca duraklatma menüsüne döner', await page.locator('#paused').isVisible());
await page.reload(); await page.waitForFunction(() => window.__game && !document.getElementById('go').disabled, null, { timeout: 60000 }); await small(); assert.equal(await dressed(), want); ok('garaj seçimi yenileyince durur', true);
// Bozuk kayıt oyunu bozmaz
await G(() => localStorage.setItem('snow-offroad-garaj', '{"body":7,"text":{},"rim":"yok"}')); await page.reload(); await page.waitForFunction(() => window.__game && !document.getElementById('go').disabled, null, { timeout: 60000 }); await small(); ok('bozuk garaj kaydı görmezden gelinir', (await dressed()).startsWith('#d9282f,false,true,true,mikomeli'));
await tap('#garage'); await until(() => __game.garage.on); await tap('#garageClose'); await until(() => !__game.garage.on); ok('garaj ana menüden de açılır', true); await tap('#go'); await until(() => __game.playing);
}
await page.waitForTimeout(300);
const e = await st(); console.log(`  draw call ${e.calls}, üçgen ${e.tris}, oyun süresi ${e.t.toFixed(0)} sn`);
assert.deepEqual(errors, []); ok('JavaScript hatası yok', true);
await browser.close();
