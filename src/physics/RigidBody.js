// Minimal 6 serbestlik dereceli katı cisim. Konum = ağırlık merkezi.
export class RigidBody {
  constructor(mass, inertia) {
    this.mass = mass;
    this.invMass = 1 / mass;
    this.invI = [1 / inertia.x, 1 / inertia.y, 1 / inertia.z];
    this.p = { x: 0, y: 0, z: 0 };
    this.q = { x: 0, y: 0, z: 0, w: 1 };
    this.v = { x: 0, y: 0, z: 0 };
    this.w = { x: 0, y: 0, z: 0 };
    this.f = { x: 0, y: 0, z: 0 };
    this.t = { x: 0, y: 0, z: 0 };
    this.R = new Float64Array(9);  // gövde -> dünya
    this.Iw = new Float64Array(9); // dünya uzayında ters eylemsizlik
    this.refresh();
  }

  refresh() {
    const { x, y, z, w } = this.q, R = this.R;
    R[0] = 1 - 2 * (y * y + z * z); R[1] = 2 * (x * y - z * w); R[2] = 2 * (x * z + y * w);
    R[3] = 2 * (x * y + z * w); R[4] = 1 - 2 * (x * x + z * z); R[5] = 2 * (y * z - x * w);
    R[6] = 2 * (x * z - y * w); R[7] = 2 * (y * z + x * w); R[8] = 1 - 2 * (x * x + y * y);
    const [a, b, c] = this.invI, I = this.Iw;
    for (let r = 0; r < 3; r++) for (let s = 0; s < 3; s++) {
      I[r * 3 + s] = R[r * 3] * a * R[s * 3] + R[r * 3 + 1] * b * R[s * 3 + 1] + R[r * 3 + 2] * c * R[s * 3 + 2];
    }
  }

  toWorld(x, y, z, o) {
    const R = this.R;
    o.x = R[0] * x + R[1] * y + R[2] * z;
    o.y = R[3] * x + R[4] * y + R[5] * z;
    o.z = R[6] * x + R[7] * y + R[8] * z;
    return o;
  }

  toLocal(x, y, z, o) {
    const R = this.R;
    o.x = R[0] * x + R[3] * y + R[6] * z;
    o.y = R[1] * x + R[4] * y + R[7] * z;
    o.z = R[2] * x + R[5] * y + R[8] * z;
    return o;
  }

  /** r: ağırlık merkezinden dünya ekseninde kaldıraç kolu. */
  velocityAt(r, o) {
    const { v, w } = this;
    o.x = v.x + w.y * r.z - w.z * r.y;
    o.y = v.y + w.z * r.x - w.x * r.z;
    o.z = v.z + w.x * r.y - w.y * r.x;
    return o;
  }

  addForceAt(fx, fy, fz, r) {
    const { f, t } = this;
    f.x += fx; f.y += fy; f.z += fz;
    t.x += r.y * fz - r.z * fy;
    t.y += r.z * fx - r.x * fz;
    t.z += r.x * fy - r.y * fx;
  }

  applyImpulseAt(jx, jy, jz, r) {
    const m = this.invMass, I = this.Iw, { v, w } = this;
    v.x += jx * m; v.y += jy * m; v.z += jz * m;
    const x = r.y * jz - r.z * jy, y = r.z * jx - r.x * jz, z = r.x * jy - r.y * jx;
    w.x += I[0] * x + I[1] * y + I[2] * z;
    w.y += I[3] * x + I[4] * y + I[5] * z;
    w.z += I[6] * x + I[7] * y + I[8] * z;
  }

  /** n yönündeki etkin ters kütle. */
  invMassAlong(n, r) {
    const I = this.Iw;
    const x = r.y * n.z - r.z * n.y, y = r.z * n.x - r.x * n.z, z = r.x * n.y - r.y * n.x;
    return this.invMass
      + x * (I[0] * x + I[1] * y + I[2] * z)
      + y * (I[3] * x + I[4] * y + I[5] * z)
      + z * (I[6] * x + I[7] * y + I[8] * z);
  }

  integrateVelocity(dt) {
    const { v, w, f, t, Iw: I } = this, m = this.invMass * dt;
    v.x += f.x * m; v.y += f.y * m; v.z += f.z * m;
    w.x += (I[0] * t.x + I[1] * t.y + I[2] * t.z) * dt;
    w.y += (I[3] * t.x + I[4] * t.y + I[5] * t.z) * dt;
    w.z += (I[6] * t.x + I[7] * t.y + I[8] * t.z) * dt;
    f.x = f.y = f.z = t.x = t.y = t.z = 0;
  }

  integratePosition(dt) {
    const { p, q, v, w } = this, h = dt * 0.5;
    p.x += v.x * dt; p.y += v.y * dt; p.z += v.z * dt;
    const { x, y, z, w: s } = q;
    q.x += h * (w.x * s + w.y * z - w.z * y);
    q.y += h * (w.y * s + w.z * x - w.x * z);
    q.z += h * (w.z * s + w.x * y - w.y * x);
    q.w -= h * (w.x * x + w.y * y + w.z * z);
    const l = 1 / Math.hypot(q.x, q.y, q.z, q.w);
    q.x *= l; q.y *= l; q.z *= l; q.w *= l;
    this.refresh();
  }
}
