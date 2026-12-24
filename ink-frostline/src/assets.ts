import * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { PALETTE, carPaint, glowTexture } from './materials';

const P = (x: number, y: number, z = 0) => new THREE.Vector3(x, y, z);
const add = (geo: THREE.BufferGeometry, mat: THREE.Material, pos: THREE.Vector3 | null, parent: THREE.Object3D) => {
  const m = new THREE.Mesh(geo, mat);
  if (pos) m.position.copy(pos);
  parent.add(m);
  return m;
};
function rod(a: THREE.Vector3, b: THREE.Vector3, r: number, mat: THREE.Material, parent: THREE.Object3D) {
  const d = b.clone().sub(a);
  const m = add(new THREE.CylinderGeometry(r, r, d.length(), 8), mat, a.clone().addScaledVector(d, 0.5), parent);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
  return m;
}
function disc(p: THREE.Vector3, r: number, t: number, mat: THREE.Material, parent: THREE.Object3D) {
  const m = add(new THREE.CylinderGeometry(r, r, t, 24), mat, p, parent);
  m.rotation.x = Math.PI / 2;
  return m;
}
function grid(rows: number, cols: number, fn: (u: number, v: number) => THREE.Vector3) {
  const v: number[] = [], ix: number[] = [];
  for (let i = 0; i <= rows; i++) for (let j = 0; j <= cols; j++) v.push(...fn(i / rows, j / cols).toArray());
  for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) {
    const a = i * (cols + 1) + j, b = a + cols + 1;
    ix.push(a, b, a + 1, b, b + 1, a + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((v.length / 3) * 2), 2));
  g.setIndex(ix);
  g.computeVertexNormals();
  return g;
}
function loft(st: [number, number, number, number][], mat: THREE.Material, parent: THREE.Object3D, z = 0, sq = 0.55) {
  const c = new THREE.CatmullRomCurve3(st.map(s => new THREE.Vector3(s[0], s[1], s[2])));
  const w = new THREE.CatmullRomCurve3(st.map(s => new THREE.Vector3(s[3], s[0], 0)));
  const pw = (x: number) => Math.sign(x) * Math.pow(Math.abs(x), sq);
  return add(grid(16, 14, (u, v) => {
    const s = c.getPoint(u), a = v * Math.PI * 2, end = Math.min(1, Math.sin(Math.PI * (0.04 + u * 0.92)) * 3), half = w.getPoint(u).x;
    return P(s.x, (s.y + s.z) / 2 + pw(Math.sin(a)) * (s.z - s.y) / 2 * end, z + pw(Math.cos(a)) * half * end);
  }), mat, null, parent);
}

export interface VehicleDef {
  id: number;
  name: string;
  role: string;
  speed: number;
  lock: number;
}

export const VEHICLE_DEFS: VehicleDef[] = [
  { id: 0, name: 'Raven GT', role: 'JDM Coupe • Balanced', speed: 16.2, lock: 0.72 },
  { id: 1, name: 'Ironclad', role: 'Muscle Coupe • Heavy', speed: 15.4, lock: 0.63 },
  { id: 2, name: 'Polar X', role: 'Off-Road SUV • Armored', speed: 13.8, lock: 0.60 },
  { id: 3, name: 'Volt V12', role: 'Electric Hypercar • Rapid', speed: 17.6, lock: 0.75 },
  { id: 4, name: 'Blizzard RS', role: 'WRC Rally • Agile', speed: 14.9, lock: 0.80 },
  { id: 5, name: 'Frostbite', role: 'Rally Buggy • Drift King', speed: 14.5, lock: 0.84 },
  { id: 6, name: 'Ghostline', role: 'Stealth Hypercar • Top Speed', speed: 18.6, lock: 0.77 },
  { id: 7, name: 'Icebreaker', role: 'Track Hypercar • Grip Ace', speed: 18.1, lock: 0.82 },
];

/** Side outline (x forward, y up) extruded across the width with rounded edges. */
type Pt = [number, number] | [number, number, number, number];
function profile(pts: Pt[], width: number, bevel: number, mat: THREE.Material, parent: THREE.Object3D) {
  const s = new THREE.Shape();
  s.moveTo(pts[0]![0], pts[0]![1]);
  for (const p of pts.slice(1)) p.length === 4 ? s.quadraticCurveTo(...p) : s.lineTo(...p);
  const g = new THREE.ExtrudeGeometry(s, { depth: width - 2 * bevel, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 5, curveSegments: 14 });
  g.translate(0, 0, -(width - 2 * bevel) / 2);
  return add(g, mat, null, parent);
}
const box = (w: number, h: number, d: number, mat: THREE.Material, x: number, y: number, z: number, parent: THREE.Object3D) =>
  add(new THREE.BoxGeometry(w, h, d), mat, P(x, y, z), parent);

function bullBar(x: number, yBase: number, w: number, h: number, parent: THREE.Object3D) {
  for (const z of [-w * 0.42, w * 0.42]) rod(P(x, yBase, z), P(x + 0.12, yBase + h, z), 0.05, PALETTE.INK, parent);
  rod(P(x + 0.12, yBase + h, -w * 0.5), P(x + 0.12, yBase + h, w * 0.5), 0.05, PALETTE.INK, parent);
  rod(P(x + 0.08, yBase + h * 0.45, -w * 0.5), P(x + 0.08, yBase + h * 0.45, w * 0.5), 0.045, PALETTE.INK, parent);
}

function roofLights(x: number, y: number, count: number, span: number, parent: THREE.Object3D) {
  rod(P(x, y - 0.12, -span / 2), P(x, y - 0.12, span / 2), 0.04, PALETTE.INK, parent);
  for (let i = 0; i < count; i++) {
    const z = count === 1 ? 0 : -span / 2 + (i / (count - 1)) * span;
    const housing = add(new THREE.CylinderGeometry(0.14, 0.16, 0.16, 10), PALETTE.INK, P(x, y, z), parent);
    housing.rotation.z = Math.PI / 2;
    const lens = add(new THREE.CylinderGeometry(0.12, 0.12, 0.05, 10), PALETTE.HEADLIGHT, P(x + 0.08, y, z), parent);
    lens.rotation.z = Math.PI / 2;
  }
}

/** Per-vehicle rear turbo / afterburner cones + soft glow sprites (hidden when idle). */
function attachTurboFx(
  parent: THREE.Object3D,
  mounts: [number, number, number][],
  outerColor: string,
  scaleLen = 1.0,
  radius = 0.14,
): (boosting: boolean) => void {
  const group = new THREE.Group();
  group.visible = false;
  parent.add(group);
  const outerMat = new THREE.MeshBasicMaterial({
    color: outerColor, transparent: true, opacity: 0.85,
    blending: THREE.AdditiveBlending, depthWrite: false,
  });
  const coreMat = new THREE.MeshBasicMaterial({
    color: '#ffffff', transparent: true, opacity: 0.92,
    blending: THREE.AdditiveBlending, depthWrite: false,
  });
  const nozzles: THREE.Group[] = [];
  for (const [x, y, z] of mounts) {
    const n = new THREE.Group();
    n.position.set(x, y, z);
    const outer = new THREE.Mesh(new THREE.ConeGeometry(radius, 1.45 * scaleLen, 10), outerMat);
    outer.rotation.z = Math.PI / 2; // tip points toward -x (behind car)
    outer.position.x = -0.72 * scaleLen;
    const core = new THREE.Mesh(new THREE.ConeGeometry(radius * 0.5, 0.95 * scaleLen, 8), coreMat);
    core.rotation.z = Math.PI / 2;
    core.position.x = -0.45 * scaleLen;
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTexture, color: outerColor, transparent: true, opacity: 0.65,
      blending: THREE.AdditiveBlending, depthWrite: false,
    }));
    sp.position.x = -0.18;
    sp.scale.setScalar(radius * 9.5);
    n.add(outer, core, sp);
    group.add(n);
    nozzles.push(n);
  }
  return (boosting: boolean) => {
    group.visible = boosting;
    if (!boosting) return;
    const t = performance.now() * 0.045;
    for (let i = 0; i < nozzles.length; i++) {
      const flick = 0.82 + Math.sin(t + i * 2.1) * 0.24 + Math.cos(t * 1.9 + i) * 0.14;
      nozzles[i]!.scale.set(flick, 0.92 + flick * 0.14, 0.92 + flick * 0.14);
    }
    outerMat.opacity = 0.72 + Math.sin(t * 1.3) * 0.18;
  };
}

function makeCanvasTex(w: number, h: number, fn: (g: CanvasRenderingContext2D, w: number, h: number) => void, rep: [number, number] = [1, 1], srgb = true): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  fn(c.getContext('2d')!, w, h);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rep[0], rep[1]); t.anisotropy = 8;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const blizzardLiveryCache = new Map<string, THREE.CanvasTexture>();
function getBlizzardLivery(hex: string): THREE.CanvasTexture {
  let t = blizzardLiveryCache.get(hex);
  if (t) return t;
  t = makeCanvasTex(512, 160, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.fillStyle = hex;
    g.beginPath(); g.moveTo(40, h); g.lineTo(190, 22); g.lineTo(355, 22); g.lineTo(240, h); g.closePath(); g.fill();
    g.fillStyle = 'rgba(255,255,255,0.28)';
    g.beginPath(); g.moveTo(265, h); g.lineTo(380, 22); g.lineTo(445, 22); g.lineTo(330, h); g.closePath(); g.fill();
    g.fillStyle = '#e02828';
    g.beginPath(); g.moveTo(15, h); g.lineTo(155, 22); g.lineTo(182, 22); g.lineTo(48, h); g.closePath(); g.fill();
    g.fillStyle = '#ffffff'; g.font = 'italic 900 72px system-ui, sans-serif'; g.textAlign = 'center';
    g.fillText('04', 255, 118);
  });
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  blizzardLiveryCache.set(hex, t);
  return t;
}

let polarTreadTex: THREE.CanvasTexture | null = null;
function getPolarTreadTex(): THREE.CanvasTexture {
  if (polarTreadTex) return polarTreadTex;
  polarTreadTex = makeCanvasTex(256, 64, (g, w, h) => {
    g.fillStyle = '#202020'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#d8d8d8';
    for (let x = 0; x < w; x += 24) {
      g.fillRect(x + 2, 4, 14, 16);
      g.fillRect(x + 10, 24, 14, 16);
      g.fillRect(x + 2, 44, 14, 16);
    }
  }, [8, 1], false);
  return polarTreadTex;
}

let rallyMeshTex: THREE.CanvasTexture | null = null;
function getRallyMeshTex(): THREE.CanvasTexture {
  if (rallyMeshTex) return rallyMeshTex;
  rallyMeshTex = makeCanvasTex(64, 64, (g) => {
    g.fillStyle = '#090c10'; g.fillRect(0, 0, 64, 64);
    g.strokeStyle = '#2c3442'; g.lineWidth = 2.5;
    for (let i = -64; i < 128; i += 10) {
      g.beginPath(); g.moveTo(i, 0); g.lineTo(i + 64, 64); g.stroke();
      g.beginPath(); g.moveTo(i + 64, 0); g.lineTo(i, 64); g.stroke();
    }
  }, [3, 2]);
  return rallyMeshTex;
}

function archCut(sh: THREE.Shape, cx: number, cy: number, r: number, steps = 16) {
  for (let i = 0; i <= steps; i++) {
    const a = Math.PI - (i / steps) * Math.PI;
    sh.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
  }
}

