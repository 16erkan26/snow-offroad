# assets/kaplama/*.jpg -> src/world/textureData.js (gri tonlu 512 px JPEG, base64). Pillow ve numpy gerekir.
# Büyük lekeler ayıklanır: kaplama döşenince tekrar ettiği belli olmaz. Ortalama 0.5: renge çarpan olarak uygulanır.
import base64, io, os
import numpy as np
from PIL import Image
root = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
N = 512
def load(f, sigma, gain, keep):
    im = Image.open(os.path.join(root, 'assets/kaplama', f)).convert('RGB').resize((N, N), Image.LANCZOS)
    a = (np.asarray(im, np.float64) @ [0.3, 0.55, 0.15]) / 255
    k = np.fft.fftfreq(N)[:, None] ** 2 + np.fft.fftfreq(N)[None, :] ** 2
    low = np.real(np.fft.ifft2(np.fft.fft2(a) * np.exp(-2 * np.pi ** 2 * sigma ** 2 * k)))   # kenarları birleşen bulanıklık
    d = a - low + (low - low.mean()) * keep
    d = 0.5 + 0.5 * np.tanh(d / d.std() * gain)
    b = io.BytesIO(); Image.fromarray((d * 255).round().astype(np.uint8)).save(b, 'JPEG', quality=74, optimize=True)
    return base64.b64encode(b.getvalue()).decode()
out = [load('rock_face_03_diff.jpg', 40, 0.42, 0.3), load('rock_face_03_disp.jpg', 50, 0.45, 0.4), load('rough_wood_diff.jpg', 36, 0.42, 0.3)]
with open(os.path.join(root, 'src/world/textureData.js'), 'w') as f:
    f.write("// Otomatik üretildi (tools/textures.py). Kaplamalar: Poly Haven, CC0 1.0 (assets/kaplama/KAYNAK.txt)\n// sırayla: kaya ışığı, kaya yüksekliği, ahşap damarı\nexport const TEXTURES = [\n" + ''.join(f"  '{x}',\n" for x in out) + "];\n")
print([len(x) // 1024 for x in out], 'KB')
