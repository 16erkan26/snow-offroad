// Gerçek yüzey kaplamaları (Poly Haven, CC0). Tek 512² dokuda üç kanal:
// R kaya ışığı, G kaya yüksekliği, B ahşap damarı. Hepsi 0.5 = nötr; renk paletten gelir.
import * as THREE from 'three';
import { TEXTURES } from './textureData.js';

const N = 512, data = new Uint8Array(N * N * 4).fill(128);
const t = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
export const TEX = { value: t };

/** Gömülü resimleri çözer. Biri bile çözülemezse o kanal nötr kalır, oyun yine çalışır. */
export async function loadTextures() {
  const c = document.createElement('canvas'); c.width = c.height = N; const g = c.getContext('2d', { willReadFrequently: true });
  for (let k = 0; k < TEXTURES.length; k++) {
    try {
      const im = new Image(); im.src = `data:image/jpeg;base64,${TEXTURES[k]}`; await im.decode();
      g.drawImage(im, 0, 0); const px = g.getImageData(0, 0, N, N).data;
      for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) data[((N - 1 - j) * N + i) * 4 + k] = px[(j * N + i) * 4];
    } catch (e) { console.warn('Kaplama çözülemedi, düz yüzeyle sürüyor:', e); }
  }
  t.needsUpdate = true;
}
