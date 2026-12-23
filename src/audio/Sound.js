// Oyunun sesi. WebAudio ile karılır, dosya indirmez (kar kayıtları sayfaya gömülüdür). Fizik anlık görüntüsünü okur, hiçbir şeyi değiştirmez.
//   ana -> { dünya (kabin süzgeci) <- motor, kar, rüzgâr, su, vuruşlar ; müzik <- yankı }
import { engine, snowSteps, snowBed, starter, CRANK, pink, hall } from './buffers.js';
import { S } from '../physics/PhysicsRunner.js';
import { clamp, lerp, smoothstep } from '../core/math.js';

const TOP = [3.4, 6.2, 9.6, 13.6, 22];          // viteslerin 3600 devirdeki hızı (m/s)
const midi = (n) => 440 * 2 ** ((n - 69) / 12);
// Gün batımı: sıcak, açık akorlar. Gece: daha pes ve dingin.
const DAY = [[50, 57, 62, 66, 69], [47, 54, 62, 66, 73], [43, 55, 59, 62, 69], [45, 52, 59, 64, 69]], NIGHT = [[47, 54, 59, 62, 66], [43, 50, 59, 62, 66], [40, 52, 55, 62, 66], [45, 52, 57, 61, 64]];
const BELL = [74, 76, 78, 81, 83, 86, 88];

export class Sound {
  constructor(ctx, settings) {
    this.ctx = ctx; this.rpm = 800; this.gear = 0; this.shift = 0; this.gust = 0; this.gt = 0; this.bar = 0; this.nextBar = 0; this.nextBell = 0; this.plank = 0; this.night = 0; this.hit = 0; this.time = 0; this.crank = 0; this.flare = 0; this.press = 0;
    const G = (v, to) => { const g = ctx.createGain(); g.gain.value = v; g.connect(to); return g; };
    const F = (type, f, q, to) => { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; b.connect(to); return b; };
    const loop = (buf, to, off = 0) => { const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true; s.connect(to); s.start(0, off); return s; };
    const lim = ctx.createDynamicsCompressor(); lim.threshold.value = -16; lim.ratio.value = 10; lim.attack.value = 0.002; lim.release.value = 0.22; lim.connect(ctx.destination);
    const lowcut = F('highpass', 48, 0.7, lim); this.master = G(0, F('highpass', 40, 0.7, lowcut)); // hoparlörü boşuna yoran derin sesler atılır
    this.fx = G(settings.sound ? 1 : 0, this.master); this.music = G(settings.music ? 1 : 0, this.master);
    this.cabin = F('lowpass', 16000, 0.4, this.fx);           // sürücü kamerasında dışarısı boğuk
    // Motor: rölanti ve yüksek devir döngüleri, yük altında açılan süzgeç
    this.engF = F('lowpass', 500, 0.7, this.fx);
    const eb = G(1, this.engF); this.crankG = G(0.62, F('lowpass', 3600, 0.5, this.fx)); this.lastStep = 0;
    this.eng = [[900, 0.15, 11], [2300, 0.75, 12]].map(([rpm, ro, seed]) => { const g = G(0, eb); return { rpm, g, s: loop(engine(ctx, rpm, ro, seed), g) }; });
    // Kar, zemin uğultusu, rüzgâr, şelale
    const noise = pink(ctx); this.noise = noise; this.crankBuf = starter(ctx);
    const pres = F('peaking', 1500, 0.6, this.cabin); pres.gain.value = 5; this.snowIn = G(0.68, F('highpass', 105, 0.6, pres)); // telefon hoparlöründe de duyulsun
    this.snowG = G(0, this.snowIn); this.steps = [];
    this.ready = snowSteps(ctx).then((s) => { this.snow = loop(snowBed(ctx, s), this.snowG); this.steps = s; }).catch((e) => console.warn('Kar sesi çözülemedi, karsız devam ediliyor:', e));
    this.iceG = G(0, F('bandpass', 2600, 0.8, this.cabin)); loop(noise, this.iceG, 1.1);
    this.rumG = G(0, F('lowpass', 110, 0.8, this.fx)); loop(noise, this.rumG, 2.2);
    this.windF = F('bandpass', 420, 0.55, this.cabin); this.windG = G(0, this.windF); loop(noise, this.windG, 3.1);
    this.fallF = F('lowpass', 1500, 0.3, this.cabin); this.fallG = G(0, this.fallF); loop(noise, this.fallG, 0.6);
    // Müzik
    const rev = ctx.createConvolver(); rev.buffer = hall(ctx); rev.connect(G(0.55, this.music));
    this.padF = F('lowpass', 850, 0.5, this.music); this.padF.connect(rev); this.pad = G(0.055, this.padF);
    this.bell = G(0.05, this.music); this.bell.connect(rev);
  }

  set(p, v, t = 0.06) { p.setTargetAtTime(v, this.ctx.currentTime, t); }
  volume(on) { this.set(this.master.gain, on ? 0.44 : 0, on ? 0.35 : 0.05); }
  toggle(kind, on) { this.set((kind === 'music' ? this.music : this.fx).gain, on ? 1 : 0, 0.15); }

