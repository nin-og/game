import * as THREE from 'three';
import { brushTexture, glowTexture } from './materials';
import { createWorld, TIME_OF_DAY_ORDER, type TimeOfDay } from './world';
import { buildVehicle, exportGLB, VEHICLE_DEFS } from './assets';
import { createPowerupInstance, preloadPowerupModels, type PowerKind } from './powerups';
import { buildMapAsync, MAP_DEFS, type BuiltMap } from './maps';
import { InkAudio, type CarId, type Surface } from './audio';
import { InkVfx } from './vfx';
import { checkTrailHitWasm, simStepDriverWasm, wasmHeapKB } from './wasm';
import { computeAiDecision, createAiMemory, type AiCampusBounds, type AiMemory } from './ai';
import { createGarage, SHOWROOM_VEHICLES } from './garage';
import { initGarageUI } from './garage/GarageUI';
import { suspension, type Chassis } from './suspension';
import { initMobile } from './mobile';
import { createOverheadTag, RoomClient, type OverheadTag, type RoomLobby } from './multiplayer';

type Screen = 'menu' | 'maps' | 'mode' | 'play_car' | 'room' | 'loading' | 'cars' | 'play' | 'pause' | 'end';
type RacePhase = 'intro' | 'countdown' | 'go';
interface TrailNode { x: number; z: number; time: number; v?: number; }
interface TrailMesh { mesh: THREE.Mesh; update: (d: Driver, now: number) => void; }
interface Driver extends Chassis {
  id: number; name: string; carIdx: number; car: THREE.Group; trailMesh: TrailMesh; color: string;
  shieldBubble: THREE.Mesh; overhead?: OverheadTag; isRemote?: boolean; killerId?: number | null;
  targetX?: number; targetZ?: number; targetAngle?: number;
  x: number; z: number; angle: number; speed: number; steer: number; spin: number;
  hp: number; alive: boolean; shield: number; boost: number; boostCooldown: number; frozen: number;
  hasShield: boolean; hasRocket: boolean; hasChicken: boolean;
  chickenBlind: number; hitCooldown: number; trailGrace: number; dmgStage: number;
  charges: number; cool: number; item: PowerKind | null; trailLife: number;
  reverseHold: number; reverse: boolean; braking: boolean;
  kills: number; picks: number; cause: string; trail: TrailNode[]; wake: TrailNode[];
  cp: number; steamHide: number;
  ai: AiMemory | null;
}
interface Pickup { x: number; z: number; kind: PowerKind; mesh: THREE.Object3D; }
interface Trap { x: number; z: number; owner: number; mesh: THREE.Object3D; }
interface RocketProj {
  owner: number;
  targetId: number | null;
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  age: number; wobblePhase: number;
  mesh: THREE.Object3D;
}

const CAR_AUDIO_IDS: CarId[] = [
  'raven_gt', 'ironclad', 'polar_x', 'volt_v12',
  'blizzard_rs', 'frostbite', 'ghostline', 'icebreaker',
];
const TRAIL_COLORS = ['#00d8ff', '#ff3355', '#a6ff24', '#ff9d1c', '#cc55ff', '#ffe933'];
const PHASES = ['Light snow', 'Snowfall', 'Heavy snow', 'Blizzard'];
const POWER_KINDS: PowerKind[] = ['Shield', 'Rocket', 'Chicken'];
const ROCKET_RANGE = 52;
const BOOST_REFILL_SEC = 7.0;
const CHICKEN_BLIND_SEC = 3.5;
const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const formatTime = (s: number) => [Math.floor(s / 60), Math.floor(s % 60)].map(x => String(x).padStart(2, '0')).join(':');
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

