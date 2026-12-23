import * as THREE from 'three';

export interface ShowroomLights {
  environment: THREE.Texture;
  dispose: () => void;
}

export function setupShowroomLighting(scene: THREE.Scene, renderer: THREE.WebGLRenderer): ShowroomLights {
  // Procedural softbox PMREM environment (warm amber ceiling + cool alpine blue windows)
  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color('#0c1526');
  const addSoftbox = (w: number, h: number, color: string, x: number, y: number, z: number, rx = 0, ry = 0) => {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide })
    );
    m.position.set(x, y, z);
    m.rotation.set(rx, ry, 0);
    envScene.add(m);
  };
  addSoftbox(18, 2.8, '#eef6ff', 0, 9.2, 0, Math.PI / 2, 0);          // overhead cool-white strip
  addSoftbox(14, 1.5, '#ffcf8f', 0, 5.2, 9.2, 0.35, 0);               // warm amber front highlight
  addSoftbox(18, 5.0, '#72b6ff', 0, 4.0, -10.5, 0, 0);                // cool panoramic mountain window
  addSoftbox(3.5, 10, '#fff2df', 10.5, 3.8, 0, 0, Math.PI / 2);       // warm key reflection
  addSoftbox(3.5, 10, '#6db7ff', -10.5, 3.8, 0, 0, Math.PI / 2);      // cool alpine rim reflection

  const pmrem = new THREE.PMREMGenerator(renderer);
  const envRT = pmrem.fromScene(envScene, 0.04);
  scene.environment = envRT.texture;
  pmrem.dispose();

  // Balanced studio + alpine lighting
  const hemi = new THREE.HemisphereLight('#b5d5ff', '#2b241d', 0.92);

  const key = new THREE.DirectionalLight('#fff1db', 2.45);
  key.position.set(6.2, 9.4, 6.4);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  Object.assign(key.shadow.camera, { left: -7.5, right: 7.5, top: 7.5, bottom: -7.5, near: 1, far: 28 });
  key.shadow.bias = -0.0004;
  key.shadow.normalBias = 0.025;
  key.shadow.radius = 3.0;

  const coolWindow = new THREE.DirectionalLight('#7cc4ff', 1.45);
  coolWindow.position.set(-2.5, 4.8, -8.5);

  const warmAccentL = new THREE.PointLight('#ffb86c', 16, 18, 1.5);
  warmAccentL.position.set(-6.8, 5.4, 3.2);

  const warmAccentR = new THREE.PointLight('#ffb86c', 16, 18, 1.5);
  warmAccentR.position.set(6.8, 5.4, 3.2);

  const heroSpot = new THREE.SpotLight('#eef7ff', 42, 24, 0.65, 0.72, 1.2);
  heroSpot.position.set(0, 7.6, 1.2);
  heroSpot.target.position.set(0, 0.45, 0);

  scene.add(hemi, key, coolWindow, warmAccentL, warmAccentR, heroSpot, heroSpot.target);

  return {
    environment: envRT.texture,
    dispose: () => envRT.dispose(),
  };
}
