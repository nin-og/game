// One snow-covered ground painted from a mask, so road junctions are seamless with no overlapping strips.
import * as THREE from 'three';
import { canvasTex, groundMaps } from './kit';
import { fbm, PALETTE } from '../materials';
import { PARKING, W, wx, wz, M_PER_PX, FLAG, type Pt } from './data';
import type { Road } from './geom';
import { BOWL, gridLines, heightAt } from './terrain';

export const EXTENT = { w: 1600, h: 800 };
const TW = 2048, TH = 1024;

/** Snow-country asphalt, the same mix of tar and grit as the other maps' roads. */
const asphalt = () => canvasTex(256, 256, c => {
  const d = c.createImageData(256, 256);
  for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) {
    const i = (y * 256 + x) * 4, a = 56 + fbm(x / 256, y / 256, 6, 5, 21) * 22 + Math.random() * 26 - 13;
    d.data[i] = a; d.data[i + 1] = a + 3; d.data[i + 2] = a + 8; d.data[i + 3] = 255;
  }
  c.putImageData(d, 0, 0);
});
/** Two independent noise fields: ragged verges and drifts lying on the road. */
const noise = () => {
  const t = canvasTex(256, 256, c => {
    const d = c.createImageData(256, 256);
    for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) {
      const i = (y * 256 + x) * 4;
      d.data[i] = fbm(x / 256, y / 256, 6, 5, 33) * 255; d.data[i + 1] = fbm(x / 256, y / 256, 8, 4, 61) * 255; d.data[i + 3] = 255;
    }
    c.putImageData(d, 0, 0);
  });
  t.colorSpace = THREE.NoColorSpace;
  return t;
};

function paint(g: CanvasRenderingContext2D, roads: Road[], c: { base: string | CanvasPattern; lawn: string | CanvasPattern; paver: string | CanvasPattern; road: string | CanvasPattern }, lawns: Pt[][]) {
  const k = TW / EXTENT.w;
  g.fillStyle = c.base; g.fillRect(0, 0, TW, TH);
  g.save();
  g.translate(TW / 2, TH / 2);
  g.scale(k, k);
  g.lineJoin = g.lineCap = 'round';
  const path = (pts: Pt[]) => { g.beginPath(); pts.forEach(([x, z], i) => (i ? g.lineTo(x, z) : g.moveTo(x, z))); };
  g.fillStyle = c.lawn;
  for (const poly of lawns) { path(poly); g.closePath(); g.fill(); }
  // footpaths beside the bigger roads, then the carriageways on top
  g.strokeStyle = c.paver;
  for (const r of roads) if (r.width >= 8) { path(r.pts); g.lineWidth = r.width + 6; g.stroke(); }
  g.strokeStyle = c.base;
  for (const r of roads) if (r.width >= 8) { path(r.pts); g.lineWidth = r.width + 2.4; g.stroke(); }
  g.strokeStyle = c.road;
  for (const r of roads) { path(r.pts); g.lineWidth = r.width; g.stroke(); }
  g.fillStyle = c.road;
  for (const p of PARKING) {
    const [x, z] = W(p.at), w = p.size[0] * M_PER_PX, d = p.size[1] * M_PER_PX;
    g.fillRect(x - w / 2, z - d / 2, w, d);
  }
  // wide junction aprons at the gate, as in the photographs
  g.beginPath(); g.ellipse(wx(1295), wz(452), 15, 9, 0, 0, 7); g.fill();
  path([[wx(1284), wz(520)], [wx(1288), wz(494)], [wx(1312), wz(494)], [wx(1318), wz(520)]]); g.closePath(); g.fill();
  g.beginPath(); g.arc(wx(1676), wz(166), 7, 0, 7); g.fill(); // forecourt at Kalindi's gate
  g.beginPath(); g.arc(wx(FLAG[0]), wz(FLAG[1]), 9, 0, 7); g.fillStyle = c.base; g.fill();
  g.restore();
}
/** The two tyre tracks worn into each road. */
function ruts(g: CanvasRenderingContext2D, roads: Road[], style: string) {
  g.save();
  g.translate(TW / 2, TH / 2);
  g.scale(TW / EXTENT.w, TW / EXTENT.w);
  g.lineJoin = g.lineCap = 'round';
  g.strokeStyle = style;
  for (const r of roads) {
    if (r.width < 5) continue;
    for (const e of [-1, 1]) {
      const off = e * r.width * 0.2;
      g.beginPath();
      r.pts.forEach(([x, z], i) => {
        const a = r.pts[i - 1] ?? [x, z], b = r.pts[i + 1] ?? [x, z], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
        const px = x - (b[1] - a[1]) / l * off, pz = z + (b[0] - a[0]) / l * off;
        if (i) g.lineTo(px, pz); else g.moveTo(px, pz);
      });
      g.lineWidth = r.width * 0.17;
      g.stroke();
    }
  }
  g.restore();
}
function canvas() {
  const c = document.createElement('canvas');
  c.width = TW; c.height = TH;
  return c;
}

