// One snow-covered ground painted from a mask, so road junctions are seamless with no overlapping strips.
import * as THREE from 'three';
import { groundMaps } from './kit';
import { PALETTE } from '../materials';
import { core, texFromWasm } from '../wasm';
import { COURTS, TRACK, PARKING, W, wx, wz, M_PER_PX, FLAG, type Pt } from './data';
import { nearestOnPath, type Road } from './geom';
import { BOWL, gridLines, heightAt } from './terrain';

export const EXTENT = { w: 1600, h: 800 };
const TW = 2048, TH = 1024;

/** Snow-country asphalt synthesized in Rust/WASM. */
const asphalt = () => {
  const w = core!;
  w.gen_campus_asphalt(256);
  return texFromWasm(w.buf_a_ptr(), 256, 256);
};
/** Three independent noise fields (verges, drifts, meadow grass patches) synthesized in Rust/WASM. */
const noise = () => {
  const w = core!;
  w.gen_campus_noise(256);
  return texFromWasm(w.buf_a_ptr(), 256, 256, [1, 1], false);
};

/** Procedural ambient occlusion + roughness map synthesized in Rust/WASM. */
const aoRoughMap = () => {
  const w = core!;
  w.gen_campus_ao_rough(256);
  return texFromWasm(w.buf_a_ptr(), 256, 256, [1, 1], false);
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
  g.strokeStyle = c.lawn;
  for (const r of roads) {
    path(r.pts);
    g.lineWidth = r.width + (r.width >= 8 ? 15 : 9);
    g.stroke();
  }
  // Paint the aprons in the same mask as the carriageway to avoid floating decals.
  for (const site of COURTS) {
    const [x, z] = W(site.at), a = site.turn * Math.PI / 180;
    const w = site.size[0] * M_PER_PX, d = site.size[1] * M_PER_PX;
    const near = roads.map(r => nearestOnPath([x, z], r.pts)).sort((a, b) => a.d - b.d)[0];
    g.save();
    g.translate(x, z);
    g.rotate(a);
    g.strokeStyle = c.lawn;
    g.lineWidth = 4;
    g.strokeRect(-w / 2 - 3, -d / 2 - 3, w + 6, d + 6);
    g.strokeStyle = c.paver;
    g.lineWidth = 2.3;
    g.strokeRect(-w / 2 - 1.1, -d / 2 - 1.1, w + 2.2, d + 2.2);
    g.restore();
    // Continue the path through the grass margin.
    g.strokeStyle = c.paver;
    g.lineWidth = 2.5;
    path([[x, z], [near.x, near.z]]);
    g.stroke();
  }
  g.save();
  g.translate(...W(TRACK.at));
  g.rotate(TRACK.turn * Math.PI / 180);
  g.lineWidth = TRACK.width + 14;
  g.strokeStyle = c.lawn;
  const half = (TRACK.length - TRACK.width) / 2;
  path([[0, -half], [0, half]]);
  g.stroke();
  g.restore();
  // Paved arrival squares extend from the doorsteps to the campus path network.
  for (const [u,v,w,d,turn] of [
    [660,183,24,9,0], [811,182,22,9,0], [1290,384,30,18,.05],
    [1269,223,8,22,.05], [1018,198,14,5,0], [1028,239,21,10,-.21],
    [1680,166,8,18,-.15]
  ]) {
    g.save();
    g.translate(wx(u),wz(v)); g.rotate(turn);
    g.fillStyle=c.paver;
    g.fillRect(-w/2,-d/2,w,d);
    g.restore();
  }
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

  const mat = new THREE.MeshStandardMaterial({
    roughness: 0.84,
    envMapIntensity: 0.42,
    normalMap: bumps,
    normalScale: new THREE.Vector2(0.85, 0.85),
  });
  const aoRough = aoRoughMap();
  const sunDir = new THREE.Vector3(-0.55, 0.42, -0.45).normalize();
  mat.onBeforeCompile = s => {
    Object.assign(s.uniforms, {
      tMask: { value: mask },
      tRut: { value: rutMask },
      tNoise: { value: noise() },
      tAORough: { value: aoRough },
      tSnow: { value: snowTex },
      tLawn: { value: groundMaps.lawn },
      tDry: { value: groundMaps.dry },
      tRoad: { value: tar },
      tPaver: { value: groundMaps.paver },
      uSunDir: { value: sunDir },
    });
    s.vertexShader =
      'varying vec2 vXZ;\nvarying vec3 vWorldPosG;\n' +
      s.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nvec4 wpG = modelMatrix * vec4(position, 1.0);\nvXZ = wpG.xz;\nvWorldPosG = wpG.xyz;',
      );
    s.fragmentShader =
      'uniform sampler2D tMask,tRut,tNoise,tAORough,tSnow,tLawn,tDry,tRoad,tPaver;\nuniform vec3 uSunDir;\nvarying vec2 vXZ;\nvarying vec3 vWorldPosG;\nfloat gRut=0.;\nfloat gSnow=1.;\nfloat gGrass=0.;\nfloat gAO=1.;\n' +
      s.fragmentShader
        .replace(
          '#include <map_fragment>',
          `
      vec3 n1 = texture2D(tNoise, vXZ / 9.0).rgb;
      vec3 n2 = texture2D(tNoise, vXZ / 47.0).rgb;
      vec3 n3 = texture2D(tNoise, vXZ / 3.1).rgb;
      vec3 aor = texture2D(tAORough, vXZ / 14.0).rgb;
      vec2 at = vXZ + (n1.rg - 0.5) * 2.8;
      vec3 m = texture2D(tMask, vec2(at.x / ${EXTENT.w.toFixed(1)} + 0.5, 0.5 - at.y / ${EXTENT.h.toFixed(1)})).rgb;
      float rut = texture2D(tRut, vec2(vXZ.x / ${EXTENT.w.toFixed(1)} + 0.5, 0.5 - vXZ.y / ${EXTENT.h.toFixed(1)})).r;

      vec3 snow = texture2D(tSnow, vXZ / 5.0).rgb * (0.90 + 0.16 * n2.g + 0.08 * n3.b);
      vec3 c = snow;

      // Realistic snowy grass meadow on lawns: lush winter green + dry blades + soft drifting snow patches
      vec3 lawnTex = texture2D(tLawn, vXZ / 7.5).rgb * vec3(0.86, 1.02, 0.78);
      vec3 dryTex = texture2D(tDry, vXZ / 11.0).rgb * vec3(0.92, 0.90, 0.78);
      vec3 meadowCol = mix(lawnTex, dryTex, smoothstep(0.40, 0.72, n2.r * 0.6 + n3.r * 0.4) * 0.48);
      // Varied grass exposure through broken snowdrifts (mostly grassy with crisp snow pockets)
      float grassNoise = n1.b * 0.55 + n2.b * 0.30 + n3.r * 0.15;
      float grassReveal = smoothstep(0.28, 0.62, grassNoise);
      float lawnMask = m.b;
      float snowOnLawn = (1.0 - grassReveal * 0.88) * lawnMask;
      c = mix(c, meadowCol, lawnMask * grassReveal * 0.92);
      // Soft frost dusting along the grass/snow border
      float frostEdge = smoothstep(0.22, 0.34, grassNoise) * (1.0 - smoothstep(0.34, 0.50, grassNoise)) * lawnMask;
      c = mix(c, snow * vec3(0.94, 0.97, 1.0), frostEdge * 0.55);

      // Slush & pavers on footpaths
      c = mix(c, texture2D(tPaver, vXZ / 4.0).rgb, smoothstep(0.35, 0.65, m.g) * (0.55 + 0.35 * smoothstep(0.4, 0.65, n1.r)));

      // Asphalt roads with subtle snow drift & damp worn wheel ruts
      float road = smoothstep(0.42, 0.62, m.r);
      vec3 tar = texture2D(tRoad, vXZ / 8.0).rgb * (1.0 - 0.32 * rut);
      float drift = smoothstep(0.55, 0.72, n2.r * 0.6 + n1.g * 0.4) * (1.0 - rut);
      c = mix(c, mix(tar, snow * 0.92, drift * 0.88), road);

      // Ambient occlusion: crevices, road shoulder transition, grass roots & wheel ruts
      float shoulderAO = 1.0 - 0.16 * smoothstep(0.18, 0.48, m.r) * (1.0 - smoothstep(0.48, 0.72, m.r));
      float grassAO = mix(1.0, 0.82 + 0.18 * n3.g, lawnMask * grassReveal);
      gAO = aor.r * shoulderAO * grassAO * (1.0 - 0.18 * rut * road);
      gRut = rut * road;
      gGrass = lawnMask * grassReveal * (1.0 - road);
      gSnow = clamp((1.0 - road) * (1.0 - gGrass * 0.85) + drift * road * 0.8 + snowOnLawn * 0.25, 0.0, 1.0);
      diffuseColor.rgb *= c * gAO;`,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>
      vec3 aorR = texture2D(tAORough, vXZ / 14.0).rgb;
      float baseRough = mix(0.76, 0.95, aorR.g);
      // Grass slightly rougher, snow sparkling mid-high, wet ruts sleek & reflective
      roughnessFactor = mix(baseRough, 0.92, gGrass * 0.7);
      roughnessFactor = mix(roughnessFactor, 0.51, gRut);`,
        )
        .replace(
          '#include <dithering_fragment>',
          `
      // Subsurface scattering (SSS) & Fresnel rim light on snow and winter grass
      vec3 viewDirG = normalize(cameraPosition - vWorldPosG);
      float ndvG = clamp(dot(vec3(0.0, 1.0, 0.0), viewDirG), 0.0, 1.0);
      float fresnelG = pow(1.0 - ndvG, 3.2);
      float backLight = pow(clamp(dot(viewDirG, -uSunDir), 0.0, 1.0), 3.0);
      // Cool cyan-white rim sheen on snow edges & subtle warm-cool SSS scatter
      vec3 rimCol = mix(vec3(0.56, 0.74, 0.98), vec3(0.84, 0.92, 1.0), gSnow);
      gl_FragColor.rgb += rimCol * fresnelG * (0.08 + 0.14 * gSnow) * gAO;
      gl_FragColor.rgb += vec3(0.68, 0.82, 1.0) * backLight * gSnow * 0.16 * gAO;
      // Subtle warm-green translucent tint on sunlit/moonlit winter grass blades
      gl_FragColor.rgb += vec3(0.24, 0.42, 0.16) * backLight * gGrass * 0.10;
      #include <dithering_fragment>`,
        );
  };
  const mesh = new THREE.Mesh(terrainGeometry(), mat);
  mesh.receiveShadow = true;
  mesh.name = 'Ground';

  /** A plain textured copy of the ground for the exported model, which cannot carry a shader. */
  const exportMaterial = () => {
    const c = canvas(), g = c.getContext('2d')!;
    const toImg = (t: THREE.Texture): HTMLCanvasElement => {
      const img = t.image as { width: number; height: number; data?: Uint8Array };
      if (!img.data) return img as unknown as HTMLCanvasElement;
      const tmp = document.createElement('canvas');
      tmp.width = img.width; tmp.height = img.height;
      tmp.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(img.data), img.width, img.height), 0, 0);
      return tmp;
    };
    const pat = (t: THREE.Texture, metres: number) => {
      const el = toImg(t);
      const p = g.createPattern(el, 'repeat')!;
      p.setTransform(new DOMMatrix().scale(metres / el.width));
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
