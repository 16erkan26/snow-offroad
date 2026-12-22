// Dayanıklılık testi: v6 incelemesinde bulunan hataların geri gelmediğini dener.
// Kullanım: node tests/saglam.mjs [dikis|baglam]   (söz verilmezse ikisi de; ikisi aynı anda koşabilir. Playwright gerekir)
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const { chromium } = createRequire('/')('playwright');
const root = new URL('../', import.meta.url).pathname, part = process.argv[2];
const V = process.env.SURUM || readFileSync(root + 'src/config.js', 'utf8').match(/VERSION = '(v\d+)'/)[1];
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 480, height: 270 } }), errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => { if (/error|warning/.test(m.type()) && !/ERR_FAILED|GPU stall/.test(m.text())) errors.push(m.text()); });
await page.route(/jsdelivr|unpkg/, (r) => r.fulfill({ body: readFileSync(root + 'node_modules/three/build/' + r.request().url().split('/').pop()), contentType: 'text/javascript', headers: { 'access-control-allow-origin': '*' } }));
await page.route(/fonts\.g/, (r) => r.abort());
const open = () => page.waitForFunction(() => window.__game && !document.getElementById('go').disabled, null, { timeout: 60000 });
await page.goto(`file://${root}dist/SNOW_OFFROAD_${V}.html?q=low`); await open();
const ok = (m, c) => { assert.ok(c, m); console.log('  ✓', m); };

