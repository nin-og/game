// Trees and planting: snowy pines like the other maps, with the fan palms of the entrance road.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { PALETTE } from '../materials';
import { tier } from '../assets';

let seed = 7;
export const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
export const reseed = () => { seed = 7; };

export interface TreeKind { parts: { geo: THREE.BufferGeometry; mat: THREE.Material }[]; trunk: number; }

const trunk = (rt: number, rb: number, h: number) => {
  const g = new THREE.CylinderGeometry(rt, rb, h, 7);
  g.translate(0, h / 2, 0);
  return g;
};

export function treeKinds() {
  reseed();
  // the same snow-laden pine as the other maps, with fewer facets because the campus needs thousands
  const boughs = mergeGeometries([0, 1, 2, 3, 4].map(i => tier(2.1 - i * 0.35, 1.7 - i * 0.09, 14, 2).translate(0, 1.7 + i * 0.8, 0)));
  const stem = trunk(0.2, 0.34, 1.8);
  const pine = (s: number): TreeKind => ({
    trunk: 0.34 * s + 0.1,
    parts: [{ geo: stem.clone().scale(s, s, s), mat: PALETTE.WOOD_DARK }, { geo: boughs.clone().scale(s, s, s), mat: PALETTE.PINE }],
  });
  // fan palm at the entrance: blades radiating from the head, snow caught on top
  const fans: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 22; i++) {
    const g = new THREE.ConeGeometry(0.34, 2.2, 3);
    g.scale(1, 1, 0.12); g.translate(0, 1.1, 0);
    g.rotateZ(0.35 + rand() * 1.25); g.rotateY((i / 22) * Math.PI * 2);
    g.translate(0, 2.3, 0);
    fans.push(g);
  }
  const palmMat = new THREE.MeshStandardMaterial({ color: '#5f7f68', roughness: 0.75, side: THREE.DoubleSide });
  const heap = new THREE.SphereGeometry(0.75, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2);
  heap.scale(1, 0.6, 1); heap.translate(0, 3.1, 0);
  const palm: TreeKind = { trunk: 0.5, parts: [{ geo: trunk(0.24, 0.32, 2.4), mat: PALETTE.WOOD_DARK }, { geo: mergeGeometries(fans), mat: palmMat }, { geo: heap, mat: PALETTE.SNOW_SOFT }] };
  return { eucA: pine(1.8), eucB: pine(1.45), round: pine(1.1), conifer: pine(0.6), young: pine(0.8), palm };
}

export interface Placement { x: number; z: number; s: number; ry: number; }
/** Instanced trees, grouped in map tiles so that off-screen ones are skipped. */
export function plant(parent: THREE.Object3D, kind: TreeKind, spots: Placement[]) {
  const tiles = new Map<string, Placement[]>();
  for (const p of spots) {
    const key = `${Math.floor(p.x / 120)},${Math.floor(p.z / 120)}`;
    if (!tiles.has(key)) tiles.set(key, []);
    tiles.get(key)!.push(p);
  }
  const d = new THREE.Object3D();
  for (const list of tiles.values()) for (const part of kind.parts) {
    const im = new THREE.InstancedMesh(part.geo, part.mat, list.length);
    list.forEach((p, i) => {
      d.position.set(p.x, 0, p.z); d.scale.setScalar(p.s); d.rotation.set(0, p.ry, 0); d.updateMatrix();
      im.setMatrixAt(i, d.matrix);
    });
    im.castShadow = false; im.receiveShadow = true;
    im.computeBoundingSphere();
    parent.add(im);
  }
}
