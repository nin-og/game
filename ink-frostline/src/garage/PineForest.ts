import * as THREE from 'three';
import { buildChristmasTree } from '../assets';

export interface ForestHandle {
  update: (elapsed: number) => void;
}

/** Places festive decorated Christmas trees STRICTLY OUTSIDE behind the panoramic glass (z <= -17.5). */
export function buildPineForest(scene: THREE.Scene): ForestHandle {
  const forest = new THREE.Group();
  scene.add(forest);

  const spots: [number, number, number][] = [
    [-11.5, -18.8, 1.05],
    [-6.8, -19.6, 1.25],
    [-1.6, -21.2, 1.45],
    [4.4, -19.8, 1.20],
    [9.8, -18.6, 1.08],
    [-14.5, -26.0, 1.35],
    [13.2, -25.4, 1.30],
    [1.8, -28.0, 1.55],
  ];

  for (let i = 0; i < spots.length; i++) {
    const [x, z, sc] = spots[i]!;
    const tree = buildChristmasTree(sc);
    tree.position.set(x, -0.35, z);
    tree.rotation.y = i * 1.15;
    forest.add(tree);
  }

  return {
    update() {
      // Static festive trees — zero per-frame CPU overhead!
    },
  };
}