if (part !== 'baglam') {
  // Arazi çatlağı: araziden başka her şey gizlenir, zemin pembe silinir. Yüzeyin altında kalan pembe piksel deliktir.
  const n = await page.evaluate(() => {
    const g = __game, R = g.renderer, gl = R.getContext(), W = R.domElement.width, H = R.domElement.height, px = new Uint8Array(W * H * 4); let holes = 0; g.lost = true; g.start();
    R.setClearColor(0xff00ff, 1);
    for (const z of [60, 300, 1595, 2700, 3600, 4600, 5800, 7100, 8200, 9300, 10300, 151000, -2400]) {
      g.placeOnRoad(z); g.rig.snap(); g.tick(1 / 60, true); const cam = g.camera, p = g.suv.root.position.clone();
      for (const c of g.scene.children) if (c !== g.terrain.group && !c.isLight) c.traverse((o) => o.layers.set(5));
      for (const h of [1.6, 14]) for (let a = 0; a < 6; a++) {
        cam.position.set(p.x, p.y + h, p.z); cam.rotation.set(-0.12, a * Math.PI / 3, 0, 'YXZ'); cam.updateMatrixWorld(); g.terrain.update(cam, 0);
        R.setRenderTarget(null); R.render(g.scene, cam); gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, px);
        for (let x = 0; x < W; x++) for (let y = H - 1, seen = 0; y >= 0; y--) { const k = (y * W + x) * 4; if (!(px[k] > 240 && px[k + 1] < 12 && px[k + 2] > 240)) seen = 1; else if (seen) holes++; }
      }
    }
    return holes;
  });
  ok(`arazide delik yok (156 bakış, ${n} piksel)`, n === 0);
  await page.reload(); await open();
}
if (part !== 'dikis') {
  await page.evaluate(() => { __game.weather.set('acik', true); }); await page.locator('#go').click(); await page.waitForFunction(() => __game.playing);
  // Tünelde yana bakış: kamera buzun içine girmez
  const cam = await page.evaluate(() => { const g = __game, s = g.world.regionSites(3).find((q) => q.kind === 'tunnel'); let worst = 0; g.lost = true;
    for (const gx of [1.5, -1.5, 0.8, 3]) for (const gy of [0, 0.7]) for (let u = -s.half - 14; u <= s.half + 14; u += 6) { g.placeOnRoad(s.z + u); g.rig.snap(); for (let i = 0; i < 25; i++) { g.rig.gx = gx; g.rig.gy = gy; g.rig.idle = 0; g.tick(1 / 60); }
      const c = g.camera.position, dx = c.x - s.x, dz = c.z - s.zz; if (Math.abs(dx * s.fx + dz * s.fz) < s.half) worst = Math.max(worst, Math.hypot(dx * s.lx + dz * s.lz, c.y - s.base)); }
    g.lost = false; return worst; });
  ok(`tünelde kamera duvarın içine girmez (en uzak ${cam.toFixed(1)} m, buz 6.4 m)`, cam > 3 && cam < 6.4);
  // Odaktaki düğmede Enter yalnızca o düğmeyi çalıştırır
  await page.evaluate(() => __game.setPaused(true)); await page.locator('#sound').focus(); const s0 = await page.locator('#sound').getAttribute('aria-checked'); await page.keyboard.press('Enter');
  ok('ses düğmesinde Enter oyunu devam ettirmez', await page.evaluate(() => __game.paused) && (await page.locator('#sound').getAttribute('aria-checked')) !== s0);
  await page.evaluate(() => document.activeElement.blur()); await page.keyboard.press('Enter'); ok('boşta Enter devam ettirir', !(await page.evaluate(() => __game.paused)));
  // Kalktığı bildirilmeyen parmak bakışı kilitlemez
  ok('yarım kalan sürüklemeden sonra bakış çalışır', await page.evaluate(() => { const g = __game, c = g.renderer.domElement, e = (t, id, x) => c.dispatchEvent(new PointerEvent(t, { pointerId: id, clientX: x, clientY: 100, button: 0 }));
    e('pointerdown', 91, 100); dispatchEvent(new Event('blur')); const a = g.rig.gx; e('pointerdown', 92, 100); e('pointermove', 92, 180); const moved = Math.abs(g.rig.gx - a) > 0.1; e('pointerup', 92, 180); return moved && !g.rig.dragging; }));
  // Duraklatınca çizim durur; boyut değişince hemen yenilenir
  const idle = await page.evaluate(async () => { const g = __game, d = g.draw; let n = 0; g.setPaused(true); await new Promise((r) => setTimeout(r, 500)); g.draw = () => { n++; }; await new Promise((r) => setTimeout(r, 1500)); const still = n; n = 0; g.resize(true); await new Promise((r) => setTimeout(r, 200)); g.draw = d; g.resize(true); return [still, n]; });
  ok(`duraklatınca 1,5 saniyede ${idle[0]} çizim, boyut değişince ${idle[1]}`, idle[0] <= 2 && idle[1] >= 1);
  // Ekran kartı bağlamı kaybı
  const pic = () => page.evaluate(() => { const g = __game; g.tick(0, true); g.draw(); const c = document.createElement('canvas'), q = c.getContext('2d'); c.width = 96; c.height = 54; q.drawImage(g.renderer.domElement, 0, 0, 96, 54); return [...q.getImageData(0, 0, 96, 54).data]; });
  await page.evaluate(() => { const g = __game; g.travel(300); for (let i = 0; i < 90; i++) g.tick(1 / 60); g.setPaused(true); window.__gl = g.renderer.getContext().getExtension('WEBGL_lose_context'); });
  const lose = async () => { await page.evaluate(() => __gl.loseContext()); await page.waitForFunction(() => __game.lost); }, back = async () => { await page.evaluate(() => __gl.restoreContext()); await page.waitForFunction(() => !__game.lost); };
  const before = await pic(); await lose(); await back(); const after = await pic(), diff = before.reduce((m, v, i) => m + Math.abs(v - after[i]), 0) / before.length;
  ok(`bağlam dönünce görüntü birebir aynı (ortalama fark ${diff.toFixed(3)})`, diff < 0.05);
  await page.evaluate(() => __game.setPaused(false)); await lose();
  ok('bağlam kaybında oyuncuya haber verilir ve oyun durur', await page.locator('#error').isVisible() && await page.evaluate(() => __game.paused && !__game.audio.on));
  await page.waitForTimeout(5200); ok('geri gelmezse yenileme düğmesi çıkar', await page.locator('#reload').isVisible());
  await back(); ok('geri gelince bildirim kapanır, Devam et ile sürer', !(await page.locator('#error').isVisible())); await page.locator('#resume').click(); await page.waitForFunction((t) => __game.time > t && !__game.paused, await page.evaluate(() => __game.time));
  // Bozuk kayıtlar
  for (const [trip, book, prefs] of [['{"z":"300"}', '{"seen":[1,"x",null,99999999],"pics":{"1":5}}', 'null'], ['[]', '{"seen":{}}', '{bozuk'], ['5', 'x', '[]']]) {
    await page.evaluate((c) => { __game.playing = false; localStorage.setItem('snow-offroad-yolculuk', c[0]); localStorage.setItem('snow-offroad-gunluk', c[1]); localStorage.setItem('snow-offroad-ses', c[2]); }, [trip, book, prefs]);
    await page.reload(); await open(); await page.evaluate(() => { __game.start(); __game.setPaused(true); __game.journal.book.pics = {}; __game.journal.open(); __game.journal.close(); });
  }
  ok('bozuk kayıtlarla da açılır', true);
}
assert.deepEqual(errors, []); ok('hata ve uyarı yok', true);
await browser.close();
