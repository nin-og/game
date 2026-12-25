// Sky, light, distant mountains, snowfall, chimney smoke and the final image.
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { FXAAShader } from 'three/examples/jsm/shaders/FXAAShader.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { fbm, glowTexture, waterUniforms } from './materials';

export type TimeOfDay = 'auto' | 'day' | 'sunset' | 'night' | 'sunrise';
export const TIME_OF_DAY_ORDER: TimeOfDay[] = ['auto', 'day', 'sunset', 'night', 'sunrise'];

export interface Atmosphere {
  top: string; horizon: string; fog: string; sun: string; sunPower: number;
  hemiSky: string; hemiGround: string; hemiPower: number; mountain: string; exposure: number;
  stars: number;
  sunDir?: [number, number, number];
}
// Shared Day / Sunset / Night / Sunrise themes usable on every map
export const TIME_THEMES: Record<Exclude<TimeOfDay, 'auto'>, Atmosphere> = {
  day: {
    top: '#4f88cc', horizon: '#dde9f5', fog: '#ccdbe8', sun: '#fff4de', sunPower: 2.35,
    hemiSky: '#c4dbf7', hemiGround: '#758090', hemiPower: 1.05, mountain: '#768da8', exposure: 0.96,
    stars: 0.0, sunDir: [-0.35, 0.78, -0.45],
  },
  sunset: {
    top: '#2b2d5c', horizon: '#f29b6b', fog: '#a87c78', sun: '#ff9c54', sunPower: 2.15,
    hemiSky: '#9888c4', hemiGround: '#6e4c44', hemiPower: 1.15, mountain: '#4a3d5a', exposure: 1.08,
    stars: 0.25, sunDir: [-0.88, 0.16, -0.38],
  },
  night: {
    top: '#040818', horizon: '#1a2848', fog: '#121d36', sun: '#a6c4ff', sunPower: 1.25,
    hemiSky: '#6d8cd0', hemiGround: '#3c3142', hemiPower: 0.92, mountain: '#121b30', exposure: 1.18,
    stars: 1.0, sunDir: [-0.55, 0.42, -0.45],
  },
  sunrise: {
    top: '#3d5f99', horizon: '#f5c7ad', fog: '#c8bec8', sun: '#ffd2a6', sunPower: 2.0,
    hemiSky: '#c8b8dc', hemiGround: '#6d6266', hemiPower: 1.1, mountain: '#6c6882', exposure: 1.0,
    stars: 0.12, sunDir: [0.85, 0.20, -0.42],
  },
};
// One per map: village starry night, lake morning, mountain afternoon, harbour night
export const ATMOSPHERES: Atmosphere[] = [
  { top: '#030716', horizon: '#1a2744', fog: '#121b30', sun: '#9cbcff', sunPower: 1.15, hemiSky: '#6b88cc', hemiGround: '#3b2c38', hemiPower: 0.82, mountain: '#121b30', exposure: 1.08, stars: 1.0 },
  { top: '#5683bd', horizon: '#d8e4ee', fog: '#cbd9e8', sun: '#ffe3bd', sunPower: 2.2, hemiSky: '#bcd4f5', hemiGround: '#6d7482', hemiPower: 1.0, mountain: '#7488a8', exposure: 0.92, stars: 0.0 },
  { top: '#4a6694', horizon: '#e2cdb8', fog: '#c3c3c8', sun: '#ffbd7a', sunPower: 2.5, hemiSky: '#aec2e8', hemiGround: '#6b5c55', hemiPower: 1.0, mountain: '#65718c', exposure: 0.97, stars: 0.0 },
  { top: '#070c1e', horizon: '#46405e', fog: '#2b2c44', sun: '#b4c6ff', sunPower: 2.2, hemiSky: '#90a6e8', hemiGround: '#5a4650', hemiPower: 2.4, mountain: '#20283c', exposure: 1.35, stars: 0.85 },
  // Festival twilight: indigo sky melting into a warm plum horizon with lantern-lit snow
  { top: '#0b1026', horizon: '#82465c', fog: '#2f2438', sun: '#ffb48c', sunPower: 2.0, hemiSky: '#9388d6', hemiGround: '#6d3d40', hemiPower: 1.95, mountain: '#251c36', exposure: 1.3, stars: 0.95 },
  // IIIT Una Campus: crisp Himalayan winter dusk with warm lamp contrast and long sightlines
  { top: '#081228', horizon: '#304970', fog: '#1f304d', sun: '#c7dcff', sunPower: 1.65, hemiSky: '#8faee0', hemiGround: '#4a4756', hemiPower: 1.35, mountain: '#1a2740', exposure: 1.18, stars: 0.8 },
];

