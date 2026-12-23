// Araç dinamiği: 4 bağımsız süspansiyon + lastik, çekiş, fren, gövde teması.
// Yalnızca fizik; görsel model bu durumu okur, asla değiştirmez.
import { clamp, lerp, moveToward, len2, len3 } from '../core/math.js';
import { SNOW } from '../config.js';
import { RigidBody } from './RigidBody.js';
import { tireForce } from './TireModel.js';

const V = () => ({ x: 0, y: 0, z: 0 });
const ARC = [-0.95, -0.5, 0, 0.5, 0.95].map((a) => [Math.sin(a), Math.cos(a)]);

export class Vehicle {
  constructor(cfg, ground, colliders, gravity) {
    this.cfg = cfg;
    this.ground = ground;       // SnowField: contactHeight / hullHeight / normalAt / surfaceAt / freshness
    this.colliders = colliders;
    this.gravity = gravity;
    this.body = new RigidBody(cfg.mass, cfg.inertia);
    this.gear = 1;
    this.steer = 0;             // -1 sol .. +1 sağ (yumuşatılmış)
    this.speed = 0;             // ileri yönde işaretli hız (m/s)
    this.throttleOut = 0;
    this.braking = false;
    this.upY = 1;
    this.airTime = 0;
    this.impact = 0;
    this.winch = null;          // çekilen halat {x, y, z, L, rear, F}
    this.anchor = null;         // park tutuş noktası
    this.sink = SNOW.sinkRest;  // kara batma oranı
    this.fresh = 0;             // önündeki karın tazeliği (0..1)
    this.loose = 0.5;           // altındaki karın türü: 0 sert kabuk, 1 toz

    const s = cfg.suspension, sag = (cfg.mass * gravity) / 4 / s.stiffness;
    const mountY = cfg.wheel.radius + s.rest - sag;
    this.wheels = [
      [1, cfg.axleFront], [-1, cfg.axleFront], [1, cfg.axleRear], [-1, cfg.axleRear],
    ].map(([side, z], i) => ({
      side, front: i < 2,
      mount: { x: side * cfg.halfTrack - cfg.com.x, y: mountY - cfg.com.y, z: z - cfg.com.z },
      length: s.rest, pen: 0, omega: 0, spin: 0, angle: 0,
      load: 0, slip: 0, contact: false,
      point: V(), normal: { x: 0, y: 1, z: 0 }, r: V(),
    }));

    const { halfWidth: w, halfLength: l, height: h } = cfg.size;
    this.hull = [
      [w - 0.08, 0.5, l], [-w + 0.08, 0.5, l], [w - 0.08, 0.5, -l], [-w + 0.08, 0.5, -l],
      [w, 1.1, l - 0.1], [-w, 1.1, l - 0.1], [w, 1.1, -l], [-w, 1.1, -l],
      [0.7, h, 0.4], [-0.7, h, 0.4], [0.7, h, -l + 0.2], [-0.7, h, -l + 0.2],
      [0.4, 0.34, 0.7], [-0.4, 0.34, 0.7], [0.4, 0.34, -0.7], [-0.4, 0.34, -0.7],
    ].map(([x, y, z]) => ({ x: x - cfg.com.x, y: y - cfg.com.y, z: z - cfg.com.z }));

    this._near = [];
    this._a = V(); this._b = V(); this._c = V(); this._d = V(); this._e = V(); this._n = V();
    this._t = { fx: 0, fy: 0, slip: 0 };
    this._s = { friction: 1, rolling: 1 };
  }

