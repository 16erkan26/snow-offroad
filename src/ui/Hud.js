// DOM arayüzü. Yalnızca değer değişince DOM'a yazar.
import { S } from '../physics/PhysicsRunner.js';
import { VERSION } from '../config.js';

const $ = (id) => document.getElementById(id);

export const km = (m) => (m < 1000 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(1).replace('.', ',')} km`);

export class Hud {
  constructor(touch) {
    this.last = {};
    this.info = $('info');
    this.flipT = 0;
    this.setTouch(touch);
  }

  setTouch(on) {
    if (this.touch === on) return;
    this.touch = on;
    document.body.classList.toggle('keys', !on);
    $('help').innerHTML = on
      ? 'Solda direksiyon, sağda gaz ve fren.<br>Durunca frene basılı tut: geri vites.<br>Etrafa bakmak için ekranı kaydır.<br>Araç içinde ekrandaki simgelere dokun.'
      : '<kbd>W</kbd> gaz &nbsp;<kbd>S</kbd> fren / geri &nbsp;<kbd>A</kbd> <kbd>D</kbd> direksiyon<br><kbd>C</kbd> kamera &nbsp;<kbd>V</kbd> görüş açısı &nbsp;<kbd>R</kbd> aracı düzelt &nbsp;<kbd>P</kbd> duraklat &nbsp;<kbd>F</kbd> fotoğraf<br><kbd>H</kbd> korna &nbsp;<kbd>X</kbd> vinç &nbsp;<kbd>1</kbd>–<kbd>4</kbd> radyo, silecek, far, ısıtma<br>Etrafa bakmak için fareyle sürükle.';
  }

  /** Kayıtlı yolculuk varsa (metre) menü kaldığı yerden devam önerir. */
  trip(m) { this.saved = m; }
  ready() {
    const b = $('go'); b.disabled = false;
    b.textContent = this.saved ? `Devam et · ${km(this.saved)}` : 'Başla';
    $('fresh').hidden = !this.saved;
  }

  /** Yol bilgisi ve yeni bir bölgeye girince beliren ad. */
  place(z, region, route, playing) {
    this._set('dist', km(route));
    if (!playing || this.lastRegion === region.k) return;
    this.lastRegion = region.k;
    const e = $('place'); $('placeName').textContent = region.name;
    e.classList.remove('show'); void e.offsetWidth; e.classList.add('show'); // canlandırmayı baştan oynat
  }
  /** Sayfanın zemini sahnenin alt kenarıyla aynı renkte: tuvalin ulaşamadığı yerde şerit görünmez. */
  edge(night, inside) {
    const m = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k), c = m(m([172, 176, 225], [72, 92, 166], night), m([50, 42, 63], [20, 20, 41], night), inside).map((v) => Math.round(v / 3) * 3).join();
    if (this.last.edge !== c) { this.last.edge = c; document.documentElement.style.backgroundColor = document.body.style.backgroundColor = `rgb(${c})`; }
  }
  camera(mode, tip) { $('cam').setAttribute('aria-label', ['Sürücü kamerasına geç', 'Kaput kamerasına geç', 'Takip kamerasına geç'][mode]); this.toast(tip || ['Takip kamerası', 'Sürücü kamerası', 'Kaput kamerası'][mode], !!tip); }
  /** Üstte kısa süre görünen bilgi. */
  toast(text, long = false) { const e = $('toast'); e.textContent = text; e.classList.toggle('long', long); e.classList.remove('show'); void e.offsetWidth; e.classList.add('show'); }
  /** Seçenek grubunda seçili düğmeyi işaretler. */
  choose(id, value) { for (const b of $(id).querySelectorAll('button')) b.setAttribute('aria-checked', b.dataset.v === value); }
  pref(id, on) { $(id).setAttribute('aria-checked', on); }
  pause(on) { $('paused').hidden = !on; document.body.classList.toggle('held', on); }

  /** Kabindeki dört düğmenin dokunmatik kopyası. */
  keys(show, cabin) {
    show = show && this.touch; if (this.last.keys !== show) { this.last.keys = show; $('keys').hidden = !show; } if (!show) return;
    let m = 0; for (let k = 0; k < 4; k++) m |= cabin.lit(k) << k; if (this.last.lit !== m) { this.last.lit = m; [...$('keys').children].forEach((b, k) => b.setAttribute('aria-pressed', !!(m >> k & 1))); }
  }

  /** Vinç düğmesi: null gizli, false hazır, true çekiyor. */
  winch(s) { if (this.last.winch === s) return; this.last.winch = s; const b = $('winch'); b.hidden = s === null; b.textContent = s ? 'Vinci bırak' : 'Vinç'; }

  _set(id, v) { if (this.last[id] !== v) { this.last[id] = v; $(id).textContent = v; } }

  update(st, dt, q, pedal) {
    this._set('kmh', Math.round(Math.abs(st[S.SPEED]) * 3.6));
    const g = st[S.GEAR] < 0 ? 'R' : 'D';
    if (this.last.gear !== g) { this._set('gear', g); $('gear').classList.toggle('rev', g === 'R'); }
    this.flipT = st[S.UP] < 0.45 ? this.flipT + dt : 0;
    // Pedala basıldığı hâlde kıpırdamıyorsa sıkışmıştır
    this.stuckT = pedal && Math.abs(st[S.SPEED]) < 0.35 ? (this.stuckT || 0) + dt : Math.abs(st[S.SPEED]) > 1 ? 0 : this.stuckT || 0;
    const show = this.flipT > 1.2 || this.stuckT > 2.5;
    if (this.last.fix !== show) { this.last.fix = show; $('fix').hidden = !show; }
    this._set('info', `${VERSION} · ${q.fps ? Math.round(q.fps) : '…'} FPS`);
  }
}

/** Bütün ekranı kaplayan bildirim; metin boşsa kapanır. reload: yenile düğmesi de çıksın. */
export function showError(text, reload = false) {
  const e = $('error');
  e.hidden = !text;
  e.querySelector('p').textContent = text || '';
  $('reload').hidden = !reload; $('reload').onclick = () => location.reload();
}
