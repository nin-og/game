// The playing fields: mown turf with real grass blades, the sand athletics track and the cricket ground.
import * as THREE from 'three';
import { box, canvasTex, M, mesh } from './kit';
import { fbm } from '../materials';
import { TRACK, W, type Pt } from './data';
import { BOWL, CRICKET_DEPTH, CRICKET_POLY, gridLines, heightAt } from './terrain';
import { floodlight, post, type Obstacle } from './sports';

const LANE = 9.76; // width of the sand track
const BLADES_FAR = 58; // metres beyond which the blades are dropped and the turf alone shows

const seeded = (s: number) => () => (s = (s * 16807) % 2147483647) / 2147483647;

/** Tiling detail: `tone` is the average brightness, the specks give it grain. */
const grain = (base: string, specks: string[], count: number, len: number, seed: number) => {
  const r = seeded(seed);
  const t = canvasTex(512, 512, g => {
    g.fillStyle = base; g.fillRect(0, 0, 512, 512);
    for (let i = 0; i < count; i++) {
      g.strokeStyle = specks[Math.floor(r() * specks.length)]!;
      g.lineWidth = 1 + r() * 1.6;
      const x = r() * 512, y = r() * 512, a = r() * 7;
      // draw wrapped copies so the tile has no seams
      for (const ox of [-512, 0, 512]) for (const oy of [-512, 0, 512]) {
        if (x + ox < -10 || x + ox > 522 || y + oy < -10 || y + oy > 522) continue;
        g.beginPath(); g.moveTo(x + ox, y + oy); g.lineTo(x + ox + Math.cos(a) * len, y + oy + Math.sin(a) * len); g.stroke();
      }
    }
  });
  t.anisotropy = 8;
  return t;
};

const turfMaterial = () => new THREE.MeshStandardMaterial({
  map: grain('#d2d8c4', ['#ffffff', '#aab48f', '#eef2dc', '#8f9a74'], 9000, 7, 11),
  vertexColors: true, roughness: 1, envMapIntensity: 0.4,
});

/** Keeps the part of a polygon on one side of a line along an axis. */
function clip(poly: Pt[], axis: 0 | 1, limit: number, keepBelow: boolean) {
  const out: Pt[] = [];
  const ok = (p: Pt) => (keepBelow ? p[axis] <= limit : p[axis] >= limit);
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i]!, b = poly[(i + 1) % poly.length]!;
    if (ok(a)) out.push(a);
    if (ok(a) !== ok(b)) {
      const t = (limit - a[axis]) / (b[axis] - a[axis]);
      out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
    }
  }
  return out;
}

/** Collects flat or draped triangles; `toWorld` places the polygon's own coordinates on the map. */
function surfaceBuilder(toWorld: (p: Pt) => Pt, lift: number) {
  const pos: number[] = [], uv: number[] = [], col: number[] = [];
  const colour = new THREE.Color();
  return {
    add(poly: Pt[], shade: (x: number, z: number) => string, tile: number) {
      if (poly.length < 3) return;
      const tris = THREE.ShapeUtils.triangulateShape(poly.map(p => new THREE.Vector2(p[0], p[1])), []);
      for (const tri of tris) {
        const w = tri.map(i => toWorld(poly[i]!));
        const [a, b, c] = [w[0]!, w[1]!, w[2]!];
        if ((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) > 0) [w[1], w[2]] = [c, b]; // face upwards
        for (const [x, z] of w) {
          pos.push(x, heightAt(x, z) + lift, z);
          uv.push(x / tile, z / tile);
          colour.set(shade(x, z));
          col.push(colour.r, colour.g, colour.b);
        }
      }
    },
    mesh(parent: THREE.Object3D, mat: THREE.Material, name: string) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      g.computeVertexNormals();
      const m = new THREE.Mesh(g, mat);
      m.receiveShadow = true;
      m.name = name;
      parent.add(m);
      return m;
    },
  };
}

