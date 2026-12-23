// Takılma taraması: gerçek engellerle rastgele çarpar, sonra geri vites ve ileri gazla kurtulmayı dener.
import { Heightfield } from '../src/terrain/Heightfield.js';
import { SnowField } from '../src/physics/SnowField.js';
import { Colliders } from '../src/physics/Colliders.js';
import { PhysicsRunner } from '../src/physics/PhysicsRunner.js';
import { World } from '../src/world/World.js';
import { buildSlab } from '../src/world/Slab.js';
import { trailFrame } from '../src/world/path.js';
import { typeOf, REGION } from '../src/world/regions.js';
import { WORLD, PHYSICS, VEHICLE } from '../src/config.js';
import { mulberry32 } from '../src/core/math.js';
import { snowType } from '../src/world/noise.js';

const world = new World(WORLD.seed), hf = new Heightfield(world), snow = new SnowField(hf, { world, type: snowType }), col = new Colliders(), slabs = new Set();
const ph = new PhysicsRunner(PHYSICS, VEHICLE, snow, col), v = ph.vehicle, rnd = mulberry32(5);
const run = (s, c) => { for (let i = 0; i < s * 60; i++) { ph.advance(1 / 60, c); ph.stampSnow(); } };
if (process.env.TIPI) snow.setWeather(1e6, { snow: 1, storm: 1, gust: 1 }, 1, 0); // en kötü hava
let zone = -1, stuck = 0, flipped = 0; const N = +process.argv[2] || 150;
for (let k = 0; k < N; k++) {
  // Bölge başına sekiz deneme: yolun rastgele bir yerinden rastgele yöne
  if (k % 8 === 0) zone = (zone + 1) % 10;
  const z = zone * REGION + rnd() * REGION, f = trailFrame(z), c = Math.floor(z / 128);
  for (let i = c - 1; i <= c + 1; i++) if (!slabs.has(i)) { slabs.add(i); const q = buildSlab(world, i, 1, col); while (!q.next().done); }
  ph.place(f.x, z, f.heading + (rnd() - 0.5) * 3.2 + (rnd() < 0.3 ? Math.PI : 0));
  run(0.5, { throttle: 0, brake: 0, steer: 0 }); run(1 + rnd() * 3, { throttle: 1, brake: 0, steer: rnd() * 2 - 1 });
  const free = (c, s) => { const x = v.body.p.x, z = v.body.p.z; run(s, c); return Math.hypot(v.body.p.x - x, v.body.p.z - z); };
  run(1.5, { throttle: 0, brake: 1, steer: 0 });
  if (v.body.R[4] < 0.5) { flipped++; continue; }
  const st = rnd() * 2 - 1, r = free({ throttle: 0, brake: 1, steer: st }, 3), g = free({ throttle: 1, brake: 0, steer: -st }, 3);
  if (Math.max(r, g) < 1.5) {
    stuck++;
    const b = v.body, near = col.query(b.p.x, b.p.z, []).filter((o) => Math.hypot(o.x - b.p.x, o.z - b.p.z) < 2.7);
    console.log(typeOf(zone), b.p.z.toFixed(0), 'geri', r.toFixed(2), 'ileri', g.toFixed(2), 'up', b.R[4].toFixed(2), 'yük', v.wheels.map((w) => (w.contact ? w.load | 0 : '-')).join(), 'hız', v.speed.toFixed(2),
      'engel', near.map((o) => { const q = b.toLocal(o.x - b.p.x, 0, o.z - b.p.z, {}); return `(${q.x.toFixed(2)},${q.z.toFixed(2)} r${o.r})`; }).join(' '));
  }
}
console.log(`deneme ${N}, takılan ${stuck}, devrilen ${flipped}`);
process.exit(stuck > N * 0.02 ? 1 : 0);
