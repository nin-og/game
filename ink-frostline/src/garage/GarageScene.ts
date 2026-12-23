import * as THREE from 'three';
import { PALETTE, glowTexture } from '../materials';

export interface ShowroomEnvironment {
  turntable: THREE.Group;
  ringMat: THREE.MeshStandardMaterial;
  underglowLight: THREE.PointLight;
  updateSnow: (dt: number) => void;
}

export function buildGarageEnvironment(scene: THREE.Scene): ShowroomEnvironment {
  scene.background = new THREE.Color('#0c1422');
  scene.fog = new THREE.Fog('#0c1422', 22, 62);

  // Dark polished concrete floor with subtle reflection sheen
  const floorMat = new THREE.MeshPhysicalMaterial({
    color: '#1b202b',
    metalness: 0.24,
    roughness: 0.34,
    clearcoat: 0.38,
    clearcoatRoughness: 0.26,
    envMapIntensity: 0.72,
  });
  const floor = new THREE.Mesh(new THREE.CircleGeometry(22, 64), floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);

  // Recessed LED floor lines leading toward the center turntable
  const ledStripMat = new THREE.MeshStandardMaterial({
    color: '#9ee4ff', emissive: '#38bdf8', emissiveIntensity: 1.5, roughness: 0.2,
  });
  for (const ang of [0.35, -0.35, Math.PI * 0.5, -Math.PI * 0.5, 2.3, -2.3]) {
    const strip = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.015, 7.6), ledStripMat);
    strip.position.set(Math.sin(ang) * 7.8, 0.008, Math.cos(ang) * 7.8);
    strip.rotation.y = ang;
    scene.add(strip);
  }

  // Panoramic curved back wall with industrial steel mullions overlooking snowy mountains
  const wallR = 13.8, wallH = 8.4;
  const wallMat = new THREE.MeshStandardMaterial({ color: '#141923', roughness: 0.75, metalness: 0.3 });

  // Lower concrete wall curb below panoramic glass
  const curbGeo = new THREE.CylinderGeometry(wallR, wallR, 1.35, 48, 1, true, Math.PI * 0.55, Math.PI * 0.9);
  curbGeo.scale(-1, 1, 1);
  const curb = new THREE.Mesh(curbGeo, wallMat);
  curb.position.y = 0.675;
  scene.add(curb);

  // Upper header beam above panoramic glass
  const headerGeo = new THREE.CylinderGeometry(wallR, wallR, 1.1, 48, 1, true, Math.PI * 0.55, Math.PI * 0.9);
  headerGeo.scale(-1, 1, 1);
  const header = new THREE.Mesh(headerGeo, wallMat);
  header.position.y = wallH - 0.55;
  scene.add(header);

  // Side solid architectural walls flanking the panoramic window
  for (const s of [-1, 1]) {
    const sideWall = new THREE.Mesh(new THREE.BoxGeometry(0.5, wallH, 16), wallMat);
    sideWall.position.set(s * 12.2, wallH / 2, 1.5);
    sideWall.receiveShadow = true;
    scene.add(sideWall);

    // Subtle recessed vertical amber/blue accent lighting strips on side walls
    const sStrip = new THREE.Mesh(new THREE.BoxGeometry(0.08, 5.2, 0.14), new THREE.MeshStandardMaterial({
      color: '#ffd6a1', emissive: '#ffaa4d', emissiveIntensity: 1.4,
    }));
    sStrip.position.set(s * 11.88, 3.6, -2.2);
    scene.add(sStrip);

    // Framed racing poster panels on side walls
    const poster = new THREE.Mesh(new THREE.BoxGeometry(0.06, 2.4, 3.2), new THREE.MeshStandardMaterial({
      color: s > 0 ? '#12243f' : '#2c1824', roughness: 0.45, metalness: 0.25,
    }));
    poster.position.set(s * 11.88, 3.5, 2.2);
    scene.add(poster);
    const pAccent = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.16, 2.6), new THREE.MeshStandardMaterial({
      color: s > 0 ? '#38bdf8' : '#fb923c', emissive: s > 0 ? '#38bdf8' : '#fb923c', emissiveIntensity: 1.2,
    }));
    pAccent.position.set(s * 11.86, 2.75, 2.2);
    scene.add(pAccent);
  }

  // Panoramic window mullions (steel vertical beams)
  const beamMat = new THREE.MeshStandardMaterial({ color: '#1b2230', metalness: 0.65, roughness: 0.42 });
  for (let i = 0; i <= 6; i++) {
    const ang = -1.15 + (i / 6) * 2.3;
    const x = Math.sin(ang) * (wallR - 0.18);
    const z = -Math.cos(ang) * (wallR - 0.18);
    const mullion = new THREE.Mesh(new THREE.BoxGeometry(0.28, wallH, 0.34), beamMat);
    mullion.position.set(x, wallH / 2, z);
    mullion.rotation.y = -ang;
    mullion.castShadow = true;
    scene.add(mullion);
  }

  // Tinted subtle panoramic glass sheen
  const glassGeo = new THREE.CylinderGeometry(wallR - 0.08, wallR - 0.08, wallH - 2.3, 40, 1, true, Math.PI * 0.55, Math.PI * 0.9);
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: '#8ec5ff', transparent: true, opacity: 0.09, roughness: 0.08, metalness: 0.15, side: THREE.DoubleSide, depthWrite: false,
  });
  const glass = new THREE.Mesh(glassGeo, glassMat);
  glass.position.y = 4.25;
  scene.add(glass);

  // --- Exterior Snowy Alpine Mountain Range & Pine Trees visible through glass ---
  const mtnSnow = new THREE.MeshStandardMaterial({ color: '#b7cde8', roughness: 0.82, metalness: 0.05 });
  const mtnRock = new THREE.MeshStandardMaterial({ color: '#243248', roughness: 0.9 });
  const peaks: [number, number, number, number][] = [
    [-22, -32, 13, 21], [-8, -36, 15, 25], [8, -34, 14, 23], [22, -31, 13, 19],
    [-15, -24, 9, 13], [1, -26, 10, 15], [15, -25, 9, 12],
  ];
  for (const [mx, mz, r, h] of peaks) {
    const peak = new THREE.Mesh(new THREE.ConeGeometry(r, h, 7), mtnRock);
    peak.position.set(mx, h / 2 - 2.5, mz);
    peak.rotation.y = mx * 0.17;
    scene.add(peak);
    const cap = new THREE.Mesh(new THREE.ConeGeometry(r * 0.52, h * 0.48, 7), mtnSnow);
    cap.position.set(mx, h * 0.72 - 2.5, mz);
    cap.rotation.y = mx * 0.17;
    scene.add(cap);
  }

  // Instanced snowy pine silhouette trees outside the showroom window
  const trunkGeo = new THREE.CylinderGeometry(0.18, 0.28, 1.8, 6);
  const foliageGeo = new THREE.ConeGeometry(1.4, 4.4, 7);
  const pineMat = new THREE.MeshStandardMaterial({ color: '#1b312f', roughness: 0.9 });
  const trunkMat = new THREE.MeshStandardMaterial({ color: '#3b2b20', roughness: 0.95 });
  const treeCount = 26;
  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, treeCount);
  const foliage = new THREE.InstancedMesh(foliageGeo, pineMat, treeCount);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < treeCount; i++) {
    const ang = -1.15 + (i / (treeCount - 1)) * 2.3;
    const dist = 17.2 + (i % 3) * 2.8;
    const sc = 0.8 + ((i * 37) % 10) * 0.08;
    dummy.position.set(Math.sin(ang) * dist, 0.9 * sc, -Math.cos(ang) * dist);
    dummy.scale.setScalar(sc);
    dummy.rotation.y = i * 1.1;
    dummy.updateMatrix();
    trunks.setMatrixAt(i, dummy.matrix);
    dummy.position.y = 3.2 * sc;
    dummy.updateMatrix();
    foliage.setMatrixAt(i, dummy.matrix);
  }
  scene.add(trunks, foliage);

  // Exterior gently falling snow particles
  const snowCount = 280;
  const snowPos = new Float32Array(snowCount * 3);
  for (let i = 0; i < snowCount; i++) {
    snowPos[i * 3] = (Math.random() - 0.5) * 34;
    snowPos[i * 3 + 1] = Math.random() * 12;
    snowPos[i * 3 + 2] = -14.8 - Math.random() * 14;
  }
  const snowGeo = new THREE.BufferGeometry();
  snowGeo.setAttribute('position', new THREE.BufferAttribute(snowPos, 3));
  const snowPts = new THREE.Points(
    snowGeo,
    new THREE.PointsMaterial({ color: '#e6f2ff', size: 0.16, transparent: true, opacity: 0.78, depthWrite: false })
  );
  scene.add(snowPts);

  // --- High Industrial Ceiling with Structural Beams & LED Strips ---
  const ceiling = new THREE.Mesh(
    new THREE.PlaneGeometry(32, 30),
    new THREE.MeshStandardMaterial({ color: '#0f131b', roughness: 0.85, metalness: 0.35 })
  );
  ceiling.rotation.x = Math.PI / 2;
  ceiling.position.y = wallH;
  scene.add(ceiling);

  for (const bz of [-6, -2, 2, 6]) {
    const beam = new THREE.Mesh(new THREE.BoxGeometry(28, 0.42, 0.46), beamMat);
    beam.position.set(0, wallH - 0.22, bz);
    scene.add(beam);
  }

  // Soft overhead linear lightbars + hanging warm amber pendants
  for (const lx of [-4.2, 0, 4.2]) {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.08, 9.5), new THREE.MeshStandardMaterial({
      color: '#f0f8ff', emissive: '#cdeaff', emissiveIntensity: 1.85,
    }));
    bar.position.set(lx, wallH - 0.48, -0.5);
    scene.add(bar);
  }
  for (const [px, pz] of [[-6.8, 3.2], [6.8, 3.2], [-6.8, -5.2], [6.8, -5.2]]) {
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 8), PALETTE.LAMP_WARM);
    bulb.position.set(px, 5.5, pz);
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTexture, color: '#ffc278', transparent: true, opacity: 0.44, depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    sp.position.set(px, 5.5, pz);
    sp.scale.setScalar(3.8);
    scene.add(bulb, sp);
  }

  // --- Showroom Maintenance Props (Tool cabinet, spare tyres, workbench) ---
  const cabinet = new THREE.Group();
  cabinet.position.set(8.2, 0, -5.4);
  cabinet.rotation.y = -0.7;
  const cabBody = new THREE.Mesh(new THREE.BoxGeometry(2.1, 1.35, 0.8), new THREE.MeshStandardMaterial({ color: '#8f1d1d', roughness: 0.42, metalness: 0.5 }));
  cabBody.position.y = 0.68;
  cabBody.castShadow = cabBody.receiveShadow = true;
  const cabTop = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.1, 0.88), beamMat);
  cabTop.position.y = 1.4;
  cabinet.add(cabBody, cabTop);
  scene.add(cabinet);

  const tyreStack = new THREE.Group();
  tyreStack.position.set(-8.2, 0, -5.6);
  for (let i = 0; i < 3; i++) {
    const t = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.17, 10, 20), PALETTE.TYRE);
    t.rotation.x = Math.PI / 2;
    t.position.y = 0.17 + i * 0.34;
    t.castShadow = t.receiveShadow = true;
    tyreStack.add(t);
  }
  scene.add(tyreStack);

  // --- Central Brushed Metallic Rotating Display Platform ---
  const turntable = new THREE.Group();
  scene.add(turntable);

  const baseRing = new THREE.Mesh(
    new THREE.CylinderGeometry(3.85, 4.10, 0.22, 64),
    new THREE.MeshStandardMaterial({ color: '#1b202b', metalness: 0.72, roughness: 0.32 })
  );
  baseRing.position.y = 0.11;
  baseRing.receiveShadow = baseRing.castShadow = true;
  scene.add(baseRing);

  const ringMat = new THREE.MeshStandardMaterial({
    color: '#38bdf8', emissive: '#38bdf8', emissiveIntensity: 1.7, roughness: 0.2,
  });
  const ledRing = new THREE.Mesh(new THREE.TorusGeometry(3.86, 0.038, 12, 72), ringMat);
  ledRing.rotation.x = Math.PI / 2;
  ledRing.position.y = 0.22;
  scene.add(ledRing);

  const deck = new THREE.Mesh(
    new THREE.CylinderGeometry(3.68, 3.74, 0.06, 64),
    new THREE.MeshPhysicalMaterial({
      color: '#222834', metalness: 0.58, roughness: 0.26, clearcoat: 0.42, clearcoatRoughness: 0.24,
    })
  );
  deck.position.y = 0.23;
  deck.receiveShadow = true;
  turntable.add(deck);

  // Subtle brushed metal radial spokes on the rotating deck
  const spokeMat = new THREE.MeshStandardMaterial({ color: '#394356', metalness: 0.85, roughness: 0.32 });
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const s = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.012, 3.45), spokeMat);
    s.position.set(Math.sin(a) * 1.78, 0.265, Math.cos(a) * 1.78);
    s.rotation.y = a;
    turntable.add(s);
  }

  // Soft vehicle underglow pool light
  const underglowLight = new THREE.PointLight('#38bdf8', 3.5, 6.2, 2);
  underglowLight.position.set(0, 0.38, 0);
  scene.add(underglowLight);

  return {
    turntable,
    ringMat,
    underglowLight,
    updateSnow(dt: number) {
      const attr = snowGeo.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < snowCount; i++) {
        let y = attr.getY(i) - dt * (1.2 + (i % 5) * 0.18);
        let x = attr.getX(i) + Math.sin(y * 0.6 + i) * dt * 0.25;
        if (y < 0) { y = 12; x = (Math.random() - 0.5) * 34; }
        attr.setXY(i, x, y);
      }
      attr.needsUpdate = true;
    },
  };
}