export function bootGame() {
  $('wasm-tag').textContent = `Rust/WASM Core Active (${wasmHeapKB} KB heap • 56 KB wasm)`;

  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
  renderer.setSize(innerWidth, innerHeight);
  document.body.prepend(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(56, innerWidth / innerHeight, 0.3, 2200);
  const world = createWorld(renderer, scene, camera);
  const garage = createGarage(renderer);
  const audio = new InkAudio('./audio/');
  audio.maxSpeed = 26;
  const vfx = new InkVfx(scene);

  const room = new RoomClient();
  let isRoomMatch = false;
  let spectateId: number | null = null;
  let netSyncTimer = 0;
  let myPlayerName = 'PLAYER';
  let screen: Screen = 'menu';
  let pausedFrom: 'menu' | 'play' = 'play';
  let selectedMap = Math.min(MAP_DEFS.length - 1, Math.max(0, Number(new URLSearchParams(location.search).get('map')) || 0));
  let selectedCar = 0;
  let selectedColor = 0;
  let selectedBodyColor = SHOWROOM_VEHICLES[0]!.defaultColor;
  let selectedTrailColor = TRAIL_COLORS[0]!;
  let aiCount = 3;
  let quality: 'low' | 'med' | 'high' = 'med';
  let timeOfDay: TimeOfDay = 'auto';
  let testDriveMode = false;
  let racePhase: RacePhase = 'go';
  let introIndex = 0;
  let lastIntroIndex = -1;
  let introTimer = 0;
  let countdownTimer = 0;
  let lastCountdownNum = -1;
  const BODY_SWATCHES = ['#1d4ed8', '#dc2626', '#c2410c', '#eab308', '#16a34a', '#06b6d4', '#7c3aed', '#ec4899', '#e2e8f0', '#1e293b'];
  const TRAIL_SWATCHES = ['#00d8ff', '#ff3355', '#a6ff24', '#ff9d1c', '#cc55ff', '#ffe933', '#00ffb3', '#ff5cc8', '#ffffff', '#38bdf8'];

  let currentMap: BuiltMap | null = null;
  const groundY = (x: number, z: number) => (currentMap?.campus ? currentMap.campus.heightAt(x, z) : 0);
  let drivers: Driver[] = [];
  let pickups: Pickup[] = [];
  let traps: Trap[] = [];
  let rockets: RocketProj[] = [];
  let matchTime = 0, phase = 0, stepTime = 21;

  // Brush-stroke ribbon in the driver's colour + subtle night halo ribbon so trails read cleanly in the dark.
  // Hit detection still uses d.trail, unchanged.
  function makeTrailMesh(color: string): TrailMesh {
    const maxPts = 460;
    const geo = new THREE.BufferGeometry();
    const verts = new Float32Array(maxPts * 6), uvs = new Float32Array(maxPts * 4), normals = new Float32Array(maxPts * 6);
    const haloGeo = new THREE.BufferGeometry();
    const haloVerts = new Float32Array(maxPts * 6), haloUvs = new Float32Array(maxPts * 4);
    for (let i = 1; i < normals.length; i += 3) normals[i] = 1;
    const idx: number[] = [];
    for (let i = 0; i < maxPts - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 2, a + 1, a + 3); }
    geo.setIndex(idx);
    geo.setAttribute('position', new THREE.BufferAttribute(verts, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
    geo.setDrawRange(0, 0);
    haloGeo.setIndex(idx);
    haloGeo.setAttribute('position', new THREE.BufferAttribute(haloVerts, 3));
    haloGeo.setAttribute('uv', new THREE.BufferAttribute(haloUvs, 2));
    haloGeo.setDrawRange(0, 0);
    const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({
      color, map: brushTexture, emissive: color, emissiveMap: brushTexture, emissiveIntensity: 1.15,
      roughness: 0.78, side: THREE.DoubleSide, transparent: true, depthWrite: false,
      polygonOffset: true, polygonOffsetFactor: -4,
    }));
    const halo = new THREE.Mesh(haloGeo, new THREE.MeshBasicMaterial({
      color, map: brushTexture, transparent: true, opacity: 0.28,
      side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending,
      polygonOffset: true, polygonOffsetFactor: -2,
    }));
    mesh.frustumCulled = false;
    mesh.receiveShadow = true;
    mesh.renderOrder = 3;
    halo.frustumCulled = false;
    halo.renderOrder = 2;
    mesh.add(halo);
    scene.add(mesh);
    let lastLen = -1, lastFade = -1;
    return {
      mesh,
      update(d: Driver, now: number) {
        const tr = d.trail;
        // Skip redundant GPU buffer uploads when trail hasn't changed & fade bucket is unchanged (~20 Hz)
        const fadeBucket = Math.floor(now * 20);
        if (tr.length === lastLen && (tr.length === 0 || fadeBucket === lastFade)) return;
        lastLen = tr.length;
        lastFade = fadeBucket;
        let count = 0;
        for (let j = 0; j < tr.length && count < maxPts; j++) {
          const a = tr[j]!, b = tr[j + 1] ?? a, prev = tr[j - 1] ?? a;
          const ang = Math.atan2(b.z - prev.z, b.x - prev.x);
          const v = a.v ?? 0;
          const w = 0.98 * clamp((d.trailLife - now + a.time) * 1.8) * (1 + Math.sin(v * 9) * 0.07);
          const hw = w * 1.65;
          const sx = Math.sin(ang) * w, sz = -Math.cos(ang) * w;
          const hx = Math.sin(ang) * hw, hz = -Math.cos(ang) * hw;
          const gy = groundY(a.x, a.z);
          verts[count * 6] = a.x + sx; verts[count * 6 + 1] = gy + 0.22; verts[count * 6 + 2] = a.z + sz;
          verts[count * 6 + 3] = a.x - sx; verts[count * 6 + 4] = gy + 0.22; verts[count * 6 + 5] = a.z - sz;
          haloVerts[count * 6] = a.x + hx; haloVerts[count * 6 + 1] = gy + 0.17; haloVerts[count * 6 + 2] = a.z + hz;
          haloVerts[count * 6 + 3] = a.x - hx; haloVerts[count * 6 + 4] = gy + 0.17; haloVerts[count * 6 + 5] = a.z - hz;
          uvs.set([0, v, 1, v], count * 4);
          haloUvs.set([0, v, 1, v], count * 4);
          count++;
        }
        const draw = Math.max(0, count - 1) * 6;
        geo.setDrawRange(0, draw);
        geo.getAttribute('position').needsUpdate = true;
        geo.getAttribute('uv').needsUpdate = true;
        haloGeo.setDrawRange(0, draw);
        haloGeo.getAttribute('position').needsUpdate = true;
        haloGeo.getAttribute('uv').needsUpdate = true;
      },
    };
  }

  function clearEntities() {
    for (const d of drivers) {
      scene.remove(d.car); scene.remove(d.trailMesh.mesh);
      d.trailMesh.mesh.geometry.dispose();
    }
    for (const p of pickups) scene.remove(p.mesh);
    for (const t of traps) scene.remove(t.mesh);
    for (const rk of rockets) scene.remove(rk.mesh);
    drivers = []; pickups = []; traps = []; rockets = [];
    document.getElementById('chicken-overlay')?.classList.add('hidden');
    vfx.clear();
  }

  const mapCache = new Map<number, BuiltMap>();
  let aiCampusBounds: AiCampusBounds | undefined = undefined;
  let mapLoadToken = 0;
  function pointInPoly(px: number, pz: number, poly: readonly (readonly [number, number])[]): boolean {
    let ins = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const xi = poly[i]![0], zi = poly[i]![1], xj = poly[j]![0], zj = poly[j]![1];
      if ((zi > pz) !== (zj > pz) && px < ((xj - xi) * (pz - zi)) / (zj - zi || 1e-6) + xi) ins = !ins;
    }
    return ins;
  }
  async function rebuildWorld(mapId: number) {
    if (currentMap && currentMap.def.id === mapId) return;
    const token = ++mapLoadToken;
    let next = mapCache.get(mapId);
    if (!next) {
      next = await buildMapAsync(mapId, scene);
      if (token !== mapLoadToken) return;
      mapCache.set(mapId, next);
    } else {
      scene.add(next.group);
    }
    if (currentMap && currentMap !== next) {
      scene.remove(currentMap.group);
    }
    currentMap = next;
    aiCampusBounds = next.campus
      ? {
          blocked: (x, z, m) => next!.campus!.blocked(x, z, m),
          inside: (x, z) => pointInPoly(x, z, next!.campus!.boundary),
        }
      : undefined;
    camera.far = mapId === 5 ? 2200 : 850;
    camera.updateProjectionMatrix();
    world.setMap(currentMap.def.id, currentMap.smoke);
  }

  function showPreviewCar() {
    garage.setCar(selectedCar, TRAIL_COLORS[selectedColor]!);
  }

  function hidePreviewCar() {
    // Dedicated garage scene stays isolated; nothing to remove from the map scene.
  }

  function spawnPickup() {
    if (!currentMap) return;
    const maxPickups = currentMap.def.radius > 150 ? 22 : currentMap.def.radius > 100 ? 16 : 10;
    if (pickups.length >= maxPickups) return;
    const r = currentMap.def.radius;
    for (let i = 0; i < 24; i++) {
      const a = Math.random() * Math.PI * 2;
      const dist = Math.sqrt(Math.random()) * (r - 12);
      const x = Math.cos(a) * dist, z = Math.sin(a) * dist;
      if (currentMap.campus && (!pointInPoly(x, z, currentMap.campus.boundary) || currentMap.campus.blocked(x, z, 2.5))) continue;
      if (currentMap.landmarks.some(l => Math.hypot(l.x - x, l.z - z) < l.r + 3.5)) continue;
      if (currentMap.steam.some(s => Math.hypot(s.x - x, s.z - z) < s.r + 3)) continue;
      const kind = POWER_KINDS[Math.floor(Math.random() * POWER_KINDS.length)]!;
      const mesh = createPowerupInstance(kind, false);
      mesh.position.set(x, groundY(x, z) + 1.35, z);
      scene.add(mesh);
      pickups.push({ x, z, kind, mesh });
      break;
    }
  }

  const MAP_META = [
    { short: 'FROST VILLAGE', tag: 'Lantern streets under the grand tree.', diff: 'EASY', lvl: 1, accent: '#FFC247' },
    { short: 'FROZEN LAKE', tag: 'Wide ice. Seven gates. No mercy.', diff: 'MEDIUM', lvl: 2, accent: '#5FE3FF' },
    { short: 'MOUNTAIN PASS', tag: 'Cliff edges, bridges and one tunnel.', diff: 'HARD', lvl: 3, accent: '#C9D6EA' },
    { short: 'NIGHT HARBOUR', tag: 'Piers, cranes and black water.', diff: 'MEDIUM', lvl: 2, accent: '#3FD6B8' },
    { short: 'HOT SPRING', tag: 'Eight torii gates through the steam.', diff: 'HARD', lvl: 3, accent: '#FF5C6C' },
    { short: 'IIIT UNA', tag: '1.2 km snowy campus. Real scale.', diff: 'MEDIUM', lvl: 2, accent: '#60A5FA' },
  ];
  function renderMapCards() {
    const el = $('map-grid');
    el.innerHTML = '';
    const m = MAP_DEFS[selectedMap] ?? MAP_DEFS[0]!;
    const meta = MAP_META[selectedMap] ?? MAP_META[0]!;
    $('mf-title').textContent = m.name.toUpperCase();
    $('mf-tagline').textContent = meta.tag;
    $('mf-facts').textContent = `${meta.diff} · GRIP ${Math.round(m.gripMul * 100)}% · ${m.id === 5 ? '6 RACERS' : '2–8 RACERS'}`;

    for (const item of MAP_DEFS) {
      const im = MAP_META[item.id]!;
      const btn = document.createElement('button');
      btn.className = 'wiz-map-card' + (selectedMap === item.id ? ' selected' : '');
      btn.innerHTML = `
        <img class="wiz-map-thumb" src="./maps/map-${item.id}.jpg" alt="${item.name}" loading="lazy" />
        <div class="wiz-map-body">
          <b>${im.short}</b>
          <small>${im.diff} · GRIP ${Math.round(item.gripMul * 100)}%</small>
        </div>
      `;
      btn.onclick = () => { audio.play('click'); selectedMap = item.id; renderMapCards(); };
      el.appendChild(btn);
    }
  }

  function renderModeScreen() {
    const mp = $('wiz-mode-pills');
    const modeLabel = (label: string) => selectedMap === 5 ? label.replace(/\d+ AI/, '5 AI') : label;
    mp.innerHTML = '';
    MODES.forEach((m, idx) => {
      const b = document.createElement('button');
      b.className = 'wiz-pill' + (idx === modeIdx ? ' selected' : '');
      b.textContent = modeLabel(m.label);
      b.onclick = () => {
        audio.play('click');
        modeIdx = idx;
        aiCount = m.ai;
        renderModeScreen();
      };
      mp.appendChild(b);
    });
    const tp = $('wiz-time-pills');
    tp.innerHTML = '';
    TIME_OF_DAY_ORDER.forEach(tod => {
      const b = document.createElement('button');
      b.className = 'wiz-pill' + (tod === timeOfDay ? ' selected' : '');
      b.textContent = tod.toUpperCase();
      b.onclick = () => {
        audio.play('click');
        timeOfDay = tod;
        const btn = document.getElementById('btn-time');
        if (btn) btn.textContent = `TIME: ${timeOfDay.toUpperCase()}`;
        world.setTimeOfDay(timeOfDay);
        renderModeScreen();
      };
      tp.appendChild(b);
    });
    $('wiz-mode-summary').textContent = modeLabel(MODES[modeIdx]!.label);
    $('wiz-time-summary').textContent = `${timeOfDay.toUpperCase()} ATMOSPHERE`;
  }

  function renderPlayCarScreen() {
    const grid = $('pcar-grid');
    grid.innerHTML = '';
    SHOWROOM_VEHICLES.forEach(v => {
      const c = document.createElement('button');
      c.className = 'wiz-car-card' + (selectedCar === v.raceCarId ? ' selected' : '');
      c.innerHTML = `
        <img src="./cars/studio-${v.id}.jpg" alt="${v.name}" loading="lazy" />
        <div><b>${v.name}</b><small>${v.category}</small></div>
      `;
      c.onclick = () => {
        audio.play('click');
        selectedCar = v.raceCarId;
        selectedBodyColor = v.defaultColor;
        renderPlayCarScreen();
      };
      grid.appendChild(c);
    });
    const cur = SHOWROOM_VEHICLES.find(v => v.raceCarId === selectedCar) ?? SHOWROOM_VEHICLES[0]!;
    $('pcar-rarity').textContent = cur.rarity;
    $('pcar-rarity').className = `pg-rarity r-${cur.rarity.toLowerCase()}`;
    $('pcar-name').textContent = cur.name;
    $('pcar-role').textContent = cur.category;
    $('pcar-summary').textContent = `${cur.name} · ${MAP_DEFS[selectedMap]!.name.toUpperCase()}`;
    const stats: [string, number][] = [
      ['TOP SPEED', cur.stats.topSpeed],
      ['ACCEL', cur.stats.acceleration],
      ['HANDLING', cur.stats.handling],
      ['DURABILITY', cur.stats.durability],
      ['BOOST', cur.stats.boost],
    ];
    $('pcar-stats').innerHTML = stats.map(([label, val]) => {
      const lit = Math.round((val / 100) * 20);
      const segs = Array.from({ length: 20 }, (_, i) => `<i class="${i < lit ? 'on' : ''}"></i>`).join('');
      return `<div class="pg-stat"><div class="pg-stat-top"><span>${label}</span><b>${val}</b></div><div class="pg-segs">${segs}</div></div>`;
    }).join('');

    const bWrap = $('pcar-body-swatches');
    bWrap.innerHTML = '';
    BODY_SWATCHES.forEach(hex => {
      const s = document.createElement('button');
      s.className = 'wiz-swatch' + (selectedBodyColor.toLowerCase() === hex.toLowerCase() ? ' selected' : '');
      s.style.background = hex;
      s.onclick = () => { audio.play('click'); selectedBodyColor = hex; ($('pcar-body-hex') as HTMLInputElement).value = hex; renderPlayCarScreen(); };
      bWrap.appendChild(s);
    });
    ($('pcar-body-hex') as HTMLInputElement).value = selectedBodyColor;
    ($('pcar-body-hex') as HTMLInputElement).oninput = (e) => { selectedBodyColor = (e.target as HTMLInputElement).value; };

    const tWrap = $('pcar-trail-swatches');
    tWrap.innerHTML = '';
    TRAIL_SWATCHES.forEach(hex => {
      const s = document.createElement('button');
      s.className = 'wiz-swatch' + (selectedTrailColor.toLowerCase() === hex.toLowerCase() ? ' selected' : '');
      s.style.background = hex;
      s.onclick = () => { audio.play('click'); selectedTrailColor = hex; ($('pcar-trail-hex') as HTMLInputElement).value = hex; renderPlayCarScreen(); };
      tWrap.appendChild(s);
    });
    ($('pcar-trail-hex') as HTMLInputElement).value = selectedTrailColor;
    ($('pcar-trail-hex') as HTMLInputElement).oninput = (e) => { selectedTrailColor = (e.target as HTMLInputElement).value; };
  }

  const garageUI = initGarageUI(garage, {
    onBack: () => { audio.play('transition'); setScreen('menu'); },
    onSelect: (raceCarId, color) => {
      selectedCar = raceCarId;
      selectedBodyColor = color;
      const idx = TRAIL_COLORS.findIndex(c => c.toLowerCase() === color.toLowerCase());
      if (idx >= 0) { selectedColor = idx; selectedTrailColor = TRAIL_COLORS[idx]!; }
      audio.play('confirm');
      setScreen('menu');
    },
    onTestDrive: (raceCarId, color) => {
      selectedCar = raceCarId;
      selectedBodyColor = color;
      audio.setCar(CAR_AUDIO_IDS[selectedCar % CAR_AUDIO_IDS.length]!);
      const idx = TRAIL_COLORS.findIndex(c => c.toLowerCase() === color.toLowerCase());
      if (idx >= 0) { selectedColor = idx; selectedTrailColor = TRAIL_COLORS[idx]!; }
      void startMatch(true);
    },
    onCreditsChange: (cr) => {
      const el = document.getElementById('menu-credits');
      if (el) el.textContent = `${cr.toLocaleString()} CR`;
    },
    onExportGLB: () => exportGLB(garage.getCar() ?? buildVehicle(selectedCar, selectedBodyColor), `frostline-car-${selectedCar}.glb`),
  });

  function renderCarCards() {
    garageUI.open();
  }

  function setLoadProgress(pct: number, stage: string) {
    const f = document.getElementById('load-fill');
    const p = document.getElementById('load-pct');
    const s = document.getElementById('load-stage');
    if (f) f.style.width = `${Math.round(pct)}%`;
    if (p) p.textContent = `${Math.round(pct)}%`;
    if (s) s.textContent = stage;
  }

  function setScreen(next: Screen) {
    screen = next;
    for (const id of ['scr-menu', 'scr-maps', 'scr-mode', 'scr-play-car', 'scr-room', 'scr-loading', 'scr-cars', 'scr-pause', 'scr-end', 'hud-root']) {
      const el = document.getElementById(id);
      if (el) el.classList.add('hidden');
    }
    document.getElementById('spectate-bar')?.classList.toggle('hidden', !(next === 'play' && spectateId !== null));
    const showCyber = next === 'maps' || next === 'mode' || next === 'play_car' || next === 'room' || next === 'loading';
    document.getElementById('cyber-bg')?.classList.toggle('hidden', !showCyber);
    document.getElementById('race-countdown')?.classList.toggle('hidden', next !== 'play' || racePhase === 'go');
    mobile.setRacingVisible(next === 'play' && racePhase === 'go' && spectateId === null);
    $('minimap-wrap').style.display = next === 'play' && racePhase === 'go' ? 'block' : 'none';
    if (next === 'menu') { $('scr-menu').classList.remove('hidden'); clearEntities(); showPreviewCar();
      spectateId = null; isRoomMatch = false;
      garage.setCameraPreset('hero');
      $('home-model').textContent=VEHICLE_DEFS[selectedCar].name;
    }
    else if (next === 'maps') { $('scr-maps').classList.remove('hidden'); clearEntities(); hidePreviewCar(); renderMapCards(); }
    else if (next === 'room') { $('scr-room').classList.remove('hidden'); }
    else if (next === 'mode') { $('scr-mode').classList.remove('hidden'); renderModeScreen(); }
    else if (next === 'play_car') { $('scr-play-car').classList.remove('hidden'); renderPlayCarScreen(); }
    else if (next === 'loading') { $('scr-loading').classList.remove('hidden'); }
    else if (next === 'cars') { $('scr-cars').classList.remove('hidden'); clearEntities(); renderCarCards(); }
    else if (next === 'play') { hidePreviewCar(); $('hud-root').classList.remove('hidden'); }
    else if (next === 'pause') {
      const fromMenu = pausedFrom === 'menu';
      const titleEl = document.getElementById('pause-title');
      if (titleEl) titleEl.textContent = fromMenu ? 'SETTINGS' : 'PAUSED';
      $('btn-resume').textContent = fromMenu ? 'BACK' : 'RESUME';
      $('btn-restart-p').classList.toggle('hidden', fromMenu);
      $('btn-menu-p').classList.toggle('hidden', fromMenu);
      if (!fromMenu) $('hud-root').classList.remove('hidden');
      $('scr-pause').classList.remove('hidden');
    }
    else if (next === 'end') { $('scr-end').classList.remove('hidden'); }
  }

  async function startMatch(isTestDrive = false) {
    testDriveMode = isTestDrive === true;
    audio.unlock();
    audio.resetState();
    audio.setCar(CAR_AUDIO_IDS[selectedCar % CAR_AUDIO_IDS.length]!);
    audio.play('confirm');
    pausedFrom = 'play';
    lastHp = 200; lastKills = 0; dmgTimer = 0; toastTimer = 0;
    $('dmg-flash').style.opacity = '0';
    $('hud-toast').classList.add('hidden');
    hidePreviewCar(); clearEntities();

    // Dedicated loading screen with staged progress bar
    setScreen('loading');
    setLoadProgress(12, `LOADING ${MAP_DEFS[selectedMap]!.name.toUpperCase()}...`);
    await new Promise(r => requestAnimationFrame(() => r(null)));
    await rebuildWorld(selectedMap);
    if (!currentMap) return;
    world.setTimeOfDay(timeOfDay);
    setLoadProgress(56, 'PREPARING RACERS & FAIR GRID...');
    await new Promise(r => requestAnimationFrame(() => r(null)));

    matchTime = 0; phase = 0; stepTime = aiCount === 3 ? 27 : 21;
    mobile.resetCruiseGas();
    const total = testDriveMode ? 1 : (currentMap.campus ? 6 : aiCount + 1);
    const r = currentMap.def.radius * 0.56;
    const palette = TRAIL_COLORS.filter(c => c.toLowerCase() !== selectedTrailColor.toLowerCase());
    for (let i = 0; i < total; i++) {
      // Evenly spaced fair starting grid on all maps (with safe landmark clearance)
      const a = (i / total) * Math.PI * 2;
      const campSp = currentMap.campus?.spawns[i % currentMap.campus.spawns.length];
      let sx = campSp ? campSp.x : Math.sin(a) * r;
      let sz = campSp ? campSp.z : Math.cos(a) * r;
      let sAngle = campSp ? campSp.angle : Math.atan2(-sz, -sx); // face inward fairly toward center
      if (!campSp) {
        let tries = 0;
        while (tries < 16 && currentMap.landmarks.some(l => Math.hypot(l.x - sx, l.z - sz) < l.r + 4.5)) {
          const rad = Math.max(18, r - tries * 3.5);
          sx = Math.sin(a + tries * 0.14) * rad;
          sz = Math.cos(a + tries * 0.14) * rad;
          sAngle = Math.atan2(-sz, -sx);
          tries++;
        }
      }
      const carIdx = i === 0 ? selectedCar : (selectedCar + i) % VEHICLE_DEFS.length;
      const bodyCol = i === 0 ? selectedBodyColor : palette[(i - 1) % palette.length]!;
      const trailCol = i === 0 ? selectedTrailColor : palette[(i - 1) % palette.length]!;
      const car = buildVehicle(carIdx, bodyCol);
      const trailMesh = makeTrailMesh(trailCol);
      const shieldBubble = new THREE.Mesh(
        new THREE.SphereGeometry(2.35, 18, 12),
        new THREE.MeshBasicMaterial({ color: '#00e1ff', transparent: true, opacity: 0.24, wireframe: false, depthWrite: false }),
      );
      shieldBubble.position.y = 0.9;
      shieldBubble.visible = false;
      car.add(shieldBubble);
      scene.add(car);
      drivers.push({
        id: i, name: i === 0 ? 'You' : `BOT ${i}`, carIdx, car, trailMesh, shieldBubble, color: trailCol,
        x: sx, z: sz, angle: sAngle, y: groundY(sx,sz), vy: 0, pitch: 0, roll: 0, airborne: false,
        speed: 0, steer: 0, spin: 0, hp: 200, alive: true,
        shield: 0, boost: 0, boostCooldown: 0, frozen: 0,
        hasShield: false, hasRocket: false, hasChicken: false,
        chickenBlind: 0, hitCooldown: 0, trailGrace: 0, dmgStage: 0,
        charges: 0, cool: 0, item: null, trailLife: 6,
        reverseHold: 0, reverse: false, braking: false,
        kills: 0, picks: 0, cause: '', trail: [], wake: [],
        cp: 0, steamHide: 0,
        ai: i === 0 ? null : createAiMemory(i),
      });
    }
    setLoadProgress(78, 'LOADING 3D POWER-UPS...');
    await preloadPowerupModels();
    setLoadProgress(84, 'SPAWNING PICKUPS...');
    const initPickups = currentMap.def.radius > 150 ? 18 : currentMap.def.radius > 100 ? 12 : 8;
    for (let i = 0; i < initPickups; i++) spawnPickup();
    // Pre-compile every shader & GPU material while on the loading screen so newly revealed
    // campus chunks, trees, and garden flowers NEVER cause a 0.5-1s hitch while driving!
    setLoadProgress(92, 'PRE-COMPILING SHADERS...');
    await new Promise(r => requestAnimationFrame(() => r(null)));
    currentMap.group.traverse(o => { if (o.name.startsWith('tile_') || o.name === 'DirectorGarden') o.visible = true; });
    renderer.compile(scene, camera);
    currentMap.campus?.updateVisibility(drivers[0]!.x, drivers[0]!.z, 200, quality !== 'low');
    setLoadProgress(100, 'READY');
    await new Promise(r => setTimeout(r, 140));

    // Pre-race intro camera sweep (skip straight to GO on solo Test Drive)
    if (testDriveMode) {
      racePhase = 'go';
    } else {
      racePhase = 'intro';
      introIndex = 0;
      lastIntroIndex = -1;
      introTimer = 1.05;
      countdownTimer = 0;
      lastCountdownNum = -1;
    }
    setScreen('play');
    updateHUD(true); // immediately clear any stale clock/speed/alive numbers from the previous match
  }

  function applyDamageVisual(d: Driver) {
    const stage = d.hp <= 80 ? 2 : d.hp <= 140 ? 1 : 0;
    if (stage === d.dmgStage) return;
    d.dmgStage = stage;
    const darken = stage === 2 ? 0.58 : stage === 1 ? 0.78 : 1.0;
    d.car.traverse(o => {
      if (!(o instanceof THREE.Mesh) || o === d.shieldBubble) return;
      const m = o.material;
      if (m instanceof THREE.MeshPhysicalMaterial || m instanceof THREE.MeshStandardMaterial) {
        if (!o.userData['origColor']) o.userData['origColor'] = m.color.clone();
        m.color.copy(o.userData['origColor'] as THREE.Color).multiplyScalar(darken);
      }
    });
  }

  function applyOneHitImpact(d: Driver, dmg: number, shakeAmt: number) {
    if (d.hitCooldown > 0) return false;
    d.hitCooldown = 0.9; // One-hit collision law: damage + vibration happen ONCE per contact (ignores continuous wall scraping!)
    if (d.shield > 0) {
      d.shield = 0;
      d.shieldBubble.visible = false;
      if (d.id === 0) { audio.play('shield'); vfx.addShake(0.14); }
      vfx.burst(d.x, d.z, '#00e1ff', 18, false, groundY(d.x, d.z));
      return true;
    }
    d.hp = Math.max(25, d.hp - dmg);
    applyDamageVisual(d);
    if (d.id === 0) { audio.play('impact', 0.55); vfx.addShake(shakeAmt); }
    return true;
  }

  function useBoost(d: Driver | undefined) {
    if (!d || !d.alive || d.frozen > 0 || screen !== 'play' || racePhase !== 'go') return;
    if (d.boost > 0 || d.boostCooldown > 0) return;
    d.boost = 3.0;
    d.boostCooldown = BOOST_REFILL_SEC;
    if (d.id === 0) audio.play('boost');
    vfx.burst(d.x, d.z, '#ffcb3d', 12, false, groundY(d.x, d.z));
  }

  function useShield(d: Driver | undefined) {
    if (!d || !d.alive || screen !== 'play' || racePhase !== 'go') return;
    if (!d.hasShield || d.shield > 0) return;
    d.hasShield = false;
    d.shield = 1;
    d.shieldBubble.visible = true;
    if (d.id === 0) audio.play('shield');
    vfx.burst(d.x, d.z, '#00e1ff', 14, false, groundY(d.x, d.z));
  }

  function useChicken(d: Driver | undefined) {
    if (!d || !d.alive || screen !== 'play' || racePhase !== 'go') return;
    if (!d.hasChicken) return;
    d.hasChicken = false;
    const tx = d.x - 2.8 * Math.cos(d.angle), tz = d.z - 2.8 * Math.sin(d.angle);
    const mesh = createPowerupInstance('Chicken', true);
    mesh.position.set(tx, groundY(tx, tz) + 0.72, tz);
    mesh.scale.setScalar(0.95);
    scene.add(mesh);
    traps.push({ x: tx, z: tz, owner: d.id, mesh });
    if (d.id === 0) audio.play('frost');
    vfx.burst(tx, tz, '#ffbe3d', 12, false, groundY(tx, tz));
  }

  function useRocket(d: Driver | undefined) {
    if (!d || !d.alive || screen !== 'play' || racePhase !== 'go') return;
    if (!d.hasRocket) return;
    d.hasRocket = false;
    // Find nearest alive enemy strictly within ROCKET_RANGE (~52 m)
    let target: Driver | null = null;
    let bestD = ROCKET_RANGE;
    for (const o of drivers) {
      if (o.id === d.id || !o.alive) continue;
      const dist = Math.hypot(o.x - d.x, o.z - d.z);
      if (dist < bestD) { bestD = dist; target = o; }
    }
    const sx = d.x + Math.cos(d.angle) * 2.4;
    const sz = d.z + Math.sin(d.angle) * 2.4;
    const sy = groundY(sx, sz) + 1.25;
    const mesh = createPowerupInstance('Rocket', true);
    mesh.position.set(sx, sy, sz);
    scene.add(mesh);
    const launchSpd = target ? 30 : 32;
    rockets.push({
      owner: d.id,
      targetId: target ? target.id : null,
      x: sx, y: sy, z: sz,
      vx: Math.cos(d.angle) * launchSpd,
      vy: target ? 2.5 : 6.2, // straight unguided rocket arcs up then falls under gravity into the ground
      vz: Math.sin(d.angle) * launchSpd,
      age: 0,
      wobblePhase: Math.random() * Math.PI * 2,
      mesh,
    });
    if (d.id === 0) audio.play('boost');
    vfx.burst(sx, sz, '#ff6838', 10, false, groundY(sx, sz));
  }

  const keys = new Set<string>();
  let touchSteer = 0; // smooth analog ramp for mobile steering (prevents twitchy snap wobble)
  const menuBtns = () => Array.from(document.querySelectorAll<HTMLButtonElement>('#scr-menu .ie-menu-nav .gbtn'));
  let menuIdx = 0;
  const setMenuFocus = (idx: number) => {
    const btns = menuBtns();
    if (!btns.length) return;
    menuIdx = (idx + btns.length) % btns.length;
    btns.forEach((b, i) => b.classList.toggle('selected', i === menuIdx));
  };

  const isReviewOpen = () => !document.getElementById('scr-review')?.classList.contains('hidden');
  const isTypingInInput = () => {
    const tag = document.activeElement?.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA';
  };

  addEventListener('keydown', e => {
    const k = e.key.toLowerCase();
    // Keep all menu/game shortcuts disabled while typing inside the Review modal or Room inputs (Escape closes it)
    if (isReviewOpen()) {
      if (k === 'escape') {
        audio.play('transition');
        document.getElementById('scr-review')?.classList.add('hidden');
      }
      return;
    }
    if (isTypingInInput()) return;
    if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' ', 'shift'].includes(k)) e.preventDefault();
    keys.add(k);
    if (screen === 'menu') {
      if (k === 'arrowdown' || k === 's') { audio.unlock(); setMenuFocus(menuIdx + 1); audio.play('menu_move'); }
      else if (k === 'arrowup' || k === 'w') { audio.unlock(); setMenuFocus(menuIdx - 1); audio.play('menu_move'); }
      else if (k === 'arrowright' || k === 'd') { audio.unlock(); setMode(1); }
      else if (k === 'arrowleft' || k === 'a') { audio.unlock(); setMode(-1); }
      else if (k === 'enter') { audio.unlock(); menuBtns()[menuIdx]?.click(); }
    } else if (screen === 'maps') {
      if (k === 'escape') { audio.play('transition'); setScreen('menu'); }
      else if (k === 'arrowright' || k === 'd') { selectedMap = (selectedMap + 1) % MAP_DEFS.length; audio.play('menu_move'); renderMapCards(); }
      else if (k === 'arrowleft' || k === 'a') { selectedMap = (selectedMap + MAP_DEFS.length - 1) % MAP_DEFS.length; audio.play('menu_move'); renderMapCards(); }
      else if (k === 'enter') { audio.play('confirm'); setScreen('mode'); }
    } else if (screen === 'mode') {
      if (k === 'escape') { audio.play('transition'); setScreen('maps'); }
      else if (k === 'enter') { audio.play('confirm'); setScreen('play_car'); }
    } else if (screen === 'play_car') {
      if (k === 'escape') { audio.play('transition'); setScreen('mode'); }
      else if (k === 'enter') { void startMatch(false); }
    } else if (screen === 'play') {
      if (racePhase === 'go') {
        if (k === ' ') useChicken(drivers[0]);
        if (k === 'shift') useBoost(drivers[0]);
        if (k === 'f') useShield(drivers[0]);
        if (k === 'e') useRocket(drivers[0]);
      }
      if (k === 'p' || k === 'escape') { pausedFrom = 'play'; setScreen('pause'); }
    } else if (screen === 'pause' && (k === 'p' || k === 'escape')) {
      setScreen(pausedFrom === 'menu' ? 'menu' : 'play');
    }
  });
  addEventListener('keyup', e => keys.delete(e.key.toLowerCase()));

  // Clean dedicated mobile module (zero CSS body/html rotation hacks!)
  const mobile = initMobile({
    onUnlockAudio: () => audio.unlock(),
    onChicken: () => useChicken(drivers[0]),
    onShield: () => useShield(drivers[0]),
    onRocket: () => useRocket(drivers[0]),
    onBoost: () => useBoost(drivers[0]),
    onResize: () => resize(),
  });
  const isTouchDevice = mobile.isTouch;
  const touchIn = mobile.input;
  const lockLandscape = () => mobile.requestLandscape();
  if (isTouchDevice) {
    quality = 'low';
    world.setQuality('low');
    const qBtn = document.getElementById('btn-quality');
    if (qBtn) qBtn.textContent = 'QUALITY: LOW';
    renderer.setPixelRatio(Math.min(devicePixelRatio, 1.0));
  }

  function stepSim(dt: number) {
    if (!drivers.length || !currentMap) return;
    matchTime += dt;
    phase = Math.min(3, Math.floor(matchTime / stepTime));
    const weather = clamp((matchTime / stepTime - 1) / 2);
    const map = currentMap!;
    const r = map.def.radius;
    const mapGrip = map.def.gripMul;

    for (const d of drivers) {
      if (!d.alive) continue;
      d.boost = Math.max(0, d.boost - dt);
      d.boostCooldown = Math.max(0, d.boostCooldown - dt);
      d.hitCooldown = Math.max(0, d.hitCooldown - dt);
      d.trailGrace = Math.max(0, d.trailGrace - dt);
      d.chickenBlind = Math.max(0, d.chickenBlind - dt);
      d.frozen = Math.max(0, d.frozen - dt);
      d.cool = Math.max(0, d.cool - dt);
      d.steamHide = Math.max(0, d.steamHide - dt);
      d.shieldBubble.visible = d.shield > 0;
      if (d.hp < 100 && Math.random() < dt * 7) {
        // Dark smoke puff from damaged hood when low HP
        vfx.spawnWheelSpray(d.x + Math.cos(d.angle) * 1.4, d.z + Math.sin(d.angle) * 1.4, d.angle, 4, 0, false, groundY(d.x, d.z) + 0.55);
      }
      if (d.id === 0) {
        document.getElementById('chicken-overlay')?.classList.toggle('hidden', d.chickenBlind <= 0);
      }
      while (d.trail.length && matchTime - d.trail[0]!.time > d.trailLife) d.trail.shift();

      if (d.isRemote) {
        d.y = groundY(d.x, d.z);
        d.spin += d.speed * dt * 1.4;
        const last = d.trail[d.trail.length - 1];
        if (!last || Math.hypot(d.x - last.x, d.z - last.z) >= 0.85) {
          d.trail.push({ x: d.x, z: d.z, time: matchTime });
        }
        continue;
      }

      let turn = 0, gas = 0;
      if (d.id === 0) {
        const keyTurn = ((keys.has('d') || keys.has('arrowright')) ? 1 : 0) - ((keys.has('a') || keys.has('arrowleft')) ? 1 : 0);
        const touchTarget = (touchIn.right ? 1 : 0) - (touchIn.left ? 1 : 0);
        // Smooth analog ramp for touch steering so mobile taps carve smoothly instead of shaking
        const steerRate = touchTarget !== 0 ? 7.5 : 11.0;
        touchSteer += (touchTarget - touchSteer) * Math.min(1, dt * steerRate);
        if (Math.abs(touchSteer) < 0.01 && touchTarget === 0) touchSteer = 0;
        turn = keyTurn !== 0 ? keyTurn : touchSteer;
        const gasActive = keys.has('w') || keys.has('arrowup') || touchIn.gas || touchIn.autoGas;
        const brkActive = keys.has('s') || keys.has('arrowdown') || touchIn.back;
        gas = (gasActive && !brkActive ? 1 : 0) - (brkActive ? 1 : 0);
      } else if (d.ai) {
        const dec = computeAiDecision(
          d, d.ai, dt, matchTime, drivers, pickups, traps,
          map.landmarks, map.icePatches, r, aiCampusBounds,
        );
        // If AI hit a Chicken Bucket, briefly swerve wildly (blinded!)
        if (d.chickenBlind > 0) {
          turn = Math.sin(matchTime * 9 + d.id * 2.1) * 0.9;
          gas = 0.7;
        } else {
          turn = dec.turn;
          gas = dec.gas;
        }
        if (d.hasShield && d.shield <= 0 && d.hp < 150) useShield(d);
        if (d.hasRocket && Math.random() < dt * 0.45) useRocket(d);
        if (d.hasChicken && dec.useFrost) useChicken(d);
        if (dec.useBoost) useBoost(d);
      }

      if (d.frozen > 0) { d.speed = 0; d.braking = false; continue; }

      const ice = map.icePatches.some(ip => Math.hypot(d.x - ip.x, d.z - ip.z) < ip.r);
      const spec = VEHICLE_DEFS[d.carIdx % VEHICLE_DEFS.length]!;
      const heading = d.angle, momentum = d.speed;
      const gripLimit = (ice ? 9 : 20) * mapGrip;
      const steering = Math.min(1, Math.atan(2.65 * gripLimit / Math.max(1, d.speed ** 2)) / spec.lock);
      const out = simStepDriverWasm(
        dt, d.x, d.z, d.angle, d.speed, d.steer, d.spin, d.reverseHold, d.hp,
        turn * (0.26 + 0.74 * steering), gas, spec.speed, spec.lock, d.boost > 0, weather, ice, mapGrip, r,
      );
      const startX = d.x, startZ = d.z;
      d.x = out[0]!; d.z = out[1]!; d.angle = out[2]!; d.speed = out[3]!;
      // Do NOT take d.hp from out[7] (WASM subtracts -5 HP every frame on wall contact, bypassing hitCooldown!)
      d.steer = out[4]!; d.spin = out[5]!; d.reverseHold = out[6]!;
      if (d.airborne) {
        d.angle = heading;
        d.speed = momentum * Math.exp(-0.025 * dt);
        d.x = startX + Math.cos(heading) * d.speed * dt;
        d.z = startZ + Math.sin(heading) * d.speed * dt;
      }
      d.reverse = out[8]! > 0.5; d.braking = out[9]! > 0.5;
      // Refresh cooldown while actively scraping a wall/obstacle so holding against a wall NEVER deals repeated damage!
      let hitThisFrame = out[10]! > 0.5;
      if (out[10]! > 0.5) applyOneHitImpact(d, 4, 0.14);
      if (map.campus) {
        // Subdivide boosted motion so the centre never crosses a thin fence in one step.
        const dx = d.x - startX, dz = d.z - startZ;
        const steps = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 1.2));
        d.x = startX; d.z = startZ;
        let contact = false;
        for (let i = 0; i < steps; i++) {
          d.x += dx / steps; d.z += dz / steps;
          if (map.campus.push(d, 1.65)) contact = true;
        }
        if (contact) {
          hitThisFrame = true;
          d.speed *= 0.62;
          applyOneHitImpact(d, 3, 0.11);
        }
      } else {
        for (const l of map.landmarks) {
          const dx = d.x - l.x, dz = d.z - l.z, dd = Math.hypot(dx, dz), minD = l.r + 1.65;
          if (dd < minD && dd > 0.001) {
            hitThisFrame = true;
            d.x = l.x + dx / dd * minD; d.z = l.z + dz / dd * minD;
            d.speed *= 0.60;
            applyOneHitImpact(d, 3, 0.12);
          }
        }
      }
      if (hitThisFrame) d.hitCooldown = 0.9;

      if (map.campus) {
        const impact = suspension(d, dt, groundY);
        if (impact > 2.5 && d.id === 0) {
          vfx.addShake(Math.min(.28,impact*.035));
          audio.play('impact', Math.min(.75,impact*.08));
        }
      }
      // Hot spring steam: hides cars for a moment while inside the pool zone and melts trails
      if (map.steam.length) {
        const inSteam = map.steam.some(s => Math.hypot(d.x - s.x, d.z - s.z) < s.r);
        if (inSteam) {
          if (d.steamHide <= 0.05) vfx.burst(d.x, d.z, '#d6fbff', 14, false);
          d.steamHide = 0.9;
        }
      }

      // Numbered torii checkpoints: pass through the next gate opening in sequence
      if (map.checkpoints.length) {
        const next = map.checkpoints[d.cp % map.checkpoints.length]!;
        const dx = d.x - next.x, dz = d.z - next.z;
        const along = dx * Math.cos(next.angle) + dz * Math.sin(next.angle);
        const side = -dx * Math.sin(next.angle) + dz * Math.cos(next.angle);
        if (Math.abs(along) < 4.4 && Math.abs(side) < next.r) {
          d.cp++;
          vfx.burst(next.x, next.z, '#ffd27a', 22, false);
          if (d.id === 0) audio.play('pickup');
        }
      }

      for (let i = pickups.length - 1; i >= 0; i--) {
        const p = pickups[i]!;
        if (Math.hypot(d.x - p.x, d.z - p.z) > 2.4) continue;
        // Strictly max 1 of each power-up at a time
        if (p.kind === 'Shield') { if (d.hasShield || d.shield > 0) continue; d.hasShield = true; }
        else if (p.kind === 'Rocket') { if (d.hasRocket) continue; d.hasRocket = true; }
        else { if (d.hasChicken) continue; d.hasChicken = true; }
        d.picks++;
        if (d.id === 0) audio.play(p.kind === 'Shield' ? 'shield' : 'pickup');
        vfx.burst(p.x, p.z, p.kind === 'Shield' ? '#00d8ff' : p.kind === 'Rocket' ? '#ff5a26' : '#ffbe3d', 12, false, groundY(p.x, p.z));
        scene.remove(p.mesh); pickups.splice(i, 1); spawnPickup();
      }

      for (let i = traps.length - 1; i >= 0; i--) {
        const tr = traps[i]!;
        if (!d.airborne && tr.owner !== d.id && Math.hypot(d.x - tr.x, d.z - tr.z) < 2.2) {
          scene.remove(tr.mesh); traps.splice(i, 1);
          // Shield blocks the Chicken Bucket trap completely and breaks!
          if (d.shield > 0) {
            d.shield = 0;
            d.shieldBubble.visible = false;
            if (d.id === 0) { audio.play('shield'); vfx.addShake(0.14); }
            vfx.burst(d.x, d.z, '#00e1ff', 18, false, groundY(d.x, d.z));
          } else {
            d.chickenBlind = CHICKEN_BLIND_SEC;
            if (d.id === 0) { audio.play('impact', 0.7); vfx.addShake(0.16); }
            vfx.burst(d.x, d.z, '#ffbe3d', 18, false, groundY(d.x, d.z));
          }
        }
      }

      const last = d.wake[d.wake.length - 1] ?? d.trail[d.trail.length - 1];
      if (!last || Math.hypot(last.x - d.x, last.z - d.z) > 0.45) d.wake.push({ x: d.x, z: d.z, time: matchTime });
      while (d.wake.length) {
        const w = d.wake[0]!;
        if (Math.hypot(w.x - d.x, w.z - d.z) < 1.69) break;
        const node = d.wake.shift()!, prior = d.trail[d.trail.length - 1];
        node.v = prior ? (prior.v ?? 0) + Math.hypot(node.x - prior.x, node.z - prior.z) / 11 : 0;
        d.trail.push(node);
      }
      if (d.hp <= 0) { d.alive = false; d.cause = 'Hull destroyed'; d.trail.length = 0; }
    }

    // Steam pools melt any trail (and in-progress wake) that crosses them
    if (map.steam.length) {
      const active = map.steam.filter(s => drivers.some(d => d.alive && Math.hypot(d.x - s.x, d.z - s.z) < s.r + 32));
      if (active.length) {
        const inSteamZone = (p: TrailNode) => active.some(s => Math.hypot(p.x - s.x, p.z - s.z) < s.r);
        for (const d of drivers) {
          for (let i = d.trail.length - 1; i >= 0; i--) if (inSteamZone(d.trail[i]!)) d.trail.splice(i, 1);
          for (let i = d.wake.length - 1; i >= 0; i--) if (inSteamZone(d.wake[i]!)) d.wake.splice(i, 1);
        }
      }
    }

    for (let i = 0; i < drivers.length; i++) {
      const a = drivers[i]!;
      if (!a.alive) continue;
      for (let j = i + 1; j < drivers.length; j++) {
        const b = drivers[j]!;
        if (!b.alive) continue;
        const gap = Math.hypot(a.x - b.x, a.z - b.z);
        if (gap < 3.0 && Math.abs(a.y-b.y)<1.5) {
          // One-hit collision law: shove apart cleanly, damage + shake only ONCE per cooldown
          applyOneHitImpact(a, 8, 0.16);
          applyOneHitImpact(b, 8, 0.16);
          const nx = (b.x - a.x) / Math.max(gap, 0.01), nz = (b.z - a.z) / Math.max(gap, 0.01);
          a.x -= nx * 0.9; a.z -= nz * 0.9; b.x += nx * 0.9; b.z += nz * 0.9;
          map.campus?.push(a, 1.65);
          map.campus?.push(b, 1.65);
          vfx.burst((a.x + b.x) * 0.5, (a.z + b.z) * 0.5, '#ff6838', 16, false, groundY((a.x + b.x) * 0.5, (a.z + b.z) * 0.5));
        }
      }
      for (const owner of drivers) {
        if (owner === a || !owner.alive || owner.trail.length === 0) continue;
        if (a.trailGrace > 0) continue; // brief grace window so crossing the same trail line after Shield breaks never double-hits!
        if (a.y-groundY(a.x,a.z)<1.1 && checkTrailHitWasm(a.x, a.z, 1.5, owner.trail)) {
          if (a.shield > 0) {
            a.shield = 0;
            a.trailGrace = 0.7; // lets your car cleanly cross through this 1 trail line!
            a.shieldBubble.visible = false;
            if (a.id === 0) { audio.play('shield'); vfx.addShake(0.14); }
            vfx.burst(a.x, a.z, '#00e1ff', 18, false, groundY(a.x, a.z));
            break;
          }
          vfx.burst(a.x, a.z, a.color, 34, true, groundY(a.x, a.z)); audio.play('elim');
          a.alive = false; a.killerId = owner.id; a.cause = `Hit ${owner.name} trail`; a.trail.length = 0; owner.kills++;
          if (a.id === 0) {
            spectateId = owner.id;
            const sb = document.getElementById('spectate-bar');
            const sl = document.getElementById('spectate-label');
            if (sl) sl.textContent = `SPECTATING ${owner.name.toUpperCase()}`;
            if (sb) sb.classList.remove('hidden');
            if (isRoomMatch) room.sendElim(owner.id, a.cause);
          }
          break;
        }
      }
    }

    // ---- Mini Rocket projectiles (wobbly homing within ~52 m, else straight gravity arc blasting ground) ----
    for (let i = rockets.length - 1; i >= 0; i--) {
      const rk = rockets[i]!;
      rk.age += dt;
      const target = rk.targetId !== null ? drivers.find(d => d.id === rk.targetId && d.alive) : undefined;
      if (target && rk.age < 3.4) {
        // Homing with wild "gibberish" arcade wobble curve
        const dx = target.x - rk.x, dz = target.z - rk.z;
        const dy = (groundY(target.x, target.z) + 1.0) - rk.y;
        const dist = Math.hypot(dx, dy, dz) || 1;
        const wob = Math.sin(rk.age * 16 + rk.wobblePhase) * 9.5;
        const nx = dx / dist, nz = dz / dist;
        const px = -nz, pz = nx;
        const spd = 34;
        const aimVx = nx * spd + px * wob;
        const aimVy = (dy / dist) * spd + Math.cos(rk.age * 13 + rk.wobblePhase) * 3.2;
        const aimVz = nz * spd + pz * wob;
        const k = Math.min(1, dt * 7.5);
        rk.vx += (aimVx - rk.vx) * k;
        rk.vy += (aimVy - rk.vy) * k;
        rk.vz += (aimVz - rk.vz) * k;
      } else {
        // No target in range: shoot straight, lose velocity under gravity, and blast into the ground
        rk.vy -= 18.5 * dt;
        rk.vx *= Math.exp(-0.28 * dt);
        rk.vz *= Math.exp(-0.28 * dt);
      }
      rk.x += rk.vx * dt;
      rk.y += rk.vy * dt;
      rk.z += rk.vz * dt;
      rk.mesh.position.set(rk.x, rk.y, rk.z);
      rk.mesh.lookAt(rk.x + rk.vx, rk.y + rk.vy, rk.z + rk.vz);
      if (Math.random() < dt * 26) {
        vfx.spawnWheelSpray(rk.x, rk.z, Math.atan2(rk.vz, rk.vx), 12, 0, true, rk.y - 0.15);
      }

      // Hit any enemy car (100 DMG or breaks Shield!)
      let exploded = false;
      for (const victim of drivers) {
        if (victim.id === rk.owner || !victim.alive) continue;
        if (Math.hypot(victim.x - rk.x, victim.z - rk.z) < 2.8 && Math.abs(victim.y + 0.9 - rk.y) < 2.6) {
          exploded = true;
          vfx.burst(rk.x, rk.z, '#ff6838', 28, true, groundY(rk.x, rk.z));
          audio.play('elim');
          if (victim.shield > 0) {
            victim.shield = 0;
            victim.shieldBubble.visible = false;
            if (victim.id === 0) { audio.play('shield'); vfx.addShake(0.18); }
            vfx.burst(victim.x, victim.z, '#00e1ff', 18, false, groundY(victim.x, victim.z));
          } else {
            victim.hp = Math.max(0, victim.hp - 100);
            applyDamageVisual(victim);
            if (victim.id === 0) vfx.addShake(0.28);
            if (victim.hp <= 0) {
              victim.alive = false;
              const shooter = drivers.find(o => o.id === rk.owner);
              victim.cause = `Blasted by ${shooter?.name ?? 'rocket'}`;
              victim.trail.length = 0;
              if (shooter) shooter.kills++;
            }
          }
          break;
        }
      }
      // Blast on ground impact or timeout
      if (!exploded && (rk.y <= groundY(rk.x, rk.z) + 0.25 || rk.age > 4.2)) {
        exploded = true;
        vfx.burst(rk.x, rk.z, '#ff7b2e', 24, true, groundY(rk.x, rk.z));
        if (Math.hypot(rk.x - (drivers[0]?.x ?? 0), rk.z - (drivers[0]?.z ?? 0)) < 25) {
          audio.play('impact', 0.8);
          vfx.addShake(0.16);
        }
      }
      if (exploded) {
        scene.remove(rk.mesh);
        rockets.splice(i, 1);
      }
    }

    const aliveList = drivers.filter(d => d.alive);
    if (!testDriveMode && aliveList.length <= 1) {
      spectateId = null;
      document.getElementById('spectate-bar')?.classList.add('hidden');
      const win = drivers[0]!.alive;
      audio.updateEngine(0, false, false);
      audio.play(win ? 'win' : 'lose');
      $('end-title').textContent = win ? 'VICTORY' : `${aliveList[0]?.name.toUpperCase() ?? 'MATCH'} WINS`;
      $('end-sub').textContent = win ? 'Last driver standing!' : drivers[0]!.cause;
      $('end-stats').textContent = `Eliminations: ${drivers[0]!.kills}  •  Pickups: ${drivers[0]!.picks}  •  Time: ${formatTime(matchTime)}`;
      setScreen('end');
    }
  }

  const cpWrap = document.getElementById('ih-cp-wrap');
  const hpSegsEl = $('hp-segs');
  hpSegsEl.innerHTML = '<i></i>'.repeat(20);
  const speedoWrap = document.getElementById('speedo-wrap');
  const mmCanvas = $<HTMLCanvasElement>('minimap');
  const mmWrap = $('minimap-wrap');
  const mmCtx = mmCanvas.getContext('2d')!;
  let hudTimer = 0, lastHp = 200, lastKills = 0, toastTimer = 0, dmgTimer = 0;
  function updateHUD(force = false) {
    if (!force && hudTimer < 0.066) return;
    hudTimer = 0;
    const me = drivers[0];
    if (!me || !currentMap) return;
    if (me.hp < lastHp && me.hp > 0) { dmgTimer = 0.35; }
    lastHp = me.hp;
    if (dmgTimer > 0) {
      dmgTimer = Math.max(0, dmgTimer - 0.066);
      $('dmg-flash').style.opacity = String((dmgTimer / 0.35) * 0.65);
    } else {
      $('dmg-flash').style.opacity = '0';
    }
    if (me.kills > lastKills) {
      lastKills = me.kills;
      toastTimer = 2.0;
      $('hud-toast').textContent = `ELIMINATION #${me.kills}`;
      $('hud-toast').classList.remove('hidden');
    }
    if (toastTimer > 0) {
      toastTimer = Math.max(0, toastTimer - 0.066);
      if (toastTimer <= 0) $('hud-toast').classList.add('hidden');
    }
    $('s-alive').textContent = `${drivers.filter(d => d.alive).length}/${drivers.length}`;
    $('s-elims').textContent = String(me.kills);
    $('s-time').textContent = formatTime(matchTime);
    $('s-weather').textContent = `${PHASES[phase]!.toUpperCase()} ${phase + 1}/4`;
    $('s-car-tag').textContent = (VEHICLE_DEFS[selectedCar]?.name ?? 'RAVEN GT').toUpperCase();
    $('s-hp').textContent = String(me.hp);
    const litSegs = Math.round((me.hp / 200) * 20);
    Array.from(hpSegsEl.children).forEach((el, i) => el.classList.toggle('on', i < litSegs));
    document.querySelector('.ih-hull')?.classList.toggle('low-hull', me.hp > 0 && me.hp <= 60);

    const kmh = Math.round(Math.abs(me.speed) * 9);
    const pct = Math.min(1, kmh / 260) * 100;
    $('s-spd').textContent = String(kmh);
    $('spd-arc').setAttribute('stroke-dasharray', `${pct} 100`);
    $('spd-arc').setAttribute('stroke', me.boost > 0 ? '#FF5A1F' : '#5FE3FF');
    $('s-gear').textContent = `${me.reverse ? 'R' : me.braking ? 'B' : 'D'} · KM/H`;
    speedoWrap?.classList.toggle('boosting', me.boost > 0 || kmh > 145);

    $('s-trail').textContent = `${me.trailLife}s`;
    $('s-shield').textContent = me.shield > 0 ? 'ACTIVE' : me.hasShield ? 'READY' : 'EMPTY';
    $('s-frost').textContent = me.hasChicken ? '1' : '—';
    $('s-boost').textContent = me.boost > 0 ? `${me.boost.toFixed(1)}s` : me.boostCooldown > 0 ? `${Math.ceil(me.boostCooldown)}s` : 'READY';
    const shBtnLbl = document.getElementById('s-shield-btn');
    const rkBtnLbl = document.getElementById('s-rocket');
    if (shBtnLbl) shBtnLbl.textContent = me.shield > 0 ? 'ON' : me.hasShield ? '1' : '—';
    if (rkBtnLbl) rkBtnLbl.textContent = me.hasRocket ? '1' : '—';
    $('ab-frost').classList.toggle('spent', !me.hasChicken);
    $('ab-boost').classList.toggle('spent', me.boostCooldown > 0 && me.boost <= 0);
    document.getElementById('ab-shield')?.classList.toggle('spent', !me.hasShield && me.shield <= 0);
    document.getElementById('ab-rocket')?.classList.toggle('spent', !me.hasRocket);
    mobile.syncPowers(me.hasChicken, me.hasShield, me.shield > 0, me.hasRocket, me.boostCooldown, me.boost);
    $('ab-boost').classList.toggle('ready', !!me.item && me.boost <= 0);
    const totalCp = currentMap.checkpoints.length;
    if (cpWrap) cpWrap.style.display = totalCp ? '' : 'none';
    $('s-cp').textContent = `${me.cp}/${totalCp}`;

    let warn = false;
    for (const o of drivers) {
      if (o.id === 0 || !o.alive || o.trail.length === 0) continue;
      if (checkTrailHitWasm(me.x, me.z, 7.5, o.trail)) { warn = true; break; }
    }
    $('warn').style.display = warn ? 'block' : 'none';

    const camp = currentMap.campus;
    mmWrap.classList.toggle('campus-shape', !!camp);
    if (camp) {
      const W = 248, H = 130;
      if (mmCanvas.width !== W || mmCanvas.height !== H) { mmCanvas.width = W; mmCanvas.height = H; }
      mmCtx.clearRect(0, 0, W, H);
      // Compute campus bounding box so the ENTIRE real campus fits cleanly
      let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
      for (const [bx, bz] of camp.boundary) {
        if (bx < minX) minX = bx; if (bx > maxX) maxX = bx;
        if (bz < minZ) minZ = bz; if (bz > maxZ) maxZ = bz;
      }
      const pad = 10;
      const sc = Math.min((W - pad * 2) / Math.max(1, maxX - minX), (H - pad * 2) / Math.max(1, maxZ - minZ));
      const ox = (W - (maxX - minX) * sc) * 0.5 - minX * sc;
      const oz = (H - (maxZ - minZ) * sc) * 0.5 - minZ * sc;
      const mx = (x: number) => ox + x * sc;
      const mz = (z: number) => oz + z * sc;

      // Exact boundary polygon
      mmCtx.beginPath();
      camp.boundary.forEach(([x, z], i) => (i ? mmCtx.lineTo(mx(x), mz(z)) : mmCtx.moveTo(mx(x), mz(z))));
      mmCtx.closePath();
      mmCtx.fillStyle = 'rgba(24, 38, 62, 0.85)';
      mmCtx.fill();
      mmCtx.strokeStyle = 'rgba(95, 227, 255, 0.55)';
      mmCtx.lineWidth = 1.4;
      mmCtx.stroke();

      // Sports fields (greens)
      mmCtx.fillStyle = 'rgba(56, 148, 92, 0.42)';
      for (const poly of camp.greens) {
        mmCtx.beginPath();
        poly.forEach(([x, z], i) => (i ? mmCtx.lineTo(mx(x), mz(z)) : mmCtx.moveTo(mx(x), mz(z))));
        mmCtx.closePath();
        mmCtx.fill();
      }

      // Real campus road network
      mmCtx.lineCap = mmCtx.lineJoin = 'round';
      for (const r of camp.roads) {
        mmCtx.strokeStyle = r.width >= 8 ? 'rgba(205, 220, 240, 0.55)' : 'rgba(155, 175, 200, 0.32)';
        mmCtx.lineWidth = Math.max(1, r.width * sc * 0.9);
        mmCtx.beginPath();
        r.pts.forEach(([x, z], i) => (i ? mmCtx.lineTo(mx(x), mz(z)) : mmCtx.moveTo(mx(x), mz(z))));
        mmCtx.stroke();
      }

      // Building footprints
      mmCtx.fillStyle = 'rgba(255, 198, 120, 0.35)';
      for (const b of camp.blocks) {
        if (b.hw * 2 < 5 && b.hd * 2 < 5) continue; // skip tiny parked cars
        mmCtx.save();
        mmCtx.translate(mx(b.x), mz(b.z));
        mmCtx.rotate(-b.a);
        mmCtx.fillRect(-b.hw * sc, -b.hd * sc, b.hw * 2 * sc, b.hd * 2 * sc);
        mmCtx.restore();
      }

      // Trails & cars
      for (const d of drivers) {
        if (!d.alive) continue;
        if (d.trail.length > 1) {
          mmCtx.strokeStyle = d.color; mmCtx.lineWidth = 2; mmCtx.beginPath();
          d.trail.forEach((p, i) => (i ? mmCtx.lineTo(mx(p.x), mz(p.z)) : mmCtx.moveTo(mx(p.x), mz(p.z))));
          mmCtx.stroke();
        }
        const px = mx(d.x), pz = mz(d.z);
        if (d.id === 0) {
          mmCtx.save(); mmCtx.translate(px, pz); mmCtx.rotate(d.angle);
          mmCtx.fillStyle = '#63d8ff'; mmCtx.strokeStyle = '#fff'; mmCtx.lineWidth = 1.1;
          mmCtx.beginPath(); mmCtx.moveTo(5.8, 0); mmCtx.lineTo(-4, 3.6); mmCtx.lineTo(-2, 0); mmCtx.lineTo(-4, -3.6); mmCtx.closePath();
          mmCtx.fill(); mmCtx.stroke(); mmCtx.restore();
        } else {
          mmCtx.fillStyle = d.color; mmCtx.strokeStyle = '#070d1b'; mmCtx.lineWidth = 1;
          mmCtx.beginPath(); mmCtx.arc(px, pz, 3.1, 0, Math.PI * 2); mmCtx.fill(); mmCtx.stroke();
        }
      }
      return;
    }

    if (mmCanvas.width !== 148 || mmCanvas.height !== 148) { mmCanvas.width = 148; mmCanvas.height = 148; }
    mmCtx.clearRect(0, 0, 148, 148);
    const cx = 74, cy = 74, sc = 64 / currentMap.def.radius;
    // Subtle dark radar rings & crosshair grid
    mmCtx.strokeStyle = 'rgba(130, 190, 235, 0.16)'; mmCtx.lineWidth = 1;
    for (const rr of [22, 44, 64]) { mmCtx.beginPath(); mmCtx.arc(cx, cy, rr, 0, Math.PI * 2); mmCtx.stroke(); }
    mmCtx.beginPath(); mmCtx.moveTo(cx, 10); mmCtx.lineTo(cx, 138); mmCtx.moveTo(10, cy); mmCtx.lineTo(138, cy); mmCtx.stroke();
    // Crisp metallic compass ticks
    mmCtx.strokeStyle = 'rgba(201, 168, 117, 0.52)'; mmCtx.lineWidth = 1.6;
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2;
      mmCtx.beginPath();
      mmCtx.moveTo(cx + Math.cos(a) * 60, cy + Math.sin(a) * 60);
      mmCtx.lineTo(cx + Math.cos(a) * 68, cy + Math.sin(a) * 68);
      mmCtx.stroke();
    }
    for (const s of currentMap.steam) {
      mmCtx.fillStyle = 'rgba(95,230,220,0.38)';
      mmCtx.beginPath(); mmCtx.arc(cx + s.x * sc, cy + s.z * sc, s.r * sc, 0, Math.PI * 2); mmCtx.fill();
    }
    for (const c of currentMap.checkpoints) {
      const isNext = c.index === me.cp % currentMap.checkpoints.length;
      mmCtx.fillStyle = isNext ? '#ffd24a' : '#e1493c';
      mmCtx.beginPath(); mmCtx.arc(cx + c.x * sc, cy + c.z * sc, isNext ? 4.2 : 2.6, 0, Math.PI * 2); mmCtx.fill();
    }
    for (const d of drivers) {
      if (!d.alive) continue;
      if (d.trail.length > 1) {
        mmCtx.strokeStyle = d.color; mmCtx.lineWidth = 2.4; mmCtx.beginPath();
        d.trail.forEach((p, i) => { const mx = cx + p.x * sc, mz = cy + p.z * sc; i ? mmCtx.lineTo(mx, mz) : mmCtx.moveTo(mx, mz); });
        mmCtx.stroke();
      }
      const px = cx + d.x * sc, pz = cy + d.z * sc;
      if (d.id === 0) {
        mmCtx.save();
        mmCtx.translate(px, pz);
        mmCtx.rotate(d.angle);
        mmCtx.fillStyle = '#63d8ff';
        mmCtx.strokeStyle = '#ffffff';
        mmCtx.lineWidth = 1.2;
        mmCtx.beginPath();
        mmCtx.moveTo(6.5, 0);
        mmCtx.lineTo(-4.5, 4.2);
        mmCtx.lineTo(-2.2, 0);
        mmCtx.lineTo(-4.5, -4.2);
        mmCtx.closePath();
        mmCtx.fill();
        mmCtx.stroke();
        mmCtx.restore();
      } else {
        mmCtx.fillStyle = d.color;
        mmCtx.strokeStyle = '#070d1b';
        mmCtx.lineWidth = 1.2;
        mmCtx.beginPath(); mmCtx.arc(px, pz, 4, 0, Math.PI * 2); mmCtx.fill(); mmCtx.stroke();
      }
    }
  }

  // Main menu buttons: PLAY -> maps -> mode -> play_car -> loading -> race, ROOMS -> room, GARAGE -> cars, SETTINGS -> pause
  $('btn-play-now').onclick = () => { audio.unlock(); void lockLandscape(); audio.play('confirm'); setScreen('maps'); };
  document.getElementById('btn-multi')?.addEventListener('click', () => {
    audio.unlock(); void lockLandscape(); audio.play('confirm');
    document.getElementById('room-entry')?.classList.remove('hidden');
    document.getElementById('room-lobby')?.classList.add('hidden');
    setScreen('room');
  });
  document.getElementById('btn-room-back')?.addEventListener('click', () => {
    room.close();
    audio.play('transition');
    setScreen('menu');
  });
  document.getElementById('btn-spec-menu')?.addEventListener('click', () => {
    room.close();
    spectateId = null;
    document.getElementById('spectate-bar')?.classList.add('hidden');
    setScreen('menu');
  });

  const renderRoomLobby = (lobby: RoomLobby) => {
    document.getElementById('room-entry')?.classList.add('hidden');
    document.getElementById('room-lobby')?.classList.remove('hidden');
    const isHost = lobby.hostId === room.you;
    const codeTop = document.getElementById('room-code-top');
    const codeBig = document.getElementById('room-code-big');
    if (codeTop) codeTop.textContent = `CODE: ${lobby.code}`;
    if (codeBig) codeBig.textContent = lobby.code;
    const pWrap = document.getElementById('room-players');
    if (pWrap) {
      pWrap.innerHTML = lobby.players.map(p =>
        `<div class="room-player"><span class="room-dot" style="background:${p.color}"></span><span>${p.name}${p.id === lobby.hostId ? ' ★' : ''}${p.id === room.you ? ' (YOU)' : ''}</span></div>`,
      ).join('');
    }
    const carPills = document.getElementById('room-car-pills');
    if (carPills) {
      carPills.innerHTML = '';
      VEHICLE_DEFS.forEach(v => {
        const b = document.createElement('button');
        b.className = 'wiz-pill' + (selectedCar === v.id ? ' selected' : '');
        b.textContent = v.name.toUpperCase();
        b.onclick = () => {
          audio.play('click');
          selectedCar = v.id;
          room.updateMe(myPlayerName, selectedCar);
          renderRoomLobby(lobby);
        };
        carPills.appendChild(b);
      });
    }
    const mapRow = document.getElementById('room-map-row');
    if (mapRow) mapRow.classList.toggle('hidden', !isHost);
    if (isHost) {
      const mp = document.getElementById('room-map-pills');
      if (mp) {
        mp.innerHTML = '';
        MAP_DEFS.forEach(m => {
          const b = document.createElement('button');
          b.className = 'wiz-pill' + (lobby.mapId === m.id ? ' selected' : '');
          b.textContent = m.name.toUpperCase();
          b.onclick = () => { audio.play('click'); selectedMap = m.id; room.hostConfig(m.id, lobby.timeOfDay); };
          mp.appendChild(b);
        });
      }
      const tp = document.getElementById('room-time-pills');
      if (tp) {
        tp.innerHTML = '';
        TIME_OF_DAY_ORDER.forEach(tod => {
          const b = document.createElement('button');
          b.className = 'wiz-pill' + (lobby.timeOfDay === tod ? ' selected' : '');
          b.textContent = tod.toUpperCase();
          b.onclick = () => { audio.play('click'); timeOfDay = tod; room.hostConfig(lobby.mapId, tod); };
          tp.appendChild(b);
        });
      }
    }
    const startBtn = document.getElementById('btn-room-start') as HTMLButtonElement | null;
    if (startBtn) startBtn.classList.toggle('hidden', !isHost);
    const lStatus = document.getElementById('room-lobby-status');
    if (lStatus) lStatus.textContent = isHost ? `${lobby.players.length}/6 players ready` : 'Waiting for host to start...';
  };

  const startRoomMatch = async (lobby: RoomLobby) => {
    isRoomMatch = true;
    testDriveMode = false;
    spectateId = null;
    selectedMap = lobby.mapId;
    timeOfDay = lobby.timeOfDay as TimeOfDay;
    const meInfo = lobby.players.find(p => p.id === room.you);
    if (meInfo) { selectedCar = meInfo.carIdx; selectedBodyColor = meInfo.color; selectedTrailColor = meInfo.color; }
    setScreen('loading');
    setLoadProgress(18, `LOADING ${MAP_DEFS[selectedMap]!.name.toUpperCase()}...`);
    await rebuildWorld(selectedMap);
    if (!currentMap) return;
    world.setTimeOfDay(timeOfDay);
    clearEntities();
    await preloadPowerupModels();
    matchTime = 0; phase = 0; stepTime = 21;
    const total = lobby.players.length;
    const rad = currentMap.def.radius * 0.56;
    lobby.players.forEach((p, idx) => {
      const isMe = p.id === room.you;
      const campSp = currentMap!.campus?.spawns[idx % currentMap!.campus.spawns.length];
      const a = (idx / Math.max(1, total)) * Math.PI * 2;
      const sx = campSp ? campSp.x : Math.sin(a) * rad;
      const sz = campSp ? campSp.z : Math.cos(a) * rad;
      const sAngle = campSp ? campSp.angle : Math.atan2(-sz, -sx);
      const car = buildVehicle(p.carIdx, p.color);
      const shieldBubble = new THREE.Mesh(
        new THREE.SphereGeometry(2.35, 18, 12),
        new THREE.MeshBasicMaterial({ color: '#00e1ff', transparent: true, opacity: 0.24, depthWrite: false }),
      );
      shieldBubble.position.y = 0.9;
      shieldBubble.visible = false;
      car.add(shieldBubble);
      const overhead = createOverheadTag(p.name, p.color);
      car.add(overhead.sprite);
      scene.add(car);
      const trailMesh = makeTrailMesh(p.color);
      drivers.push({
        id: isMe ? 0 : p.id,
        name: p.name,
        carIdx: p.carIdx,
        car, trailMesh, shieldBubble, overhead,
        isRemote: !isMe,
        color: p.color,
        x: sx, z: sz, targetX: sx, targetZ: sz, angle: sAngle, targetAngle: sAngle,
        y: groundY(sx, sz), vy: 0, pitch: 0, roll: 0, airborne: false,
        speed: 0, steer: 0, spin: 0, hp: 200, alive: true,
        shield: 0, boost: 0, boostCooldown: 0, frozen: 0,
        hasShield: false, hasRocket: false, hasChicken: false,
        chickenBlind: 0, hitCooldown: 0, trailGrace: 0, dmgStage: 0,
        charges: 0, cool: 0, item: null, trailLife: 6,
        reverseHold: 0, reverse: false, braking: false,
        kills: 0, picks: 0, cause: '', trail: [], wake: [],
        cp: 0, steamHide: 0, ai: null,
      });
    });
    // Ensure local player is always at drivers[0] for HUD/camera consistency
    drivers.sort((a, b) => (a.isRemote ? 1 : 0) - (b.isRemote ? 1 : 0));
    renderer.compile(scene, camera);
    currentMap.campus?.updateVisibility(drivers[0]!.x, drivers[0]!.z, 200, quality !== 'low');
    racePhase = 'countdown';
    countdownTimer = 3.2;
    lastCountdownNum = -1;
    setScreen('play');
    updateHUD(true);
  };

  room.onLobby = renderRoomLobby;
  room.onStart = l => { void startRoomMatch(l); };
  room.onState = s => {
    const d = drivers.find(o => o.isRemote && o.id === s.id);
    if (!d) return;
    d.targetX = s.x; d.targetZ = s.z; d.targetAngle = s.angle;
    d.speed = s.speed; d.steer = s.steer; d.hp = s.hp; d.alive = s.alive;
    d.shield = s.shield; d.boost = s.boost; d.braking = !!s.braking; d.reverse = !!s.reverse;
    d.shieldBubble.visible = s.shield > 0;
    d.overhead?.update(s.hp);
  };
  room.onElim = (victimId, killerId, cause) => {
    const v = drivers.find(o => o.isRemote && o.id === victimId);
    if (v) { v.alive = false; v.killerId = killerId; v.cause = cause; v.trail.length = 0; }
  };
  room.onLeft = id => {
    const idx = drivers.findIndex(o => o.isRemote && o.id === id);
    if (idx >= 0) {
      const rem = drivers[idx]!;
      scene.remove(rem.car); scene.remove(rem.trailMesh.mesh);
      drivers.splice(idx, 1);
    }
  };
  room.onError = err => {
    const st = document.getElementById('room-status');
    if (st) { st.classList.add('err'); st.textContent = err; }
  };

  document.getElementById('btn-room-create')?.addEventListener('click', async () => {
    myPlayerName = (document.getElementById('room-name') as HTMLInputElement).value.trim() || 'Host';
    const url = (document.getElementById('room-server') as HTMLInputElement).value.trim();
    const st = document.getElementById('room-status');
    if (st) { st.classList.remove('err'); st.textContent = 'Creating room...'; }
    try {
      await room.createRoom(url, myPlayerName, selectedCar, selectedMap, timeOfDay);
    } catch {
      if (st) { st.classList.add('err'); st.textContent = 'Could not connect to room server. Check URL or wait a few seconds and retry.'; }
    }
  });
  document.getElementById('btn-room-join')?.addEventListener('click', async () => {
    myPlayerName = (document.getElementById('room-name') as HTMLInputElement).value.trim() || 'Player';
    const code = (document.getElementById('room-code-in') as HTMLInputElement).value.trim().toUpperCase();
    const url = (document.getElementById('room-server') as HTMLInputElement).value.trim();
    const st = document.getElementById('room-status');
    if (code.length < 4) { if (st) { st.classList.add('err'); st.textContent = 'Enter 4-letter room code.'; } return; }
    if (st) { st.classList.remove('err'); st.textContent = 'Joining room...'; }
    try {
      await room.joinRoom(url, code, myPlayerName, selectedCar);
    } catch {
      if (st) { st.classList.add('err'); st.textContent = 'Could not connect to room server.'; }
    }
  });
  document.getElementById('btn-room-copy')?.addEventListener('click', () => {
    if (room.lobby?.code) void navigator.clipboard?.writeText(room.lobby.code);
    audio.play('click');
  });
  document.getElementById('btn-room-start')?.addEventListener('click', () => {
    audio.play('confirm');
    room.startMatch();
  });
  $('btn-cars').onclick = () => { audio.unlock(); void lockLandscape(); audio.play('transition'); setScreen('cars'); };
  $('btn-map-next').onclick = () => { audio.unlock(); audio.play('confirm'); setScreen('mode'); };
  $('btn-map-back').onclick = () => { audio.play('transition'); setScreen('menu'); };
  $('btn-map-back-b').onclick = () => { audio.play('transition'); setScreen('menu'); };
  $('btn-mode-back').onclick = () => { audio.play('transition'); setScreen('maps'); };
  $('btn-mode-back-b').onclick = () => { audio.play('transition'); setScreen('maps'); };
  $('btn-mode-next').onclick = () => { audio.play('confirm'); setScreen('play_car'); };
  $('btn-pcar-back').onclick = () => { audio.play('transition'); setScreen('mode'); };
  $('btn-pcar-back-b').onclick = () => { audio.play('transition'); setScreen('mode'); };
  $('btn-launch-race').onclick = () => { void lockLandscape(); void startMatch(false); };
  $('btn-map-glb').onclick = async () => {
    await rebuildWorld(selectedMap);
    if (!currentMap) return;
    const slug = MAP_DEFS[selectedMap]!.name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    exportGLB(currentMap.group, `ink-map-${slug}.glb`);
  };
  const MODES: { ai: number; label: string }[] = [
    { ai: 1, label: 'DUEL · 1 AI' },
    { ai: 3, label: 'PRACTICE · 3 AI' },
    { ai: 6, label: 'CLASSIC · 6 AI' },
    { ai: 7, label: 'FESTIVAL · 7 AI' },
  ];
  let modeIdx = 1;
  const setMode = (delta: number) => {
    modeIdx = (modeIdx + delta + MODES.length) % MODES.length;
    aiCount = MODES[modeIdx]!.ai;
    audio.play('click');
  };
  $('btn-menu-settings').onclick = () => { pausedFrom = 'menu'; setScreen('pause'); };

  // Zero-database review modal wired to formsubmit.io via hidden iframe (avoids CORS redirect failure!)
  let reviewRating = 5;
  const reviewScreen = document.getElementById('scr-review');
  const reviewForm = document.getElementById('review-form') as HTMLFormElement | null;
  const reviewSink = document.getElementById('review-sink') as HTMLIFrameElement | null;
  const reviewStatus = document.getElementById('review-status');
  const reviewSendBtn = document.getElementById('btn-review-send') as HTMLButtonElement | null;
  const reviewRatingInput = document.getElementById('review-rating') as HTMLInputElement | null;
  const reviewNameInput = document.getElementById('review-name') as HTMLInputElement | null;
  let waitingReviewLoad = false;

  const syncStars = () => {
    if (reviewRatingInput) reviewRatingInput.value = `${reviewRating} / 5`;
    document.querySelectorAll<HTMLButtonElement>('#review-stars button').forEach(b => {
      b.classList.toggle('on', Number(b.dataset.star) <= reviewRating);
    });
  };
  document.querySelectorAll<HTMLButtonElement>('#review-stars button').forEach(b => {
    b.onclick = () => { audio.play('click'); reviewRating = Number(b.dataset.star); syncStars(); };
  });
  document.getElementById('btn-review-open')?.addEventListener('click', () => {
    audio.unlock(); audio.play('click');
    if (reviewStatus) { reviewStatus.textContent = ''; reviewStatus.classList.remove('err'); }
    if (reviewSendBtn) reviewSendBtn.disabled = false;
    reviewScreen?.classList.remove('hidden');
  });
  document.getElementById('btn-review-close')?.addEventListener('click', () => {
    audio.play('transition');
    reviewScreen?.classList.add('hidden');
  });

  const finishReviewSend = () => {
    if (!waitingReviewLoad) return;
    waitingReviewLoad = false;
    audio.play('confirm');
    if (reviewStatus) { reviewStatus.classList.remove('err'); reviewStatus.textContent = 'Thanks! Your review was sent.'; }
    reviewForm?.reset();
    reviewRating = 5;
    syncStars();
    if (reviewSendBtn) reviewSendBtn.disabled = false;
    setTimeout(() => reviewScreen?.classList.add('hidden'), 1300);
  };
  reviewSink?.addEventListener('load', finishReviewSend);

  reviewForm?.addEventListener('submit', e => {
    const message = (document.getElementById('review-text') as HTMLTextAreaElement).value.trim();
    if (!message) { e.preventDefault(); return; }
    if (reviewNameInput && !reviewNameInput.value.trim()) reviewNameInput.value = 'Anonymous';
    if (reviewRatingInput) reviewRatingInput.value = `${reviewRating} / 5`;
    if (reviewSendBtn) reviewSendBtn.disabled = true;
    if (reviewStatus) { reviewStatus.classList.remove('err'); reviewStatus.textContent = 'Sending...'; }
    waitingReviewLoad = true;
    // Allow native form POST into hidden iframe (zero CORS error); fallback confirm timer in case cross-origin load is suppressed
    setTimeout(finishReviewSend, 1800);
  });

  // Subtle mouse parallax on the cyberpunk mountain background
  addEventListener('pointermove', e => {
    const img = document.getElementById('cyber-img');
    if (!img || screen === 'play' || screen === 'cars') return;
    const ox = (e.clientX / innerWidth - 0.5) * -18;
    const oy = (e.clientY / innerHeight - 0.5) * -12;
    img.style.transform = `translate3d(${ox.toFixed(1)}px, ${oy.toFixed(1)}px, 0) scale(1.06)`;
  });

  let showFps = false;
  $('btn-fps-tog').onclick = () => {
    showFps = !showFps;
    $('fps-float').classList.toggle('hidden', !showFps);
    $('btn-fps-tog').textContent = `FPS: ${showFps ? 'ON' : 'OFF'}`;
  };
  const pauseBtn = document.getElementById('btn-pause');
  if (pauseBtn) pauseBtn.onclick = () => { if (screen === 'play') { pausedFrom = 'play'; setScreen('pause'); } };
  $('btn-resume').onclick = () => setScreen(pausedFrom === 'menu' ? 'menu' : 'play');
  $('btn-restart-p').onclick = () => { void startMatch(testDriveMode); };
  $('btn-menu-p').onclick = () => setScreen('menu');
  $('btn-replay').onclick = () => { void startMatch(testDriveMode); };
  $('btn-menu-e').onclick = () => setScreen('menu');
  $('ab-frost').onclick = () => useChicken(drivers[0]);
  $('ab-boost').onclick = () => useBoost(drivers[0]);
  document.getElementById('ab-shield')?.addEventListener('click', () => useShield(drivers[0]));
  document.getElementById('ab-rocket')?.addEventListener('click', () => useRocket(drivers[0]));
  $('btn-sound').onclick = () => {
    audio.unlock(); audio.setMuted(!audio.muted);
    $('btn-sound').textContent = `SOUND: ${audio.muted ? 'OFF' : 'ON'}`;
  };
  $('btn-quality').onclick = () => {
    quality = quality === 'low' ? 'med' : quality === 'med' ? 'high' : 'low';
    $('btn-quality').textContent = `QUALITY: ${quality.toUpperCase()}`;
    world.setQuality(quality);
    renderer.setPixelRatio(quality === 'high' ? Math.min(devicePixelRatio, 2) : quality === 'med' ? Math.min(devicePixelRatio, 1.25) : 0.85);
    resize();
  };
  const cycleTimeOfDay = () => {
    const idx = (TIME_OF_DAY_ORDER.indexOf(timeOfDay) + 1) % TIME_OF_DAY_ORDER.length;
    timeOfDay = TIME_OF_DAY_ORDER[idx]!;
    const btn = document.getElementById('btn-time');
    if (btn) btn.textContent = `TIME: ${timeOfDay.toUpperCase()}`;
    world.setTimeOfDay(timeOfDay);
  };
  const timeBtn = document.getElementById('btn-time');
  if (timeBtn) timeBtn.onclick = () => { audio.play('click'); cycleTimeOfDay(); };
  addEventListener('keydown', e => {
    if (isReviewOpen()) return;
    if (e.key.toLowerCase() === 't' && !e.repeat && (screen === 'play' || screen === 'menu')) {
      cycleTimeOfDay();
    }
  });

  function resize() {
    renderer.setSize(window.innerWidth, window.innerHeight);
    camera.aspect = window.innerWidth / Math.max(1, window.innerHeight);
    camera.fov = window.innerWidth < window.innerHeight ? 72 : 56;
    camera.updateProjectionMatrix();
    world.resize();
    garage.resize();
  }
  addEventListener('resize', resize);
  // Drag horizontally on the Garage canvas to spin the turntable smoothly
  let dragX: number | null = null;
  $('scr-cars').addEventListener('pointerdown', e => {
    if ((e.target as HTMLElement).closest('button, .pg-bottom, .pg-drawer')) return;
    dragX = e.clientX;
    $('scr-cars').setPointerCapture(e.pointerId);
  });
  addEventListener('pointermove', e => {
    if (screen === 'cars' && dragX !== null) {
      garage.rotateBy((e.clientX - dragX) * 0.01);
      dragX = e.clientX;
    }
  });
  addEventListener('pointerup', () => { dragX = null; });
  addEventListener('pointercancel', () => { dragX = null; });
  resize();
  setScreen('menu');

  const clock = new THREE.Clock();
  let fpsFrames = 0, fpsTimer = 0;
  let smoothDt = 1 / 60, cameraY = 0;
  let camHeading = 0, camHeight = 5.6, camDist = 11.5, following = false;
  const focus = new THREE.Vector3();
  const camGoal = new THREE.Vector3();
  const camBase = new THREE.Vector3();
  const shakeOff = new THREE.Vector3();
  renderer.setAnimationLoop(() => {
    const dt = Math.min(clock.getDelta(), 0.05);
    const t = clock.elapsedTime;
    fpsFrames++; fpsTimer += dt;
    if (fpsTimer >= 0.5) {
      const val = `${Math.round(fpsFrames / fpsTimer)} FPS`;
      const f = document.getElementById('fps-float');
      if (f) f.textContent = val;
      fpsFrames = 0; fpsTimer = 0;
    }

    if (screen === 'cars' || screen === 'menu') {
      audio.updateEngine(0, false, false);
      garage.update(dt);
      renderer.render(garage.scene, garage.camera);
      return;
    }

    if (screen === 'play') {
      // Position cars every frame so intro camera sweep & countdown showcase the exact grid
      for (const d of drivers) {
        d.car.visible = d.alive && d.steamHide <= 0;
        const gy = groundY(d.x, d.z);
        d.car.position.set(d.x, gy, d.z);
        d.car.rotation.y = -d.angle;
        (d.car.userData['setPose'] as (s: number, sp: number, b: boolean, r: boolean, bo: boolean) => void)(d.steer, d.spin, d.braking, d.reverse, d.boost > 0);
      }

      const cdWrap = document.getElementById('race-countdown');
      const introTag = document.getElementById('intro-tag');
      const cdNum = document.getElementById('cd-num');

      if (racePhase === 'intro') {
        if (cdWrap) cdWrap.classList.remove('hidden');
        if (introTag) introTag.classList.remove('hidden');
        if (cdNum) cdNum.textContent = '';
        const warnEl = document.getElementById('warn');
        if (warnEl) warnEl.style.opacity = '0';
        introTimer -= dt;
        if (introTimer <= 0) {
          introIndex++;
          if (introIndex >= drivers.length) {
            racePhase = 'countdown';
            countdownTimer = 3.2;
            lastCountdownNum = -1;
            lastIntroIndex = -1;
            if (introTag) introTag.classList.add('hidden');
          } else {
            introTimer = 1.05;
          }
        }
        const target = drivers[Math.min(introIndex, Math.max(0, drivers.length - 1))];
        if (target) {
          if (introTag) introTag.textContent = target.id === 0 ? 'YOU · READY' : `${target.name} · ${VEHICLE_DEFS[target.carIdx % VEHICLE_DEFS.length]!.name.toUpperCase()}`;
          const ty = groundY(target.x, target.z);
          const orbit = t * 0.75 + target.angle;
          const cx = target.x + Math.cos(orbit) * 9.5;
          const cz = target.z + Math.sin(orbit) * 9.5;
          // Clean cut when switching to a new racer (never fly 200 m through fences!)
          if (introIndex !== lastIntroIndex) {
            lastIntroIndex = introIndex;
            camera.position.set(cx, ty + 4.4, cz);
          } else {
            camera.position.set(cx, ty + 4.4, cz);
          }
          camera.lookAt(target.x, ty + 1.0, target.z);
          focus.set(target.x, ty, target.z);
          currentMap!.campus?.updateVisibility(target.x, target.z, 200, quality !== 'low');
        }
        world.setHeadlights(null);
      } else if (racePhase === 'countdown') {
        if (cdWrap) cdWrap.classList.remove('hidden');
        if (introTag) introTag.classList.add('hidden');
        countdownTimer -= dt;
        const num = countdownTimer > 0.2 ? Math.ceil(countdownTimer - 0.2) : 0;
        if (num !== lastCountdownNum) {
          lastCountdownNum = num;
          if (cdNum) {
            cdNum.textContent = num > 0 ? String(num) : 'GO!';
            cdNum.style.animation = 'none';
            void cdNum.offsetWidth;
            cdNum.style.animation = '';
          }
          if (num > 0) audio.play('countdown_beep');
          else audio.play('countdown_go');
        }
        if (countdownTimer <= -0.45) {
          racePhase = 'go';
          if (cdWrap) cdWrap.classList.add('hidden');
          mobile.setRacingVisible(true);
          $('minimap-wrap').style.display = 'block';
        }
        const me = (spectateId !== null ? drivers.find(o => o.id === spectateId && o.alive) : null) ?? drivers[0];
        if (isRoomMatch && drivers[0]?.alive) {
          netSyncTimer += dt;
          if (netSyncTimer >= 0.05) {
            netSyncTimer = 0;
            const localD = drivers[0]!;
            room.sendState({
              x: localD.x, z: localD.z, angle: localD.angle, speed: localD.speed, steer: localD.steer,
              hp: localD.hp, alive: localD.alive, shield: localD.shield, boost: localD.boost,
              braking: localD.braking, reverse: localD.reverse,
            });
          }
        }
        if (me) {
          const meY = groundY(me.x, me.z);
          const cx = me.x - Math.cos(me.angle) * 11.5, cz = me.z - Math.sin(me.angle) * 11.5;
          camera.position.lerp(camGoal.set(cx, meY + 5.6, cz), Math.min(1, dt * 6));
          camera.lookAt(me.x + Math.cos(me.angle) * 5, meY + 1.2, me.z + Math.sin(me.angle) * 5);
          focus.set(me.x, meY, me.z);
          currentMap!.campus?.updateVisibility(me.x, me.z, 200, quality !== 'low');
          world.setHeadlights(me.car);
        }
      } else {
        // Low-pass filter frame delta to eliminate micro-jitter from erratic requestAnimationFrame timings
        smoothDt += (Math.min(dt, 0.033) - smoothDt) * 0.25;
        const slices = Math.max(1, Math.ceil(dt * 90));
        for (let i = 0; i < slices && screen === 'play'; i++) stepSim(dt / slices);
        for (const d of drivers) {
          d.car.visible = d.alive && d.steamHide <= 0;
          const gy = d.y;
          d.car.position.set(d.x, gy, d.z);
          d.car.rotation.set(d.roll, -d.angle, d.pitch, 'YZX');
          (d.car.userData['setPose'] as (s: number, sp: number, b: boolean, r: boolean, bo: boolean) => void)(d.steer, d.spin, d.braking, d.reverse, d.boost > 0);
          d.trailMesh.update(d, matchTime);
          if (d.alive && !d.airborne && Math.abs(d.speed) > 3 && Math.random() < smoothDt * (isTouchDevice ? 8 : 16)) vfx.spawnWheelSpray(d.x, d.z, d.angle, d.speed, d.steer, d.boost > 0, gy);
          if (d.alive && !d.airborne && (d.braking || (Math.abs(d.steer) > 0.35 && Math.abs(d.speed) > 6)) && Math.random() < smoothDt * (isTouchDevice ? 10 : 20)) vfx.spawnSkid(d.x, d.z, d.angle, gy);
        }
        for (const p of pickups) { p.mesh.rotation.y = t * 2.2; p.mesh.position.y = groundY(p.x, p.z) + 1.3 + Math.sin(t * 3 + p.x) * 0.25; }
        const me = (spectateId !== null ? drivers.find(o => o.id === spectateId && o.alive) : null) ?? drivers[0];
        if (isRoomMatch && drivers[0]?.alive) {
          netSyncTimer += dt;
          if (netSyncTimer >= 0.05) {
            netSyncTimer = 0;
            const localD = drivers[0]!;
            room.sendState({
              x: localD.x, z: localD.z, angle: localD.angle, speed: localD.speed, steer: localD.steer,
              hp: localD.hp, alive: localD.alive, shield: localD.shield, boost: localD.boost,
              braking: localD.braking, reverse: localD.reverse,
            });
          }
        }
        if (me) {
          for (const d of drivers) {
            if (!d.alive) continue;
            if (d.isRemote) {
              d.x += ((d.targetX ?? d.x) - d.x) * Math.min(1, dt * 12);
              d.z += ((d.targetZ ?? d.z) - d.z) * Math.min(1, dt * 12);
              const da = Math.atan2(Math.sin((d.targetAngle ?? d.angle) - d.angle), Math.cos((d.targetAngle ?? d.angle) - d.angle));
              d.angle += da * Math.min(1, dt * 12);
              d.overhead?.update(d.hp);
              continue;
            }
            d.overhead?.update(d.hp);
          }
          const onIce = currentMap!.icePatches.some(ip => Math.hypot(me.x - ip.x, me.z - ip.z) < ip.r);
          const mapId = currentMap!.def.id;
          const surface: Surface = onIce ? 'ice' : (mapId === 1 ? 'ice' : mapId === 4 ? 'snow' : mapId === 2 ? 'gravel' : 'asphalt');
          const gasNow = ((keys.has('w') || keys.has('arrowup') || touchIn.gas || touchIn.autoGas) && !touchIn.back) ? 1 : 0;
          const slipNow = Math.min(1, Math.abs(me.steer) * (onIce ? 1.15 : 0.85) * Math.min(1, Math.abs(me.speed) / 14));
          audio.updateEngine(me.speed, me.boost > 0, me.alive, {
            throttle: gasNow,
            slip: me.airborne ? 0 : slipNow,
            handbrake: me.braking && Math.abs(me.speed) > 4,
            surface,
          });
          cameraY = following ? cameraY + (me.y-cameraY)*(1-Math.exp(-9*dt)) : me.y;
          const meY = cameraY;
          if (!following) {
            camHeading = me.angle;
            camDist = 11.5;
            camHeight = 5.6;
            following = true;
          }
          // Locked car-relative chase camera: NEVER lerps world XYZ behind a moving car,
          // so the car stays rock-steady with zero elastic rubber-band shake!
          const headK = 1 - Math.exp(-8.5 * dt);
          camHeading += Math.atan2(Math.sin(me.angle - camHeading), Math.cos(me.angle - camHeading)) * headK;
          const targetDist = me.boost > 0 ? 12.6 : 11.5;
          camDist += (targetDist - camDist) * (1 - Math.exp(-4.0 * smoothDt));
          const cx = me.x - Math.cos(camHeading) * camDist;
          const cz = me.z - Math.sin(camHeading) * camDist;
          const blocked = currentMap!.campus?.blocked(cx, cz, 1) || currentMap!.landmarks.some(l => Math.hypot(cx - l.x, cz - l.z) < l.r + 1.5);
          camHeight += ((blocked ? 10.2 : 5.6) - camHeight) * (1 - Math.exp(-3.5 * smoothDt));
          const camGY = groundY(cx, cz);
          camBase.set(cx, Math.max(meY + camHeight, camGY + 2.4), cz);
          vfx.getShakeOffset(shakeOff);
          camera.position.copy(camBase).add(shakeOff);
          camera.lookAt(me.x + Math.cos(camHeading)*6, meY + 1.32, me.z + Math.sin(camHeading)*6);
          const baseFov = innerWidth < innerHeight ? 72 : 56;
          const targetFov = me.boost > 0 ? baseFov + 4 : baseFov;
          if (Math.abs(camera.fov - targetFov) > 0.05) {
            camera.fov += (targetFov - camera.fov) * Math.min(1, dt * 8);
            camera.updateProjectionMatrix();
          }
          focus.set(me.x, meY, me.z);
          currentMap!.campus?.updateVisibility(me.x, me.z, 200, quality !== 'low');
          world.setSnow(phase);
          world.setHeadlights(me.alive ? me.car : null);
        }
        vfx.update(dt, camera);
        hudTimer += dt;
        updateHUD();
      }
    } else {
      if (screen !== 'pause') { following = false; world.setHeadlights(null); focus.set(0, 0, 0); }
      audio.updateEngine(0, false, false);
      if (screen !== 'pause') {
        const orbitId = currentMap?.def.id ?? 0;
        const orbitR = orbitId === 4 ? 47 : orbitId === 0 ? 40 : 36;
        camera.position.set(Math.cos(t * 0.1) * orbitR, orbitId === 4 ? 15 : orbitId === 0 ? 12 : 13, Math.sin(t * 0.1) * orbitR);
        camera.lookAt(0, orbitId === 4 ? 4.2 : orbitId === 0 ? 3.5 : 1.5, 0);
      }
    }

    world.update(screen === 'pause' ? 0 : dt, focus);
    world.render();
  });
}
