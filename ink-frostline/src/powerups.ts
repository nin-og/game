// Loads & caches the 3 Blender-authored GLB power-up models (Shield, Mini Rocket, Chicken Bucket)
// with instant fallback clones so pickups & projectiles spawn with zero delay.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

export type PowerKind = 'Shield' | 'Rocket' | 'Chicken';

const FILE_MAP: Record<PowerKind, string> = {
  Shield: './models/powerup_shield.glb',
  Rocket: './models/powerup_rocket.glb',
  Chicken: './models/powerup_chicken_bucket.glb',
};

const SCALE_MAP: Record<PowerKind, number> = {
  Shield: 1.05,
  Rocket: 1.12,
  Chicken: 1.08,
};

const RING_COLOR: Record<PowerKind, string> = {
  Shield: '#00d8ff',
  Rocket: '#ff5a26',
  Chicken: '#ffbe3d',
};

const loader = new GLTFLoader();
const templateCache = new Map<PowerKind, Promise<THREE.Group | null>>();

function loadTemplate(kind: PowerKind): Promise<THREE.Group | null> {
  let p = templateCache.get(kind);
  if (!p) {
    p = new Promise(resolve => {
      loader.load(
        FILE_MAP[kind],
        gltf => {
          const obj = gltf.scene;
          const box = new THREE.Box3().setFromObject(obj);
          const center = box.getCenter(new THREE.Vector3());
          obj.position.set(-center.x, -center.y, -center.z);
          const wrap = new THREE.Group();
          wrap.add(obj);
          wrap.scale.setScalar(SCALE_MAP[kind]);
          resolve(wrap);
        },
        undefined,
        () => resolve(null),
      );
    });
    templateCache.set(kind, p);
  }
  return p;
}

/** Preloads all 3 power-up GLBs once during startup/loading screen. */
export function preloadPowerupModels(): Promise<unknown> {
  return Promise.all((['Shield', 'Rocket', 'Chicken'] as PowerKind[]).map(loadTemplate));
}

/** Returns a glowing pedestal-free 3D pickup Group containing the real Blender GLB model. */
export function createPowerupInstance(kind: PowerKind, forProjectile = false): THREE.Group {
  const root = new THREE.Group();
  const color = RING_COLOR[kind];

  if (!forProjectile) {
    // Subtle colored ground halo ring so pickups read cleanly from afar on snow
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.92, 0.055, 8, 28),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.72 }),
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.y = -0.68;
    root.add(ring);
  }

  // Place cached GLB immediately once loaded (or tiny glowing placeholder while fetching)
  const ph = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.45, 0),
    new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 1.5, roughness: 0.25 }),
  );
  root.add(ph);

  void loadTemplate(kind).then(tpl => {
    if (!tpl) return;
    root.remove(ph);
    ph.geometry.dispose();
    (ph.material as THREE.Material).dispose();
    const clone = tpl.clone(true);
    if (forProjectile) clone.scale.multiplyScalar(0.82);
    root.add(clone);
  });

  return root;
}