export function buildVehicle(index = 0, color = '#1f6fd1'): THREE.Group {
  const root = new THREE.Group();
  const bodyRig = new THREE.Group();
  root.add(bodyRig);
  const kind = ((index % 8) + 8) % 8;

  const extrudeArched = (build: (sh: THREE.Shape) => void, w: number, bev: number, mat: THREE.Material) => {
    const sh = new THREE.Shape();
    build(sh);
    const useInset = kind === 0 || kind === 2 || kind === 4;
    const g = new THREE.ExtrudeGeometry(sh, {
      depth: w - 2 * bev, bevelEnabled: true, bevelThickness: bev,
      bevelSize: bev, ...(useInset ? { bevelOffset: -bev } : {}), bevelSegments: 6, curveSegments: 20,
    });
    g.translate(0, 0, -(w - 2 * bev) / 2);
    return add(g, mat, null, bodyRig);
  };

  const glossBlack = new THREE.MeshPhysicalMaterial({ color: '#0d1016', metalness: 0.25, roughness: 0.16, clearcoat: 0.9 });
  const satinBlack = new THREE.MeshStandardMaterial({ color: '#161a21', metalness: 0.14, roughness: 0.68 });
  const alu = new THREE.MeshStandardMaterial({ color: '#c8d0db', metalness: 0.92, roughness: 0.24 });
  const red = new THREE.MeshStandardMaterial({ color: '#d92626', roughness: 0.35, metalness: 0.2 });
  const ledWhite = new THREE.MeshStandardMaterial({ color: '#eef7ff', emissive: '#d8eeff', emissiveIntensity: 3.1 });
  const glass = new THREE.MeshPhysicalMaterial({ color: '#05070c', metalness: 0.38, roughness: 0.06, clearcoat: 1.0, clearcoatRoughness: 0.03, side: THREE.DoubleSide });
  const rotorMat = new THREE.MeshStandardMaterial({ color: '#8a94a3', metalness: 0.86, roughness: 0.3 });

  const steerGroups: THREE.Group[] = [];
  const spinGroups: THREE.Group[] = [];

  if (kind === 0) {
    // ===== 1. RAVEN GT — Modern Japanese Fastback Coupe =====
    const paint = carPaint(color);
    const titanium = new THREE.MeshStandardMaterial({ color: '#d4d8df', metalness: 0.96, roughness: 0.18 });
    const titaniumTip = new THREE.MeshStandardMaterial({ color: '#4c7ad9', metalness: 0.95, roughness: 0.2 });
    const graphite = new THREE.MeshStandardMaterial({ color: '#2b3038', metalness: 0.82, roughness: 0.28 });
    const caliperMat = new THREE.MeshStandardMaterial({ color: '#d91f26', metalness: 0.42, roughness: 0.28 });
    const tailMat = new THREE.MeshStandardMaterial({ color: '#2a0408', emissive: '#ff1f2d', emissiveIntensity: 1.4 });
    const archR = 0.435, archY = 0.35;

    extrudeArched(s => {
      s.moveTo(-2.16, 0.25);
      s.lineTo(-1.34 - archR, 0.25); archCut(s, -1.34, archY, archR);
      s.lineTo(1.32 - archR, 0.25); archCut(s, 1.32, archY, archR);
      s.lineTo(2.12, 0.25);
      s.quadraticCurveTo(2.24, 0.36, 2.22, 0.56);
      s.quadraticCurveTo(2.08, 0.72, 1.36, 0.84);
      s.lineTo(0.62, 0.89); s.lineTo(-1.36, 0.96);
      s.quadraticCurveTo(-2.14, 0.92, -2.22, 0.62);
      s.lineTo(-2.16, 0.25);
    }, 1.92, 0.14, paint);

    for (const s of [-1, 1]) {
      extrudeArched(sh => {
        sh.moveTo(-2.04, 0.36); sh.lineTo(-1.34 - archR, 0.36); archCut(sh, -1.34, archY, archR + 0.01);
        sh.lineTo(-0.56, 0.36); sh.lineTo(-0.46, 0.86); sh.quadraticCurveTo(-1.3, 0.99, -1.94, 0.9);
        sh.lineTo(-2.1, 0.72); sh.lineTo(-2.04, 0.36);
      }, 0.23, 0.075, paint).position.z = s * 0.91;
      extrudeArched(sh => {
        sh.moveTo(0.76, 0.36); sh.lineTo(1.32 - archR, 0.36); archCut(sh, 1.32, archY, archR + 0.01);
        sh.lineTo(2.02, 0.36); sh.lineTo(2.06, 0.64); sh.quadraticCurveTo(1.46, 0.87, 0.84, 0.83); sh.lineTo(0.76, 0.36);
      }, 0.21, 0.07, paint).position.z = s * 0.89;
      for (const wx of [-1.34, 1.32]) add(new THREE.CylinderGeometry(0.4, 0.4, 0.22, 20), satinBlack, P(wx, 0.36, s * 0.68), bodyRig).rotation.x = Math.PI / 2;
      box(1.88, 0.09, 0.17, glossBlack, -0.02, 0.2, s * 0.97, bodyRig);
      box(1.52, 0.03, 0.06, alu, -0.02, 0.21, s * 1.05, bodyRig);
      box(0.24, 0.04, 0.03, glossBlack, -0.44, 0.74, s * 0.96, bodyRig);
      box(0.18, 0.1, 0.24, glossBlack, 0.62, 0.95, s * 1.02, bodyRig).rotation.y = s * -0.18;
      extrudeArched(sh => { sh.moveTo(0.78, 0.81); sh.lineTo(1.94, 0.69); sh.lineTo(1.92, 0.74); sh.lineTo(1.38, 0.85); sh.lineTo(0.78, 0.87); }, 0.3, 0.05, paint).position.z = s * 0.33;
      const hl = new THREE.Group(); hl.position.set(2.02, 0.61, s * 0.66); hl.rotation.z = -0.18; bodyRig.add(hl);
      box(0.26, 0.08, 0.44, glossBlack, 0, 0, 0, hl);
      box(0.11, 0.024, 0.4, ledWhite, 0.09, -0.02, 0, hl);
      box(0.32, 0.04, 0.42, glossBlack, 2.04, 0.19, s * 0.75, bodyRig);
    }

    extrudeArched(s => { s.moveTo(-1.56, 0.88); s.lineTo(0.74, 0.86); s.quadraticCurveTo(0.14, 1.28, -0.32, 1.32); s.quadraticCurveTo(-0.98, 1.28, -1.46, 1.02); s.lineTo(-1.56, 0.88); }, 1.54, 0.08, glass);
    extrudeArched(s => { s.moveTo(-1.06, 1.24); s.lineTo(0.16, 1.24); s.quadraticCurveTo(-0.2, 1.36, -0.62, 1.35); s.lineTo(-1.06, 1.24); }, 1.32, 0.06, paint);
    for (const s of [-1, 1]) box(0.5, 0.56, 0.42, satinBlack, -0.38, 0.86, s * 0.33, bodyRig);

    box(0.18, 0.25, 0.96, satinBlack, 2.18, 0.36, 0, bodyRig);
    box(0.32, 0.04, 1.1, glossBlack, 2.08, 0.19, 0, bodyRig);
    extrudeArched(s => { s.moveTo(-2.18, 0.88); s.lineTo(-1.8, 0.94); s.lineTo(-2.1, 1.07); s.lineTo(-2.24, 1.03); }, 1.74, 0.04, paint);
    box(0.12, 0.11, 1.76, glossBlack, -2.18, 0.76, 0, bodyRig);
    for (let i = -6; i <= 6; i++) box(0.06, 0.06, 0.1, tailMat, -2.23, 0.76, i * 0.125, bodyRig);
    box(0.3, 0.23, 1.66, satinBlack, -2.12, 0.29, 0, bodyRig);
    for (let f = -3; f <= 3; f++) box(0.26, 0.21, 0.03, glossBlack, -2.16, 0.27, f * 0.22, bodyRig);
    for (const ez of [-0.66, -0.49, 0.49, 0.66]) {
      add(new THREE.CylinderGeometry(0.052, 0.052, 0.2, 14), titanium, P(-2.22, 0.27, ez), bodyRig).rotation.z = Math.PI / 2;
      add(new THREE.CylinderGeometry(0.055, 0.055, 0.04, 14, 1, true), titaniumTip, P(-2.31, 0.27, ez), bodyRig).rotation.z = Math.PI / 2;
    }

    for (const [wx, isFront] of [[-1.34, false], [1.32, true]] as const) {
      for (const s of [-1, 1]) {
        const steer = new THREE.Group(); steer.position.set(wx, 0.35, s * 0.9); root.add(steer);
        add(new THREE.CylinderGeometry(0.185, 0.185, 0.03, 18), rotorMat, P(0, 0, s * 0.02), steer).rotation.x = Math.PI / 2;
        box(0.095, 0.18, 0.07, caliperMat, isFront ? -0.15 : 0.15, 0.02, s * 0.05, steer).rotation.z = isFront ? 0.22 : -0.22;
        const spin = new THREE.Group(); steer.add(spin);
        add(new THREE.TorusGeometry(0.285, 0.088, 14, 28), PALETTE.TYRE, null, spin).scale.z = 1.62;
        add(new THREE.TorusGeometry(0.25, 0.014, 8, 28), alu, P(0, 0, s * 0.12), spin);
        for (let i = 0; i < 10; i++) {
          const a = (i / 10) * Math.PI * 2;
          box(0.024, 0.21, 0.026, graphite, Math.cos(a) * 0.13, Math.sin(a) * 0.13, s * 0.1, spin).rotation.z = a + Math.PI / 2;
        }
        add(new THREE.CylinderGeometry(0.03, 0.03, 0.07, 6), caliperMat, P(0, 0, s * 0.105), spin).rotation.x = Math.PI / 2;
        if (isFront) steerGroups.push(steer);
        spinGroups.push(spin);
      }
    }

    const updateTurbo = attachTurboFx(bodyRig, [[-2.33, 0.27, -0.66], [-2.33, 0.27, -0.49], [-2.33, 0.27, 0.49], [-2.33, 0.27, 0.66]], '#39c2ff', 1.15, 0.095);
    root.traverse(o => { if (o instanceof THREE.Mesh) o.castShadow = o.receiveShadow = true; });
    root.userData['setPose'] = (steerAngle: number, spinAngle: number, braking: boolean, reversing: boolean, boosting = false) => {
      for (const st of steerGroups) st.rotation.y = -steerAngle * 0.55;
      for (const sp of spinGroups) sp.rotation.z = -spinAngle;
      bodyRig.rotation.x += (steerAngle * 0.08 - bodyRig.rotation.x) * 0.18;
      bodyRig.rotation.z += ((boosting ? 0.04 : braking ? -0.045 : reversing ? 0.03 : 0) - bodyRig.rotation.z) * 0.18;
      tailMat.emissive.set(reversing ? '#f5fbff' : '#ff1f2d');
      tailMat.emissiveIntensity = braking ? 4.2 : boosting ? 2.6 : 1.4;
      updateTurbo(boosting);
    };
    return root;
  }

  if (kind === 1) {
    // ===== 2. IRONCLAD — American Muscle Racing Coupe =====
    const paint = new THREE.MeshPhysicalMaterial({ color: color || '#c2410c', metalness: 0.72, roughness: 0.2, clearcoat: 1.0, clearcoatRoughness: 0.055 });
    const matteBlack = new THREE.MeshStandardMaterial({ color: '#141518', metalness: 0.14, roughness: 0.74 });
    const meshMat = new THREE.MeshStandardMaterial({ map: getRallyMeshTex(), roughness: 0.6, metalness: 0.45 });
    const caliperMat = new THREE.MeshPhysicalMaterial({ color: '#ea580c', metalness: 0.45, roughness: 0.25, clearcoat: 0.9 });
    const tailMat = new THREE.MeshStandardMaterial({ color: '#dc2626', emissive: '#b91c1c', emissiveIntensity: 1.85, roughness: 0.18 });
    const tireMat = new THREE.MeshStandardMaterial({ color: '#111215', roughness: 0.88, metalness: 0.05 });
    const fx = 1.42, rx = -1.36, fRad = 0.358, rRad = 0.388;
    const fArchR = fRad + 0.044, rArchR = rRad + 0.048;

    extrudeArched(s => {
      s.moveTo(-2.30, 0.28);
      s.lineTo(rx - rArchR, 0.22); archCut(s, rx, rRad, rArchR);
      s.lineTo(fx - fArchR, 0.20); archCut(s, fx, fRad, fArchR);
      s.lineTo(2.26, 0.20); s.lineTo(2.36, 0.38); s.lineTo(2.32, 0.68);
      s.quadraticCurveTo(1.92, 0.80, 0.72, 0.85);
      s.lineTo(-1.38, 0.89); s.quadraticCurveTo(-2.18, 0.90, -2.36, 0.72);
      s.lineTo(-2.34, 0.34); s.closePath();
    }, 1.88, 0.075, paint);

    // Matte-black bonnet center, raised power bulge & twin vents
    box(1.56, 0.06, 0.96, matteBlack, 1.48, 0.855, 0, bodyRig).rotation.z = -0.042;
    box(1.06, 0.055, 0.62, matteBlack, 1.38, 0.895, 0, bodyRig).rotation.z = -0.042;
    for (const s of [-1, 1]) {
      box(0.42, 0.024, 0.14, glossBlack, 1.48, 0.92, s * 0.22, bodyRig).rotation.z = -0.042;
      for (let vi = 0; vi < 4; vi++) box(0.03, 0.028, 0.12, matteBlack, 1.34 + vi * 0.09, 0.928, s * 0.22, bodyRig).rotation.z = 0.22;
    }

    // Solid black fastback cabin + black roof
    extrudeArched(s => {
      s.moveTo(-1.52, 0.86); s.lineTo(-0.78, 1.27); s.lineTo(0.24, 1.29); s.lineTo(0.80, 0.84); s.closePath();
    }, 1.46, 0.065, glass);
    box(1.12, 0.055, 1.34, matteBlack, -0.28, 1.295, 0, bodyRig);
    for (const s of [-1, 1]) {
      box(0.72, 0.06, 0.08, paint, 0.50, 1.06, s * 0.68, bodyRig).rotation.z = -0.66;
      box(0.88, 0.06, 0.14, paint, -1.16, 1.08, s * 0.68, bodyRig).rotation.z = 0.52;
    }

    // Flared fenders, rear quarters, side skirts, fender vents & mirrors
    for (const s of [-1, 1]) {
      extrudeArched(ff => {
        ff.moveTo(fx - fArchR - 0.12, 0.22); ff.lineTo(fx - fArchR, 0.20); archCut(ff, fx, fRad, fArchR + 0.012);
        ff.lineTo(2.26, 0.20); ff.lineTo(2.28, 0.66); ff.quadraticCurveTo(1.56, 0.86, 0.86, 0.80); ff.closePath();
      }, 0.20, 0.04, paint).position.z = s * 0.94;
      extrudeArched(rh => {
        rh.moveTo(-2.30, 0.26); rh.lineTo(rx - rArchR, 0.22); archCut(rh, rx, rRad, rArchR + 0.012);
        rh.lineTo(rx + rArchR + 0.22, 0.22); rh.quadraticCurveTo(-0.78, 0.76, -1.18, 0.88);
        rh.quadraticCurveTo(-2.06, 0.92, -2.32, 0.70); rh.closePath();
      }, 0.26, 0.045, paint).position.z = s * 0.95;
      box(2.02, 0.08, 0.16, matteBlack, 0.04, 0.20, s * 0.99, bodyRig);
      box(0.26, 0.24, 0.05, glossBlack, 0.86, 0.56, s * 0.985, bodyRig);
      box(0.20, 0.036, 0.025, glossBlack, -0.18, 0.74, s * 0.96, bodyRig);
      box(0.16, 0.09, 0.18, glossBlack, 0.54, 0.88, s * 0.98, bodyRig);
    }

    // Rectangular honeycomb grille, 4 LED halo rings & carbon splitter
    box(0.06, 0.28, 1.12, glossBlack, 2.40, 0.56, 0, bodyRig);
    box(0.08, 0.22, 1.02, meshMat, 2.445, 0.56, 0, bodyRig);
    box(0.10, 0.20, 1.24, meshMat, 2.40, 0.29, 0, bodyRig);
    box(0.50, 0.044, 2.10, satinBlack, 2.34, 0.175, 0, bodyRig);
    for (const s of [-1, 1]) {
      box(0.10, 0.20, 0.28, glossBlack, 2.38, 0.29, s * 0.80, bodyRig);
      for (const offset of [0.64, 0.82]) {
        const ring = add(new THREE.TorusGeometry(0.068, 0.014, 10, 22), ledWhite, P(2.445, 0.565, s * offset), bodyRig);
        ring.rotation.y = Math.PI / 2;
      }
    }

    // Continuous red LED tail bar, ducktail spoiler, diffuser & quad round exhausts
    box(0.22, 0.09, 1.88, matteBlack, -2.28, 0.91, 0, bodyRig).rotation.z = -0.22;
    box(0.08, 0.20, 1.86, glossBlack, -2.41, 0.67, 0, bodyRig);
    box(0.05, 0.095, 1.74, tailMat, -2.445, 0.67, 0, bodyRig);
    box(0.22, 0.26, 1.88, matteBlack, -2.30, 0.30, 0, bodyRig);
    for (let i = -2; i <= 2; i++) box(0.28, 0.18, 0.03, satinBlack, -2.34, 0.25, i * 0.20, bodyRig).rotation.z = 0.18;
    for (const z of [-0.74, -0.56, 0.56, 0.74]) {
      add(new THREE.CylinderGeometry(0.068, 0.068, 0.24, 16), alu, P(-2.38, 0.28, z), bodyRig).rotation.z = Math.PI / 2;
    }

    // 20"/21" deep-dish forged multi-spoke wheels w/ hollow tires & orange calipers
    for (const [wx, r, w, isFront] of [[rx, rRad, 0.345, false], [fx, fRad, 0.275, true]] as const) {
      for (const s of [-1, 1]) {
        const steer = new THREE.Group(); steer.position.set(wx, r, s * (isFront ? 0.92 : 0.95)); root.add(steer);
        add(new THREE.CylinderGeometry(r * 0.62, r * 0.62, 0.038, 22), rotorMat, P(0, 0, s * (w / 2 - 0.095)), steer).rotation.x = Math.PI / 2;
        box(0.115, 0.22, 0.08, caliperMat, isFront ? -r * 0.45 : r * 0.45, 0.03, s * (w / 2 - 0.07), steer).rotation.z = isFront ? 0.2 : -0.2;
        const spin = new THREE.Group(); steer.add(spin);
        const tubeR = r * 0.175;
        const tire = add(new THREE.TorusGeometry(r - tubeR, tubeR, 14, 30), tireMat, null, spin);
        tire.scale.z = w / (tubeR * 2);
        add(new THREE.TorusGeometry(r * 0.70, 0.018, 10, 28), alu, P(0, 0, s * (w / 2 + 0.002)), spin);
        for (let i = 0; i < 10; i++) {
          const ang = (i / 10) * Math.PI * 2;
          box(r * 0.64, 0.032, 0.024, glossBlack, Math.cos(ang) * r * 0.36, Math.sin(ang) * r * 0.36, s * (w / 2 - 0.032), spin).rotation.z = ang;
        }
        add(new THREE.CylinderGeometry(0.056, 0.064, 0.04, 12), caliperMat, P(0, 0, s * (w / 2 - 0.022)), spin).rotation.x = Math.PI / 2;
        if (isFront) steerGroups.push(steer);
        spinGroups.push(spin);
      }
    }

    const updateTurbo = attachTurboFx(bodyRig, [[-2.42, 0.28, -0.74], [-2.42, 0.28, -0.56], [-2.42, 0.28, 0.56], [-2.42, 0.28, 0.74]], '#ff6429', 1.25, 0.11);
    root.traverse(o => { if (o instanceof THREE.Mesh) o.castShadow = o.receiveShadow = true; });
    root.userData['setPose'] = (steerAngle: number, spinAngle: number, braking: boolean, reversing: boolean, boosting = false) => {
      for (const st of steerGroups) st.rotation.y = -steerAngle * 0.55;
      for (const sp of spinGroups) sp.rotation.z = -spinAngle;
      bodyRig.rotation.x += (steerAngle * 0.075 - bodyRig.rotation.x) * 0.18;
      bodyRig.rotation.z += ((boosting ? 0.042 : braking ? -0.04 : reversing ? 0.025 : 0) - bodyRig.rotation.z) * 0.18;
      tailMat.emissive.set(reversing ? '#f5fbff' : '#b91c1c');
      tailMat.emissiveIntensity = braking ? 4.0 : boosting ? 2.5 : 1.85;
      updateTurbo(boosting);
    };
    return root;
  }

  if (kind === 3) {
    // ===== 4. VOLT V12 — Futuristic Electric Hypercar =====
    const paint = new THREE.MeshPhysicalMaterial({
      color: color || '#4c1fb0',
      metalness: 0.72,
      roughness: 0.18,
      clearcoat: 1.0,
      clearcoatRoughness: 0.055,
      iridescence: 0.85,
      iridescenceIOR: 1.48,
      iridescenceThicknessRange: [180, 460],
    });
    const accentGlow = new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 1.9, roughness: 0.15 });
    const tailMat = new THREE.MeshStandardMaterial({ color: '#ff1028', emissive: '#d60018', emissiveIntensity: 1.85, roughness: 0.15 });
    const caliperMat = new THREE.MeshPhysicalMaterial({ color: '#8b2cf5', metalness: 0.55, roughness: 0.22, clearcoat: 0.9 });
    const tireMat = new THREE.MeshStandardMaterial({ color: '#111216', roughness: 0.88, metalness: 0.05 });
    const seatMat = new THREE.MeshStandardMaterial({ color: '#581c87', roughness: 0.62, metalness: 0.08 });
    const fAxle = 1.40, rAxle = -1.36, fRad = 0.355, rRad = 0.382;
    const fArchR = fRad + 0.042, rArchR = rRad + 0.046;

    // Ultra-low teardrop body hull with circular wheel-arch cutouts
    extrudeArched(s => {
      s.moveTo(-2.28, 0.24);
      s.lineTo(rAxle - rArchR, 0.20); archCut(s, rAxle, rRad, rArchR);
      s.lineTo(fAxle - fArchR, 0.16); archCut(s, fAxle, fRad, fArchR);
      s.lineTo(2.16, 0.15);
      s.quadraticCurveTo(2.38, 0.20, 2.34, 0.34);
      s.quadraticCurveTo(2.05, 0.56, 1.56, 0.68);
      s.quadraticCurveTo(1.10, 0.72, 0.74, 0.66);
      s.lineTo(-0.92, 0.72);
      s.quadraticCurveTo(-1.46, 0.86, -2.06, 0.79);
      s.quadraticCurveTo(-2.34, 0.72, -2.30, 0.44);
      s.closePath();
    }, 1.74, 0.06, paint);

    // Underbody carbon floor pan + splitter
    box(4.30, 0.055, 1.88, satinBlack, -0.02, 0.145, 0, bodyRig);
    box(0.66, 0.036, 1.98, satinBlack, 2.18, 0.145, 0, bodyRig);

    // Wide fenders, rear haunches, door air tunnels, side skirts & mirrors
    for (const s of [-1, 1]) {
      extrudeArched(ff => {
        ff.moveTo(fAxle - fArchR - 0.18, 0.18);
        ff.lineTo(fAxle - fArchR, 0.18); archCut(ff, fAxle, fRad, fArchR + 0.01);
        ff.lineTo(2.26, 0.17);
        ff.quadraticCurveTo(2.32, 0.42, 1.98, 0.59);
        ff.quadraticCurveTo(1.48, 0.80, 0.94, 0.67);
        ff.closePath();
      }, 0.28, 0.038, paint).position.z = s * 0.92;

      extrudeArched(rh => {
        rh.moveTo(-2.22, 0.24);
        rh.lineTo(rAxle - rArchR, 0.20); archCut(rh, rAxle, rRad, rArchR + 0.01);
        rh.lineTo(rAxle + rArchR + 0.34, 0.20);
        rh.quadraticCurveTo(-0.72, 0.66, -1.04, 0.78);
        rh.quadraticCurveTo(-1.54, 0.92, -2.06, 0.82);
        rh.quadraticCurveTo(-2.28, 0.72, -2.24, 0.42);
        rh.closePath();
      }, 0.34, 0.045, paint).position.z = s * 0.94;

      box(1.18, 0.30, 0.08, glossBlack, 0.10, 0.44, s * 0.86, bodyRig);
      box(2.02, 0.06, 0.16, satinBlack, 0.04, 0.16, s * 0.98, bodyRig);
      box(1.64, 0.018, 0.024, accentGlow, 0.04, 0.165, s * 1.06, bodyRig);
      box(0.22, 0.02, 0.022, accentGlow, 0.02, 0.60, s * 0.925, bodyRig);
      box(0.16, 0.055, 0.12, glossBlack, 0.70, 0.77, s * 1.04, bodyRig);

      // Angular LED headlights proud of nose slope
      const hl = new THREE.Group();
      hl.position.set(2.16, 0.455, s * 0.62);
      hl.rotation.set(s * 0.06, s * -0.18, -0.48);
      bodyRig.add(hl);
      box(0.46, 0.044, 0.28, glossBlack, 0, 0.02, 0, hl);
      for (let i = 0; i < 3; i++) box(0.095, 0.03, 0.062, ledWhite, 0.13 - i * 0.125, 0.042, s * (-0.055 + i * 0.045), hl);
      box(0.48, 0.016, 0.028, accentGlow, 0.01, 0.038, s * 0.13, hl);
    }

    // Teardrop glass canopy + interior seats
    extrudeArched(c => {
      c.moveTo(-1.12, 0.66);
      c.quadraticCurveTo(-0.35, 1.14, 0.32, 1.09);
      c.quadraticCurveTo(0.84, 0.96, 1.18, 0.65);
      c.closePath();
    }, 1.16, 0.09, glass);
    for (const s of [-1, 1]) {
      box(0.46, 0.10, 0.36, seatMat, -0.16, 0.48, s * 0.25, bodyRig);
      box(0.12, 0.42, 0.34, seatMat, -0.40, 0.68, s * 0.25, bodyRig).rotation.z = 0.34;
    }
    box(0.96, 0.12, 0.14, glossBlack, 0.06, 0.50, 0, bodyRig);
    box(0.72, 0.016, 0.022, accentGlow, 0.12, 0.565, 0, bodyRig);

    // Wide active swan-neck rear wing
    box(0.34, 0.036, 1.98, glossBlack, -2.14, 1.05, 0, bodyRig).rotation.z = -0.14;
    box(0.30, 0.012, 1.98, paint, -2.14, 1.072, 0, bodyRig).rotation.z = -0.14;
    for (const s of [-1, 1]) {
      box(0.26, 0.34, 0.04, glossBlack, -2.02, 0.89, s * 0.46, bodyRig).rotation.z = -0.32;
      box(0.44, 0.19, 0.03, glossBlack, -2.14, 1.04, s * 0.99, bodyRig);
      box(0.34, 0.016, 0.035, accentGlow, -2.14, 1.09, s * 0.995, bodyRig);
    }

    // Rear fascia: continuous ruby LED strip, vertical air outlets & multi-channel diffuser
    box(0.14, 0.44, 1.88, glossBlack, -2.24, 0.56, 0, bodyRig);
    box(0.06, 0.04, 1.72, tailMat, -2.30, 0.66, 0, bodyRig);
    box(0.42, 0.24, 1.76, satinBlack, -2.12, 0.25, 0, bodyRig);
    for (let i = -3; i <= 3; i++) {
      box(0.44, 0.18, 0.025, i % 2 === 0 ? satinBlack : alu, -2.14, 0.22, i * 0.22, bodyRig).rotation.z = 0.16;
    }
    for (const s of [-1, 1]) {
      box(0.06, 0.22, 0.02, tailMat, -2.31, 0.48, s * 0.89, bodyRig);
    }

    // 20" front & 21" rear turbine forged wheels with hollow tires, rotors & violet calipers
    for (const [wx, r, w, isFront] of [[rAxle, rRad, 0.345, false], [fAxle, fRad, 0.285, true]] as const) {
      for (const s of [-1, 1]) {
        const steer = new THREE.Group(); steer.position.set(wx, r, s * (isFront ? 0.91 : 0.94)); root.add(steer);
        add(new THREE.CylinderGeometry(r * 0.65, r * 0.65, 0.038, 24), rotorMat, P(0, 0, s * (w / 2 - 0.085)), steer).rotation.x = Math.PI / 2;
        box(0.11, 0.22, 0.08, caliperMat, isFront ? -r * 0.46 : r * 0.46, 0.03, s * (w / 2 - 0.065), steer).rotation.z = isFront ? 0.22 : -0.22;
        const spin = new THREE.Group(); steer.add(spin);
        const tubeR = r * 0.16;
        const tire = add(new THREE.TorusGeometry(r - tubeR, tubeR, 14, 30), tireMat, null, spin);
        tire.scale.z = w / (tubeR * 2);
        add(new THREE.TorusGeometry(r * 0.75, 0.017, 8, 28), alu, P(0, 0, s * (w / 2 + 0.004)), spin);
        for (let i = 0; i < 10; i++) {
          const ang = (i / 10) * Math.PI * 2;
          const b = box(r * 0.66, 0.036, 0.018, i % 2 === 0 ? alu : glossBlack, Math.cos(ang) * r * 0.42, Math.sin(ang) * r * 0.42, s * (w / 2 - 0.012), spin);
          b.rotation.z = ang + s * 0.36;
        }
        add(new THREE.CylinderGeometry(0.056, 0.068, 0.044, 8), caliperMat, P(0, 0, s * (w / 2 - 0.004)), spin).rotation.x = Math.PI / 2;
        if (isFront) steerGroups.push(steer);
        spinGroups.push(spin);
      }
    }

    const updateTurbo = attachTurboFx(bodyRig, [[-2.36, 0.36, -0.58], [-2.36, 0.36, -0.22], [-2.36, 0.36, 0.22], [-2.36, 0.36, 0.58]], '#8b5cf6', 1.25, 0.13);
    root.traverse(o => { if (o instanceof THREE.Mesh) o.castShadow = o.receiveShadow = true; });
    root.userData['setPose'] = (steerAngle: number, spinAngle: number, braking: boolean, reversing: boolean, boosting = false) => {
      for (const st of steerGroups) st.rotation.y = -steerAngle * 0.55;
      for (const sp of spinGroups) sp.rotation.z = -spinAngle;
      bodyRig.rotation.x += (steerAngle * 0.065 - bodyRig.rotation.x) * 0.2;
      bodyRig.rotation.z += ((boosting ? 0.032 : braking ? -0.035 : reversing ? 0.022 : 0) - bodyRig.rotation.z) * 0.2;
      tailMat.emissive.set(reversing ? '#f5fbff' : '#d60018');
      tailMat.emissiveIntensity = braking ? 3.8 : boosting ? 2.5 : 1.85;
      updateTurbo(boosting);
    };
    return root;
  }

  if (kind === 4) {
    // ===== 5. BLIZZARD RS — WRC Winter Rally Hatchback =====
    const pearl = carPaint(color || '#dbe3ee');
    const accent = new THREE.MeshPhysicalMaterial({ color: '#dbe3ee', metalness: 0.3, roughness: 0.2, clearcoat: 1.0 });
    const meshMat = new THREE.MeshStandardMaterial({ map: getRallyMeshTex(), roughness: 0.62, metalness: 0.45 });
    const bronze = new THREE.MeshStandardMaterial({ color: '#785c3e', metalness: 0.86, roughness: 0.26 });
    const cageMat = new THREE.MeshStandardMaterial({ color: '#1b6ee8', metalness: 0.6, roughness: 0.35 });
    const ledAmber = new THREE.MeshStandardMaterial({ color: '#fff3c4', emissive: '#ffcf6e', emissiveIntensity: 3.1 });
    const tailMat = new THREE.MeshStandardMaterial({ color: '#2a0408', emissive: '#e62229', emissiveIntensity: 1.65 });
    const lc = document.createElement('canvas'); lc.width = 256; lc.height = 80;
    const lg = lc.getContext('2d')!;
    lg.fillStyle = color; lg.beginPath(); lg.moveTo(40, 80); lg.lineTo(95, 0); lg.lineTo(190, 0); lg.lineTo(135, 80); lg.fill();
    lg.fillStyle = '#e62229'; lg.beginPath(); lg.moveTo(18, 80); lg.lineTo(73, 0); lg.lineTo(88, 0); lg.lineTo(33, 80); lg.fill();
    lg.fillStyle = '#fff'; lg.font = 'bold 42px Segoe UI, sans-serif'; lg.fillText('04', 100, 56);
    const liveryTex = new THREE.CanvasTexture(lc); liveryTex.colorSpace = THREE.SRGBColorSpace;
    const liveryMat = new THREE.MeshPhysicalMaterial({ map: liveryTex, transparent: true, roughness: 0.22, metalness: 0.18, clearcoat: 1.0, polygonOffset: true, polygonOffsetFactor: -1 });
    const fx = 1.28, rx = -1.26, archY = 0.35, archR = 0.425;

    extrudeArched(s => {
      s.moveTo(-1.98, 0.26);
      s.lineTo(rx - archR, 0.26); archCut(s, rx, archY, archR);
      s.lineTo(fx - archR, 0.26); archCut(s, fx, archY, archR);
      s.lineTo(1.94, 0.26);
      s.quadraticCurveTo(2.14, 0.36, 2.08, 0.66);
      s.quadraticCurveTo(1.92, 0.78, 1.12, 0.90);
      s.lineTo(0.84, 0.92); s.lineTo(-1.66, 0.94);
      s.quadraticCurveTo(-2.06, 0.84, -2.02, 0.48);
      s.lineTo(-1.98, 0.26);
    }, 1.84, 0.12, pearl);

    // Solid glossy black greenhouse
    extrudeArched(s => {
      s.moveTo(-1.58, 0.92); s.lineTo(-1.26, 1.42); s.lineTo(0.28, 1.44); s.lineTo(0.88, 0.90);
    }, 1.5, 0.08, glass);
    box(1.52, 0.055, 1.4, pearl, -0.48, 1.44, 0, bodyRig);
    box(1.48, 0.02, 0.26, accent, -0.48, 1.47, 0, bodyRig);
    box(0.88, 0.022, 0.28, accent, 1.42, 0.86, 0, bodyRig).rotation.z = -0.14;
    for (const s of [-1, 1]) {
      box(0.7, 0.06, 0.08, glossBlack, 0.56, 1.16, s * 0.71, bodyRig).rotation.z = -0.73;
      box(0.08, 0.52, 0.06, glossBlack, -0.34, 1.16, s * 0.73, bodyRig);
      box(0.42, 0.52, 0.08, pearl, -1.42, 1.16, s * 0.72, bodyRig).rotation.z = -0.44;
      const decal = add(new THREE.PlaneGeometry(1.78, 0.56), liveryMat, P(-0.04, 0.58, s * 0.928), bodyRig);
      if (s < 0) decal.rotation.y = Math.PI;
      for (const wx of [rx, fx]) {
        add(new THREE.TorusGeometry(archR + 0.015, 0.058, 8, 22, Math.PI), satinBlack, P(wx, archY, s * 0.92), bodyRig);
        box(0.026, 0.34, 0.25, red, wx - 0.34, 0.22, s * 0.88, bodyRig);
      }
      box(1.78, 0.08, 0.16, satinBlack, 0, 0.23, s * 0.93, bodyRig);
      box(1.66, 0.02, 0.03, red, 0, 0.25, s * 1.0, bodyRig);
      box(0.18, 0.09, 0.18, glossBlack, 0.56, 0.93, s * 0.96, bodyRig);
    }
    box(0.5, 0.042, 1.98, satinBlack, 1.98, 0.2, 0, bodyRig);
    box(0.12, 0.22, 1.18, meshMat, 2.04, 0.44, 0, bodyRig);
    box(0.08, 0.12, 1.08, meshMat, 2.06, 0.68, 0, bodyRig);
    for (const lz of [-0.34, -0.115, 0.115, 0.34]) {
      add(new THREE.CylinderGeometry(0.084, 0.088, 0.09, 14), glossBlack, P(2.06, 0.68, lz), bodyRig).rotation.z = Math.PI / 2;
      add(new THREE.CylinderGeometry(0.072, 0.072, 0.03, 14), ledAmber, P(2.105, 0.68, lz), bodyRig).rotation.z = Math.PI / 2;
    }
    for (const s of [-1, 1]) {
      const hl = new THREE.Group(); hl.position.set(1.94, 0.69, s * 0.68); hl.rotation.z = -0.14; bodyRig.add(hl);
      box(0.24, 0.08, 0.42, glossBlack, 0, 0, 0, hl);
      box(0.09, 0.025, 0.38, ledWhite, 0.085, -0.015, 0, hl);
    }
    extrudeArched(s => { s.moveTo(-0.34, 1.45); s.lineTo(0.14, 1.44); s.lineTo(0.1, 1.56); s.lineTo(-0.34, 1.49); }, 0.42, 0.04, glossBlack);
    box(0.42, 0.05, 1.66, glossBlack, -1.52, 1.52, 0, bodyRig).rotation.z = -0.14;
    for (const s of [-1, 1]) {
      box(0.32, 0.16, 0.035, red, -1.52, 1.52, s * 0.84, bodyRig);
      box(0.16, 0.2, 0.045, glossBlack, -1.36, 1.44, s * 0.46, bodyRig);
      box(0.11, 0.11, 0.56, glossBlack, -1.99, 0.8, s * 0.62, bodyRig);
      box(0.06, 0.045, 0.48, tailMat, -2.03, 0.8, s * 0.62, bodyRig);
    }
    box(0.28, 0.22, 1.58, glossBlack, -1.96, 0.32, 0, bodyRig);
    for (const ez of [-0.46, 0.46]) add(new THREE.CylinderGeometry(0.054, 0.054, 0.2, 14), alu, P(-2.06, 0.3, ez), bodyRig).rotation.z = Math.PI / 2;
    for (const [wx, isFront] of [[rx, false], [fx, true]] as const) {
      for (const s of [-1, 1]) {
        const steer = new THREE.Group(); steer.position.set(wx, archY, s * 0.93); root.add(steer);
        add(new THREE.CylinderGeometry(0.185, 0.185, 0.032, 18), rotorMat, P(0, 0, s * 0.025), steer).rotation.x = Math.PI / 2;
        box(0.095, 0.18, 0.072, cageMat, isFront ? -0.15 : 0.15, 0.02, s * 0.055, steer).rotation.z = isFront ? 0.22 : -0.22;
        const spin = new THREE.Group(); steer.add(spin);
        add(new THREE.TorusGeometry(0.282, 0.095, 14, 28), PALETTE.TYRE, null, spin).scale.z = 1.66;
        add(new THREE.TorusGeometry(0.242, 0.015, 8, 24), bronze, P(0, 0, s * 0.12), spin);
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2;
          for (const d of [-0.14, 0.14]) box(0.022, 0.2, 0.025, bronze, Math.cos(a + d) * 0.125, Math.sin(a + d) * 0.125, s * 0.105, spin).rotation.z = a + d + Math.PI / 2;
        }
        if (isFront) steerGroups.push(steer);
        spinGroups.push(spin);
      }
    }
    const updateTurbo = attachTurboFx(bodyRig, [[-2.14, 0.3, -0.46], [-2.14, 0.3, 0.46]], '#ff6429', 1.18, 0.12);
    root.traverse(o => { if (o instanceof THREE.Mesh) o.castShadow = o.receiveShadow = true; });
    root.userData['setPose'] = (steerAngle: number, spinAngle: number, braking: boolean, reversing: boolean, boosting = false) => {
      for (const st of steerGroups) st.rotation.y = -steerAngle * 0.55;
      for (const sp of spinGroups) sp.rotation.z = -spinAngle;
      bodyRig.rotation.x += (steerAngle * 0.095 - bodyRig.rotation.x) * 0.18;
      bodyRig.rotation.z += ((boosting ? 0.045 : braking ? -0.05 : reversing ? 0.03 : 0) - bodyRig.rotation.z) * 0.18;
      tailMat.emissive.set(reversing ? '#f5fbff' : '#e60016');
      tailMat.emissiveIntensity = braking ? 4.0 : boosting ? 2.4 : 1.65;
      updateTurbo(boosting);
    };
    return root;
  }

  if (kind === 5) {
    // ===== 6. FROSTBITE — EXACT 1:1 PORT FROM frostbite-3d/index.html =====
    const tc = document.createElement('canvas'); tc.width = 128; tc.height = 64;
    const tg = tc.getContext('2d')!;
    tg.fillStyle = '#181818'; tg.fillRect(0, 0, 128, 64); tg.fillStyle = '#c8c8c8';
    for (let x = 0; x < 128; x += 16) { tg.fillRect(x + 1, 2, 10, 16); tg.fillRect(x + 6, 22, 10, 20); tg.fillRect(x + 1, 46, 10, 16); }
    const treadTex = new THREE.CanvasTexture(tc); treadTex.wrapS = treadTex.wrapT = THREE.RepeatWrapping; treadTex.repeat.set(7, 1);

    const limePaint = new THREE.MeshPhysicalMaterial({ color: color || '#6fb800', metalness: 0.64, roughness: 0.2, clearcoat: 1.0, clearcoatRoughness: 0.05 });
    const steelMatte = new THREE.MeshStandardMaterial({ color: '#1a1e22', metalness: 0.36, roughness: 0.56 });
    const polymer = new THREE.MeshStandardMaterial({ color: '#14171b', metalness: 0.12, roughness: 0.76 });
    const brushedSteel = new THREE.MeshStandardMaterial({ color: '#9aa7b6', metalness: 0.86, roughness: 0.28 });
    const exhaustTipMat = new THREE.MeshStandardMaterial({ color: '#4c7ad9', metalness: 0.94, roughness: 0.2 });
    const springMat = new THREE.MeshStandardMaterial({ color: '#9fe62e', metalness: 0.45, roughness: 0.28 });
    const rubberMat = new THREE.MeshStandardMaterial({ color: '#111316', roughness: 0.9, metalness: 0.04, bumpMap: treadTex, bumpScale: 0.032 });
    const satinRim = new THREE.MeshStandardMaterial({ color: '#191c20', metalness: 0.68, roughness: 0.34 });
    const caliperLime = new THREE.MeshPhysicalMaterial({ color: '#84cc16', metalness: 0.48, roughness: 0.24, clearcoat: 0.88 });
    const ledAmber = new THREE.MeshStandardMaterial({ color: '#fef08a', emissive: '#f59e0b', emissiveIntensity: 2.0 });
    const tailMat = new THREE.MeshStandardMaterial({ color: '#dc2626', emissive: '#b91c1c', emissiveIntensity: 1.9 });
    const fX = 1.34, rX = -1.30, wR = 0.44, wW = 0.34, track = 0.94;

    const addCoilover = (top: THREE.Vector3, bot: THREE.Vector3) => {
      rod(top, bot, 0.028, alu, bodyRig);
      const len = top.distanceTo(bot);
      const dir = bot.clone().sub(top).normalize();
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i <= 70; i++) {
        const t = i / 70, ang = t * 6.5 * Math.PI * 2;
        pts.push(new THREE.Vector3(Math.cos(ang) * 0.056, t * len * 0.68, Math.sin(ang) * 0.056));
      }
      const sp = add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 70, 0.011, 8, false), springMat, null, bodyRig);
      sp.position.copy(top).addScaledVector(dir, len * 0.14);
      sp.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
    };
    const addFender = (cx: number, cy: number, z: number, radius: number, a0: number, a1: number, width: number) => {
      const m = extrudeArched(sh => {
        sh.absarc(cx, cy, radius + 0.055, a0, a1, false);
        sh.absarc(cx, cy, radius, a1, a0, true);
        sh.closePath();
      }, width, 0.022, limePaint);
      m.position.z = z;
    };

    // 1. Sculpted lower monocoque tub & curved skid plate
    extrudeArched(s => {
      s.moveTo(-1.72, 0.48); s.lineTo(-1.26, 0.42); s.lineTo(1.22, 0.42);
      s.quadraticCurveTo(1.66, 0.46, 1.84, 0.64); s.lineTo(1.80, 0.72); s.lineTo(-1.66, 0.72); s.closePath();
    }, 1.18, 0.06, steelMatte);
    extrudeArched(s => {
      s.moveTo(0.95, 0.41); s.lineTo(1.38, 0.42); s.quadraticCurveTo(1.74, 0.48, 1.88, 0.66);
      s.lineTo(1.82, 0.70); s.quadraticCurveTo(1.68, 0.54, 1.36, 0.48); s.lineTo(0.95, 0.46); s.closePath();
    }, 0.88, 0.018, alu);

    // 2. Curved nose, sweeping side pods, intakes & wheel-hugging fenders
    extrudeArched(s => {
      s.moveTo(0.56, 0.96); s.quadraticCurveTo(1.18, 0.98, 1.66, 0.84);
      s.quadraticCurveTo(1.88, 0.76, 1.86, 0.66); s.lineTo(1.64, 0.62); s.lineTo(0.62, 0.68); s.closePath();
    }, 0.92, 0.065, limePaint);
    for (const s of [-1, 1]) {
      const pod = extrudeArched(sh => {
        sh.moveTo(-1.05, 0.50); sh.lineTo(0.76, 0.50); sh.quadraticCurveTo(0.96, 0.62, 0.88, 0.88);
        sh.lineTo(0.54, 0.92); sh.quadraticCurveTo(0.18, 0.82, -0.35, 0.82);
        sh.quadraticCurveTo(-0.78, 0.84, -1.04, 1.02); sh.lineTo(-1.42, 0.98); sh.lineTo(-1.26, 0.54); sh.closePath();
      }, 0.24, 0.048, limePaint);
      pod.position.z = s * 0.60;
      box(0.42, 0.16, 0.08, polymer, -0.74, 0.80, s * 0.71, bodyRig).rotation.z = -0.18;
      addFender(fX, wR, s * 0.90, wR + 0.075, Math.PI * 0.26, Math.PI * 0.84, 0.34);
      addFender(rX, wR, s * 0.90, wR + 0.075, Math.PI * 0.18, Math.PI * 0.76, 0.36);
      box(0.14, 0.085, 0.26, steelMatte, 1.78, 0.82, s * 0.36, bodyRig).rotation.z = -0.24;
      box(0.06, 0.052, 0.22, ledWhite, 1.84, 0.81, s * 0.36, bodyRig).rotation.z = -0.24;
    }

    // 3. Curved roof cap, solid black windshield visor & FULL tubular roll cage w/ X-bracing
    extrudeArched(s => {
      s.moveTo(-0.88, 1.49); s.quadraticCurveTo(-0.30, 1.62, 0.24, 1.54); s.lineTo(0.24, 1.48); s.lineTo(-0.88, 1.46); s.closePath();
    }, 0.98, 0.032, limePaint);
    extrudeArched(s => {
      s.moveTo(0.24, 1.51); s.lineTo(0.76, 1.00); s.lineTo(0.72, 0.96); s.lineTo(0.20, 1.47); s.closePath();
    }, 0.94, 0.02, glass);
    const rT = 0.034;
    for (const s of [-1, 1]) {
      rod(P(0.80, 0.94, s * 0.50), P(0.22, 1.50, s * 0.47), rT, steelMatte, bodyRig);
      rod(P(0.22, 1.50, s * 0.47), P(-0.82, 1.50, s * 0.47), rT, steelMatte, bodyRig);
      rod(P(-0.82, 1.50, s * 0.47), P(-0.86, 0.62, s * 0.52), rT, steelMatte, bodyRig);
      rod(P(-0.82, 1.50, s * 0.47), P(-1.72, 1.02, s * 0.46), rT, steelMatte, bodyRig);
      rod(P(0.68, 0.66, s * 0.56), P(-0.78, 0.88, s * 0.54), rT * 0.82, steelMatte, bodyRig);
    }
    rod(P(0.22, 1.50, -0.47), P(0.22, 1.50, 0.47), rT, steelMatte, bodyRig);
    rod(P(-0.82, 1.50, -0.47), P(-0.82, 1.50, 0.47), rT, steelMatte, bodyRig);
    rod(P(-0.82, 1.50, -0.47), P(-0.86, 0.82, 0.50), rT * 0.72, steelMatte, bodyRig);
    rod(P(-0.82, 1.50, 0.47), P(-0.86, 0.82, -0.50), rT * 0.72, steelMatte, bodyRig);

    // Front bull-bar w/ twin amber aux lamps & roof LED bar
    rod(P(1.76, 0.56, -0.44), P(1.92, 0.78, -0.32), 0.026, steelMatte, bodyRig);
    rod(P(1.76, 0.56, 0.44), P(1.92, 0.78, 0.32), 0.026, steelMatte, bodyRig);
    rod(P(1.92, 0.78, -0.36), P(1.92, 0.78, 0.36), 0.026, steelMatte, bodyRig);
    for (const lz of [-0.15, 0.15]) {
      add(new THREE.CylinderGeometry(0.064, 0.068, 0.08, 14), steelMatte, P(1.92, 0.86, lz), bodyRig).rotation.z = Math.PI / 2;
      add(new THREE.CylinderGeometry(0.052, 0.052, 0.03, 14), ledAmber, P(1.96, 0.86, lz), bodyRig).rotation.z = Math.PI / 2;
    }
    box(0.10, 0.055, 0.74, steelMatte, 0.24, 1.56, 0, bodyRig);
    box(0.04, 0.036, 0.68, ledWhite, 0.28, 1.56, 0, bodyRig);

    // 4. Sculpted rear engine shroud, 6 radiator louvers, swept exhaust, curved airfoil wing & tail lamps
    extrudeArched(s => {
      s.moveTo(-1.74, 0.90); s.lineTo(-1.62, 1.12); s.lineTo(-1.02, 1.18); s.lineTo(-0.88, 0.78); s.lineTo(-1.66, 0.72); s.closePath();
    }, 0.78, 0.045, brushedSteel);
    for (let i = 0; i < 6; i++) box(0.04, 0.025, 0.64, polymer, -1.68 + i * 0.08, 1.14, 0, bodyRig);
    rod(P(-1.18, 0.84, 0.34), P(-1.76, 0.78, 0.38), 0.042, brushedSteel, bodyRig);
    rod(P(-1.76, 0.78, 0.38), P(-1.92, 0.78, 0.38), 0.052, exhaustTipMat, bodyRig);
    const wing = extrudeArched(s => {
      s.moveTo(-0.16, 0); s.quadraticCurveTo(0.02, 0.045, 0.16, 0.015);
      s.lineTo(0.16, -0.01); s.lineTo(-0.16, -0.02); s.closePath();
    }, 1.48, 0.012, limePaint);
    wing.position.set(-1.64, 1.38, 0); wing.rotation.z = -0.18;
    for (const s of [-1, 1]) {
      box(0.24, 0.30, 0.036, steelMatte, -1.58, 1.24, s * 0.44, bodyRig);
      box(0.08, 0.065, 0.32, tailMat, -1.78, 0.96, s * 0.46, bodyRig);
    }

    // 5. Open cockpit: 2 bucket seats, lime racing harnesses & steering wheel!
    for (const s of [-1, 1]) {
      box(0.42, 0.10, 0.34, polymer, -0.22, 0.64, s * 0.26, bodyRig);
      box(0.10, 0.48, 0.32, polymer, -0.44, 0.88, s * 0.26, bodyRig).rotation.z = 0.22;
      for (const hz of [-0.075, 0.075]) {
        box(0.035, 0.38, 0.042, springMat, -0.38, 0.92, s * 0.26 + hz, bodyRig).rotation.z = 0.22;
      }
    }
    const stWheel = add(new THREE.TorusGeometry(0.13, 0.018, 10, 22), polymer, P(0.32, 0.92, 0.26), bodyRig);
    stWheel.rotation.y = Math.PI / 2;

    // 6. Exposed double-wishbone suspension, helical coilovers & 18" beadlock wheels w/ 12 bolts!
    for (const [wx, isFront] of [[rX, false], [fX, true]] as const) {
      for (const s of [-1, 1]) {
        const inZ = s * 0.42, hubZ = s * (track - 0.12);
        rod(P(wx + 0.16, 0.48, inZ), P(wx, 0.38, hubZ), 0.024, steelMatte, bodyRig);
        rod(P(wx - 0.16, 0.48, inZ), P(wx, 0.38, hubZ), 0.024, steelMatte, bodyRig);
        rod(P(wx + 0.12, 0.68, inZ), P(wx, 0.58, hubZ), 0.02, brushedSteel, bodyRig);
        rod(P(wx - 0.12, 0.68, inZ), P(wx, 0.58, hubZ), 0.02, brushedSteel, bodyRig);
        addCoilover(P(wx, 1.02, s * 0.44), P(wx, 0.42, s * 0.78));

        const steer = new THREE.Group(); steer.position.set(wx, wR, s * track); root.add(steer);
        add(new THREE.CylinderGeometry(0.19, 0.19, 0.036, 22), rotorMat, P(0, 0, -s * 0.06), steer).rotation.x = Math.PI / 2;
        box(0.10, 0.19, 0.072, caliperLime, isFront ? -0.15 : 0.15, 0.02, -s * 0.035, steer).rotation.z = isFront ? 0.2 : -0.2;
        const spin = new THREE.Group(); steer.add(spin);
        const tubeR = 0.155;
        const tire = add(new THREE.TorusGeometry(wR - tubeR, tubeR, 18, 34), rubberMat, null, spin);
        tire.scale.z = wW / (tubeR * 2);
        add(new THREE.TorusGeometry(0.245, 0.022, 10, 28), alu, P(0, 0, s * (wW / 2 - 0.012)), spin);
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2;
          box(0.052, 0.22, 0.032, satinRim, Math.cos(a) * 0.125, Math.sin(a) * 0.125, s * (wW / 2 - 0.025), spin).rotation.z = a + Math.PI / 2;
        }
        for (let b = 0; b < 12; b++) {
          const a = (b / 12) * Math.PI * 2;
          add(new THREE.SphereGeometry(0.012, 5, 5), alu, P(Math.cos(a) * 0.245, Math.sin(a) * 0.245, s * (wW / 2 + 0.008)), spin);
        }
        if (isFront) steerGroups.push(steer);
        spinGroups.push(spin);
      }
    }

    const updateTurbo = attachTurboFx(bodyRig, [[-1.96, 0.78, 0.38]], '#84cc16', 1.25, 0.13);
    root.traverse(o => { if (o instanceof THREE.Mesh) o.castShadow = o.receiveShadow = true; });
    root.userData['setPose'] = (steerAngle: number, spinAngle: number, braking: boolean, reversing: boolean, boosting = false) => {
      for (const st of steerGroups) st.rotation.y = -steerAngle * 0.55;
      for (const sp of spinGroups) sp.rotation.z = -spinAngle;
      bodyRig.rotation.x += (steerAngle * 0.09 - bodyRig.rotation.x) * 0.2;
      bodyRig.rotation.z += ((boosting ? 0.045 : braking ? -0.045 : reversing ? 0.028 : 0) - bodyRig.rotation.z) * 0.2;
      tailMat.emissive.set(reversing ? '#f5fbff' : '#b91c1c');
      tailMat.emissiveIntensity = braking ? 4.0 : boosting ? 2.6 : 1.9;
      updateTurbo(boosting);
    };
    return root;
  }

  if (kind === 6) {
    // ===== 7. GHOSTLINE — Concept Stealth Electric Hypercar =====
    const liquidSilver = new THREE.MeshPhysicalMaterial({ color: color || '#c9d4e0', metalness: 0.9, roughness: 0.16, clearcoat: 1.0, clearcoatRoughness: 0.04 });
    const darkCarbon = new THREE.MeshPhysicalMaterial({ color: '#101319', metalness: 0.45, roughness: 0.24, clearcoat: 0.88 });
    const voidBlack = new THREE.MeshStandardMaterial({ color: '#06080c', metalness: 0.25, roughness: 0.68 });
    const cyanLed = new THREE.MeshStandardMaterial({ color: '#e0ffff', emissive: '#00f0ff', emissiveIntensity: 3.0 });
    const tailMat = new THREE.MeshStandardMaterial({ color: '#ff1828', emissive: '#dc2626', emissiveIntensity: 1.9 });
    const copperBrake = new THREE.MeshStandardMaterial({ color: '#b4692b', metalness: 0.86, roughness: 0.28 });
    const tireMat = new THREE.MeshStandardMaterial({ color: '#0e1014', roughness: 0.9, metalness: 0.04 });
    const fX = 1.44, rX = -1.36, fR = 0.39, rR = 0.415, fArch = fR + 0.032, rArch = rR + 0.032;

    extrudeArched(s => {
      s.moveTo(-2.22, 0.16); s.lineTo(-1.82, 0.12); s.lineTo(1.78, 0.12); s.lineTo(2.42, 0.36);
      s.quadraticCurveTo(1.88, 0.62, 0.96, 0.78); s.quadraticCurveTo(0.28, 0.98, -0.52, 0.98);
      s.quadraticCurveTo(-1.38, 0.96, -2.18, 0.74); s.lineTo(-2.30, 0.44); s.closePath();
    }, 1.24, 0.055, liquidSilver);
    extrudeArched(s => {
      s.moveTo(-2.06, 0.80); s.quadraticCurveTo(-1.26, 1.02, -0.44, 1.08); s.lineTo(-0.08, 1.10);
      s.quadraticCurveTo(0.56, 0.98, 1.28, 0.78); s.lineTo(2.38, 0.44); s.lineTo(2.28, 0.38);
      s.lineTo(1.18, 0.66); s.lineTo(-0.34, 0.92); s.closePath();
    }, 0.42, 0.025, darkCarbon);
    extrudeArched(s => {
      s.moveTo(-1.08, 0.72); s.quadraticCurveTo(-0.34, 1.03, 0.28, 0.98);
      s.quadraticCurveTo(0.92, 0.88, 1.38, 0.64); s.lineTo(0.96, 0.60); s.lineTo(-0.98, 0.64); s.closePath();
    }, 1.36, 0.055, glass);

    for (const s of [-1, 1]) {
      extrudeArched(ff => {
        ff.moveTo(fX - fArch - 0.04, 0.14); ff.lineTo(fX - fArch, 0.14); archCut(ff, fX, fR, fArch);
        ff.lineTo(2.22, 0.14); ff.lineTo(2.38, 0.44); ff.quadraticCurveTo(1.88, 0.80, 1.40, 0.88);
        ff.quadraticCurveTo(0.98, 0.86, 0.72, 0.66); ff.closePath();
      }, 0.44, 0.042, liquidSilver).position.z = s * 0.84;
      extrudeArched(rh => {
        rh.moveTo(-2.22, 0.22); rh.lineTo(rX - rArch, 0.16); archCut(rh, rX, rR, rArch);
        rh.lineTo(rX + rArch + 0.18, 0.14); rh.lineTo(-0.34, 0.56); rh.lineTo(-0.72, 0.84);
        rh.quadraticCurveTo(-1.38, 0.94, -2.08, 0.82); rh.quadraticCurveTo(-2.26, 0.72, -2.24, 0.42); rh.closePath();
      }, 0.46, 0.048, liquidSilver).position.z = s * 0.85;
      extrudeArched(t => {
        t.moveTo(0.76, 0.24); t.lineTo(0.84, 0.66); t.lineTo(-0.56, 0.78); t.lineTo(-0.88, 0.24); t.closePath();
      }, 0.18, 0.015, voidBlack).position.z = s * 0.76;
      rod(P(0.46, 0.92, s * 0.56), P(-0.94, 0.88, s * 0.74), 0.042, liquidSilver, bodyRig);
      rod(P(0.56, 0.21, s * 1.02), P(0.78, 0.31, s * 1.00), 0.015, cyanLed, bodyRig);
      rod(P(-0.56, 0.22, s * 1.02), P(-0.76, 0.35, s * 1.00), 0.015, cyanLed, bodyRig);
      rod(P(2.42, 0.46, s * 1.06), P(1.98, 0.60, s * 1.07), 0.020, cyanLed, bodyRig);
      rod(P(2.42, 0.46, s * 1.06), P(2.20, 0.19, s * 1.07), 0.018, cyanLed, bodyRig);
      rod(P(2.42, 0.46, s * 1.06), P(2.06, 0.49, s * 0.68), 0.016, cyanLed, bodyRig);
    }

    box(0.42, 0.24, 1.56, voidBlack, 2.14, 0.24, 0, bodyRig);
    box(0.26, 0.045, 1.88, liquidSilver, -2.22, 0.80, 0, bodyRig).rotation.z = -0.22;
    for (let i = -7; i <= 7; i++) box(0.05, 0.028, 0.10, tailMat, -2.29, 0.68, i * 0.115, bodyRig);
    box(0.36, 0.26, 1.84, darkCarbon, -2.14, 0.25, 0, bodyRig);
    for (let i = -3; i <= 3; i++) box(0.40, 0.20, 0.024, liquidSilver, -2.16, 0.23, i * 0.22, bodyRig).rotation.z = 0.18;

    for (const [wx, r, w, isFront] of [[rX, rR, 0.36, false], [fX, fR, 0.31, true]] as const) {
      for (const s of [-1, 1]) {
        const steer = new THREE.Group(); steer.position.set(wx, r, s * (isFront ? 0.94 : 0.96)); root.add(steer);
        add(new THREE.CylinderGeometry(r * 0.66, r * 0.66, 0.036, 22), copperBrake, P(0, 0, s * (w / 2 - 0.095)), steer).rotation.x = Math.PI / 2;
        const spin = new THREE.Group(); steer.add(spin);
        const tubeR = r * 0.115;
        const tire = add(new THREE.TorusGeometry(r - tubeR, tubeR, 14, 30), tireMat, null, spin);
        tire.scale.z = w / (tubeR * 2);
        add(new THREE.TorusGeometry(r * 0.84, 0.018, 8, 28), alu, P(0, 0, s * (w / 2 - 0.008)), spin);
        add(new THREE.TorusGeometry(r * 0.44, 0.026, 6, 6), alu, P(0, 0, s * (w / 2 - 0.016)), spin);
        for (let i = 0; i < 6; i++) {
          const ang = (i / 6) * Math.PI * 2;
          box(r * 0.48, 0.072, 0.032, i % 2 === 0 ? alu : darkCarbon, Math.cos(ang) * r * 0.62, Math.sin(ang) * r * 0.62, s * (w / 2 - 0.018), spin).rotation.z = ang + s * 0.25;
        }
        add(new THREE.CylinderGeometry(0.068, 0.078, 0.04, 6), darkCarbon, P(0, 0, s * (w / 2 - 0.014)), spin).rotation.x = Math.PI / 2;
        if (isFront) steerGroups.push(steer);
        spinGroups.push(spin);
      }
    }

    const updateTurbo = attachTurboFx(bodyRig, [[-2.34, 0.34, -0.56], [-2.34, 0.34, -0.20], [-2.34, 0.34, 0.20], [-2.34, 0.34, 0.56]], '#00f0ff', 1.3, 0.13);
    root.traverse(o => { if (o instanceof THREE.Mesh) o.castShadow = o.receiveShadow = true; });
    root.userData['setPose'] = (steerAngle: number, spinAngle: number, braking: boolean, reversing: boolean, boosting = false) => {
      for (const st of steerGroups) st.rotation.y = -steerAngle * 0.55;
      for (const sp of spinGroups) sp.rotation.z = -spinAngle;
      bodyRig.rotation.x += (steerAngle * 0.06 - bodyRig.rotation.x) * 0.2;
      bodyRig.rotation.z += ((boosting ? 0.032 : braking ? -0.034 : reversing ? 0.02 : 0) - bodyRig.rotation.z) * 0.2;
      tailMat.emissive.set(reversing ? '#f5fbff' : '#dc2626');
      tailMat.emissiveIntensity = braking ? 4.0 : boosting ? 2.6 : 1.9;
      updateTurbo(boosting);
    };
    return root;
  }

  if (kind === 7) {
    // ===== 8. ICEBREAKER — #63 Elite Track Hypercar =====
    const crimson = new THREE.MeshPhysicalMaterial({ color: color || '#a31018', metalness: 0.78, roughness: 0.16, clearcoat: 1.0, clearcoatRoughness: 0.04 });
    const carbon = new THREE.MeshPhysicalMaterial({ color: '#1a1c22', metalness: 0.34, roughness: 0.24, clearcoat: 0.92 });
    const voidBlack = new THREE.MeshStandardMaterial({ color: '#07080b', metalness: 0.2, roughness: 0.72 });
    const caliperRed = new THREE.MeshPhysicalMaterial({ color: '#dc2626', metalness: 0.48, roughness: 0.24, clearcoat: 0.9 });
    const tailMat = new THREE.MeshStandardMaterial({ color: '#ff1022', emissive: '#dc2626', emissiveIntensity: 2.0 });
    const tireMat = new THREE.MeshStandardMaterial({ color: '#0f1014', roughness: 0.9, metalness: 0.04 });
    const nc = document.createElement('canvas'); nc.width = 256; nc.height = 128;
    const ng = nc.getContext('2d')!;
    ng.font = 'italic 900 104px Segoe UI, sans-serif'; ng.textAlign = 'center'; ng.textBaseline = 'middle';
    ng.lineWidth = 14; ng.strokeStyle = '#ffffff'; ng.strokeText('63', 128, 66);
    ng.fillStyle = '#09090b'; ng.fillText('63', 128, 66);
    const numTex = new THREE.CanvasTexture(nc); numTex.colorSpace = THREE.SRGBColorSpace;
    const numMat = new THREE.MeshBasicMaterial({ map: numTex, transparent: true, polygonOffset: true, polygonOffsetFactor: -1 });
    const fX = 1.42, rX = -1.36, fR = 0.365, rR = 0.395, fArch = fR + 0.038, rArch = rR + 0.04;

    extrudeArched(s => {
      s.moveTo(-2.26, 0.24); s.lineTo(rX - rArch, 0.18); archCut(s, rX, rR, rArch);
      s.lineTo(fX - fArch, 0.15); archCut(s, fX, fR, fArch); s.lineTo(2.24, 0.14);
      s.quadraticCurveTo(2.46, 0.20, 2.40, 0.34); s.quadraticCurveTo(2.02, 0.56, 1.38, 0.72);
      s.lineTo(0.76, 0.70); s.lineTo(-1.08, 0.76); s.quadraticCurveTo(-1.58, 0.88, -2.14, 0.80);
      s.quadraticCurveTo(-2.34, 0.70, -2.30, 0.44); s.closePath();
    }, 1.72, 0.055, crimson);
    box(0.76, 0.038, 2.12, carbon, 2.22, 0.135, 0, bodyRig);
    box(0.14, 0.032, 2.02, alu, 2.44, 0.32, 0, bodyRig);
    box(0.32, 0.14, 1.36, voidBlack, 2.28, 0.23, 0, bodyRig);
    for (const s of [-1, 1]) box(0.54, 0.06, 0.38, carbon, 1.18, 0.69, s * 0.28, bodyRig).rotation.set(0, s * -0.14, -0.22);
    const hd = add(new THREE.PlaneGeometry(0.68, 0.36), numMat, P(1.78, 0.615, 0), bodyRig);
    hd.rotation.set(-Math.PI / 2, 0.28, Math.PI / 2, 'YXZ');

    for (const s of [-1, 1]) {
      extrudeArched(ff => {
        ff.moveTo(fX - fArch - 0.14, 0.18); ff.lineTo(fX - fArch, 0.15); archCut(ff, fX, fR, fArch + 0.01);
        ff.lineTo(2.30, 0.15); ff.quadraticCurveTo(2.38, 0.42, 1.98, 0.62); ff.quadraticCurveTo(1.48, 0.80, 0.90, 0.68); ff.closePath();
      }, 0.30, 0.038, crimson).position.z = s * 0.92;
      extrudeArched(rh => {
        rh.moveTo(-2.22, 0.22); rh.lineTo(rX - rArch, 0.18); archCut(rh, rX, rR, rArch + 0.01);
        rh.lineTo(rX + rArch + 0.30, 0.18); rh.lineTo(-0.54, 0.72); rh.lineTo(-0.96, 0.84);
        rh.quadraticCurveTo(-1.58, 0.92, -2.14, 0.82); rh.quadraticCurveTo(-2.28, 0.70, -2.26, 0.40); rh.closePath();
      }, 0.36, 0.044, carbon).position.z = s * 0.93;
      box(0.68, 0.34, 0.08, voidBlack, -0.36, 0.46, s * 0.84, bodyRig);
      box(2.04, 0.06, 0.18, carbon, 0.04, 0.15, s * 0.99, bodyRig);
      box(0.12, 0.34, 0.04, carbon, 0.98, 0.30, s * 1.03, bodyRig);
      const dd = add(new THREE.PlaneGeometry(0.62, 0.32), numMat, P(0.32, 0.50, s * 0.885), bodyRig);
      if (s < 0) dd.rotation.y = Math.PI;
      add(new THREE.CylinderGeometry(0.082, 0.088, 0.10, 6), alu, P(2.43, 0.24, s * 0.72), bodyRig).rotation.z = Math.PI / 2;
      add(new THREE.CylinderGeometry(0.056, 0.056, 0.04, 6), ledWhite, P(2.47, 0.24, s * 0.72), bodyRig).rotation.z = Math.PI / 2;
      box(0.38, 0.028, 0.16, ledWhite, 2.02, 0.59, s * 0.82, bodyRig).rotation.z = -0.32;
      box(0.16, 0.055, 0.14, carbon, 0.68, 0.78, s * 1.03, bodyRig);
    }

    extrudeArched(c => {
      c.moveTo(-1.08, 0.70); c.quadraticCurveTo(-0.34, 1.12, 0.28, 1.08);
      c.quadraticCurveTo(0.86, 0.96, 1.22, 0.64); c.closePath();
    }, 1.22, 0.072, glass);
    box(0.78, 0.05, 0.88, carbon, -0.24, 1.10, 0, bodyRig);
    box(0.44, 0.11, 0.32, carbon, -0.26, 1.16, 0, bodyRig);

    box(0.38, 0.04, 2.12, carbon, -2.14, 1.24, 0, bodyRig).rotation.z = -0.14;
    for (const s of [-1, 1]) {
      box(0.24, 0.48, 0.042, carbon, -2.02, 1.00, s * 0.46, bodyRig).rotation.z = -0.24;
      box(0.50, 0.24, 0.032, carbon, -2.14, 1.22, s * 1.06, bodyRig);
      box(0.42, 0.018, 0.036, alu, -2.14, 1.30, s * 1.065, bodyRig);
    }

    box(0.14, 0.44, 1.92, carbon, -2.26, 0.56, 0, bodyRig);
    box(0.06, 0.042, 1.76, tailMat, -2.32, 0.68, 0, bodyRig);
    add(new THREE.CylinderGeometry(0.115, 0.115, 0.26, 18), alu, P(-2.32, 0.44, 0), bodyRig).rotation.z = Math.PI / 2;
    add(new THREE.CylinderGeometry(0.095, 0.095, 0.27, 16), voidBlack, P(-2.325, 0.44, 0), bodyRig).rotation.z = Math.PI / 2;
    box(0.40, 0.24, 1.86, carbon, -2.14, 0.24, 0, bodyRig);
    for (let i = -3; i <= 3; i++) box(0.44, 0.19, 0.026, carbon, -2.16, 0.22, i * 0.24, bodyRig).rotation.z = 0.16;

    for (const [wx, r, w, isFront] of [[rX, rR, 0.365, false], [fX, fR, 0.295, true]] as const) {
      for (const s of [-1, 1]) {
        const steer = new THREE.Group(); steer.position.set(wx, r, s * (isFront ? 0.92 : 0.96)); root.add(steer);
        add(new THREE.CylinderGeometry(r * 0.64, r * 0.64, 0.038, 22), rotorMat, P(0, 0, s * (w / 2 - 0.088)), steer).rotation.x = Math.PI / 2;
        box(0.115, 0.22, 0.08, caliperRed, isFront ? -r * 0.45 : r * 0.45, 0.03, s * (w / 2 - 0.065), steer).rotation.z = isFront ? 0.2 : -0.2;
        const spin = new THREE.Group(); steer.add(spin);
        const tubeR = r * 0.145;
        const tire = add(new THREE.TorusGeometry(r - tubeR, tubeR, 14, 30), tireMat, null, spin);
        tire.scale.z = w / (tubeR * 2);
        add(new THREE.TorusGeometry(r * 0.77, 0.015, 8, 28), alu, P(0, 0, s * (w / 2 - 0.002)), spin);
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2;
          for (const d of [-0.14, 0.14]) box(r * 0.66, 0.026, 0.024, glossBlack, Math.cos(a + d) * r * 0.42, Math.sin(a + d) * r * 0.42, s * (w / 2 - 0.018), spin).rotation.z = a + d;
        }
        add(new THREE.CylinderGeometry(0.052, 0.06, 0.04, 8), caliperRed, P(0, 0, s * (w / 2 - 0.006)), spin).rotation.x = Math.PI / 2;
        if (isFront) steerGroups.push(steer);
        spinGroups.push(spin);
      }
    }

    const updateTurbo = attachTurboFx(bodyRig, [[-2.42, 0.44, 0]], '#ff3b1f', 1.45, 0.18);
    root.traverse(o => { if (o instanceof THREE.Mesh) o.castShadow = o.receiveShadow = true; });
    root.userData['setPose'] = (steerAngle: number, spinAngle: number, braking: boolean, reversing: boolean, boosting = false) => {
      for (const st of steerGroups) st.rotation.y = -steerAngle * 0.55;
      for (const sp of spinGroups) sp.rotation.z = -spinAngle;
      bodyRig.rotation.x += (steerAngle * 0.065 - bodyRig.rotation.x) * 0.2;
      bodyRig.rotation.z += ((boosting ? 0.036 : braking ? -0.038 : reversing ? 0.022 : 0) - bodyRig.rotation.z) * 0.2;
      tailMat.emissive.set(reversing ? '#f5fbff' : '#dc2626');
      tailMat.emissiveIntensity = braking ? 4.2 : boosting ? 2.6 : 2.0;
      updateTurbo(boosting);
    };
    return root;
  }

  // ===== 3. POLAR X — Winter Off-Road Performance SUV =====
  const paint = carPaint(color);
  const forgedBlack = new THREE.MeshStandardMaterial({ color: '#171a20', metalness: 0.78, roughness: 0.3 });
  const meshMat = new THREE.MeshStandardMaterial({ map: getRallyMeshTex(), roughness: 0.62, metalness: 0.45 });
  const tyreMat = new THREE.MeshStandardMaterial({ color: '#14171c', bumpMap: getPolarTreadTex(), bumpScale: 0.035, roughness: 0.9, metalness: 0.05 });
  const tailMat = new THREE.MeshStandardMaterial({ color: '#3a0004', emissive: '#e00014', emissiveIntensity: 1.75 });
  const calMat = new THREE.MeshStandardMaterial({ color: '#f2ca38', roughness: 0.35, metalness: 0.25 });
  const archR = 0.515, archY = 0.45, fx = 1.48, rx = -1.46;

  extrudeArched(s => {
    s.moveTo(-2.24, 0.46); s.lineTo(rx - archR, 0.46); archCut(s, rx, archY, archR);
    s.lineTo(fx - archR, 0.46); archCut(s, fx, archY, archR);
    s.lineTo(2.22, 0.46); s.quadraticCurveTo(2.34, 0.6, 2.32, 1.06);
    s.quadraticCurveTo(2.22, 1.24, 1.38, 1.28); s.lineTo(-2.14, 1.32);
    s.quadraticCurveTo(-2.28, 1.22, -2.28, 0.72); s.lineTo(-2.24, 0.46);
  }, 2.08, 0.13, paint);
  extrudeArched(s => { s.moveTo(-2.1, 1.28); s.lineTo(1.18, 1.26); s.lineTo(0.76, 1.94); s.lineTo(-1.98, 1.96); s.lineTo(-2.1, 1.28); }, 1.84, 0.08, glass);
  extrudeArched(s => { s.moveTo(-2.02, 1.9); s.lineTo(0.8, 1.89); s.lineTo(0.72, 2.02); s.lineTo(-1.98, 2.03); }, 1.78, 0.055, paint);
  // Tapered flush bonnet power dome + vents + roof LED light bar
  extrudeArched(s => { s.moveTo(0.88, 1.24); s.lineTo(2.04, 1.16); s.quadraticCurveTo(2.02, 1.27, 1.72, 1.32); s.lineTo(0.92, 1.33); s.lineTo(0.88, 1.24); }, 1.06, 0.06, paint);
  box(0.1, 0.065, 1.28, satinBlack, 0.72, 2.07, 0, bodyRig);
  box(0.04, 0.038, 1.2, ledWhite, 0.76, 2.07, 0, bodyRig);

  for (const s of [-1, 1]) {
    rod(P(-1.82, 2.13, s * 0.76), P(0.55, 2.13, s * 0.76), 0.034, satinBlack, bodyRig);
    rod(P(1.1, 1.28, s * 0.87), P(0.72, 1.94, s * 0.84), 0.048, glossBlack, bodyRig);
    rod(P(-0.08, 1.29, s * 0.89), P(-0.1, 1.94, s * 0.86), 0.042, glossBlack, bodyRig);
    rod(P(-1.12, 1.3, s * 0.88), P(-1.16, 1.94, s * 0.85), 0.044, glossBlack, bodyRig);
    rod(P(-2.04, 1.31, s * 0.86), P(-1.94, 1.94, s * 0.84), 0.065, paint, bodyRig);
    box(0.2, 0.15, 0.25, satinBlack, 0.78, 1.39, s * 1.21, bodyRig);
    box(0.38, 0.03, 0.2, satinBlack, 1.54, 1.315, s * 0.32, bodyRig);
    for (const wx of [rx, fx]) {
      add(new THREE.TorusGeometry(archR + 0.02, 0.075, 8, 22, Math.PI), satinBlack, P(wx, archY, s * 1.02), bodyRig);
      add(new THREE.CylinderGeometry(0.47, 0.47, 0.26, 18), satinBlack, P(wx, archY, s * 0.72), bodyRig).rotation.x = Math.PI / 2;
    }
    box(1.88, 0.18, 0.06, satinBlack, 0, 0.56, s * 1.03, bodyRig);
    box(1.92, 0.08, 0.26, satinBlack, 0, 0.41, s * 1.08, bodyRig);
    box(1.84, 0.024, 0.08, alu, 0, 0.455, s * 1.16, bodyRig);
  }

  // Beveled front/rear bumpers, skid plates, bull bar, recovery hooks, flush vertical crimson LED tails & spare cover
  box(0.18, 0.42, 1.18, meshMat, 2.28, 0.96, 0, bodyRig);
  extrudeArched(s => { s.moveTo(2.04, 0.46); s.lineTo(2.38, 0.46); s.quadraticCurveTo(2.44, 0.52, 2.42, 0.68); s.lineTo(2.38, 0.72); s.lineTo(2.04, 0.72); }, 2.1, 0.055, satinBlack);
  extrudeArched(s => { s.moveTo(-2.36, 0.46); s.lineTo(-2.0, 0.46); s.lineTo(-2.0, 0.72); s.lineTo(-2.38, 0.72); s.quadraticCurveTo(-2.42, 0.62, -2.36, 0.46); }, 2.1, 0.055, satinBlack);
  box(0.36, 0.1, 1.22, alu, 2.26, 0.43, 0, bodyRig).rotation.z = 0.26;
  box(0.32, 0.095, 1.26, alu, -2.24, 0.44, 0, bodyRig).rotation.z = -0.22;
  box(0.24, 0.06, 1.66, paint, -2.06, 1.97, 0, bodyRig).rotation.z = -0.08;
  for (const s of [-1, 1]) {
    box(0.22, 0.22, 0.44, glossBlack, 2.25, 1.04, s * 0.76, bodyRig);
    box(0.08, 0.04, 0.42, ledWhite, 2.34, 0.96, s * 0.76, bodyRig);
    box(0.15, 0.065, 0.065, red, 2.44, 0.52, s * 0.46, bodyRig);
    rod(P(2.42, 0.54, s * 0.54), P(2.42, 0.96, s * 0.52), 0.04, satinBlack, bodyRig);
    box(0.11, 0.38, 0.16, glossBlack, -2.2, 1.02, s * 0.86, bodyRig);
    box(0.05, 0.14, 0.085, tailMat, -2.24, 1.1, s * 0.86, bodyRig);
    box(0.05, 0.12, 0.085, tailMat, -2.24, 0.94, s * 0.86, bodyRig);
    box(0.05, 0.04, 0.08, ledWhite, -2.24, 1.02, s * 0.86, bodyRig);
    box(0.14, 0.065, 0.065, red, -2.39, 0.52, s * 0.42, bodyRig);
    add(new THREE.CylinderGeometry(0.062, 0.062, 0.22, 14), alu, P(-2.36, 0.48, s * 0.68), bodyRig).rotation.z = Math.PI / 2;
  }
  rod(P(2.42, 0.96, -0.58), P(2.42, 0.96, 0.58), 0.04, satinBlack, bodyRig);
  add(new THREE.CylinderGeometry(0.46, 0.46, 0.26, 22), satinBlack, P(-2.38, 1.16, 0), bodyRig).rotation.z = Math.PI / 2;
  add(new THREE.CylinderGeometry(0.36, 0.36, 0.28, 22), paint, P(-2.39, 1.16, 0), bodyRig).rotation.z = Math.PI / 2;

  for (const [wx, isFront] of [[rx, false], [fx, true]] as const) {
    for (const s of [-1, 1]) {
      const steer = new THREE.Group(); steer.position.set(wx, archY, s * 1.0); root.add(steer);
      add(new THREE.CylinderGeometry(0.19, 0.19, 0.034, 18), rotorMat, P(0, 0, s * 0.03), steer).rotation.x = Math.PI / 2;
      box(0.1, 0.19, 0.078, calMat, isFront ? -0.155 : 0.155, 0.02, s * 0.06, steer).rotation.z = isFront ? 0.2 : -0.2;
      const spin = new THREE.Group(); steer.add(spin);
      add(new THREE.TorusGeometry(0.32, 0.13, 14, 28), tyreMat, null, spin).scale.z = 1.48;
      add(new THREE.TorusGeometry(0.245, 0.02, 8, 24), forgedBlack, P(0, 0, s * 0.14), spin);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        box(0.055, 0.22, 0.036, forgedBlack, Math.cos(a) * 0.125, Math.sin(a) * 0.125, s * 0.125, spin).rotation.z = a + Math.PI / 2;
      }
      for (let b = 0; b < 12; b++) {
        const a = (b / 12) * Math.PI * 2;
        add(new THREE.SphereGeometry(0.012, 5, 5), alu, P(Math.cos(a) * 0.245, Math.sin(a) * 0.245, s * 0.16), spin);
      }
      if (isFront) steerGroups.push(steer);
      spinGroups.push(spin);
    }
  }

  const updateTurbo = attachTurboFx(bodyRig, [[-2.42, 0.48, -0.68], [-2.42, 0.48, 0.68]], '#ffaa28', 1.15, 0.15);
  root.traverse(o => { if (o instanceof THREE.Mesh) o.castShadow = o.receiveShadow = true; });
  root.userData['setPose'] = (steerAngle: number, spinAngle: number, braking: boolean, reversing: boolean, boosting = false) => {
    for (const st of steerGroups) st.rotation.y = -steerAngle * 0.55;
    for (const sp of spinGroups) sp.rotation.z = -spinAngle;
    bodyRig.rotation.x += (steerAngle * 0.075 - bodyRig.rotation.x) * 0.18;
    bodyRig.rotation.z += ((boosting ? 0.035 : braking ? -0.04 : reversing ? 0.025 : 0) - bodyRig.rotation.z) * 0.18;
    tailMat.emissive.set(reversing ? '#f5fbff' : '#e00014');
    tailMat.emissiveIntensity = braking ? 3.8 : boosting ? 2.4 : 1.75;
    updateTurbo(boosting);
  };
  return root;
}

