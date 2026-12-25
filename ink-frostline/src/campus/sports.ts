// Courts and the fittings shared with the playing fields.
import * as THREE from 'three';
import { box, canvasTex, cyl, M, mesh } from './kit';
import { fbm, PALETTE } from '../materials';

/** A painted court surface: crisp colour and lines with fine grit, and snow lying only round the edges. */
const surface = (w: number, d: number, draw: (g: CanvasRenderingContext2D, k: number) => void) => {
  const k = 1024 / Math.max(w, d);
  const map = canvasTex(Math.round(w * k), Math.round(d * k), (g, cw, ch) => {
    draw(g, k);
    g.setTransform(1, 0, 0, 1, 0, 0);
    const img = g.getImageData(0, 0, cw, ch), a = img.data;
    for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) {
      const i = (y * cw + x) * 4;
      if (!a[i + 3]) continue;
      const grit = (Math.random() - 0.5) * 22 + (fbm(x / k / 9, y / k / 9, 8, 4, 17) - 0.5) * 30;
      const edge = Math.min(x, y, cw - x, ch - y) / k; // metres in from the fence
      const snow = Math.max(0, Math.min(1, (1.3 - edge + (fbm(x / k / 6, y / k / 6, 8, 4, 52) - 0.5) * 3) * 1.6));
      for (let c = 0; c < 3; c++) a[i + c] = (a[i + c]! + grit) * (1 - snow) + [228, 235, 245][c]! * snow;
    }
    g.putImageData(img, 0, 0);
  }, false);
  map.anisotropy = 8;
  const normalMap = PALETTE.PAVING.normalMap!.clone();
  normalMap.repeat.set(w / 3, d / 3);
  const roughnessMap = PALETTE.ROAD.roughnessMap!.clone();
  roughnessMap.repeat.set(w / 5, d / 5);
  return new THREE.MeshStandardMaterial({ map, normalMap, normalScale: new THREE.Vector2(0.16, 0.16),
    roughnessMap, roughness: 0.96, envMapIntensity: 0.3 });
};
/** Diamond wire mesh, shared by every fence panel. */
let wire: THREE.MeshStandardMaterial | null = null;
const chainLink = () => {
  if (wire) return wire;
  const map = canvasTex(64, 64, g => {
    g.clearRect(0, 0, 64, 64);
    g.strokeStyle = '#59636b'; g.lineWidth = 3;
    g.beginPath(); g.moveTo(0, 0); g.lineTo(64, 64); g.moveTo(64, 0); g.lineTo(0, 64); g.stroke();
  });
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  return (wire = new THREE.MeshStandardMaterial({ map, alphaTest: 0.18, side: THREE.DoubleSide, roughness: 0.5, metalness: 0.4 }));
};
/** A straight run of fence between two points, posts every few metres. */
export function fence(p: THREE.Object3D, x0: number, z0: number, x1: number, z1: number) {
  const len = Math.hypot(x1 - x0, z1 - z0);
  if (len < 0.5) return;
  const geo = new THREE.PlaneGeometry(len, 3);
  const uv = geo.getAttribute('uv') as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * len / 0.35, uv.getY(i) * 3 / 0.35);
  const ry = -Math.atan2(z1 - z0, x1 - x0);
  mesh(p, geo, chainLink(), (x0 + x1) / 2, 1.6, (z0 + z1) / 2).rotation.y = ry;
  box(p, len, 0.08, 0.08, M.iron, (x0 + x1) / 2, 3.1, (z0 + z1) / 2).rotation.y = ry;
  box(p, len, 0.18, 0.22, M.slab, (x0 + x1) / 2, 0.09, (z0 + z1) / 2, ry);
  const n = Math.max(1, Math.round(len / 4));
  for (let i = 0; i <= n; i++) post(p, x0 + ((x1 - x0) * i) / n, z0 + ((z1 - z0) * i) / n, 3.2, M.iron);
}
const lay = (p: THREE.Object3D, w: number, d: number, mat: THREE.Material, y = 0.06) => {
  const m = mesh(p, new THREE.PlaneGeometry(w, d), mat, 0, y, 0);
  m.rotation.x = -Math.PI / 2;
  return m;
};
export const post = (p: THREE.Object3D, x: number, z: number, h: number, mat: THREE.Material = M.pole) => cyl(p, 0.09, 0.12, h, mat, x, h / 2, z, 6);
function net(p: THREE.Object3D, w: number, y: number, h: number) {
  for (const x of [-w / 2, w / 2]) post(p, x, 0, y + h / 2 + 0.1);
  box(p, w, 0.12, 0.06, M.frame, 0, y + h / 2, 0);
  const geo = new THREE.PlaneGeometry(w, h);
  const uv = geo.getAttribute('uv') as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w / 0.18, uv.getY(i) * h / 0.18);
  mesh(p, geo, chainLink(), 0, y, 0);
  box(p, w, 0.05, 0.05, M.frame, 0, y - h / 2, 0);
}

