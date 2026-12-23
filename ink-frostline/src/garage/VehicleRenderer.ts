import * as THREE from 'three';
import { CustomizationState } from './VehicleCustomization';

export interface BuiltShowroomCar {
  group: THREE.Group;
  applyCustomization: (c: CustomizationState) => void;
  setLights: (headlightsOn: boolean, brakesOn: boolean) => void;
  spinWheels: (delta: number) => void;
}

const archCut = (sh: THREE.Shape, cx: number, cy: number, r: number) => sh.absarc(cx, cy, r, Math.PI, 0, true);

function makeExtrude(build: (sh: THREE.Shape) => void, width: number, bev: number, mat: THREE.Material, parent: THREE.Object3D) {
  const sh = new THREE.Shape();
  build(sh);
  const g = new THREE.ExtrudeGeometry(sh, {
    depth: Math.max(0.05, width - 2 * bev),
    bevelEnabled: bev > 0,
    bevelThickness: bev,
    bevelSize: bev,
    bevelSegments: 4,
    curveSegments: 18,
  });
  g.translate(0, 0, -(Math.max(0.05, width - 2 * bev)) / 2);
  const m = new THREE.Mesh(g, mat);
  m.castShadow = m.receiveShadow = true;
  parent.add(m);
  return m;
}

function addBox(w: number, h: number, d: number, mat: THREE.Material, x: number, y: number, z: number, parent: THREE.Object3D, rz = 0) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  m.rotation.z = rz;
  m.castShadow = m.receiveShadow = true;
  parent.add(m);
  return m;
}

function applyFinish(mat: THREE.MeshPhysicalMaterial, c: CustomizationState) {
  mat.color.set(c.color);
  if (c.finish === 'matte') {
    mat.metalness = 0.08; mat.roughness = 0.72; mat.clearcoat = 0.0; mat.iridescence = 0;
  } else if (c.finish === 'gloss') {
    mat.metalness = 0.18; mat.roughness = 0.14; mat.clearcoat = 1.0; mat.iridescence = 0;
  } else if (c.finish === 'pearl') {
    mat.metalness = 0.56; mat.roughness = 0.16; mat.clearcoat = 1.0; mat.iridescence = 0.9; mat.iridescenceIOR = 1.48;
  } else {
    mat.metalness = 0.74; mat.roughness = 0.19; mat.clearcoat = 1.0; mat.iridescence = 0.25;
  }
  mat.needsUpdate = true;
}

function makeWheelFinish(finish: CustomizationState['wheelFinish']) {
  if (finish === 'silver') return new THREE.MeshStandardMaterial({ color: '#d8e0ec', metalness: 0.92, roughness: 0.2 });
  if (finish === 'bronze') return new THREE.MeshStandardMaterial({ color: '#8a6240', metalness: 0.85, roughness: 0.28 });
  return new THREE.MeshStandardMaterial({ color: '#1b1f27', metalness: 0.72, roughness: 0.34 });
}

interface Archetype {
  bodyStyle: 'coupe' | 'suv' | 'hatch' | 'muscle' | 'hyper' | 'truck' | 'wagon' | 'sedan' | 'pickup';
  fAxle: number; rAxle: number; fRad: number; rRad: number; width: number;
  caliper: string; accent: string;
}