/** A clump of five thin blades, one unit tall, lit like the lawn it grows from. */
function clumpGeometry() {
  const r = seeded(5);
  const pos: number[] = [], nor: number[] = [], col: number[] = [];
  for (let i = 0; i < 5; i++) {
    const a = r() * 7, d = r() * 0.3, x = Math.cos(a) * d, z = Math.sin(a) * d, yaw = r() * 7;
    const w = 0.045, ex = Math.cos(yaw) * w, ez = Math.sin(yaw) * w, lx = (r() - 0.5) * 0.25, lz = (r() - 0.5) * 0.25, h = 0.7 + r() * 0.5;
    const A = [x - ex, 0, z - ez], B = [x + ex, 0, z + ez], C = [x + lx, h, z + lz];
    // both windings, so the blade shows from either side while keeping an upward normal
    for (const tri of [[A, B, C], [B, A, C]]) for (const v of tri) {
      pos.push(v[0]!, v[1]!, v[2]!);
      nor.push(0, 1, 0);
      const k = v === C ? 1.25 : 0.62;
      col.push(k, k, k * 0.85);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return g;
}

/** Sows clumps over an area; each tile of them switches off when the camera is far away. */
function sow(parent: THREE.Object3D, area: { x0: number; x1: number; z0: number; z1: number }, shade: (x: number, z: number) => string | null, height: number | ((x: number, z: number) => number)) {
  const TILE = 20, STEP = 1.1;
  const geo = clumpGeometry(), r = seeded(77);
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, envMapIntensity: 0.4 });
  const dummy = new THREE.Object3D(), colour = new THREE.Color();
  for (let tx = area.x0; tx < area.x1; tx += TILE) for (let tz = area.z0; tz < area.z1; tz += TILE) {
    const cx = tx + TILE / 2, cz = tz + TILE / 2, cy = heightAt(cx, cz);
    const matrices: THREE.Matrix4[] = [], colours: THREE.Color[] = [];
    for (let x = tx; x < tx + TILE - 0.01; x += STEP) for (let z = tz; z < tz + TILE - 0.01; z += STEP) {
      const px = x + r() * STEP, pz = z + r() * STEP, c = shade(px, pz);
      if (!c) continue;
      dummy.position.set(px - cx, heightAt(px, pz) - cy + 0.03, pz - cz);
      dummy.rotation.y = r() * 7;
      dummy.scale.set(1, (typeof height === 'number' ? height : height(px, pz)) * (0.75 + r() * 0.5), 1);
      dummy.updateMatrix();
      matrices.push(dummy.matrix.clone());
      colour.set(c).multiplyScalar(0.85 + r() * 0.3);
      colours.push(colour.clone());
    }
    if (!matrices.length) continue;
    const blades = new THREE.InstancedMesh(geo, mat, matrices.length);
    matrices.forEach((m, i) => { blades.setMatrixAt(i, m); blades.setColorAt(i, colours[i]!); });
    blades.receiveShadow = true;
    blades.name = 'Grass';
    blades.computeBoundingSphere();
    const lod = new THREE.LOD();
    lod.position.set(cx, cy, cz);
    lod.addLevel(blades, 0);
    lod.addLevel(new THREE.Object3D(), BLADES_FAR);
    parent.add(lod);
  }
}

const inPoly = (x: number, z: number, poly: Pt[]) => {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [ax, az] = poly[j]!, [bx, bz] = poly[i]!;
    if ((az > z) !== (bz > z) && x < ((bx - ax) * (z - az)) / (bz - az) + ax) inside = !inside;
  }
  return inside;
};