/** A flat plane with fine cells only where the cricket ground dips. */
function terrainGeometry() {
  const xl = gridLines(-EXTENT.w / 2, EXTENT.w / 2, BOWL.x0, BOWL.x1), zl = gridLines(-EXTENT.h / 2, EXTENT.h / 2, BOWL.z0, BOWL.z1);
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  for (const z of zl) for (const x of xl) { pos.push(x, heightAt(x, z), z); uv.push(x / EXTENT.w + 0.5, 0.5 - z / EXTENT.h); }
  const n = xl.length;
  for (let j = 0; j < zl.length - 1; j++) for (let i = 0; i < n - 1; i++) {
    const a = j * n + i;
    idx.push(a, a + n, a + 1, a + 1, a + n, a + n + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

export function buildGround(roads: Road[], lawns: Pt[][]) {
  const mc = canvas();
  paint(mc.getContext('2d')!, roads, { base: '#000000', lawn: '#0000ff', paver: '#00ff00', road: '#ff0000' }, lawns);
  const mask = new THREE.CanvasTexture(mc);
  mask.anisotropy = 8;
  const rc = canvas(), rg = rc.getContext('2d')!;
  rg.fillStyle = '#000'; rg.fillRect(0, 0, TW, TH);
  ruts(rg, roads, '#fff');
  const rutMask = new THREE.CanvasTexture(rc);
  rutMask.anisotropy = 8;
  const tar = asphalt(), snowTex = PALETTE.SNOW.map!;
  const bumps = PALETTE.SNOW.normalMap!.clone();
  bumps.repeat.set(EXTENT.w / 5, EXTENT.h / 5);
  bumps.needsUpdate = true;

  const mat = new THREE.MeshStandardMaterial({ roughness: 0.82, envMapIntensity: 0.35, normalMap: bumps, normalScale: new THREE.Vector2(0.7, 0.7) });
  mat.onBeforeCompile = s => {
    Object.assign(s.uniforms, {
      tMask: { value: mask }, tRut: { value: rutMask }, tNoise: { value: noise() }, tSnow: { value: snowTex },
      tDry: { value: groundMaps.dry }, tRoad: { value: tar }, tPaver: { value: groundMaps.paver },
    });
    s.vertexShader = 'varying vec2 vXZ;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvXZ=(modelMatrix*vec4(position,1.)).xz;');
    s.fragmentShader = 'uniform sampler2D tMask,tRut,tNoise,tSnow,tDry,tRoad,tPaver;varying vec2 vXZ;float gRut=0.;\n' + s.fragmentShader.replace('#include <map_fragment>', `
      vec2 n1=texture2D(tNoise,vXZ/9.).rg,n2=texture2D(tNoise,vXZ/47.).rg;
      vec2 at=vXZ+(n1-.5)*2.4;
      vec3 m=texture2D(tMask,vec2(at.x/${EXTENT.w.toFixed(1)}+.5,.5-at.y/${EXTENT.h.toFixed(1)})).rgb;
      float rut=texture2D(tRut,vec2(vXZ.x/${EXTENT.w.toFixed(1)}+.5,.5-vXZ.y/${EXTENT.h.toFixed(1)})).r;
      vec3 snow=texture2D(tSnow,vXZ/5.).rgb*(.9+.2*n2.g);
      vec3 c=snow;
      // dry grass showing through on the lawns, slush on the footpaths
      c=mix(c,texture2D(tDry,vXZ/11.).rgb,m.b*smoothstep(.52,.72,n1.g)*.55);
      c=mix(c,texture2D(tPaver,vXZ/4.).rgb,smoothstep(.35,.65,m.g)*(.25+.35*smoothstep(.4,.65,n1.r)));
      float road=smoothstep(.42,.62,m.r);
      vec3 tar=texture2D(tRoad,vXZ/8.).rgb*(1.-.3*rut);
      float drift=smoothstep(.53,.68,n2.r*.6+n1.g*.4)*(1.-rut);
      c=mix(c,mix(tar,snow*.92,drift*.9),road);
      gRut=rut*road;
      diffuseColor.rgb*=c;`).replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=mix(roughnessFactor,.38,gRut);');
  };
  const mesh = new THREE.Mesh(terrainGeometry(), mat);
  mesh.receiveShadow = true;
  mesh.name = 'Ground';

  /** A plain textured copy of the ground for the exported model, which cannot carry a shader. */
  const exportMaterial = () => {
    const c = canvas(), g = c.getContext('2d')!;
    const pat = (t: THREE.Texture, metres: number) => {
      const p = g.createPattern(t.image as HTMLCanvasElement, 'repeat')!;
      p.setTransform(new DOMMatrix().scale(metres / (t.image as HTMLCanvasElement).width));
      return p;
    };
    const snow = pat(snowTex, 5);
    paint(g, roads, { base: snow, lawn: snow, paver: pat(groundMaps.paver, 4), road: pat(tar, 8) }, lawns);
    ruts(g, roads, 'rgba(10,14,22,.35)');
    const map = new THREE.CanvasTexture(c);
    map.colorSpace = THREE.SRGBColorSpace;
    return new THREE.MeshStandardMaterial({ map, roughness: 0.82 });
  };
  return { mesh, exportMaterial };
}