/* ---------- scenery ---------- */
const snowBlock = (w: number, h: number, d: number, x: number, y: number, z: number, parent: THREE.Object3D) =>
  add(new RoundedBoxGeometry(w, h, d, 3, Math.min(w, h, d) * 0.45), PALETTE.SNOW_SOFT, P(x, y, z), parent);

function glow(color: string, size: number, pos: THREE.Vector3, parent: THREE.Object3D) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture, color, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending }));
  s.position.copy(pos);
  s.scale.setScalar(size);
  parent.add(s);
}
export function lightPool(mat: THREE.Material, size: number, x: number, z: number, parent: THREE.Object3D) {
  const m = add(new THREE.PlaneGeometry(size, size), mat, P(x, 0.16, z), parent);
  m.rotation.x = -Math.PI / 2;
}

function windowAt(x: number, y: number, z: number, ry: number, parent: THREE.Object3D) {
  const w = new THREE.Group();
  w.position.set(x, y, z);
  w.rotation.y = ry;
  parent.add(w);
  box(0.95, 1.05, 0.08, PALETTE.WINDOW, 0, 0, 0, w);
  for (const [a, b, px, py] of [[1.18, 0.12, 0, 0.58], [1.18, 0.12, 0, -0.58], [0.12, 1.06, -0.53, 0], [0.12, 1.06, 0.53, 0], [0.06, 1.06, 0, 0], [0.95, 0.06, 0, 0]] as const) {
    box(a, b, 0.16, PALETTE.FRAME, px, py, 0.04, w);
  }
  snowBlock(1.36, 0.14, 0.34, 0, -0.7, 0.12, w);
}

