import * as THREE from 'three';
import { ShowroomMaterials } from './MaterialLibrary';

export function populateGarageEnvironment(scene: THREE.Scene, mats: ShowroomMaterials) {
  const redCabMat = new THREE.MeshStandardMaterial({ color: '#991b1b', metalness: 0.45, roughness: 0.38 });
  const tireMat = new THREE.MeshStandardMaterial({ color: '#111318', roughness: 0.88, metalness: 0.05 });

  // 1. Mechanic workstations & tool cabinets (far-left maintenance zone)
  for (const [cx, cz, ry] of [[-11.8, -8.5, 0.25], [-11.8, -4.5, 0], [11.6, -1.2, -Math.PI / 2]] as const) {
    const cab = new THREE.Group();
    cab.position.set(cx, 0, cz);
    cab.rotation.y = ry;
    const body = new THREE.Mesh(new THREE.BoxGeometry(2.4, 1.25, 0.82), redCabMat);
    body.position.y = 0.625;
    body.castShadow = body.receiveShadow = true;
    const top = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.08, 0.88), mats.brushedAlu);
    top.position.y = 1.28;
    // Drawer seam lines
    for (const dy of [0.35, 0.68, 0.98]) {
      const handle = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.04, 0.05), mats.brushedAlu);
      handle.position.set(0, dy, 0.42);
      cab.add(handle);
    }
    cab.add(body, top);
    scene.add(cab);
  }

  // 2. Performance tyre racks & wheel display stands (clean open back — removed black partition & lift)
  const rack = new THREE.Group();
  rack.position.set(11.4, 0, -10.8);
  rack.rotation.y = -0.35;
  for (const s of [-1, 1]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.12, 2.4, 0.8), mats.steelDark);
    leg.position.set(s * 1.8, 1.2, 0);
    rack.add(leg);
  }
  for (let i = 0; i < 4; i++) {
    const t = new THREE.Mesh(new THREE.TorusGeometry(0.4, 0.16, 10, 20), tireMat);
    t.position.set(-1.15 + i * 0.78, 1.65, 0);
    t.rotation.y = Math.PI / 2;
    t.castShadow = true;
    rack.add(t);
  }
  scene.add(rack);

  // 4. Wall-mounted telemetry display screen & racing poster frames
  const screenCanvas = document.createElement('canvas');
  screenCanvas.width = 512; screenCanvas.height = 256;
  const g = screenCanvas.getContext('2d')!;
  g.fillStyle = '#071120'; g.fillRect(0, 0, 512, 256);
  g.strokeStyle = '#38bdf8'; g.lineWidth = 4; g.strokeRect(8, 8, 496, 240);
  g.fillStyle = '#e0f2fe'; g.font = 'bold 42px Segoe UI, sans-serif'; g.fillText('FROSTLINE LAB', 36, 78);
  g.fillStyle = '#38bdf8'; g.font = '20px Segoe UI, sans-serif'; g.fillText('AERO • TELEMETRY • DYNO', 38, 114);
  for (let i = 0; i < 8; i++) {
    g.fillStyle = i > 5 ? '#f59e0b' : '#38bdf8';
    g.fillRect(38 + i * 54, 210 - (40 + i * 11), 34, 40 + i * 11);
  }
  const scrTex = new THREE.CanvasTexture(screenCanvas);
  scrTex.colorSpace = THREE.SRGBColorSpace;
  const screenMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(4.8, 2.4),
    new THREE.MeshStandardMaterial({ map: scrTex, emissiveMap: scrTex, emissive: '#ffffff', emissiveIntensity: 0.75, roughness: 0.2 })
  );
  screenMesh.position.set(14.6, 3.8, 2.2);
  screenMesh.rotation.y = -Math.PI / 2;
  scene.add(screenMesh);

  // Framed racing poster on left wall
  const poster = new THREE.Mesh(
    new THREE.BoxGeometry(0.08, 2.8, 4.2),
    new THREE.MeshStandardMaterial({ color: '#1b273b', roughness: 0.42, metalness: 0.22 })
  );
  poster.position.set(-14.6, 3.8, 2.4);
  scene.add(poster);
  const pGlow = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.14, 3.6), mats.ledIce);
  pGlow.position.set(-14.58, 2.65, 2.4);
  scene.add(pGlow);
}