  /** Aracı zemine oturtarak yerleştir. heading: 0 = +Z yönü. */
  place(x, z, heading) {
    this.ground.refY = 1e9; // köprüdeyse tabliyenin üstüne
    const b = this.body, n = this.ground.normalAt(x, z, 1.4, V());
    // Önce yön, sonra zemin normaline yatırma
    const h = { x: 0, y: Math.sin(heading / 2), z: 0, w: Math.cos(heading / 2) };
    const l = len3(n.z, 1 + n.y, -n.x);
    const t = { x: n.z / l, y: 0, z: -n.x / l, w: (1 + n.y) / l };
    b.q.x = t.w * h.x + t.x * h.w + t.y * h.z - t.z * h.y;
    b.q.y = t.w * h.y - t.x * h.z + t.y * h.w + t.z * h.x;
    b.q.z = t.w * h.z + t.x * h.y - t.y * h.x + t.z * h.w;
    b.q.w = t.w * h.w - t.x * h.x - t.y * h.y - t.z * h.z;
    b.refresh();
    const cy = this.cfg.com.y + 0.05;
    b.p.x = x + n.x * cy; b.p.y = this.ground.contactHeight(x, z, SNOW.sinkRest) + n.y * cy; b.p.z = z + n.z * cy;
    // Dört tekerleğin de zemine gömülmediğinden emin ol
    let lift = 0;
    for (const w of this.wheels) {
      const o = b.toWorld(w.mount.x, w.mount.y - this.cfg.suspension.rest + 0.12, w.mount.z, this._a);
      lift = Math.max(lift, this.ground.contactHeight(b.p.x + o.x, b.p.z + o.z, SNOW.sinkRest) + this.cfg.wheel.radius - (b.p.y + o.y));
      w.omega = 0;
    }
    b.p.y += lift;
    for (const k of ['v', 'w', 'f', 't']) b[k].x = b[k].y = b[k].z = 0;
    this.gear = 1; this.steer = 0; this.speed = 0; this.winch = null; this.anchor = null; this.sink = SNOW.sinkRest;
  }

  heading() { const R = this.body.R; return Math.atan2(R[2], R[8]); }

  /** controls: {steer:-1..1, throttle:0..1, brake:0..1} */
  step(dt, controls) {
    const b = this.body, c = this.cfg;
    const R = b.R;
    this.upY = R[4];
    this.ground.refY = b.p.y;
    this.speed = b.v.x * R[2] + b.v.y * R[5] + b.v.z * R[8];

    const { drive, brake } = this._pedals(controls);
    this._steering(dt, controls.steer);

    b.f.y -= c.mass * this.gravity;
    const vMag = len3(b.v.x, b.v.y, b.v.z);
    b.f.x -= c.drag * vMag * b.v.x; b.f.y -= c.drag * vMag * b.v.y; b.f.z -= c.drag * vMag * b.v.z;

    this._snow(dt);
    for (const w of this.wheels) this._contact(w);
    this._suspension();
    this._tires(dt, drive, brake);
    if (this.winch) this._winch(dt);

    // Hafif açısal sönüm: sayısal enerji artışını ve sonsuz dönmeyi engeller
    b.integrateVelocity(dt);
    const air = this.wheels.every((w) => !w.contact);
    this.airTime = air ? this.airTime + dt : 0;
    const k = 1 - (air ? 0.7 : 0.35) * dt;
    b.w.x *= k; b.w.y *= k; b.w.z *= k;

    this.impact *= 1 - 4 * dt;
    this._hullGround(dt);
    this._obstacles(dt);
    if (this.winch) this.anchor = null; else this._parkingHold(controls, dt);
    b.integratePosition(dt);
    this._bounds();
  }

  /** Vincin tampondaki ucu (dünya, ağırlık merkezine göre). */
  winchPoint(rear, out) { return this.body.toWorld(0, 0.72 - this.cfg.com.y, (rear ? -2.3 : 2.3) - this.cfg.com.z, out); }