/** Football pitch of real grass inside a plain sand running track, with goals and floodlights. */
export function athletics(root: THREE.Object3D, tile: THREE.Object3D, solid: Obstacle) {
  const [cx, cz] = W(TRACK.at), a = (TRACK.turn * Math.PI) / 180, cos = Math.cos(a), sin = Math.sin(a);
  const { length, width } = TRACK, half = (length - width) / 2;
  const toWorld = ([x, z]: Pt): Pt => [cx + x * cos - z * sin, cz + x * sin + z * cos];
  const toLocal = (x: number, z: number): Pt => [(x - cx) * cos + (z - cz) * sin, -(x - cx) * sin + (z - cz) * cos];
  const capsule = (r: number) => {
    const pts: Pt[] = [];
    for (let i = 0; i <= 32; i++) { const t = Math.PI + (i / 32) * Math.PI; pts.push([Math.cos(t) * r, -half + Math.sin(t) * r]); }
    for (let i = 0; i <= 32; i++) { const t = (i / 32) * Math.PI; pts.push([Math.cos(t) * r, half + Math.sin(t) * r]); }
    return pts;
  };
  const outer = capsule(width / 2), inner = capsule(width / 2 - LANE);

  // A narrow grass shoulder ties the track into the snow beyond its kerb.
  const verge = surfaceBuilder(toWorld, 0.031), apron = capsule(width / 2 + 2.4);
  for (let i = 0; i < outer.length; i++) {
    const j = (i + 1) % outer.length;
    verge.add([outer[i], outer[j], apron[j], apron[i]], () => '#84956a', 4);
  }
  verge.mesh(root, turfMaterial(), 'TrackShoulder');
  // Two banks of seating with a central stair aisle and warm riser lighting.
  const edge = width / 2 + 3;
  solid(edge + 2.4, 0, 4.8, 33);
  for (let row = 0; row < 6; row++) {
    const x = edge + row * 0.8 + 0.4, h = 0.37 * (row + 1);
    for (const e of [-1, 1]) {
      box(tile, 0.8, h, 15, M.slab, x, h / 2, e * 9);
      box(tile, 0.6, 0.12, 14.8, row % 3 ? M.navy : M.frame, x, h + 0.06, e * 9);
      box(tile, 0.04, 0.045, 1.2, M.lamp, x - 0.41, h - 0.12, e * 2.2);
    }
    for (let i = 0; i < 2; i++) {
      const rise = h - (1 - i) * 0.185;
      box(tile, 0.4, rise, 3, M.granite, x + (i - 0.5) * 0.4, rise / 2, 0);
    }
  }
  for (let i = -8; i <= 8; i++) box(tile, 0.08, 1, 0.08, M.iron, edge + 4.75, 2.72, i * 2);
  box(tile, 0.1, 0.1, 33, M.iron, edge + 4.75, 3.22, 0);

  const sand = new THREE.MeshStandardMaterial({ map: grain('#c4a270', ['#d8bd8d', '#a9875a', '#e2cda2', '#8f744f', '#bd9c6b'], 16000, 2.5, 29), vertexColors: true, roughness: 1, envMapIntensity: 0.35 });
  const track = surfaceBuilder(toWorld, 0.05);
  const n = outer.length;
  const trodden = (x: number, z: number) => { const v = 0.86 + fbm(x / 40, z / 40, 8, 4, 9) * 0.28; return `rgb(${[v, v, v].map(k => Math.min(255, Math.round(k * 255))).join(',')})`; };
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    track.add([outer[i]!, outer[j]!, inner[j]!, inner[i]!], trodden, 5);
  }
  track.mesh(root, sand, 'SandTrack');

  const lanes = surfaceBuilder(toWorld, 0.064);
  for (let lane = 0; lane <= 8; lane++) {
    const r = width / 2 - lane * LANE / 8, a = capsule(r), b = capsule(r - 0.085);
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      lanes.add([a[i], a[j], b[j], b[i]], () => '#fff5dc', 4);
    }
  }
  lanes.mesh(root, new THREE.MeshStandardMaterial({ vertexColors: true }), 'LaneLines');
  // the pitch, mown in stripes
  const STRIPES = ['#5f8f38', '#73a344'], BAND = 9;
  const stripe = (lz: number) => STRIPES[((Math.floor(lz / BAND) % 2) + 2) % 2]!;
  const pitch = surfaceBuilder(toWorld, 0.04);
  for (let k = Math.floor(-length / 2 / BAND); k * BAND < length / 2; k++) {
    const band = clip(clip(inner, 1, k * BAND, false), 1, (k + 1) * BAND, true);
    const tone = stripe((k + 0.5) * BAND);
    pitch.add(band, () => tone, 4);
  }
  pitch.mesh(root, turfMaterial(), 'FootballTurf');

  // chalk lines
  const fw = 70, fl = 110;
  type Seg = [number, number, number, number];
  const lines: Seg[] = [];
  const rect = (x0: number, z0: number, x1: number, z1: number) => lines.push([x0, z0, x1, z0], [x1, z0, x1, z1], [x1, z1, x0, z1], [x0, z1, x0, z0]);
  rect(-fw / 2, -fl / 2, fw / 2, fl / 2);
  lines.push([-fw / 2, 0, fw / 2, 0]);
  for (const e of [-1, 1]) rect(-18, e * fl / 2, 18, e * (fl / 2 - 16));
  for (let i = 0; i < 40; i++) { const t = (i / 40) * Math.PI * 2, u = ((i + 1) / 40) * Math.PI * 2; lines.push([Math.cos(t) * 9, Math.sin(t) * 9, Math.cos(u) * 9, Math.sin(u) * 9]); }
  const chalk = surfaceBuilder(toWorld, 0.07);
  for (const [x0, z0, x1, z1] of lines) {
    const l = Math.hypot(x1 - x0, z1 - z0) || 1, ox = (-(z1 - z0) / l) * 0.12, oz = ((x1 - x0) / l) * 0.12;
    chalk.add([[x0 + ox, z0 + oz], [x1 + ox, z1 + oz], [x1 - ox, z1 - oz], [x0 - ox, z0 - oz]], () => '#ffffff', 4);
  }
  chalk.mesh(root, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }), 'PitchLines');

  const onLine = (x: number, z: number) => lines.some(([x0, z0, x1, z1]) => {
    const dx = x1 - x0, dz = z1 - z0, t = Math.max(0, Math.min(1, ((x - x0) * dx + (z - z0) * dz) / (dx * dx + dz * dz)));
    return Math.hypot(x - x0 - dx * t, z - z0 - dz * t) < 0.4;
  });
  const world = inner.map(toWorld), xs = world.map(p => p[0]), zs = world.map(p => p[1]);
  sow(root, { x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs), z1: Math.max(...zs) }, (x, z) => {
    const [lx, lz] = toLocal(x, z);
    if (Math.hypot(lx, Math.max(0, Math.abs(lz) - half)) > width / 2 - LANE - 0.3 || onLine(lx, lz)) return null;
    return stripe(lz);
  }, 0.19);

  for (const e of [-1, 1]) {
    const z = e * fl / 2;
    for (const side of [-1, 1]) {
      solid(side * 3.7, z + e, 0.24, 2.24);
      solid(side * (width / 2 + 2), e * half, 0.56, 0.56);
    }
    for (const x of [-3.7, 3.7]) { post(tile, x, z, 2.4, M.frame); post(tile, x, z + e * 2, 1.4, M.frame); }
    box(tile, 7.5, 0.14, 0.14, M.frame, 0, 2.4, z);
    for (let x = -3.4; x < 3.5; x += 0.7) box(tile, 0.03, 0.03, 2.1, M.pole, x, 2.36, z + e * 1);
    for (const x of [-1, 1]) floodlight(tile, x * (width / 2 + 2), e * (length / 2 - width / 2));
  }
  return { outline: outer.map(toWorld), lights: [-1, 1].flatMap(e => [-1, 1].map(x => toWorld([x * (width / 2 - 12), e * (half)]))) };
}

