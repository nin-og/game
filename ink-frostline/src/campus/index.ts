// Assembles the IIIT Una campus map at 1 unit = 1 metre.
import * as THREE from 'three';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { verges } from './verges';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { bake, type BuiltMap, type CircleArea, type MapDef } from '../maps';
import { BOUNDARY, CHECKPOINTS, COURTS, CRICKET, FLAG, LAYOUT, M_PER_PX, PARKING, ROADS, SITES, TRACK, TRACK_ROUTE, W, wx, wz, type Pt, type Site } from './data';
import { buildNav, finishRoads, inside, nearestOnPath, resample } from './geom';
import { buildGround } from './ground';
import { box, group, M, mesh, sign, snowCap } from './kit';
import { entrances } from './entrances';
import { build, frame, solids } from './place';
import { PALETTE } from '../materials';
import { buildLantern, lightPool } from '../assets';
import { house } from './buildings';
import { court, fence, type Obstacle } from './sports';
import { athletics, cricket } from './grounds';
import { heightAt } from './terrain';
import { plant, rand, treeKinds, type Placement } from './nature';
import { parkedCar, wallRun } from './props';
import { surroundings } from './surroundings';
import { buildDirectorGarden } from './garden';

/** Turned rectangle that cars cannot enter. `a` is its angle on the ground plane. */
export interface Block { x: number; z: number; hw: number; hd: number; a: number; }
export interface Campus {
  boundary: Pt[];
  blocks: Block[];
  roads: ReturnType<typeof finishRoads>;
  nav: ReturnType<typeof buildNav>;
  checkpoints: { name: string; x: number; z: number; marker: THREE.Group }[];
  spawns: { x: number; z: number; angle: number }[];
  /** Keeps a circle inside the wall and out of buildings. Returns true if it was touching something. */
  push(o: { x: number; z: number }, radius: number): boolean;
  blocked(x: number, z: number, margin: number): boolean;
  exportModel(): THREE.Object3D;
  /** Ground height under a point; only the cricket ground is below zero. */
  heightAt(x: number, z: number): number;
  /** The grass fields, for the minimap. */
  greens: Pt[][];
  /** Turns the grass blades off for slower devices. */
  setGrass(on: boolean): void;
  /** Shows only campus tiles, trees, snowbanks & reflectors inside the fog range around the player. */
  updateVisibility(x: number, z: number, range?: number, reflections?: boolean): void;
}

function distToTrack(x: number, z: number) {
  const [cx, cz] = W(TRACK.at), a = TRACK.turn * Math.PI / 180;
  const lx = (x - cx) * Math.cos(a) + (z - cz) * Math.sin(a), lz = -(x - cx) * Math.sin(a) + (z - cz) * Math.cos(a);
  const half = (TRACK.length - TRACK.width) / 2;
  return Math.hypot(lx, Math.max(0, Math.abs(lz) - half)) - TRACK.width / 2;
}
const local = (b: Block, x: number, z: number) => {
  const c = Math.cos(b.a), s = Math.sin(b.a);
  return [(x - b.x) * c + (z - b.z) * s, -(x - b.x) * s + (z - b.z) * c] as const;
};

