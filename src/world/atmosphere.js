// Gün batımı paleti ve bütün malzemelerin paylaştığı yönlü sis:
// güneş tarafı şeftali, karşı taraf mavi-mor.
import * as THREE from 'three';
import { SUN_DIR, SUN_XZ } from './path.js';

export const PAL = {
  zenith: 0x34458f, upper: 0x6a6fbe, cool: 0x9a9ede, warm: 0xffb184, pink: 0xf09aa8,
  sun: 0xffc598, hemiSky: 0xb3c6ff, hemiGround: 0xb9bdf0,
  snow: 0xf3f6ff, rock: 0x646c94, trail: 0xe6ebff,
  pine: 0x2f6660, pineDark: 0x1f4a4c, trunk: 0x6e4a3c, wood: 0x8a5a3e, woodDark: 0x5f3d30, stone: 0x767ca3,
  glow: 0xffb13d,
};

const lin = (hex) => { const c = new THREE.Color(hex); return `vec3(${c.r.toFixed(4)},${c.g.toFixed(4)},${c.b.toFixed(4)})`; };
const v3 = (a) => `vec3(${a.map((n) => n.toFixed(5)).join(',')})`;

/** Bütün gölgelendiricilerin paylaştığı ruh hâli: 0 gün batımı, 1 kutup ışıklı gece. */
export const MOOD = { night: { value: 0 }, storm: { value: 0 } }; // storm: 0 açık, 1 tipi

/** Görsel saatlerin başa sardığı süre (sn). Bulut gölgesi, su ve kaplıca desenlerinin tam katı: sararken sıçrama olmaz. */
export const CLOCK = 12800;

/** Ufuk rengi: gökyüzü, sis, dağlar ve buz yansıması aynı fonksiyonu kullanır (kesintisiz ufuk). */
export const HORIZON_GLSL = `
vec3 horizonColor(vec3 d, float nt){
  float s = max(dot(normalize(d.xz + 1e-5), ${`vec2(${SUN_XZ[0].toFixed(5)},${SUN_XZ[1].toFixed(5)})`}), 0.0);
  vec3 c = mix(${lin(PAL.cool)}, ${lin(PAL.pink)}, smoothstep(0.1, 0.8, s) * 0.85);
  c = mix(c, ${lin(PAL.warm)}, pow(s, 7.0) * 0.9);
  vec3 k = mix(${lin(0x2e4a8c)}, ${lin(0x4d6fb4)}, pow(s, 3.0));
  return mix(c, k, nt);
}
/** Kapalı havada renkler solar, ufuk ışığını yitirir. */
vec3 veil(vec3 c, float nt, float st){
  float l = dot(c, vec3(0.3, 0.5, 0.2)); return mix(c, mix(vec3(l), mix(vec3(0.40, 0.42, 0.62), vec3(0.055, 0.085, 0.19), nt), 0.62), st * 0.86);
}`;
export const SKY_GLSL = `${HORIZON_GLSL}
const vec3 SUN = ${v3(SUN_DIR)};
vec3 skyColor(vec3 d, float nt){
  float y = max(d.y, 0.0), s = max(dot(d, SUN), 0.0);
  vec3 c = mix(horizonColor(d, nt), mix(${lin(PAL.upper)}, ${lin(0x1c2f6e)}, nt), smoothstep(0.03, 0.34, y));
  c = mix(c, mix(${lin(PAL.zenith)}, ${lin(0x0c1644)}, nt), smoothstep(0.22, 0.8, y));
  return c + mix(vec3(1.0, 0.5, 0.2), vec3(0.3, 0.42, 0.7), nt) * (pow(s, 14.0) * 0.3 + pow(s, 130.0) * 0.9) * (1.0 - 0.45 * nt);
}`;

/** Parlak yüzeylerde (cam, buz) çevrenin yansıması: gökyüzü, ufukta ağaç silüeti, karlı zemin. Doku gerektirmez.
 *  Sis parçasıyla ad çakışmasın diye gökyüzü fonksiyonları ayrı adla eklenir. */