/** Four cabin types. The footprint matches the original collision size. The door faces +z. */
export function buildHouse(type = 0, festive = false): THREE.Group {
  const g = new THREE.Group();
  const wall = [PALETTE.BRICK_RED, PALETTE.WOOD_WARM, PALETTE.BRICK_TAN, PALETTE.STONE][type % 4]!;
  const roof = [PALETTE.ROOF_SLATE, PALETTE.ROOF_RED, PALETTE.ROOF_WOOD, PALETTE.ROOF_RED][type % 4]!;
  const w = type === 2 ? 4.8 : 5.6;
  const h = [3.2, 4.0, 2.9, 3.6][type % 4]!;
  const d = type === 3 ? 5.2 : 4.6;
  const rise = 2.3, base = 0.3, top = h + base;

  box(w + 0.3, 0.5, d + 0.3, PALETTE.STONE, 0, 0.2, 0, g);
  box(w, h, d, wall, 0, h / 2 + base, 0, g);
  const tri = new THREE.Shape();
  tri.moveTo(-d / 2, 0); tri.lineTo(d / 2, 0); tri.lineTo(0, rise); tri.closePath();
  const gable = new THREE.ExtrudeGeometry(tri, { depth: w, bevelEnabled: false });
  gable.translate(0, 0, -w / 2);
  gable.rotateY(Math.PI / 2);
  add(gable, wall, P(0, top, 0), g);

  const half = d / 2 + 0.55, ang = Math.atan2(rise, d / 2), slope = half / Math.cos(ang), ridge = top + rise + 0.12;
  for (const s of [-1, 1]) {
    const p = new THREE.Group();
    p.position.set(0, ridge, 0);
    p.rotation.x = s * ang;
    g.add(p);
    box(w + 0.9, 0.2, slope, roof, 0, 0, (s * slope) / 2, p);
    snowBlock(w + 0.96, 0.28, slope * 0.6, 0, 0.2, s * slope * 0.3, p);
    box(w + 0.92, 0.2, 0.14, PALETTE.TRIM, 0, -0.04, s * slope, p);
    for (let x = -w / 2; x < w / 2; x += 0.45) {
      const len = 0.12 + Math.random() * 0.4;
      const c = add(new THREE.ConeGeometry(0.045, len, 5), PALETTE.ICICLE, P(x, -0.14 - len / 2, s * (slope + 0.02)), p);
      c.rotation.x = Math.PI - s * ang;
    }
  }
  const cap = add(new THREE.CylinderGeometry(0.22, 0.22, w + 1, 10), PALETTE.SNOW_SOFT, P(0, ridge + 0.14, 0), g);
  cap.rotation.z = Math.PI / 2;
  box(0.75, 1.9, 0.75, PALETTE.BRICK_RED, w * 0.27, top + rise * 0.75, -d * 0.18, g);
  snowBlock(0.95, 0.22, 0.95, w * 0.27, top + rise * 0.75 + 1.03, -d * 0.18, g);
  g.userData['chimney'] = P(w * 0.27, top + rise * 0.75 + 1.25, -d * 0.18);

  box(1.0, 2.0, 0.14, PALETTE.TRIM, 0, 1.35, d / 2 + 0.04, g);
  box(0.1, 0.1, 0.1, PALETTE.LAMP_WARM, 0.3, 1.3, d / 2 + 0.14, g);
  box(1.6, 0.18, 0.8, PALETTE.ROOF_WOOD, 0, 2.55, d / 2 + 0.4, g);
  snowBlock(1.66, 0.18, 0.86, 0, 2.72, d / 2 + 0.4, g);
  box(1.4, 0.24, 0.6, PALETTE.STONE, 0, 0.14, d / 2 + 0.4, g);
  if (festive) {
    const wreath = add(new THREE.TorusGeometry(0.32, 0.09, 8, 16), PALETTE.WREATH, P(0, 2.02, d / 2 + 0.15), g);
    wreath.rotation.x = 0.02;
    box(0.22, 0.16, 0.1, PALETTE.RIBBON_RED, 0, 1.72, d / 2 + 0.18, g);
    for (const [bx, by, m] of [[-0.22, 2.18, PALETTE.FAIRY_GOLD], [0.22, 2.18, PALETTE.FAIRY_RED], [0, 2.34, PALETTE.FAIRY_GOLD]] as const) {
      add(new THREE.SphereGeometry(0.055, 6, 6), m, P(bx, by, d / 2 + 0.2), g);
    }
    // Warm eaves fairy lights along front overhang
    const lights = [PALETTE.FAIRY_GOLD, PALETTE.FAIRY_RED, PALETTE.FAIRY_GREEN, PALETTE.FAIRY_BLUE];
    for (let i = 0; i < 9; i++) {
      const lx = -w / 2 - 0.1 + (i / 8) * (w + 0.2);
      add(new THREE.SphereGeometry(0.075, 6, 6), lights[i % lights.length]!, P(lx, top - 0.14, d / 2 + 0.52), g);
    }
  }
  for (const s of [-1, 1]) {
    windowAt(s * w * 0.31, 1.85, d / 2 + 0.03, 0, g);
    windowAt(s * w * 0.31, 1.85, -d / 2 - 0.03, Math.PI, g);
    windowAt(s * (w / 2 + 0.03), 1.85, 0, (s * Math.PI) / 2, g);
  }
  return g;
}

