// Kabinin canlı parçaları: ön cama konan kar ve silecekler, yol ekranı.
import * as THREE from 'three';
import { MeshBuilder } from '../core/MeshBuilder.js';
import { MOOD } from '../world/atmosphere.js';
import { NOISE } from '../world/noise.js';
import { SUN_DIR, trailX, trailFrame } from '../world/path.js';

const SLOPE = Math.atan2(0.52, 0.72);          // ön camın geriye yatışı
const PIVOTS = [[0.46, 0.1], [-0.2, 0.1]], ARM = 0.56, SWEEP = 1.72, REST = 1.42; // açı: 0 = dik, + = sürücünün soluna... (-x)

export class Cockpit {
  constructor(root, cockpit) {
    // Cam düzlemi: x sağ-sol, y cam boyunca yukarı, z dışarı
    this.pane = new THREE.Group(); this.pane.position.set(0, 1.12, 0.94); this.pane.rotation.x = -SLOPE;
    root.add(this.pane);
    const b = new MeshBuilder();
    b.tube([0, 0, 0], [0, 0.34, 0.008], 0.009, 0x171a28, 5).rbox(0.016, 0.44, 0.016, 0, 0.35, 0.0, 0x10121c, 0.006).add(new THREE.SphereGeometry(0.02, 8, 6), 0x171a28, {}, true);
    const geo = b.build(), mat = new THREE.MeshLambertMaterial({ vertexColors: true });
    this.wipers = PIVOTS.map(([x, y]) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, 0.035); this.pane.add(m); return m; });

    this.u = { uT: { value: 0 }, uCycle: { value: 6 }, uWet: { value: 1 }, uNoise: NOISE, uNight: MOOD.night, uSun: { value: new THREE.Vector3() }, uSnow: { value: 1 } };
    const g = new THREE.PlaneGeometry(1.56, 0.9).translate(0, 0.45, 0);
    this.glass = new THREE.Mesh(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: this.u, side: THREE.DoubleSide,
      vertexShader: 'varying vec2 vP; varying vec3 vW; void main(){ vP = position.xy; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz - cameraPosition; gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: `varying vec2 vP; varying vec3 vW; uniform float uT, uCycle, uNight, uSnow; uniform sampler2D uNoise; uniform vec3 uSun;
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
          if (al < 0.005) discard; gl_FragColor = vec4(c, min(al, 0.9));
          #include <colorspace_fragment>
        }`,
    }));
    this.glass.position.z = 0.012; this.glass.renderOrder = 25; this.glass.frustumCulled = false;
    this.pane.add(this.glass);
    this.u.uSun.value.set(...SUN_DIR);
    this._screen(cockpit);
    this.t = 2;
  }

  _screen(cockpit) {
    const c = (this.canvas = document.createElement('canvas')); c.width = 320; c.height = 168;
    this.tex = new THREE.CanvasTexture(c); this.tex.colorSpace = THREE.SRGBColorSpace; this.tex.generateMipmaps = false; this.tex.minFilter = THREE.LinearFilter;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(0.292, 0.15), new THREE.MeshBasicMaterial({ map: this.tex, fog: false }));
    m.position.set(-0.08, 1.158, 0.5035); m.rotation.set(0.15, Math.PI, 0, 'YXZ'); cockpit.add(m);
    this.next = 0;
  }

  /** Yol ekranı: önümüzdeki kıvrımlar, bölge adı, kalan yol. */
  _draw(info) {
    const g = this.canvas.getContext('2d'), { pos, heading, name, route, next } = info, S = 0.42;
    g.fillStyle = '#141b40'; g.fillRect(0, 0, 320, 168);
    const cs = Math.cos(heading), sn = Math.sin(heading), P = (x, z) => { const dx = x - pos.x, dz = z - pos.z; return [88 - (dx * cs - dz * sn) * S, 132 - (dx * sn + dz * cs) * S]; };
    g.save(); g.beginPath(); g.rect(0, 0, 176, 168); g.clip();
    g.strokeStyle = 'rgba(143,178,255,.16)'; g.lineWidth = 1; for (const r of [50, 125, 200]) { g.beginPath(); g.arc(88, 132, r * S * 1.5, 0, 7); g.stroke(); }
    const dir = Math.cos(heading - trailFrame(pos.z).heading) < 0 ? -1 : 1;
    for (const [w, col] of [[11, '#3a4a92'], [5, '#ffcf8a']]) { g.strokeStyle = col; g.lineWidth = w; g.lineJoin = g.lineCap = 'round'; g.beginPath(); for (let d = -110; d <= 420; d += 10) { const z = pos.z + d * dir, p = P(trailX(z), z); d === -110 ? g.moveTo(...p) : g.lineTo(...p); } g.stroke(); }
    g.fillStyle = '#e5383f'; g.strokeStyle = '#fff'; g.lineWidth = 3; g.beginPath(); g.moveTo(88, 119); g.lineTo(98, 142); g.lineTo(88, 136); g.lineTo(78, 142); g.closePath(); g.stroke(); g.fill();
    g.restore();
    const font = (w, s) => { g.font = `${w} ${s}px "Baloo 2", ui-rounded, system-ui, sans-serif`; };
    g.textBaseline = 'alphabetic'; g.textAlign = 'left'; g.fillStyle = '#fff';
    let s = 25; const lines = name.split(' '), L = lines.length > 2 ? [lines.slice(0, 2).join(' '), lines.slice(2).join(' ')] : lines;
    font(800, s); while (s > 13 && Math.max(...L.map((t) => g.measureText(t).width)) > 130) font(800, --s);
    L.forEach((t, i) => g.fillText(t, 184, 38 + i * s * 1.05));
    font(600, 17); g.fillStyle = '#9fb6ff'; g.fillText('Yol', 184, 104); g.fillText('Sonraki', 184, 142);
    font(800, 19); g.fillStyle = '#ffcf8a'; g.textAlign = 'right'; g.fillText(route, 312, 104); g.fillText(next, 312, 142);
    this.tex.needsUpdate = true;
  }

  update(dt, inside, speed, snow, info) {
    this.glass.visible = inside; this.u.uSnow.value = snow;
    const cyc = this.u.uCycle.value;
    this.t += dt; if (this.t > cyc) { this.t -= cyc; this.u.uCycle.value = speed > 6 ? 4.6 : 7; if (this.t > this.u.uCycle.value) this.t = 0; }
    this.u.uT.value = this.t;
    const k = this.t < 1.24 ? 0.5 - 0.5 * Math.cos((Math.min(this.t, 1.24 - this.t) / 0.62) * Math.PI) : 0;
    for (const w of this.wipers) w.rotation.z = REST - k * SWEEP;
    if (inside && (this.next -= dt) <= 0) { this.next = 0.2; this._draw(info()); }
  }
}
