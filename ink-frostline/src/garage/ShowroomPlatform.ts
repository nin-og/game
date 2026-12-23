import * as THREE from 'three';
import { ShowroomMaterials } from './MaterialLibrary';

export interface PlatformHandle {
  turntable: THREE.Group;
  ringMat: THREE.MeshStandardMaterial;
  underglowLight: THREE.PointLight;
}

export function buildShowroomPlatform(scene: THREE.Scene, mats: ShowroomMaterials): PlatformHandle {
  // Embedded outer machined steel ring flush in concrete floor
  const outerBezel = new THREE.Mesh(
    new THREE.CylinderGeometry(4.15, 4.35, 0.14, 48),
    mats.steelDark
  );
  outerBezel.position.y = 0.07;
  outerBezel.receiveShadow = outerBezel.castShadow = true;
  scene.add(outerBezel);

  // Brushed aluminium chamfered perimeter collar
  const aluCollar = new THREE.Mesh(
    new THREE.TorusGeometry(4.06, 0.065, 14, 80),
    mats.brushedAlu
  );
  aluCollar.rotation.x = Math.PI / 2;
  aluCollar.position.y = 0.14;
  scene.add(aluCollar);

  // Recessed LED perimeter ring
  const ringMat = new THREE.MeshStandardMaterial({
    color: '#bae6fd', emissive: '#38bdf8', emissiveIntensity: 1.85, roughness: 0.2,
  });
  const ledRing = new THREE.Mesh(new THREE.TorusGeometry(3.92, 0.036, 12, 80), ringMat);
  ledRing.rotation.x = Math.PI / 2;
  ledRing.position.y = 0.185;
  scene.add(ledRing);

  // Small perimeter fasteners around the bezel
  const boltGeo = new THREE.CylinderGeometry(0.032, 0.032, 0.03, 6);
  const bolts = new THREE.InstancedMesh(boltGeo, mats.brushedAlu, 24);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    dummy.position.set(Math.sin(a) * 4.06, 0.195, Math.cos(a) * 4.06);
    dummy.rotation.set(0, a, 0);
    dummy.updateMatrix();
    bolts.setMatrixAt(i, dummy.matrix);
  }
  scene.add(bolts);

  // Central rotating engineered turntable deck
  const turntable = new THREE.Group();
  scene.add(turntable);

  const deck = new THREE.Mesh(
    new THREE.CylinderGeometry(3.78, 3.84, 0.12, 48),
    new THREE.MeshPhysicalMaterial({
      color: '#1f2532', metalness: 0.62, roughness: 0.26, clearcoat: 0.45, clearcoatRoughness: 0.22,
    })
  );
  deck.position.y = 0.19;
  deck.receiveShadow = deck.castShadow = true;
  turntable.add(deck);

  // Radial brushed aluminium seam inlays on rotating deck
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const seam = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.012, 3.55), mats.brushedAlu);
    seam.position.set(Math.sin(a) * 1.85, 0.255, Math.cos(a) * 1.85);
    seam.rotation.y = a;
    turntable.add(seam);
  }

  // Subtle concentric machined inner ring
  const innerRing = new THREE.Mesh(new THREE.TorusGeometry(2.35, 0.018, 8, 64), mats.brushedAlu);
  innerRing.rotation.x = Math.PI / 2;
  innerRing.position.y = 0.255;
  turntable.add(innerRing);

  // Soft underbody glow pool light
  const underglowLight = new THREE.PointLight('#38bdf8', 2.8, 6.2, 2);
  underglowLight.position.set(0, 0.36, 0);
  scene.add(underglowLight);

  return { turntable, ringMat, underglowLight };
}
