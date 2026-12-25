// Surfaces and building parts for the campus map. Procedural textures are synthesized in Rust/WASM.
import * as THREE from 'three';
import { PALETTE } from '../materials';
import { core, texFromWasm } from '../wasm';

type RGB = [number, number, number];
const W = () => core!;

export function canvasTex(w: number, h: number, draw: (g: CanvasRenderingContext2D, w: number, h: number) => void, repeat = true) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d')!, w, h);
  const t = new THREE.CanvasTexture(c);
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
const speckled = (base: RGB, blotch: number, grain: number, freq = 5) => {
  const w = W();
  w.gen_speckled(256, base[0], base[1], base[2], blotch, grain, freq, base[0]);
  return texFromWasm(w.buf_a_ptr(), 256, 256);
};
const std = (p: THREE.MeshStandardMaterialParameters, tile = 0) => {
  const m = new THREE.MeshStandardMaterial(p);
  if (tile) m.userData['tile'] = tile;
  return m;
};
const flat = (color: string, roughness = 0.85) => std({ color, roughness });
/** Rendered masonry with visible courses, synthesized in Rust/WASM. */
const wall = (base: RGB) => {
  const w = W();
  w.gen_wall(256, base[0], base[1], base[2], base[0]);
  return std({
    roughness: 0.9,
    normalMap: PALETTE.BRICK_TAN.normalMap!,
    map: texFromWasm(w.buf_a_ptr(), 256, 256),
  }, 3.6);
};
/** Green sheet roofing with snow lying on it in patches, synthesized in Rust/WASM. */
const snowyGreen = (() => {
  const w = W();
  w.gen_snowy_green(256);
  return std({
    roughness: 0.65,
    normalMap: PALETTE.ROOF_RED.normalMap!,
    map: texFromWasm(w.buf_a_ptr(), 256, 256),
  }, 5);
})();

export const groundMaps = {
  dry: speckled([150, 133, 96], 70, 30, 6),
  lawn: speckled([106, 122, 62], 66, 34, 7),
  concrete: (() => {
    const w = W();
    w.gen_concrete(512);
    return texFromWasm(w.buf_a_ptr(), 512, 512);
  })(),
  paver: (() => {
    const w = W();
    w.gen_paver(256);
    return texFromWasm(w.buf_a_ptr(), 256, 256);
  })(),
};

export const M = {
  cream: wall([224, 213, 186]),
  brown: wall([158, 108, 76]),
  yellow: wall([226, 190, 98]),
  white: wall([226, 222, 212]),
  brick: std({ map: PALETTE.BRICK_TAN.map!, color: '#ffc0a0', normalMap: PALETTE.BRICK_TAN.normalMap!, roughness: 0.9 }, 2.6),
  brickTan: std({ map: PALETTE.BRICK_TAN.map!, color: '#fff0c8', roughness: 0.9 }, 2.6),
  tile: std({ map: PALETTE.ROOF_RED.map!, color: '#ffd0c0', normalMap: PALETTE.ROOF_RED.normalMap!, roughness: 0.75 }, 4),
  greenRoof: snowyGreen,
  snow: PALETTE.SNOW_SOFT,
  window: PALETTE.WINDOW,
  ice: PALETTE.ICE_LAKE,
  slab: std({ map: speckled([150, 146, 140], 46, 20, 6), roughness: 0.95 }, 7),
  granite: (() => {
    const w = W();
    w.gen_granite(256);
    return std({ map: texFromWasm(w.buf_a_ptr(), 256, 256), roughness: 0.35, metalness: 0.15 }, 2);
  })(),
  dark: flat('#3b3d42', 0.6),
  glass: std({ color: '#1d2b3a', roughness: 0.1, metalness: 0.75 }),
  skylight: std({ color: '#8fc4d8', roughness: 0.15, metalness: 0.5 }),
  frame: flat('#e9e5da', 0.6),
  iron: std({ color: '#17181c', roughness: 0.45, metalness: 0.7 }),
  pole: std({ color: '#c3c8cf', roughness: 0.3, metalness: 0.9 }),
  kerbBlack: flat('#202024'),
  kerbWhite: flat('#e4e2dc'),
  redPost: flat('#9c3428'),
  trunk: flat('#b9ac98', 0.95),
  palmTrunk: flat('#6e573f', 0.95),
  soil: flat('#8a6a48', 1),
  water: PALETTE.ICE_LAKE,
  lamp: std({ color: '#fff3cf', emissive: '#ffd890', emissiveIntensity: 1.2 }),
  saffron: std({ color: '#ff9933', roughness: 0.7, side: THREE.DoubleSide }),
  flagWhite: std({ color: '#f7f7f2', roughness: 0.7, side: THREE.DoubleSide }),
  flagGreen: std({ color: '#138808', roughness: 0.7, side: THREE.DoubleSide }),
  navy: flat('#1b2a6b'),
  shrub: std({ color: '#56702f', roughness: 0.95, flatShading: true }),
  redShrub: std({ color: '#7a2f30', roughness: 0.95, flatShading: true }),
};