  /** Vinç: halat saniyede 1,3 m sarılır; gerginlik yay gibi, en çok 17 kN. Yalnızca çeker, itmez. */
  _winch(dt) {
    const w = this.winch, b = this.body, r = this.winchPoint(w.rear, this._a), dx = w.x - b.p.x - r.x, dy = w.y - b.p.y - r.y, dz = w.z - b.p.z - r.z, d = len3(dx, dy, dz), v = b.velocityAt(r, this._c), nx = dx / d, ny = dy / d, nz = dz / d;
    if (w.L === undefined) w.L = d;
    if (d - w.L < 0.45) w.L -= 1.3 * dt; // zorlanınca motor bekler
    w.L = Math.min(w.L, d + 0.3); w.F = clamp((d - w.L) * 42000 - (v.x * nx + v.y * ny + v.z * nz) * 5000, 0, 17000); w.d = d;
    b.addForceAt(nx * w.F, ny * w.F, nz * w.F, r);
    if (d < 3.6) this.winch = null;
  }

  /** Derin kar: hıza bağlı batma, yarma direnci ve yan duvarların tutması. */
  _snow(dt) {
    const b = this.body, R = b.R, v = Math.abs(this.speed);
    const spin = Math.max(...this.wheels.map((w) => (w.contact ? Math.min(w.slip, 3) : 0)));
    this.loose = this.ground.loose(b.p.x, b.p.z);
    const goal = lerp(SNOW.sinkRest, SNOW.sinkFast, clamp(v / 20, 0, 1)) + SNOW.sinkSpread * (this.loose - 0.5) + 0.02 * Math.max(0, spin - 1);
    this.sink = moveToward(this.sink, goal, 0.12 * dt);
    this.fresh = this.ground.virgin = 0;
    if (this.upY < 0.4 || !this.wheels.some((w) => w.contact)) return;
    const dir = this.speed < -0.2 ? -1 : 1, l = len2(R[2], R[8]) || 1, fx = R[2] / l, fz = R[8] / l;
    this.fresh = this.ground.virgin = this.ground.freshness(b.p.x, b.p.z, fx * dir, fz * dir, this.cfg.size.halfLength);
    const g = this.ground.wind, push = clamp((v - 1) / 4, 0, 1); b.f.x += g.x * push; b.f.z += g.z * push;
    if (v > 0.05) {
      const F = this.fresh * lerp(0.65, 1.35, this.loose) * (SNOW.resistBase + SNOW.resistLinear * v + SNOW.resistSquare * v * v) * clamp(v, 0, 1) * dir;
      b.f.x -= fx * F; b.f.z -= fz * F;
    }
    const depth = clamp(this.ground.depthAt(b.p.x, b.p.z) / SNOW.depth, 0, 1);
    const lat = b.v.x * fz - b.v.z * fx, S = clamp(lat * SNOW.sideDamping, -4200, 4200) * depth;
    b.f.x -= fz * S; b.f.z += fx * S;
  }

  _pedals({ throttle, brake }) {
    const c = this.cfg.drive, v = this.speed;
    // Fren pedalı araç durunca geri vitese geçirir; gaz tekrar ileri alır.
    if (this.gear > 0 && brake > 0.1 && throttle < 0.1 && v < 0.5) this.gear = -1;
    else if (this.gear < 0 && throttle > 0.1 && v > -0.5) this.gear = 1;
    const go = this.gear > 0 ? throttle : brake;
    const stop = this.gear > 0 ? brake : throttle;
    const av = Math.abs(v);
    let force;
    if (this.gear > 0) force = Math.min(c.force, c.power / Math.max(av, 1)) * clamp((c.topSpeed - v) / 2, 0, 1);
    else force = -c.reverseForce * clamp((c.reverseSpeed - av) / 1.5, 0, 1);
    this.throttleOut = go;
    this.braking = stop > 0.05;
    return { drive: force * go * this.cfg.wheel.radius, brake: stop };
  }

  _steering(dt, target) {
    const c = this.cfg.steer;
    const back = Math.abs(target) < Math.abs(this.steer) || target * this.steer < 0;
    this.steer = moveToward(this.steer, clamp(target, -1, 1), (back ? c.returnRate : c.rate) * dt);
    const v = Math.abs(this.speed);
    const max = c.max * Math.max(c.minFactor, 1 / (1 + (v / c.speedRef) ** 2));
    const a = -this.steer * max; // +Y etrafında pozitif açı sola döndürür
    const base = this.cfg.axleFront - this.cfg.axleRear;
    for (const w of this.wheels) {
      if (!w.front) { w.angle = 0; continue; }
      // Ackermann: iç tekerlek daha fazla döner
      const t = Math.tan(a);
      w.angle = Math.atan((base * t) / (base - w.side * this.cfg.halfTrack * t));
    }
  }