export function tier(r: number, h: number, seg = 22, rows = 4) {
  const g = new THREE.ConeGeometry(r, h, seg, rows, true), p = g.getAttribute('position'), col: number[] = [];
  const green = new THREE.Color('#1d3b2c'), white = new THREE.Color('#dfe9f4');
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i), t = 1 - (y / h + 0.5), a = Math.atan2(p.getZ(i), p.getX(i));
    const jag = 1 + (Math.round((a * seg) / (2 * Math.PI)) % 2 ? 0.24 : -0.14) * t;
    p.setXYZ(i, p.getX(i) * jag, y - (jag - 1) * 0.5, p.getZ(i) * jag);
    const snow = THREE.MathUtils.clamp((0.62 - t) * 2.2 + Math.sin(a * 7 + r * 9 + y * 5) * 0.4, 0, 1);
    const c = green.clone().lerp(white, snow);
    col.push(c.r, c.g, c.b);
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}
let pineGeo: THREE.BufferGeometry | null = null;
export function buildPine(scale = 1): THREE.Group {
  const g = new THREE.Group();
  g.scale.setScalar(scale);
  if (!pineGeo) {
    pineGeo = mergeGeometries([0, 1, 2, 3, 4].map(i => tier(2.1 - i * 0.35, 1.7 - i * 0.09).translate(0, 1.7 + i * 0.8, 0)));
  }
  add(new THREE.CylinderGeometry(0.2, 0.34, 1.9, 9), PALETTE.WOOD_DARK, P(0, 0.85, 0), g);
  add(pineGeo!.clone(), PALETTE.PINE, null, g).rotation.y = Math.random() * 6;
  return g;
}

export function buildLantern(red = false): THREE.Group {
  const g = new THREE.Group();
  rod(P(0, 0, 0), P(0, 3.6, 0), 0.11, PALETTE.INK, g);
  rod(P(0, 3.55, 0), P(0.65, 3.55, 0), 0.07, PALETTE.INK, g);
  box(0.42, 0.54, 0.42, red ? PALETTE.LAMP_RED : PALETTE.LAMP_WARM, 0.65, 3.22, 0, g);
  box(0.6, 0.12, 0.6, PALETTE.INK, 0.65, 3.55, 0, g);
  snowBlock(0.62, 0.16, 0.62, 0.65, 3.68, 0, g);
  glow(red ? '#ff5a44' : '#ff9d40', 2.6, P(0.65, 3.22, 0), g);
  lightPool(red ? PALETTE.POOL_RED : PALETTE.POOL_WARM, 8, 0.65, 0, g);
  return g;
}

export function buildRock(scale = 1): THREE.Group {
  const g = new THREE.Group();
  const rock = add(new THREE.DodecahedronGeometry(1.2 * scale, 2), PALETTE.ROCK, P(0, 0.55 * scale, 0), g);
  rock.scale.set(1.2, 0.72, 1.0);
  const cap = add(new THREE.SphereGeometry(scale, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), PALETTE.SNOW_SOFT, P(0, 1.1 * scale, 0), g);
  cap.scale.set(1.05, 0.45, 0.9);
  return g;
}

export function buildFence(len = 4): THREE.Group {
  const g = new THREE.Group();
  for (let x = -len / 2; x <= len / 2; x += 1.5) {
    box(0.18, 1.1, 0.18, PALETTE.PEELING_WOOD, x, 0.55, 0, g);
    snowBlock(0.28, 0.14, 0.28, x, 1.15, 0, g);
  }
  for (const y of [0.45, 0.85]) box(len, 0.1, 0.09, PALETTE.PEELING_WOOD, 0, y, 0, g);
  return g;
}

/** Alpha-masked chain-link security/lot fence with steel posts and snowy top rail. */
export function buildChainFence(len = 6): THREE.Group {
  const g = new THREE.Group();
  for (let x = -len / 2; x <= len / 2; x += 2.0) {
    rod(P(x, 0, 0), P(x, 1.9, 0), 0.06, PALETTE.STEEL, g);
    snowBlock(0.2, 0.1, 0.2, x, 1.96, 0, g);
  }
  rod(P(-len / 2, 1.88, 0), P(len / 2, 1.88, 0), 0.045, PALETTE.STEEL, g);
  const meshGeo = new THREE.PlaneGeometry(len, 1.75);
  const uv = meshGeo.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * (len * 0.65), uv.getY(i) * 1.1);
  add(meshGeo, PALETTE.CHAIN_LINK, P(0, 0.98, 0), g);
  return g;
}

export function buildBoat(): THREE.Group {
  const g = new THREE.Group();
  loft([[-2.8, 0.0, 0.9, 0.75], [-1.2, 0.0, 1.1, 1.35], [1.4, 0.0, 1.0, 1.25], [3.0, 0.2, 1.25, 0.22]], PALETTE.WOOD_DARK, g, 0, 0.65);
  box(1.4, 1.0, 1.1, PALETTE.WOOD_WARM, -0.8, 1.3, 0, g);
  snowBlock(1.55, 0.2, 1.25, -0.8, 1.88, 0, g);
  box(0.6, 0.45, 0.08, PALETTE.WINDOW, -0.8, 1.35, 0.57, g);
  box(0.35, 0.4, 0.35, PALETTE.LAMP_RED, 2.4, 1.45, 0, g);
  glow('#ff5a44', 2, P(2.4, 1.45, 0), g);
  return g;
}

export function buildPickupMesh(kind: string): THREE.Mesh {
  const col = kind === 'Frost' ? '#61f5ff' : kind === 'Shield' ? '#ac89ff' : kind === 'Extend' ? '#80ff83' : '#ffcb3d';
  const mat = new THREE.MeshPhysicalMaterial({
    color: col, emissive: col, emissiveIntensity: 0.95,
    roughness: 0.12, metalness: 0.45, clearcoat: 1.0, clearcoatRoughness: 0.06,
    envMapIntensity: 1.5, flatShading: true,
  });
  const geo = kind === 'Shield' ? new THREE.IcosahedronGeometry(0.8, 0) : new THREE.OctahedronGeometry(0.85, 0);
  const m = new THREE.Mesh(geo, mat);
  glow(col, 3.6, P(0, 0, 0), m);
  return m;
}

/* ---------- Christmas & Village diorama props ---------- */

/** Golden hanging holiday bell with clapper and red ribbon bow. */
export function buildBellDecor(scale = 1): THREE.Group {
  const g = new THREE.Group();
  g.scale.setScalar(scale);
  const pts = [
    new THREE.Vector2(0.02, 0.72),
    new THREE.Vector2(0.18, 0.68),
    new THREE.Vector2(0.24, 0.45),
    new THREE.Vector2(0.32, 0.2),
    new THREE.Vector2(0.46, 0.04),
    new THREE.Vector2(0.42, 0.0),
  ];
  add(new THREE.LatheGeometry(pts, 18), PALETTE.GOLD_BELL, P(0, -0.35, 0), g);
  add(new THREE.SphereGeometry(0.11, 10, 8), PALETTE.GOLD_BELL, P(0, -0.38, 0), g);
  // Red bow on top
  for (const s of [-1, 1]) {
    const loop = add(new THREE.TorusGeometry(0.16, 0.055, 8, 12), PALETTE.RIBBON_RED, P(s * 0.16, 0.44, 0.04), g);
    loop.rotation.z = s * 0.45;
  }
  add(new THREE.SphereGeometry(0.09, 8, 8), PALETTE.RIBBON_RED, P(0, 0.4, 0.06), g);
  return g;
}

/** Peppermint-striped curved J candy cane planted in a tiny snow mound. */
export function buildCandyCane(scale = 1): THREE.Group {
  const g = new THREE.Group();
  g.scale.setScalar(scale);
  const curve = new THREE.CatmullRomCurve3([
    P(0, 0, 0),
    P(0, 1.5, 0),
    P(0, 2.5, 0),
    P(0.22, 3.05, 0),
    P(0.68, 3.12, 0),
    P(0.95, 2.7, 0),
  ]);
  add(new THREE.TubeGeometry(curve, 22, 0.22, 12, false), PALETTE.CANDY_CANE, null, g);
  add(new THREE.SphereGeometry(0.22, 10, 8), PALETTE.CANDY_CANE, P(0.95, 2.7, 0), g);
  const mound = add(new THREE.SphereGeometry(0.55, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), PALETTE.SNOW_SOFT, P(0, 0, 0), g);
  mound.scale.set(1.0, 0.42, 1.0);
  // Little bow tied near the bend
  for (const s of [-1, 1]) {
    const b = add(new THREE.BoxGeometry(0.26, 0.12, 0.09), PALETTE.RIBBON_RED, P(s * 0.18, 2.15, 0.22), g);
    b.rotation.z = s * 0.35;
  }
  return g;
}

/** Single wrapped gift box with cross ribbons and top bow. */
function singleGift(w: number, h: number, d: number, wrap: THREE.Material, ribbon: THREE.Material, x: number, z: number, ry: number, parent: THREE.Object3D): THREE.Group {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.rotation.y = ry;
  parent.add(g);
  box(w, h, d, wrap, 0, h / 2, 0, g);
  box(w + 0.05, h * 0.18, d + 0.05, wrap, 0, h - h * 0.07, 0, g);
  box(w + 0.07, h + 0.03, Math.min(w, d) * 0.2, ribbon, 0, h / 2 + 0.01, 0, g);
  box(Math.min(w, d) * 0.2, h + 0.03, d + 0.07, ribbon, 0, h / 2 + 0.01, 0, g);
  for (const s of [-1, 1]) {
    const bow = add(new THREE.TorusGeometry(0.14, 0.045, 7, 12), ribbon, P(s * 0.13, h + 0.12, 0), g);
    bow.rotation.z = s * 0.55;
  }
  snowBlock(w * 0.6, 0.09, d * 0.6, w * 0.1, h + 0.08, d * 0.08, g);
  return g;
}

/** Cluster of 3-4 festive wrapped presents. */
export function buildGiftCluster(scale = 1, seed = 0): THREE.Group {
  const g = new THREE.Group();
  g.scale.setScalar(scale);
  const wraps = [PALETTE.GIFT_RED, PALETTE.GIFT_GREEN, PALETTE.GIFT_BLUE, PALETTE.GIFT_CREAM];
  const ribs = [PALETTE.RIBBON_GOLD, PALETTE.RIBBON_RED];
  singleGift(0.95, 0.85, 0.95, wraps[seed % 4]!, ribs[seed % 2]!, 0, 0, 0.2 + seed * 0.4, g);
  singleGift(0.7, 0.6, 0.7, wraps[(seed + 1) % 4]!, ribs[(seed + 1) % 2]!, 0.72, 0.35, -0.35 + seed * 0.3, g);
  singleGift(0.62, 0.95, 0.62, wraps[(seed + 2) % 4]!, ribs[seed % 2]!, -0.62, 0.42, 0.55, g);
  singleGift(0.58, 0.48, 0.78, wraps[(seed + 3) % 4]!, ribs[(seed + 1) % 2]!, 0.18, -0.78, 0.1, g);
  return g;
}

/** Decorated Christmas tree with fairy lights, ornaments, bells, glowing star topper & ground glow. */
export function buildChristmasTree(scale = 1, grand = false): THREE.Group {
  const g = new THREE.Group();
  g.scale.setScalar(scale);
  if (grand) {
    // Octagonal stone plaza base with snow rim
    add(new THREE.CylinderGeometry(3.6, 4.0, 0.65, 8), PALETTE.STONE, P(0, 0.32, 0), g);
    add(new THREE.CylinderGeometry(3.75, 3.75, 0.18, 8), PALETTE.SNOW_SOFT, P(0, 0.7, 0), g);
  }
  const baseY = grand ? 0.6 : 0;
  const tiers = grand ? 6 : 5;
  add(new THREE.CylinderGeometry(0.28, 0.48, 2.2, 9), PALETTE.WOOD_DARK, P(0, baseY + 1.0, 0), g);
  const pine = new THREE.Group();
  const tierGeos: THREE.BufferGeometry[] = [];
  for (let i = 0; i < tiers; i++) {
    const r = (grand ? 3.2 : 2.15) - i * (grand ? 0.44 : 0.35);
    const h = (grand ? 2.2 : 1.7) - i * 0.1;
    tierGeos.push(tier(r, h).translate(0, baseY + 1.85 + i * (grand ? 1.1 : 0.8), 0));
  }
  add(mergeGeometries(tierGeos), PALETTE.PINE, null, pine);
  g.add(pine);

  const fairyMats = [PALETTE.FAIRY_GOLD, PALETTE.FAIRY_RED, PALETTE.FAIRY_GREEN, PALETTE.FAIRY_BLUE];
  const bulbs = grand ? 42 : 22;
  const maxH = baseY + 1.85 + (tiers - 1) * (grand ? 1.1 : 0.8) + 0.4;
  for (let i = 0; i < bulbs; i++) {
    const t = i / (bulbs - 1);
    const y = baseY + 1.55 + t * (maxH - baseY - 1.5);
    const rad = ((grand ? 3.0 : 2.0) * (1 - t * 0.82)) + 0.12;
    const a = t * Math.PI * (grand ? 11 : 7) + i * 0.18;
    const mat = fairyMats[i % fairyMats.length]!;
    add(new THREE.SphereGeometry(grand ? 0.16 : 0.11, 8, 6), mat, P(Math.cos(a) * rad, y, Math.sin(a) * rad), g);
    if (grand && i % 4 === 0) {
      glow(i % 8 === 0 ? '#ffd26a' : '#ff5a44', 1.6, P(Math.cos(a) * rad, y, Math.sin(a) * rad), g);
    }
    if (i % 5 === 2) {
      const ba = a + 0.7;
      add(new THREE.SphereGeometry(grand ? 0.22 : 0.14, 10, 8), i % 10 === 2 ? PALETTE.GOLD_BELL : PALETTE.RIBBON_RED, P(Math.cos(ba) * (rad - 0.05), y - 0.18, Math.sin(ba) * (rad - 0.05)), g);
    }
  }
  // Golden star topper
  const topY = maxH + (grand ? 1.15 : 0.9);
  const star = add(new THREE.OctahedronGeometry(grand ? 0.65 : 0.4, 0), PALETTE.FAIRY_GOLD, P(0, topY, 0), g);
  star.scale.set(1.0, 1.25, 0.4);
  const star2 = add(new THREE.OctahedronGeometry(grand ? 0.65 : 0.4, 0), PALETTE.FAIRY_GOLD, P(0, topY, 0), g);
  star2.scale.set(0.4, 1.25, 1.0);
  glow('#ffd86b', grand ? 7.5 : 4.2, P(0, topY, 0), g);
  lightPool(PALETTE.POOL_GOLD, grand ? 22 : 10, 0, 0, g);
  if (grand) {
    // Hanging golden bells around the lower boughs
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + 0.4;
      const bell = buildBellDecor(0.75);
      bell.position.set(Math.cos(a) * 2.55, baseY + 1.55, Math.sin(a) * 2.55);
      bell.rotation.y = -a;
      g.add(bell);
    }
  }
  return g;
}