export function buildCampus(def: MapDef, scene: THREE.Scene): BuiltMap {
  const root = new THREE.Group();
  root.name = 'IIIT_Una_Campus';
  const landmarks: CircleArea[] = [];
  const blocks: Block[] = [];
  const roads = finishRoads(ROADS, W);
  const boundary = BOUNDARY.map(W);
  const chunks = new Map<string, THREE.Group>();
  /** A group placed on the ground, kept in a map tile so that each tile merges into few draw calls. */
  const at = (x: number, z: number, ry = 0, name = '') => {
    const key = `${Math.floor(x / 150)},${Math.floor(z / 150)}`;
    let c = chunks.get(key);
    if (!c) { c = new THREE.Group(); c.name = `tile_${key}`; chunks.set(key, c); root.add(c); }
    return group(c, x, z, ry, name);
  };
  const block = (x: number, z: number, w: number, d: number, a = 0) => blocks.push({ x, z, hw: w / 2, hd: d / 2, a });
  // Use the same transform as the mesh, including rotation of individual panels.
  const obstacles = (g: THREE.Group): Obstacle => (x, z, w, d, angle = 0) => {
    const a = -g.rotation.y, c = Math.cos(a), s = Math.sin(a);
    block(g.position.x + x * c - z * s, g.position.z + z * c + x * s, w, d, a + angle);
  };
  const site = (s: Site, solid = true) => {
    const [x, z] = W(s.at), w = s.size[0] * M_PER_PX, d = s.size[1] * M_PER_PX, a = s.turn * Math.PI / 180;
    if (solid) block(x, z, w, d, a);
    return { g: at(x, z, -a, s.id), w, d };
  };

  const lawns: Pt[][] = [
    [[315, 345], [402, 235], [552, 223], [504, 366], [421, 395]],
    [[1606, 167], [1650, 93], [1779, 97], [1790, 206], [1660, 224], [1600, 204]],
    [[1040, 150], [1530, 150], [1540, 300], [1500, 390], [1400, 418], [1220, 432], [1045, 396], [1095, 290]],
    [[840, 195], [1075, 150], [1085, 290], [1040, 385], [905, 310]],
    [[600, 90], [875, 90], [875, 188], [600, 190]],
    // Wide grassy-with-snow meadow surrounding Director's Residence (replaces dense west forest)
    [[8, 430], [218, 420], [192, 540], [146, 635], [116, 748], [8, 740]],
    // Additional open west lawn north of main road
    [[20, 210], [310, 210], [240, 395], [20, 430]],
  ].map(poly => (poly as Pt[]).map(W));
  const ground = buildGround(roads, lawns);
  root.add(ground.mesh);

  // ---- buildings: the campus's own models, placed by its layout ----
  for (const name of Object.keys(LAYOUT)) {
    const { l, model, offset } = frame(name);
    const x = wx(l.at[0]), z = wz(l.at[1]);
    const g = at(x, z, l.ry, name);
    if (name === 'OAT') {
      const solid = obstacles(g), r = 13, segments = 36;
      mesh(g, new THREE.CylinderGeometry(r, r, 0.68, segments, 1, false, -Math.PI / 2, Math.PI), M.slab, 0, 0.32, 0);
      box(g, 2 * r, 0.66, 0.14, M.brickTan, 0, 0.33, 0);
      solid(0, 0, 2 * r, 0.16);
      for (let i = 0; i < segments; i++) {
        const a = (i + 0.5) * Math.PI / segments, x = r * Math.cos(a), z = r * Math.sin(a);
        const len = 2 * r * Math.tan(Math.PI / (2 * segments));
        box(g, len + 0.03, 2.6, 0.42, M.brickTan, x, 1.3, z, Math.PI / 2 - a);
        box(g, len + 0.04, 0.16, 0.55, M.snow, x, 2.65, z, Math.PI / 2 - a);
        solid(x, z, len, 0.45, a - Math.PI / 2);
      }
      for (let i = 0; i < 3; i++) {
        box(g, 9, (3 - i) * 0.165, 0.46, M.granite, 0, (3 - i) * 0.0825, -0.28 - i * 0.46);
      }
      solid(0, -0.72, 9, 1.44);
      continue;
    }
    build(g, name);
    entrances(g, name, frame(name).k, obstacles(g));
    for (const [x0, x1, z0, z1] of solids(model)) {
      const [ox, oz] = offset((x0 + x1) / 2, (z0 + z1) / 2);
      block(x + ox, z + oz, (x1 - x0) * frame(name).k.x, (z1 - z0) * frame(name).k.z, -l.ry);
    }
  }
  const stand = (name: string, x: number, z: number) => { const f = frame(name), [ox, oz] = f.offset(x, z); return [wx(f.l.at[0]) + ox, wz(f.l.at[1]) + oz] as const; };
  /** A name board on two posts beside an entrance, turned to face the same way. */
  const board = (name: string, x: number, z: number, lines: string[], w: number) => {
    const [px, pz] = stand(name, x, z), g = at(px, pz, frame(name).l.ry);
    for (const e of [-1, 1]) box(g, 0.2, 2.4, 0.2, M.pole, e * (w / 2 - 0.3), 1.2, 0);
    for (const ry of [0, Math.PI]) sign(g, lines, w, 1.3, 0, 2.6, ry ? -0.07 : 0.07, ry);
    snowCap(g, w + 0.2, 0.3, 0, 3.27, 0);
    landmarks.push({ x: px, z: pz, r: 0.6 });
  };
  board('AdminBlock', 0.36, 0.34, ['प्रशासनिक भवन', 'ADMINISTRATIVE BLOCK'], 7);
  // the academic block is entered from the east
  { const [px, pz] = stand('AcademicBlock', 0.76, 0.3), g = at(px, pz, frame('AcademicBlock').l.ry + Math.PI / 2);
    for (const e of [-1, 1]) box(g, 0.2, 2.4, 0.2, M.pole, e * 2.7, 1.2, 0);
    for (const ry of [0, Math.PI]) sign(g, ['ACADEMIC BLOCK'], 6, 1.3, 0, 2.6, ry ? -0.07 : 0.07, ry);
    landmarks.push({ x: px, z: pz, r: 0.6 }); }

  { const s = site(SITES.sportsHouse); house(s.g, s.w, s.d * 0.6, 'SPORTS HOUSE', M.tile); }
  { const s = site(SITES.director); house(s.g, s.w * 0.8, s.d * 0.6, "DIRECTOR'S RESIDENCE", M.tile, 2);
    // compound wall with its gate on the east side
    const [cx, cz] = W(SITES.director.at), hw = 14, hd = 13;
    const run = (a: Pt, b: Pt) => { wallRun(at((a[0] + b[0]) / 2, (a[1] + b[1]) / 2).parent!, ...a, ...b); };
    run([cx - hw, cz - hd], [cx + hw, cz - hd]); run([cx - hw, cz + hd], [cx + hw, cz + hd]);
    run([cx + hw, cz - hd], [cx + hw, cz - 4]); run([cx + hw, cz + 4], [cx + hw, cz + hd]);
    for (const e of [-1, 1]) { block(cx, cz + e * hd, hw * 2, 0.5); block(cx + hw, cz + e * 8.5, 0.5, 9); } }
  { const s = site(SITES.guestHouse, false); house(s.g, s.w, s.d * 0.7, 'GUEST HOUSE', M.greenRoof, 2); }

  // chimney smoke and lamplight at the doors
  const smoke: THREE.Vector3[] = [];
  { const [px, pz] = stand('Canteen', -0.044, -0.057); smoke.push(new THREE.Vector3(px, 0.25 * frame('Canteen').k.y + 0.4, pz)); }
  for (const [name, x, z] of [['AdminBlock', 0, 0.5], ['AcademicBlock', 0.85, 0], ['Hostel_Bipasha', 0, 0.56], ['Hostel_Iravati', 0, 0.56], ['Hostel_Kalindi', 0, 0.56], ['Canteen', 0.2, 0]] as const) {
    const [px, pz] = stand(name, x, z);
    lightPool(PALETTE.POOL_WARM, 18, px, pz, at(0, 0));
  }

  // Kalindi arrival court. Keep the gate east of the turning envelope of the junction.
  {
    const g = at(wx(1608), wz(175), Math.atan2(8, 31), 'KalindiEntrance');
    const solid = obstacles(g);
    for (const side of [-1, 1]) {
      const z = side * 5.5;
      box(g, 1.25, 4.8, 1.25, M.brick, 0, 2.4, z);
      box(g, 1.43, 0.22, 1.43, M.lamp, 0, 4.82, z);
      solid(0, z, 1.25, 1.25);
      // Open iron leaves folded back along the drive.
      for (const h of [0.24, 2.65]) box(g, 4.6, 0.14, 0.15, M.iron, 2.4, h, z);
      for (let i = 0; i <= 20; i++) box(g, 0.07, 2.66, 0.07, M.iron, 0.1 + 0.23 * i, 1.45, z);
      solid(2.4, z, 4.6, 0.16);
      const end = side < 0 ? -29 : 23.84;
      const dx = side < 0 ? 24 : -3.61;
      fence(g, 0, z, dx, end);
      solid(dx / 2, (z + end) / 2, Math.hypot(dx, end - z), 0.24, Math.atan2(end - z, dx));
    }
    box(g, 1.14, 1.05, 10.2, M.navy, 0, 4.25, 0);
    for (const side of [-1, 1]) sign(g, ['KALINDI HOSTEL'], 8, 0.95, side * 0.59, 4.25, 0, side * Math.PI / 2, '#152945', '#ffedc5');
    box(g, 1.25, 0.11, 10.4, M.snow, 0, 4.84, 0);
  }

  // Continue the north fence to the perimeter, leaving the rear service drive open.
  {
    const a = Math.atan2(8, 31);
    const first: Pt = [wx(1608) + 24 * Math.cos(a) - 29 * Math.sin(a), wz(175) - 24 * Math.sin(a) - 29 * Math.cos(a)];
    const spans: [Pt, Pt][] = [
      [first, W([1668, 97])], [W([1668, 97]), W([1791, 92])],
      [W([1809, 92]), W([1894.46, 92])],
    ];
    for (const [[x, z], [u, v]] of spans) {
      const g = at((x + u) / 2, (z + v) / 2), len = Math.hypot(u - x, v - z);
      g.rotation.y = -Math.atan2(v - z, u - x);
      fence(g, -len / 2, 0, len / 2, 0);
      obstacles(g)(0, 0, len, 0.24);
    }
    for (const px of [1791, 1809]) {
      const g = at(wx(px), wz(92));
      box(g, 0.85, 3.4, 0.85, M.brick, 0, 1.7, 0);
      box(g, 0.94, 0.17, 0.94, M.lamp, 0, 3.45, 0);
      obstacles(g)(0, 0, 0.85, 0.85);
    }
  }

  // ---- sports ----
  for (const c of COURTS) { const s = site(c, false); court(s.g, c.kind, s.w, s.d, obstacles(s.g)); }
  const grass = new THREE.Group();
  grass.name = 'PlayingFields';
  root.add(grass);
  const greens: Pt[][] = [];
  { const [x, z] = W(TRACK.at);
    const tile = at(x, z, -TRACK.turn * Math.PI / 180, 'AthleticsTrack');
    const field = athletics(grass, tile, obstacles(tile));
    greens.push(field.outline);
    for (const [lx, lz] of field.lights) lightPool(PALETTE.POOL_FLOOD, 80, lx, lz, at(0, 0)); }
  { const poly = CRICKET.map(W);
    // Centre the pitch at the point with the greatest clearance to the bowl rim.
    const [cx, cz] = W([638, 335]);
    const tile = at(cx, cz, 0, 'CricketGround');
    const field = cricket(grass, tile, cx, cz, obstacles(tile));
    greens.push(poly);
    for (const [lx, lz] of field.lights) {
      const pool = new THREE.Group();
      pool.position.y = heightAt(lx, lz);
      at(0, 0).add(pool);
      lightPool(PALETTE.POOL_FLOOD, 52, lx, lz, pool);
    } }

  // ---- entrance and forecourt (the gate and roundabout are models) ----
  const [gx] = W([1301, 522]), gz = wz(522);
  for (const [x, z] of [[-0.057, -0.257], [0.057, -0.107], [0.068, -0.187]] as const) { // the gate's barricades
    const [px, pz] = stand('MainGate', x, z);
    landmarks.push({ x: px, z: pz, r: 1 });
  }
  landmarks.push({ x: wx(FLAG[0]), z: wz(FLAG[1]), r: 7.4 });

  // ---- wall ----
  const wall = (a: Pt, b: Pt) => wallRun(at((a[0] + b[0]) / 2, (a[1] + b[1]) / 2).parent!, ...a, ...b);
  for (let i = 0; i < boundary.length - 1; i++) wall(boundary[i]!, boundary[i + 1]!);
  // join the boundary to the gate model's own side walls
  { const [lx, lz] = stand('MainGate', -0.28, -0.008), [rx, rz] = stand('MainGate', 0.28, -0.008);
    wall([wx(1342), wz(516)], [rx, rz]);
    wall([lx, lz], [wx(1262), wz(516)]); }

  // ---- parking ----
  const paints = ['#e8e8e6', '#9aa0a8', '#2c2e33', '#a9302a', '#27457a'].map(c => new THREE.MeshStandardMaterial({ color: c, roughness: 0.3, metalness: 0.5 }));
  for (const p of PARKING) {
    const [x, z] = W(p.at), w = p.size[0] * M_PER_PX, d = p.size[1] * M_PER_PX;
    for (let col = 0; col < 2; col++) for (let k = 0; k < Math.floor(d / 3.4); k++) {
      if (rand() < 0.25) continue;
      const cx = x - w / 4 + col * w / 2, cz = z - d / 2 + 2 + k * 3.4;
      parkedCar(at(cx, cz, col ? 0 : Math.PI), paints[Math.floor(rand() * paints.length)]!);
      block(cx, cz, 4.2, 2);
    }
  }

  // ---- snow banks: ploughed snow along both verges, left open at junctions (visual only, like the village) ----
  const banks = new Map<string, THREE.Matrix4[]>();
  const dummy = new THREE.Object3D();
  for (const r of roads) {
    const pts = resample(r.pts, 1.1);
    for (let i = 1; i < pts.length; i++) {
      const [ax, az] = pts[i - 1]!, [bx, bz] = pts[i]!, len = Math.hypot(bx - ax, bz - az);
      if (len < 0.2) continue;
      for (const e of [-1, 1]) {
        const off = r.width / 2 + 0.45;
        const x = (ax + bx) / 2 - (e * (bz - az) / len) * off, z = (az + bz) / 2 + (e * (bx - ax) / len) * off;
        if (roads.some(o => nearestOnPath([x, z], o.pts).d < o.width / 2 + 0.25)) continue;
        if (distToTrack(x, z) < 0.8 || inside([x, z], CRICKET.map(W))) continue; // none on the playing fields
        if (Math.hypot((x - wx(1295)) / 18, (z - wz(452)) / 12) < 1) continue;
        if (z > wz(486) && Math.abs(x - wx(1300)) < 17) continue; // keep the gate apron clear
        dummy.position.set(x + rand() * 0.3 - 0.15, heightAt(x, z), z + rand() * 0.3 - 0.15);
        dummy.scale.set(0.6 + rand() * 0.35, 0.14 + rand() * 0.2, 0.5 + rand() * 0.3);
        dummy.rotation.set(0, -Math.atan2(bz - az, bx - ax), 0);
        dummy.updateMatrix();
        const key = `${Math.floor(x / 150)},${Math.floor(z / 150)}`;
        if (!banks.has(key)) banks.set(key, []);
        banks.get(key)!.push(dummy.matrix.clone());
      }
    }
  }
  const lump = new THREE.IcosahedronGeometry(1, 1);
  for (const list of banks.values()) {
    const im = new THREE.InstancedMesh(lump, PALETTE.SNOW_SOFT, list.length);
    list.forEach((m, k) => im.setMatrixAt(k, m));
    im.receiveShadow = true;
    im.name = 'SnowBanks';
    im.computeBoundingSphere();
    root.add(im);
  }

  // ---- ice patches on a few corners, slippery like the village's ----
  const icePatches: CircleArea[] = [[1145, 431, 6], [1555, 300, 5], [800, 195, 5.5], [538, 284, 5], [240, 450, 5]].map(([px, py, r]) => {
    const near = nearestOnPath([wx(px!), wz(py!)], roads.find(o => o.name === (px! < 790 && px! > 500 ? 'courtsLink' : px === 800 ? 'middle' : 'main'))!.pts);
    const m = mesh(at(near.x, near.z), new THREE.CircleGeometry(r!, 40), PALETTE.ICE_PATCH, 0, 0.06, 0);
    m.rotation.x = -Math.PI / 2;
    return { x: near.x, z: near.z, r: r! };
  });

  // A shallow frozen pool in the open lawn west of the amphitheatre.
  const [pondX, pondZ] = W([967, 242]);
  const pond = mesh(at(pondX, pondZ), new THREE.CircleGeometry(8, 64), M.ice, 0, 0.045, 0);
  pond.rotation.x = -Math.PI / 2;
  pond.scale.y = 0.68;
  // Irregular frost lip where snow collects along the shore.
  const shore = at(pondX, pondZ);
  for (let i = 0; i < 52; i++) {
    const a = i * Math.PI / 26;
    const drift = mesh(shore, new THREE.IcosahedronGeometry(1, 1), M.snow, 8 * Math.cos(a), 0, 5.44 * Math.sin(a));
    drift.scale.set(0.36 + 0.16 * Math.sin(i * 7), 0.13 + 0.06 * Math.cos(i * 5), 0.81);
    drift.rotation.y = -a;
  }
  const mirror = new Reflector(new THREE.CircleGeometry(7.85, 64), {
    textureWidth: 384, textureHeight: 384, clipBias: 0.003, color: 0x97aec4,
  });
  mirror.name = 'PondReflection';
  mirror.rotation.x = -Math.PI / 2;
  mirror.position.set(pondX, 0.055, pondZ);
  mirror.scale.y = 0.67;
  // Let the ice grain show through and soften the edge into the frozen bank.
  const reflection = mirror.material as THREE.ShaderMaterial;
  reflection.transparent = true;
  reflection.depthWrite = false;
  reflection.vertexShader = 'varying vec2 poolPos;\n' + reflection.vertexShader.replace(
    'void main() {', 'void main() { poolPos = position.xy;');
  reflection.fragmentShader = 'varying vec2 poolPos;\n' + reflection.fragmentShader.replace(
    '#include <tonemapping_fragment>', 'gl_FragColor.a = 0.58 * (1.0 - smoothstep(5.7, 7.85, length(poolPos)));');
  mirror.visible = false;
  root.add(mirror);
  icePatches.push({ x: pondX, z: pondZ, r: 5.4 });

  // ---- street lamps and hostel name boards ----
  const onRoad = (x: number, z: number, m: number) => roads.some(r => nearestOnPath([x, z], r.pts).d < r.width / 2 + m);
  const isBuilt = (x: number, z: number, m: number) => blocks.some(b => {
    if (Math.abs(x - b.x) > b.hw + b.hd + m || Math.abs(z - b.z) > b.hw + b.hd + m) return false;
    const [lx, lz] = local(b, x, z);
    return Math.abs(lx) < b.hw + m && Math.abs(lz) < b.hd + m;
  });
  const courtBlocks: Block[] = [...COURTS, ...PARKING].map(s => ({ x: wx(s.at[0]), z: wz(s.at[1]), hw: s.size[0] * M_PER_PX / 2, hd: s.size[1] * M_PER_PX / 2, a: s.turn * Math.PI / 180 }));
  const cricketPoly = CRICKET.map(W);
  const clear = (x: number, z: number, m: number) =>
    Math.hypot(x - pondX, z - pondZ) > 9 + m && Math.hypot(x - wx(1027), z - wz(227)) > 13 + m &&
    !onRoad(x, z, m) && !isBuilt(x, z, m + 2) && !courtBlocks.some(b => { const [lx, lz] = local(b, x, z); return Math.abs(lx) < b.hw + m + 1 && Math.abs(lz) < b.hd + m + 1; })
    && distToTrack(x, z) > m + 1 && !inside([x, z], cricketPoly) && Math.hypot(x - wx(FLAG[0]), z - wz(FLAG[1])) > 18
    && !(Math.abs(x - gx) < 34 && z > wz(455));
  for (const r of roads) {
    if (r.width < 8 || r.name === 'gate') continue;
    const pts = resample(r.pts, 1);
    for (let i = 20; i < pts.length - 2; i += 72) {
      const [ax, az] = pts[i]!, [bx, bz] = pts[i + 1]!, l = Math.hypot(bx - ax, bz - az) || 1;
      const nx = -(bz - az) / l, nz = (bx - ax) / l, x = ax + nx * (r.width / 2 + 3.3), z = az + nz * (r.width / 2 + 3.3);
      if (Math.hypot(x - wx(1584), z - wz(181)) < 16) continue;
      if (!clear(x, z, 1.2) || !inside([x, z], boundary)) continue;
      // the warm lanterns of the other maps, a little taller for the wider roads
      const lantern = buildLantern(false);
      lantern.scale.setScalar(1.45);
      lantern.position.y = heightAt(x, z);
      at(x, z, -Math.atan2(-nz, -nx)).add(lantern);
      landmarks.push({ x, z, r: 0.35 });
    }
  }

  // ---- planting (greatly thinned inside campus & completely cleared around Director's Residence) ----
  const [dirX, dirZ] = W(SITES.director.at);
  const nearDirector = (x: number, z: number) =>
    Math.hypot(x - dirX, z - dirZ) < 110 || (x < wx(245) && z > wz(415));

  const kinds = treeKinds();
  const spots: Record<keyof typeof kinds, Placement[]> = { eucA: [], eucB: [], round: [], conifer: [], young: [], palm: [] };
  const taken = new Set<string>();
  const tree = (kind: keyof typeof kinds, x: number, z: number, s = 1, solid = true, margin = 2) => {
    // Keep Director's Residence meadow completely free of trees
    if (nearDirector(x, z)) return;
    const key = `${Math.round(x / 3.5)},${Math.round(z / 3.5)}`;
    if (taken.has(key) || !clear(x, z, margin)) return;
    taken.add(key);
    spots[kind].push({ x, z, s: s * (0.85 + rand() * 0.3), ry: rand() * 7 });
    if (solid && inside([x, z], boundary)) landmarks.push({ x, z, r: kinds[kind].trunk * s });
  };
  /** Scatters trees through an area given in image pixels. */
  const grove = (poly: Pt[], count: number, mix: (keyof typeof kinds)[], s = 1, margin = 3) => {
    const w = poly.map(W), xs = w.map(p => p[0]), zs = w.map(p => p[1]);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs);
    for (let i = 0; i < count * 0.55; i++) {
      const x = x0 + rand() * (x1 - x0), z = z0 + rand() * (z1 - z0);
      if (inside([x, z], w)) tree(mix[Math.floor(rand() * mix.length)]!, x, z, s, true, margin);
    }
  };
  // Dramatically reduced inner trees (removed dense 2300-tree west scrub forest near Director's Residence)
  grove([[112, 62], [480, 30], [580, 80], [580, 175], [400, 210]], 95, ['eucB', 'round'], 0.85, 6);
  grove([[1345, 466], [1420, 455], [1500, 424], [1556, 362], [1530, 420], [1430, 470], [1345, 500]], 18, ['eucA', 'eucB'], 0.95, 4); // light grove beside gate
  grove([[1080, 548], [1076, 505], [1100, 465], [1262, 470], [1262, 516]], 22, ['eucA', 'eucB'], 0.95, 4);
  grove([[1275, 140], [1500, 130], [1520, 260], [1300, 250]], 26, ['young', 'round', 'conifer'], 0.8, 7); // sparse accent trees east of academic block
  // Wide-spaced decorative conifers instead of dense planted grid inside campus
  for (let px = 856; px < 940; px += 28) for (let py = 216; py < 280; py += 28) tree('conifer', wx(px - (py - 206) * 0.3), wz(py), 1.05);
  // Sparse rim trees mostly outside the wall (none inside near Director's Residence)
  boundary.concat([boundary[0]!]).forEach((b, i, all) => {
    if (!i || (i === all.length - 1)) return;
    const a = all[i - 1]!, len = Math.hypot(b[0] - a[0], b[1] - a[1]), nx = -(b[1] - a[1]) / len, nz = (b[0] - a[0]) / len;
    for (let d = 6; d < len; d += 28) {
      if (rand() < 0.45) continue;
      const x = a[0] + (b[0] - a[0]) * d / len + nx * 4.5 + rand() * 2, z = a[1] + (b[1] - a[1]) * d / len + nz * 4.5 + rand() * 2;
      tree(rand() < 0.6 ? 'eucA' : 'eucB', x, z, 0.95, false, 4);
    }
  });
  // Sparse roadside accent trees & entrance palms
  for (const r of roads) {
    if (r.width < 8 || r.name === 'forecourt' || r.name === 'gate') continue;
    const pts = resample(r.pts, 1);
    for (let i = 10; i < pts.length - 4; i += 36) {
      const [ax, az] = pts[i]!, [bx, bz] = pts[i + 1]!, l = Math.hypot(bx - ax, bz - az) || 1;
      for (const e of [-1, 1]) {
        const nx = e * -(bz - az) / l, nz = e * (bx - ax) / l;
        if (r.name === 'main' && Math.abs(ax - gx) < 90) {
          tree('palm', ax + nx * (r.width / 2 + 3.8), az + nz * (r.width / 2 + 3.8), 1, true, 2.4);
        }
        const hx = ax + nx * (r.width / 2 + 1.3), hz = az + nz * (r.width / 2 + 1.3);
        if (r.name === 'main' && Math.abs(ax - gx) < 120 && clear(hx, hz, 0.4) && inside([hx, hz], boundary)) {
          const bush = at(hx, hz);
          mesh(bush, new THREE.IcosahedronGeometry(0.72, 1), M.shrub, 0, 0.42, 0).scale.set(1.3, 0.75, 1);
          mesh(bush, new THREE.IcosahedronGeometry(0.62, 1), M.snow, 0, 0.72, 0).scale.set(1.35, 0.5, 1.05);
        }
      }
    }
  }
  for (const e of [-1, 1]) for (let i = 0; i < 4; i++) tree('palm', gx + e * (14 + i * 0.5), wz(488 - i * 12), 1.1, true, 1);
  for (let px = 1225; px <= 1362; px += 14) if (Math.abs(px - 1292) > 36) tree('conifer', wx(px), wz(372), 0.9, true, 0.8);
  // Greatly trimmed distant countryside trees (fog hides far edges anyway)
  for (let i = 0; i < 72; i++) {
    const x = (rand() - 0.5) * 1450, z = (rand() - 0.5) * 740;
    if (inside([x, z], boundary) || Math.abs(z - wz(528 - (x > 200 ? 15 : 0))) < 14) continue;
    for (let k = 0; k < 2; k++) tree(rand() < 0.5 ? 'eucB' : 'round', x + rand() * 14 - 7, z + rand() * 8 - 4, 0.9, false, 4);
  }

  const roadside = verges(root, roads, (x, z, m) => clear(x, z, m) && inside([x, z], boundary)
    && !landmarks.some(l => Math.hypot(x - l.x, z - l.z) < m + l.r + 0.6),
    (x, z) => landmarks.push({ x, z, r: 0.14 }));

  // ---- snowy flower meadow, shrubs, benches, stepping stones & warm bollards ----
  const garden = buildDirectorGarden(root, lawns, (x, z, m) => clear(x, z, m) && inside([x, z], boundary));

  const land = new THREE.Group();
  land.name = 'Surroundings';
  root.add(land);
  chunks.set('land', land);
  surroundings(land);
  sign(at(wx(1330), wz(540)), ['IIIT UNA  →  SALOH'], 6, 1.2, 0, 3, 0, 0, '#1f6b3a', '#ffffff');
  box(at(wx(1330), wz(540)), 0.2, 2.6, 0.2, M.pole, 0, 1.3, 0);

  // ---- checkpoints disabled: campus plays as a normal 6-player trail combat arena ----
  const checkpoints: Campus['checkpoints'] = [];

  for (const c of chunks.values()) bake(c);
  const treeTileEntries: { obj: THREE.Object3D; cx: number; cz: number }[] = [];
  for (const k of Object.keys(kinds) as (keyof typeof kinds)[]) {
    const g = new THREE.Group();
    g.name = `Trees_${k}`;
    plant(g, kinds[k], spots[k]);
    for (const child of g.children) {
      if (child instanceof THREE.InstancedMesh && child.boundingSphere) {
        treeTileEntries.push({ obj: child, cx: child.boundingSphere.center.x, cz: child.boundingSphere.center.z });
      }
    }
    root.add(g);
  }
  const chunkEntries: { obj: THREE.Object3D; cx: number; cz: number }[] = [];
  for (const [key, c] of chunks.entries()) {
    if (key === 'land') continue;
    const parts = key.split(',');
    const tx = Number(parts[0]), tz = Number(parts[1]);
    if (!Number.isNaN(tx) && !Number.isNaN(tz)) {
      chunkEntries.push({ obj: c, cx: (tx + 0.5) * 150, cz: (tz + 0.5) * 150 });
    }
  }
  const snowBankEntries: { obj: THREE.Object3D; cx: number; cz: number }[] = [];
  root.traverse(o => {
    if (o.name === 'SnowBanks' && o instanceof THREE.InstancedMesh && o.boundingSphere) {
      snowBankEntries.push({ obj: o, cx: o.boundingSphere.center.x, cz: o.boundingSphere.center.z });
    }
  });
  let lastCullX = Infinity, lastCullZ = Infinity;
  const updateVisibility = (fx: number, fz: number, range = 200, reflections = true) => {
    mirror.visible = reflections && Math.hypot(fx - pondX, fz - pondZ) < 65;
    // Only recompute visibility after moving > 8 m to avoid overhead every frame
    if (Math.hypot(fx - lastCullX, fz - lastCullZ) < 8) return;
    lastCullX = fx; lastCullZ = fz;
    for (const batch of roadside) {
      const sphere = batch.boundingSphere!;
      batch.visible = Math.hypot(fx - sphere.center.x, fz - sphere.center.z) < sphere.radius + (batch.castShadow ? 155 : 82);
    }
    const chunkRange = range + 90;
    for (const e of chunkEntries) e.obj.visible = Math.hypot(fx - e.cx, fz - e.cz) <= chunkRange;
    const treeRange = range + 70;
    for (const e of treeTileEntries) e.obj.visible = Math.hypot(fx - e.cx, fz - e.cz) <= treeRange;
    for (const e of snowBankEntries) e.obj.visible = Math.hypot(fx - e.cx, fz - e.cz) <= range + 30;
    const gardenDist = Math.hypot(fx - dirX, fz - dirZ);
    garden.group.visible = gardenDist <= range + 120;
  };
  scene.add(root);

  // ---- collisions ----
  const cell = new Map<string, CircleArea[]>();
  for (const l of landmarks) {
    const key = `${Math.floor(l.x / 24)},${Math.floor(l.z / 24)}`;
    if (!cell.has(key)) cell.set(key, []);
    cell.get(key)!.push(l);
  }
  const resolve = (o: { x: number; z: number }, radius: number) => {
    let hit = false;
    for (const b of blocks) {
      if (Math.abs(o.x - b.x) > b.hw + b.hd + radius || Math.abs(o.z - b.z) > b.hw + b.hd + radius) continue;
      const [lx, lz] = local(b, o.x, o.z), ox = b.hw + radius - Math.abs(lx), oz = b.hd + radius - Math.abs(lz);
      if (ox <= 0 || oz <= 0) continue;
      // Nearest point on the oriented box. A round bumper slides past post corners.
      const ex = lx - THREE.MathUtils.clamp(lx, -b.hw, b.hw);
      const ez = lz - THREE.MathUtils.clamp(lz, -b.hd, b.hd);
      const distance = Math.hypot(ex, ez);
      if (distance >= radius - 1e-6) continue;
      const dx = distance ? ex * (radius / distance - 1) : ox < oz ? Math.sign(lx || 1) * ox : 0;
      const dz = distance ? ez * (radius / distance - 1) : ox >= oz ? Math.sign(lz || 1) * oz : 0;
      o.x += dx * Math.cos(b.a) - dz * Math.sin(b.a);
      o.z += dx * Math.sin(b.a) + dz * Math.cos(b.a);
      hit = true;
    }
    const ix = Math.floor(o.x / 24), iz = Math.floor(o.z / 24);
    for (let i = ix - 1; i <= ix + 1; i++) for (let k = iz - 1; k <= iz + 1; k++) for (const l of cell.get(`${i},${k}`) ?? []) {
      const dx = o.x - l.x, dz = o.z - l.z, d = Math.hypot(dx, dz), min = l.r + radius;
      if (d < min && d > 0.001) { o.x = l.x + dx / d * min; o.z = l.z + dz / d * min; hit = true; }
    }
    if (!inside([o.x, o.z], boundary) || nearestOnPath([o.x, o.z], [...boundary, boundary[0]!]).d < radius) {
      const n = nearestOnPath([o.x, o.z], [...boundary, boundary[0]!]);
      const sgn = inside([o.x, o.z], boundary) ? 1 : -1, d = n.d || 1;
      o.x = n.x + sgn * (o.x - n.x) / d * radius;
      o.z = n.z + sgn * (o.z - n.z) / d * radius;
      hit = true;
    }
    return hit;
  };

  const push: Campus['push'] = (o, radius) => {
    if (!resolve(o, radius)) return false;
    // A push out of one panel can put the car into its neighbour at a corner.
    for (let i = 0; i < 3 && resolve(o, radius); i++) { /* settle contacts */ }
    return true;
  };

  // Six fair, well-spaced starting points on wide open campus roads (201-232 m to nearest rival).
  const FAIR_STARTS: { from: Pt; toward: Pt }[] = [
    { from: [1215, 443], toward: [1130, 428] }, // P1: Main Gate Road (faces west toward Garden Road)
    { from: [1250, 118], toward: [1180, 119] }, // P2: Academic Block North (faces west along middle road)
    { from: [1572, 255], toward: [1538, 335] }, // P3: Kalindi East Road (faces south toward East Bend)
    { from: [712, 197],  toward: [780, 200] },  // P4: Hostel Row (faces east along middle road)
    { from: [345, 285],  toward: [400, 232] },  // P5: West Courts (faces northeast along main road)
    { from: [150, 600],  toward: [205, 500] },  // P6: SW Track / Director End (faces northeast along main road)
  ];
  const spawns: Campus['spawns'] = FAIR_STARTS.map(({ from, toward }) => {
    const [fx, fz] = W(from), [tx, tz] = W(toward);
    return { x: fx, z: fz, angle: Math.atan2(tz - fz, tx - fx) };
  });

  /** Static copy for other engines: plain materials, one object per tree, no race markers. */
  const exportModel = () => {
    const copy = new THREE.Group();
    copy.name = root.name;
    root.updateMatrixWorld(true);
    const swapped = ground.exportMaterial();
    root.traverse(o => {
      // flat glows are lighting effects, not geometry
      if (o === mirror || !(o instanceof THREE.Mesh) || o.material instanceof THREE.MeshBasicMaterial || o.name === 'Grass') return;
      if (o instanceof THREE.InstancedMesh) {
        const g = new THREE.Group();
        g.name = o.name || o.parent!.name;
        const m = new THREE.Matrix4();
        for (let i = 0; i < o.count; i++) {
          o.getMatrixAt(i, m);
          const one = new THREE.Mesh(o.geometry, o.material);
          m.decompose(one.position, one.quaternion, one.scale);
          g.add(one);
        }
        copy.add(g);
      } else {
        const one = new THREE.Mesh(o.geometry, o.name === 'Ground' ? swapped : o.material);
        o.matrixWorld.decompose(one.position, one.quaternion, one.scale);
        one.name = o.name || o.parent!.name;
        copy.add(one);
      }
    });
    // share repeated corners, which roughly halves the file
    const welded = new Map<THREE.BufferGeometry, THREE.BufferGeometry>();
    copy.traverse(o => {
      if (!(o instanceof THREE.Mesh)) return;
      if (!welded.has(o.geometry)) welded.set(o.geometry, mergeVertices(o.geometry));
      o.geometry = welded.get(o.geometry)!;
    });
    // photographic surfaces compress far better as JPEG; cut-outs keep PNG for their transparency
    copy.traverse(o => {
      if (!(o instanceof THREE.Mesh)) return;
      const m = o.material as THREE.MeshStandardMaterial;
      for (const t of [m.map, m.normalMap, m.roughnessMap, m.emissiveMap]) if (t && !m.transparent && !m.alphaTest) t.userData['mimeType'] = 'image/jpeg';
    });
    return copy;
  };

  const campus: Campus = {
    boundary, blocks, roads, checkpoints, spawns, push, exportModel, heightAt, greens,
    setGrass: on => grass.traverse(o => { if (o instanceof THREE.LOD) o.visible = on; }),
    updateVisibility,
    nav: buildNav([...roads, { name: 'track', width: 9, pts: TRACK_ROUTE.map(W), oneWay: true }], checkpoints.map(c => [c.x, c.z] as Pt)),
    blocked: (x, z, m) => isBuilt(x, z, m),
  };
  return { group: root, def, landmarks, icePatches, smoke, checkpoints: [], steam: [], campus };
}