  /** Tekerlek yayı boyunca 5 örnekle zemin teması (tek ışına göre daha doğru). */
  _contact(w) {
    const b = this.body, R = b.R, c = this.cfg, rad = c.wheel.radius, rest = c.suspension.rest;
    const up = { x: R[1], y: R[4], z: R[7] };
    w.contact = false; w.pen = 0; w.length = rest; w.load = 0;
    if (up.y < 0.25) return;
    const m = b.toWorld(w.mount.x, w.mount.y, w.mount.z, this._a);
    const cx = b.p.x + m.x - up.x * rest, cy = b.p.y + m.y - up.y * rest, cz = b.p.z + m.z - up.z * rest;
    const sn = Math.sin(w.angle), cs = Math.cos(w.angle);
    const f = b.toWorld(sn, 0, cs, this._b);
    let best = 0;
    for (const [s, k] of ARC) {
      const x = cx + (f.x * s - up.x * k) * rad, z = cz + (f.z * s - up.z * k) * rad;
      const y = cy + (f.y * s - up.y * k) * rad;
      const pen = (this.ground.contactHeight(x, z, this.sink) - y) / up.y;
      if (pen > best) { best = pen; w.point.x = x; w.point.y = y + pen * up.y; w.point.z = z; }
    }
    if (best <= 0) return;
    w.contact = true;
    w.pen = best;
    // Görsel boy: sıkışma sınırını en çok 4 cm aşabilir (kauçuk durdurucu ezilmesi)
    w.length = rest - Math.min(best, c.suspension.travel + 0.04);
    this.ground.normalAt(w.point.x, w.point.z, rad, w.normal);
    w.r.x = w.point.x - b.p.x; w.r.y = w.point.y - b.p.y; w.r.z = w.point.z - b.p.z;
  }

  _suspension() {
    const b = this.body, s = this.cfg.suspension, W = this.wheels, vel = this._c;
    for (let i = 0; i < 4; i++) {
      const w = W[i];
      if (!w.contact) continue;
      const other = W[i ^ 1];
      b.velocityAt(w.r, vel);
      const n = w.normal, rate = -(vel.x * n.x + vel.y * n.y + vel.z * n.z);
      let F = s.stiffness * w.pen + (rate > 0 ? s.bump : s.rebound) * rate;
      F += s.antiRoll * (Math.min(w.pen, s.travel) - Math.min(other.pen, s.travel));
      if (w.pen > s.travel) F += s.bumpStop * (w.pen - s.travel) + (rate > 0 ? 5000 * rate : 0);
      w.load = clamp(F, 0, s.maxForce);
      b.addForceAt(n.x * w.load, n.y * w.load, n.z * w.load, w.r);
    }
  }

