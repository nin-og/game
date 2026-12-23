import * as THREE from 'three';
import { ShowroomMaterials } from './MaterialLibrary';

export function buildGarageArchitecture(scene: THREE.Scene, mats: ShowroomMaterials) {
  scene.background = new THREE.Color('#091322');
  scene.fog = new THREE.Fog('#0c182c', 26, 92);

  const W = 30, D = 26, H = 9.4;

  // Enormous dark polished charcoal concrete floor
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(W + 4, D + 6), mats.concreteFloor);
  floor.rotation.x = -Math.PI / 2;
  floor.position.z = 1.5;
  floor.receiveShadow = true;
  scene.add(floor);

  // Subtle brushed-aluminium floor inlay grid framing the turntable zone
  for (const offset of [-6.4, 6.4]) {
    const inlayZ = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.012, 14.5), mats.brushedAlu);
    inlayZ.position.set(offset, 0.008, -1.0);
    scene.add(inlayZ);
    const ledZ = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.016, 12.0), mats.ledIce);
    ledZ.position.set(offset * 1.15, 0.01, -1.0);
    scene.add(ledZ);
  }

  // Side walls (textured concrete lower + stone accent pilasters)
  for (const s of [-1, 1]) {
    const side = new THREE.Mesh(new THREE.BoxGeometry(0.6, H, D), mats.concreteWall);
    side.position.set(s * (W / 2), H / 2, -1);
    side.receiveShadow = true;
    scene.add(side);

    // Stone architectural band
    const band = new THREE.Mesh(new THREE.BoxGeometry(0.75, 2.4, D - 2), mats.stoneWall);
    band.position.set(s * (W / 2 - 0.12), 1.2, -1);
    band.receiveShadow = true;
    scene.add(band);

    // Recessed warm illuminated architectural vertical strips
    for (const z of [-8, -1.5, 5]) {
      const strip = new THREE.Mesh(new THREE.BoxGeometry(0.08, 6.2, 0.16), mats.ledAmber);
      strip.position.set(s * (W / 2 - 0.34), 4.6, z);
      scene.add(strip);
    }
  }

  // Large floor-to-ceiling panoramic glass back wall overlooking snowy mountains
  const backZ = -13.5;
  const curb = new THREE.Mesh(new THREE.BoxGeometry(W, 0.9, 0.65), mats.stoneWall);
  curb.position.set(0, 0.45, backZ);
  scene.add(curb);

  const header = new THREE.Mesh(new THREE.BoxGeometry(W, 1.15, 0.75), mats.steelDark);
  header.position.set(0, H - 0.575, backZ);
  scene.add(header);

  const glassPane = new THREE.Mesh(new THREE.PlaneGeometry(W - 1.2, H - 2.0), mats.glassPanoramic);
  glassPane.position.set(0, 4.65, backZ);
  scene.add(glassPane);

  // Heavy dark architectural steel mullions & brushed aluminium window trim
  for (let i = -3; i <= 3; i++) {
    const col = new THREE.Mesh(new THREE.BoxGeometry(0.36, H, 0.48), mats.steelDark);
    col.position.set(i * 4.4, H / 2, backZ);
    col.castShadow = true;
    scene.add(col);
  }
  const transom = new THREE.Mesh(new THREE.BoxGeometry(W - 0.8, 0.18, 0.32), mats.brushedAlu);
  transom.position.set(0, 6.2, backZ + 0.08);
  scene.add(transom);

  // Exposed industrial steel roof trusses & overhead skylight bays
  for (let z = -10.5; z <= 8.5; z += 4.75) {
    const mainBeam = new THREE.Mesh(new THREE.BoxGeometry(W, 0.48, 0.38), mats.steelDark);
    mainBeam.position.set(0, H - 0.28, z);
    scene.add(mainBeam);

    // Lower truss chord
    const subBeam = new THREE.Mesh(new THREE.BoxGeometry(W - 2, 0.16, 0.22), mats.brushedAlu);
    subBeam.position.set(0, H - 1.05, z);
    scene.add(subBeam);

    // Overhead linear softbox LED rig strips
    const rig = new THREE.Mesh(new THREE.BoxGeometry(11.5, 0.10, 0.34), mats.ledWhite);
    rig.position.set(0, H - 1.18, z);
    scene.add(rig);
  }

  // Dark ceiling deck with subtle central skylight recess
  const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(W + 2, D + 2), mats.steelDark);
  ceiling.rotation.x = Math.PI / 2;
  ceiling.position.set(0, H, -1);
  scene.add(ceiling);

  // Large roll-up garage bay door on right wall leading to test-drive area
  const bayDoor = new THREE.Mesh(new THREE.BoxGeometry(0.22, 4.8, 6.2), mats.steelDark);
  bayDoor.position.set(W / 2 - 0.32, 2.4, -7.2);
  scene.add(bayDoor);
  for (let y = 0.7; y < 4.7; y += 0.65) {
    const slat = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.06, 6.1), mats.brushedAlu);
    slat.position.set(W / 2 - 0.32, y, -7.2);
    scene.add(slat);
  }
}