  /** Marşa bas: dişli döner, sonra motor tutuşup kısa bir an devirlenir. */
  ignite() {
    const c = this.ctx, s = c.createBufferSource(); s.buffer = this.crankBuf; s.connect(this.crankG); s.start(c.currentTime + 0.02); this.crank = CRANK; this.rpm = 420;
  }
  /** Karın tek bir ezilişi (gerçek kayıt). */
  step(gain, rate) {
    const c = this.ctx, s = c.createBufferSource(), g = c.createGain(), k = Math.floor(Math.random() * (this.steps.length - 1)); this.lastStep = k >= this.lastStep ? k + 1 : k; // aynısı iki kez çalmaz
    s.buffer = this.steps[this.lastStep]; s.playbackRate.value = rate; g.gain.value = gain; s.connect(g); g.connect(this.snowIn); s.start();
  }

  /** Tok vuruş: tümsek, çarpma, köprü tahtası. */
  thump(f, len, gain, click = 0.3) {
    const c = this.ctx, t = c.currentTime + 0.004, o = c.createOscillator(), g = c.createGain();
    o.frequency.setValueAtTime(f * 1.7, t); o.frequency.exponentialRampToValueAtTime(f, t + 0.05);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0004, t + len); o.connect(g); g.connect(this.fx); o.start(t); o.stop(t + len + 0.02);
    if (click) this.puff(900, 0.05, gain * click, 1.2);
  }
  puff(f, len, gain, q = 0.7) {
    const c = this.ctx, t = c.currentTime + 0.004, s = c.createBufferSource(), b = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.noise; b.type = 'bandpass'; b.frequency.value = f; b.Q.value = q;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + len * 0.15); g.gain.exponentialRampToValueAtTime(0.0004, t + len);
    s.connect(b); b.connect(g); g.connect(this.cabin); s.start(t, Math.random() * 4); s.stop(t + len + 0.02);
  }

  /** st: fizik anlık görüntüsü. env: { inside, night, depth, deck, fall (m), falling, impact, bump, wipe } */
  update(dt, st, env) {
    if (dt <= 0) return;
    this.time += dt;
    const v = Math.abs(st[S.SPEED]), load = st[S.THROTTLE], ins = env.inside; let slip = 0;
    for (let i = 0; i < 4; i++) slip = Math.max(slip, st[S.WHEEL + i * 5 + 3] * Math.min(1, st[S.WHEEL + i * 5 + 4] * 0.4));
    // Otomatik şanzıman: gaza göre geç ya da erken vites
    const up = lerp(0.62, 0.9, load), r = v / TOP[this.gear];
    if (this.shift > 0) this.shift -= dt;
    else if (r > up && this.gear < 4 && st[S.GEAR] > 0) { this.gear++; this.shift = 0.28; } else if (this.gear > 0 && v / TOP[this.gear - 1] < up - 0.26) { this.gear--; this.shift = 0.2; }
    if (this.crank > 0 && (this.crank -= dt) <= 0) { this.flare = 1; this.thump(66, 0.22, 0.4, 0.5); }
    const dead = this.crank > 0; if (this.flare > 0) this.flare = Math.max(0, this.flare - dt * 1.15);
    const goal = dead ? 420 : Math.max(780 + 1500 * smoothstep(0.25, 0.9, this.flare), (v / TOP[this.gear]) * 3600, 780 + load * (700 + 700 * (1 - smoothstep(0, 5, v))) + slip * load * 500);
    this.rpm += (goal - this.rpm) * (1 - Math.exp(-dt * (this.flare > 0.5 ? 13 : this.shift > 0 ? 11 : 6)));
    const pull = load * (this.shift > 0 ? 0.35 : 1), mix = smoothstep(1100, 2400, this.rpm + pull * 350), eg = dead ? 0 : 0.17 + 0.20 * pull + 0.05 * mix + 0.2 * this.flare;
    const flutter = 1 + 0.022 * Math.sin(this.time * 0.61) * Math.sin(this.time * 0.23 + 1) + 0.008 * Math.sin(this.time * 9) + 0.006 * Math.sin(this.time * 23.7);
    this.eng.forEach((e, i) => { this.set(e.s.playbackRate, (this.rpm / e.rpm) * flutter, 0.03); this.set(e.g.gain, eg * Math.sqrt(i ? mix : 1 - mix)); });
    this.set(this.engF.frequency, (260 + pull * 1500 + this.rpm * 0.16) * (ins ? 0.62 : 1));
    // Kar ve zemin
    const dep = clamp(env.depth, 0, 1), deck = env.deck ? 1 : 0, roll = smoothstep(0, 6, v);
    // Yavaşta tek tek ezilişler duyulur; hızlandıkça kesintisiz ezişe karışır. Perde hızla neredeyse değişmez.
    const hard = 0.5 - st[S.LOOSE], fresh = 0.6 + 0.4 * st[S.FRESH], bed = smoothstep(1.2, 7, v);
    this.set(this.snowG.gain, dep * fresh * bed * (0.62 + Math.min(v, 22) * 0.018) + slip * dep * 0.10);
    if (this.snow) this.set(this.snow.playbackRate, 0.9 + v * 0.007 + hard * 0.12, 0.3);          // sert kar biraz daha tiz ezilir
    if (this.steps.length && dep > 0.05 && !deck) { this.press += (v + slip * 0.8) * dt; const gap = Math.max(0.46, v * 0.085);
      if (this.press > gap) { this.press = -gap * 0.35 * Math.random(); this.step(dep * fresh * (0.75 - 0.45 * bed) * (0.65 + Math.random() * 0.5) * smoothstep(0, 1.2, v + slip), 0.86 + Math.random() * 0.24 + v * 0.004 + hard * 0.12); } }
    this.set(this.iceG.gain, roll * (1 - dep) * (1 - deck) * 0.16); this.set(this.rumG.gain, roll * (0.13 + v * 0.009 + deck * 0.3) * (ins ? 1.25 : 0.8));
    this.set(this.cabin.frequency, ins ? 1500 : 15000, 0.15);
    // Rüzgâr: kendi kendine esen, hızla artan
    this.gt -= dt; if (this.gt <= 0) { this.gt = 1.5 + Math.random() * 3.5; this.gust = Math.random(); }
    const sto = env.storm || 0; this.set(this.windG.gain, (0.10 + 0.13 * this.gust + 0.0013 * v * v + sto * (0.16 + 0.16 * this.gust)) * (ins ? 1.5 : 1) * (1 - 0.8 * env.cover), 1.1); this.set(this.windF.frequency, 300 + 330 * this.gust + v * 16 + sto * 180, 1.1);
    if (env.flap && (this.flapT = (this.flapT || 0) - dt) <= 0) { this.flapT = 0.045 + Math.random() * 0.03; this.puff(700 + Math.random() * 700, 0.05, Math.min(0.12, 0.03 + env.flap * 0.012), 0.9); } // havalanan kuşların kanat sesi
    const n = 1 - smoothstep(12, 190, env.fall); this.set(this.fallG.gain, n * n * 0.8, 0.3); this.set(this.fallF.frequency, 500 + 2600 * n, 0.3);
    // Tek seferlik vuruşlar
    this.hit -= dt;
    if (env.impact > 0.12 && this.hit <= 0) { this.hit = 0.25; this.thump(62, 0.3, Math.min(0.8, 0.25 + env.impact), 0.8); }
    else if (env.bump > 5.5 && this.hit <= 0) { this.hit = 0.3; this.thump(74, 0.16, Math.min(0.34, env.bump * 0.025), 0.35); }
    if (deck) { this.plank += v * dt; if (this.plank > 0.95) { this.plank %= 0.95; this.thump(96 + Math.random() * 34, 0.1, 0.10 + Math.min(0.14, v * 0.012), 0.5); } }
    if (env.wipe && ins) this.puff(1700, 0.55, 0.035, 0.9);
    this._music(env.night);
  }

  _music(night) {
    const c = this.ctx, t = c.currentTime; this.night = night;
    if (t + 0.4 > this.nextBar) {
      const at = Math.max(t + 0.05, this.nextBar), len = 9.5, ch = (night > 0.5 ? NIGHT : DAY)[this.bar++ % 4]; this.nextBar = at + len - 1.5; this.chord = ch;
      ch.forEach((n, i) => [-4, 4].forEach((det) => {
        const o = c.createOscillator(), g = c.createGain(); o.type = i ? 'triangle' : 'sine'; o.frequency.value = midi(n); o.detune.value = det + (i - 2);
        g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(i ? 0.8 : 1.1, at + 3 + i * 0.35); g.gain.setValueAtTime(i ? 0.8 : 1.1, at + len - 3.2); g.gain.linearRampToValueAtTime(0, at + len);
        o.connect(g); g.connect(this.pad); o.start(at); o.stop(at + len + 0.05);
      }));
      this.set(this.padF.frequency, 600 + Math.random() * 500, 3);
    }
    if (t > this.nextBell) {
      // Seyrek, akorla uyumlu çan sesleri
      this.nextBell = t + 1.1 + Math.random() * 4.2; if (Math.random() < 0.3) this.nextBell += 5;
      const pc = this.chord.map((n) => n % 12), pool = BELL.filter((n) => pc.includes(n % 12) || Math.random() < 0.2), n = (pool.length ? pool : BELL)[Math.floor(Math.random() * (pool.length || BELL.length))] - (night > 0.5 ? 12 : 0), a = 0.4 + Math.random() * 0.6;
      for (const [m, k, d] of [[1, 1, 2.6], [2.001, 0.32, 1.5], [3.01, 0.12, 0.7]]) {
        const o = c.createOscillator(), g = c.createGain(); o.frequency.value = midi(n) * m; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(a * k, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0003, t + d); o.connect(g); g.connect(this.bell); o.start(t); o.stop(t + d + 0.05);
      }
    }
  }
}
