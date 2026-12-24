// Farmland, Saloh Road, the seasonal stream and the neighbouring school, all outside the wall.
import * as THREE from 'three';
import { box, canvasTex, group, M, mesh, sign, slope } from './kit';
import { BOUNDARY, SALOH_ROAD, W, wx, wz, type Pt } from './data';
import { inside, nearestOnPath, roundCorners } from './geom';
import { PALETTE } from '../materials';
import { rand } from './nature';

function ribbon(p: THREE.Object3D, pts: Pt[], width: number, y: number, mat: THREE.Material) {
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  let run = 0;
  pts.forEach((q, i) => {
    const a = pts[i - 1] ?? q, b = pts[i + 1] ?? q, l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const nx = -(b[1] - a[1]) / l, nz = (b[0] - a[0]) / l;
    if (i) run += Math.hypot(q[0] - a[0], q[1] - a[1]);
    pos.push(q[0] - nx * width / 2, y, q[1] - nz * width / 2, q[0] + nx * width / 2, y, q[1] + nz * width / 2);
    uv.push(0, run / 152, 1, run / 152); // the road texture repeats 20 times per unit
    if (i) { const k = i * 2; idx.push(k - 2, k - 1, k, k - 1, k + 1, k); }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return mesh(p, g, mat, 0, 0, 0);
}
const field = (base: string, row: string) => new THREE.MeshStandardMaterial({
  roughness: 1,
  map: canvasTex(256, 256, g => {
    g.fillStyle = base; g.fillRect(0, 0, 256, 256);
    g.fillStyle = row; for (let y = 0; y < 256; y += 16) g.fillRect(0, y, 256, 5);
    for (let i = 0; i < 2600; i++) { g.fillStyle = `rgba(${rand() < 0.3 ? '110,100,80' : '255,255,255'},.28)`; g.fillRect(rand() * 256, rand() * 256, 2, 2); }
  }),
});

export function surroundings(p: THREE.Object3D) {
  const wall = BOUNDARY.map(W), saloh = roundCorners(SALOH_ROAD.map(W), 40);
  const stream = roundCorners(([[-250, 95], [60, 5], [500, -45], [1150, -25], [2150, -45]] as Pt[]).map(W), 60);
  // snowed-over farmland: the furrows still show
  const fields = [field('#dbe2ee', '#b9bcc4'), field('#e4eaf3', '#c3c9d4'), field('#d3dbe8', '#aaa89f'), field('#e8edf5', '#cdd4e0')];
  // the far fields frame the campus ground rather than lying under it, where the cricket hollow would show them
  const far = field('#dde4ef', '#d3dae6');
  for (const [x, z, w, d] of [[0, -750, 3200, 704], [0, 750, 3200, 704], [-1200, 0, 802, 798], [1200, 0, 802, 798]] as const) {
    mesh(p, new THREE.PlaneGeometry(w, d), far, x, -0.25, z).rotation.x = -Math.PI / 2;
  }
  for (let gx = -760; gx < 760; gx += 46) for (let gz = -360; gz < 360; gz += 34) {
    const x = gx + rand() * 4, z = gz + rand() * 4, w = 42, d = 30;
    const corners: Pt[] = [[x - w / 2, z - d / 2], [x + w / 2, z - d / 2], [x + w / 2, z + d / 2], [x - w / 2, z + d / 2], [x, z]];
    if (corners.some(c => inside(c, wall) || nearestOnPath(c, saloh).d < 8 || nearestOnPath(c, stream).d < 24 || nearestOnPath(c, wall.concat([wall[0]!])).d < 5)) continue;
    if (Math.abs(x - wx(1200)) < 130 && z > wz(580) && z < wz(770)) continue; // school grounds
    if (Math.abs(x - wx(1588)) < 75 && z > wz(520) && z < wz(745)) continue; // guest house
    if (rand() < 0.12) continue;
    const f = mesh(p, new THREE.PlaneGeometry(w, d), fields[Math.floor(rand() * 4)]!, x, 0.02, z);
    f.rotation.x = -Math.PI / 2;
  }
  ribbon(p, saloh, 9, 0.09, PALETTE.ROAD);
  // the guest house's semicircular driveway off Saloh Road
  ribbon(p, Array.from({ length: 21 }, (_, i) => { const a = (i / 20) * Math.PI; return [wx(1588) - Math.cos(a) * 34, wz(522) + Math.sin(a) * 82] as Pt; }), 5, 0.1, PALETTE.ROAD);
  ribbon(p, stream, 34, 0.04, PALETTE.SNOW_SOFT);
  ribbon(p, stream, 6, 0.06, M.ice);
  // PM Shri Kendriya Vidyalaya, across the road
  for (const [px, py, w, d, floors] of [[1110, 650, 44, 26, 2], [1230, 690, 96, 24, 3], [1300, 640, 30, 30, 2]] as const) {
    const g = group(p, wx(px), wz(py), 0.32);
    box(g, w, floors * 3.4, d, M.white, 0, floors * 1.7, 0);
    for (let f = 0; f < floors; f++) for (const e of [-1, 1]) box(g, w - 3, 1.5, 0.15, M.glass, 0, f * 3.4 + 2, e * (d / 2 + 0.05));
    box(g, w + 0.6, 0.6, d + 0.6, M.brick, 0, floors * 3.4 + 0.3, 0);
    slope(g, w, d, floors * 3.4 + 0.6, w - 6, d - 6, floors * 3.4 + 1.4, M.snow);
    box(g, w - 6, 0.2, d - 6, M.snow, 0, floors * 3.4 + 1.45, 0);
  }
  sign(p, ['केन्द्रीय विद्यालय सलोह', 'KENDRIYA VIDYALAYA SALOH'], 16, 3, wx(1150), 3.4, wz(568), 0.32);
}
