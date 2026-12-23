// Statik engeller (ağaç gövdesi, kaya, köprü korkuluğu). Dünya dilimleriyle birlikte eklenip silinir.
export class Colliders {
  constructor(cell = 12) { this.cell = cell; this.groups = new Map(); this.moving = null; }

  key(i, j) { return i * 1e6 + j; }

  /** h varsa dikey silindir (y..y+h), yoksa küre. group: birlikte silinecek küme. */
  add(c, group = 0) {
    let g = this.groups.get(group);
    if (!g) this.groups.set(group, (g = { map: new Map(), z0: 1e12, z1: -1e12 }));
    const k = this.key(Math.floor(c.x / this.cell), Math.floor(c.z / this.cell));
    const l = g.map.get(k); if (l) l.push(c); else g.map.set(k, [c]);
    g.z0 = Math.min(g.z0, c.z); g.z1 = Math.max(g.z1, c.z);
  }
  remove(group) { this.groups.delete(group); }
  get count() { let n = 0; for (const g of this.groups.values()) for (const l of g.map.values()) n += l.length; return n; }

  query(x, z, out) {
    out.length = 0;
    const i = Math.floor(x / this.cell), j = Math.floor(z / this.cell), m = this.cell * 2;
    for (const g of this.groups.values()) {
      if (z < g.z0 - m || z > g.z1 + m) continue;
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const l = g.map.get(this.key(i + a, j + b)); if (l) for (const c of l) out.push(c); }
    }
    if (this.moving) for (const c of this.moving) if (Math.abs(c.x - x) < m && Math.abs(c.z - z) < m) out.push(c);
    return out;
  }
}
