// Snowy winter flower meadow & garden props for Director's Residence & campus lawns.
import * as THREE from 'three';
import { M, box, cyl, mesh } from './kit';
import { PALETTE } from '../materials';
import { heightAt } from './terrain';
import { W, type Pt } from './data';
import { inside } from './geom';

const seeded = (s: number) => () => (s = (s * 16807) % 2147483647) / 2147483647;

export interface GardenResult {
  group: THREE.Group;
}

/** Builds a realistic grassy-with-snow flower meadow & garden props near Director's Residence. */
export function buildDirectorGarden(
  parent: THREE.Object3D,
  lawns: Pt[][],
  isClear: (x: number, z: number, margin: number) => boolean,
): GardenResult {
  const root = new THREE.Group();
  root.name = 'DirectorGarden';
  const r = seeded(2026);

  // Director's Residence center & open meadow coordinates in world metres
  const [dx, dz] = W([40, 644]);
  const [mx, mz] = W([96, 610]); // open snowy flower meadow just northeast of Director's Residence

  // ---- 1. Instanced winter grass tufts (scattered on Director's meadow + campus lawns) ----
  const bladePos: number[] = [];
  const bladeNor: number[] = [];
  const bladeCol: number[] = [];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + r() * 0.5;
    const rad = r() * 0.28;
    const bx = Math.cos(a) * rad, bz = Math.sin(a) * rad;
    const yaw = r() * Math.PI * 2;
    const w = 0.055;
    const ex = Math.cos(yaw) * w, ez = Math.sin(yaw) * w;
    const lx = (r() - 0.5) * 0.22, lz = (r() - 0.5) * 0.22;
    const h = 0.28 + r() * 0.24;
    const A = [bx - ex, 0, bz - ez];
    const B = [bx + ex, 0, bz + ez];
    const C = [bx + lx, h, bz + lz];
    for (const tri of [[A, B, C], [B, A, C]]) {
      for (const v of tri) {
        bladePos.push(v[0]!, v[1]!, v[2]!);
        bladeNor.push(0, 1, 0);
        const k = v === C ? 1.25 : 0.65;
        bladeCol.push(k * 0.85, k, k * 0.72);
      }
    }
  }
  const grassGeo = new THREE.BufferGeometry();
  grassGeo.setAttribute('position', new THREE.Float32BufferAttribute(bladePos, 3));
  grassGeo.setAttribute('normal', new THREE.Float32BufferAttribute(bladeNor, 3));
  grassGeo.setAttribute('color', new THREE.Float32BufferAttribute(bladeCol, 3));

  const grassMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.88,
    envMapIntensity: 0.45,
  });
  // Add subtle SSS & Fresnel rim sheen to meadow grass blades
  grassMat.onBeforeCompile = s => {
    s.fragmentShader = s.fragmentShader.replace(
      '#include <dithering_fragment>',
      `
      gl_FragColor.rgb += vec3(0.18, 0.30, 0.14) * 0.12;
      #include <dithering_fragment>`,
    );
  };

  // ---- 2. Instanced winter flowers (snowdrops, lavender crocuses, amber marigolds, rose blooms) ----
  const flowerColors = [
    { hex: '#f4f8ff', emissive: '#c8ddff', intensity: 0.55 }, // Snowdrop white
    { hex: '#b78cff', emissive: '#9462ff', intensity: 0.72 }, // Winter crocus lavender
    { hex: '#ffbe55', emissive: '#ff9b28', intensity: 0.78 }, // Warm amber winter bloom
    { hex: '#ff8db0', emissive: '#ff5d8f', intensity: 0.68 }, // Alpine rose
  ];
  const stemGeo = new THREE.CylinderGeometry(0.025, 0.032, 0.34, 5);
  stemGeo.translate(0, 0.17, 0);
  const stemMat = new THREE.MeshStandardMaterial({ color: '#3f6e34', roughness: 0.9 });

  const petalGeo = new THREE.ConeGeometry(0.14, 0.18, 5);
  petalGeo.rotateX(Math.PI); // cup-shaped flower head facing up
  petalGeo.translate(0, 0.38, 0);
  const petalMats = flowerColors.map(
    fc =>
      new THREE.MeshStandardMaterial({
        color: fc.hex,
        emissive: fc.emissive,
        emissiveIntensity: fc.intensity,
        roughness: 0.55,
      }),
  );

  // Distribute grass tufts and flowers densely around Director's Residence & lightly on other lawns
  const grassMats: THREE.Matrix4[] = [];
  const grassCols: THREE.Color[] = [];
  const stemMats: THREE.Matrix4[] = [];
  const flowerBuckets: THREE.Matrix4[][] = flowerColors.map(() => []);
  const dummy = new THREE.Object3D();
  const cTmp = new THREE.Color();
  const grassShades = ['#4e7d34', '#5c8d3b', '#6d9946', '#7fa658', '#90a36b'];

  const directorPoly: Pt[] = (
    [
      [12, 460], [185, 455], [160, 560], [130, 640], [108, 740], [12, 735],
    ] as Pt[]
  ).map(W);

  const trySowPatch = (cx: number, cz: number, spread: number, count: number, flowerChance: number) => {
    for (let i = 0; i < count; i++) {
      const a = r() * Math.PI * 2;
      const dist = Math.sqrt(r()) * spread;
      const x = cx + Math.cos(a) * dist;
      const z = cz + Math.sin(a) * dist;
      if (!isClear(x, z, 0.9)) continue;
      // Avoid overlapping the pond center
      if (Math.hypot(x - mx, z - mz) < 9.5) continue;
      const y = heightAt(x, z);

      dummy.position.set(x, y, z);
      dummy.rotation.set((r() - 0.5) * 0.14, r() * Math.PI * 2, (r() - 0.5) * 0.14);
      const gs = 0.85 + r() * 0.75;
      dummy.scale.set(gs, gs * (0.8 + r() * 0.5), gs);
      dummy.updateMatrix();
      grassMats.push(dummy.matrix.clone());
      cTmp.set(grassShades[Math.floor(r() * grassShades.length)]!).multiplyScalar(0.85 + r() * 0.3);
      grassCols.push(cTmp.clone());

      if (r() < flowerChance) {
        const cluster = 1 + Math.floor(r() * 3);
        const kind = Math.floor(r() * flowerColors.length);
        for (let k = 0; k < cluster; k++) {
          const fx = x + (r() - 0.5) * 1.1;
          const fz = z + (r() - 0.5) * 1.1;
          if (!isClear(fx, fz, 0.6)) continue;
          const fy = heightAt(fx, fz);
          dummy.position.set(fx, fy, fz);
          dummy.rotation.set((r() - 0.5) * 0.18, r() * Math.PI * 2, (r() - 0.5) * 0.18);
          const fs = 0.85 + r() * 0.65;
          dummy.scale.setScalar(fs);
          dummy.updateMatrix();
          stemMats.push(dummy.matrix.clone());
          flowerBuckets[kind]!.push(dummy.matrix.clone());
        }
      }
    }
  };

  // Rich flower & grass clusters all across the Director's Residence meadow
  for (let i = 0; i < 420; i++) {
    const x = dx - 20 + r() * 115;
    const z = dz - 95 + r() * 145;
    if (!inside([x, z], directorPoly)) continue;
    trySowPatch(x, z, 2.5, 2, 0.42);
  }
  // Extra flower beds right outside the Director's Residence gate & walls
  for (const [ox, oz] of [
    [18, -14], [18, 14], [24, -7], [24, 7], [-14, -17], [0, -18], [0, 18], [10, 18], [32, 0],
  ] as const) {
    trySowPatch(dx + ox, dz + oz, 4.5, 26, 0.72);
  }
  // Tasteful flower clusters along the other campus lawns too
  for (const poly of lawns) {
    const xs = poly.map(p => p[0]), zs = poly.map(p => p[1]);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs);
    for (let i = 0; i < 45; i++) {
      const x = x0 + r() * (x1 - x0);
      const z = z0 + r() * (z1 - z0);
      if (!inside([x, z], poly)) continue;
      trySowPatch(x, z, 3.0, 2, 0.55);
    }
  }

  // Group grass tufts into an LOD so they disappear smoothly beyond 65 m
  if (grassMats.length > 0) {
    const im = new THREE.InstancedMesh(grassGeo, grassMat, grassMats.length);
    grassMats.forEach((m, i) => {
      im.setMatrixAt(i, m);
      im.setColorAt(i, grassCols[i]!);
    });
    im.receiveShadow = true;
    im.name = 'MeadowGrass';
    im.computeBoundingSphere();
    const lod = new THREE.LOD();
    lod.position.set(dx + 25, 0, dz - 20);
    lod.addLevel(im, 0);
    lod.addLevel(new THREE.Object3D(), 65);
    root.add(lod);
  }

  if (stemMats.length > 0) {
    const stems = new THREE.InstancedMesh(stemGeo, stemMat, stemMats.length);
    stemMats.forEach((m, i) => stems.setMatrixAt(i, m));
    stems.name = 'FlowerStems';
    stems.computeBoundingSphere();
    root.add(stems);
  }
  flowerBuckets.forEach((list, idx) => {
    if (!list.length) return;
    const heads = new THREE.InstancedMesh(petalGeo, petalMats[idx]!, list.length);
    list.forEach((m, i) => heads.setMatrixAt(i, m));
    heads.name = `Flowers_${idx}`;
    heads.computeBoundingSphere();
    root.add(heads);
  });

  // ---- 3. Garden accent rocks (Reflector pond removed for faster frame rate) ----
  const pondRadius = 8.2;
  const rockGeo = new THREE.DodecahedronGeometry(1, 0);
  const rockMat = new THREE.MeshStandardMaterial({
    color: '#6b7078',
    normalMap: PALETTE.ROCK.normalMap!,
    roughness: 0.88,
    flatShading: true,
  });
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 + r() * 0.25;
    const rx = mx + Math.cos(a) * (pondRadius + 0.45);
    const rz = mz + Math.sin(a) * (pondRadius + 0.45);
    const rk = mesh(root, rockGeo, rockMat, rx, heightAt(rx, rz) + 0.12, rz, r() * 6);
    const sx = 0.7 + r() * 0.8, sy = 0.35 + r() * 0.38, sz = 0.6 + r() * 0.7;
    rk.scale.set(sx, sy, sz);
    rk.receiveShadow = true;
    if (r() < 0.7) {
      const cap = mesh(root, rockGeo, PALETTE.SNOW_SOFT, rx, heightAt(rx, rz) + 0.12 + sy * 0.55, rz, r() * 6);
      cap.scale.set(sx * 0.82, sy * 0.42, sz * 0.82);
      cap.receiveShadow = true;
    }
  }

  // ---- 4. Stepping-stone path from Director's Residence gate toward the reflection pond ----
  const stoneGeo = new THREE.CylinderGeometry(0.85, 0.95, 0.12, 8);
  const startX = dx + 18, startZ = dz;
  for (let i = 0; i < 9; i++) {
    const t = i / 8;
    const sx = THREE.MathUtils.lerp(startX, mx - pondRadius * 0.9, t) + Math.sin(t * Math.PI) * 3.5;
    const sz = THREE.MathUtils.lerp(startZ, mz, t);
    const st = mesh(root, stoneGeo, M.granite, sx, heightAt(sx, sz) + 0.04, sz, r() * 6);
    st.scale.set(0.9 + r() * 0.35, 1, 0.7 + r() * 0.3);
    st.receiveShadow = true;
  }

  // ---- 5. Ornamental shrubs with snow caps, wooden garden benches & warm glowing garden bollards ----
  const woodMat = PALETTE.WOOD_WARM;
  const ironMat = M.iron;
  const benchSpots: [number, number, number][] = [
    [mx - 10.8, mz + 1.5, Math.PI * 0.45],
    [mx + 10.5, mz - 2.0, -Math.PI * 0.55],
    [dx + 21, dz - 9, 0],
    [dx + 21, dz + 9, Math.PI],
  ];
  for (const [bx, bz, ry] of benchSpots) {
    if (!isClear(bx, bz, 0.8)) continue;
    const g = new THREE.Group();
    g.position.set(bx, heightAt(bx, bz), bz);
    g.rotation.y = ry;
    box(g, 2.2, 0.1, 0.65, woodMat, 0, 0.52, 0);
    box(g, 2.2, 0.52, 0.09, woodMat, 0, 0.86, -0.28);
    box(g, 2.2, 0.08, 0.52, PALETTE.SNOW_SOFT, 0, 0.58, 0.06); // thin dusting of snow
    for (const ex of [-0.88, 0.88]) {
      box(g, 0.12, 0.52, 0.56, ironMat, ex, 0.26, 0);
    }
    g.traverse(o => { if (o instanceof THREE.Mesh) { o.castShadow = true; o.receiveShadow = true; } });
    root.add(g);
  }

  // Warm glowing garden bollards around the meadow & path (pop nicely with emissive bloom)
  const bollardLampMat = new THREE.MeshStandardMaterial({
    color: '#ffeec2',
    emissive: '#ffb852',
    emissiveIntensity: 3.6,
    roughness: 0.2,
  });
  const bollardSpots: [number, number][] = [
    [dx + 16, dz - 5.5], [dx + 16, dz + 5.5],
    [mx - 10, mz - 4.5], [mx + 9.5, mz + 5.5], [mx, mz - 10.5], [mx, mz + 10.5],
    [dx + 30, dz - 12], [dx + 34, dz + 10],
  ];
  for (const [lx, lz] of bollardSpots) {
    if (!isClear(lx, lz, 0.5)) continue;
    const g = new THREE.Group();
    g.position.set(lx, heightAt(lx, lz), lz);
    cyl(g, 0.11, 0.13, 0.78, ironMat, 0, 0.39, 0, 8);
    cyl(g, 0.1, 0.1, 0.22, bollardLampMat, 0, 0.84, 0, 8);
    cyl(g, 0.18, 0.18, 0.08, ironMat, 0, 0.98, 0, 8);
    cyl(g, 0.16, 0.16, 0.05, PALETTE.SNOW_SOFT, 0, 1.04, 0, 8);
    root.add(g);
  }

  // Low ornamental shrubs (instead of tall trees!)
  const shrubGeo = new THREE.IcosahedronGeometry(0.68, 1);
  const shrubSpots: [number, number, number][] = [];
  for (let i = 0; i < 28; i++) {
    const x = dx - 8 + r() * 78;
    const z = dz - 62 + r() * 98;
    if (!inside([x, z], directorPoly) || !isClear(x, z, 1.4)) continue;
    if (Math.hypot(x - mx, z - mz) < 11) continue;
    shrubSpots.push([x, z, 0.75 + r() * 0.65]);
  }
  for (const [sx, sz, s] of shrubSpots) {
    const sy = heightAt(sx, sz);
    const bush = mesh(root, shrubGeo, iOrShrub(r()), sx, sy + 0.34 * s, sz, r() * 6);
    bush.scale.set(1.25 * s, 0.68 * s, 1.05 * s);
    bush.castShadow = true;
    bush.receiveShadow = true;
    const cap = mesh(root, shrubGeo, PALETTE.SNOW_SOFT, sx, sy + 0.58 * s, sz, r() * 6);
    cap.scale.set(1.18 * s, 0.34 * s, 0.96 * s);
    cap.receiveShadow = true;
  }

  parent.add(root);
  return { group: root };
}

function iOrShrub(v: number) {
  return v < 0.78 ? M.shrub : M.redShrub;
}
