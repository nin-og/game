import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { PALETTE, fbm } from './materials';
import {
  buildBambooCluster, buildBathhouse, buildBlossomTree, buildBoat, buildBollard,
  buildCandyCane, buildChainFence, buildChristmasTree, buildCrateStack, buildCustomsHouse,
  buildFence, buildFestiveArch, buildFestivalStall, buildGantryCrane, buildGiftCluster,
  buildHouse, buildKomainu, buildLantern, buildLanternString, buildLighthouse,
  buildMarketStall, buildPagoda, buildPine, buildRedBridge, buildRock, buildShrine,
  buildShippingContainer, buildSnowman, buildStoneLantern, buildTeaHouse, buildTorii,
  buildWarehouse, buildWell, lightPool,
} from './assets';
import type { Campus } from './campus';

export interface MapDef {
  id: number;
  name: string;
  radius: number;
  desc: string;
  hazardNote: string;
  gripMul: number;
}

export interface CircleArea { x: number; z: number; r: number; }
/** A torii checkpoint gate: `angle` is its radial direction, `r` the half-width of the passable opening. */
export interface Checkpoint extends CircleArea { angle: number; index: number; }
export interface BuiltMap {
  group: THREE.Group;
  def: MapDef;
  landmarks: CircleArea[];
  icePatches: CircleArea[];
  smoke: THREE.Vector3[];
  checkpoints: Checkpoint[];
  steam: CircleArea[];
  campus?: Campus;
}

export const MAP_DEFS: MapDef[] = [
  { id: 0, name: 'Frost Village', radius: 126, desc: 'Starry Christmas night village with grand tree, candy canes, gifts, bells, market stalls & glowing lanterns.', hazardNote: 'Classic grip • Ice patches active', gripMul: 1.0 },
  { id: 1, name: 'Frozen Lake Arena', radius: 82, desc: 'Wide circular ice lake with a painted center snowflake & numbered gates 01–07.', hazardNote: 'Cracking ice hazard OFF (pending approval)', gripMul: 0.76 },
  { id: 2, name: 'Mountain Pass', radius: 80, desc: 'Winding cliffside loop with wooden bridges, tunnel arch & guard rails.', hazardNote: 'Falling boulders hazard OFF (pending approval)', gripMul: 0.94 },
  { id: 3, name: 'Night Harbour', radius: 108, desc: 'Solid stone quay & timber piers around a walled boat slip, lighthouse, warehouses, cargo crane & calm dark water.', hazardNote: 'Solid sea walls • No driving on water', gripMul: 0.90 },
  { id: 4, name: 'Hot Spring Festival', radius: 200, desc: 'Snow-dusted onsen town around a great vermilion shrine: 8 numbered torii checkpoints, steaming rock pools, paper lanterns, pagoda, red bridge & festival stalls.', hazardNote: 'Steam melts trails & hides cars for a moment • 8 checkpoints', gripMul: 0.95 },
  { id: 5, name: 'IIIT Una Campus', radius: 600, desc: 'The Saloh campus at real size under snow: main gate, admin and academic blocks, three hostels & sports grounds. 6-player trail combat with fair spaced starts.', hazardNote: '1.2 km campus • 6 fair spawn points • Normal combat', gripMul: 1.0 },
];

function numberGateTexture(num: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#f3ecdc';
  ctx.fillRect(0, 0, 128, 128);
  ctx.strokeStyle = '#1a1921';
  ctx.lineWidth = 8;
  ctx.strokeRect(4, 4, 120, 120);
  ctx.fillStyle = '#1a1921';
  ctx.font = 'bold 58px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(num).padStart(2, '0'), 64, 68);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function checkpointPlateTexture(num: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 192;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#b3231a';
  ctx.fillRect(0, 0, 256, 192);
  ctx.fillStyle = '#f6eedb';
  ctx.fillRect(12, 12, 232, 168);
  ctx.strokeStyle = '#1a191b';
  ctx.lineWidth = 6;
  ctx.strokeRect(12, 12, 232, 168);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#b3231a';
  ctx.font = 'bold 23px Georgia, serif';
  ctx.fillText('CHECKPOINT', 128, 42);
  ctx.fillStyle = '#1a191b';
  ctx.font = 'bold 92px Georgia, serif';
  ctx.fillText(String(num).padStart(2, '0'), 128, 108);
  for (let i = 0; i < 8; i++) {
    ctx.beginPath();
    ctx.arc(76 + i * 15, 164, 4.5, 0, Math.PI * 2);
    ctx.fillStyle = i === num - 1 ? '#b3231a' : '#cfc4ac';
    ctx.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** Box-projects UVs in world units so bricks, planks and snow keep the same size on every surface. */
function worldUV(g: THREE.BufferGeometry, tile: number) {
  const p = g.getAttribute('position'), n = g.getAttribute('normal'), uv = g.getAttribute('uv');
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i));
    const u = ay >= ax && ay >= az ? p.getX(i) : ax > az ? p.getZ(i) : p.getX(i);
    const v = ay >= ax && ay >= az ? p.getZ(i) : p.getY(i);
    uv.setXY(i, u / tile, v / tile);
  }
}

/** Merges all static scenery that shares a material, which keeps draw calls low. */
export function bake(group: THREE.Group) {
  group.updateMatrixWorld(true);
  const bins = new Map<THREE.Material, THREE.BufferGeometry[]>();
  const meshes: THREE.Mesh[] = [];
  group.traverse(o => { if (o instanceof THREE.Mesh && !(o instanceof THREE.InstancedMesh)) meshes.push(o); });
  for (const m of meshes) {
    const src = m.geometry as THREE.BufferGeometry;
    const g = src.index ? src.toNonIndexed() : src.clone();
    g.applyMatrix4(m.matrixWorld);
    g.clearGroups();
    const mat = m.material as THREE.Material;
    const tile = mat.userData['tile'] as number | undefined;
    if (tile) worldUV(g, tile);
    if (!bins.has(mat)) bins.set(mat, []);
    bins.get(mat)!.push(g);
    m.removeFromParent();
    src.dispose();
  }
  for (const [mat, list] of bins) {
    const merged = new THREE.Mesh(mergeGeometries(list), mat);
    const decal = mat instanceof THREE.MeshBasicMaterial;
    merged.receiveShadow = !decal;
    merged.castShadow = !decal && !mat.transparent && mat !== PALETTE.SNOW && mat !== PALETTE.ROAD;
    if (decal) merged.renderOrder = 1;
    group.add(merged);
    list.forEach(g => g.dispose());
  }
}

