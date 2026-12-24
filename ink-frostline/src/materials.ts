// Surfaces for the game. Heavy procedural textures & normal maps are synthesized in Rust/WASM (frostline_core.wasm).
import * as THREE from 'three';
import { core, texFromWasm } from './wasm';

const hash = (x: number, y: number, s: number) => {
  const n = Math.sin(x * 127.1 + y * 311.7 + s * 74.7) * 43758.5453;
  return n - Math.floor(n);
};
export function vnoise(x: number, y: number, p: number, s: number) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const h = (a: number, b: number) => hash(((a % p) + p) % p, ((b % p) + p) % p, s);
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  return (h(xi, yi) * (1 - u) + h(xi + 1, yi) * u) * (1 - v) + (h(xi, yi + 1) * (1 - u) + h(xi + 1, yi + 1) * u) * v;
}
/** Tileable fractal noise, 0..1 (used for lightweight geometry ridges in world.ts / maps.ts). */
export function fbm(u: number, v: number, base: number, oct: number, s: number) {
  let t = 0, a = 0.5, f = base;
  for (let i = 0; i < oct; i++) { t += a * vnoise(u * f, v * f, f, s + i); a *= 0.5; f *= 2; }
  return t;
}

const std = (p: THREE.MeshStandardMaterialParameters, tile = 0) => {
  const m = new THREE.MeshStandardMaterial(p);
  if (tile) m.userData['tile'] = tile; // world units covered by one texture repeat
  return m;
};

/** Adds lightweight Fresnel rim lighting + backlit subsurface scattering to snow/foliage materials. */
const addSnowRimSSS = (mat: THREE.MeshStandardMaterial, rimTint: string, sssStrength = 0.16) => {
  const sun = new THREE.Vector3(-0.55, 0.42, -0.45).normalize();
  const rimCol = new THREE.Color(rimTint);
  mat.onBeforeCompile = s => {
    s.uniforms.uRimColor = { value: rimCol };
    s.uniforms.uRimSun = { value: sun };
    s.uniforms.uSSS = { value: sssStrength };
    s.vertexShader =
      'varying vec3 vRimWorldPos;\nvarying vec3 vRimWorldNor;\n' +
      s.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nvRimWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvRimWorldNor = normalize(mat3(modelMatrix) * objectNormal);',
      );
    s.fragmentShader =
      'uniform vec3 uRimColor;\nuniform vec3 uRimSun;\nuniform float uSSS;\nvarying vec3 vRimWorldPos;\nvarying vec3 vRimWorldNor;\n' +
      s.fragmentShader.replace(
        '#include <dithering_fragment>',
        `
        vec3 rV = normalize(cameraPosition - vRimWorldPos);
        vec3 rN = normalize(vRimWorldNor);
        float rFres = pow(1.0 - clamp(abs(dot(rN, rV)), 0.0, 1.0), 3.0);
        float rBack = pow(clamp(dot(rV, -uRimSun), 0.0, 1.0), 3.0);
        gl_FragColor.rgb += uRimColor * (rFres * 0.16 + rBack * uSSS);
        #include <dithering_fragment>`,
      );
  };
  return mat;
};

const W = core!;
const A = () => W.buf_a_ptr();
const B = () => W.buf_b_ptr();
const C = () => W.buf_c_ptr();

/* snow (256x256 in Rust/WASM — 4x fewer pixels than 512x512, sharp with worldUV tiling) */
W.gen_snow(256);
const snowMap = texFromWasm(A(), 256, 256);
const snowNormal = texFromWasm(B(), 256, 256, [1, 1], false);

/* road: single-pass Rust/WASM synthesis for albedo + normal + roughness */
const ROAD_REP: [number, number] = [1, 20];
W.gen_road(256);
const roadMap = texFromWasm(A(), 256, 256, ROAD_REP);
const roadNormal = texFromWasm(B(), 256, 256, ROAD_REP, false);
const roadRough = texFromWasm(C(), 256, 256, ROAD_REP, false);

