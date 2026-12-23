// Tüm ayarlanabilir değerler tek yerde. Birimler SI (m, kg, s, N).
// Koordinatlar: +Y yukarı, araç ileri yönü +Z, aracın solu +X.

export const VERSION = 'v12';

export const WORLD = {
  seed: 2026,
  budget: 2.2,         // arazi üretimine kare başına ayrılan süre (ms)
};

// Derin kar. depth: el değmemiş kar kalınlığı; tekerlek çapı 0.84 m.
export const SNOW = {
  depth: 1.03,
  sinkRest: 0.87,      // dururken karın içine batma oranı (~0.90 m: tekerleğin biraz üstü)
  sinkFast: 0.83,      // hızda kar üstünde yükselme
  belly: 0.5,          // gövde altının yardığı yükseklik (tekerlek altından)
  berm: 0.13,          // kenara yığılan kar
  res: 0.125,          // iz çözünürlüğü (m)
  resistBase: 750, resistLinear: 85, resistSquare: 3.2, // N, taze karı yarma direnci
  sideDamping: 1500,
  // Tutuş (sürtünme katsayısı): açılmış yol, el değmemiş sert kabuk, el değmemiş toz, buz
  gripPacked: 0.73, gripCrust: 0.57, gripPowder: 0.67, gripIce: 0.2,
  gripFresh: 0.07, gripCold: 0.05,  // yeni yağan karın ve gece ayazının açılmış yoldan götürdüğü tutuş
  sinkSpread: 0.05,    // toz karda daha çok, sert karda daha az batma
  gust: 520,           // tipide yandan iten rüzgâr (N)
};

export const PHYSICS = {
  hz: 120,             // sabit fizik adımı, render hızından bağımsız
  maxStepsPerFrame: 14,
  gravity: 9.81,
};

// "Model uzayı": y=0 statik duruşta zemin, z=0 dingil ortası.
export const VEHICLE = {
  mass: 1900,
  size: { halfWidth: 0.92, halfLength: 2.2, height: 1.95 },
  com: { x: 0, y: 0.66, z: 0.06 },             // ağırlık merkezi
  inertia: { x: 3100, y: 3400, z: 950 },       // yalpa öncesi gövde eylemsizliği
  wheel: { radius: 0.42, width: 0.3, inertia: 1.7 },
  halfTrack: 0.8,
  axleFront: 1.4,
  axleRear: -1.4,
  suspension: {
    rest: 0.5,          // tam açık boy
    travel: 0.34,       // en fazla sıkışma
    stiffness: 32000,
    bump: 3000,         // sıkışma sönümü
    rebound: 4200,      // açılma sönümü
    bumpStop: 160000,
    antiRoll: 9000,
    maxForce: 42000,
  },
  tire: { peakX: 0.12, peakY: 0.15, slide: 0.84, frontGrip: 0.97, rearGrip: 1.04 },
  drive: { force: 9800, power: 105000, topSpeed: 27, reverseForce: 6500, reverseSpeed: 7, frontSplit: 0.46 },
  brake: { torque: 1900, frontSplit: 0.58, engine: 90 },
  steer: { max: 0.6, minFactor: 0.2, speedRef: 11, rate: 2.6, returnRate: 4.2 },
  drag: 0.8,
  rolling: 0.02,
};
