// Boundary wall and parked cars.
import * as THREE from 'three';
import { box, group, M, mesh, snowCap } from './kit';

function prism(p: THREE.Object3D, pts: [number, number][], depth: number, mat: THREE.Material, z = 0) {
  const s = new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y)));
  const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false });
  g.translate(0, 0, z - depth / 2);
  return mesh(p, g, mat, 0, 0, 0);
}
/** White boundary wall with red posts, between two ground points. */
export function wallRun(p: THREE.Object3D, ax: number, az: number, bx: number, bz: number) {
  const len = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(len / 3.4)), ry = -Math.atan2(bz - az, bx - ax);
  for (let i = 0; i < n; i++) {
    const x = ax + (bx - ax) * (i + 0.5) / n, z = az + (bz - az) * (i + 0.5) / n;
    const g = group(p, x, z, ry);
    box(g, len / n, 1.3, 0.28, M.white, 0, 0.65, 0);
    box(g, len / n / 2, 0.45, 0.24, M.white, 0, 1.5, 0);
    box(g, 0.45, 2.1, 0.45, M.redPost, -len / n / 2, 1.05, 0);
    box(g, 0.6, 0.18, 0.6, M.frame, -len / n / 2, 2.19, 0);
    snowCap(g, 0.68, 0.68, -len / n / 2, 2.27, 0);
    snowCap(g, len / n / 2, 0.38, 0, 1.72, 0);
    for (const e of [-1, 1]) snowCap(g, len / n / 4, 0.34, e * len / n * 0.36, 1.3, 0);
  }
}

export function parkedCar(p: THREE.Object3D, paint: THREE.Material) {
  prism(p, [[-2, 0.45], [2, 0.45], [2.05, 0.95], [1.1, 1.08], [-1.7, 1.12], [-2.05, 0.9]], 1.8, paint);
  prism(p, [[-1.55, 1.1], [1.0, 1.06], [0.4, 1.68], [-1.1, 1.7]], 1.68, M.glass);
  box(p, 1.5, 0.12, 1.72, paint, -0.36, 1.72, 0);
  snowCap(p, 1.5, 1.66, -0.36, 1.76, 0);
  snowCap(p, 0.7, 1.6, 1.45, 1.02, 0);
  for (const x of [-1.3, 1.35]) for (const z of [-0.85, 0.85]) {
    const w = mesh(p, new THREE.CylinderGeometry(0.42, 0.42, 0.3, 14), M.kerbBlack, x, 0.42, z);
    w.rotation.x = Math.PI / 2;
  }
}
