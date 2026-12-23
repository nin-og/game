import * as THREE from 'three';
import { ShowroomMaterials } from './MaterialLibrary';

export function buildWinterLandscape(scene: THREE.Scene, mats: ShowroomMaterials) {
  const land = new THREE.Group();
  scene.add(land);

  // Rolling snow-covered foreground terrain behind panoramic glass (optimized segments)
  const groundGeo = new THREE.PlaneGeometry(140, 96, 24, 18);
  groundGeo.rotateX(-Math.PI / 2);
  const pos = groundGeo.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    const hill = Math.sin(x * 0.08) * Math.cos(z * 0.09) * 1.8 + Math.max(0, (-z - 12) * 0.08);
    pos.setY(i, hill - 0.55);
  }
  groundGeo.computeVertexNormals();
  const ground = new THREE.Mesh(groundGeo, mats.snowGround);
  ground.position.set(0, 0, -52);
  ground.receiveShadow = true;
  land.add(ground);

  // Frozen alpine lake in the midground valley
  const lake = new THREE.Mesh(new THREE.CircleGeometry(11.5, 40), mats.lakeIce);
  lake.rotation.x = -Math.PI / 2;
  lake.scale.set(1.6, 0.72, 1);
  lake.position.set(-10, -0.35, -34);
  land.add(lake);

  // Winding snowy mountain access road + warm streetlamps + guardrail posts
  const roadCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-26, -0.22, -26),
    new THREE.Vector3(-8, -0.22, -21),
    new THREE.Vector3(8, -0.22, -24),
    new THREE.Vector3(24, -0.18, -32),
  ]);
  const roadPts = roadCurve.getPoints(36);
  for (let i = 0; i < roadPts.length - 1; i++) {
    const a = roadPts[i]!, b = roadPts[i + 1]!;
    const seg = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.14, a.distanceTo(b) + 0.4), mats.roadSnow);
    seg.position.copy(a).lerp(b, 0.5);
    seg.lookAt(b);
    land.add(seg);
  }

  // Outdoor warm streetlamps along the access road (emissive heads, zero extra PointLight passes)
  for (const t of [0.18, 0.42, 0.66, 0.88]) {
    const p = roadCurve.getPoint(t);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.11, 4.4, 6), mats.steelDark);
    pole.position.set(p.x, p.y + 2.2, p.z + 2.2);
    const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.16, 0.28), mats.ledAmber);
    lamp.position.set(p.x, p.y + 4.35, p.z + 1.9);
    land.add(pole, lamp);
  }

  // Multi-layered rocky snow-covered mountains (distant atmospheric + midground ridges)
  const distantRock = new THREE.MeshStandardMaterial({ color: '#1b283d', roughness: 0.96, metalness: 0.04 });
  const distantSnow = new THREE.MeshStandardMaterial({ color: '#9ab9dd', roughness: 0.88, metalness: 0.02 });
  const mountainSpecs: [number, number, number, number, boolean][] = [
    [-36, -64, 18, 30, true], [-16, -72, 22, 36, true], [8, -68, 20, 34, true],
    [32, -62, 19, 28, true], [-22, -46, 13, 19, false], [-2, -48, 15, 22, false],
    [18, -45, 14, 18, false],
  ];
  for (const [mx, mz, r, h, far] of mountainSpecs) {
    const geo = new THREE.ConeGeometry(r, h, 9, 3);
    const gp = geo.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < gp.count; i++) {
      const y = gp.getY(i);
      if (y < h * 0.45) {
        const noise = 0.82 + Math.sin(gp.getX(i) * 0.4 + mx) * 0.16 + Math.cos(gp.getZ(i) * 0.35 + mz) * 0.14;
        gp.setX(i, gp.getX(i) * noise);
        gp.setZ(i, gp.getZ(i) * noise);
      }
    }
    geo.computeVertexNormals();
    const peak = new THREE.Mesh(geo, far ? distantRock : mats.snowRock);
    peak.position.set(mx, h * 0.42 - 2.0, mz);
    land.add(peak);

    const cap = new THREE.Mesh(new THREE.ConeGeometry(r * 0.56, h * 0.46, 8), far ? distantSnow : mats.snowGround);
    cap.position.set(mx, h * 0.68 - 2.0, mz);
    cap.rotation.y = mx * 0.13;
    land.add(cap);
  }

  // Two distant cozy wooden alpine cabins with glowing warm windows
  const cabinWood = new THREE.MeshStandardMaterial({ color: '#463326', roughness: 0.9 });
  for (const [cx, cz, ry] of [[14, -29, -0.45], [-18, -28, 0.38]] as const) {
    const cab = new THREE.Group();
    cab.position.set(cx, -0.1, cz);
    cab.rotation.y = ry;
    const base = new THREE.Mesh(new THREE.BoxGeometry(4.2, 2.3, 3.2), cabinWood);
    base.position.y = 1.15;
    const roof = new THREE.Mesh(new THREE.ConeGeometry(3.5, 1.8, 4), mats.snowGround);
    roof.rotation.y = Math.PI / 4;
    roof.position.y = 3.1;
    const win = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.9, 0.12), mats.ledAmber);
    win.position.set(0, 1.25, 1.62);
    cab.add(base, roof, win);
    land.add(cab);
  }

  // Snow-dusted boulders around the hillside
  for (let i = 0; i < 16; i++) {
    const b = new THREE.Mesh(new THREE.DodecahedronGeometry(0.65 + (i % 4) * 0.35, 1), mats.snowRock);
    b.position.set(-22 + (i * 3.1) % 44, -0.1, -17.5 - (i % 5) * 3.2);
    b.scale.set(1.2, 0.72, 1.0);
    b.rotation.set(i, i * 0.7, 0);
    land.add(b);
  }
}