/** Classic winter snowman with carrot nose, scarf, button eyes, and snowy top hat. */
export function buildSnowman(scale = 1): THREE.Group {
  const g = new THREE.Group();
  g.scale.setScalar(scale);
  add(new THREE.SphereGeometry(0.85, 14, 12), PALETTE.SNOW_SOFT, P(0, 0.72, 0), g);
  add(new THREE.SphereGeometry(0.62, 14, 12), PALETTE.SNOW_SOFT, P(0, 1.85, 0), g);
  add(new THREE.SphereGeometry(0.42, 14, 12), PALETTE.SNOW_SOFT, P(0, 2.68, 0), g);
  // Scarf
  const scarf = add(new THREE.TorusGeometry(0.42, 0.11, 8, 16), PALETTE.RIBBON_RED, P(0, 2.34, 0), g);
  scarf.rotation.x = Math.PI / 2;
  const tail = box(0.18, 0.56, 0.08, PALETTE.RIBBON_RED, 0.24, 2.02, 0.42, g);
  tail.rotation.z = -0.25;
  // Carrot nose
  const nose = add(new THREE.ConeGeometry(0.08, 0.45, 8), PALETTE.CARROT, P(0, 2.66, 0.55), g);
  nose.rotation.x = Math.PI / 2;
  // Eyes & buttons
  for (const s of [-1, 1]) add(new THREE.SphereGeometry(0.055, 6, 6), PALETTE.INK, P(s * 0.15, 2.78, 0.37), g);
  for (const by of [2.05, 1.75, 1.45]) add(new THREE.SphereGeometry(0.06, 6, 6), PALETTE.INK, P(0, by, 0.58), g);
  // Top hat + red band + snow dust
  add(new THREE.CylinderGeometry(0.54, 0.54, 0.08, 14), PALETTE.INK, P(0, 3.04, 0), g);
  add(new THREE.CylinderGeometry(0.32, 0.35, 0.58, 14), PALETTE.INK, P(0, 3.34, 0), g);
  add(new THREE.CylinderGeometry(0.34, 0.34, 0.12, 14), PALETTE.RIBBON_RED, P(0, 3.12, 0), g);
  snowBlock(0.42, 0.12, 0.42, 0, 3.66, 0, g);
  // Stick arms
  for (const s of [-1, 1]) rod(P(s * 0.52, 1.95, 0), P(s * 1.25, 2.35, 0.15), 0.05, PALETTE.TRIM, g);
  return g;
}

/** Festive Christmas market stall with striped awning, snow cap, gift crates & hanging warm lamp. */
export function buildMarketStall(): THREE.Group {
  const g = new THREE.Group();
  box(2.8, 0.18, 1.8, PALETTE.STONE, 0, 0.09, 0, g);
  for (const sx of [-1.25, 1.25]) {
    box(0.14, 2.1, 0.14, PALETTE.TRIM, sx, 1.15, 0.72, g);
    box(0.14, 2.5, 0.14, PALETTE.TRIM, sx, 1.35, -0.72, g);
  }
  // Plank counter + back boards
  box(2.6, 0.85, 0.55, PALETTE.WOOD_WARM, 0, 0.6, 0.58, g);
  box(2.74, 0.12, 0.72, PALETTE.TRIM, 0, 1.05, 0.6, g);
  box(2.6, 2.0, 0.12, PALETTE.WOOD_DARK, 0, 1.2, -0.72, g);
  // Sloped striped awning + snow cap
  const awning = new THREE.Group();
  awning.position.set(0, 2.45, 0);
  awning.rotation.x = 0.25;
  g.add(awning);
  box(3.1, 0.14, 2.2, PALETTE.AWNING, 0, 0, 0.05, awning);
  box(3.1, 0.26, 0.08, PALETTE.AWNING, 0, -0.16, 1.12, awning);
  snowBlock(3.14, 0.2, 1.25, 0, 0.15, -0.35, awning);
  // Little fairy bulbs along front valance
  const bulbs = [PALETTE.FAIRY_GOLD, PALETTE.FAIRY_RED, PALETTE.FAIRY_GREEN];
  for (let i = 0; i < 6; i++) {
    add(new THREE.SphereGeometry(0.065, 6, 6), bulbs[i % bulbs.length]!, P(-1.2 + i * 0.48, 2.06, 1.1), g);
  }
  // Counter display: tiny gifts & crates
  singleGift(0.45, 0.42, 0.45, PALETTE.GIFT_RED, PALETTE.RIBBON_GOLD, -0.75, 0.58, 0.25, g).position.y = 1.11;
  singleGift(0.38, 0.35, 0.38, PALETTE.GIFT_GREEN, PALETTE.RIBBON_RED, 0.05, 0.62, -0.2, g).position.y = 1.11;
  box(0.58, 0.32, 0.44, PALETTE.WOOD_WARM, 0.8, 1.26, 0.6, g);
  // Hanging warm lamp + soft rear bounce glow so stalls never look like dark boxes
  rod(P(0, 2.22, 0.68), P(0, 1.98, 0.68), 0.03, PALETTE.INK, g);
  box(0.28, 0.32, 0.28, PALETTE.LAMP_WARM, 0, 1.84, 0.68, g);
  glow('#ff9d40', 3.8, P(0, 1.84, 0.68), g);
  lightPool(PALETTE.POOL_WARM, 11.5, 0, 1.2, g);
  return g;
}

/** Stone village well with dark water, winch, bucket, snowy gable roof & holiday wreath. */
export function buildWell(): THREE.Group {
  const g = new THREE.Group();
  add(new THREE.CylinderGeometry(0.95, 1.05, 0.8, 16, 1, true), PALETTE.STONE, P(0, 0.4, 0), g);
  const curb = add(new THREE.TorusGeometry(0.95, 0.18, 8, 18), PALETTE.STONE, P(0, 0.82, 0), g);
  curb.rotation.x = Math.PI / 2;
  const water = add(new THREE.CircleGeometry(0.84, 16), PALETTE.WATER_DARK, P(0, 0.64, 0), g);
  water.rotation.x = -Math.PI / 2;
  const rimSnow = add(new THREE.TorusGeometry(0.95, 0.12, 7, 18), PALETTE.SNOW_SOFT, P(0, 0.96, 0), g);
  rimSnow.rotation.x = Math.PI / 2;
  for (const s of [-1, 1]) {
    box(0.18, 2.1, 0.18, PALETTE.TRIM, s * 0.92, 1.55, 0, g);
  }
  rod(P(-0.92, 1.95, 0), P(0.92, 1.95, 0), 0.08, PALETTE.WOOD_DARK, g);
  rod(P(0, 1.95, 0), P(0, 1.25, 0), 0.03, PALETTE.TRIM, g);
  add(new THREE.CylinderGeometry(0.2, 0.16, 0.3, 10), PALETTE.WOOD_WARM, P(0, 1.15, 0), g);
  // Shingled mini gable roof + snow
  const ang = 0.65, slope = 1.15;
  for (const s of [-1, 1]) {
    const p = new THREE.Group();
    p.position.set(0, 3.05, 0);
    p.rotation.x = s * ang;
    g.add(p);
    box(2.35, 0.14, slope, PALETTE.ROOF_RED, 0, 0, (s * slope) / 2, p);
    snowBlock(2.4, 0.2, slope * 0.72, 0, 0.14, s * slope * 0.3, p);
  }
  // Tiny festive wreath & warm glow
  add(new THREE.TorusGeometry(0.28, 0.08, 7, 14), PALETTE.WREATH, P(0, 2.38, 0.08), g);
  box(0.18, 0.18, 0.18, PALETTE.LAMP_WARM, 0, 2.38, 0.2, g);
  glow('#ff9d40', 2.2, P(0, 2.38, 0.2), g);
  lightPool(PALETTE.POOL_WARM, 6.5, 0, 0, g);
  return g;
}

/** Festive street archway spanning across a road with garland, fairy lights, golden bell & side lanterns. */
export function buildFestiveArch(span = 11.6): THREE.Group {
  const g = new THREE.Group();
  const half = span / 2;
  for (const s of [-1, 1]) {
    box(0.85, 0.9, 0.85, PALETTE.STONE, s * half, 0.45, 0, g);
    box(0.45, 4.4, 0.45, PALETTE.TRIM, s * half, 2.9, 0, g);
    snowBlock(0.95, 0.22, 0.95, s * half, 0.98, 0, g);
    // Side warm lamp
    box(0.42, 0.52, 0.42, PALETTE.LAMP_WARM, s * (half - 0.55), 3.6, 0, g);
    glow('#ff9d40', 3.4, P(s * (half - 0.55), 3.6, 0), g);
    lightPool(PALETTE.POOL_WARM, 10, s * (half - 0.5), 0, g);
  }
  // Arched evergreen garland
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i <= 14; i++) {
    const t = i / 14;
    pts.push(P(-half + t * span, 4.7 + Math.sin(t * Math.PI) * 1.65, 0));
  }
  const curve = new THREE.CatmullRomCurve3(pts);
  add(new THREE.TubeGeometry(curve, 20, 0.28, 8, false), PALETTE.WREATH, null, g);
  // Fairy bulbs along the arch
  const bulbs = [PALETTE.FAIRY_GOLD, PALETTE.FAIRY_RED, PALETTE.FAIRY_GREEN, PALETTE.FAIRY_BLUE];
  for (let i = 1; i < 16; i++) {
    const pt = curve.getPoint(i / 16);
    const m = bulbs[i % bulbs.length]!;
    add(new THREE.SphereGeometry(0.11, 7, 6), m, P(pt.x, pt.y - 0.24, 0.16), g);
    if (i % 3 === 0) glow(i % 2 === 0 ? '#ffd26a' : '#ff5a44', 1.8, P(pt.x, pt.y - 0.24, 0.16), g);
  }
  // Central golden bell hanging from the crown + subtle warm highlight glow
  const bell = buildBellDecor(1.0);
  bell.position.set(0, 5.75, 0);
  g.add(bell);
  glow('#ffd26a', 2.8, P(0, 5.65, 0), g);
  return g;
}

/* ---------- Night Harbour real buildings & dockyard props ---------- */

/** Industrial harbour warehouse with sliding cargo doors, loading canopy, loft windows & snow roof. */
export function buildWarehouse(): THREE.Group {
  const g = new THREE.Group();
  const w = 14.5, h = 5.4, d = 9.2, rise = 2.8, base = 0.35, top = h + base;
  box(w + 0.4, 0.6, d + 0.4, PALETTE.STONE, 0, 0.25, 0, g);
  box(w, h, d, PALETTE.BRICK_RED, 0, h / 2 + base, 0, g);
  // Dark timber upper band & corner pilasters
  box(w + 0.14, 0.3, d + 0.14, PALETTE.TRIM, 0, top - 0.15, 0, g);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    box(0.45, h, 0.45, PALETTE.STONE, sx * (w / 2 - 0.1), h / 2 + base, sz * (d / 2 - 0.1), g);
  }
  // Solid gables + pitched slate roof with snow slabs & icicles
  const tri = new THREE.Shape();
  tri.moveTo(-d / 2, 0); tri.lineTo(d / 2, 0); tri.lineTo(0, rise); tri.closePath();
  const gable = new THREE.ExtrudeGeometry(tri, { depth: w, bevelEnabled: false });
  gable.translate(0, 0, -w / 2);
  gable.rotateY(Math.PI / 2);
  add(gable, PALETTE.WOOD_DARK, P(0, top, 0), g);

  const half = d / 2 + 0.7, ang = Math.atan2(rise, d / 2), slope = half / Math.cos(ang), ridge = top + rise + 0.14;
  for (const s of [-1, 1]) {
    const p = new THREE.Group();
    p.position.set(0, ridge, 0);
    p.rotation.x = s * ang;
    g.add(p);
    box(w + 1.1, 0.24, slope, PALETTE.ROOF_SLATE, 0, 0, (s * slope) / 2, p);
    snowBlock(w + 1.14, 0.3, slope * 0.62, 0, 0.22, s * slope * 0.28, p);
    box(w + 1.12, 0.22, 0.16, PALETTE.TRIM, 0, -0.04, s * slope, p);
  }
  const ridgeCap = add(new THREE.CylinderGeometry(0.24, 0.24, w + 1.15, 10), PALETTE.SNOW_SOFT, P(0, ridge + 0.16, 0), g);
  ridgeCap.rotation.z = Math.PI / 2;

  // Twin wide sliding cargo doors on front (+z) + loading canopy + warm dock lamps
  for (const dx of [-3.4, 3.4]) {
    box(3.4, 3.2, 0.18, PALETTE.WOOD_DARK, dx, 1.95, d / 2 + 0.08, g);
    box(3.65, 0.2, 0.28, PALETTE.STEEL, dx, 3.65, d / 2 + 0.12, g);
    box(0.32, 0.36, 0.32, PALETTE.LAMP_WARM, dx, 4.1, d / 2 + 0.42, g);
    glow('#ff9d40', 3.4, P(dx, 4.1, d / 2 + 0.42), g);
    lightPool(PALETTE.POOL_WARM, 11, dx, d / 2 + 2.4, g);
  }
  // Loading canopy awning with snow
  box(11.6, 0.18, 1.7, PALETTE.ROOF_SLATE, 0, 4.05, d / 2 + 0.85, g);
  snowBlock(11.68, 0.22, 1.76, 0, 4.22, d / 2 + 0.85, g);
  // Warm interior-mapped loft windows along front, back & sides
  for (const s of [-1, 1]) {
    for (const wx of [-4.2, 0, 4.2]) {
      windowAt(wx, 4.65, s * (d / 2 + 0.04), s > 0 ? 0 : Math.PI, g);
    }
    windowAt(s * (w / 2 + 0.04), 3.6, -1.8, (s * Math.PI) / 2, g);
    windowAt(s * (w / 2 + 0.04), 3.6, 1.8, (s * Math.PI) / 2, g);
  }
  return g;
}

/** Tall striped stone harbour lighthouse perched on a breakwater base with glowing beacon room. */
export function buildLighthouse(): THREE.Group {
  const g = new THREE.Group();
  // Stone breakwater plinth
  add(new THREE.CylinderGeometry(4.4, 5.2, 1.6, 14), PALETTE.STONE, P(0, 0.8, 0), g);
  add(new THREE.CylinderGeometry(4.5, 4.5, 0.24, 14), PALETTE.SNOW_SOFT, P(0, 1.65, 0), g);
  // Alternating white/stone and red bands up the tapered tower
  const bands: [number, number, number, THREE.Material][] = [
    [2.7, 2.35, 3.6, PALETTE.FRAME],
    [2.35, 2.02, 3.2, PALETTE.ROOF_RED],
    [2.02, 1.72, 3.2, PALETTE.FRAME],
    [1.72, 1.48, 3.0, PALETTE.ROOF_RED],
    [1.48, 1.32, 2.6, PALETTE.FRAME],
  ];
  let y = 1.6;
  for (const [rb, rt, bh, mat] of bands) {
    add(new THREE.CylinderGeometry(rt, rb, bh, 16), mat, P(0, y + bh / 2, 0), g);
    y += bh;
  }
  // Iron gallery deck & rail
  add(new THREE.CylinderGeometry(2.05, 1.9, 0.35, 16), PALETTE.INK, P(0, y + 0.15, 0), g);
  const rail = add(new THREE.TorusGeometry(1.92, 0.07, 6, 20), PALETTE.INK, P(0, y + 0.95, 0), g);
  rail.rotation.x = Math.PI / 2;
  // Glowing glass lantern room
  add(new THREE.CylinderGeometry(1.15, 1.15, 2.1, 14), PALETTE.LAMP_WARM, P(0, y + 1.3, 0), g);
  glow('#ffcf7a', 14.0, P(0, y + 1.3, 0), g);
  // Red conical dome roof + snow ring + finial
  add(new THREE.ConeGeometry(1.55, 2.0, 16), PALETTE.ROOF_RED, P(0, y + 3.25, 0), g);
  const roofSnow = add(new THREE.TorusGeometry(1.18, 0.18, 7, 16), PALETTE.SNOW_SOFT, P(0, y + 2.42, 0), g);
  roofSnow.rotation.x = Math.PI / 2;
  add(new THREE.SphereGeometry(0.22, 8, 8), PALETTE.GOLD_BELL, P(0, y + 4.3, 0), g);
  // Small glowing ground pool at breakwater base
  lightPool(PALETTE.POOL_GOLD, 18, 0, 0, g);
  return g;
}

/** Two-story Harbourmaster / Customs office with porch, chimney smoke & warm windows. */
export function buildCustomsHouse(): THREE.Group {
  const g = new THREE.Group();
  const w = 7.4, h = 5.2, d = 5.4, rise = 2.4, base = 0.35, top = h + base;
  box(w + 0.4, 0.55, d + 0.4, PALETTE.STONE, 0, 0.25, 0, g);
  box(w, 2.4, d, PALETTE.STONE, 0, 1.55, 0, g);
  box(w, 2.8, d, PALETTE.WOOD_WARM, 0, 4.15, 0, g);
  box(w + 0.14, 0.2, d + 0.14, PALETTE.TRIM, 0, 2.75, 0, g);
  const tri = new THREE.Shape();
  tri.moveTo(-d / 2, 0); tri.lineTo(d / 2, 0); tri.lineTo(0, rise); tri.closePath();
  const gable = new THREE.ExtrudeGeometry(tri, { depth: w, bevelEnabled: false });
  gable.translate(0, 0, -w / 2);
  gable.rotateY(Math.PI / 2);
  add(gable, PALETTE.WOOD_WARM, P(0, top, 0), g);

  const half = d / 2 + 0.6, ang = Math.atan2(rise, d / 2), slope = half / Math.cos(ang), ridge = top + rise + 0.12;
  for (const s of [-1, 1]) {
    const p = new THREE.Group();
    p.position.set(0, ridge, 0);
    p.rotation.x = s * ang;
    g.add(p);
    box(w + 1.0, 0.22, slope, PALETTE.ROOF_SLATE, 0, 0, (s * slope) / 2, p);
    snowBlock(w + 1.04, 0.26, slope * 0.62, 0, 0.2, s * slope * 0.3, p);
  }
  box(0.85, 2.3, 0.85, PALETTE.BRICK_RED, w * 0.28, top + rise * 0.72, -d * 0.16, g);
  snowBlock(1.0, 0.22, 1.0, w * 0.28, top + rise * 0.72 + 1.22, -d * 0.16, g);
  g.userData['chimney'] = P(w * 0.28, top + rise * 0.72 + 1.45, -d * 0.16);

  // Covered front porch + red harbour lamp
  box(1.1, 2.1, 0.14, PALETTE.TRIM, 0, 1.4, d / 2 + 0.04, g);
  box(2.2, 0.18, 1.1, PALETTE.ROOF_RED, 0, 2.65, d / 2 + 0.55, g);
  snowBlock(2.24, 0.18, 1.16, 0, 2.8, d / 2 + 0.55, g);
  box(0.32, 0.36, 0.32, PALETTE.LAMP_RED, 1.25, 2.3, d / 2 + 0.45, g);
  glow('#ff5a44', 3.0, P(1.25, 2.3, d / 2 + 0.45), g);
  lightPool(PALETTE.POOL_RED, 9.5, 1.0, d / 2 + 1.8, g);

  for (const s of [-1, 1]) {
    windowAt(s * 2.1, 1.7, d / 2 + 0.04, 0, g);
    windowAt(s * 2.1, 4.1, d / 2 + 0.04, 0, g);
    windowAt(s * 2.1, 4.1, -d / 2 - 0.04, Math.PI, g);
    windowAt(s * (w / 2 + 0.04), 4.1, 0, (s * Math.PI) / 2, g);
  }
  return g;
}

/** Tall ochre steel harbour gantry crane spanning above the loading apron. */
export function buildGantryCrane(): THREE.Group {
  const g = new THREE.Group();
  const legX = 3.2, legZ = 5.4, h = 10.5;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    box(0.85, 0.65, 0.85, PALETTE.STONE, sx * legX, 0.32, sz * legZ, g);
    rod(P(sx * legX, 0.6, sz * legZ), P(sx * (legX * 0.55), h, sz * (legZ * 0.65)), 0.24, PALETTE.OCHRE, g);
  }
  // Cross beams
  for (const sz of [-1, 1]) {
    rod(P(-legX * 0.55, h, sz * legZ * 0.65), P(legX * 0.55, h, sz * legZ * 0.65), 0.24, PALETTE.OCHRE, g);
    rod(P(-legX * 0.78, h * 0.55, sz * legZ * 0.82), P(legX * 0.78, h * 0.55, sz * legZ * 0.82), 0.16, PALETTE.STEEL, g);
  }
  // Top girder & boom arm reaching toward the water
  box(3.4, 1.0, 18.0, PALETTE.OCHRE, 0, h + 0.6, 2.2, g);
  snowBlock(3.45, 0.22, 18.0, 0, h + 1.2, 2.2, g);
  // Operator cab with warm window
  box(2.0, 1.9, 2.2, PALETTE.STEEL, 1.9, h - 0.5, 1.8, g);
  box(0.1, 0.9, 1.4, PALETTE.WINDOW, 2.92, h - 0.4, 1.8, g);
  // Cables & hanging cargo hook
  rod(P(0, h + 0.1, 8.2), P(0, 4.4, 8.2), 0.06, PALETTE.INK, g);
  box(1.1, 0.6, 1.1, PALETTE.STEEL, 0, 4.2, 8.2, g);
  // Amber warning beacon on top
  box(0.45, 0.45, 0.45, PALETTE.LAMP_WARM, 0, h + 1.5, 10.6, g);
  glow('#ffaa40', 4.6, P(0, h + 1.5, 10.6), g);
  lightPool(PALETTE.POOL_WARM, 14, 0, 0, g);
  return g;
}

/** Corrugated shipping container with corner posts & rounded snow roof cap. */
export function buildShippingContainer(colorIdx = 0): THREE.Group {
  const g = new THREE.Group();
  const mats = [PALETTE.CONT_NAVY, PALETTE.CONT_RUST, PALETTE.CONT_GREEN, PALETTE.CONT_OCHRE];
  const m = mats[colorIdx % mats.length]!;
  box(6.2, 2.6, 2.5, m, 0, 1.3, 0, g);
  for (const sx of [-3.05, 3.05]) for (const sz of [-1.2, 1.2]) {
    box(0.22, 2.7, 0.22, PALETTE.STEEL, sx, 1.35, sz, g);
  }
  for (let x = -2.4; x <= 2.4; x += 0.8) {
    box(0.12, 2.42, 2.56, m, x, 1.3, 0, g);
  }
  snowBlock(6.28, 0.22, 2.58, 0, 2.7, 0, g);
  return g;
}

/** Grouped wooden cargo crates & barrels with snow dust. */
export function buildCrateStack(): THREE.Group {
  const g = new THREE.Group();
  box(2.0, 1.6, 2.0, PALETTE.WOOD_DARK, 0, 0.8, 0, g);
  snowBlock(2.06, 0.16, 2.06, 0, 1.66, 0, g);
  const c2 = box(1.5, 1.2, 1.5, PALETTE.WOOD_WARM, 1.85, 0.6, 0.55, g);
  c2.rotation.y = 0.25;
  snowBlock(1.56, 0.14, 1.56, 1.85, 1.26, 0.55, g);
  add(new THREE.CylinderGeometry(0.45, 0.45, 1.25, 12), PALETTE.PEELING_WOOD, P(-1.55, 0.62, 0.65), g);
  add(new THREE.CylinderGeometry(0.45, 0.45, 1.25, 12), PALETTE.WOOD_DARK, P(-1.2, 0.62, -0.55), g);
  return g;
}

