// Yolculuk kaydı. Gizli sekmede ya da depolama kapalıyken sessizce kayıtsız çalışır.
const KEY = 'snow-offroad-yolculuk';

export function loadTrip() {
  try {
    const t = JSON.parse(localStorage.getItem(KEY));
    return t && Number.isFinite(t.z) && Math.abs(t.z) < 5e6 && Math.abs(t.z) > 60 ? { z: t.z, dir: t.dir < 0 ? -1 : 1 } : null;
  } catch { return null; }
}
export function saveTrip(z, dir) {
  try { localStorage.setItem(KEY, JSON.stringify({ z: Math.round(z), dir })); } catch { /* kayıt kapalı */ }
}

// Yol günlüğü: gezilen bölgelerin numaraları ve küçük fotoğrafları
const BOOK = 'snow-offroad-gunluk';
export function loadBook() {
  try { const b = JSON.parse(localStorage.getItem(BOOK)); if (b && Array.isArray(b.seen)) return { seen: b.seen.filter((k) => Number.isInteger(k) && Math.abs(k) < 5000), pics: b.pics && typeof b.pics === 'object' ? b.pics : {} }; } catch { /* bozuk ya da kapalı */ }
  return null;
}
export function saveBook(b) {
  try { localStorage.setItem(BOOK, JSON.stringify(b)); return true; } catch { /* yer kalmadıysa eski resimlerden vazgeç */ }
  try { const k = Object.keys(b.pics); for (const q of k.slice(0, Math.ceil(k.length / 2))) delete b.pics[q]; localStorage.setItem(BOOK, JSON.stringify(b)); return true; } catch { return false; }
}

// Görüntü seçimleri: grafik modu ve görüş açısı
const VIEW = 'snow-offroad-goruntu';
export function loadView() {
  try { const v = JSON.parse(localStorage.getItem(VIEW)) || {}; return { gfx: ['low', 'medium', 'high'].includes(v.gfx) ? v.gfx : 'auto', fov: ['dar', 'genis'].includes(v.fov) ? v.fov : 'normal' }; } catch { return { gfx: 'auto', fov: 'normal' }; }
}
export function saveView(v) { try { localStorage.setItem(VIEW, JSON.stringify(v)); } catch { /* kayıt kapalı */ } }

const PREFS = 'snow-offroad-ses';
export function loadSettings() {
  try { const s = JSON.parse(localStorage.getItem(PREFS)) || {}; return { sound: s.sound !== false, music: s.music !== false }; } catch { return { sound: true, music: true }; }
}
export function saveSettings(s) { try { localStorage.setItem(PREFS, JSON.stringify(s)); } catch { /* kayıt kapalı */ } }
