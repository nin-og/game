import type { Pt } from './data';

export interface Road { name: string; width: number; pts: Pt[]; oneWay?: boolean; }
export function nearestOnPath(p: Pt, pts: Pt[]) {
  let best = { d: Infinity, x: 0, z: 0 };
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, az] = pts[i]!, [bx, bz] = pts[i + 1]!;
    const dx = bx - ax, dz = bz - az;
    const t = Math.max(0, Math.min(1, ((p[0] - ax) * dx + (p[1] - az) * dz) / (dx * dx + dz * dz || 1)));
    const x = ax + dx * t, z = az + dz * t, d = Math.hypot(p[0] - x, p[1] - z);
    if (d < best.d) best = { d, x, z };
  }
  return best;
}
export function inside(p: Pt, poly: Pt[]) {
  let hit = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i]!, [xj, zj] = poly[j]!;
    if (zi > p[1] !== zj > p[1] && p[0] < ((xj - xi) * (p[1] - zi)) / (zj - zi) + xi) hit = !hit;
  }
  return hit;
}
/** Evenly spaced points along a path. */
export function resample(pts: Pt[], step: number): Pt[] {
  const out: Pt[] = [pts[0]!];
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, az] = pts[i]!, [bx, bz] = pts[i + 1]!;
    const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / step));
    for (let k = 1; k <= n; k++) out.push([ax + (bx - ax) * k / n, az + (bz - az) * k / n]);
  }
  return out;
}
/** Replaces each corner with a curve of roughly the given radius. */
export function roundCorners(pts: Pt[], radius: number): Pt[] {
  if (!radius) return pts;
  const out: Pt[] = [pts[0]!];
  for (let i = 1; i < pts.length - 1; i++) {
    const a = pts[i - 1]!, b = pts[i]!, c = pts[i + 1]!;
    const l1 = Math.hypot(a[0] - b[0], a[1] - b[1]), l2 = Math.hypot(c[0] - b[0], c[1] - b[1]);
    const r1 = Math.min(radius, l1 * 0.5) / l1, r2 = Math.min(radius, l2 * 0.5) / l2;
    const p: Pt = [b[0] + (a[0] - b[0]) * r1, b[1] + (a[1] - b[1]) * r1];
    const q: Pt = [b[0] + (c[0] - b[0]) * r2, b[1] + (c[1] - b[1]) * r2];
    for (let k = 0; k <= 8; k++) {
      const t = k / 8, u = 1 - t;
      out.push([u * u * p[0] + 2 * u * t * b[0] + t * t * q[0], u * u * p[1] + 2 * u * t * b[1] + t * t * q[1]]);
    }
  }
  out.push(pts[pts.length - 1]!);
  return out;
}

/** Route finding over the road network, used by the computer drivers. */
export function buildNav(roads: Road[], targets: Pt[]) {
  const nodes: Pt[] = [], links: number[][] = [], owner: number[] = [];
  // links[u] lists the nodes a car can drive from to reach u
  const join = (from: number, to: number) => { if (!links[to]!.includes(from)) links[to]!.push(from); };
  const link = (a: number, b: number) => { join(a, b); join(b, a); };
  roads.forEach((r, ri) => resample(r.pts, 3.5).forEach((p, i) => {
    nodes.push(p); links.push([]); owner.push(ri);
    if (i) (r.oneWay ? join : link)(nodes.length - 2, nodes.length - 1);
  }));
  for (let i = 0; i < nodes.length; i++) for (let j = i + 1; j < nodes.length; j++) {
    if (owner[i] !== owner[j] && Math.hypot(nodes[i]![0] - nodes[j]![0], nodes[i]![1] - nodes[j]![1]) < 3.6) link(i, j);
  }
  const nearest = (x: number, z: number) => {
    let best = 0, bd = Infinity;
    nodes.forEach((n, i) => { const d = (n[0] - x) ** 2 + (n[1] - z) ** 2; if (d < bd) { bd = d; best = i; } });
    return best;
  };
  const tables = targets.map(t => {
    const dist = nodes.map(() => Infinity), next = nodes.map(() => -1), done = nodes.map(() => false);
    dist[nearest(t[0], t[1])] = 0;
    for (;;) {
      let u = -1;
      for (let i = 0; i < nodes.length; i++) if (!done[i] && dist[i]! < Infinity && (u < 0 || dist[i]! < dist[u]!)) u = i;
      if (u < 0) break;
      done[u] = true;
      for (const v of links[u]!) {
        const d = dist[u]! + Math.hypot(nodes[u]![0] - nodes[v]![0], nodes[u]![1] - nodes[v]![1]);
        if (d < dist[v]!) { dist[v] = d; next[v] = u; }
      }
    }
    return { dist, next };
  });
  return {
    nodes, nearest,
    /** Point to steer for: `ahead` road points along the shortest route to checkpoint k. */
    aim(x: number, z: number, k: number, ahead = 4): Pt {
      // where two roads run close together, join the one that is shorter from here, or a car can circle between them
      let n = nearest(x, z), best = Infinity;
      const { dist } = tables[k]!;
      nodes.forEach((p, i) => {
        const gap = Math.hypot(p[0] - x, p[1] - z);
        if (gap < 9 && dist[i]! + gap * 2 < best) { best = dist[i]! + gap * 2; n = i; }
      });
      for (let i = 0; i < ahead && tables[k]!.next[n]! >= 0; i++) n = tables[k]!.next[n]!;
      return nodes[n]!;
    },
    reachable: () => tables.every(t => t.dist.every(d => d < Infinity)),
    routeLength: (x: number, z: number, k: number) => tables[k]!.dist[nearest(x, z)]!,
  };
}

/** Rounds every road and then snaps loose ends onto the road they were drawn to meet. */
export function finishRoads(defs: { name: string; width: number; pts: Pt[]; round?: number }[], toWorld: (p: Pt) => Pt): Road[] {
  const roads: Road[] = defs.map(d => ({ name: d.name, width: d.width, pts: roundCorners(d.pts.map(toWorld), d.round ?? 16) }));
  for (const r of roads) for (const end of [0, r.pts.length - 1]) {
    let best = { d: 12, x: 0, z: 0 };
    for (const o of roads) {
      if (o === r) continue;
      const n = nearestOnPath(r.pts[end]!, o.pts);
      if (n.d < best.d) best = n;
    }
    if (best.d < 12) r.pts[end] = [best.x, best.z];
  }
  return roads;
}