export type Obstacle = (x: number, z: number, width: number, depth: number, angle?: number) => void;

export function court(p: THREE.Object3D, kind: string, w: number, d: number, solid: Obstacle) {
  box(p, w + 0.85, 0.13, d + 0.85, PALETTE.PAVING, 0, -0.025, 0);
  const fill = { tennis: '#3f6e96', volleyball: '#d48452', basketball: '#47749a', badminton: '#4f8468' }[kind] ?? '#777';
  // playing area inside the apron, kept to real proportions
  const [pw, pd] = ({ tennis: [10.97, 23.77], volleyball: [9, 18], basketball: [15, 28], badminton: [6.1, 13.4] } as Record<string, [number, number]>)[kind]!;
  const double = kind === 'badminton' || kind === 'tennis';
  const lanes = double ? [-w / 4, w / 4] : [0];
  const cw = pw + 1.6, cd = pd + 2;
  lay(p, w, d, surface(w, d, (g, k) => {
    g.fillStyle = kind === 'volleyball' ? '#417f87' : kind === 'basketball' ? '#24425b' : '#29685d'; g.fillRect(0, 0, w * k, d * k);
    for (const offset of lanes) {
    g.save();
    g.translate((w / 2 + offset) * k, (d * k) / 2);
    g.fillStyle = fill; g.fillRect((-cw / 2) * k, (-cd / 2) * k, cw * k, cd * k);
    g.strokeStyle = '#f4f2ea'; g.lineWidth = 0.14 * k;
    const rect = (a: number, b: number) => g.strokeRect((-a / 2) * k, (-b / 2) * k, a * k, b * k);
    const line = (x1: number, y1: number, x2: number, y2: number) => { g.beginPath(); g.moveTo(x1 * k, y1 * k); g.lineTo(x2 * k, y2 * k); g.stroke(); };
    const inW = pw, inD = pd;
    rect(inW, inD); line(-inW / 2, 0, inW / 2, 0);
    if (kind === 'tennis') { line(-inW * 0.37, -inD / 2, -inW * 0.37, inD / 2); line(inW * 0.37, -inD / 2, inW * 0.37, inD / 2); for (const e of [-1, 1]) line(-inW * 0.37, e * inD * 0.27, inW * 0.37, e * inD * 0.27); line(0, -inD * 0.27, 0, inD * 0.27); }
    if (kind === 'volleyball') for (const e of [-1, 1]) line(-inW / 2, e * inD / 6, inW / 2, e * inD / 6);
    if (kind === 'badminton') { line(0, -inD / 2, 0, -inD * 0.15); line(0, inD * 0.15, 0, inD / 2); for (const e of [-1, 1]) line(-inW / 2, e * inD * 0.15, inW / 2, e * inD * 0.15); }
    if (kind === 'basketball') {
      g.beginPath(); g.arc(0, 0, inW * 0.13 * k, 0, 7); g.stroke();
      for (const e of [-1, 1]) {
        g.fillStyle = '#a4503a'; g.fillRect((-inW * 0.17) * k, (e > 0 ? inD / 2 - inD * 0.2 : -inD / 2) * k, inW * 0.34 * k, inD * 0.2 * k);
        g.strokeRect((-inW * 0.17) * k, (e > 0 ? inD / 2 - inD * 0.2 : -inD / 2) * k, inW * 0.34 * k, inD * 0.2 * k);
        g.beginPath(); g.arc(0, e * inD / 2 * k, inW * 0.43 * k, e > 0 ? Math.PI : 0, e > 0 ? Math.PI * 2 : Math.PI); g.stroke();
      }
    }
    g.restore();
    }
  }));
  for (const offset of lanes) {
    if (kind === 'basketball') continue;
    const rig = new THREE.Group();
    rig.position.x = offset;
    p.add(rig);
    const height = kind === 'tennis' ? 1.07 : kind === 'volleyball' ? 2.43 : 1.55;
    const drop = kind === 'badminton' ? 0.76 : 1;
    net(rig, cw * 0.95, height - drop / 2, drop);
    solid(offset, 0, cw * 0.95, 0.18);
  }

  if (kind === 'basketball') for (const e of [-1, 1]) {
    const z = e * (pd / 2 - 1.2);
    solid(0, z + e * 0.8, 0.3, 0.3);
    box(p, 0.14, 0.15, 0.8, M.iron, 0, 3.45, z + e * 0.4);
    post(p, 0, z + e * 0.8, 3.6, M.iron);
    box(p, 1.9, 1.15, 0.12, M.frame, 0, 3.5, z);
    const rim = mesh(p, new THREE.TorusGeometry(0.23, 0.025, 6, 16), M.redPost, 0, 3.05, z - e * 0.29);
    rim.rotation.x = Math.PI / 2;
    mesh(p, new THREE.CylinderGeometry(0.23, 0.16, 0.5, 12, 1, true), chainLink(), 0, 2.78, z - e * 0.29);
  }

  // The sliding gate retracts along the sideline, clear of the net.
  {
    const gate = -d * 0.25, half = 2.3;
    for (const e of [-1, 1]) solid(0, e * d / 2, w, 0.24);
    solid(-w / 2, 0, 0.24, d);
    fence(p, -w / 2, -d / 2, w / 2, -d / 2); fence(p, -w / 2, d / 2, w / 2, d / 2);
    fence(p, -w / 2, -d / 2, -w / 2, d / 2);
    for (const [a, b] of [[-d / 2, gate - half], [gate + half, d / 2]]) {
      fence(p, w / 2, a, w / 2, b);
      solid(w / 2, (a + b) / 2, 0.24, b - a);
    }
    for (const e of [-1, 1]) {
      box(p, 0.24, 3.35, 0.24, M.navy, w / 2, 1.675, gate + e * half);
      box(p, 0.26, 0.12, 0.26, M.lamp, w / 2, 3.35, gate + e * half);
    }
    box(p, 0.22, 0.2, half * 2, M.navy, w / 2, 3.23, gate);
    for (const h of [0.35, 2.9]) box(p, 0.1, 0.12, 4.6, M.navy, w / 2 + 0.18, h, gate + 4.6);
  }
}

export const floodlight = (p: THREE.Object3D, x: number, z: number) => {
  cyl(p, 0.16, 0.28, 14, M.pole, x, 7, z, 8);
  box(p, 2.2, 0.9, 0.4, M.iron, x, 14.2, z);
  for (const dx of [-0.7, 0, 0.7]) box(p, 0.5, 0.55, 0.12, M.lamp, x + dx, 14.2, z + (z < 0 ? 0.24 : -0.24));
};