  _tires(dt, drive, brake) {
    const b = this.body, c = this.cfg, W = this.wheels, wc = c.wheel, rad = wc.radius;
    const share = c.mass / 4, freeMass = 1 / (1 / share + (rad * rad) / wc.inertia);
    // Diferansiyel kilidi: düşük hızda çekiş, yüke göre yere basan tekerleklere gider
    let sum = 0; for (const w of W) if (w.contact) sum += w.load;
    const lock = sum > 500 ? 1 - clamp((Math.abs(this.speed) - 3) / 5, 0, 1) : 0;
    for (const w of W) {
      const split = w.front ? c.drive.frontSplit : 1 - c.drive.frontSplit;
      const bs = w.front ? c.brake.frontSplit : 1 - c.brake.frontSplit;
      let Tb = brake * c.brake.torque * 2 * bs;
      if (Math.abs(this.throttleOut) < 0.05) Tb += c.brake.engine;
      let Td = drive * lerp(split * 0.5, w.contact ? w.load / (sum || 1) : 0, lock);

      if (w.contact && w.load > 0) {
        const n = w.normal, s = this.ground.surfaceAt(w.point.x, w.point.z, this._s);
        const mu = s.friction * (w.front ? c.tire.frontGrip : c.tire.rearGrip), muFz = mu * w.load;
        // Basit ABS ve çekiş kontrolü: tutuşun biraz üstünde sınırla
        Tb = Math.min(Tb, muFz * rad * 0.92);
        Td = clamp(Td, -muFz * rad * 1.08, muFz * rad * 1.08);
        w.omega += (Td * dt) / wc.inertia;

        // Temas düzleminde ileri / yan eksenler
        const f = b.toWorld(Math.sin(w.angle), 0, Math.cos(w.angle), this._b);
        const d = f.x * n.x + f.y * n.y + f.z * n.z;
        f.x -= n.x * d; f.y -= n.y * d; f.z -= n.z * d;
        const l = 1 / (len3(f.x, f.y, f.z) || 1);
        f.x *= l; f.y *= l; f.z *= l;
        const sx = n.y * f.z - n.z * f.y, sy = n.z * f.x - n.x * f.z, sz = n.x * f.y - n.y * f.x;

        const v = b.velocityAt(w.r, this._c);
        const vLong = v.x * f.x + v.y * f.y + v.z * f.z;
        const vLat = v.x * sx + v.y * sy + v.z * sz;
        const ws = w.omega * rad, slip = Math.abs(ws - vLong);
        const limX = Math.min((slip * freeMass) / dt + Tb / rad, (slip * share) / dt);
        const limY = (Math.abs(vLat) * share * 0.5) / dt;
        const t = tireForce(c.tire, muFz, vLong, vLat, ws, limX, limY, this._t);
        w.slip = t.slip;
        w.omega -= (t.fx * rad * dt) / wc.inertia;
        const roll = c.rolling * s.rolling * w.load * clamp(vLong, -1, 1);
        const fx = t.fx - roll;
        b.addForceAt(f.x * fx + sx * t.fy, f.y * fx + sy * t.fy, f.z * fx + sz * t.fy, w.r);
      } else {
        w.slip = 0;
        w.omega += (Td * 0.25 * dt) / wc.inertia;
        w.omega *= 1 - 0.6 * dt;
      }
      w.omega = moveToward(w.omega, 0, (Tb * dt) / wc.inertia);
      w.omega = clamp(w.omega, -90, 90);
      w.spin += w.omega * dt;
    }
  }

  /** Noktasal temas için ardışık darbe çözümü (sürtünmeli, sekmesiz). */
  _resolve(r, n, pen, mu, dt) {
    const b = this.body, v = b.velocityAt(r, this._c);
    const vn = v.x * n.x + v.y * n.y + v.z * n.z;
    const bias = Math.min(1.6, (0.15 * Math.max(0, pen - 0.01)) / dt);
    if (vn >= bias) return;
    const jn = (bias - vn) / b.invMassAlong(n, r);
    if (vn < -1) this.impact = Math.max(this.impact, Math.min(1, -vn / 12));
    b.applyImpulseAt(n.x * jn, n.y * jn, n.z * jn, r);
    b.velocityAt(r, v);
    const d = v.x * n.x + v.y * n.y + v.z * n.z;
    const t = this._e;
    t.x = v.x - n.x * d; t.y = v.y - n.y * d; t.z = v.z - n.z * d;
    const vt = len3(t.x, t.y, t.z);
    if (vt < 1e-5) return;
    t.x /= -vt; t.y /= -vt; t.z /= -vt;
    const jt = Math.min(vt / b.invMassAlong(t, r), mu * jn);
    b.applyImpulseAt(t.x * jt, t.y * jt, t.z * jt, r);
  }