const ARCHETYPES: Archetype[] = [
  { bodyStyle: 'coupe',  fAxle: 1.38, rAxle: -1.34, fRad: 0.35, rRad: 0.36, width: 1.94, caliper: '#dc2626', accent: '#f8fafc' }, // 0 ARCTIC GT
  { bodyStyle: 'suv',    fAxle: 1.42, rAxle: -1.36, fRad: 0.45, rRad: 0.45, width: 1.98, caliper: '#d97706', accent: '#d4a373' }, // 1 POLAR RANGER
  { bodyStyle: 'hatch',  fAxle: 1.30, rAxle: -1.26, fRad: 0.34, rRad: 0.34, width: 1.88, caliper: '#2563eb', accent: '#f8fafc' }, // 2 BLIZZARD RS
  { bodyStyle: 'muscle', fAxle: 1.42, rAxle: -1.36, fRad: 0.36, rRad: 0.39, width: 2.02, caliper: '#ea580c', accent: '#111827' }, // 3 FROST HAMMER
  { bodyStyle: 'hyper',  fAxle: 1.40, rAxle: -1.36, fRad: 0.35, rRad: 0.38, width: 2.04, caliper: '#8b2cf5', accent: '#22d3ee' }, // 4 NEON VIPER
  { bodyStyle: 'truck',  fAxle: 1.48, rAxle: -1.42, fRad: 0.47, rRad: 0.47, width: 2.10, caliper: '#f59e0b', accent: '#f59e0b' }, // 5 IRON WOLF
  { bodyStyle: 'wagon',  fAxle: 1.36, rAxle: -1.32, fRad: 0.35, rRad: 0.35, width: 1.86, caliper: '#1f4d36', accent: '#1f4d36' }, // 6 SNOW RUNNER
  { bodyStyle: 'sedan',  fAxle: 1.40, rAxle: -1.36, fRad: 0.35, rRad: 0.35, width: 1.92, caliper: '#0284c7', accent: '#38bdf8' }, // 7 VOLT GT
  { bodyStyle: 'hyper',  fAxle: 1.40, rAxle: -1.36, fRad: 0.36, rRad: 0.39, width: 2.06, caliper: '#ef4444', accent: '#ef4444' }, // 8 SHADOW X
  { bodyStyle: 'pickup', fAxle: 1.48, rAxle: -1.40, fRad: 0.46, rRad: 0.46, width: 2.06, caliper: '#ef4444', accent: '#111827' }, // 9 AVALANCHE 4X4
];

