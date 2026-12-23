# Snow Off-Road v12 – yan yollar, vinç, garaj

**Oyna:** https://16erkan26.github.io/snow-offroad/

`index.html` oynanan sürümdür (v12); `src/` içindeki kaynaklardan üretilir. Bulgular ve açık işler: `ANALIZ_v7.md`.

v12 yenilikleri: `roads.js` ana yoldan ayrılan yan yolları planlar (dağ kulübesi, terk edilmiş köy, gözetleme kulesi, buz mağarası; modeller `Places.js`), buzlu yokuşlar ve devrik ağaçlar. `Living.js` kar küreme aracı ve kartallar; `WinchView.js` + `Vehicle._winch` vinç; `CabinState.js` radyo, silecek, far, ısıtma ve buğu; `Garage.js` renk, jant, bagaj, tepe farı, kalp. Tipi 8 saniyede bastırır. Yakın dallar kamerayla araç arasında erir (`detail.js`, CUT). Uzaktaki modeller `coarse`, bütün modeller `weld` ile hafifletildi (`MeshBuilder.js`).

v11 yenilikleri: kabin `Interior.js` ile baştan modellendi (deri, kumaş, krom; güneş yalnız camlardan girer). `Mirrors.js` arkaya bakan tek kamerayla dikiz ve yan aynaları besler; aynaya özel hafif modeller `core/layers.js` katmanlarıyla ayrılır. `Charm.js` aynaya asılı kalbi gerçek sarkaç olarak hesaplar (yazı: dosyadaki `TEXT`). Kameralar: takip, sürücü, kaput (C); görüş açısı dar, normal, geniş (V). Grafik modu duraklatma menüsündedir ve saklanır.

v10 yenilikleri: kaplamalar Poly Haven'dan (CC0, `assets/kaplama/KAYNAK.txt`); `tools/textures.py` onları `src/world/textureData.js` dosyasına gömer, `textures.js` oyunda çözer. Kaya duvarı `TerrainMesh.js` (`kaya`), modeller `detail.js`, damar yönü `MeshBuilder` `grain`. Deneme: `node tests/saglam.mjs kaplama`.

v9 yenilikleri: `snowType` (`noise.js`) ekrandaki kar yamalarını fiziğe okutur; `SnowField.surfaceAt` ve `setWeather` tutuşu, kar örtüsünü, rüzgârı ve izlerin kapanmasını yönetir; ayarlar `config.js` içindeki `SNOW` bölümünde (`grip*`, `sinkSpread`, `gust`). En kötü havada takılma taraması: `TIPI=1 node tests/stuck.mjs 200`.

v8 yenilikleri: derinlikten hesaplanan temas gölgesi (`PostFX.js`, orta ve yüksek kalite), çevreyi yansıtan camlar (`SuvView.js`), damarlı ve ışık geçiren buz (`WorldView.js`), rüzgârın sertleştirdiği kar yamaları (`TerrainMesh.js`), geceye ve havaya göre yenilenen yansıma haritası (`Environment.js`).

| Komut | İşlev |
|---|---|
| `npm install` | Three.js 0.187.0 ve esbuild |
| `npm run dev` | http://localhost:5173 – modülleri derlemeden çalıştırır |
| `npm run build` | `dist/SNOW_OFFROAD_v12.html` (tek dosya) |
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
  vehicle/             SuvModel, SuvView, Interior (kabin), Mirrors, Charm (asılı kalp), Cockpit (silecek, cama konan kar, göstergeler, yol ekranı)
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
