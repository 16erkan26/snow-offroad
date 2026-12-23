// Dikiz aynasına asılı kalp. Gerçek sarkaç: aracın ivmesi, eğimi ve tümsekler sallar, ip boyu sabittir.
import * as THREE from 'three';
import { sdfGeometry } from '../core/Sdf.js';
import { MIRROR } from './Mirrors.js';

const S = 0.128, STRING = 0.05, LEN = STRING + 0.075, SPAN = 1.32;
const DOWN = new THREE.Vector3(0, -1, 0), _q = new THREE.Quaternion(), _g = new THREE.Vector3(), _d = new THREE.Vector3();

/** Düz kalp eğrisi (birim ölçek, ucu y=0). */
function heart(x, y) {
  x = Math.abs(x);
  if (y + x > 1) return Math.hypot(x - 0.25, y - 0.75) - 0.35355;
  const m = 0.5 * Math.max(x + y, 0); return Math.sqrt(Math.min(x * x + (y - 1) ** 2, (x - m) ** 2 + (y - m) ** 2)) * Math.sign(x - y);
}

export class Charm {
  constructor(parent, envMap) {
    this.pivot = new THREE.Group(); this.pivot.position.set(MIRROR.x, MIRROR.y - MIRROR.h / 2 + 0.004, MIRROR.z - 0.012); parent.add(this.pivot);
    this.text = 'mikomeli'; this.color = '#dc1f30'; const r = 0.0125, T = 0.004;
    const geo = sdfGeometry((x, y, z) => { const a = heart(x / S, y / S) * S * 0.95 + r, b = Math.abs(z) - T; return Math.hypot(Math.max(a, 0), Math.max(b, 0)) + Math.min(Math.max(a, b), 0) - r; }, [-0.092, -0.012, -0.024], [0.092, 0.152, 0.024], 0.0062);
    const c = (this.canvas = document.createElement('canvas')); c.width = c.height = 512;
    this.tex = new THREE.CanvasTexture(c); this.tex.colorSpace = THREE.SRGBColorSpace; this.tex.anisotropy = 4;
    this.mat = new THREE.MeshStandardMaterial({ envMap, color: 0xffffff, roughness: 0.22, metalness: 0 });
    this.edge = { value: new THREE.Color(0.66, 0.012, 0.030) };
    this.mat.customProgramCacheKey = () => 'kalp';
    this.mat.onBeforeCompile = (s) => {
      s.uniforms.uHeart = { value: this.tex }; s.uniforms.uEdge = this.edge;
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vHp, vHn;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvHp = position; vHn = normal;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vHp, vHn; uniform sampler2D uHeart; uniform vec3 uEdge;')
        .replace('#include <color_fragment>', `vec2 hu = vec2(0.5 + (vHn.z < 0.0 ? -1.0 : 1.0) * vHp.x / ${(S * SPAN).toFixed(4)}, vHp.y / ${(S * SPAN).toFixed(4)} + 0.09);
vec3 hc = mix(uEdge, texture2D(uHeart, hu).rgb, smoothstep(0.45, 0.8, abs(vHn.z))); diffuseColor.rgb = hc;`)
        .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += hc * 0.20;'); // ters ışıkta da yazı okunur
    };
    this.heart = new THREE.Mesh(geo, this.mat); this.heart.position.y = -STRING - S * 0.985;
    const string = new THREE.Mesh(new THREE.CylinderGeometry(0.0011, 0.0011, STRING + 0.012, 6).translate(0, -(STRING + 0.012) / 2, 0), new THREE.MeshLambertMaterial({ color: 0xe9dcc6 }));
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.0055, 0.0013, 6, 16).translate(0, -STRING - 0.004, 0), new THREE.MeshStandardMaterial({ envMap, color: 0xe8d9a8, metalness: 1, roughness: 0.25 }));
    this.ring = ring; this.twist = new THREE.Group(); this.twist.add(this.heart, ring); this.pivot.add(string, this.twist);
    this.p = new THREE.Vector3(0, -LEN, 0); this.v = new THREE.Vector3(); this.a = 0; this.w = 0;
    this._draw(); document.fonts?.load?.('800 80px "Baloo 2"', 'mikomeli').then(() => this._draw(), () => {});
  }

  /** Kalbin rengi ve üstündeki yazı. */
  dress(color, text) { if (color === this.color && text === this.text) return; this.color = color; this.text = text; this._draw(); }

  _draw() {
    const TEXT = this.text, C = new THREE.Color(this.color), tone = (k) => `#${(k > 0 ? C.clone().lerp(new THREE.Color(1, 1, 1), k) : C.clone().multiplyScalar(1 + k)).getHexString()}`; if (this.color === '#dc1f30') this.edge.value.setRGB(0.66, 0.012, 0.030); else this.edge.value.copy(C).multiplyScalar(0.92);
    const g = this.canvas.getContext('2d'), k = 512 / SPAN, Y = (y) => 512 - (y / SPAN + 0.09) * 512;
    const f = g.createRadialGradient(170, 170, 20, 256, 260, 330); f.addColorStop(0, tone(0.14)); f.addColorStop(0.5, this.color); f.addColorStop(1, tone(-0.5)); g.fillStyle = f; g.fillRect(0, 0, 512, 512);
    // Kenarda beyaz dikiş
    g.strokeStyle = 'rgba(255,255,255,.8)'; g.lineWidth = 4; g.setLineDash([13, 9]); g.beginPath();
    const s = 0.84, X = (x) => 256 + x * s * k, V = (y) => Y(0.52 + (y - 0.52) * s); g.moveTo(X(0), V(0)); g.lineTo(X(0.5), V(0.5)); g.arc(X(0.25), V(0.75), 0.35355 * s * k, Math.PI / 4, -Math.PI * 3 / 4, true); g.arc(X(-0.25), V(0.75), 0.35355 * s * k, -Math.PI / 4, Math.PI * 3 / 4, true); g.closePath(); g.stroke(); g.setLineDash([]);
    let z = 130; const font = () => { g.font = `800 ${z}px "Baloo 2", ui-rounded, "SF Pro Rounded", system-ui, sans-serif`; }; font(); while (z > 30 && g.measureText(TEXT).width > 372) { z -= 2; font(); }
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round'; g.lineWidth = 9; g.strokeStyle = tone(-0.72); g.strokeText(TEXT, 256, Y(0.70)); g.fillStyle = '#fff'; g.fillText(TEXT, 256, Y(0.70));
    this.tex.needsUpdate = true;
  }

  reset() { this.p.set(0, -LEN, 0); this.v.set(0, 0, 0); this.a = this.w = 0; }

  /** quat: aracın yönü; ivme: araç eksenlerinde (m/sn²). */
  update(dt, quat, ax, ay, az, speed) {
    if (dt <= 0) return;
    _g.set(0, -9.81, 0).applyQuaternion(_q.copy(quat).invert()); _g.x -= ax; _g.y -= ay * 0.7; _g.z -= az;
    this.t = (this.t || 0) + dt; const shake = Math.min(1, speed / 14) * 0.5; _g.x += Math.sin(this.t * 17.3) * shake; _g.z += Math.sin(this.t * 13.9 + 1) * shake; // zemin titremesi
    const n = Math.max(1, Math.ceil(dt / 0.005)), h = dt / n, { p, v } = this;
    for (let i = 0; i < n; i++) {
      v.addScaledVector(_g, h).multiplyScalar(1 - 1.5 * h); p.addScaledVector(v, h);
      const l = p.length(); _d.copy(p).divideScalar(l); p.copy(_d).multiplyScalar(LEN); v.addScaledVector(_d, -v.dot(_d));      // ip gergin
      if (_d.z > 0.62) { p.z = 0.62 * LEN; p.y = -Math.sqrt(Math.max(1e-6, LEN * LEN - p.z * p.z - p.x * p.x)); if (v.z > 0) v.z *= -0.35; } // ön cama değmez
      this.w += (-46 * this.a - 1.3 * this.w + ax * 3.2 + v.x * 9) * h; this.a += this.w * h;                                      // kendi ekseninde burulma
    }
    this.a = Math.max(-1.1, Math.min(1.1, this.a));
    this.pivot.quaternion.setFromUnitVectors(DOWN, _d.copy(p).normalize()); this.twist.rotation.y = this.a;
  }
}