export function mesh(parent: THREE.Object3D, geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, ry = 0) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.rotation.y = ry;
  parent.add(m);
  return m;
}
export const box = (p: THREE.Object3D, w: number, h: number, d: number, mat: THREE.Material, x: number, y: number, z: number, ry = 0) =>
  mesh(p, new THREE.BoxGeometry(w, h, d), mat, x, y, z, ry);
export const cyl = (p: THREE.Object3D, rt: number, rb: number, h: number, mat: THREE.Material, x: number, y: number, z: number, seg = 10) =>
  mesh(p, new THREE.CylinderGeometry(rt, rb, h, seg), mat, x, y, z);
export function group(parent: THREE.Object3D, x: number, z: number, ry = 0, name = '') {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.rotation.y = ry;
  g.name = name;
  parent.add(g);
  return g;
}

/** Closed shape from four-cornered faces, with UVs so that it can carry a texture. */
export function quads(parent: THREE.Object3D, faces: number[][][], mat: THREE.Material) {
  const pos: number[] = [], uv: number[] = [];
  for (const f of faces) for (const i of [0, 1, 2, 0, 2, 3]) { pos.push(...f[i]!); uv.push(0, 0); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return mesh(parent, g, mat, 0, 0, 0);
}
/** Sloped skirt or hip roof: rectangle w0×d0 at y0 narrowing to w1×d1 at y1. */
export function slope(p: THREE.Object3D, w0: number, d0: number, y0: number, w1: number, d1: number, y1: number, mat: THREE.Material, cx = 0, cz = 0) {
  const ring = (w: number, d: number, y: number) => [[cx - w / 2, y, cz + d / 2], [cx + w / 2, y, cz + d / 2], [cx + w / 2, y, cz - d / 2], [cx - w / 2, y, cz - d / 2]];
  const a = ring(w0, d0, y0), b = ring(w1, d1, y1);
  quads(p, [0, 1, 2, 3].map(i => [a[i]!, a[(i + 1) % 4]!, b[(i + 1) % 4]!, b[i]!]), mat);
  // snow settles on the upper part of every tiled or sheet roof, leaving the eaves showing
  if ((mat === M.tile || mat === M.greenRoof) && y1 > y0 + 0.3) {
    const t = 0.42, lerp = (m: number, n: number) => m + (n - m) * t;
    slope(p, lerp(w0, w1) + 0.1, lerp(d0, d1) + 0.1, lerp(y0, y1) + 0.14, w1 + 0.15, d1 + 0.15, y1 + 0.14, M.snow, cx, cz);
    box(p, w1 + 0.2, 0.22, d1 + 0.2, M.snow, cx, y1 + 0.12, cz);
  }
}
/** A layer of snow lying on a flat top. */
export const snowCap = (p: THREE.Object3D, w: number, d: number, x: number, y: number, z: number, ry = 0) =>
  box(p, w, 0.18, d, M.snow, x, y + 0.09, z, ry);

export function sign(parent: THREE.Object3D, lines: string[], w: number, h: number, x: number, y: number, z: number, ry = 0, bg = '#f4efe2', fg = '#2a2320') {
  const tex = canvasTex(1024, Math.max(64, Math.round(1024 * h / w)), (g, cw, ch) => {
    if (bg !== 'none') { g.fillStyle = bg; g.fillRect(0, 0, cw, ch); }
    g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle';
    lines.forEach((t, i) => {
      let px = (ch / lines.length) * 0.78;
      do { g.font = `bold ${px}px "Noto Sans Devanagari", Arial, sans-serif`; px -= 2; } while (g.measureText(t).width > cw * 0.96 && px > 8);
      g.fillText(t, cw / 2, (ch / lines.length) * (i + 0.5));
    });
  }, false);
  const m = mesh(parent, new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: '#fff2da', emissiveIntensity: 0.5, roughness: 0.7, transparent: bg === 'none', alphaTest: bg === 'none' ? 0.4 : 0 }), x, y, z, ry);
  return m;
}
