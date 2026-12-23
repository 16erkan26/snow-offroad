// Fizik ile render arasındaki tek köprü.
// Fizik sabit adımla ilerler; dışarıya yalnızca düz bir Float64Array anlık görüntüsü
// verir. Bu sınıfın advance/readState arayüzü değişmeden içi bir Web Worker'a
// taşınabilir (kontroller -> postMessage, anlık görüntü <- aktarılabilir tampon).
import { Vehicle } from './Vehicle.js';

/** Anlık görüntü yerleşimi */
export const S = {
  POS: 0, QUAT: 3, VEL: 7, SPEED: 10, STEER: 11, GEAR: 12, THROTTLE: 13, BRAKING: 14, UP: 15,
  SINK: 36, FRESH: 37, LOOSE: 38,
  WHEEL: 16, WHEEL_STRIDE: 5, // [süspansiyon boyu, direksiyon açısı, dönme açısı, temas, kayma]
  SIZE: 16 + 4 * 5 + 3,
};

export class PhysicsRunner {
  constructor(cfg, vehicleCfg, ground, colliders) {
    this.dt = 1 / cfg.hz;
    this.maxSteps = cfg.maxStepsPerFrame;
    this.vehicle = new Vehicle(vehicleCfg, ground, colliders, cfg.gravity);
    this.prev = new Float64Array(S.SIZE);
    this.curr = new Float64Array(S.SIZE);
    this.state = new Float64Array(S.SIZE); // ara değerlenmiş, render'ın okuduğu
    this.acc = 0;
    this.steps = 0;
  }

  place(x, z, heading) {
    this.vehicle.ground.hf.focus?.(x, z);
    this.vehicle.ground.focus(x, z);
    this.vehicle.ground.lastPose = null; // eski yerle yeni yer arasına iz çizilmesin
    this.vehicle.place(x, z, heading);
    const idle = { steer: 0, throttle: 0, brake: 0 };
    for (let i = 0; i < 120; i++) this.vehicle.step(this.dt, idle); // süspansiyon otursun
    this._write(this.curr);
    this.prev.set(this.curr);
    this.state.set(this.curr);
    this.acc = 0;
  }

  /** Son fizik konumuna göre kara iz bırak ve iz penceresini kaydır (kare başına bir kez). */
  stampSnow() {
    const v = this.vehicle, b = v.body, R = b.R, c = v.cfg.com, g = v.ground;
    const o = b.toWorld(-c.x, -c.y, -c.z, { x: 0, y: 0, z: 0 });
    g.focus(b.p.x, b.p.z);
    g.stampVehicle({
      x: b.p.x + o.x, y: b.p.y + o.y, z: b.p.z + o.z, R,
      wheels: v.wheels.map((w) => ({ x: w.point.x, y: w.point.y, z: w.point.z, contact: w.contact })),
    }, v.cfg.size);
  }

  advance(frameDt, controls) {
    this.acc += frameDt;
    let n = Math.floor(this.acc / this.dt + 1e-9);
    if (n > this.maxSteps) { n = this.maxSteps; this.acc = n * this.dt; }
    for (let i = 0; i < n; i++) {
      if (i === n - 1) this.prev.set(this.curr); // yalnızca son iki adım gerekir
      this.vehicle.step(this.dt, controls);
      if (i >= n - 2) this._write(this.curr);
      this.acc -= this.dt;
      this.steps++;
    }
    this._interpolate(Math.min(1, Math.max(0, this.acc / this.dt)));
    return this.state;
  }

  _write(o) {
    const v = this.vehicle, b = v.body;
    o[0] = b.p.x; o[1] = b.p.y; o[2] = b.p.z;
    o[3] = b.q.x; o[4] = b.q.y; o[5] = b.q.z; o[6] = b.q.w;
    o[7] = b.v.x; o[8] = b.v.y; o[9] = b.v.z;
    o[S.SPEED] = v.speed; o[S.STEER] = v.steer; o[S.GEAR] = v.gear;
    o[S.THROTTLE] = v.throttleOut; o[S.BRAKING] = v.braking ? 1 : 0; o[S.UP] = v.upY;
    o[S.SINK] = v.sink; o[S.FRESH] = v.fresh; o[S.LOOSE] = v.loose;
    v.wheels.forEach((w, i) => {
      const k = S.WHEEL + i * S.WHEEL_STRIDE;
      o[k] = w.length; o[k + 1] = w.angle; o[k + 2] = w.spin; o[k + 3] = w.contact ? 1 : 0; o[k + 4] = w.slip;
    });
  }

  _interpolate(t) {
    const { prev: a, curr: b, state: o } = this;
    for (let i = 0; i < S.SIZE; i++) o[i] = a[i] + (b[i] - a[i]) * t;
    // Kuaterniyon: en kısa yoldan nlerp
    const dot = a[3] * b[3] + a[4] * b[4] + a[5] * b[5] + a[6] * b[6], s = dot < 0 ? -1 : 1;
    let l = 0;
    for (let i = 3; i < 7; i++) { o[i] = a[i] * (1 - t) + b[i] * s * t; l += o[i] * o[i]; }
    l = 1 / Math.sqrt(l);
    for (let i = 3; i < 7; i++) o[i] *= l;
    for (const i of [S.GEAR, S.BRAKING]) o[i] = b[i];
  }
}
