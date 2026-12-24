// The few places without a model of their own: sports house, director's residence and guest house.
// Each is built with its entrance facing +z and then turned.
import * as THREE from 'three';
import { box, cyl, M, sign, slope, snowCap } from './kit';

export function house(p: THREE.Object3D, w: number, d: number, label: string, roof: THREE.Material, floors = 1) {
  const h = floors * 3.6 + 0.4;
  box(p, w, h, d, M.cream, 0, h / 2, 0);
  box(p, w + 0.3, 0.6, d + 0.3, M.granite, 0, 0.3, 0);
  for (let f = 0; f < floors; f++) for (let x = -w / 2 + 2.2; x < w / 2 - 1.5; x += 3.4) {
    for (const e of [-1, 1]) {
      if (f === 0 && e > 0 && Math.abs(x) < 3) continue;
      box(p, 1.7, 1.6, 0.12, M.frame, x, f * 3.6 + 2, e * (d / 2 + 0.02));
      box(p, 1.4, 1.35, 0.16, M.window, x, f * 3.6 + 2, e * (d / 2 + 0.02));
      snowCap(p, 1.9, 0.36, x, f * 3.6 + 2.82, e * (d / 2 + 0.12));
    }
  }
  slope(p, w + 1.6, d + 1.6, h, Math.max(0.4, w - d), Math.max(0.4, d - w), h + Math.min(w, d) * 0.24, roof);
  // porch and steps
  box(p, 1.8, 2.6, 0.16, M.dark, 0, 1.3, d / 2 + 0.05);
  for (const x of [-2.4, 2.4]) cyl(p, 0.18, 0.2, 3, M.frame, x, 1.5, d / 2 + 2.6, 8);
  box(p, 5.8, 0.3, 3.2, roof, 0, 3.15, d / 2 + 1.5);
  snowCap(p, 6, 3.4, 0, 3.3, d / 2 + 1.5);
  box(p, 4, 0.3, 1.2, M.slab, 0, 0.15, d / 2 + 0.6);
  sign(p, [label], Math.min(w - 1, 8), 0.8, 0, 3.75, d / 2 + 3.15);
}
