// src/ -> dist/SNOW_OFFROAD_vN.html (tek dosya). Three.js CDN'den yüklenir.
import { build } from 'esbuild';
import { writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { page, VERSION, THREE_VERSION } from './page.mjs';

const r = await build({
  entryPoints: ['src/main.js'], bundle: true, write: false, format: 'iife', target: 'es2021', charset: 'utf8', legalComments: 'none',
  plugins: [{
    name: 'three-cdn',
    setup(b) {
      b.onResolve({ filter: /^three$/ }, () => ({ path: 'three', namespace: 'cdn' }));
      b.onLoad({ filter: /.*/, namespace: 'cdn' }, () => ({ contents: 'module.exports = globalThis.__THREE_CDN__;' }));
    },
  }],
});
const code = r.outputFiles[0].text.replace(/<\/script/g, '<\\/script');
const path = `three@${THREE_VERSION}/build/three.module.js`;
const html = page(`<script type="module">
async function loadThree() {
  try { return await import('https://cdn.jsdelivr.net/npm/${path}'); }
  catch { return await import('https://unpkg.com/${path}'); }
}
try {
  globalThis.__THREE_CDN__ = await loadThree();
  startGame();
} catch (e) {
  console.error(e);
  const box = document.getElementById('error');
  box.hidden = false;
  box.firstElementChild.textContent = '3D kütüphanesi yüklenemedi. İnternet bağlantını kontrol edip sayfayı yenile.';
}
function startGame() {
${code}}
</script>`);
mkdirSync('dist', { recursive: true });
const out = `dist/SNOW_OFFROAD_${VERSION}.html`;
writeFileSync(out, html);
console.log(`${out}  ${(html.length / 1024).toFixed(0)} KB`);
