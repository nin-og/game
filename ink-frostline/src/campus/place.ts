// Places the campus's own building models (converted from their GLB files) and dresses them for winter:
// textured walls, snow-shingle roofs, lit windows and the snow already worked out by the converter.
import * as THREE from 'three';
import { fbm, PALETTE } from '../materials';
import { canvasTex, M, mesh } from './kit';
import { MODELS, UNIT } from './models';
import { LAYOUT } from './data';

/** Metres per model unit across the ground, matching the satellite image the layout was drawn on. */
const SPAN = 74;
/** The gate is enlarged a little so it reads at its real size from a car. */
const GROW: Record<string, number> = { MainGate: 1.3 };
/** The models are drawn tall; these bring storeys close to real height. */
const HEIGHT: Record<string, number> = { MainGate: 1, Roundabout: 1, Canteen: 0.42, PowerHouse: 0.5, PowerHouseAux: 0.5 };

/** Ground-plan outlines in model units, [x0, x1, z0, z1], used for collisions. */
const SOLID: Record<string, [number, number, number, number][]> = {
  AcademicBlock: [[-0.54, 0.53, -0.625, -0.30], [-0.54, 0.53, 0.30, 0.625], [0.2, 0.53, -0.31, 0.31], [0.53, 0.73, -0.25, 0.25]],
  AdminBlock: [[-0.567, 0.567, -0.224, 0.224], [-0.25, 0.25, 0.224, 0.25], [-0.15, 0.15, 0.25, 0.35]],
  Hostel_Bipasha: [[-0.4, 0.4, -0.4, 0.4], [-0.1, 0.1, 0.4, 0.48]],
  Canteen: [[-0.08, 0.11, -0.12, 0.16]],
  PowerHouse: [[-0.17, 0.17, -0.2, 0.25]],
  PowerHouseAux: [[-0.19, 0.19, -0.1, 0.1]],
  WaterSewage: [[-0.21, 0.21, -0.18, 0.18]],
  WaterSource: [[-0.14, 0.14, -0.1, 0.1]],
  MainGate: [[-0.195, 0.185, -0.048, 0.015], [-0.018, 0.018, -0.265, -0.065]],
  WalkwayBridge: [[0.165, 0.195, 0.015, 0.045], [-0.035, -0.005, -0.155, -0.125]],
};

/** Brick coursing multiplied over a wall's own colour. */
const coursing = canvasTex(256, 256, g => {
  g.fillStyle = '#f4f4f4'; g.fillRect(0, 0, 256, 256);
  for (let row = 0; row < 14; row++) for (let col = -1; col < 8; col++) {
    const x = (col + (row % 2) * 0.5) * 256 / 7, y = row * 256 / 14, k = 232 + Math.floor(fbm(col / 7, row / 14, 4, 3, 9) * 46 - 22);
    g.fillStyle = `rgb(${k},${k},${k})`; g.fillRect(x + 2, y + 2, 256 / 7 - 3, 256 / 14 - 3);
  }
});
// Recessed, divided lights. The atlas repeats in world metres across baked facades.
const panes = canvasTex(512, 512, (g, w, h) => {
  for (let j = 0; j < 2; j++) for (let i = 0; i < 4; i++) {
    const x = i * 128, y = j * 256;
    const tint = g.createLinearGradient(x, y, x + 30, y + 256);
    tint.addColorStop(0, '#182633');
    tint.addColorStop(0.55, '#62849a');
    tint.addColorStop(1, '#243648');
    g.fillStyle = tint; g.fillRect(x, y, 128, 256);
    g.fillStyle = '#122333'; g.fillRect(x, y, 6, 256); g.fillRect(x, y, 128, 9);
    g.fillRect(x, y + 61, 128, 4);
    g.fillStyle = '#adc1ce'; g.fillRect(x + 6, y, 2, 256);
  }
});
const interiors = canvasTex(512, 512, g => {
  g.fillStyle = '#000'; g.fillRect(0, 0, 512, 512);
  for (const [x, y] of [[0, 0], [128, 0], [384, 256]]) {
    const glow = g.createLinearGradient(0, y, 0, y + 256);
    glow.addColorStop(0, '#ffbf76'); glow.addColorStop(1, '#422414');
    g.fillStyle = glow; g.fillRect(x + 9, y + 66, 118, 188);
    for (let i = 0; i < 9; i++) g.fillRect(x + 9, y + 11 + i * 5, 118, 3);
  }
});
const glazing = new THREE.MeshPhysicalMaterial({ map: panes, emissiveMap: interiors, emissive: '#ffedcd',
  metalness: 0.46, roughness: 0.15, clearcoat: 1, envMapIntensity: 1.25, side: THREE.DoubleSide });
glazing.userData.tile = 4.2;
const cache = new Map<string, THREE.Material>();
function material(key: string): THREE.Material {
  if (key === 'snow') return M.snow;
  if (key === 'lit') return glazing;
  if (key === 'roofRed') return M.tile;
  if (key === 'roofGreen') return M.greenRoof;
  let m = cache.get(key);
  if (m) return m;
  const color = key.slice(key.indexOf(':') + 1);
  if (key === 'roofTeal') m = new THREE.MeshStandardMaterial({ color: '#2f9c9c', roughness: 0.45, metalness: 0.2 });
  else if (key.startsWith('wall:')) {
    m = new THREE.MeshStandardMaterial({ color, map: coursing, normalMap: PALETTE.BRICK_TAN.normalMap!, roughness: 0.9 });
    m.userData['tile'] = 3.6;
  } else m = new THREE.MeshStandardMaterial({ color, roughness: color < '#444444' ? 0.3 : 0.8, metalness: color < '#444444' ? 0.4 : 0 });
  cache.set(key, m);
  return m;
}

function decode(data: string) {
  const bytes = Uint8Array.from(atob(data), c => c.charCodeAt(0));
  return new Int16Array(bytes.buffer);
}

/** Where a layout item stands and how model units map to the world. `front` turns the model's +z face. */
export function frame(name: string) {
  const l = LAYOUT[name]!, model = l.model ?? name;
  const k = new THREE.Vector3(l.s[0], l.s[1] * (HEIGHT[model] ?? 0.6), l.s[2]).multiplyScalar(SPAN * (GROW[model] ?? 1));
  const c = Math.cos(l.ry), s = Math.sin(l.ry);
  /** A point given in model units, as metres east/south of the item's origin. */
  const offset = (x: number, z: number) => [x * k.x * c + z * k.z * s, -x * k.x * s + z * k.z * c] as const;
  return { l, model, k, offset };
}

/** Adds the model's surfaces to a group already standing at the item's position and turned by its angle. */
export function build(parent: THREE.Object3D, name: string) {
  const { model, k } = frame(name);
  for (const [key, data] of Object.entries(MODELS[model]!)) {
    const raw = decode(data), pos = new Float32Array(raw.length);
    for (let i = 0; i < raw.length; i += 3) {
      pos[i] = raw[i]! * UNIT * k.x; pos[i + 1] = raw[i + 1]! * UNIT * k.y; pos[i + 2] = raw[i + 2]! * UNIT * k.z;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
    g.computeVertexNormals();
    mesh(parent, g, material(key), 0, 0, 0);
  }
}

export const solids = (model: string) => SOLID[model] ?? [];
