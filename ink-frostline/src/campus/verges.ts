import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { nearestOnPath, resample, type Road } from './geom';
import { rand } from './nature';
import { COURTS, M_PER_PX, W, type Pt } from './data';

// Merge one coloured prototype per species, then instance it in small cullable tiles.
function plantShape(fruitTree: boolean, colour: string) {
  const pieces: THREE.BufferGeometry[] = [];
  function part(shape: THREE.BufferGeometry, tint: string, x: number, y: number, z: number, tilt = 0) {
    const geo = shape.index ? shape.toNonIndexed() : shape;
    geo.rotateZ(tilt).translate(x, y, z);
    const colors = new THREE.BufferAttribute(new Float32Array(geo.attributes.position.count * 3), 3);
    const c = new THREE.Color(tint);
    for (let i = 0; i < colors.count; i++) colors.setXYZ(i, c.r, c.g, c.b);
    geo.setAttribute('color', colors);
    pieces.push(geo);
  }
  if (fruitTree) {
    part(new THREE.CylinderGeometry(0.065, 0.14, 1.9, 7), '#75523c', 0, 0.95, 0);
    for (let i = 0; i < 5; i++) {
      const x = Math.cos(i * 2.4) * 0.48, z = Math.sin(i * 2.4) * 0.48, y = 1.65 + i * 0.16;
      part(new THREE.IcosahedronGeometry(0.72, 1), i % 2 ? '#547749' : '#395940', x, y, z);
      part(new THREE.IcosahedronGeometry(0.61).scale(1, 0.42, 1), '#dce8ef', x, y + 0.54, z);
      for (let j = -1; j <= 1; j++) part(new THREE.IcosahedronGeometry(0.105), colour, x * 2 + j * z * 0.71, y - 0.4 + j * 0.09, z * 2 - j * x * 0.71);
    }
  } else {
    for (let i = 0; i < 22; i++) {
      const x = (rand() - 0.5) * 1.6, z = rand() - 0.5, h = 0.18 + rand() * 0.26;
      part(new THREE.ConeGeometry(0.055, h, 3, 1, true), i % 2 ? '#769854' : '#527641', x, h / 2, z, rand() - 0.5);
      if (i % 3 === 0) part(new THREE.OctahedronGeometry(0.104), colour, x, h, z);
    }
  }
  return mergeGeometries(pieces);
}

export function verges(root: THREE.Group, roads: Road[], clear: (x: number, z: number, margin: number) => boolean,
  trunk: (x: number, z: number) => void) {
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.86 });
  const shapes = ['#ffaf32', '#f75248', '#ffd76e', '#e597ff', '#ff778e'].map((c, i) => plantShape(i < 2, c));
  const tiles = new Map<string, { kind: number; points: Pt[] }>();
  const add = (kind: number, x: number, z: number) => {
    const key = [kind, Math.floor(x / 96), Math.floor(z / 96)].join('/');
    if (!tiles.has(key)) tiles.set(key, { kind, points: [] });
    tiles.get(key)!.points.push([x, z]);
  };
  const paths = COURTS.map(site => {
    const centre = W(site.at);
    const n = roads.map(r => nearestOnPath(centre, r.pts)).sort((a, b) => a.d - b.d)[0];
    return [centre, [n.x, n.z] as Pt];
  });
  const onPath = (x: number, z: number) => paths.some(path => nearestOnPath([x, z], path).d < 1.9);
  for (const site of COURTS) {
    const [x, z] = W(site.at), a = site.turn * Math.PI / 180;
    const [w, d] = site.size.map(n => n * M_PER_PX / 2);
    for (const side of [-1, 1]) for (let i = -w; i < w; i += 0.95) {
      const px = x + i * Math.cos(a) - side * (d + 3.4) * Math.sin(a);
      const pz = z + i * Math.sin(a) + side * (d + 3.4) * Math.cos(a);
      if (clear(px, pz, 0.7) && !onPath(px, pz)) add(side < 0 ? 2 : 4, px, pz);
    }
  }
  for (const road of roads) {
    if (road.name === 'forecourt') continue;
    const points = resample(road.pts, 1);
    for (let i = 6; i < points.length - 5; i += 3) {
      const [x, z] = points[i], [bx, bz] = points[i + 1], len = Math.hypot(bx - x, bz - z);
      if (len < 0.1) continue;
      for (const side of [-1, 1]) {
        const tree = (i + side * 6) % 102 === 0;
        if (!tree && rand() < 0.27) continue;
        const off = side * (road.width / 2 + (road.width >= 8 ? 4.1 : 2.1) + (tree ? 1.5 : rand()));
        const px = x - (bz - z) / len * off, pz = z + (bx - x) / len * off;
        if (onPath(px, pz) || !clear(px, pz, tree ? 1.6 : 0.85)) continue;
        const kind = tree ? Math.floor(rand() * 2) : 2 + Math.floor(rand() * 3);
        add(kind, px, pz);
        if (tree) trunk(px, pz);
      }
    }
  }
  const batches: THREE.InstancedMesh[] = [];
  const pose = new THREE.Object3D();
  for (const { kind, points } of tiles.values()) {
    const batch = new THREE.InstancedMesh(shapes[kind], material, points.length);
    batch.name = kind < 2 ? 'FruitTrees' : 'Wildflowers';
    batch.receiveShadow = true;
    batch.castShadow = kind < 2;
    points.forEach(([x, z], i) => {
      pose.position.set(x, 0, z);
      pose.rotation.y = rand() * 6.28;
      pose.scale.setScalar(0.82 + rand() * 0.43);
      pose.updateMatrix();
      batch.setMatrixAt(i, pose.matrix);
    });
    batch.computeBoundingSphere();
    root.add(batch);
    batches.push(batch);
  }
  return batches;
}