/* walls */
W.gen_brick_normal(256);
const brickNormal = texFromWasm(B(), 256, 256, [1, 1], false);
W.gen_brick(256, 150, 76, 60);
const brickRedMap = texFromWasm(A(), 256, 256);
W.gen_brick(256, 168, 128, 90);
const brickTanMap = texFromWasm(A(), 256, 256);
W.gen_plank(256);
const plankMap = texFromWasm(A(), 256, 256);
W.gen_stone(256);
const stoneMap = texFromWasm(A(), 256, 256);

/* roofs — stronger per-tile hue & value variation */
function shingle(base: [number, number, number]) {
  W.gen_shingle(256, base[0], base[1], base[2]);
  return std({
    roughness: 0.72,
    normalMap: texFromWasm(B(), 256, 256, [1, 1], false),
    map: texFromWasm(A(), 256, 256),
  });
}

/* cobblestone / paving with per-tile color variation */
W.gen_paving(256);
const pavingMap = texFromWasm(A(), 256, 256);
const pavingNormal = texFromWasm(B(), 256, 256, [1, 1], false);

/* peeling paint over weathered wood/stone for fences, barriers & old walls */
W.gen_peeling(256);
const peelingMap = texFromWasm(A(), 256, 256);
const peelingNormal = texFromWasm(B(), 256, 256, [1, 1], false);

/* rock cracks & ledges — single-pass albedo + normal + displacement */
W.gen_rock(256);
const rockMap = texFromWasm(A(), 256, 256);
const rockNormal = texFromWasm(B(), 256, 256, [1, 1], false);
const rockDisp = texFromWasm(C(), 256, 256, [1, 1], false);