/** Cast-iron dock mooring bollard with flange base & snow cap. */
export function buildBollard(): THREE.Group {
  const g = new THREE.Group();
  box(0.7, 0.14, 0.7, PALETTE.INK, 0, 0.07, 0, g);
  add(new THREE.CylinderGeometry(0.22, 0.26, 0.72, 10), PALETTE.INK, P(0, 0.44, 0), g);
  add(new THREE.CylinderGeometry(0.32, 0.26, 0.18, 10), PALETTE.INK, P(0, 0.82, 0), g);
  snowBlock(0.42, 0.1, 0.42, 0, 0.94, 0, g);
  return g;
}

/* ---------- Hot Spring Festival — Japanese shrine & onsen town props ---------- */

function paperLantern(x: number, y: number, z: number, parent: THREE.Object3D, mat: THREE.Material = PALETTE.LAMP_WARM, glowCol = '#ffb060', glowSize = 2.4, withGlow = true) {
  add(new THREE.SphereGeometry(0.28, 10, 8), mat, P(x, y, z), parent).scale.set(1, 1.22, 1);
  add(new THREE.CylinderGeometry(0.17, 0.17, 0.09, 10), PALETTE.LACQUER_BLACK, P(x, y + 0.36, z), parent);
  add(new THREE.CylinderGeometry(0.14, 0.14, 0.08, 10), PALETTE.LACQUER_BLACK, P(x, y - 0.36, z), parent);
  if (withGlow) glow(glowCol, glowSize, P(x, y, z), parent);
}

/** Vermilion torii gate: tapered pillars, black bases, gold bands, curved kasagi lintel, snow cap & optional hanging plaque. */
export function buildTorii(scale = 1, span = 9.6, plate?: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  g.scale.setScalar(scale);
  const half = span / 2, pillarH = 6.0;
  for (const s of [-1, 1]) {
    add(new THREE.CylinderGeometry(0.66, 0.78, 0.55, 14), PALETTE.LACQUER_BLACK, P(s * half, 0.27, 0), g);
    add(new THREE.CylinderGeometry(0.42, 0.5, pillarH, 14), PALETTE.VERMILION, P(s * half, 0.55 + pillarH / 2, 0), g);
    add(new THREE.CylinderGeometry(0.54, 0.54, 0.16, 14), PALETTE.GOLD_BELL, P(s * half, 4.2, 0), g);
  }
  // nuki (lower tie beam) piercing the pillars
  box(span + 1.5, 0.42, 0.44, PALETTE.VERMILION, 0, 4.46, 0, g);
  // gakuzuka (central strut)
  box(0.52, 1.0, 0.32, PALETTE.VERMILION, 0, 5.18, 0, g);
  // shimaki (lower lintel)
  box(span + 2.5, 0.42, 0.6, PALETTE.VERMILION, 0, 5.72, 0, g);
  // kasagi (top lintel, black lacquer) with upturned ends
  box(span + 3.4, 0.46, 0.86, PALETTE.LACQUER_BLACK, 0, 6.24, 0, g);
  for (const s of [-1, 1]) {
    const tip = box(1.7, 0.44, 0.92, PALETTE.LACQUER_BLACK, s * (half + 2.02), 6.4, 0, g);
    tip.rotation.z = s * 0.3;
    box(0.5, 0.34, 0.7, PALETTE.VERMILION, s * (half + 1.95), 5.94, 0, g);
  }
  snowBlock(span + 2.7, 0.2, 0.76, 0, 6.58, 0, g);
  if (plate) {
    for (const s of [-1, 1]) {
      const sign = new THREE.Mesh(new THREE.BoxGeometry(2.1, 1.55, 0.12), plate);
      sign.position.set(0, 5.2, s * 0.38);
      g.add(sign);
      const chev = box(0.95, 0.15, 0.18, PALETTE.LACQUER_BLACK, 0.4, s > 0 ? 5.92 : 4.42, s * 0.34, g);
      chev.rotation.z = 0.55;
    }
  }
  return g;
}

/** Japanese stone lantern (tōrō) with snow-capped roof and warm glowing chamber. */
export function buildStoneLantern(scale = 1, lit = true): THREE.Group {
  const g = new THREE.Group();
  g.scale.setScalar(scale);
  add(new THREE.CylinderGeometry(0.6, 0.78, 0.34, 6), PALETTE.STONE, P(0, 0.17, 0), g);
  add(new THREE.CylinderGeometry(0.28, 0.38, 1.3, 8), PALETTE.STONE, P(0, 0.95, 0), g);
  add(new THREE.CylinderGeometry(0.64, 0.46, 0.26, 6), PALETTE.STONE, P(0, 1.7, 0), g);
  box(0.84, 0.72, 0.84, PALETTE.STONE, 0, 2.19, 0, g);
  if (lit) {
    box(0.52, 0.46, 0.9, PALETTE.LAMP_WARM, 0, 2.19, 0, g);
    box(0.9, 0.46, 0.52, PALETTE.LAMP_WARM, 0, 2.19, 0, g);
    lightPool(PALETTE.POOL_WARM, 8, 0, 0, g);
  }
  add(new THREE.ConeGeometry(0.96, 0.62, 6), PALETTE.STONE, P(0, 2.88, 0), g);
  snowBlock(1.24, 0.2, 1.24, 0, 3.14, 0, g);
  add(new THREE.SphereGeometry(0.15, 8, 6), PALETTE.STONE, P(0, 3.36, 0), g);
  return g;
}

/** Swooping festival line of glowing paper lanterns strung between two wooden posts. */
export function buildLanternString(span = 14, count = 7, red = true): THREE.Group {
  const g = new THREE.Group();
  const half = span / 2, postH = 4.3, sag = 1.35;
  for (const s of [-1, 1]) {
    box(0.26, postH, 0.26, PALETTE.TRIM, s * half, postH / 2, 0, g);
    box(0.5, 0.22, 0.5, PALETTE.LACQUER_BLACK, s * half, 0.11, 0, g);
    snowBlock(0.42, 0.12, 0.42, s * half, postH + 0.06, 0, g);
    add(new THREE.SphereGeometry(0.12, 7, 6), PALETTE.GOLD_BELL, P(s * half, postH - 0.05, 0), g);
  }
  const curve = new THREE.CatmullRomCurve3([
    P(-half, postH - 0.12, 0), P(-half * 0.5, postH - 0.12 - sag * 0.78, 0), P(0, postH - 0.12 - sag, 0),
    P(half * 0.5, postH - 0.12 - sag * 0.78, 0), P(half, postH - 0.12, 0),
  ]);
  add(new THREE.TubeGeometry(curve, 18, 0.035, 5, false), PALETTE.INK, null, g);
  for (let i = 0; i < count; i++) {
    const p = curve.getPoint((i + 1) / (count + 1));
    const mat = i % 2 === 0 && red ? PALETTE.LAMP_RED : PALETTE.LAMP_WARM;
    rod(P(p.x, p.y, 0), P(p.x, p.y - 0.14, 0), 0.02, PALETTE.INK, g);
    add(new THREE.SphereGeometry(0.3, 10, 8), mat, P(p.x, p.y - 0.48, 0), g).scale.set(1, 1.25, 1);
    add(new THREE.CylinderGeometry(0.17, 0.17, 0.09, 10), PALETTE.LACQUER_BLACK, P(p.x, p.y - 0.12, 0), g);
    add(new THREE.CylinderGeometry(0.14, 0.14, 0.08, 10), PALETTE.LACQUER_BLACK, P(p.x, p.y - 0.86, 0), g);
    lightPool(red && i % 2 === 0 ? PALETTE.POOL_RED : PALETTE.POOL_WARM, 7, p.x, 0, g);
  }
  return g;
}

/** Grand vermilion shrine (haiden): glowing shoji, curved tiled roof, shimenawa rope, offering box & stone steps. Door faces +z. */
export function buildShrine(scale = 1): THREE.Group {
  const g = new THREE.Group();
  g.scale.setScalar(scale);
  const W = 16, D = 11, podH = 1.1, wallW = 12.2, wallD = 8.2, wallH = 4.0, floorY = podH, wallTop = floorY + wallH;
  // Stone podium, dark timber veranda, front steps
  box(W + 1.8, podH, D + 1.8, PALETTE.STONE, 0, podH / 2, 0, g);
  box(W + 0.5, 0.2, D + 0.5, PALETTE.WOOD_DARK, 0, floorY + 0.02, 0, g);
  for (let i = 0; i < 3; i++) {
    const sy = floorY - 0.18 - i * 0.3, sz = D / 2 + 1.24 + i * 0.64, sw = 7.6 - i * 0.5;
    box(sw, 0.3, 0.72, PALETTE.STONE, 0, sy, sz, g);
    snowBlock(sw * 0.9, 0.09, 0.5, 0, sy + 0.19, sz, g);
  }
  box(8.4, 0.16, 1.2, PALETTE.STONE, 0, 0.08, D / 2 + 3.1, g);
  // Plaster hall body with dark timber lower & upper bands
  box(wallW, wallH, wallD, PALETTE.PLASTER, 0, floorY + wallH / 2, -0.5, g);
  box(wallW + 0.16, 0.6, wallD + 0.16, PALETTE.WOOD_DARK, 0, floorY + 0.3, -0.5, g);
  box(wallW + 0.16, 0.36, wallD + 0.16, PALETTE.WOOD_DARK, 0, wallTop - 0.18, -0.5, g);
  // Vermilion pillars: front/back colonnade + side bays on stone footings
  for (const x of [-5.9, -3.55, -1.2, 1.2, 3.55, 5.9]) {
    for (const z of [4.3, -4.2]) {
      box(0.42, wallH + 0.5, 0.42, PALETTE.VERMILION, x, floorY + (wallH + 0.5) / 2, z, g);
      box(0.62, 0.22, 0.62, PALETTE.STONE, x, floorY + 0.11, z, g);
    }
  }
  for (const x of [-5.9, 5.9]) for (const z of [-1.6, 1.4]) {
    box(0.42, wallH + 0.5, 0.42, PALETTE.VERMILION, x, floorY + (wallH + 0.5) / 2, z, g);
  }
  // Vermilion tie beams
  for (const z of [4.3, -4.2]) box(W - 1.4, 0.3, 0.32, PALETTE.VERMILION, 0, 4.86, z, g);
  for (const s of [-1, 1]) box(0.3, 0.3, 8.9, PALETTE.VERMILION, s * 5.9, 4.86, 0, g);
  // Front glowing shoji panels latticed in dark timber + central double doors with gold pulls
  for (const px of [-4.72, -2.37, 2.37, 4.72]) {
    box(1.82, 2.35, 0.12, PALETTE.WINDOW, px, 2.95, 3.62, g);
    for (const gy of [2.1, 2.8, 3.5, 4.12]) box(1.92, 0.07, 0.16, PALETTE.WOOD_DARK, px, gy, 3.67, g);
    for (const gx of [-0.5, 0, 0.5]) box(0.07, 2.4, 0.16, PALETTE.WOOD_DARK, px + gx, 2.95, 3.67, g);
  }
  for (const s of [-1, 1]) {
    box(0.86, 2.5, 0.16, PALETTE.WOOD_DARK, s * 0.5, 2.95, 3.62, g);
    box(0.1, 0.4, 0.2, PALETTE.GOLD_BELL, s * 0.16, 3.0, 3.73, g);
  }
  box(2.1, 0.22, 0.3, PALETTE.VERMILION, 0, 4.35, 3.68, g);
  // Side shoji windows
  for (const s of [-1, 1]) for (const wz of [-2.2, 0.8]) {
    box(0.14, 1.5, 1.7, PALETTE.WINDOW, s * 6.16, 3.2, wz, g);
    for (const gy of [2.62, 3.2, 3.78]) box(0.2, 0.07, 1.84, PALETTE.WOOD_DARK, s * 6.18, gy, wz, g);
    box(0.22, 0.12, 1.95, PALETTE.WOOD_DARK, s * 6.18, 4.0, wz, g);
  }
  // Offering box (saisen-bako), hanging bell rope & gold bell
  box(2.2, 0.86, 1.05, PALETTE.WOOD_DARK, 0, floorY + 0.45, 5.0, g);
  for (let k = -2; k <= 2; k++) box(0.14, 0.08, 0.95, PALETTE.WOOD_WARM, k * 0.38, floorY + 0.92, 5.0, g);
  box(2.3, 0.12, 1.15, PALETTE.GOLD_BELL, 0, floorY + 0.06, 5.0, g);
  rod(P(0, 4.86, 5.08), P(0, 4.05, 5.08), 0.07, PALETTE.STRAW, g);
  add(new THREE.SphereGeometry(0.24, 10, 8), PALETTE.GOLD_BELL, P(0, 4.0, 5.08), g);
  // Shimenawa straw rope with folded paper shide & tassels
  const rope = add(new THREE.CylinderGeometry(0.23, 0.3, 10.2, 10), PALETTE.STRAW, P(0, 4.5, 4.56), g);
  rope.rotation.z = Math.PI / 2;
  for (const sx of [-3.7, -1.25, 1.25, 3.7]) {
    for (let k = 0; k < 3; k++) {
      const sh = box(0.3, 0.26, 0.06, PALETTE.PAPER, sx + (k % 2 ? 0.14 : -0.03), 4.16 - k * 0.27, 4.8, g);
      sh.rotation.z = k % 2 ? 0.28 : -0.28;
    }
  }
  for (const sx of [-2.5, 2.5]) add(new THREE.ConeGeometry(0.15, 0.62, 7), PALETTE.STRAW, P(sx, 4.06, 4.56), g);
  // Hanging paper lanterns under the front eaves
  for (const lx of [-5.3, -2.95, 2.95, 5.3]) {
    rod(P(lx, 6.85, 6.25), P(lx, 6.5, 6.25), 0.03, PALETTE.INK, g);
    paperLantern(lx, 6.15, 6.25, g, lx % 2 > 0 ? PALETTE.LAMP_WARM : PALETTE.LAMP_RED, lx % 2 > 0 ? '#ffb060' : '#ff5a44', 2.8);
    lightPool(lx % 2 > 0 ? PALETTE.POOL_WARM : PALETTE.POOL_RED, 9, lx, 6.4, g);
  }
  // Curved two-tier tiled roof with snow, black eave trims & vermilion underside
  const zc = -0.5;
  const roofSlab = (yMid: number, zMid: number, slopeLen: number, ang: number, w: number, th: number, snowW: number, snowLen: number, eave: boolean) => {
    const grp = new THREE.Group();
    grp.position.set(0, yMid, zMid);
    grp.rotation.x = ang;
    g.add(grp);
    box(w, th, slopeLen, PALETTE.ROOF_TILE, 0, 0, 0, grp);
    snowBlock(snowW, 0.2, snowLen, 0, th / 2 + 0.13, 0, grp);
    if (eave) {
      const sd = Math.sign(ang);
      box(w + 0.18, 0.24, 0.22, PALETTE.LACQUER_BLACK, 0, -0.02, sd * slopeLen * 0.5, grp);
      box(w - 0.2, 0.14, 0.16, PALETTE.VERMILION, 0, -0.17, sd * (slopeLen * 0.5 - 0.12), grp);
    }
  };
  for (const sd of [-1, 1]) {
    roofSlab(9.02, zc + sd * 2.4, 5.7, sd * 0.488, W + 3.4, 0.3, W + 2.6, 3.9, false); // upper sweep
    roofSlab(7.12, zc + sd * 6.25, 3.22, sd * 0.407, W + 4.8, 0.26, W + 4.1, 2.05, true); // lower sweep
  }
  // Ridge beam, snow ridge roll & golden end ornaments
  box(W + 3.9, 0.55, 0.82, PALETTE.ROOF_TILE, 0, 10.42, zc, g);
  const ridgeSnow = add(new THREE.CylinderGeometry(0.23, 0.23, W + 4.0, 10), PALETTE.SNOW_SOFT, P(0, 10.84, zc), g);
  ridgeSnow.rotation.z = Math.PI / 2;
  for (const s of [-1, 1]) {
    box(0.62, 0.8, 1.0, PALETTE.LACQUER_BLACK, s * (W / 2 + 1.92), 10.5, zc, g);
    const horn = box(1.1, 0.3, 0.45, PALETTE.GOLD_BELL, s * (W / 2 + 2.35), 10.95, zc, g);
    horn.rotation.z = s * 0.55;
  }
  // Plaster gable triangles with vermilion king posts & gold crests
  for (const s of [-1, 1]) {
    const tri = new THREE.Shape();
    tri.moveTo(-3.9, 0); tri.lineTo(3.9, 0); tri.lineTo(0, 4.3); tri.closePath();
    const gab = new THREE.ExtrudeGeometry(tri, { depth: 0.34, bevelEnabled: false });
    gab.translate(0, 0, -0.17);
    gab.rotateY(Math.PI / 2);
    add(gab, PALETTE.PLASTER, P(s * 6.05, 5.15, zc), g);
    box(0.36, 2.4, 0.34, PALETTE.VERMILION, s * 6.2, 6.55, zc, g);
    const orn = add(new THREE.OctahedronGeometry(0.55, 0), PALETTE.GOLD_BELL, P(s * 6.34, 7.85, zc), g);
    orn.scale.set(0.28, 1, 0.78);
  }
  // Warm shrine glow & ground light pools
  glow('#ffd26a', 8.5, P(0, 6.2, 4.6), g);
  lightPool(PALETTE.POOL_GOLD, 30, 0, 8, g);
  lightPool(PALETTE.POOL_WARM, 22, 0, 21, g);
  return g;
}

/** Five-story vermilion & plaster pagoda with tiled eaves, snow-capped roofs and a golden spire. */
export function buildPagoda(scale = 1): THREE.Group {
  const g = new THREE.Group();
  g.scale.setScalar(scale);
  box(9.8, 1.1, 9.8, PALETTE.STONE, 0, 0.55, 0, g);
  box(10.4, 0.22, 10.4, PALETTE.WOOD_DARK, 0, 1.16, 0, g);
  for (let i = 0; i < 2; i++) {
    box(3.9 - i * 0.45, 0.3, 0.66, PALETTE.STONE, 0, 0.86 - i * 0.3, 5.55 + i * 0.58, g);
    snowBlock((3.9 - i * 0.45) * 0.9, 0.08, 0.46, 0, 1.04 - i * 0.3, 5.55 + i * 0.58, g);
  }
  let y = 1.27;
  for (let i = 0; i < 5; i++) {
    const half = 3.3 * Math.pow(0.88, i);
    const bh = i === 0 ? 3.45 : 2.35;
    box(half * 1.62, bh, half * 1.62, PALETTE.PLASTER, 0, y + bh / 2, 0, g);
    box(half * 1.74, 0.34, half * 1.74, PALETTE.WOOD_DARK, 0, y + 0.17, 0, g);
    box(half * 1.74, 0.3, half * 1.74, PALETTE.VERMILION, 0, y + bh - 0.15, 0, g);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      box(0.34, bh, 0.34, PALETTE.VERMILION, sx * half, y + bh / 2, sz * half, g);
    }
    // Glowing shoji window on each of the four faces
    const wy = y + bh * 0.57, ww = half * 0.82, wh = bh * 0.48;
    box(ww, wh, 0.12, PALETTE.WINDOW, 0, wy, half * 0.82 + 0.02, g);
    box(ww, wh, 0.12, PALETTE.WINDOW, 0, wy, -half * 0.82 - 0.02, g);
    box(0.12, wh, ww, PALETTE.WINDOW, half * 0.82 + 0.02, wy, 0, g);
    box(0.12, wh, ww, PALETTE.WINDOW, -half * 0.82 - 0.02, wy, 0, g);
    for (const sd of [-1, 1]) {
      box(ww * 1.08, 0.09, 0.18, PALETTE.WOOD_DARK, 0, wy + wh * 0.5, sd * (half * 0.82 + 0.04), g);
      box(ww * 1.08, 0.09, 0.18, PALETTE.WOOD_DARK, 0, wy - wh * 0.5, sd * (half * 0.82 + 0.04), g);
      box(0.18, 0.09, ww * 1.08, PALETTE.WOOD_DARK, sd * (half * 0.82 + 0.04), wy + wh * 0.5, 0, g);
      box(0.18, 0.09, ww * 1.08, PALETTE.WOOD_DARK, sd * (half * 0.82 + 0.04), wy - wh * 0.5, 0, g);
    }
    // Wide eave slab with black lacquer & vermilion rim, then a four-sided tiled pyramid roof
    const ry0 = y + bh;
    box(half * 5.2, 0.22, half * 5.2, PALETTE.LACQUER_BLACK, 0, ry0 + 0.11, 0, g);
    box(half * 4.9, 0.14, half * 4.9, PALETTE.VERMILION, 0, ry0 + 0.27, 0, g);
    const roofH = i === 0 ? 2.0 : 1.62;
    const roofBase = ry0 + 0.34;
    const roof = new THREE.Mesh(new THREE.ConeGeometry(half * 3.3, roofH, 4), PALETTE.ROOF_TILE);
    roof.rotation.y = Math.PI / 4;
    roof.position.set(0, roofBase + roofH / 2, 0);
    g.add(roof);
    const snowRoof = new THREE.Mesh(new THREE.ConeGeometry(half * 2.05, roofH * 0.55, 4), PALETTE.SNOW_SOFT);
    snowRoof.rotation.y = Math.PI / 4;
    snowRoof.position.set(0, roofBase + roofH * 0.72, 0);
    g.add(snowRoof);
    y = roofBase + roofH * 0.78;
  }
  // Golden sōrin spire with nine rings
  const spireBase = y + 0.05;
  rod(P(0, spireBase - 0.3, 0), P(0, spireBase + 4.6, 0), 0.13, PALETTE.GOLD_BELL, g);
  for (let k = 0; k < 5; k++) add(new THREE.CylinderGeometry(0.44 - k * 0.05, 0.44 - k * 0.05, 0.1, 10), PALETTE.GOLD_BELL, P(0, spireBase + 0.85 + k * 0.62, 0), g);
  add(new THREE.SphereGeometry(0.24, 10, 8), PALETTE.GOLD_BELL, P(0, spireBase + 4.75, 0), g);
  glow('#ffcf7a', 6.5, P(0, 13.5, 0), g);
  lightPool(PALETTE.POOL_GOLD, 24, 0, 0, g);
  return g;
}

