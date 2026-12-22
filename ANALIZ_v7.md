# v6 kod incelemesi – Aşama 1 raporu (v7)

Kapsam: `src/` içindeki bütün modüller okundu (gömülü ses verisi hariç), her bulgu v6 dosyasında çalıştırılarak ölçüldü.
Yedek: v6 kopyası (67 dosya, SHA-256 ile doğrulandı) geliştirme klasöründe tutulur, bu depoda yer almaz.

## v7'de düzeltilen hatalar

| Önem | Hata | Kök neden | Kanıt (v6 → v7) |
|---|---|---|---|
| Kritik | Ekran kartı bağlamı kaybolunca oyuncuya bilgi yok, ses sürüyor; dönünce araç kararıyor | Yansıma haritası yalnızca ekran kartında üretiliyordu, yeniden çizilmiyordu (`Environment.reflect`, `Game._contextLost/_contextBack`) | Araç bölgesinde renk farkı 22,9 → 0 |
| Önemli | Arazi karolarının sınırında gökyüzü sızan noktalar | Karo eteği yüzeyin 6 cm altından başlıyor ve kanyonda kısa kalıyordu (`TerrainMesh._grid`, `SKIRT`) | 156 bakışın 88'inde delik → 0 |
| Önemli | Buz tünelinde yana bakınca ekran tamamen mavi | Takip kamerası duvarı bilmiyordu (`CameraRig._tunnel`) | Tünel ekseninden 10,0 m → 6,1 m (buz 6,4 m) |
| Önemli | Duraklatınca ve günlükte tam hızda çizim (pil, ısı) | Döngü durağan sahneyi de çiziyordu (`Game.run`) | 0,9 saniyede 54 → 1 çizim |
| Küçük | Odaktaki düğmede Enter, oyunu da devam ettiriyor | `Input._keyboard` hedefe bakmıyordu | test |
| Küçük | Parmağın kalktığı bildirilmezse etrafa bakış kilitleniyor | `Input.drag` kimliği bırakmıyordu | test |
| Küçük | "Düzelt" 6 m'den yakına taşırsa araya iz çiziliyor | `SnowField.lastPose` sıfırlanmıyordu | 0,61 m derin iz → 0 |
| Küçük | Kesintisiz oyunda saatte bir bulut gölgeleri ve su deseni sıçrıyor | Saat 3600 sn'de sarıyordu, desenlerin katı değildi (`CLOCK`) | hesap + test |
| Küçük | Bozuk günlük kaydı günlüğü açtırmıyor | Bölge numarası sınanmıyordu (`Save.loadBook`) | test |
| Küçük | Ses hataları sessizce yutuluyor | Boş `catch` (`Sound`, `SoundHost`) | konsola yazılır |

Temizlik: çağrılmayan üç yöntem, altı kullanılmayan içe aktarma, etkisiz bir satır, bayat bir açıklama.

## Açık bırakılanlar (sonraki aşamalar)

| Önem | Bulgu | Yer | Aşama |
|---|---|---|---|
| Önemli | Hava yalnızca görsel: tipi ve kar, tutuşu değiştirmiyor. Zemin tutuşu tek formül, kar yoğunluğu türü yok | `SnowField.surfaceAt` | 4 ve 7 |
| Önemli | Kare başına ~220 KB geçici bellek; en büyük payı iz işleme (~57 KB) | `SnowField._edit`, `PhysicsRunner.stampSnow`, `Vehicle` | 4 ve 8 |
| Önemli | Çizim 118 çağrı, 728 bin üçgen; gece tipide 979 bin | `InstancedLOD`, `WorldView`, `Environment._mountains` | 3 ve 8 |
| Küçük | 128 m dilim sınırında ağaçlar birbirinden habersiz: 22 km'de 2 iç içe ağaç, yol yakınında araçtan dar 4 aralık | `Slab.buildSlab` (`free`) | 3 |
| Küçük | 22 km'de tabanı zeminden yüksek duran 12 kaya (en çok ~1,3 m, geometri tahmini) ve 10 ağaç; yapıyla çakışabilecek 5 kaya | `Slab.buildSlab` | 3 |
| Küçük | Kalite bir kez düştükten sonra yalnızca bir basamak geri çıkar | `Quality.frame` | 8 |
| Küçük | Ağaç gölgesi rüzgârda ağaçla birlikte salınmıyor | `detail.js` | 2 |

## Sorun bulunmayan alanlar

- Gölgelendiriciler: 42 program, derleme uyarısı 0, WebGL hatası 0 (8 bölge, 2 kamera, 3 hava).
- Bellek: 60 yer değiştirmede geometri 82, doku 18, program 39'da sabitlendi.
- Fizik: 12–120 FPS arasında 8 saniyelik sürüş 1,3 m içinde aynı sonucu verir; tam hızda 36 denemede engelden geçme yok; teker dönüşü yolla birebir.
- Yol: otomatik sürücü 13,2 km ileri, 9,9 km geri yönde takılmadı; 180 km'de geçersiz yükseklik yok.
- Uzaklık: 500 km'de görüntü titremesi görülmedi.

## Denenemeyenler

Gerçek iPhone, gerçek FPS/ısı ve seslerin kulakla değerlendirilmesi. Çizim süreleri yazılımla çizimde ölçüldü, yalnızca sürümler arası kıyas içindir.
