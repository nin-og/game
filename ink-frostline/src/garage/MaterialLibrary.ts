import * as THREE from 'three';

export interface ShowroomMaterials {
  concreteFloor: THREE.MeshPhysicalMaterial;
  concreteWall: THREE.MeshStandardMaterial;
  stoneWall: THREE.MeshStandardMaterial;
  steelDark: THREE.MeshStandardMaterial;
  brushedAlu: THREE.MeshStandardMaterial;
  glassPanoramic: THREE.MeshPhysicalMaterial;
  glassPartition: THREE.MeshPhysicalMaterial;
  snowGround: THREE.MeshStandardMaterial;
  snowRock: THREE.MeshStandardMaterial;
  pineNeedle: THREE.MeshStandardMaterial;
  pineSnow: THREE.MeshStandardMaterial;
  bark: THREE.MeshStandardMaterial;
  ledWhite: THREE.MeshStandardMaterial;
  ledAmber: THREE.MeshStandardMaterial;
  ledIce: THREE.MeshStandardMaterial;
  roadSnow: THREE.MeshStandardMaterial;
  lakeIce: THREE.MeshPhysicalMaterial;
  dispose: () => void;
}

function makeCanvas(w: number, h: number, draw: (g: CanvasRenderingContext2D, w: number, h: number) => void, srgb = true): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d')!;
  draw(g, w, h);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function createMaterialLibrary(): ShowroomMaterials {
  const textures: THREE.Texture[] = [];
  const track = (t: THREE.CanvasTexture, rx = 1, ry = 1) => {
    t.repeat.set(rx, ry);
    textures.push(t);
    return t;
  };

  // Dark polished charcoal concrete with subtle roughness variation, scratches & wet patches
  const floorColor = track(makeCanvas(512, 512, (g, w, h) => {
    g.fillStyle = '#1b2029';
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 900; i++) {
      const x = Math.random() * w, y = Math.random() * h, r = 6 + Math.random() * 26;
      const v = 22 + Math.floor(Math.random() * 18);
      g.fillStyle = `rgba(${v},${v + 4},${v + 10},0.12)`;
      g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
    }
    // Fine concrete expansion joints
    g.strokeStyle = 'rgba(8,10,15,0.6)'; g.lineWidth = 2;
    g.strokeRect(1, 1, w - 2, h - 2);
    g.beginPath(); g.moveTo(w / 2, 0); g.lineTo(w / 2, h); g.moveTo(0, h / 2); g.lineTo(w, h / 2); g.stroke();
    // Subtle micro scratches
    g.strokeStyle = 'rgba(130,150,180,0.06)'; g.lineWidth = 1;
    for (let i = 0; i < 140; i++) {
      const x = Math.random() * w, y = Math.random() * h, a = Math.random() * Math.PI * 2, l = 12 + Math.random() * 48;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
    }
  }), 7, 7);

  const floorRough = track(makeCanvas(512, 512, (g, w, h) => {
    g.fillStyle = '#686868';
    g.fillRect(0, 0, w, h);
    // Slightly glossy wet patches near bay doors & turntable
    for (let i = 0; i < 45; i++) {
      const x = Math.random() * w, y = Math.random() * h, r = 20 + Math.random() * 55;
      const grad = g.createRadialGradient(x, y, 4, x, y, r);
      grad.addColorStop(0, 'rgba(35,35,35,0.45)');
      grad.addColorStop(1, 'rgba(110,110,110,0)');
      g.fillStyle = grad;
      g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
    }
    for (let i = 0; i < 1200; i++) {
      const v = 70 + Math.floor(Math.random() * 90);
      g.fillStyle = `rgba(${v},${v},${v},0.12)`;
      g.fillRect(Math.random() * w, Math.random() * h, 4, 4);
    }
  }, false), 7, 7);

  // Brushed aluminium directional map
  const brushTex = track(makeCanvas(256, 256, (g, w, h) => {
    g.fillStyle = '#a8b3c2';
    g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y++) {
      const v = 148 + Math.floor(Math.random() * 44);
      g.fillStyle = `rgba(${v},${v + 5},${v + 12},0.35)`;
      g.fillRect(0, y, w, 1);
    }
  }), 2, 2);

  // Granular snow texture & bump map
  const snowColor = track(makeCanvas(256, 256, (g, w, h) => {
    g.fillStyle = '#d8e6f6';
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 1800; i++) {
      const v = 205 + Math.floor(Math.random() * 48);
      g.fillStyle = `rgba(${v - 10},${v},${Math.min(255, v + 12)},0.26)`;
      g.fillRect(Math.random() * w, Math.random() * h, 3, 3);
    }
  }), 10, 10);

  const snowBump = track(makeCanvas(256, 256, (g, w, h) => {
    g.fillStyle = '#808080';
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 1400; i++) {
      const v = 90 + Math.floor(Math.random() * 80);
      g.fillStyle = `rgba(${v},${v},${v},0.3)`;
      g.beginPath(); g.arc(Math.random() * w, Math.random() * h, 2 + Math.random() * 5, 0, Math.PI * 2); g.fill();
    }
  }, false), 10, 10);

  // Textured concrete wall
  const wallTex = track(makeCanvas(256, 256, (g, w, h) => {
    g.fillStyle = '#1f2530';
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 600; i++) {
      const v = 28 + Math.floor(Math.random() * 20);
      g.fillStyle = `rgba(${v},${v + 4},${v + 9},0.2)`;
      g.fillRect(Math.random() * w, Math.random() * h, 8, 8);
    }
    g.strokeStyle = 'rgba(10,12,18,0.5)'; g.lineWidth = 2;
    g.strokeRect(0, 0, w, h);
  }), 4, 2);

  // Layered stone wall
  const stoneTex = track(makeCanvas(256, 256, (g, w, h) => {
    g.fillStyle = '#262b36';
    g.fillRect(0, 0, w, h);
    for (let row = 0; row < 8; row++) {
      const y = row * 32;
      const off = (row % 2) * 32;
      for (let col = -1; col < 5; col++) {
        const v = 38 + Math.floor(Math.random() * 22);
        g.fillStyle = `rgb(${v},${v + 4},${v + 10})`;
        g.fillRect(col * 64 + off + 2, y + 2, 60, 28);
      }
    }
  }), 5, 2);

  const concreteFloor = new THREE.MeshPhysicalMaterial({
    map: floorColor, roughnessMap: floorRough, metalness: 0.16, roughness: 0.58,
    clearcoat: 0.2, clearcoatRoughness: 0.42, envMapIntensity: 0.55,
  });
  const concreteWall = new THREE.MeshStandardMaterial({ map: wallTex, roughness: 0.78, metalness: 0.18 });
  const stoneWall = new THREE.MeshStandardMaterial({ map: stoneTex, roughness: 0.86, metalness: 0.12 });
  const steelDark = new THREE.MeshStandardMaterial({ color: '#171c26', metalness: 0.76, roughness: 0.38 });
  const brushedAlu = new THREE.MeshStandardMaterial({ map: brushTex, color: '#bcc6d4', metalness: 0.88, roughness: 0.26 });
  const glassPanoramic = new THREE.MeshPhysicalMaterial({
    color: '#9fd0ff', transparent: true, opacity: 0.11, roughness: 0.06, metalness: 0.18,
    clearcoat: 1.0, side: THREE.DoubleSide, depthWrite: false,
  });
  const glassPartition = new THREE.MeshPhysicalMaterial({
    color: '#8cc5ff', transparent: true, opacity: 0.18, roughness: 0.08, metalness: 0.15,
    clearcoat: 0.9, side: THREE.DoubleSide, depthWrite: false,
  });
  const snowGround = new THREE.MeshStandardMaterial({
    map: snowColor, bumpMap: snowBump, bumpScale: 0.08, color: '#dceaf8', roughness: 0.88, metalness: 0.02,
  });
  const snowRock = new THREE.MeshStandardMaterial({ color: '#2b394e', roughness: 0.92, metalness: 0.06 });
  const pineNeedle = new THREE.MeshStandardMaterial({ color: '#19352f', roughness: 0.9, metalness: 0.02, side: THREE.DoubleSide });
  const pineSnow = new THREE.MeshStandardMaterial({ color: '#d7e6f7', roughness: 0.86, metalness: 0.02, side: THREE.DoubleSide });
  const bark = new THREE.MeshStandardMaterial({ color: '#3b2c22', roughness: 0.96, metalness: 0.0 });
  const ledWhite = new THREE.MeshStandardMaterial({ color: '#f0f8ff', emissive: '#e0f2ff', emissiveIntensity: 2.0 });
  const ledAmber = new THREE.MeshStandardMaterial({ color: '#ffe0b2', emissive: '#ffaa44', emissiveIntensity: 1.8 });
  const ledIce = new THREE.MeshStandardMaterial({ color: '#bae6fd', emissive: '#38bdf8', emissiveIntensity: 1.8 });
  const roadSnow = new THREE.MeshStandardMaterial({ color: '#1d2430', roughness: 0.72, metalness: 0.08 });
  const lakeIce = new THREE.MeshPhysicalMaterial({
    color: '#6ca4cc', roughness: 0.14, metalness: 0.35, clearcoat: 0.95, clearcoatRoughness: 0.1,
  });

  return {
    concreteFloor, concreteWall, stoneWall, steelDark, brushedAlu,
    glassPanoramic, glassPartition, snowGround, snowRock, pineNeedle,
    pineSnow, bark, ledWhite, ledAmber, ledIce, roadSnow, lakeIce,
    dispose: () => textures.forEach(t => t.dispose()),
  };
}
