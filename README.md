# Snow Off-Road v7 – kod incelemesi ve hata düzeltmeleri

**Oyna:** https://16erkan26.github.io/snow-offroad/

`index.html` oynanan sürümdür (v7); `src/` içindeki kaynaklardan üretilir. Bulgular ve açık işler: `ANALIZ_v7.md`.

| Komut | İşlev |
|---|---|
| `npm install` | Three.js 0.187.0 ve esbuild |
| `npm run dev` | http://localhost:5173 – modülleri derlemeden çalıştırır |
| `npm run build` | `dist/SNOW_OFFROAD_v7.html` (tek dosya) |
| `npm test` | Tarayıcısız fizik, dünya ve akış testleri (12 km otomatik sürüş dahil) |
| `npm run test:stuck` | 400 rastgele çarpmadan sonra aracın kurtulabildiğini dener |
| `node tests/browser.mjs desktop\|phone\|portrait` | Uçtan uca tarayıcı testi (Playwright gerekir) |
| `node tests/saglam.mjs dikis\|baglam` | Arazi çatlağı, tünel kamerası, bağlam kaybı, duraklatma, bozuk kayıt (Playwright gerekir) |

## Yapı

```
src/
  config.js            tüm ayarlar (araç, fizik, dünya)
  core/                Game (döngü), Quality, PostFX (HDR, ışıma, güneş huzmesi, renk), Save (yolculuk kaydı), MeshBuilder, Sdf, math
  physics/             Three.js'e bağımlı değil
    PhysicsRunner      sabit 120 Hz adım, ara değerleme, düz anlık görüntü dizisi
    Vehicle            4 bağımsız süspansiyon, çekiş, fren, gövde ve engel teması
    SnowField          kalıcı kar izi + köprü tabliyeleri; fiziğin zemini buradan okunur
    TireModel, RigidBody, Colliders (dilim dilim eklenip silinir)
  world/
    path               bitmeyen yolun formülü: konum, yön, yan uzaklık, yol uzunluğu
    regions            1100 m'lik bölgelerin planı: tür, ad, içindeki yerler, gece/gündüz
    World              (x, z) -> yükseklik, buz, kar: arazinin tek kaynağı
    Slab               128 m'lik dilimin ağaç, kaya, yapı, engel, ışık listesi (yalnızca veri)
    WorldView          dilimleri üretir/siler, modelleri çizdirir
    Fauna, FaunaView   geyik, tilki, kuş: davranış (saf mantık) ve görünüm (tür başına tek çizim)
    Weather            açık / kar / tipi döngüsü; sis, ışık, kar taneleri ve rüzgâr sesi buradan okur
    Prefabs, Pine      bütün modeller; InstancedLOD ile örneklenir
    Environment, atmosphere, Vapor, Snowfall, SnowSpray
    noise, detail      ortak gürültü dokuları ve yakın yüzey ayrıntısı (tane, damar, parıltı)
  audio/               buffers (motor, marş, rüzgâr kodla), snowSamples (gerçek kar kaydı, CC0; tools/samples.mjs üretir), Sound (karışım), SoundHost (tarayıcı kuralları)
  terrain/             Heightfield (araçla kayan pencere, parça parça üretim), TerrainMesh
  vehicle/             SuvModel, SuvView, Cockpit (silecek, cama konan kar, yol ekranı)
  camera/              CameraRig (takip/sürücü, etrafa bakış), HeadMotion (savrulma)
  input/
  ui/                  Hud, Photo (fotoğraf modu), Journal (yol günlüğü), markup, style
```

## Yeni bir bölge ya da yer eklemek

1. `regions.js > TYPES` içine arazi ayarlarını ve adlarını, `ORDER` içine türü ekle.
2. Aynı dosyada `region()` içinde o bölgenin yerlerini `add(tür, metre, yan uzaklık)` ile diz.
3. Yer araziyi değiştiriyorsa `World.sample`, modeli varsa `Prefabs.buildPrefabs`, engeli/ışığı varsa `Slab.placeSite`.

Dünya yalnızca sıra numarasından türetilir: her açılışta aynıdır, dosyada harita tutulmaz.
Bu oyunda yıldız, süre, tur ve kontrol noktası bilerek yoktur; amaç gezmektir.