/** The sunken cricket ground: mown rings down the slopes, a clay pitch, rope, stumps and one floodlight. */
export function cricket(root: THREE.Object3D, tile: THREE.Object3D, ox: number, oz: number, solid: Obstacle) {
  const RINGS = ['#5b8a36', '#709f41'], TURN = 0.5, cos = Math.cos(TURN), sin = Math.sin(TURN);
  // the banks are left a darker, rougher green than the mown outfield, so the slope reads from the car
  const onBank = (x: number, z: number) => { const h = heightAt(x, z); return h < -0.06 && h > -CRICKET_DEPTH + 0.06; };
  const ring = (x: number, z: number) => (onBank(x, z) ? '#47702a' : RINGS[Math.floor(Math.hypot(x - ox, z - oz) / 8) % 2]!);
  const toPitch = (x: number, z: number): Pt => [(x - ox) * cos + (z - oz) * sin, -(x - ox) * sin + (z - oz) * cos];
  const fromPitch = ([x, z]: Pt): Pt => [ox + x * cos - z * sin, oz + x * sin + z * cos];
  const same = (p: Pt) => p;

  const turf = surfaceBuilder(same, 0.04);
  const xl = gridLines(BOWL.x0, BOWL.x1, BOWL.x0, BOWL.x1), zl = gridLines(BOWL.z0, BOWL.z1, BOWL.z0, BOWL.z1);
  xl.sort((a, b) => a - b); zl.sort((a, b) => a - b);
  for (let i = 0; i < xl.length - 1; i++) for (let j = 0; j < zl.length - 1; j++) {
    const x0 = xl[i]!, x1 = xl[i + 1]!, z0 = zl[j]!, z1 = zl[j + 1]!;
    if (x1 - x0 < 0.001 || z1 - z0 < 0.001) continue;
    const corners: Pt[] = [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
    if (corners.every(c => inPoly(c[0], c[1], CRICKET_POLY))) {
      turf.add([[x0, z0], [x1, z0], [x0, z1]], ring, 4);
      turf.add([[x1, z0], [x1, z1], [x0, z1]], ring, 4);
    } else turf.add(clip(clip(clip(clip(CRICKET_POLY, 0, x0, false), 0, x1, true), 1, z0, false), 1, z1, true), ring, 4);
  }
  turf.mesh(root, turfMaterial(), 'CricketTurf');

  const clay = surfaceBuilder(fromPitch, 0.07);
  clay.add([[-2, -12], [2, -12], [2, 12], [-2, 12]], () => '#d9bd8b', 2);
  clay.mesh(root, new THREE.MeshStandardMaterial({ map: grain('#e8e2d4', ['#ffffff', '#c9bda4', '#b8a98c'], 6000, 2, 41), vertexColors: true, roughness: 1 }), 'CricketPitch');
  const chalk = surfaceBuilder(fromPitch, 0.09);
  for (const e of [-1, 1]) for (const z of [e * 8.6, e * 10]) chalk.add([[-2, z - 0.08], [2, z - 0.08], [2, z + 0.08], [-2, z + 0.08]], () => '#ffffff', 2);
  chalk.mesh(root, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }), 'Creases');

  // boundary rope
  const rope = surfaceBuilder(same, 0.14);
  // An oval centred on the crease, aligned with the pitch and clear of the banks.
  const oval = (a: number, inset: number) => fromPitch([(50 - inset) * Math.cos(a), (56 - inset) * Math.sin(a)]);
  for (let i = 0; i < 200; i++) {
    const t = i * Math.PI / 100, u = (i + 1) * Math.PI / 100;
    rope.add([oval(t, 0), oval(u, 0), oval(u, 0.32), oval(t, 0.32)], () => '#f4f1e6', 2);
  }
  rope.mesh(root, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 }), 'BoundaryRope');

  sow(root, BOWL, (x, z) => {
    if (!inPoly(x, z, CRICKET_POLY)) return null;
    const [px, pz] = toPitch(x, z);
    if (Math.abs(px) < 2.3 && Math.abs(pz) < 12.3) return null;
    return ring(x, z);
  }, (x, z) => (onBank(x, z) ? 0.26 : 0.15));

  const floor = heightAt(ox, oz);
  for (const e of [-1, 1]) for (const k of [-0.12, 0, 0.12]) {
    const [x, z] = fromPitch([k, e * 10.06]);
    post(tile, x - ox, z - oz, 0.75, M.frame).position.y += floor;
  }
  // floodlight on the eastern side of the outfield
  const fx = BOWL.x1 - ox - 14, fz = 4, lamp = new THREE.Group();
  lamp.position.set(fx, heightAt(ox + fx, oz + fz), fz);
  tile.add(lamp);
  floodlight(lamp, 0, 0);
  solid(fx, fz, 0.56, 0.56);
  return { lights: [[ox + fx - 20, oz + fz], [ox - 15, oz - 20], [ox - 10, oz + 25]] as Pt[] };
}