const SUN_DIR = new THREE.Vector3(-0.55, 0.42, -0.45).normalize();
const FLAKES = 3200;

export function createWorld(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera) {
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  scene.fog = new THREE.Fog('#1b243c', 68, 310);

  const uniforms = { sunDir: { value: SUN_DIR.clone() }, skyTime: { value: 0 }, darkness: { value: 0 }, top: { value: new THREE.Color() }, horizon: { value: new THREE.Color() }, glow: { value: new THREE.Color() } };
  const sky = new THREE.Mesh(new THREE.SphereGeometry(1800, 32, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, uniforms,
    vertexShader: 'varying vec3 d;void main(){d=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `varying vec3 d;uniform vec3 sunDir,top,horizon,glow;
    uniform float skyTime,darkness;
    float hashSky(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
    float noiseSky(vec2 p){
      vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
      return mix(mix(hashSky(i),hashSky(i+vec2(1,0)),f.x),mix(hashSky(i+vec2(0,1)),hashSky(i+1.),f.x),f.y);
    }
    void main(){
      vec3 n = normalize(d);
      float h = max(n.y, 0.0);
      // Atmospheric Rayleigh + Mie scattering approximation
      float rayleigh = pow(1.0 - h, 2.4);
      vec3 c = mix(top, horizon, pow(1.0 - h, 3.5));
      float mu = max(dot(n, normalize(sunDir)), 0.0);
      float mieHalo = pow(mu, 6.0) * 0.42 * rayleigh + pow(mu, 48.0) * 0.35;
      float sunDisc = smoothstep(.99954,.99985,mu)*3.4 + pow(mu,360.)*.65;
      vec2 uv=n.xz/(.14+h)*vec2(1.45,3.1)+skyTime*.009;
      float clouds=0.,amp=.53;
      for(int i=0;i<5;i++){clouds+=amp*noiseSky(uv);uv=mat2(1.76,1.,-1.,1.76)*uv;amp*=.5;}
      float cover=smoothstep(.43,.74,clouds)*smoothstep(.01,.18,h);
      c=mix(c,mix(horizon,glow,.28+.46*pow(mu,5.))*(.63+.48*clouds),cover*(.81-.62*darkness));
      sunDisc*=1.-cover*.86;
      // Subtle horizon distance haze warmth
      vec3 hazeCol = mix(horizon, glow, 0.35);
      c = mix(c, hazeCol, rayleigh * 0.28);
      c += glow * (mieHalo + sunDisc);
      gl_FragColor = vec4(c, 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
  }));
  scene.add(sky);

  // Twinkling star dome (visible on night maps)
  const STAR_COUNT = 1100;
  const starPos = new Float32Array(STAR_COUNT * 3);
  const starPhase = new Float32Array(STAR_COUNT);
  const starSize = new Float32Array(STAR_COUNT);
  for (let i = 0; i < STAR_COUNT; i++) {
    const theta = Math.random() * Math.PI * 2;
    const phi = Math.acos(0.14 + Math.random() * 0.86); // stay above the horizon
    const rad = 580;
    starPos[i * 3] = Math.sin(phi) * Math.cos(theta) * rad;
    starPos[i * 3 + 1] = Math.cos(phi) * rad;
    starPos[i * 3 + 2] = Math.sin(phi) * Math.sin(theta) * rad;
    starPhase[i] = Math.random() * Math.PI * 2;
    starSize[i] = 1.6 + Math.pow(Math.random(), 2.2) * 3.8;
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
  starGeo.setAttribute('aPhase', new THREE.BufferAttribute(starPhase, 1));
  starGeo.setAttribute('aSize', new THREE.BufferAttribute(starSize, 1));
  const starUniforms = { uTime: { value: 0 }, uOpacity: { value: 1.0 } };
  const stars = new THREE.Points(starGeo, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending,
    uniforms: starUniforms,
    vertexShader: `attribute float aPhase, aSize; uniform float uTime; varying float vTwinkle; varying float vElev;
      void main() {
        vElev = normalize(position).y;
        vTwinkle = 0.55 + 0.45 * sin(uTime * (1.2 + fract(aPhase) * 2.0) + aPhase * 6.28);
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = aSize * (0.8 + 0.35 * vTwinkle);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `uniform float uOpacity; varying float vTwinkle; varying float vElev;
      void main() {
        float d = length(gl_PointCoord - vec2(0.5)) * 2.0;
        if (d > 1.0) discard;
        float glow = pow(1.0 - d, 2.2);
        float horizonFade = smoothstep(0.08, 0.28, vElev);
        vec3 col = mix(vec3(0.84, 0.90, 1.0), vec3(1.0, 0.95, 0.84), vTwinkle * 0.4);
        gl_FragColor = vec4(col * 1.35, glow * vTwinkle * horizonFade * uOpacity);
      }`,
  }));
  stars.frustumCulled = false;
  scene.add(stars);

  const mountains: THREE.MeshBasicMaterial[] = [];
  const mountainMeshes: THREE.Mesh[] = [];
  for (const [rad, hmax] of [[360, 72], [460, 112]] as const) {
    const n = 480, pos: number[] = [], col: number[] = [], idx: number[] = [];
    for (let i = 0; i <= n; i++) {
      const a = (i / n) * Math.PI * 2, h = hmax * (0.15 + fbm(i / n, 0.3, 22, 6, rad) * 0.9);
      for (const [k, shade, out] of [[0, 1, 0], [0.62, 1, 6], [1, 1.9, 12]] as const) {
        pos.push(Math.cos(a) * (rad + out), h * k - 2, Math.sin(a) * (rad + out));
        col.push(shade, shade, shade);
      }
      if (i < n) {
        const b = i * 3;
        for (const j of [0, 1]) idx.push(b + j, b + j + 3, b + j + 1, b + j + 1, b + j + 3, b + j + 4);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setIndex(idx);
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    const m = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, fog: false });
    const mm = new THREE.Mesh(g, m);
    mountains.push(m);
    mountainMeshes.push(mm);
    scene.add(mm);
  }

  const hemi = new THREE.HemisphereLight();
  const sun = new THREE.DirectionalLight();
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, { left: -35, right: 35, top: 35, bottom: -35, near: 1, far: 180 });
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.05;
  sun.shadow.radius = 2.0; // crisp soft shadows without heavy PCF shimmer
  const beam = new THREE.SpotLight('#ffeecb', 0, 30, 0.55, 0.7, 1.5); // player's headlights
  scene.add(hemi, sun, sun.target, beam, beam.target);

  // GPU-driven snowfall: ZERO per-frame CPU loop & ZERO vertex buffer upload!
  const flakePos = new Float32Array(FLAKES * 3);
  const flakeSeed = new Float32Array(FLAKES);
  for (let i = 0; i < FLAKES; i++) {
    flakePos.set([(Math.random() - 0.5) * 84, Math.random() * 26, (Math.random() - 0.5) * 84], i * 3);
    flakeSeed[i] = Math.random() * 100;
  }
  const flakeGeo = new THREE.BufferGeometry();
  flakeGeo.setAttribute('position', new THREE.BufferAttribute(flakePos, 3));
  flakeGeo.setAttribute('aSeed', new THREE.BufferAttribute(flakeSeed, 1));
  const flakeUniforms = { uTime: { value: 0 }, uFocus: { value: new THREE.Vector3() }, uMap: { value: glowTexture } };
  const flakes = new THREE.Points(flakeGeo, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: flakeUniforms,
    vertexShader: `
      attribute float aSeed;
      uniform float uTime;
      uniform vec3 uFocus;
      void main() {
        vec3 p = position;
        float spd = 1.35 + mod(aSeed, 5.0) * 0.24;
        p.y = mod(p.y - uTime * spd, 26.0);
        p.x = uFocus.x + mod(p.x - uFocus.x + sin(uTime * 0.8 + aSeed) * 1.4 + 42.0, 84.0) - 42.0;
        p.z = uFocus.z + mod(p.z - uFocus.z + cos(uTime * 0.55 + aSeed * 1.3) * 0.8 + 42.0, 84.0) - 42.0;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_PointSize = clamp(240.0 / max(-mv.z, 1.0), 1.5, 9.0);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      uniform sampler2D uMap;
      void main() {
        vec4 c = texture2D(uMap, gl_PointCoord);
        if (c.a < 0.08) discard;
        gl_FragColor = vec4(vec3(0.95, 0.97, 1.0), c.a * 0.85);
      }
    `,
  }));
  flakes.frustumCulled = false;
  scene.add(flakes);

  const puffs: { s: THREE.Sprite; o: THREE.Vector3; t: number }[] = [];
  let puffScale = 1;

  // Lightweight volumetric ground-hugging fog shells (drifting atmospheric mist that veils distant map edges)
  const volFogUniforms = {
    uTime: { value: 0 },
    uFogColor: { value: new THREE.Color('#1f304d') },
    uGlowColor: { value: new THREE.Color('#c7dcff') },
    uDensity: { value: 0.28 },
    uSunDir: { value: SUN_DIR.clone() },
  };
  const volFogMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    fog: false,
    uniforms: volFogUniforms,
    vertexShader: `
      varying vec3 vWorldPos;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform float uTime, uDensity;
      uniform vec3 uFogColor, uGlowColor, uSunDir;
      varying vec3 vWorldPos;
      varying vec2 vUv;
      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }
      float vnoise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
          mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x),
          f.y
        );
      }
      float mistFbm(vec2 p) {
        return vnoise(p) * 0.55 + vnoise(p * 2.1 + 3.7) * 0.30 + vnoise(p * 4.3 - 1.9) * 0.15;
      }
      void main() {
        float dist = length(vWorldPos.xz - cameraPosition.xz);
        // Gently fade in beyond 32 m so the car & immediate foreground stay crystal clear
        float distFade = smoothstep(32.0, 165.0, dist) * (1.0 - smoothstep(230.0, 320.0, dist));
        vec2 drift1 = vWorldPos.xz * 0.012 + vec2(uTime * 0.016, uTime * 0.008);
        vec2 drift2 = vWorldPos.xz * 0.024 - vec2(uTime * 0.011, -uTime * 0.014);
        float wisp = mistFbm(drift1) * 0.6 + mistFbm(drift2) * 0.4;
        vec3 viewDir = normalize(vWorldPos - cameraPosition);
        // Forward-scattered Mie glow when looking toward the sun/moon through the mist
        float scatter = pow(max(dot(viewDir, normalize(uSunDir)), 0.0), 4.0);
        vec3 col = mix(uFogColor, uGlowColor, scatter * 0.42);
        float alpha = clamp((0.35 + wisp * 0.65) * distFade * uDensity, 0.0, 0.58);
        if (alpha < 0.01) discard;
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
  const volFogGroup = new THREE.Group();
  volFogGroup.name = 'VolumetricFog';
  const mistPlane = new THREE.Mesh(new THREE.PlaneGeometry(520, 520), volFogMat);
  mistPlane.rotation.x = -Math.PI / 2;
  mistPlane.position.y = 2.6;
  volFogGroup.add(mistPlane);
  scene.add(volFogGroup);

  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  // Half-res bloom cuts fillrate cost by ~4x with virtually identical glow
  const bloom = new UnrealBloomPass(new THREE.Vector2(Math.max(1, innerWidth >> 1), Math.max(1, innerHeight >> 1)), 0.32, 0.49, 1.05);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
  const aa = new ShaderPass(FXAAShader);
  composer.addPass(aa);
  const updateAA = () => aa.uniforms.resolution.value.set(1 / renderer.domElement.width, 1 / renderer.domElement.height);
  updateAA();

  const pmrem = new THREE.PMREMGenerator(renderer);
  const envCache = new Map<string, THREE.WebGLRenderTarget>();
  let time = 0, count = 1200;
  let currentMapId = 0;
  let currentTimeOfDay: TimeOfDay = 'auto';
  const activeSunDir = SUN_DIR.clone();

  function applyAtmosphere(id: number, tod: TimeOfDay) {
    const a = tod === 'auto' ? (ATMOSPHERES[id] ?? ATMOSPHERES[0]!) : TIME_THEMES[tod];
    if (a.sunDir) activeSunDir.set(a.sunDir[0], a.sunDir[1], a.sunDir[2]).normalize();
    else activeSunDir.copy(SUN_DIR);
    uniforms.sunDir.value.copy(activeSunDir);
    volFogUniforms.uSunDir.value.copy(activeSunDir);
    uniforms.darkness.value = a.stars;
    uniforms.top.value.set(a.top);
    uniforms.horizon.value.set(a.horizon);
    uniforms.glow.value.set(a.sun);
    (scene.fog as THREE.Fog).color.set(a.fog);
    (scene.fog as THREE.Fog).near = id === 5 ? 75 : id === 4 ? 90 : 68;
    (scene.fog as THREE.Fog).far = id === 5 ? 200 : id === 4 ? 360 : 290;
    volFogUniforms.uFogColor.value.set(a.fog);
    volFogUniforms.uGlowColor.value.set(a.sun);
    volFogUniforms.uDensity.value = id === 5 ? 0.34 : id === 4 ? 0.24 : 0.18;
    const mScale = id === 5 ? 2.6 : 1.0;
    const mHeight = id === 5 ? 1.05 : 1.0;
    mountainMeshes.forEach(mm => mm.scale.set(mScale, mHeight, mScale));
    puffScale = id === 4 ? 1.65 : 1;
    sun.color.set(a.sun); sun.intensity = a.sunPower;
    hemi.color.set(a.hemiSky); hemi.groundColor.set(a.hemiGround); hemi.intensity = a.hemiPower;
    renderer.toneMappingExposure = a.exposure;
    mountains.forEach((m, i) => m.color.set(a.mountain).lerp(new THREE.Color(a.horizon), i * 0.35));
    starUniforms.uOpacity.value = a.stars;
    waterUniforms.uSkyColor.value.set(a.top);
    waterUniforms.uHorizonColor.value.set(a.horizon);
    waterUniforms.uBioStrength.value = 0.0;
    const envKey = `${id}_${tod}`;
    let env = envCache.get(envKey);
    if (!env) {
      const probe = new THREE.Scene();
      const dome = sky.clone();
      dome.position.set(0, 0, 0);
      probe.add(dome);
      env = pmrem.fromScene(probe, 0, 1, 2200);
      envCache.set(envKey, env);
    }
    scene.environment = env.texture;
    scene.environmentIntensity = id === 5 ? 0.48 : 0.72;
  }

  return {
    setMap(id: number, smoke: THREE.Vector3[]) {
      currentMapId = id;
      applyAtmosphere(id, currentTimeOfDay);
      for (const p of puffs) { scene.remove(p.s); p.s.material.dispose(); }
      puffs.length = 0;
      smoke.forEach((o, k) => {
        for (let i = 0; i < 4; i++) {
          const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture, color: '#c4cad6', transparent: true, depthWrite: false }));
          scene.add(s);
          puffs.push({ s, o, t: i / 4 + k * 0.13 });
        }
      });
    },
    setTimeOfDay(tod: TimeOfDay) {
      currentTimeOfDay = tod;
      applyAtmosphere(currentMapId, tod);
    },
    /** phase 0..3 thickens the snowfall with the match weather */
    setSnow(phase: number) { count = [1800, 2250, 2700, FLAKES][phase] ?? FLAKES; },
    setHeadlights(car: THREE.Object3D | null) {
      beam.intensity = car ? 58 : 0;
      if (!car) return;
      car.updateMatrixWorld();
      beam.position.set(1.9, 1, 0).applyMatrix4(car.matrixWorld);
      beam.target.position.set(12, 0, 0).applyMatrix4(car.matrixWorld);
    },
    update(dt: number, focus: THREE.Vector3) {
      time += dt;
      waterUniforms.uTime.value = time;
      waterUniforms.uCarPos.value.set(focus.x, focus.z);
      uniforms.skyTime.value = time;
      sky.position.copy(camera.position);
      stars.position.copy(camera.position);
      starUniforms.uTime.value = time;
      // Texel-snap shadow camera so shadows stop shimmering/glitching while driving
      const snap = 1.0;
      const sx = Math.round(focus.x / snap) * snap;
      const sz = Math.round(focus.z / snap) * snap;
      sun.target.position.set(sx, 0, sz);
      sun.position.set(sx, 0, sz).addScaledVector(activeSunDir, 90);
      flakeUniforms.uTime.value = time;
      flakeUniforms.uFocus.value.copy(focus);
      flakeGeo.setDrawRange(0, count);
      volFogUniforms.uTime.value = time;
      volFogGroup.position.set(focus.x, 0, focus.z);
      for (const p of puffs) {
        const t = (p.t + time * 0.14) % 1;
        p.s.position.set(p.o.x + t * t * 2, p.o.y + t * 3.5 * puffScale, p.o.z);
        p.s.scale.setScalar((0.6 + t * 2.2) * puffScale);
        p.s.material.opacity = 0.45 * (1 - t) * Math.min(1, t * 6);
      }
    },
    setQuality(q: 'low' | 'med' | 'high') {
      sun.castShadow = q !== 'low';
      volFogGroup.visible = q !== 'low';
      const size = q === 'high' ? 2048 : 1024;
      if (sun.shadow.mapSize.x !== size) {
        sun.shadow.mapSize.set(size, size);
        sun.shadow.map?.dispose();
        sun.shadow.map = null;
      }
      bloom.enabled = q !== 'low';
      aa.enabled = q !== 'low';
    },
    resize() {
      composer.setPixelRatio(renderer.getPixelRatio());
      composer.setSize(innerWidth, innerHeight);
      updateAA();
      bloom.setSize(Math.max(1, innerWidth >> 1), Math.max(1, innerHeight >> 1));
    },
    render() { composer.render(); },
  };
}
export type World = ReturnType<typeof createWorld>;
