// Derlemesiz geliştirme sunucusu: / -> src/ modülleri, /dist -> tek dosya çıktısı.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { join, normalize, extname } from 'node:path';
import { page } from './page.mjs';
const root = new URL('../', import.meta.url).pathname, port = +(process.env.PORT || 5173);
const types = { '.js': 'text/javascript', '.html': 'text/html', '.css': 'text/css' };
createServer(async (q, s) => {
  const p = normalize(decodeURIComponent(q.url.split('?')[0]));
  try {
    if (p === '/') {
      s.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      return s.end(page(`<script type="importmap">{"imports":{"three":"/node_modules/three/build/three.module.js","three/addons/":"/node_modules/three/examples/jsm/"}}</script>\n<script type="module" src="/src/main.js"></script>`));
    }
    const f = join(root, p);
    if (!f.startsWith(root)) throw 0;
    const body = await readFile(f);
    s.writeHead(200, { 'content-type': (types[extname(f)] || 'application/octet-stream') + '; charset=utf-8' });
    s.end(body);
  } catch { s.writeHead(404); s.end(); }
}).listen(port, () => console.log(`http://localhost:${port}`));