/** Soft snow banks. Purely visual, they have no collision. */
function snowBanks(points: [number, number][], parent: THREE.Group, detail = 2) {
  const mesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, detail), PALETTE.SNOW_SOFT, points.length);
  const d = new THREE.Object3D();
  points.forEach(([x, z], i) => {
    d.position.set(x + Math.random() * 0.4 - 0.2, 0, z + Math.random() * 0.4 - 0.2);
    d.scale.set(0.5 + Math.random() * 0.4, 0.1 + Math.random() * 0.2, 0.5 + Math.random() * 0.4);
    d.rotation.y = Math.random() * 6;
    d.updateMatrix();
    mesh.setMatrixAt(i, d.matrix);
  });
  mesh.receiveShadow = true;
  parent.add(mesh);
}

export async function buildMapAsync(mapId: number, scene: THREE.Scene): Promise<BuiltMap> {
  const def = MAP_DEFS[mapId] ?? MAP_DEFS[0]!;
  if (mapId === 5) {
    const { buildCampus } = await import('./campus');
    return buildCampus(def, scene);
  }
  return buildMap(mapId, scene);
}

export function buildMap(mapId: number, scene: THREE.Scene): BuiltMap {
  const def = MAP_DEFS[mapId] ?? MAP_DEFS[0]!;
  const r = def.radius;
  const group = new THREE.Group();
  const landmarks: CircleArea[] = [];
  const icePatches: CircleArea[] = [];
  const smoke: THREE.Vector3[] = [];
  const checkpoints: Checkpoint[] = [];
  const steam: CircleArea[] = [];

  const segs = Math.max(56, Math.round(r * 0.72));
  const segLen = (Math.PI * 2 * r) / segs + 0.35;
  for (let i = 0; i < segs; i++) {
    const a = (i / segs) * Math.PI * 2;
    const b = new THREE.Mesh(new THREE.BoxGeometry(segLen, 1.1, 0.9), mapId === 3 ? PALETTE.WOOD_DARK : PALETTE.STONE);
    b.position.set(Math.cos(a) * r, 0.55, Math.sin(a) * r);
    b.rotation.y = -a + Math.PI / 2;
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, segLen, 8), PALETTE.SNOW_SOFT);
    cap.rotation.set(Math.PI / 2, 0, a, 'XYZ');
    cap.position.set(Math.cos(a) * r, 1.1, Math.sin(a) * r);
    cap.scale.z = 0.5;
    group.add(b, cap);
  }

  if (mapId === 0) {
    const snow = new THREE.Mesh(new THREE.CircleGeometry(r + 52, 72), PALETTE.SNOW);
    snow.rotation.x = -Math.PI / 2;
    group.add(snow);
    const roadOffs = [-42, 0, 42];
    for (const rot of [0, Math.PI / 2]) {
      for (const off of roadOffs) {
        const road = new THREE.Mesh(new THREE.PlaneGeometry(10.5, r * 1.92), PALETTE.ROAD);
        road.rotation.x = -Math.PI / 2;
        road.rotation.z = rot;
        road.position.set(rot ? 0 : off, 0.02 + (rot ? 0.012 : 0) + (off + 42) * 0.00005, rot ? off : 0);
        group.add(road);
      }
    }
    // Soft-splatted asphalt over each junction (feathered alpha edge blends cleanly into snow-verged roads)
    for (const x of roadOffs) for (const z of roadOffs) {
      const patch = new THREE.PlaneGeometry(13.2, 13.2);
      const m = new THREE.Mesh(patch, PALETTE.ROAD_JUNCTION);
      m.rotation.x = -Math.PI / 2;
      m.position.set(x, 0.045, z);
      group.add(m);
    }

    // Center dashed road markings decal strips
    for (const off of roadOffs) {
      const dashGeo = new THREE.PlaneGeometry(0.45, r * 1.88);
      const du = dashGeo.getAttribute('uv');
      for (let i = 0; i < du.count; i++) du.setXY(i, du.getX(i), du.getY(i) * 18);
      const d1 = new THREE.Mesh(dashGeo, PALETTE.ROAD_DASH);
      d1.rotation.x = -Math.PI / 2;
      d1.position.set(off, 0.052, 0);
      const d2 = new THREE.Mesh(dashGeo.clone(), PALETTE.ROAD_DASH);
      d2.rotation.x = -Math.PI / 2;
      d2.rotation.z = Math.PI / 2;
      d2.position.set(0, 0.053, off);
      group.add(d1, d2);
    }

    // Reflective melted road puddles near corners & stalls
    for (const [px, pz, pr] of [[-12, 0, 2.8], [14, 0, 2.4], [0, 31, 3.0], [-42, 18, 2.6], [42, -18, 2.5]] as const) {
      const pud = new THREE.Mesh(new THREE.CircleGeometry(pr, 24), PALETTE.PUDDLE);
      pud.rotation.x = -Math.PI / 2;
      pud.position.set(px, 0.058, pz);
      group.add(pud);
    }

    // Cobblestone plaza with tile color variation around the central Grand Christmas Tree
    const plaza = new THREE.Mesh(new THREE.CircleGeometry(11.5, 32), PALETTE.PAVING);
    plaza.rotation.x = -Math.PI / 2;
    plaza.position.set(0, 0.05, 0);
    group.add(plaza);

    // Central Christmas plaza: grand tree, gift clusters, candy canes & warm glow pool
    const grandTree = buildChristmasTree(1.25, true);
    grandTree.position.set(0, 0, 0);
    group.add(grandTree);
    landmarks.push({ x: 0, z: 0, r: 4.5 });
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
      const gifts = buildGiftCluster(1.05, i);
      gifts.position.set(Math.cos(a) * 5.6, 0, Math.sin(a) * 5.6);
      gifts.rotation.y = a;
      group.add(gifts);
      const cane = buildCandyCane(1.1);
      cane.position.set(Math.cos(a) * 7.8, 0, Math.sin(a) * 7.8);
      cane.rotation.y = a + Math.PI * 0.5;
      group.add(cane);
    }

    // Four festive light-strung archways with golden bells framing the town square
    for (const [ax, az, ry] of [[0, -22, 0], [0, 22, 0], [-22, 0, Math.PI / 2], [22, 0, Math.PI / 2]] as const) {
      const arch = buildFestiveArch(12.2);
      arch.position.set(ax, 0, az);
      arch.rotation.y = ry;
      group.add(arch);
      // Arch pillars sit safely outside the 10.5 road edges
      const px = Math.cos(ry) * 6.1, pz = -Math.sin(ry) * 6.1;
      landmarks.push({ x: ax + px, z: az + pz, r: 0.7 });
      landmarks.push({ x: ax - px, z: az - pz, r: 0.7 });
    }

    // Festive inner village cabins (12 cabins across the 4 inner blocks & outer corners)
    const spots: [number, number, number, number][] = [
      [-21, -21, 0, 0], [21, -21, 1, Math.PI / 2], [-21, 21, 2, -Math.PI / 2], [21, 21, 3, Math.PI],
      [-64, -21, 1, Math.PI / 2], [64, -21, 0, -Math.PI / 2], [-64, 21, 3, Math.PI / 2], [64, 21, 2, -Math.PI / 2],
      [-21, -64, 2, 0], [21, -64, 3, 0], [-21, 64, 0, Math.PI], [21, 64, 1, Math.PI],
    ];
    for (const [hx, hz, type, ry] of spots) {
      const h = buildHouse(type, true);
      h.position.set(hx, 0, hz);
      h.rotation.y = ry;
      h.updateMatrixWorld();
      smoke.push((h.userData['chimney'] as THREE.Vector3).clone().applyMatrix4(h.matrixWorld));
      const door = new THREE.Vector3(0, 0, 4.2).applyMatrix4(h.matrixWorld);
      lightPool(PALETTE.POOL_WARM, 8.5, door.x, door.z, group);
      group.add(h);
      landmarks.push({ x: hx, z: hz, r: 3.4 });

      const p = buildPine(1.05 + (type % 2) * 0.22);
      p.position.set(hx + (hx > 0 ? 6.2 : -6.2), 0, hz + 3.8);
      group.add(p);
      landmarks.push({ x: p.position.x, z: p.position.z, r: 1.5 });

      const gft = buildGiftCluster(0.75, type);
      const giftSpot = new THREE.Vector3(hx > 0 ? -2.2 : 2.2, 0, 3.8).applyMatrix4(h.matrixWorld);
      gft.position.set(giftSpot.x, 0, giftSpot.z);
      group.add(gft);
    }

    // Extra decorated Christmas trees around the village neighborhoods
    const xmasSpots: [number, number, number][] = [
      [-64, -64, 1.05], [64, -64, 1.1], [-64, 64, 1.1], [64, 64, 1.05],
      [-86, 0, 1.0], [86, 0, 1.0], [0, -86, 1.0], [0, 86, 1.0],
    ];
    xmasSpots.forEach(([tx, tz, sc], idx) => {
      const ct = buildChristmasTree(sc, false);
      ct.position.set(tx, 0, tz);
      group.add(ct);
      landmarks.push({ x: tx, z: tz, r: 2.3 });
      const gc = buildGiftCluster(0.85, idx);
      gc.position.set(tx + 2.4, 0, tz + 1.4);
      group.add(gc);
      const cane = buildCandyCane(0.95);
      cane.position.set(tx - 2.6, 0, tz + 1.6);
      cane.rotation.y = idx * 0.9;
      group.add(cane);
    });

    // 4 festive market stalls oriented outward toward the crossroads & player approaches
    for (const [mx, mz, ry] of [[-13, -10.5, Math.PI], [13, -10.5, Math.PI], [-13, 10.5, 0], [13, 10.5, 0]] as const) {
      const stall = buildMarketStall();
      stall.position.set(mx, 0, mz);
      stall.rotation.y = ry;
      group.add(stall);
      landmarks.push({ x: mx, z: mz, r: 1.6 });
    }

    // 2 stone wells in cozy courtyards
    for (const [wx, wz] of [[-32, -29], [32, 29]] as const) {
      const well = buildWell();
      well.position.set(wx, 0, wz);
      group.add(well);
      landmarks.push({ x: wx, z: wz, r: 1.4 });
    }

    // Snowmen & candy canes lining the main village corners
    const snowmen: [number, number, number][] = [
      [-11, -28, 0.3], [11, 28, -2.7], [-29, 12, 1.4], [29, -12, -1.5],
      [-52, -32, 0.6], [52, 32, -2.2],
    ];
    for (const [sx, sz, ry] of snowmen) {
      const sm = buildSnowman(0.95);
      sm.position.set(sx, 0, sz);
      sm.rotation.y = ry;
      group.add(sm);
      landmarks.push({ x: sx, z: sz, r: 1.0 });
    }
    for (const off of [-42, 42]) {
      for (const s of [-1, 1]) {
        const c1 = buildCandyCane(0.95);
        c1.position.set(off + s * 7.2, 0, -14);
        c1.rotation.y = s < 0 ? 0 : Math.PI;
        group.add(c1);
        const c2 = buildCandyCane(0.95);
        c2.position.set(off + s * 7.2, 0, 14);
        c2.rotation.y = s < 0 ? 0 : Math.PI;
        group.add(c2);
      }
    }

    // Warm street lanterns at every major intersection
    for (const ix of roadOffs) for (const iz of roadOffs) {
      if (ix === 0 && iz === 0) continue;
      for (const [dx, dz] of [[-7.2, -7.2], [7.2, 7.2]] as const) {
        const l = buildLantern((ix + iz) !== 0 && dx > 0 && Math.abs(ix) === 42 && Math.abs(iz) === 42);
        l.position.set(ix + dx, 0, iz + dz);
        group.add(l);
      }
    }

    for (const [fx, fz, ry] of [[-26, -32, 0], [26, 32, 0], [-52, 10, Math.PI / 2], [52, -10, Math.PI / 2]] as const) {
      const f = buildFence(6);
      f.position.set(fx, 0, fz);
      f.rotation.y = ry;
      group.add(f);
    }
    // Alpha-masked chain-link fences along outer side lots
    for (const [cx, cz, ry] of [[-58, -32, 0], [58, 32, 0]] as const) {
      const cf = buildChainFence(8);
      cf.position.set(cx, 0, cz);
      cf.rotation.y = ry;
      group.add(cf);
    }

    for (const [ix, iz, ir] of [[42, 0, 7.6], [-42, 0, 7.6], [24, 42, 6.8], [-24, -42, 6.8], [42, -26, 6.2], [-42, 26, 6.2]] as const) {
      icePatches.push({ x: ix, z: iz, r: ir });
      const m = new THREE.Mesh(new THREE.CircleGeometry(ir, 40), PALETTE.ICE_PATCH);
      m.rotation.x = -Math.PI / 2;
      m.position.set(ix, 0.055, iz);
      group.add(m);
    }

    const banks: [number, number][] = [];
    for (const off of roadOffs) for (const side of [-5.7, 5.7]) for (let t = -r + 4; t < r - 4; t += 1.0) {
      if (roadOffs.some(q => Math.abs(t - q) < 6.8) || Math.hypot(off, t) > r - 3) continue;
      banks.push([off + side, t], [t, off + side]);
    }
    snowBanks(banks, group);

    // Cozy outer ring of festive cabins beyond the boundary wall
    for (let i = 0; i < 20; i++) {
      const a = (i / 20) * Math.PI * 2 + 0.16;
      const h = buildHouse(i % 4, true);
      h.position.set(Math.cos(a) * (r + 12), 0, Math.sin(a) * (r + 12));
      h.rotation.y = Math.atan2(-h.position.x, -h.position.z);
      h.updateMatrixWorld();
      smoke.push((h.userData['chimney'] as THREE.Vector3).clone().applyMatrix4(h.matrixWorld));
      group.add(h);
    }
  } else if (mapId === 1) {
    const lake = new THREE.Mesh(new THREE.CircleGeometry(r + 32, 64), PALETTE.ICE_LAKE);
    lake.rotation.x = -Math.PI / 2;
    group.add(lake);
    for (let i = 0; i < 6; i++) {
      const arm = new THREE.Mesh(new THREE.PlaneGeometry(2.2, r * 0.92), PALETTE.SNOW_SOFT);
      arm.rotation.x = -Math.PI / 2;
      arm.rotation.z = (i / 6) * Math.PI * 2;
      arm.position.y = 0.05 + i * 0.001;
      group.add(arm);
    }
    const ring = new THREE.Mesh(new THREE.RingGeometry(r * 0.42 - 1.2, r * 0.42 + 1.2, 64), PALETTE.SNOW_SOFT);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.07;
    group.add(ring);
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2;
      const gate = new THREE.Group();
      gate.position.set(Math.cos(a) * (r * 0.55), 0, Math.sin(a) * (r * 0.55));
      gate.rotation.y = -a + Math.PI / 2;
      const sign = new THREE.Mesh(new THREE.BoxGeometry(3.2, 2.6, 0.4), new THREE.MeshBasicMaterial({ map: numberGateTexture(i + 1) }));
      sign.position.y = 4.6;
      const pL = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.32, 5.2, 8), PALETTE.INK);
      pL.position.set(-2.6, 2.6, 0);
      const pR = pL.clone();
      pR.position.x = 2.6;
      gate.add(pL, pR, sign);
      group.add(gate);
    }
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const p = buildPine(1.2);
      p.position.set(Math.cos(a) * (r - 5), 0, Math.sin(a) * (r - 5));
      group.add(p);
      landmarks.push({ x: p.position.x, z: p.position.z, r: 1.8 });
    }
    icePatches.push({ x: 0, z: 0, r: r - 2 });
  } else if (mapId === 2) {
    const snow = new THREE.Mesh(new THREE.CircleGeometry(r + 36, 64), PALETTE.SNOW);
    snow.rotation.x = -Math.PI / 2;
    group.add(snow);
    const ringGeo = new THREE.RingGeometry(28, 48, 96, 1);
    // run the road texture around the loop: u across the lanes, v along them
    const flat = ringGeo.toNonIndexed(), rp = flat.getAttribute('position'), ru = flat.getAttribute('uv');
    for (let i = 0; i < rp.count; i += 3) {
      const angles = [0, 1, 2].map(k => Math.atan2(rp.getY(i + k), rp.getX(i + k)));
      if (Math.max(...angles) - Math.min(...angles) > Math.PI) angles.forEach((a, k) => { if (a < 0) angles[k] = a + Math.PI * 2; });
      angles.forEach((a, k) => ru.setXY(i + k, (Math.hypot(rp.getX(i + k), rp.getY(i + k)) - 28) / 20, (a / (Math.PI * 2)) * 1.0));
    }
    const roadRing = new THREE.Mesh(flat, PALETTE.ROAD);
    roadRing.rotation.x = -Math.PI / 2;
    roadRing.position.y = 0.03;
    group.add(roadRing);
    const tunnel = new THREE.Mesh(new THREE.TorusGeometry(9.5, 2.8, 10, 24, Math.PI), PALETTE.STONE);
    tunnel.position.set(0, 0, -38);
    tunnel.rotation.y = Math.PI / 2;
    group.add(tunnel);
    const bridge = new THREE.Mesh(new THREE.BoxGeometry(18, 0.35, 16), PALETTE.WOOD_WARM);
    bridge.position.set(38, 0.08, 0);
    group.add(bridge);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const rk = buildRock(2.2 + (i % 3) * 0.6);
      rk.position.set(Math.cos(a) * 18, 0, Math.sin(a) * 18);
      group.add(rk);
      landmarks.push({ x: rk.position.x, z: rk.position.z, r: 2.6 });
    }
    const cone = new THREE.ConeGeometry(12, 24, 28, 14).toNonIndexed();
    const cp = cone.getAttribute('position'), colors: number[] = [];
    for (let i = 0; i < cp.count; i++) {
      const x = cp.getX(i), y = cp.getY(i), z = cp.getZ(i), u = Math.atan2(z, x) / (Math.PI * 2) + 0.5;
      const jag = 1 + (fbm(u, (y + 12) / 24, 8, 4, 5) - 0.47) * 0.6;
      cp.setXYZ(i, x * jag, y, z * jag);
      const snow = THREE.MathUtils.clamp((y + 2) / 6 + (fbm(u, (y + 12) / 24, 16, 3, 8) - 0.47) * 4, 0, 1);
      const c = new THREE.Color('#4d5566').lerp(new THREE.Color('#e3ecf7'), snow);
      colors.push(c.r, c.g, c.b);
    }
    cone.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    cone.computeVertexNormals();
    const peak = new THREE.Mesh(cone, PALETTE.PEAK);
    peak.position.set(0, 12, 0);
    group.add(peak);
    landmarks.push({ x: 0, z: 0, r: 10 });
  } else if (mapId === 4) {
    /* ---------- Hot Spring Festival: 200u radius, 8 torii checkpoints, 4 steaming onsen pools ---------- */
    let seed = 20261222;
    const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
    const poolSpots = [[82, 82], [82, -82], [-82, 82], [-82, -82]] as const;
    const POOL_R = 15, STEAM_R = 16.5;

    const snow = new THREE.Mesh(new THREE.CircleGeometry(r + 70, 96), PALETTE.SNOW);
    snow.rotation.x = -Math.PI / 2;
    group.add(snow);

    // Paved shrine plaza, checkpoint ring & 8 radial spokes
    const plaza = new THREE.Mesh(new THREE.CircleGeometry(36, 80), PALETTE.PAVING);
    plaza.rotation.x = -Math.PI / 2; plaza.position.y = 0.05;
    group.add(plaza);
    const cpRing = new THREE.Mesh(new THREE.RingGeometry(141, 159, 144, 1), PALETTE.PAVING);
    cpRing.rotation.x = -Math.PI / 2; cpRing.position.y = 0.048;
    group.add(cpRing);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const spoke = new THREE.Mesh(new THREE.PlaneGeometry(11, 106), PALETTE.PAVING);
      spoke.rotation.set(-Math.PI / 2, 0, -Math.PI / 2 - a);
      spoke.position.set(Math.cos(a) * 89, 0.038 + i * 0.0004, Math.sin(a) * 89);
      group.add(spoke);
    }

    /* ----- Great shrine complex on the plaza ----- */
    const shrine = buildShrine(1);
    shrine.position.set(0, 0, -10);
    group.add(shrine);
    landmarks.push({ x: 0, z: -10, r: 10.8 });
    const bigTorii = buildTorii(1.05, 16);
    bigTorii.position.set(0, 0, 22);
    group.add(bigTorii);
    for (const s of [-1, 1]) landmarks.push({ x: s * 8.4, z: 22, r: 1.15 });
    for (const s of [-1, 1]) {
      const lion = buildKomainu(1.15);
      lion.position.set(s * 9.8, 0, 7.2);
      lion.rotation.y = s * 0.28;
      group.add(lion);
      landmarks.push({ x: s * 9.8, z: 7.2, r: 1.05 });
      const stone = buildStoneLantern(1.25);
      stone.position.set(s * 5.6, 0, 12.5);
      group.add(stone);
      landmarks.push({ x: s * 5.6, z: 12.5, r: 0.85 });
      // Bamboo grove flanking the shrine's rear
      for (const [bx, bz, sc] of [[s * 15.2, -31.5, 1.28], [s * 11.6, -35.5, 1.12]] as const) {
        const grove = buildBambooCluster(sc, 9);
        grove.position.set(bx, 0, bz);
        group.add(grove);
        landmarks.push({ x: bx, z: bz, r: 1.5 });
      }
    }
    for (const lx of [-17, 17]) {
      const stone = buildStoneLantern(1.15);
      stone.position.set(lx, 0, 29);
      group.add(stone);
      landmarks.push({ x: lx, z: 29, r: 0.8 });
    }

    /* ----- Four steaming hot-spring pools on the diagonals (spokes pass straight through) ----- */
    for (const [px, pz] of poolSpots) {
      const phi = Math.atan2(pz, px);
      const bed = new THREE.Mesh(new THREE.CircleGeometry(16.2, 48), PALETTE.PAVING);
      bed.rotation.x = -Math.PI / 2; bed.position.set(px, 0.052, pz);
      const water = new THREE.Mesh(new THREE.CircleGeometry(POOL_R, 60), PALETTE.ONSEN_WATER);
      water.rotation.x = -Math.PI / 2; water.position.set(px, 0.075, pz);
      const rim = new THREE.Mesh(new THREE.TorusGeometry(POOL_R + 0.1, 0.17, 6, 60), PALETTE.STONE);
      rim.rotation.x = Math.PI / 2; rim.position.set(px, 0.15, pz);
      group.add(bed, water, rim);
      steam.push({ x: px, z: pz, r: STEAM_R });
      lightPool(PALETTE.POOL_TEAL, 40, px, pz, group);
      // Rising mist sources spread across the pool surface
      smoke.push(new THREE.Vector3(px, 0.5, pz));
      for (let k = 0; k < 6; k++) {
        const sa = phi + k * 1.13, sd = 4.5 + (k % 3) * 3.4;
        smoke.push(new THREE.Vector3(px + Math.cos(sa) * sd, 0.5, pz + Math.sin(sa) * sd));
      }
      // Snow-capped rim rocks on the tangential sides, leaving radial entry & exit open
      for (const base of [90, 270]) for (const off of [-36, -12, 12, 36]) {
        const deg = base + off;
        const ra = phi + (deg * Math.PI) / 180;
        const rr = POOL_R + (Math.abs(off) === 36 ? 1.0 : 0.45);
        const rx = px + Math.cos(ra) * rr, rz = pz + Math.sin(ra) * rr;
        const rk = buildRock(1.25 + (Math.abs(deg) % 3) * 0.22);
        rk.position.set(rx, 0, rz);
        rk.rotation.y = ra * 1.7;
        group.add(rk);
        landmarks.push({ x: rx, z: rz, r: 1.55 });
      }
      // Two stone lanterns watch each pool from the inner approach
      for (const s of [-1, 1]) {
        const la = phi + (s * 30 * Math.PI) / 180;
        const lx = px + Math.cos(la) * (POOL_R + 5.4), lz = pz + Math.sin(la) * (POOL_R + 5.4);
        const stone = buildStoneLantern(1.3);
        stone.position.set(lx, 0, lz);
        group.add(stone);
        landmarks.push({ x: lx, z: lz, r: 0.85 });
      }
    }

    /* ----- 8 numbered torii checkpoints on the 150u ring ----- */
    for (let k = 0; k < 8; k++) {
      const a = -Math.PI / 2 + (k * Math.PI) / 4;
      const gx = Math.cos(a) * 150, gz = Math.sin(a) * 150;
      const plate = new THREE.MeshBasicMaterial({ map: checkpointPlateTexture(k + 1) });
      const gate = buildTorii(1.36, 12.6, plate);
      gate.position.set(gx, 0, gz);
      gate.rotation.y = -a + Math.PI / 2;
      group.add(gate);
      const halfSpan = 6.3 * 1.36;
      for (const s of [-1, 1]) {
        landmarks.push({ x: gx - s * Math.sin(a) * halfSpan, z: gz + s * Math.cos(a) * halfSpan, r: 1.15 });
        const lx = Math.cos(a) * 160.6 - s * Math.sin(a) * 10.6, lz = Math.sin(a) * 160.6 + s * Math.cos(a) * 10.6;
        const lamp = buildLantern(true);
        lamp.position.set(lx, 0, lz);
        lamp.rotation.y = -a + Math.PI / 2 + (s < 0 ? Math.PI : 0);
        group.add(lamp);
        landmarks.push({ x: lx, z: lz, r: 0.5 });
      }
      checkpoints.push({ x: gx, z: gz, r: 6.0, angle: a, index: k });
    }

    /* ----- Corridor torii along the cardinal spokes + red bridge over the koi pond (north) ----- */
    const corridorTorii: [number, number][] = [[0, 48], [0, 58], [0, 68], [0, 76], [0, -40], [0, -76], [56, 0], [70, 0], [-56, 0], [-70, 0]];
    for (const [tx, tz] of corridorTorii) {
      const a = Math.atan2(tz, tx);
      const gate = buildTorii(1.0, 11.4);
      gate.position.set(tx, 0, tz);
      gate.rotation.y = -a + Math.PI / 2;
      group.add(gate);
      for (const s of [-1, 1]) landmarks.push({ x: tx - s * Math.sin(a) * 5.7, z: tz + s * Math.cos(a) * 5.7, r: 0.95 });
    }
    // Koi pond under the north bridge (non-blocking water; rocks keep cars near the bridge deck)
    const pondZ = -58, pondR = 12;
    const pond = new THREE.Mesh(new THREE.CircleGeometry(pondR, 48), PALETTE.ONSEN_WATER);
    pond.rotation.x = -Math.PI / 2; pond.position.set(0, 0.055, pondZ);
    const pondBed = new THREE.Mesh(new THREE.CircleGeometry(pondR + 1.1, 48), PALETTE.PAVING);
    pondBed.rotation.x = -Math.PI / 2; pondBed.position.set(0, 0.046, pondZ);
    group.add(pondBed, pond);
    for (const s of [-1, 1]) for (const deg of [34, 62, 90, 118, 146]) {
      const ra = (s * deg * Math.PI) / 180 + (s > 0 ? 0 : Math.PI);
      const rx = Math.cos(ra) * (pondR + 0.9), rz = pondZ + Math.sin(ra) * (pondR + 0.9);
      const rk = buildRock(1.05 + (deg % 3) * 0.14);
      rk.position.set(rx, 0, rz);
      rk.rotation.y = ra;
      group.add(rk);
      landmarks.push({ x: rx, z: rz, r: 1.35 });
    }
    // Drifting koi (decor inside the pond, not on the driving line)
    for (const [kx, kz, kr, km] of [[8.4, 1.8, 0.7, PALETTE.VERMILION], [-8.2, -2.0, 2.3, PALETTE.PAPER], [7.6, -3.6, -0.9, PALETTE.GOLD_BELL], [-7.8, 2.4, 2.9, PALETTE.VERMILION]] as const) {
      const koi = new THREE.Mesh(new THREE.SphereGeometry(0.46, 8, 6), km);
      koi.position.set(kx, 0.1, pondZ + kz);
      koi.scale.set(1.8, 0.2, 0.7);
      koi.rotation.y = kr;
      group.add(koi);
    }
    const bridge = buildRedBridge(20, 11);
    bridge.position.set(0, 0, pondZ);
    group.add(bridge);

    /* ----- Inner landmark buildings around the checkpoint ring ----- */
    const bath = buildBathhouse(1);
    bath.position.set(-57, 0, 24);
    bath.rotation.y = Math.atan2(57, -24);
    bath.updateMatrixWorld();
    smoke.push((bath.userData['chimney'] as THREE.Vector3).clone().applyMatrix4(bath.matrixWorld));
    group.add(bath);
    landmarks.push({ x: -57, z: 24, r: 9.6 });

    const pagoda = buildPagoda(1);
    pagoda.position.set(-57, 0, -24);
    group.add(pagoda);
    landmarks.push({ x: -57, z: -24, r: 6.8 });

    const miniShrine = buildShrine(0.62);
    miniShrine.position.set(57, 0, -24);
    miniShrine.rotation.y = Math.atan2(-57, 24);
    group.add(miniShrine);
    landmarks.push({ x: 57, z: -24, r: 6.4 });

    const tea = buildTeaHouse(1.15, true);
    tea.position.set(57, 0, 24);
    tea.rotation.y = Math.atan2(-57, -24);
    group.add(tea);
    landmarks.push({ x: 57, z: 24, r: 5.3 });

    /* ----- 8 festival stalls with lantern strings between the plaza and the spokes ----- */
    for (let k = 0; k < 8; k++) {
      const a = Math.PI / 8 + (k * Math.PI) / 4;
      const sx = Math.cos(a) * 46, sz = Math.sin(a) * 46;
      const stall = buildFestivalStall();
      stall.position.set(sx, 0, sz);
      stall.rotation.y = Math.atan2(-sx, -sz);
      group.add(stall);
      landmarks.push({ x: sx, z: sz, r: 1.9 });

      const sa = Math.PI / 8 + (k * Math.PI) / 4;
      const str = buildLanternString(14, 7, k % 2 === 0);
      str.position.set(Math.cos(sa) * 40, 0, Math.sin(sa) * 40);
      str.rotation.y = -sa + Math.PI / 2;
      group.add(str);
      for (const s of [-1, 1]) {
        const px = Math.cos(sa) * 40 - s * Math.sin(sa) * 7, pz = Math.sin(sa) * 40 + s * Math.cos(sa) * 7;
        landmarks.push({ x: px, z: pz, r: 0.45 });
      }
    }

    /* ----- 8 outer teahouses & wayside shrines between the checkpoint ring and the wall ----- */
    for (let k = 0; k < 8; k++) {
      const a = Math.PI / 8 + (k * Math.PI) / 4;
      const ox = Math.cos(a) * 180, oz = Math.sin(a) * 180;
      const ry = Math.atan2(-ox, -oz);
      if (k % 2 === 0) {
        const th = buildTeaHouse(1.1, k % 4 === 0);
        th.position.set(ox, 0, oz);
        th.rotation.y = ry;
        group.add(th);
        landmarks.push({ x: ox, z: oz, r: 5.2 });
        const stone = buildStoneLantern(1.25);
        stone.position.set(ox - Math.cos(a) * 8, 0, oz - Math.sin(a) * 8);
        group.add(stone);
        landmarks.push({ x: ox - Math.cos(a) * 8, z: oz - Math.sin(a) * 8, r: 0.85 });
      } else {
        const way = buildShrine(0.56);
        way.position.set(ox, 0, oz);
        way.rotation.y = ry;
        group.add(way);
        landmarks.push({ x: ox, z: oz, r: 5.8 });
      }
    }

    /* ----- Blossom, maple, bamboo & pine scatter inside the playable bowl ----- */
    const POOL_CLEAR = 23;
    const clearSpot = (x: number, z: number) => {
      const dist = Math.hypot(x, z);
      if (dist > 189 || dist < 41) return false;
      if (Math.abs(dist - 84) < 13.5) return false;
      if (Math.abs(dist - 150) < 15.5) return false;
      const ang = Math.atan2(z, x);
      if ((Math.abs(Math.sin(ang * 4)) * dist) / 4 < 8.6) return false;
      if (poolSpots.some(([px, pz]) => Math.hypot(x - px, z - pz) < POOL_CLEAR)) return false;
      if (landmarks.some(l => Math.hypot(l.x - x, l.z - z) < l.r + 3.4)) return false;
      return true;
    };
    let planted = 0;
    for (let tries = 0; tries < 2200 && planted < 112; tries++) {
      const a = rnd() * Math.PI * 2;
      const d = 41 + Math.sqrt(rnd()) * 148;
      const x = Math.cos(a) * d, z = Math.sin(a) * d;
      if (!clearSpot(x, z)) continue;
      const kind = rnd();
      let obj: THREE.Group, lr: number;
      if (kind < 0.46) { obj = buildPine(1.05 + rnd() * 0.8); lr = 1.75; }
      else if (kind < 0.72) { obj = buildBlossomTree(rnd() < 0.5 ? 'maple' : 'sakura', 1.0 + rnd() * 0.5); lr = 1.25; }
      else if (kind < 0.88) { obj = buildBambooCluster(0.95 + rnd() * 0.35, 7 + Math.floor(rnd() * 4)); lr = 1.35; }
      else { obj = buildPine(1.55 + rnd() * 0.65); lr = 2.0; }
      obj.position.set(x, 0, z);
      obj.rotation.y = rnd() * Math.PI * 2;
      group.add(obj);
      landmarks.push({ x, z, r: lr });
      planted++;
    }

    /* ----- Soft snowbanks lining the 8 spokes ----- */
    const banks: [number, number][] = [];
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2, tx = -Math.sin(a), tz = Math.cos(a);
      for (const side of [-6.0, 6.0]) for (let d = 40; d <= 140; d += 1.7) {
        const x = Math.cos(a) * d + tx * side, z = Math.sin(a) * d + tz * side;
        if (poolSpots.some(([px, pz]) => Math.hypot(x - px, z - pz) < POOL_CLEAR - 2)) continue;
        banks.push([x, z]);
      }
    }
    snowBanks(banks, group, 1);

    /* ----- Festival forest beyond the boundary wall ----- */
    for (let i = 0; i < 240; i++) {
      const a = rnd() * Math.PI * 2, d = 208 + rnd() * 46;
      const p = buildPine(1.35 + rnd() * 1.35);
      p.position.set(Math.cos(a) * d, 0, Math.sin(a) * d);
      group.add(p);
    }
    for (let i = 0; i < 64; i++) {
      const a = rnd() * Math.PI * 2, d = 204 + rnd() * 14;
      const kind = rnd();
      const obj = kind < 0.45 ? buildBlossomTree(rnd() < 0.5 ? 'maple' : 'sakura', 1.1 + rnd() * 0.7)
        : kind < 0.82 ? buildBambooCluster(1.05 + rnd() * 0.5, 8) : buildStoneLantern(1.3);
      obj.position.set(Math.cos(a) * d, 0, Math.sin(a) * d);
      obj.rotation.y = rnd() * Math.PI * 2;
      group.add(obj);
    }
  } else {
    // Calm dark ocean surrounding the entire solid harbour quay
    const ocean = new THREE.Mesh(new THREE.CircleGeometry(r + 140, 72), PALETTE.WATER_DARK);
    ocean.rotation.x = -Math.PI / 2;
    ocean.position.y = -0.85;
    group.add(ocean);

    // 100% solid playable stone quay apron inside the sea wall (NO driving on water!)
    const quay = new THREE.Mesh(new THREE.CircleGeometry(r + 1.0, 72), PALETTE.PAVING);
    quay.rotation.x = -Math.PI / 2;
    quay.position.y = 0.0;
    group.add(quay);

    // Heavy timber loading decks running N-S & E-W over the quay
    const deckNS = new THREE.Mesh(new THREE.BoxGeometry(22, 0.14, r * 1.88), PALETTE.WOOD_DARK);
    deckNS.position.set(0, 0.02, 0);
    const deckEW = new THREE.Mesh(new THREE.BoxGeometry(r * 1.88, 0.14, 22), PALETTE.WOOD_DARK);
    deckEW.position.set(0, 0.015, 0);
    group.add(deckNS, deckEW);

    // Central walled boat slip (recessed calm water basin with stone curb & solid collision)
    const slipR = 14.2;
    const slipWater = new THREE.Mesh(new THREE.CircleGeometry(slipR, 40), PALETTE.WATER_DARK);
    slipWater.rotation.x = -Math.PI / 2;
    slipWater.position.set(0, 0.1, 0);
    group.add(slipWater);
    const slipWall = new THREE.Mesh(new THREE.CylinderGeometry(slipR + 0.9, slipR + 1.1, 0.95, 36, 1, true), PALETTE.STONE);
    slipWall.position.set(0, 0.48, 0);
    const slipCurb = new THREE.Mesh(new THREE.TorusGeometry(slipR + 0.65, 0.55, 8, 36), PALETTE.STONE);
    slipCurb.rotation.x = Math.PI / 2;
    slipCurb.position.set(0, 0.95, 0);
    const slipSnow = new THREE.Mesh(new THREE.TorusGeometry(slipR + 0.65, 0.34, 7, 36), PALETTE.SNOW_SOFT);
    slipSnow.rotation.x = Math.PI / 2;
    slipSnow.position.set(0, 1.38, 0);
    group.add(slipWall, slipCurb, slipSnow);
    landmarks.push({ x: 0, z: 0, r: slipR + 1.4 });

    // Boats moored safely INSIDE the walled boat slip
    for (const [bx, bz, ry] of [[-4.8, 0.5, 0.12], [5.2, -1.0, -3.05]] as const) {
      const boat = buildBoat();
      boat.position.set(bx, 0.14, bz);
      boat.rotation.y = ry;
      group.add(boat);
    }

    // Boats moored OUTSIDE the sea wall in the calm dark ocean
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + 0.5;
      const dist = r + 11.5 + (i % 2) * 3.5;
      const boat = buildBoat();
      boat.position.set(Math.cos(a) * dist, -0.7, Math.sin(a) * dist);
      boat.rotation.y = -a + Math.PI / 2;
      group.add(boat);
    }

    // Timber pilings rising from the outer ocean edge
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      const pile = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.48, 3.2, 8), PALETTE.WOOD_DARK);
      pile.position.set(Math.cos(a) * (r + 2.4), -0.1, Math.sin(a) * (r + 2.4));
      group.add(pile);
    }

    // Hero Lighthouse on the North breakwater overlooking the harbour
    const lh = buildLighthouse();
    lh.position.set(0, 0, -(r - 7.5));
    group.add(lh);
    landmarks.push({ x: 0, z: -(r - 7.5), r: 5.2 });

    // Two large industrial cargo warehouses
    for (const [wx, wz, ry] of [[-44, -40, 0.35], [44, 38, Math.PI + 0.35]] as const) {
      const wh = buildWarehouse();
      wh.position.set(wx, 0, wz);
      wh.rotation.y = ry;
      group.add(wh);
      landmarks.push({ x: wx, z: wz, r: 7.4 });
    }

    // Harbourmaster Customs House with chimney smoke
    const customs = buildCustomsHouse();
    customs.position.set(-44, 0, 38);
    customs.rotation.y = Math.PI - 0.35;
    customs.updateMatrixWorld();
    smoke.push((customs.userData['chimney'] as THREE.Vector3).clone().applyMatrix4(customs.matrixWorld));
    group.add(customs);
    landmarks.push({ x: -44, z: 38, r: 4.8 });

    // Tall ochre steel gantry cargo crane on the NE loading apron
    const crane = buildGantryCrane();
    crane.position.set(44, 0, -38);
    crane.rotation.y = -0.35;
    group.add(crane);
    landmarks.push({ x: 44, z: -38, r: 6.0 });

    // Two fish market / bait stalls facing the central slip loop
    for (const [mx, mz, ry] of [[-24, -18, 0.4], [24, 18, Math.PI + 0.4]] as const) {
      const st = buildMarketStall();
      st.position.set(mx, 0, mz);
      st.rotation.y = ry;
      group.add(st);
      landmarks.push({ x: mx, z: mz, r: 1.7 });
    }

    // Corrugated shipping container yards forming fun drift chicanes
    const containers: [number, number, number, number][] = [
      [-64, -14, Math.PI / 2, 0], [-64, 14, Math.PI / 2, 1],
      [64, -14, Math.PI / 2, 2], [64, 14, Math.PI / 2, 3],
      [-20, 64, 0, 1], [20, 64, 0, 0],
    ];
    for (const [cx, cz, ry, col] of containers) {
      const ct = buildShippingContainer(col);
      ct.position.set(cx, 0, cz);
      ct.rotation.y = ry;
      group.add(ct);
      landmarks.push({ x: cx, z: cz, r: 3.1 });
    }

    // Cargo crate & barrel stacks
    for (const [kx, kz, ry] of [
      [-26, 22, 0.3], [26, -22, -0.5], [-18, -62, 0.2], [18, -62, -0.3],
      [-66, -38, 0.5], [66, 36, -0.4],
    ] as const) {
      const stack = buildCrateStack();
      stack.position.set(kx, 0, kz);
      stack.rotation.y = ry;
      group.add(stack);
      landmarks.push({ x: kx, z: kz, r: 2.2 });
    }

    // Cast-iron mooring bollards & red dock lanterns around the boat slip
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const bol = buildBollard();
      bol.position.set(Math.cos(a) * (slipR + 1.4), 0, Math.sin(a) * (slipR + 1.4));
      group.add(bol);
      if (i % 2 === 1) {
        const l = buildLantern(true);
        l.position.set(Math.cos(a) * (slipR + 2.8), 0, Math.sin(a) * (slipR + 2.8));
        l.rotation.y = -a + Math.PI;
        group.add(l);
      }
    }

    // Outer perimeter dock lanterns & chain-link port fencing
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 + 0.12;
      const l = buildLantern(i % 2 === 0);
      l.position.set(Math.cos(a) * (r - 4.0), 0, Math.sin(a) * (r - 4.0));
      l.rotation.y = -a + Math.PI;
      group.add(l);
    }
    for (const [fx, fz, ry] of [[-78, -2, Math.PI / 2], [78, 2, Math.PI / 2]] as const) {
      const cf = buildChainFence(12);
      cf.position.set(fx, 0, fz);
      cf.rotation.y = ry;
      group.add(cf);
    }
  }

  // forest beyond the boundary wall
  if (mapId !== 3 && mapId !== 4) {
    const trees = mapId === 0 ? 280 : 210;
    for (let i = 0; i < trees; i++) {
      const a = Math.random() * Math.PI * 2, dist = r + (mapId === 0 ? 20 : 5) + Math.random() * 34;
      const p = buildPine(1.1 + Math.random() * 1.25);
      p.position.set(Math.cos(a) * dist, 0, Math.sin(a) * dist);
      group.add(p);
    }
  }
  bake(group);
  scene.add(group);
  return { group, def, landmarks, icePatches, smoke, checkpoints, steam };
}