/* alpha-mask chain-link fence & pine/holly foliage */
const chainLinkTex = (() => {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  g.clearRect(0, 0, 128, 128);
  g.strokeStyle = '#9aa6b8';
  g.lineWidth = 4;
  for (let i = -128; i < 256; i += 24) {
    g.beginPath(); g.moveTo(i, 0); g.lineTo(i + 128, 128); g.stroke();
    g.beginPath(); g.moveTo(i + 128, 0); g.lineTo(i, 128); g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
})();

/* road junction soft-edge splat alpha (blends square junction patch into snow-verged roads) */
const junctionAlpha = (() => {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  g.fillStyle = '#fff';
  g.fillRect(0, 0, 128, 128);
  const gradT = g.createLinearGradient(0, 0, 0, 26); gradT.addColorStop(0, 'rgba(0,0,0,0)'); gradT.addColorStop(1, 'rgba(0,0,0,1)');
  g.globalCompositeOperation = 'destination-in';
  g.fillStyle = gradT; g.fillRect(0, 0, 128, 26);
  const gradB = g.createLinearGradient(0, 102, 0, 128); gradB.addColorStop(0, 'rgba(0,0,0,1)'); gradB.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = gradB; g.fillRect(0, 102, 128, 26);
  const gradL = g.createLinearGradient(0, 0, 26, 0); gradL.addColorStop(0, 'rgba(0,0,0,0)'); gradL.addColorStop(1, 'rgba(0,0,0,1)');
  g.fillStyle = gradL; g.fillRect(0, 0, 26, 128);
  const gradR = g.createLinearGradient(102, 0, 128, 0); gradR.addColorStop(0, 'rgba(0,0,0,1)'); gradR.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = gradR; g.fillRect(102, 0, 26, 128);
  return new THREE.CanvasTexture(c);
})();

/* road markings & puddle decals */
const roadDashTex = (() => {
  const c = document.createElement('canvas');
  c.width = 64; c.height = 256;
  const g = c.getContext('2d')!;
  g.clearRect(0, 0, 64, 256);
  g.fillStyle = 'rgba(232,226,204,0.72)';
  g.fillRect(26, 20, 12, 110);
  const t = new THREE.CanvasTexture(c);
  t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
})();
const puddleAlpha = (() => {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  const d = g.createImageData(128, 128);
  for (let y = 0; y < 128; y++) for (let x = 0; x < 128; x++) {
    const u = x / 128 - 0.5, v = y / 128 - 0.5;
    const dist = Math.hypot(u, v) * 2.0;
    const n = fbm(x / 128, y / 128, 4, 3, 77) * 0.45;
    const a = THREE.MathUtils.clamp((0.88 - dist + n) * 4.5, 0, 1);
    const i = (y * 128 + x) * 4;
    d.data[i] = d.data[i + 1] = d.data[i + 2] = 255;
    d.data[i + 3] = Math.round(a * 255);
  }
  g.putImageData(d, 0, 0);
  return new THREE.CanvasTexture(c);
})();

/* Shared uniforms for water caustics, Fresnel reflection & bioluminescence */
export const waterUniforms = {
  uTime: { value: 0 },
  uCarPos: { value: new THREE.Vector2(999, 999) },
  uBioStrength: { value: 0 },
  uSkyColor: { value: new THREE.Color('#0b1630') },
  uHorizonColor: { value: new THREE.Color('#3b3c58') },
};

/* ice and water */
W.gen_ice(256);
const iceMap = texFromWasm(A(), 256, 256);
W.gen_wave_normal(256);
const waveNormal = texFromWasm(B(), 256, 256, [1, 1], false);

/** Animated water material with caustics, Fresnel sky reflection & bioluminescent ripples. */
export const waterCausticMat = new THREE.ShaderMaterial({
  uniforms: waterUniforms,
  vertexShader: `varying vec3 vWorld; void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorld = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }`,
  fragmentShader: `
    uniform float uTime, uBioStrength;
    uniform vec2 uCarPos;
    uniform vec3 uSkyColor, uHorizonColor;
    varying vec3 vWorld;

    float hash21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
    float vnoise(vec2 p){
      vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
      return mix(mix(hash21(i), hash21(i+vec2(1,0)), f.x), mix(hash21(i+vec2(0,1)), hash21(i+vec2(1,1)), f.x), f.y);
    }
    float caustic(vec2 p, float t){
      float a = vnoise(p * 0.35 + vec2(t * 0.4, -t * 0.25));
      float b = vnoise(p * 0.42 - vec2(t * 0.3, t * 0.35));
      float c = abs(a - b);
      return pow(clamp(1.0 - c * 4.5, 0.0, 1.0), 3.0);
    }

    void main(){
      vec2 p = vWorld.xz;
      vec3 V = normalize(cameraPosition - vWorld);
      float w1 = vnoise(p * 0.22 + uTime * 0.3);
      float w2 = vnoise(p * 0.28 - uTime * 0.22);
      vec3 N = normalize(vec3((w1 - 0.5) * 0.16, 1.0, (w2 - 0.5) * 0.16));
      float fres = pow(1.0 - max(dot(N, V), 0.0), 3.5);
      vec3 base = vec3(0.03, 0.08, 0.15);
      vec3 refl = mix(uHorizonColor, uSkyColor, clamp(V.y * 1.4, 0.0, 1.0));
      vec3 col = mix(base, refl, 0.25 + fres * 0.65);

      // Caustics in shallow water
      float ca = caustic(p, uTime);
      col += vec3(0.18, 0.48, 0.72) * ca * 0.42;

      // Bioluminescent glowing ripples around the car & docks
      float dCar = length(p - uCarPos);
      float carRipple = (sin(dCar * 1.8 - uTime * 4.2) * 0.5 + 0.5) * exp(-dCar * 0.11);
      float dockDist = min(abs(abs(p.x) - 13.0), abs(abs(p.y) - 13.0));
      float dockGlow = exp(-dockDist * 0.38) * (0.45 + 0.55 * sin(uTime * 1.8 + p.x * 0.3 + p.y * 0.25));
      col += vec3(0.08, 0.92, 0.98) * (carRipple * 1.15 + dockGlow * 0.42) * uBioStrength;

      gl_FragColor = vec4(col, 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }
  `,
});

/** Parallax interior-mapping window shader: gives the illusion of a lit 3D room behind every pane. */
const interiorWindowMat = new THREE.ShaderMaterial({
  vertexShader: `varying vec2 vUv; varying vec3 vViewPos; varying vec3 vWorldNormal;
    void main() {
      vUv = uv;
      vec4 wp = modelMatrix * vec4(position, 1.0);
      vViewPos = cameraPosition - wp.xyz;
      vWorldNormal = normalize(mat3(modelMatrix) * normal);
      gl_Position = projectionMatrix * viewMatrix * wp;
    }`,
  fragmentShader: `varying vec2 vUv; varying vec3 vViewPos; varying vec3 vWorldNormal;
    void main() {
      vec3 N = normalize(vWorldNormal);
      vec3 V = normalize(vViewPos);
      // Tangent basis along the window plane so parallax works even after geometry baking
      vec3 up = abs(N.y) > 0.9 ? vec3(0.0, 0.0, 1.0) : vec3(0.0, 1.0, 0.0);
      vec3 T = normalize(cross(up, N));
      vec3 B = normalize(cross(N, T));
      vec2 p = (vUv - 0.5) * 2.0;
      float ndv = max(abs(dot(N, V)), 0.28);
      vec2 dir = vec2(dot(V, T), dot(V, B)) / ndv;
      vec2 room = p - dir * 0.45;
      // Warm back wall, darker floor/ceiling, glowing ceiling lamp & side curtains
      float back = step(abs(room.x), 0.72) * step(abs(room.y), 0.72);
      float ceiling = smoothstep(0.45, 0.85, room.y);
      float floorBand = smoothstep(-0.35, -0.85, room.y);
      float lamp = exp(-length(room - vec2(0.0, 0.38)) * 3.8);
      float curtain = smoothstep(0.62, 0.92, abs(p.x));
      vec3 wallCol = vec3(1.18, 0.68, 0.28);
      vec3 backCol = vec3(1.42, 0.86, 0.38);
      vec3 floorCol = vec3(0.55, 0.28, 0.12);
      vec3 col = mix(wallCol, backCol, back);
      col = mix(col, floorCol, floorBand * 0.75);
      col = mix(col, vec3(0.92, 0.56, 0.22), ceiling * 0.45);
      col += vec3(1.95, 1.38, 0.64) * lamp * 0.95;
      col *= (1.0 - curtain * 0.48);
      col *= 0.84 + 0.24 * (1.0 - length(p) * 0.5);
      gl_FragColor = vec4(col, 1.0);
    }`,
});

export const glowTexture = (() => {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!, r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  r.addColorStop(0, 'rgba(255,255,255,1)');
  r.addColorStop(0.3, 'rgba(255,255,255,.35)');
  r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r;
  g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
})();
const pool = (color: string, opacity: number) => new THREE.MeshBasicMaterial({
  map: glowTexture, color, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending,
});

/* Christmas fabrics & peppermint textures */
W.gen_awning(256);
const awningMap = texFromWasm(A(), 256, 256);
const awningNormal = texFromWasm(B(), 256, 256, [1, 1], false);
W.gen_candy(256);
const candyMap = texFromWasm(A(), 256, 256);
const iceAlpha = (() => {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  const r = g.createRadialGradient(64, 64, 18, 64, 64, 62);
  r.addColorStop(0, 'rgba(255,255,255,0.88)');
  r.addColorStop(0.7, 'rgba(255,255,255,0.72)');
  r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r;
  g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
})();

export const PALETTE = {
  SNOW: addSnowRimSSS(std({ map: snowMap, normalMap: snowNormal, roughness: 0.82, envMapIntensity: 0.35 }, 5), '#bcd8ff', 0.16),
  SNOW_SOFT: addSnowRimSSS(std({ color: '#e9eff7', roughness: 0.85, normalMap: snowNormal, envMapIntensity: 0.35 }, 9), '#c8e0ff', 0.18),
  ROAD: std({ map: roadMap, normalMap: roadNormal, roughnessMap: roadRough, metalness: 0.05 }),
  ROAD_JUNCTION: std({ map: roadMap, normalMap: roadNormal, roughnessMap: roadRough, alphaMap: junctionAlpha, transparent: true, depthWrite: false, metalness: 0.05 }),
  ROAD_DASH: new THREE.MeshBasicMaterial({ map: roadDashTex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1 }),
  PUDDLE: new THREE.MeshPhysicalMaterial({ color: '#1b273a', alphaMap: puddleAlpha, transparent: true, opacity: 0.72, roughness: 0.04, metalness: 0.85, clearcoat: 1.0, clearcoatRoughness: 0.04, envMapIntensity: 1.6, depthWrite: false }),
  PAVING: std({ map: pavingMap, normalMap: pavingNormal, roughness: 0.84 }, 3.2),
  PEELING_WOOD: std({ map: peelingMap, normalMap: peelingNormal, roughness: 0.88 }, 2.6),
  CHAIN_LINK: std({ map: chainLinkTex, alphaTest: 0.45, side: THREE.DoubleSide, metalness: 0.65, roughness: 0.4 }),
  BRICK_RED: std({ map: brickRedMap, normalMap: brickNormal, roughness: 0.9 }, 3.6),
  BRICK_TAN: std({ map: brickTanMap, normalMap: brickNormal, roughness: 0.9 }, 3.6),
  WOOD_WARM: std({ map: plankMap, roughness: 0.8 }, 3.2),
  WOOD_DARK: std({ map: plankMap, color: '#8d7263', roughness: 0.9 }, 3.2),
  STONE: std({ map: stoneMap, normalMap: brickNormal, roughness: 0.92 }, 3.6),
  ROCK: std({ map: rockMap, normalMap: rockNormal, displacementMap: rockDisp, displacementScale: 0.22, roughness: 0.95, flatShading: true }, 4),
  ROOF_RED: shingle([122, 46, 40]),
  ROOF_SLATE: shingle([60, 68, 82]),
  ROOF_WOOD: shingle([74, 52, 42]),
  ICE_LAKE: std({ map: iceMap, normalMap: waveNormal, normalScale: new THREE.Vector2(0.15, 0.15), roughness: 0.14, metalness: 0.25 }, 26),
  ICE_PATCH: std({ map: iceMap, alphaMap: iceAlpha, roughness: 0.08, metalness: 0.35, transparent: true, opacity: 0.9, depthWrite: false }, 14),
  ICICLE: std({ color: '#cfe6ff', roughness: 0.1, transparent: true, opacity: 0.75 }),
  WATER_DARK: std({ color: '#0c1829', normalMap: waveNormal, normalScale: new THREE.Vector2(0.28, 0.28), roughness: 0.14, metalness: 0.55, envMapIntensity: 1.35 }, 18),
  CONT_NAVY: std({ color: '#1f3652', roughness: 0.62, metalness: 0.32 }),
  CONT_RUST: std({ color: '#7a3428', roughness: 0.68, metalness: 0.25 }),
  CONT_GREEN: std({ color: '#24473c', roughness: 0.66, metalness: 0.28 }),
  CONT_OCHRE: std({ color: '#9e6b27', roughness: 0.62, metalness: 0.28 }),
  TRIM: std({ color: '#3a2b22', roughness: 0.7 }),
  FRAME: std({ color: '#e8e2d6', roughness: 0.6 }),
  INK: std({ color: '#23262c', metalness: 0.6, roughness: 0.45 }),
  PINE: std({ vertexColors: true, roughness: 0.95, side: THREE.DoubleSide, flatShading: true }),
  PEAK: std({ vertexColors: true, roughness: 0.95, flatShading: true }),
  WINDOW: interiorWindowMat,
  LAMP_WARM: std({ color: '#221100', emissive: '#ffa64a', emissiveIntensity: 3.4 }),
  LAMP_RED: std({ color: '#220300', emissive: '#ff4434', emissiveIntensity: 3.4 }),
  POOL_WARM: pool('#ff9a3c', 0.58),
  POOL_FLOOD: pool('#cfe0ff', 0),
  POOL_RED: pool('#ff4030', 0.60),
  POOL_GOLD: pool('#ffd264', 0.52),
  POOL_GREEN: pool('#44e07a', 0.34),
  /* Christmas props & festive lights */
  AWNING: std({ map: awningMap, normalMap: awningNormal, roughness: 0.92 }, 3.2),
  CANDY_CANE: std({ map: candyMap, roughness: 0.22, metalness: 0.05 }),
  GOLD_BELL: std({ color: '#d8a63c', metalness: 0.82, roughness: 0.24, emissive: '#6e4706', emissiveIntensity: 0.35 }),
  WREATH: std({ color: '#1f4f32', roughness: 0.9 }),
  GIFT_RED: std({ color: '#b5282c', roughness: 0.52 }),
  GIFT_GREEN: std({ color: '#22663c', roughness: 0.55 }),
  GIFT_BLUE: std({ color: '#265394', roughness: 0.5 }),
  GIFT_CREAM: std({ color: '#e6d8be', roughness: 0.62 }),
  RIBBON_GOLD: std({ color: '#e5b842', metalness: 0.65, roughness: 0.28 }),
  RIBBON_RED: std({ color: '#cf2a2f', roughness: 0.45 }),
  CARROT: std({ color: '#df6b1d', roughness: 0.72 }),
  FAIRY_GOLD: std({ color: '#332200', emissive: '#ffd26a', emissiveIntensity: 3.4 }),
  FAIRY_RED: std({ color: '#220404', emissive: '#ff3d36', emissiveIntensity: 3.2 }),
  FAIRY_GREEN: std({ color: '#04220e', emissive: '#3ef27a', emissiveIntensity: 3.0 }),
  FAIRY_BLUE: std({ color: '#06142e', emissive: '#58b4ff', emissiveIntensity: 3.0 }),
  /* Hot Spring Festival — Japanese onsen town palette */
  VERMILION: std({ color: '#c3271b', roughness: 0.44, metalness: 0.06, emissive: '#2c0603', emissiveIntensity: 0.4 }, 2.4),
  LACQUER_BLACK: std({ color: '#1c191b', roughness: 0.36, metalness: 0.18 }),
  PLASTER: std({ color: '#ece4d2', roughness: 0.92 }, 3.2),
  ROOF_TILE: shingle([40, 48, 62]),
  ONSEN_WATER: std({
    color: '#63d6cf', emissive: '#1f8f8d', emissiveIntensity: 0.62, roughness: 0.1, metalness: 0.2,
    normalMap: waveNormal, normalScale: new THREE.Vector2(0.24, 0.24), transparent: true, opacity: 0.92, envMapIntensity: 1.25,
  }, 10),
  SAKURA: std({ color: '#f2a8bf', roughness: 0.86, flatShading: true }),
  MAPLE: std({ color: '#c93a2b', roughness: 0.86, flatShading: true }),
  BAMBOO: std({ color: '#6f8f45', roughness: 0.62 }, 1.6),
  BAMBOO_LEAF: std({ color: '#4c7038', roughness: 0.9, flatShading: true }),
  STRAW: std({ color: '#cbb27a', roughness: 0.92 }),
  PAPER: std({ color: '#f2ecdf', roughness: 0.85 }),
  NOREN: std({ color: '#2c3e6b', roughness: 0.9 }),
  POOL_TEAL: pool('#5fe6dc', 0.34),
  /* vehicles */
  TYRE: std({ color: '#14151a', roughness: 0.9 }),
  CHROME: std({ color: '#d8dde5', metalness: 1, roughness: 0.22 }),
  STEEL: std({ color: '#7d8793', metalness: 0.8, roughness: 0.4 }),
  OCHRE: std({ color: '#c68a34', metalness: 0.5, roughness: 0.35 }),
  GLASS: new THREE.MeshPhysicalMaterial({ color: '#0c1420', metalness: 0.6, roughness: 0.06, side: THREE.DoubleSide }),
  HEADLIGHT: std({ color: '#332200', emissive: '#fff0c8', emissiveIntensity: 3 }),
};

const paintCache = new Map<string, THREE.MeshPhysicalMaterial>();
/** Glossy car paint. The car is painted in the same colour as its trail. */
export function carPaint(hex: string) {
  let m = paintCache.get(hex);
  if (!m) {
    m = new THREE.MeshPhysicalMaterial({ color: new THREE.Color(hex), metalness: 0.52, roughness: 0.24, clearcoat: 1, clearcoatRoughness: 0.06, side: THREE.DoubleSide });
    paintCache.set(hex, m);
  }
  return m;
}

/** Dry-brush stroke: solid core, pooled darker edges, ragged sides and bristle streaks (Rust/WASM). */
export const brushTexture = (() => {
  W.gen_brush(256, 512);
  const t = texFromWasm(A(), 256, 512);
  t.wrapS = THREE.ClampToEdgeWrapping;
  t.wrapT = THREE.RepeatWrapping;
  return t;
})();