export function buildShowroomVehicle(carId: number, initial: CustomizationState): BuiltShowroomCar {
  const arch = ARCHETYPES[carId % ARCHETYPES.length]!;
  const group = new THREE.Group();
  const bodyMat = new THREE.MeshPhysicalMaterial({ color: initial.color });
  applyFinish(bodyMat, initial);

  const trimMat = new THREE.MeshStandardMaterial({ color: '#14171f', roughness: 0.65, metalness: 0.22 });
  const glossMat = new THREE.MeshPhysicalMaterial({ color: '#0c0e14', roughness: 0.16, metalness: 0.3, clearcoat: 0.9 });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: '#0b1424', transparent: true, opacity: 0.68, roughness: 0.05, metalness: 0.18, clearcoat: 1.0, side: THREE.DoubleSide,
  });
  const stripeMat = new THREE.MeshStandardMaterial({ color: arch.accent, roughness: 0.35, metalness: 0.15 });
  const aluMat = new THREE.MeshStandardMaterial({ color: '#d4dce8', metalness: 0.92, roughness: 0.22 });
  const headMat = new THREE.MeshStandardMaterial({ color: '#f0f8ff', emissive: initial.headlightColor, emissiveIntensity: 2.4 });
  const tailMat = new THREE.MeshStandardMaterial({ color: '#dc2626', emissive: '#b91c1c', emissiveIntensity: 1.8 });
  const tireMat = new THREE.MeshStandardMaterial({ color: '#121318', roughness: 0.88, metalness: 0.05 });
  const rotorMat = new THREE.MeshStandardMaterial({ color: '#6b7280', metalness: 0.84, roughness: 0.32 });
  const calMat = new THREE.MeshStandardMaterial({ color: arch.caliper, metalness: 0.45, roughness: 0.28 });
  const rimMat = makeWheelFinish(initial.wheelFinish);

  const fA = arch.fAxle, rA = arch.rAxle, fR = arch.fRad, rR = arch.rRad, w = arch.width;
  const tall = arch.bodyStyle === 'suv' || arch.bodyStyle === 'truck' || arch.bodyStyle === 'pickup';
  const beltY = tall ? 1.12 : arch.bodyStyle === 'hyper' ? 0.72 : 0.86;
  const baseY = tall ? 0.38 : arch.bodyStyle === 'hyper' ? 0.18 : 0.24;
  const roofY = tall ? 1.84 : arch.bodyStyle === 'hyper' ? 1.12 : arch.bodyStyle === 'hatch' || arch.bodyStyle === 'wagon' ? 1.44 : 1.30;

  // 1. Main body extrusion with real circular wheel-arch cutouts
  makeExtrude(s => {
    const fAR = fR + 0.055, rAR = rR + 0.055;
    s.moveTo(-2.28, baseY + 0.04);
    s.lineTo(rA - rAR, baseY); archCut(s, rA, rR, rAR);
    s.lineTo(fA - fAR, baseY); archCut(s, fA, fR, fAR);
    s.lineTo(2.24, baseY);
    if (arch.bodyStyle === 'hyper') {
      s.quadraticCurveTo(2.40, 0.22, 2.34, 0.42);
      s.quadraticCurveTo(1.90, 0.68, 0.85, 0.74);
      s.lineTo(-1.35, 0.80);
      s.quadraticCurveTo(-2.25, 0.88, -2.32, 0.46);
    } else if (tall) {
      s.lineTo(2.36, 0.64); s.lineTo(2.30, 1.06);
      s.lineTo(0.86, 1.14); s.lineTo(-2.26, 1.14);
      s.lineTo(-2.34, 0.56);
    } else if (arch.bodyStyle === 'muscle') {
      s.lineTo(2.38, 0.42); s.lineTo(2.32, 0.76);
      s.quadraticCurveTo(1.65, 0.88, 0.68, 0.88);
      s.lineTo(-1.42, 0.92); s.quadraticCurveTo(-2.24, 0.90, -2.34, 0.62);
    } else {
      s.quadraticCurveTo(2.38, 0.38, 2.32, 0.62);
      s.quadraticCurveTo(1.92, 0.82, 0.82, beltY);
      s.lineTo(-1.55, beltY + 0.04);
      s.quadraticCurveTo(-2.24, beltY + 0.02, -2.30, 0.52);
    }
    s.closePath();
  }, w - 0.14, 0.08, bodyMat, group);

  // Underbody splitter / side skirts
  addBox(4.36, 0.06, w, trimMat, 0.0, baseY - 0.02, 0, group);

  // 2. Cabin / Greenhouse (distinct silhouettes per archetype!)
  const cabLen = arch.bodyStyle === 'wagon' ? 2.8 : arch.bodyStyle === 'hatch' ? 2.15 : arch.bodyStyle === 'suv' ? 2.6 : arch.bodyStyle === 'pickup' ? 1.55 : arch.bodyStyle === 'truck' ? 1.85 : 1.95;
  const cabX = arch.bodyStyle === 'pickup' ? 0.15 : arch.bodyStyle === 'wagon' ? -0.45 : arch.bodyStyle === 'hatch' ? -0.42 : arch.bodyStyle === 'suv' ? -0.40 : -0.22;
  makeExtrude(s => {
    const f = cabX + cabLen * 0.52, b = cabX - cabLen * 0.48;
    s.moveTo(b, beltY - 0.04);
    if (arch.bodyStyle === 'suv' || arch.bodyStyle === 'wagon' || arch.bodyStyle === 'truck' || arch.bodyStyle === 'pickup') {
      s.lineTo(b + 0.18, roofY); s.lineTo(f - 0.38, roofY); s.lineTo(f, beltY - 0.04);
    } else if (arch.bodyStyle === 'hyper') {
      s.quadraticCurveTo(cabX - 0.25, roofY + 0.08, cabX + 0.35, roofY);
      s.quadraticCurveTo(f - 0.18, beltY + 0.22, f + 0.15, beltY - 0.04);
    } else {
      s.lineTo(b + 0.45, roofY); s.lineTo(f - 0.42, roofY); s.lineTo(f, beltY - 0.04);
    }
    s.closePath();
  }, w - 0.38, 0.06, glassMat, group);

  // Roof cap panel
  if (arch.bodyStyle !== 'hyper') {
    addBox(cabLen * 0.62, 0.06, w - 0.46, arch.bodyStyle === 'muscle' ? trimMat : bodyMat, cabX - 0.06, roofY, 0, group);
  }

  // Visible interior seats & dashboard
  for (const s of [-1, 1]) {
    addBox(0.46, 0.10, 0.36, trimMat, cabX - 0.1, beltY - 0.16, s * 0.3, group);
    addBox(0.12, 0.44, 0.34, trimMat, cabX - 0.34, beltY + 0.08, s * 0.3, group, 0.22);
  }
  addBox(0.36, 0.18, w - 0.56, trimMat, cabX + 0.55, beltY + 0.02, 0, group);

  // 3. Unique signature details per vehicle!
  // Racing stripes group (controlled by Decal customization)
  const stripesGroup = new THREE.Group();
  for (const s of [-1, 1]) {
    addBox(1.55, 0.022, 0.18, stripeMat, 1.38, beltY + 0.04, s * 0.16, stripesGroup, arch.bodyStyle === 'hyper' ? -0.1 : -0.04);
  }
  group.add(stripesGroup);

  // Spoiler group (controlled by Body customization)
  const stockSpoiler = new THREE.Group();
  const gtWing = new THREE.Group();
  if (arch.bodyStyle === 'hatch' || arch.bodyStyle === 'wagon' || arch.bodyStyle === 'coupe' || arch.bodyStyle === 'muscle' || arch.bodyStyle === 'hyper') {
    addBox(0.26, 0.05, w - 0.14, arch.bodyStyle === 'muscle' ? trimMat : glossMat, -2.14, beltY + (arch.bodyStyle === 'hatch' || arch.bodyStyle === 'wagon' ? 0.56 : 0.28), 0, stockSpoiler, -0.14);
    for (const s of [-1, 1]) addBox(0.14, 0.28, 0.05, glossMat, -2.06, beltY + (arch.bodyStyle === 'hatch' || arch.bodyStyle === 'wagon' ? 0.44 : 0.16), s * 0.46, stockSpoiler);
  }
  addBox(0.36, 0.04, w + 0.08, glossMat, -2.16, beltY + 0.38, 0, gtWing, -0.16);
  for (const s of [-1, 1]) {
    addBox(0.18, 0.38, 0.04, glossMat, -2.06, beltY + 0.20, s * 0.52, gtWing);
    addBox(0.46, 0.20, 0.03, glossMat, -2.16, beltY + 0.38, s * (w / 2 + 0.04), gtWing);
  }
  group.add(stockSpoiler, gtWing);

  // Pickup bed, SUV spare tyre, roof rack & auxiliary lights, rally lamps & mud flaps
  if (arch.bodyStyle === 'pickup') {
    addBox(1.5, 0.08, w - 0.32, trimMat, -1.48, beltY - 0.04, 0, group);
    addBox(1.6, 0.06, 1.38, headMat, 0.72, roofY + 0.09, 0, group); // LED roof bar
  }
  if (arch.bodyStyle === 'suv' || arch.bodyStyle === 'truck') {
    const spare = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.24, 20), tireMat);
    spare.rotation.z = Math.PI / 2;
    spare.position.set(-2.36, beltY + 0.05, 0);
    group.add(spare);
    // Roof rack + 3/4 lights
    for (const s of [-1, 1]) addBox(2.0, 0.06, 0.06, trimMat, cabX - 0.1, roofY + 0.12, s * 0.62, group);
    for (let i = -1; i <= 1; i++) addBox(0.14, 0.12, 0.18, headMat, cabX + 0.78, roofY + 0.14, i * 0.36, group);
  }
  if (arch.bodyStyle === 'wagon') {
    for (const s of [-1, 1]) addBox(2.2, 0.06, 0.06, trimMat, cabX, roofY + 0.10, s * 0.56, group);
  }
  if (arch.bodyStyle === 'hatch') {
    for (const z of [-0.42, -0.14, 0.14, 0.42]) {
      const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.1, 14), headMat);
      lamp.rotation.z = Math.PI / 2;
      lamp.position.set(2.38, 0.56, z);
      group.add(lamp);
    }
  }

  // Headlights, Taillights, Exhausts & Side Mirrors
  for (const s of [-1, 1]) {
    addBox(0.12, 0.08, 0.42, headMat, 2.34, tall ? 0.92 : arch.bodyStyle === 'hyper' ? 0.46 : 0.64, s * (w * 0.32), group);
    addBox(0.16, 0.08, 0.16, glossMat, 0.52, beltY + 0.06, s * (w / 2 + 0.06), group);
    addBox(0.22, 0.06, 0.04, trimMat, -0.15, beltY - 0.12, s * (w / 2 - 0.02), group);
    // Exhaust tip
    const ex = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.22, 14), aluMat);
    ex.rotation.z = Math.PI / 2;
    ex.position.set(-2.32, baseY + 0.08, s * 0.58);
    group.add(ex);
  }
  addBox(0.08, 0.08, w - 0.24, tailMat, -2.35, tall ? 0.94 : 0.68, 0, group);
  addBox(0.10, 0.22, 1.12, glossMat, 2.34, tall ? 0.88 : 0.48, 0, group);

  // 4. Hollow TorusGeometry Tires + Rotors + Painted Calipers + Swappable Spokes
  const spinGroups: THREE.Group[] = [];
  const spokeGroups: THREE.Group[] = [];
  for (const [wx, r, isFront] of [[rA, rR, false], [fA, fR, true]] as const) {
    const ww = tall ? 0.34 : isFront ? 0.28 : 0.33;
    for (const s of [-1, 1]) {
      const steer = new THREE.Group();
      steer.position.set(wx, r, s * (w / 2 - 0.04));
      group.add(steer);

      const rotor = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.62, r * 0.62, 0.036, 24), rotorMat);
      rotor.rotation.x = Math.PI / 2;
      rotor.position.z = s * (ww / 2 - 0.09);
      steer.add(rotor);

      const cal = addBox(0.11, 0.21, 0.075, calMat, isFront ? -r * 0.44 : r * 0.44, 0.02, s * (ww / 2 - 0.065), steer, isFront ? 0.2 : -0.2);
      void cal;

      const spin = new THREE.Group();
      steer.add(spin);
      const tubeR = r * (tall ? 0.26 : 0.17);
      const tire = new THREE.Mesh(new THREE.TorusGeometry(r - tubeR, tubeR, 14, 30), tireMat);
      tire.scale.z = ww / (tubeR * 2);
      tire.castShadow = true;
      spin.add(tire);

      const lip = new THREE.Mesh(new THREE.TorusGeometry(r * 0.71, 0.017, 8, 28), aluMat);
      lip.position.z = s * (ww / 2 + 0.002);
      spin.add(lip);

      const spokes = new THREE.Group();
      spin.add(spokes);
      spokeGroups.push(spokes);
      const count = 10;
      for (let i = 0; i < count; i++) {
        const a = (i / count) * Math.PI * 2;
        const sp = addBox(r * 0.64, 0.034, 0.02, rimMat, Math.cos(a) * r * 0.36, Math.sin(a) * r * 0.36, s * (ww / 2 - 0.018), spokes);
        sp.rotation.z = a;
      }
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.064, 0.04, 10), calMat);
      cap.rotation.x = Math.PI / 2;
      cap.position.z = s * (ww / 2 - 0.006);
      spin.add(cap);
      spinGroups.push(spin);
    }
  }

  // Slight elevation so tires rest flush on top of turntable deck (y = 0.26)
  group.traverse(o => { if (o instanceof THREE.Mesh) o.castShadow = o.receiveShadow = true; });

  const applyCustomization = (c: CustomizationState) => {
    applyFinish(bodyMat, c);
    headMat.emissive.set(c.headlightColor);
    const wf = makeWheelFinish(c.wheelFinish);
    rimMat.color.copy(wf.color);
    rimMat.metalness = wf.metalness;
    rimMat.roughness = wf.roughness;
    rimMat.needsUpdate = true;
    stripesGroup.visible = c.decal !== 'none';
    stockSpoiler.visible = c.spoiler === 'stock';
    gtWing.visible = c.spoiler === 'gtwing';
    for (const sg of spokeGroups) {
      sg.children.forEach((child, i) => {
        if (child instanceof THREE.Mesh) {
          const baseAng = (i / sg.children.length) * Math.PI * 2;
          child.visible = c.wheelStyle === 'fivespoke' ? i % 2 === 0 : true;
          child.rotation.z = c.wheelStyle === 'turbine' ? baseAng + 0.36 : baseAng;
        }
      });
    }
  };
  applyCustomization(initial);

  return {
    group,
    applyCustomization,
    setLights(headlightsOn: boolean, brakesOn: boolean) {
      headMat.emissiveIntensity = headlightsOn ? 2.4 : 0.08;
      tailMat.emissiveIntensity = brakesOn ? 4.2 : 1.75;
    },
    spinWheels(delta: number) {
      for (const sp of spinGroups) sp.rotation.z -= delta;
    },
  };
}
