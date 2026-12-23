// Geliştirme sayfası ve tek dosya çıktısı aynı şablonu kullanır.
import { readFileSync } from 'node:fs';
const root = new URL('../', import.meta.url);
const read = (p) => readFileSync(new URL(p, root), 'utf8');
export const VERSION = read('src/config.js').match(/VERSION = '(v\d+)'/)[1];
export const THREE_VERSION = JSON.parse(read('package.json')).devDependencies.three;

export function page(script) {
  return `<!DOCTYPE html>
<html lang="tr">
<!--
  SNOW OFF-ROAD ${VERSION} - yan yollar ve yeni yerler, vinç, garaj, dokunmatik araç içi, kar küreme aracı, ani tipi ve yıldızlı gece
  Kar sesi kaydı: Ryding, CC0 1.0 (freesound.org/people/Ryding/sounds/94337)
  Kaplamalar: Poly Haven, CC0 1.0 (Rock Face 03: Dario Barresi, Rico Cilliers; Rough Wood: Rob Tuytel)
  Kütüphane: Three.js ${THREE_VERSION} (jsDelivr CDN, yedek: unpkg)
  Bu dosya "npm run build" ile src/ klasöründeki ES modüllerinden üretilir.
-->
<head>
<meta charset="UTF-8">
<title>Snow Off-Road ${VERSION}</title>
<meta name="claude:search" content="Üç boyutlu karlı keşif ve macera sürüş oyunu (endless snow off-road adventure). Kırmızı-beyaz bir jeep bitmeyen yolda çam vadileri, şelaleli uçurum, fenerli köy, buz tüneli, kanyon ve donmuş gölden geçer; gün batımı kutup ışıklı geceye döner. Yol kenarında geyik, tilki ve kuşlar yaşar, hava açıktan tipiye değişir. Fotoğraf modu, gezilen yerlere dönülen yol günlüğü, sürücü kamerası, dokunmatik ve klavye kontrolleri vardır.">
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="mobile-web-app-capable" content="yes">
<meta name="theme-color" content="#6a6fbe">
<link rel="preconnect" href="https://cdn.jsdelivr.net" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Baloo+2:wght@600;800&display=swap">
<style>
${read('src/ui/style.css')}</style>
</head>
<body class="menu">
${read('src/ui/markup.html')}${script}
</body>
</html>
`;
}
