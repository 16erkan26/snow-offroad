// Yol günlüğü: gezilen yerler, küçük fotoğrafları ve oraya geri dönme. Puan ya da hedef yoktur.
import { region, regionAt, sightsOf, nightAt, REGION } from '../world/regions.js';
import { routeLength } from '../world/path.js';
import { loadBook, saveBook } from '../core/Save.js';
import { km } from './Hud.js';

const $ = (id) => document.getElementById(id), MAX = 60, W = 224, H = 140;

export class Journal {
  constructor(game, trip) {
    this.g = game; this.book = loadBook();
    if (!this.book) { // önceki sürümden gelen yolcunun geçtiği yerler
      this.book = { seen: [], pics: {} }; const k = trip ? regionAt(trip.z).k : 0;
      if (trip) for (let i = Math.max(0, k - 200); k >= 0 ? i <= k : false; i++) this.book.seen.push(i);
    }
    $('book').addEventListener('click', () => this.open());
    $('bookClose').addEventListener('click', () => this.close());
    $('bookList').addEventListener('click', (e) => { const b = e.target.closest('[data-go]'); if (b) this.go(+b.dataset.go); });
  }

  /** Sürerken çağrılır: yeni bölgeyi yazar, biraz ilerleyince manzarayı çeker. */
  update(dt, z, speed) {
    const k = regionAt(z).k;
    if (k !== this.k) { this.k = k; this.t = 0; if (!this.book.seen.includes(k)) { this.book.seen.push(k); saveBook(this.book); } }
    this.t += dt;
    const at = z - k * REGION;
    if (!this.book.pics[k] && this.t > 5 && speed > 2 && at > 120 && at < REGION - 60) this.want = k;
  }

  /** Çizimden hemen sonra: ekrandaki kareyi küçültüp saklar. */
  snap(canvas) {
    const k = this.want; this.want = null; if (k === null || k === undefined) return;
    try {
      const c = (this.c ||= document.createElement('canvas')), g = c.getContext('2d'); c.width = W; c.height = H;
      const s = Math.min(canvas.width / W, canvas.height / H), w = W * s, h = H * s; // ortadan kırp
      g.drawImage(canvas, (canvas.width - w) / 2, (canvas.height - h) * 0.45, w, h, 0, 0, W, H);
      const P = this.book.pics; P[k] = c.toDataURL('image/jpeg', 0.68);
      const keys = Object.keys(P); if (keys.length > MAX) delete P[keys.find((q) => +q !== k)];
      saveBook(this.book);
    } catch { this.book.pics[k] = ''; }
  }

  open() {
    const L = $('bookList'), seen = [...new Set(this.book.seen)].sort((a, b) => a - b), here = regionAt(this.g.physics.vehicle.body.p.z).k; L.textContent = '';
    const el = (t, cls, text) => { const e = document.createElement(t); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
    for (const k of seen) {
      const li = el('li'), r = region(k), P = this.book.pics[k], pic = el(P ? 'img' : 'div', 'pic'), box = el('div'); if (P) { pic.src = P; pic.alt = ''; }
      box.append(el('b', '', r.name), el('small', '', `${km(routeLength(r.z0))} · ${nightAt(r.z0 + REGION / 2) > 0.5 ? 'gece' : 'gün batımı'}`), el('small', '', sightsOf(k)));
      li.append(pic, box);
      if (k === here) { li.append(el('span', 'here', 'Buradasın')); this.hereEl = li; } else { const b = el('button', '', 'Git'); b.type = 'button'; b.dataset.go = k; b.setAttribute('aria-label', `${r.name}: git`); li.append(b); }
      L.append(li);
    }
    const li = el('li', 'next'), box = el('div'); box.append(el('b', '', 'Sıradaki yer'), el('small', '', 'Yola devam edince burada belirir.')); li.append(el('div', 'pic'), box); L.append(li);
    $('bookSum').textContent = `${seen.length} yer gezdin`;
    $('journal').hidden = false; document.body.classList.add('reading'); this.isOpen = true; this.hereEl?.scrollIntoView({ block: 'center' });
  }
  close() { $('journal').hidden = true; document.body.classList.remove('reading'); this.isOpen = false; }
  go(k) { this.close(); this.g.travel(k * REGION + 40); }
}
