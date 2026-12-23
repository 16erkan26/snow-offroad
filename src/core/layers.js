// Çizim katmanları. 0: herkes görür (arazi, gökyüzü, hayvanlar).
export const LAYER = { MAIN: 1, MIRROR: 2 }; // yalnız ana kamera / yalnız aynalar
export const onlyMain = (o) => o.traverse((c) => { if (!c.isLight) c.layers.set(LAYER.MAIN); });