/** Two-story hot-spring ryokan: glowing shoji, noren curtain, red entrance lanterns, tiled roofs, pent eave skirt & bath vent. Door faces +z. */
export function buildBathhouse(scale = 1): THREE.Group {
  const g = new THREE.Group();
  g.scale.setScalar(scale);
  const W = 15, D = 10, base = 0.5, h1 = 3.3, h2 = 2.9, top1 = base + h1, top2 = top1 + h2;
  box(W + 1.2, base, D + 1.2, PALETTE.STONE, 0, base / 2, 0, g);
  box(W + 0.8, 0.22, D + 0.8, PALETTE.WOOD_DARK, 0, base + 0.09, 0, g);
  // Ground floor plaster body & dark timber skirt
  box(W, h1, D, PALETTE.PLASTER, 0, base + h1 / 2, 0, g);
  box(W + 0.14, 0.95, D + 0.14, PALETTE.WOOD_DARK, 0, base + 0.475, 0, g);
  // Vermilion posts across the front + corners
  for (const x of [-7.2, -4.3, -1.4, 1.4, 4.3, 7.2]) box(0.34, h1, 0.34, PALETTE.VERMILION, x, base + h1 / 2 + 0.05, D / 2 + 0.06, g);
  for (const s of [-1, 1]) box(0.34, h1, 0.34, PALETTE.VERMILION, s * (W / 2 + 0.06), base + h1 / 2 + 0.05, s * 3.0, g);
  // Front shoji bays with lattice bars
  for (const px of [-5.75, -2.85, 2.85, 5.75]) {
    box(2.2, 1.75, 0.12, PALETTE.WINDOW, px, base + 1.7, D / 2 + 0.04, g);
    for (const gy of [1.15, 1.7, 2.25]) box(2.32, 0.07, 0.16, PALETTE.WOOD_DARK, px, base + gy, D / 2 + 0.08, g);
    for (const gx of [-0.55, 0, 0.55]) box(0.07, 1.82, 0.16, PALETTE.WOOD_DARK, px + gx, base + 1.7, D / 2 + 0.08, g);
  }
  // Central entrance: timber frame, glowing sliding doors, indigo noren curtain
  box(2.7, 2.55, 0.2, PALETTE.WOOD_DARK, 0, base + 1.42, D / 2 + 0.02, g);
  box(2.1, 2.2, 0.14, PALETTE.WINDOW, 0, base + 1.32, D / 2 + 0.12, g);
  box(0.08, 2.2, 0.18, PALETTE.WOOD_DARK, 0, base + 1.32, D / 2 + 0.16, g);
  box(2.8, 0.1, 0.1, PALETTE.WOOD_DARK, 0, base + 2.52, D / 2 + 0.34, g);
  for (const nx of [-0.9, -0.3, 0.3, 0.9]) {
    box(0.52, 0.95, 0.05, PALETTE.NOREN, nx, base + 2.02, D / 2 + 0.34, g);
    box(0.3, 0.2, 0.06, PALETTE.PAPER, nx, base + 2.12, D / 2 + 0.37, g);
  }
  // Entrance red paper lanterns with warm pools
  for (const lx of [-1.95, 1.95]) {
    rod(P(lx, base + 3.05, D / 2 + 0.5), P(lx, base + 2.92, D / 2 + 0.5), 0.03, PALETTE.INK, g);
    paperLantern(lx, base + 2.6, D / 2 + 0.5, g, PALETTE.LAMP_RED, '#ff5a44', 3.4);
    lightPool(PALETTE.POOL_RED, 11, lx, D / 2 + 1.6, g);
  }
  lightPool(PALETTE.POOL_WARM, 18, 0, D / 2 + 2.6, g);
  // Upper floor with shoji row, timber rails & vermilion corner posts
  box(W - 2.0, h2, D - 2.0, PALETTE.PLASTER, 0, top1 + h2 / 2, -0.3, g);
  box(W - 1.9, 0.5, D - 1.9, PALETTE.WOOD_DARK, 0, top1 + 0.25, -0.3, g);
  box(W - 1.9, 0.34, D - 1.9, PALETTE.WOOD_DARK, 0, top2 - 0.17, -0.3, g);
  for (const s of [-1, 1]) for (const sz of [-1, 1]) {
    box(0.36, h2, 0.36, PALETTE.VERMILION, s * (W / 2 - 1.1), top1 + h2 / 2, -0.3 + sz * (D / 2 - 1.1), g);
  }
  for (const wx of [-4.25, -2.15, 0, 2.15, 4.25]) {
    box(1.7, 1.45, 0.12, PALETTE.WINDOW, wx, top1 + 1.5, 3.74, g);
    box(1.82, 0.08, 0.16, PALETTE.WOOD_DARK, wx, top1 + 1.5, 3.78, g);
    box(0.08, 1.52, 0.16, PALETTE.WOOD_DARK, wx, top1 + 1.5, 3.78, g);
  }
  // Pent eave skirt wrapping the first floor
  const pent = (w: number, len: number, ang: number, x: number, y: number, z: number, rotY: number) => {
    const grp = new THREE.Group();
    grp.position.set(x, y, z);
    grp.rotation.set(ang, rotY, 0, 'YXZ');
    g.add(grp);
    box(w, 0.2, len, PALETTE.ROOF_TILE, 0, 0, 0, grp);
    snowBlock(w - 0.5, 0.18, len * 0.64, 0, 0.2, 0, grp);
    box(w + 0.12, 0.2, 0.18, PALETTE.LACQUER_BLACK, 0, -0.03, len / 2, grp);
  };
  pent(W + 2.4, 2.9, 0.3, 0, 3.9, D / 2 + 1.25, 0);
  pent(W + 2.4, 2.9, -0.3, 0, 3.9, -D / 2 - 1.25, Math.PI);
  pent(D + 1.2, 2.9, 0.3, W / 2 + 1.3, 3.9, 0, Math.PI / 2);
  pent(D + 1.2, 2.9, 0.3, -W / 2 - 1.3, 3.9, 0, -Math.PI / 2);
  // Main gable roof with snow & ridge roll
  const rise = 3.0, half = D / 2 + 0.5, ang = Math.atan2(rise, half - 0.6), slope = (half + 0.5) / Math.cos(ang), ridge = top2 + rise + 0.15;
  for (const s of [-1, 1]) {
    const p = new THREE.Group();
    p.position.set(0, ridge, -0.3);
    p.rotation.x = s * ang;
    g.add(p);
    box(W + 1.8, 0.26, slope, PALETTE.ROOF_TILE, 0, 0, (s * slope) / 2, p);
    snowBlock(W + 1.4, 0.24, slope * 0.62, 0, 0.22, s * slope * 0.3, p);
    box(W + 1.92, 0.22, 0.2, PALETTE.LACQUER_BLACK, 0, -0.04, s * slope, p);
  }
  const ridgeCap = add(new THREE.CylinderGeometry(0.23, 0.23, W + 2.0, 10), PALETTE.SNOW_SOFT, P(0, ridge + 0.2, -0.3), g);
  ridgeCap.rotation.z = Math.PI / 2;
  for (const s of [-1, 1]) {
    const tri = new THREE.Shape();
    tri.moveTo(-4, 0); tri.lineTo(4, 0); tri.lineTo(0, rise); tri.closePath();
    const gab = new THREE.ExtrudeGeometry(tri, { depth: 0.3, bevelEnabled: false });
    gab.translate(0, 0, -0.15);
    gab.rotateY(Math.PI / 2);
    add(gab, PALETTE.WOOD_DARK, P(s * 6.52, top2, -0.3), g);
    const orn = add(new THREE.OctahedronGeometry(0.42, 0), PALETTE.GOLD_BELL, P(s * 6.74, top2 + 1.9, -0.3), g);
    orn.scale.set(0.3, 1, 0.8);
  }
  // Wooden bath steam vent on the roof
  box(1.0, 1.3, 1.0, PALETTE.WOOD_DARK, -4.2, ridge + 0.15, -1.6, g);
  snowBlock(1.15, 0.18, 1.15, -4.2, ridge + 0.88, -1.6, g);
  g.userData['chimney'] = P(-4.2, ridge + 1.0, -1.6);
  glow('#ffb060', 7.0, P(0, base + 2.4, D / 2 + 1.2), g);
  return g;
}

/** Small open-front tea pavilion with a four-sided tiled roof, noren curtain, warm lantern & shoji glow. */
export function buildTeaHouse(scale = 1, red = true): THREE.Group {
  const g = new THREE.Group();
  g.scale.setScalar(scale);
  box(7.8, 0.46, 7.0, PALETTE.STONE, 0, 0.23, 0, g);
  box(8.2, 0.18, 7.4, PALETTE.WOOD_DARK, 0, 0.55, 0, g);
  const floor = 0.64;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    box(0.36, 3.05, 0.36, PALETTE.VERMILION, sx * 3.25, floor + 1.52, sz * 2.75, g);
    box(0.52, 0.2, 0.52, PALETTE.STONE, sx * 3.25, floor + 0.1, sz * 2.75, g);
  }
  // Back & side plaster walls with a timber mid rail
  box(6.5, 2.75, 0.24, PALETTE.PLASTER, 0, floor + 1.38, -2.65, g);
  box(0.24, 2.75, 5.4, PALETTE.PLASTER, -3.25, floor + 1.38, 0, g);
  box(0.24, 2.75, 5.4, PALETTE.PLASTER, 3.25, floor + 1.38, 0, g);
  for (const s of [-1, 1]) box(0.3, 0.26, 5.6, PALETTE.WOOD_DARK, s * 3.25, floor + 1.2, 0, g);
  box(6.7, 0.28, 0.3, PALETTE.WOOD_DARK, 0, floor + 1.2, -2.65, g);
  // Front beam, noren curtain & open-view shoji screen at the back
  box(6.9, 0.32, 0.32, PALETTE.VERMILION, 0, floor + 2.95, 2.75, g);
  box(2.8, 1.6, 0.1, PALETTE.WINDOW, 0, floor + 1.5, -2.5, g);
  box(3.0, 0.1, 0.16, PALETTE.WOOD_DARK, 0, floor + 2.36, -2.46, g);
  box(0.1, 1.7, 0.16, PALETTE.WOOD_DARK, 0, floor + 1.5, -2.46, g);
  for (const nx of [-1.0, -0.34, 0.34, 1.0]) {
    box(0.56, 0.9, 0.05, PALETTE.NOREN, nx, floor + 2.36, 2.78, g);
    box(0.3, 0.18, 0.06, PALETTE.PAPER, nx, floor + 2.46, 2.81, g);
  }
  // Counter bench & tea set inside
  box(3.4, 0.62, 0.9, PALETTE.WOOD_WARM, 0, floor + 0.31, 0.9, g);
  add(new THREE.CylinderGeometry(0.22, 0.22, 0.22, 8), PALETTE.WOOD_DARK, P(-0.8, floor + 0.73, 0.9), g);
  add(new THREE.SphereGeometry(0.2, 8, 6), PALETTE.GOLD_BELL, P(0.6, floor + 0.82, 0.9), g);
  // Four-sided hip roof with black eave slab, vermilion rim, snow cap & gold finial
  box(9.2, 0.24, 8.2, PALETTE.LACQUER_BLACK, 0, 3.86, 0, g);
  box(8.7, 0.14, 7.7, PALETTE.VERMILION, 0, 4.02, 0, g);
  const roof = new THREE.Mesh(new THREE.ConeGeometry(6.2, 2.5, 4), PALETTE.ROOF_TILE);
  roof.rotation.y = Math.PI / 4;
  roof.position.set(0, 5.3, 0);
  g.add(roof);
  const snowRoof = new THREE.Mesh(new THREE.ConeGeometry(3.7, 1.35, 4), PALETTE.SNOW_SOFT);
  snowRoof.rotation.y = Math.PI / 4;
  snowRoof.position.set(0, 5.78, 0);
  g.add(snowRoof);
  add(new THREE.SphereGeometry(0.24, 9, 7), PALETTE.GOLD_BELL, P(0, 6.62, 0), g);
  rod(P(0, floor + 2.8, 2.95), P(0, floor + 2.66, 2.95), 0.03, PALETTE.INK, g);
  paperLantern(0, floor + 2.38, 2.95, g, red ? PALETTE.LAMP_RED : PALETTE.LAMP_WARM, red ? '#ff5a44' : '#ffb060', 3.2);
  lightPool(red ? PALETTE.POOL_RED : PALETTE.POOL_WARM, 13, 0, 3.9, g);
  lightPool(PALETTE.POOL_WARM, 16, 0, 0, g);
  return g;
}

/** Festival yatai stall: striped awning, snow cap, hanging paper lanterns, bowls & crates on the counter. */
export function buildFestivalStall(): THREE.Group {
  const g = new THREE.Group();
  box(3.2, 0.2, 2.0, PALETTE.STONE, 0, 0.1, 0, g);
  for (const sx of [-1.4, 1.4]) {
    box(0.16, 2.2, 0.16, PALETTE.WOOD_DARK, sx, 1.2, 0.78, g);
    box(0.16, 2.72, 0.16, PALETTE.WOOD_DARK, sx, 1.46, -0.72, g);
  }
  box(2.9, 0.85, 0.6, PALETTE.WOOD_WARM, 0, 0.62, 0.6, g);
  box(3.06, 0.12, 0.78, PALETTE.LACQUER_BLACK, 0, 1.08, 0.6, g);
  box(2.9, 2.1, 0.12, PALETTE.WOOD_DARK, 0, 1.3, -0.72, g);
  const aw = new THREE.Group();
  aw.position.set(0, 2.66, 0);
  aw.rotation.x = 0.26;
  g.add(aw);
  box(3.5, 0.14, 2.3, PALETTE.AWNING, 0, 0, 0.05, aw);
  box(3.5, 0.3, 0.1, PALETTE.AWNING, 0, -0.2, 1.16, aw);
  snowBlock(3.54, 0.2, 1.3, 0, 0.16, -0.4, aw);
  // Hanging paper lanterns under the front valance
  for (let i = 0; i < 4; i++) {
    const lx = -1.23 + i * 0.82;
    rod(P(lx, 2.56, 1.2), P(lx, 2.45, 1.2), 0.025, PALETTE.INK, g);
    add(new THREE.SphereGeometry(0.2, 9, 7), i % 2 ? PALETTE.LAMP_WARM : PALETTE.LAMP_RED, P(lx, 2.26, 1.2), g).scale.set(1, 1.25, 1);
    add(new THREE.CylinderGeometry(0.12, 0.12, 0.07, 8), PALETTE.LACQUER_BLACK, P(lx, 2.51, 1.2), g);
    add(new THREE.CylinderGeometry(0.1, 0.1, 0.06, 8), PALETTE.LACQUER_BLACK, P(lx, 2.01, 1.2), g);
  }
  // Steaming bowls & a lacquer crate on the counter
  for (let i = 0; i < 3; i++) add(new THREE.CylinderGeometry(0.22, 0.16, 0.14, 9), PALETTE.FRAME, P(-0.95, 1.21 + i * 0.13, 0.58), g);
  add(new THREE.CylinderGeometry(0.24, 0.2, 0.24, 9), PALETTE.LACQUER_BLACK, P(-0.25, 1.26, 0.58), g);
  add(new THREE.SphereGeometry(0.21, 9, 7), PALETTE.VERMILION, P(0.55, 1.3, 0.6), g);
  box(0.62, 0.34, 0.5, PALETTE.WOOD_WARM, 1.1, 1.31, 0.6, g);
  glow('#ffb060', 3.6, P(0, 2.26, 1.25), g);
  lightPool(PALETTE.POOL_WARM, 12, 0, 1.8, g);
  return g;
}

/** Stone komainu guardian fox on a pedestal with a red bib. Faces +z. */
export function buildKomainu(scale = 1): THREE.Group {
  const g = new THREE.Group();
  g.scale.setScalar(scale);
  box(1.15, 0.95, 1.5, PALETTE.STONE, 0, 0.48, 0, g);
  box(1.3, 0.16, 1.65, PALETTE.STONE, 0, 0.97, 0, g);
  snowBlock(1.16, 0.14, 1.5, 0, 1.1, 0, g);
  add(new THREE.CylinderGeometry(0.24, 0.4, 1.0, 8), PALETTE.STONE, P(0, 1.7, -0.1), g);
  add(new THREE.SphereGeometry(0.34, 9, 7), PALETTE.STONE, P(0, 2.36, 0.02), g);
  for (const s of [-1, 1]) {
    add(new THREE.ConeGeometry(0.14, 0.36, 5), PALETTE.STONE, P(s * 0.18, 2.75, 0.02), g);
    add(new THREE.SphereGeometry(0.05, 6, 5), PALETTE.INK, P(s * 0.13, 2.42, 0.3), g);
  }
  const snout = add(new THREE.ConeGeometry(0.16, 0.5, 6), PALETTE.STONE, P(0, 2.32, 0.32), g);
  snout.rotation.x = Math.PI / 2;
  const tail = add(new THREE.ConeGeometry(0.2, 0.95, 6), PALETTE.STONE, P(0, 2.15, -0.42), g);
  tail.rotation.x = -0.5;
  box(0.5, 0.28, 0.1, PALETTE.LAMP_RED, 0, 2.08, 0.3, g);
  return g;
}

/** Soft low-poly snow dollop (much cheaper than a rounded box, used in quantity on foliage). */
function snowPuff(x: number, y: number, z: number, sx: number, sy: number, sz: number, parent: THREE.Object3D) {
  const m = add(new THREE.SphereGeometry(1, 10, 6), PALETTE.SNOW_SOFT, P(x, y, z), parent);
  m.scale.set(sx, sy, sz);
}

/** Red maple or pink-blossom tree with snow resting on its crown. */
export function buildBlossomTree(kind: 'maple' | 'sakura', scale = 1): THREE.Group {
  const g = new THREE.Group();
  g.scale.setScalar(scale);
  const mat = kind === 'maple' ? PALETTE.MAPLE : PALETTE.SAKURA;
  add(new THREE.CylinderGeometry(0.13, 0.25, 2.3, 6), PALETTE.WOOD_DARK, P(0, 1.1, 0), g);
  rod(P(0, 1.9, 0), P(0.72, 3.0, 0.2), 0.08, PALETTE.WOOD_DARK, g);
  rod(P(0, 1.8, 0), P(-0.62, 2.9, -0.25), 0.08, PALETTE.WOOD_DARK, g);
  const blobs: [number, number, number, number][] = [
    [0, 3.55, 0, 1.25], [0.95, 3.1, 0.3, 0.9], [-0.9, 3.15, -0.25, 0.95], [0.15, 3.05, -0.85, 0.85], [-0.2, 3.0, 0.85, 0.8],
  ];
  for (const [x, y, z, r] of blobs) {
    const b = add(new THREE.IcosahedronGeometry(r, 0), mat, P(x, y, z), g);
    b.scale.set(1.1, 0.82, 1.1);
    b.rotation.set(x, y, z);
  }
  snowPuff(0.05, 4.2, 0, 0.86, 0.3, 0.8, g);
  snowPuff(0.95, 3.66, 0.3, 0.55, 0.22, 0.52, g);
  snowPuff(-0.88, 3.7, -0.25, 0.58, 0.22, 0.54, g);
  return g;
}

/** Clump of tall green bamboo stalks with snowy leaf tufts. */
export function buildBambooCluster(scale = 1, stalks = 8): THREE.Group {
  const g = new THREE.Group();
  g.scale.setScalar(scale);
  for (let i = 0; i < stalks; i++) {
    const a = (i / stalks) * Math.PI * 2 + (i % 3) * 0.7;
    const rad = 0.25 + (i % 4) * 0.32;
    const t = new THREE.Group();
    t.position.set(Math.cos(a) * rad, 0, Math.sin(a) * rad);
    t.rotation.z = Math.cos(a) * 0.035 * (i % 2 ? 1 : -1);
    t.rotation.x = Math.sin(a) * 0.03;
    g.add(t);
    const h = 6.2 + (i % 5) * 0.75;
    add(new THREE.CylinderGeometry(0.1, 0.16, h, 5), PALETTE.BAMBOO, P(0, h / 2, 0), t);
    for (let k = 0; k < 3; k++) add(new THREE.CylinderGeometry(0.18, 0.18, 0.12, 5), PALETTE.BAMBOO, P(0, 1.4 + k * 1.9, 0), t);
    for (let k = 0; k < 3; k++) {
      const leaf = add(new THREE.IcosahedronGeometry(0.62, 0), PALETTE.BAMBOO_LEAF, P(Math.cos(a + k * 2.1) * 0.5, h - 0.5 - k * 0.75, Math.sin(a + k * 2.1) * 0.5), t);
      leaf.scale.set(1.15, 0.62, 1.15);
      leaf.rotation.y = a + k;
    }
    if (i % 3 === 0) snowPuff(0, h + 0.08, 0, 0.42, 0.16, 0.42, t);
  }
  return g;
}

/** Flat drive-over vermilion garden bridge with arched railings, gold post caps. Deck runs along z. */
export function buildRedBridge(len = 20, width = 11): THREE.Group {
  const g = new THREE.Group();
  box(width, 0.24, len, PALETTE.WOOD_WARM, 0, 0.12, 0, g);
  for (let z = -len / 2 + 0.8; z <= len / 2 - 0.8; z += 2.1) box(width + 0.34, 0.14, 0.34, PALETTE.VERMILION, 0, 0.24, z, g);
  const arch = (z: number) => 1.0 + 0.85 * (1 - (z / (len / 2)) ** 2);
  for (const s of [-1, 1]) {
    const rx = s * (width / 2 - 0.16);
    box(0.3, 0.26, len, PALETTE.LACQUER_BLACK, rx, 0.34, 0, g);
    const segs = 8;
    let prevY = arch(-len / 2), prevZ = -len / 2;
    box(0.38, prevY, 0.5, PALETTE.VERMILION, rx, prevY / 2, -len / 2 + 0.25, g);
    for (let i = 1; i <= segs; i++) {
      const z1 = -len / 2 + (i / segs) * len;
      const y1 = arch(z1);
      box(0.26, y1, 0.26, PALETTE.VERMILION, rx, y1 / 2, z1, g);
      add(new THREE.SphereGeometry(0.16, 7, 5), PALETTE.GOLD_BELL, P(rx, y1 + 0.14, z1), g);
      const dz = z1 - prevZ, dy = y1 - prevY, dl = Math.hypot(dz, dy);
      const rail = box(0.2, 0.18, dl, PALETTE.VERMILION, rx, (y1 + prevY) / 2, (z1 + prevZ) / 2, g);
      rail.rotation.x = -Math.atan2(dy, dz);
      prevY = y1;
      prevZ = z1;
    }
  }
  return g;
}

export function exportGLB(obj: THREE.Object3D, filename = 'ink-model.glb'): Promise<ArrayBuffer | null> {
  const copy = obj.clone(true);
  // glTF has no sprites or ShaderMaterial: drop glow sprites and swap the parallax window shader for a warm emissive pane in the exported copy only.
  const strip: THREE.Object3D[] = [];
  copy.traverse(o => {
    if ((o as THREE.Sprite).isSprite) strip.push(o);
    else if (o instanceof THREE.Mesh && o.material instanceof THREE.ShaderMaterial) {
      o.material = new THREE.MeshStandardMaterial({ color: '#ffc46b', emissive: '#ff9d40', emissiveIntensity: 0.7, roughness: 0.7 });
    }
  });
  strip.forEach(o => o.removeFromParent());
  // Drop the empty scenery groups left behind after baking so the exported hierarchy only holds real meshes.
  const prune = (o: THREE.Object3D) => {
    for (const c of [...o.children]) {
      prune(c);
      if (!c.children.length && !(c as THREE.Mesh).isMesh && !(c as THREE.Points).isPoints && !(c as THREE.Line).isLine) c.removeFromParent();
    }
  };
  prune(copy);
  return new Promise(resolve => {
    new GLTFExporter().parse(
      copy,
      buf => {
        if (!(buf instanceof ArrayBuffer)) { resolve(null); return; }
        const a = document.createElement('a');
        a.href = URL.createObjectURL(new Blob([buf]));
        a.download = filename;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 2000);
        resolve(buf);
      },
      err => { console.error('GLB export error:', err); resolve(null); },
      { binary: true },
    );
  });
}