  _hullGround(dt) {
    const b = this.body, r = this._a, n = this._n;
    // Araç dikken alt gövde gevşek karı yarar ve kayar; devrilince kar gövdeyi taşır
    const up = clamp((this.upY - 0.5) / 0.3, 0, 1), sink = lerp(0.62, 0.9, up), mu = lerp(0.3, 0.05, up);
    for (const h of this.hull) {
      b.toWorld(h.x, h.y, h.z, r);
      const x = b.p.x + r.x, z = b.p.z + r.z;
      const pen = this.ground.hullHeight(x, z, sink) - (b.p.y + r.y);
      if (pen <= 0) continue;
      this.ground.normalAt(x, z, 0.6, n);
      this._resolve(r, n, pen * n.y, mu, dt);
    }
  }

  _obstacles(dt) {
    if (!this.colliders) return;
    const b = this.body, c = this.cfg, { halfWidth: W, halfLength: L, height: H } = c.size;
    const lo = 0.36 - c.com.y, hi = H - c.com.y, cx = -c.com.x, cz = -c.com.z;
    for (const o of this.colliders.query(b.p.x, b.p.z, this._near)) {
      const dx = o.x - b.p.x, dz = o.z - b.p.z;
      if (dx * dx + dz * dz > (o.r + 3) ** 2) continue;
      const oy = o.h ? clamp(b.p.y, o.y, o.y + o.h) : o.y;
      const q = b.toLocal(dx, oy - b.p.y, dz, this._d);
      let px = clamp(q.x, cx - W, cx + W), py = clamp(q.y, lo, hi), pz = clamp(q.z, cz - L, cz + L);
      let nx = px - q.x, ny = py - q.y, nz = pz - q.z;
      let dist = len3(nx, ny, nz), pen;
      if (dist > o.r) continue;
      if (dist < 1e-4) {
        // Merkez kutunun içinde: en yakın yan yüzden dışarı it
        const ex = W - Math.abs(q.x - cx), ez = L - Math.abs(q.z - cz);
        nx = ny = nz = 0;
        if (ex < ez) { nx = q.x > cx ? -1 : 1; pen = ex + o.r; } else { nz = q.z > cz ? -1 : 1; pen = ez + o.r; }
      } else { nx /= dist; ny /= dist; nz /= dist; pen = o.r - dist; }
      const n = b.toWorld(nx, ny, nz, this._n), r = b.toWorld(px, py, pz, this._a);
      if (o.h) { // gövde: yalnızca yatay tepki
        const l = len2(n.x, n.z) || 1;
        n.x /= l; n.y = 0; n.z /= l;
      }
      this._resolve(r, n, pen, 0.25, dt);
    }
  }

  /** Pedallara basılmıyorken yamaçta kaymayı önleyen durma tutuşu. */
  _parkingHold({ throttle, brake }, dt) {
    const b = this.body, idle = throttle < 0.05 && (brake < 0.05 || this.gear > 0);
    const grounded = this.wheels.filter((w) => w.contact).length;
    if (!idle || grounded < 3 || this.upY < 0.8 || len3(b.v.x, b.v.y, b.v.z) > 0.35) { this.anchor = null; return; }
    // Statik sürtünme: durulan noktaya kritik sönümlü yatay bağ
    const a = this.anchor || (this.anchor = { x: b.p.x, z: b.p.z });
    const k = Math.min(1, 14 * dt);
    b.v.x += ((a.x - b.p.x) * 6 - b.v.x) * k;
    b.v.z += ((a.z - b.p.z) * 6 - b.v.z) * k;
    b.w.y *= 1 - k;
    for (const w of this.wheels) w.omega *= 1 - k;
  }

  _bounds() {
    const b = this.body, p = b.p;
    this.ground.confine(p, b.v);
    const g = this.ground.hullHeight(p.x, p.z) - 0.6;
    if (p.y < g - 1.5 || !Number.isFinite(p.y)) this.place(Number.isFinite(p.x) ? p.x : 0, Number.isFinite(p.z) ? p.z : 0, this.heading() || 0);
  }
}
