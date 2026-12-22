// Yakından bakınca ortaya çıkan yüzey ayrıntısı: karda tane ve parıltı, ahşapta damar, taşta pürüz.
// Köşe renginden malzemeyi anlar; doku dosyası gerekmez. Uzakta kendiliğinden kapanır.
import { NOISE } from './noise.js';
import { MOOD } from './atmosphere.js';
import { SUN_DIR } from './path.js';

const SUN = `vec3(${SUN_DIR.map((n) => n.toFixed(5)).join(',')})`;

/** Lambert malzemeye ayrıntı ekler. sway: rüzgârda salınan ağaç. */
export function detail(m, { sway = false, time = { value: 0 }, scale = 1, fade = false } = {}) {
  m.customProgramCacheKey = () => `detail${sway}${scale}${fade}`;
  m.onBeforeCompile = (s) => {
    s.uniforms.uNoise = NOISE; s.uniforms.uNight = MOOD.night; s.uniforms.uTime = time;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vDp, vDn; uniform float uTime;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
vDn = normal; vDp = position;
#ifdef USE_INSTANCING
vDp *= length(instanceMatrix[1].xyz); vDp += fract(instanceMatrix[3].xyz * 0.37) * 5.0;
${sway ? `{ float ph = instanceMatrix[3].x * 0.05 + instanceMatrix[3].z * 0.04, w = max(position.y - 0.8, 0.0), g = 0.55 + 0.45 * sin(uTime * 0.31 + ph);
  transformed.x += w * w * 0.0016 * g * (sin(uTime * 1.15 + ph * 3.0) + 0.6); transformed.z += w * w * 0.0011 * g * cos(uTime * 0.93 + ph * 4.0);
  transformed.y += 0.012 * g * sin(uTime * 2.1 + position.x * 2.0 + position.z * 1.7 + ph) * length(position.xz); }` : ''}
#endif`);
    if (fade) { // geçiş hâlindeki örnek: renk yerine (ton, görünürlük, yön) taşır; iki düzey aynı ekran deseninde birbirini tamamlar
      s.vertexShader = s.vertexShader.replace('varying vec3 vDp, vDn;', 'varying vec3 vDp, vDn; varying vec2 vFade;').replace('#include <color_vertex>', 'vColor = vec4(color * instanceColor.r, 1.0); vFade = instanceColor.gb;');
      s.fragmentShader = s.fragmentShader.replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\n{ float n = fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(0.06711056, 0.00583715)))); if (vFade.y > 0.5 ? n > vFade.x : n <= vFade.x) discard; }').replace('#include <common>', 'varying vec2 vFade;\n#include <common>');
    }
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vDp, vDn; uniform sampler2D uNoise; uniform float uNight;
float dSnow, dNear; vec4 dT;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
{ float dist = length(vViewPosition); dNear = 1.0 - smoothstep(14.0, 55.0, dist);
  float lum = dot(diffuseColor.rgb, vec3(0.3, 0.5, 0.2)); dSnow = smoothstep(0.42, 0.6, lum) * step(diffuseColor.r, diffuseColor.b * 1.12);
  dT = vec4(0.5);
  if (dNear > 0.0) {
    vec3 w = pow(abs(normalize(vDn)), vec3(3.0)); w /= w.x + w.y + w.z; vec3 q = vDp * ${(0.42 * scale).toFixed(3)};
    dT = texture2D(uNoise, q.zy) * w.x + texture2D(uNoise, q.xz) * w.y + texture2D(uNoise, q.xy) * w.z;
    vec4 st = texture2D(uNoise, vec2((q.x + q.z) * 2.2, q.y * 0.35));                       // dikey damar
    float g = mix(dT.r, st.b, 0.4) * 0.7 + dT.a * 0.3;
    diffuseColor.rgb *= mix(1.0, mix(0.60 + 0.80 * g, 0.93 + 0.12 * dT.g, dSnow), dNear);
  } }`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
if (dNear > 0.0) { // tek dokudan türetilen kabartma
  float hgt = (dT.r * 0.6 + dT.a * mix(0.25, 0.10, dSnow)) * mix(0.10, 0.075, dSnow) * dNear;
  vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition), r1 = cross(sy, normal), r2 = cross(normal, sx); float det = dot(sx, r1);
  vec3 gr = sign(det) * (dFdx(hgt) * r1 + dFdy(hgt) * r2); normal = normalize(abs(det) * normal - gr);
}`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
{ vec3 V = normalize((vec4(vViewPosition, 0.0) * viewMatrix).xyz), wn = normalize((vec4(normal, 0.0) * viewMatrix).xyz);
  float rim = pow(1.0 - abs(dot(V, wn)), 2.5), back = pow(max(dot(-V, ${SUN}), 0.0), 2.0);
  totalEmissiveRadiance += dSnow * rim * (back * vec3(1.0, 0.44, 0.22) * 0.55 + vec3(0.05, 0.06, 0.12)) * (1.0 - 0.85 * uNight); // kar kenarından sızan güneş
  if (dNear > 0.0 && dSnow > 0.1) { vec2 c = vDp.xz * 46.0 + vDp.y * 31.0; vec2 id = floor(c); float r = fract(sin(dot(id, vec2(12.99, 78.23))) * 43758.5);
    totalEmissiveRadiance += step(0.985, r) * pow(0.5 + 0.5 * sin(r * 900.0 + dot(V, vec3(41.0, 57.0, 33.0))), 14.0) * smoothstep(0.45, 0.1, length(fract(c) - 0.5)) * smoothstep(18.0, 4.0, length(vViewPosition)) * dSnow * mix(vec3(1.6, 1.3, 1.1), vec3(0.4, 0.5, 0.8), uNight); }
}`);
  };
  return m;
}
