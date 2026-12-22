// assets/kar/*.ogg -> src/audio/snowSamples.js (iPhone'un da açabildiği MP3, base64). ffmpeg gerekir.
import { execFileSync } from 'node:child_process';
import { readdirSync, writeFileSync } from 'node:fs';
const dir = new URL('../assets/kar/', import.meta.url).pathname;
const list = readdirSync(dir).filter((f) => f.endsWith('.ogg')).sort().map((f) => execFileSync('ffmpeg', ['-v', 'error', '-i', dir + f, '-af', 'highpass=f=70,apad=pad_dur=0.06', '-ac', '1', '-ar', '44100', '-c:a', 'libmp3lame', '-b:a', '96k', '-write_xing', '0', '-id3v2_version', '0', '-f', 'mp3', '-'], { maxBuffer: 1e7 }).toString('base64'));
writeFileSync(new URL('../src/audio/snowSamples.js', import.meta.url), `// Otomatik üretildi (tools/samples.mjs). Kayıt: Ryding, CC0 1.0, freesound.org/people/Ryding/sounds/94337\nexport const SNOW_STEPS = ${JSON.stringify(list, null, 1)};\n`);
console.log(list.length, 'kayıt', (list.join('').length / 1024).toFixed(0), 'KB');
