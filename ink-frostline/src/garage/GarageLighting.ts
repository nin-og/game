import * as THREE from 'three';

export interface GarageLightRig {
  presentationLights: THREE.Light[];
  setPresentationDim: (factor: number) => void;
  dispose: () => void;
}

export function setupGarageLighting(scene: THREE.Scene, renderer: THREE.WebGLRenderer): GarageLightRig {
  // High-contrast studio + alpine winter PMREM softbox reflections
  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color('#091322');
  const sb = (w: number, h: number, color: string, x: number, y: number, z: number, rx = 0, ry = 0) => {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide })
    );
    m.position.set(x, y, z);
    m.rotation.set(rx, ry, 0);
    envScene.add(m);
  };
  sb(20, 3.2, '#f5f9ff', 0, 9.6, 0, Math.PI / 2, 0);        // overhead main softbox
  sb(16, 1.4, '#ffd79e', 0, 5.8, 10.5, 0.35, 0);            // warm amber front reflection strip
  sb(24, 6.5, '#6cb2ff', 0, 4.2, -12.0, 0, 0);              // panoramic cold alpine window
  sb(4.0, 12, '#fff0dc', 12.0, 3.8, 0, 0, Math.PI / 2);     // warm right bounce
  sb(4.0, 12, '#5ca8ff', -12.0, 3.8, 0, 0, Math.PI / 2);    // cool left rim reflection

  const pmrem = new THREE.PMREMGenerator(renderer);
  const envRT = pmrem.fromScene(envScene, 0.035);
  scene.environment = envRT.texture;
  pmrem.dispose();

  // Base ambient / alpine moonlight
  const hemi = new THREE.HemisphereLight('#bfd9ff', '#2a221b', 0.95);
  const moonDir = new THREE.DirectionalLight('#7dbaff', 1.1);
  moonDir.position.set(-14, 14, -26);

  // Vehicle hero key light (optimized 1024 shadow map for smooth FPS)
  const key = new THREE.DirectionalLight('#fff3e0', 2.45);
  key.position.set(6.5, 9.2, 7.2);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  Object.assign(key.shadow.camera, { left: -7, right: 7, top: 7, bottom: -7, near: 1, far: 26 });
  key.shadow.bias = -0.0005;
  key.shadow.normalBias = 0.03;
  key.shadow.radius = 2.6;

  // Cool alpine rim separation light from panoramic window side
  const rim = new THREE.DirectionalLight('#8cc8ff', 1.55);
  rim.position.set(-4.2, 4.4, -8.5);

  // Soft neutral front-side fill so lower bodywork & wheels stay richly lit
  const fill = new THREE.DirectionalLight('#e8f1ff', 1.2);
  fill.position.set(-6.5, 3.2, 6.2);

  // Overhead soft showroom spotlight
  const heroSpot = new THREE.SpotLight('#fff6e8', 36, 22, 0.68, 0.78, 1.25);
  heroSpot.position.set(0, 7.8, 1.2);
  heroSpot.target.position.set(0, 0.5, 0);

  // Single warm architectural bounce light
  const warmAccent = new THREE.PointLight('#ffc078', 14, 24, 1.6);
  warmAccent.position.set(0, 5.6, 4.2);

  scene.add(hemi, moonDir, key, rim, fill, heroSpot, heroSpot.target, warmAccent);

  const presentationLights: THREE.Light[] = [key, heroSpot, rim, fill];
  const baseIntensities = presentationLights.map(l => l.intensity);

  return {
    presentationLights,
    setPresentationDim(factor: number) {
      presentationLights.forEach((l, i) => { l.intensity = baseIntensities[i]! * factor; });
    },
    dispose: () => envRT.dispose(),
  };
}