export const REFLECT_GLSL = `
#define horizonColor horizonColorR
#define veil veilR
#define SUN SUN_R
#define skyColor skyColorR
${SKY_GLSL}
vec3 mirrorWorld(vec3 R, float nt, float st){
  float a = atan(R.x, R.z), tl = 0.045 + 0.035 * sin(a * 23.0) * sin(a * 11.0 + 1.0) + 0.03 * abs(sin(a * 57.0));
  vec3 c = mix(skyColor(R, nt), veil(horizonColor(R, nt), nt, st), smoothstep(0.0, 0.8, st));
  c = mix(c, mix(vec3(0.10, 0.12, 0.25), vec3(0.02, 0.03, 0.08), nt), smoothstep(tl + 0.012, tl - 0.012, R.y) * (1.0 - 0.6 * st));
  return mix(c, mix(vec3(0.50, 0.50, 0.80), vec3(0.07, 0.10, 0.24), nt), smoothstep(0.0, -0.10, R.y));
}
#undef horizonColor
#undef veil
#undef SUN
#undef skyColor
`;

export function horizonJS(dx, dz, out) {
  const l = Math.hypot(dx, dz) || 1, s = Math.max(0, (dx * SUN_XZ[0] + dz * SUN_XZ[1]) / l);
  const t = Math.min(1, Math.max(0, (s - 0.1) / 0.7)), a = new THREE.Color(PAL.pink), b = new THREE.Color(PAL.warm);
  return out.set(PAL.cool).lerp(a, t * t * (3 - 2 * t) * 0.85).lerp(b, s ** 7 * 0.9);
}

/** Three.js sis parçalarını bir kez değiştir: sis rengi bakış yönüne bağlı olur.
 *  fogColor.r gece oranını (tam sayı kısmında tipiyi), g ve b bulut gölgelerinin kaymasını taşır (Environment yazar). */
export function installFog() {
  const C = THREE.ShaderChunk;
  C.fog_pars_vertex = '#ifdef USE_FOG\nvarying vec3 vFogPos;\n#endif';
  C.fog_vertex = '#ifdef USE_FOG\nvFogPos = mvPosition.xyz;\n#endif';
  C.fog_pars_fragment = `#ifdef USE_FOG
uniform vec3 fogColor; uniform float fogDensity; varying vec3 vFogPos;
${HORIZON_GLSL}
float cH(vec2 p){ p = mod(p, 64.0); p = fract(p * vec2(0.1031, 0.1137)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x * 7.13); }
float cN(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(cH(i),cH(i+vec2(1,0)),f.x),mix(cH(i+vec2(0,1)),cH(i+vec2(1,1)),f.x),f.y); }
/** Süzülen bulutların yumuşak gölgesi: 1 açık, 0.5 gölge. */
float cloudLight(){ vec2 p = ((vec4(vFogPos, 0.0) * viewMatrix).xz + cameraPosition.xz) / 150.0 + fogColor.gb; float n = cN(p + 0.22 * sin(p.yx * 5.0)); return 1.0 - 0.5 * smoothstep(0.5, 0.72, n) * (1.0 - floor(fogColor.r * 0.5) * 0.01); }
#endif`;
  C.lights_fragment_begin = C.lights_fragment_begin.replace('getDirectionalLightInfo( directionalLight, directLight );', `getDirectionalLightInfo( directionalLight, directLight );
#ifdef USE_FOG
directLight.color *= cloudLight();
#endif`);
  C.fog_fragment = `#ifdef USE_FOG
{ float fnt = min(mod(fogColor.r, 2.0), 1.0); float fd = length(vFogPos), fy = (vec4(vFogPos, 0.0) * viewMatrix).y;
  float fk = fogDensity * fd * (0.86 + 0.42 * exp(-max(fy + 6.0, 0.0) * 0.045)); // vadiye çöken pus: tepeler pusun üstünde kalır
  float ff = 1.0 - exp(-fk * fk);
  gl_FragColor.rgb = mix(gl_FragColor.rgb, linearToOutputTexel(vec4(veil(horizonColor((vec4(vFogPos, 0.0) * viewMatrix).xyz, fnt), fnt, floor(fogColor.r * 0.5) * 0.01), 1.0)).rgb, ff); }
#endif`;
}
