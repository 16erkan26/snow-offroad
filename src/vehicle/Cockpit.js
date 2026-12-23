// Kabinin canlı parçaları: ön cama konan kar ve silecekler, yol ekranı.
import * as THREE from 'three';
import { MeshBuilder } from '../core/MeshBuilder.js';
import { MOOD } from '../world/atmosphere.js';
import { NOISE } from '../world/noise.js';
import { SUN_DIR, trailX, trailFrame } from '../world/path.js';

const SLOPE = Math.atan2(0.52, 0.72);          // ön camın geriye yatışı
const PIVOTS = [[0.46, 0.1], [-0.2, 0.1]], ARM = 0.56, SWEEP = 1.72, REST = 1.42; // açı: 0 = dik, + = sürücünün soluna... (-x)

/** Kadran açıları: 0-140 km/s ve 0-6 (x1000 d/dk) aynı yayı kullanır. */
const DIAL = { sweep: 2.25, x: 0.083, r: 0.06 }, angle = (k) => (k * 2 - 1) * DIAL.sweep;

export class Cockpit {
  constructor(root, cockpit) {
    // Cam düzlemi: x sağ-sol, y cam boyunca yukarı, z dışarı
    this.pane = new THREE.Group(); this.pane.position.set(0, 1.12, 0.94); this.pane.rotation.x = -SLOPE;
    root.add(this.pane);
    const b = new MeshBuilder();
    b.tube([0, 0, 0], [0, 0.34, 0.008], 0.009, 0x171a28, 5).rbox(0.016, 0.44, 0.016, 0, 0.35, 0.0, 0x10121c, 0.006).add(new THREE.SphereGeometry(0.02, 8, 6), 0x171a28, {}, true);
    const geo = b.build(), mat = new THREE.MeshLambertMaterial({ vertexColors: true });
    this.wipers = PIVOTS.map(([x, y]) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, 0.035); this.pane.add(m); return m; });

    this.u = { uT: { value: 0 }, uCycle: { value: 6 }, uWet: { value: 1 }, uNoise: NOISE, uNight: MOOD.night, uSun: { value: new THREE.Vector3() }, uSnow: { value: 1 }, uFog: { value: 0 }, uPile: { value: 0 } };
    const g = new THREE.PlaneGeometry(1.56, 0.9).translate(0, 0.45, 0);
    this.glass = new THREE.Mesh(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: this.u, side: THREE.DoubleSide,
      vertexShader: 'varying vec2 vP; varying vec3 vW; void main(){ vP = position.xy; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz - cameraPosition; gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: `varying vec2 vP; varying vec3 vW; uniform float uT, uCycle, uNight, uSnow, uFog, uPile; uniform sampler2D uNoise; uniform vec3 uSun;
        float h(vec2 p){ return fract(sin(dot(p, vec2(12.99, 78.23))) * 43758.5); }
        // Silecek bu noktadan geçeli kaç saniye oldu? (-1: hiç uğramaz)
        float since(vec2 c){ vec2 d = vP - c; float r = length(d); if (r < 0.13 || r > ${ARM.toFixed(2)}) return -1.0;
          float a = atan(-d.x, d.y), k = (${REST.toFixed(2)} - a) / ${SWEEP.toFixed(2)}; if (k < 0.0 || k > 1.0) return -1.0;
          float t1 = acos(1.0 - 2.0 * k) / 3.14159 * 0.62, t2 = 1.24 - t1, t = uT;
          return t > t2 ? t - t2 : t > t1 ? t - t1 : t + uCycle - t2; }
        void main(){
          float a = since(vec2(${PIVOTS[0].join()})), b = since(vec2(${PIVOTS[1].join()})), s = max(a, b); if (a >= 0.0 && b >= 0.0) s = min(a, b);
          bool swept = s >= 0.0; float age = swept ? s / uCycle : 1.0; vec3 V = normalize(vW);
          float n = texture2D(uNoise, vP * 1.3).r, f = texture2D(uNoise, vP * 5.0).a;
          float al = 0.0;
          // Cama düşen taneler: iki boy, silindikçe yeniden birikir
          for (int i = 0; i < 2; i++) { float q = i == 0 ? 26.0 : 60.0; vec2 id = floor(vP * q), p = fract(vP * q) - 0.5; float r = h(id + float(i) * 9.0);
            p += (vec2(h(id + 2.0), h(id + 5.0)) - 0.5) * 0.5; float born = h(id + 13.0);
            al = max(al, step(i == 0 ? 0.80 : 0.72, r) * smoothstep(born, born + 0.06, age * 1.05) * smoothstep(0.24, 0.05, length(p) + (f - 0.5) * 0.18) * (i == 0 ? 0.62 : 0.45) * uSnow); }
          // Kenarlarda buz çiçeği ve silinmeyen kar birikintisi
          float edge = max(abs(vP.x) - 0.52, max(0.16 - vP.y, vP.y - 0.76)) + (n - 0.5) * 0.22; if (swept) edge -= 0.10;
          al = max(al, smoothstep(0.03, 0.26, edge) * (0.45 + 0.55 * f) * 0.75);
          if (swept) al = max(al, (1.0 - smoothstep(0.0, 0.5, s)) * 0.10 * smoothstep(0.35, 0.7, texture2D(uNoise, vec2(length(vP - vec2(${PIVOTS[0].join()})) * 6.0, 0.3)).r)); // süpürme izi
          float glare = pow(max(dot(V, uSun), 0.0), 10.0) * (1.0 - uNight);
          vec3 c = mix(mix(vec3(0.62, 0.68, 0.95), vec3(1.25, 0.86, 0.70), glare), vec3(0.16, 0.21, 0.40), uNight);
          al += glare * 0.10 * (0.5 + n);                                                       // tozlu camda güneş
          // Silecek kapalıyken camı örten kar; ilk süpürüşte açılır
          float pile = uPile * (swept ? smoothstep(uCycle * 0.45, uCycle * 0.6, s) : 1.0); al = max(al, 0.86 * smoothstep(1.0 - pile * 1.25, 1.35 - pile * 1.25, n * 0.45 + f * 0.35 + (0.5 - 0.35 * vP.y)));
          // İçeriden buğu: yukarıdan ve kenarlardan basar, sıcak hava alttan açar
          float ft = 0.10 + 0.42 * (1.0 - smoothstep(0.1, 0.8, vP.y + (n - 0.5) * 0.3)) * smoothstep(0.75, 0.2, abs(vP.x)), fg = smoothstep(ft, ft + 0.45, uFog) * (0.60 + 0.10 * f);
          c = mix(c, mix(vec3(0.74, 0.76, 0.93), vec3(0.13, 0.17, 0.31), uNight), fg * 0.8); al = al + (1.0 - al) * fg;
          if (al < 0.005) discard; gl_FragColor = vec4(c, min(al, 0.9));
          #include <colorspace_fragment>
        }`,
    }));
    this.glass.position.z = 0.012; this.glass.renderOrder = 25; this.glass.frustumCulled = false;
    this.pane.add(this.glass);
    this.u.uSun.value.set(...SUN_DIR);
    this._screen(cockpit); this._cluster(cockpit); this._sideGlass(cockpit);
    this.t = 2;
  }

  /** İki kadranlı gösterge: solda devir, sağda hız; ortada vites ve dijital hız. */
  _cluster(cockpit) {
    const W = 1024, H = 420, c = document.createElement('canvas'), g = c.getContext('2d'); c.width = W; c.height = H; const k = W / 0.336;
    const face = (tex) => new THREE.MeshBasicMaterial({ map: tex, fog: false }), texture = (cv) => { const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; };
    const paint = () => {
      g.fillStyle = '#080a12'; g.fillRect(0, 0, W, H);
      const dial = (x, max, step, sub, red, unit, div) => {
        const cx = W / 2 + x * k, cy = H / 2 - 4, R = DIAL.r * k; g.save(); g.translate(cx, cy);
        const f = g.createRadialGradient(0, 0, R * 0.2, 0, 0, R * 1.08); f.addColorStop(0, '#1b2136'); f.addColorStop(1, '#0a0d18'); g.fillStyle = f; g.beginPath(); g.arc(0, 0, R * 1.08, 0, 7); g.fill(); g.lineWidth = 7; g.strokeStyle = '#aeb6c9'; g.stroke(); g.lineWidth = 2; g.strokeStyle = '#3d4663'; g.beginPath(); g.arc(0, 0, R * 1.0, 0, 7); g.stroke();
        g.strokeStyle = '#e23b3b'; g.lineWidth = 9; g.beginPath(); g.arc(0, 0, R * 0.93, angle(red / max) - Math.PI / 2, angle(1) - Math.PI / 2); g.stroke();
        for (let v = 0; v <= max + 1e-6; v += step / sub) { const a = angle(v / max), big = Math.abs(v / step - Math.round(v / step)) < 1e-6, s = Math.sin(a), q = -Math.cos(a); g.strokeStyle = v >= red ? '#ff6a5e' : '#fff'; g.lineWidth = big ? 6 : 2.5; g.beginPath(); g.moveTo(s * R * 0.95, q * R * 0.95); g.lineTo(s * R * (big ? 0.80 : 0.87), q * R * (big ? 0.80 : 0.87)); g.stroke();
          if (big) { g.fillStyle = v >= red ? '#ff8a7e' : '#fff'; g.font = '800 34px "Baloo 2", system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(Math.round(v / div)), s * R * 0.63, q * R * 0.63 + 2); } }
        g.fillStyle = '#9fb6ff'; g.font = '600 24px "Baloo 2", system-ui, sans-serif'; g.fillText(unit, 0, R * 0.62); g.restore();
      };
      dial(-DIAL.x, 6000, 1000, 4, 5000, 'd/dk x1000', 1000); dial(DIAL.x, 140, 20, 2, 120, 'km/s', 1);
    };
    paint(); const tex = texture(c); document.fonts?.load?.('800 34px "Baloo 2"').then(() => { paint(); tex.needsUpdate = true; }, () => {});
    const G = new THREE.Group(); G.position.set(0.38, 1.203, 0.507); G.rotation.x = 0.16; cockpit.add(G);
    const plate = new THREE.Mesh(new THREE.PlaneGeometry(0.336, 0.138).rotateY(Math.PI), face(tex)); G.add(plate);
    const red = new THREE.MeshBasicMaterial({ color: 0xff4a3a, fog: false }), hub = new THREE.MeshBasicMaterial({ color: 0x1a1e2c, fog: false });
    const shape = new THREE.BufferGeometry(); shape.setAttribute('position', new THREE.Float32BufferAttribute([-0.0016, -0.013, 0, 0.0016, -0.013, 0, 0, 0.051, 0], 3));
    red.side = THREE.DoubleSide;
    this.needles = [1, -1].map((s) => { const n = new THREE.Mesh(shape, red), h = new THREE.Mesh(new THREE.CylinderGeometry(0.0085, 0.0095, 0.007, 18).rotateX(Math.PI / 2), hub); n.position.set(s * DIAL.x, 0.0013, -0.004); h.position.set(s * DIAL.x, 0.0013, -0.004); G.add(n, h); return n; });
    const d = (this.gearCanvas = document.createElement('canvas')); d.width = 96; d.height = 160; this.gearTex = texture(d);
    const p = new THREE.Mesh(new THREE.PlaneGeometry(0.0335, 0.056).rotateY(Math.PI), face(this.gearTex)); p.position.set(0, 0.002, -0.0012); G.add(p);
    this.shown = ''; this.rpm = 800;
  }

  _gear(gear, kmh) {
    const key = gear + kmh; if (key === this.shown) return; this.shown = key;
    const g = this.gearCanvas.getContext('2d'); g.fillStyle = '#080a12'; g.fillRect(0, 0, 96, 160); g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = gear === 'R' ? '#ffb526' : '#fff'; g.font = '800 74px "Baloo 2", system-ui, sans-serif'; g.fillText(gear, 48, 52); g.fillStyle = '#ffcf8a'; g.font = '800 42px "Baloo 2", system-ui, sans-serif'; g.fillText(kmh, 48, 124); this.gearTex.needsUpdate = true;
  }

  /** Yan camlar: köşelerde buz çiçeği, belli belirsiz gökyüzü yansıması. */
  _sideGlass(cockpit) {
    const P = []; for (const s of [1, -1]) { const v = (y, z) => [s * (0.782 - (y - 1.2) * 0.13), y, z], a = v(1.2, 0.86), b = v(1.79, 0.46), c = v(1.79, -1.8), d = v(1.2, -1.8); P.push(...a, ...b, ...c, ...a, ...c, ...d); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    this.side = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: this.u,
      vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `varying vec3 vP; uniform sampler2D uNoise; uniform float uNight, uSnow, uFog;
        float gap(float v, float a, float b){ return min(v - a, b - v); }
        void main(){ float e = min(min(vP.y - 1.165, 1.775 - vP.y), max(gap(vP.z, -0.13, 0.81 - (vP.y - 1.2) * 0.72), max(gap(vP.z, -0.95, -0.31), gap(vP.z, -1.79, -1.11)))); vec2 q = vP.zy;
          float n = texture2D(uNoise, q * 1.4).r, f = texture2D(uNoise, q * 6.0).a; if (e < 0.0) discard; float al = smoothstep(0.07, 0.0, e + (n - 0.5) * 0.11 + (vP.y - 1.215) * 0.12) * (0.6 + 0.4 * f) * (0.25 + 0.45 * uSnow);
          al += 0.05 * smoothstep(0.35, 0.65, fract((vP.z + vP.y * 0.8) * 1.1)) * smoothstep(1.0, 0.75, fract((vP.z + vP.y * 0.8) * 1.1)) * (1.0 - uNight); float ft = 0.12 + 0.35 * (1.0 - smoothstep(1.2, 1.7, vP.y)); al = max(al, smoothstep(ft, ft + 0.45, uFog) * (0.55 + 0.15 * n)); if (al < 0.005) discard;
          gl_FragColor = vec4(mix(vec3(0.80, 0.84, 1.02), vec3(0.18, 0.23, 0.42), uNight), min(al, 0.8));
          #include <colorspace_fragment>
        }` })); this.side.renderOrder = 24; cockpit.add(this.side);
  }

  _screen(cockpit) {
    const c = (this.canvas = document.createElement('canvas')); c.width = 320; c.height = 212;
    this.tex = new THREE.CanvasTexture(c); this.tex.colorSpace = THREE.SRGBColorSpace; this.tex.generateMipmaps = false; this.tex.minFilter = THREE.LinearFilter;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(0.296, 0.196), new THREE.MeshBasicMaterial({ map: this.tex, fog: false }));
    this.touch = m; m.position.set(-0.08, 1.207, 0.4605); m.rotation.set(-0.15, Math.PI, 0, 'YXZ'); cockpit.add(m);
    this.next = 0;
  }

  /** Dokunmatik düğmenin (0..3) dünya konumu. */
  keyAt(i, out) { return this.touch.localToWorld(out.set((-0.375 + i * 0.25) * 0.296, 0.40 * 0.196, 0)); }

  /** Ekranın üstündeki dört (altta pedal düğmeleri örtmesin) düğme: radyo, silecek, far, ısıtma. */
  _keys(g, cabin) {
    for (let i = 0; i < 4; i++) {
      const on = cabin?.lit(i), x = i * 80 + 40, y = 22; g.fillStyle = on ? '#ffcf8a' : '#26305f'; g.beginPath(); g.roundRect?.(i * 80 + 4, 3, 72, 38, 9); g.fill();
      g.strokeStyle = g.fillStyle = on ? '#2a2350' : '#9fb6ff'; g.lineWidth = 3.4; g.lineCap = 'round'; g.beginPath();
      if (i === 0) { g.moveTo(x - 7, y + 8); g.lineTo(x - 7, y - 10); g.lineTo(x + 9, y - 13); g.lineTo(x + 9, y + 5); g.stroke(); g.beginPath(); g.ellipse(x - 11, y + 8, 5, 4, 0, 0, 7); g.ellipse(x + 5, y + 5, 5, 4, 0, 0, 7); g.fill(); }
      else if (i === 1) { g.arc(x, y + 14, 27, -2.45, -0.69); g.moveTo(x, y + 13); g.lineTo(x + 11, y - 9); g.stroke(); }
      else if (i === 2) { g.arc(x + 3, y, 11, -Math.PI / 2, Math.PI / 2); g.closePath(); g.stroke(); g.beginPath(); for (const q of [-8, 0, 8]) { g.moveTo(x - 5, y + q); g.lineTo(x - 17, y + q + 3); } g.stroke(); }
      else { for (const q of [-12, 0, 12]) { g.moveTo(x + q, y + 12); g.bezierCurveTo(x + q - 9, y + 4, x + q + 9, y - 4, x + q, y - 12); } g.stroke(); }
    }
  }

  /** Yol ekranı: önümüzdeki kıvrımlar, bölge adı, kalan yol. */
  _draw(info, cabin) {
    const g = this.canvas.getContext('2d'), { pos, heading, name, route, next } = info, S = 0.42;
    g.fillStyle = '#141b40'; g.fillRect(0, 0, 320, 212); g.save(); g.translate(0, 44);
    const cs = Math.cos(heading), sn = Math.sin(heading), P = (x, z) => { const dx = x - pos.x, dz = z - pos.z; return [88 - (dx * cs - dz * sn) * S, 132 - (dx * sn + dz * cs) * S]; };
    g.save(); g.beginPath(); g.rect(0, 0, 176, 168); g.clip();
    g.strokeStyle = 'rgba(143,178,255,.16)'; g.lineWidth = 1; for (const r of [50, 125, 200]) { g.beginPath(); g.arc(88, 132, r * S * 1.5, 0, 7); g.stroke(); }
    const dir = Math.cos(heading - trailFrame(pos.z).heading) < 0 ? -1 : 1;
    for (const [w, col] of [[11, '#3a4a92'], [5, '#ffcf8a']]) { g.strokeStyle = col; g.lineWidth = w; g.lineJoin = g.lineCap = 'round'; g.beginPath(); for (let d = -110; d <= 420; d += 10) { const z = pos.z + d * dir, p = P(trailX(z), z); d === -110 ? g.moveTo(...p) : g.lineTo(...p); } g.stroke(); }
    if (info.road) { const R = info.road; g.strokeStyle = '#8fd2ff'; g.lineWidth = 4; g.setLineDash([7, 7]); g.beginPath(); for (let i = 0; i < R.length; i++) { const p = P(...R[i]); i ? g.lineTo(...p) : g.moveTo(...p); } g.stroke(); g.setLineDash([]); if (info.goal) { const p = P(...info.goal); g.fillStyle = '#8fd2ff'; g.beginPath(); g.arc(p[0], p[1], 6, 0, 7); g.fill(); } }
    g.fillStyle = '#e5383f'; g.strokeStyle = '#fff'; g.lineWidth = 3; g.beginPath(); g.moveTo(88, 119); g.lineTo(98, 142); g.lineTo(88, 136); g.lineTo(78, 142); g.closePath(); g.stroke(); g.fill();
    g.restore();
    const font = (w, s) => { g.font = `${w} ${s}px "Baloo 2", ui-rounded, system-ui, sans-serif`; };
    g.textBaseline = 'alphabetic'; g.textAlign = 'left'; g.fillStyle = '#fff';
    let s = 25; const lines = name.split(' '), L = lines.length > 2 ? [lines.slice(0, 2).join(' '), lines.slice(2).join(' ')] : lines;
    font(800, s); while (s > 13 && Math.max(...L.map((t) => g.measureText(t).width)) > 130) font(800, --s);
    L.forEach((t, i) => g.fillText(t, 184, 38 + i * s * 1.05));
    font(600, 17); g.fillStyle = '#9fb6ff'; g.fillText('Yol', 184, 104); g.fillText('Sonraki', 184, 142);
    font(800, 19); g.fillStyle = '#ffcf8a'; g.textAlign = 'right'; g.fillText(route, 312, 104); g.fillText(next, 312, 142);
    g.restore(); this._keys(g, cabin); this.tex.needsUpdate = true;
  }

  update(dt, inside, speed, snow, info, gear, rpm, cabin) {
    const off = cabin?.wiper === 2, fast = cabin?.wiper === 1; this.u.uFog.value = cabin?.fog || 0;
    this.glass.visible = inside; this.u.uSnow.value = snow;
    const cyc = this.u.uCycle.value;
    this.t += dt; if (this.t > cyc) { if (off) this.t = cyc; else { this.t = 0; this.u.uCycle.value = fast ? 1.9 : speed > 6 ? 4.6 : 7; } } else if (fast && cyc > 1.9 && this.t > 1.24) { this.t = 0; this.u.uCycle.value = 1.9; }
    if (cabin && !off && cabin.pile > 0 && this.t > 1.24 && this.t < cyc) cabin.pile = 0; this.u.uPile.value = cabin?.pile || 0;
    this.u.uT.value = this.t;
    const k = this.t < 1.24 ? 0.5 - 0.5 * Math.cos((Math.min(this.t, 1.24 - this.t) / 0.62) * Math.PI) : 0;
    for (const w of this.wipers) w.rotation.z = REST - k * SWEEP;
    if (inside) {
      const k = 1 - Math.exp(-dt * 12); this.rpm += (rpm - this.rpm) * k; this.kmh = (this.kmh || 0) + (speed * 3.6 - (this.kmh || 0)) * k;
      this.needles[0].rotation.z = angle(Math.min(1, this.rpm / 6000)); this.needles[1].rotation.z = angle(Math.min(1, this.kmh / 140)); this._gear(gear, String(Math.round(this.kmh)));
    }
    if (inside && (this.next -= dt) <= 0) { this.next = 0.2; this._draw(info(), cabin); }
  }
}
