// Grafik modu. Otomatik: ekran boyutu ve ölçülen kare süresine göre ayarlar. Düşük, orta, yüksek: oyuncunun seçtiği sabit kalır.
const TIERS = {
  low: { msaa: 2, rays: false, ao: false, shadow: 1024, snow: 900, lod: 0.6, trees: 0.65, maxPixels: 0.95e6, mirror: { w: 448, every: 3, samples: 0 } },
  medium: { msaa: 4, rays: true, ao: true, shadow: 1536, snow: 1500, lod: 0.8, trees: 0.8, maxPixels: 1.55e6, mirror: { w: 640, every: 2, samples: 2 } },
  high: { msaa: 4, rays: true, ao: true, shadow: 2048, snow: 2600, lod: 1.25, trees: 1.15, maxPixels: 3.2e6, mirror: { w: 1152, every: 1, samples: 4 } },
};
const ORDER = ['low', 'medium', 'high'];

export class Quality {
  constructor(apply, forced, mode = 'auto') {
    this.apply = apply;
    this.mobile = matchMedia('(pointer: coarse)').matches || /iPhone|iPad|Android/i.test(navigator.userAgent);
    const cores = navigator.hardwareConcurrency || 4;
    this.level = this.mobile ? (cores >= 4 ? 1 : 0) : cores >= 8 ? 2 : 1;
    this.locked = false;
    this.scale = 1;             // dinamik çözünürlük çarpanı (0.55..1)
    this.plain = false;         // akıcılık için ilk vazgeçilen: temas gölgesi
    this.fps = 0;               // 0: henüz ölçülmedi
    this.acc = 0; this.n = 0; this.good = 0; this.bad = 0; this.warm = 0;
    this.before = 0; this.useless = 0; this.initial = this.level; this.mode = 'auto';
    this._pick(ORDER.includes(forced) ? forced : mode);
  }

  _pick(mode) {
    this.mode = ORDER.includes(mode) ? mode : 'auto'; this.locked = this.mode !== 'auto'; this.level = this.locked ? ORDER.indexOf(mode) : this.initial;
    this.scale = 1; this.plain = this.raised = false; this.good = this.bad = this.warm = this.before = this.useless = 0;
  }
  /** Oyuncunun seçtiği grafik modu: auto, low, medium, high. */
  setMode(mode) { this._pick(mode); this.apply(); }

  get tier() { const t = TIERS[ORDER[this.level]]; return this.plain ? { ...t, ao: false } : t; }
  get name() { return ORDER[this.level]; }

  /** Cihaz piksel oranını, toplam piksel bütçesini aşmayacak şekilde sınırlar. */
  pixelRatio(w, h) {
    const dpr = Math.min(window.devicePixelRatio || 1, this.mobile ? 2.5 : 2);
    const budget = Math.sqrt(this.tier.maxPixels / Math.max(1, w * h));
    return Math.max(0.5, Math.min(dpr, budget) * this.scale);
  }

  /** Her karede gerçek süre (sn) ile çağrılır; 0.5 sn'lik pencerelerde karar verir. */
  frame(dt) {
    if (dt > 0.5) return;                    // sekme değişimi vb.
    this.acc += dt; this.n++;
    if (this.acc < 0.5) return;
    this.fps = this.n / this.acc;
    this.acc = 0; this.n = 0;
    if (this.locked || ++this.warm < 4) return;
    if (this.fps < 54) { this.bad++; this.good = 0; } else if (this.fps > 57) { this.good++; this.bad = 0; }
    if (this.bad >= 2) {
      this.bad = 0;
      // Üst üste üç düşürme işe yaramadıysa sınır GPU değildir (ör. iPhone düşük güç
      // modunda 30 FPS tavanı): görüntüyü geri ver ve bir daha dokunma.
      this.useless = this.before && this.fps < this.before * 1.05 ? this.useless + 1 : 0;
      this.before = this.fps;
      if (this.useless >= 3 && this.fps > 27) { this.level = this.initial; this.scale = 1; this.plain = false; this.locked = true; this.apply(); return; }
      if (this.tier.ao) this.plain = true;
      else if (this.scale > 0.72) this.scale = Math.max(0.7, this.scale * (this.fps < 35 ? 0.78 : 0.89));
      else if (this.level > 0) { this.level--; this.scale = 0.85; }
      else if (this.scale > 0.55) this.scale = 0.55;
      else return;
      this.apply();
    } else if (this.good >= 16 && this.scale < 1) {
      // Yalnızca uzun süre rahatsa ve bir kez: ileri geri salınımı önler
      this.good = 0;
      if (this.raised) return;
      this.raised = true; this.scale = Math.min(1, this.scale + 0.08); this.apply();
    }
  }
}
