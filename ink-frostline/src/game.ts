import * as THREE from 'three';
import { brushTexture, glowTexture } from './materials';
import { createWorld } from './world';
import { buildPickupMesh, buildVehicle, exportGLB, VEHICLE_DEFS } from './assets';
import { buildMap, MAP_DEFS, type BuiltMap } from './maps';
import { InkAudio } from './audio';
import { InkVfx } from './vfx';
import { simStepDriverWasm, wasmHeapKB } from './wasm';
import { computeAiDecision, createAiMemory, type AiMemory } from './ai';
import { createGarage } from './garage';
import { initGarageUI } from './garage/GarageUI';

type Screen = 'menu' | 'maps' | 'cars' | 'play' | 'pause' | 'end';
type PowerKind = 'Frost' | 'Boost' | 'Shield' | 'Extend';
interface TrailNode { x: number; z: number; time: number; v?: number; }
interface TrailMesh { mesh: THREE.Mesh; update: (d: Driver, now: number) => void; }
interface Driver {
  id: number; name: string; carIdx: number; car: THREE.Group; trailMesh: TrailMesh; color: string;
  x: number; z: number; angle: number; speed: number; steer: number; spin: number;
  hp: number; alive: boolean; shield: number; boost: number; frozen: number;
  charges: number; cool: number; item: PowerKind | null; trailLife: number;
  reverseHold: number; reverse: boolean; braking: boolean;
  kills: number; picks: number; cause: string; trail: TrailNode[]; wake: TrailNode[];
  cp: number; steamHide: number;
  ai: AiMemory | null;
}
interface Pickup { x: number; z: number; kind: PowerKind; mesh: THREE.Mesh; }
interface Trap { x: number; z: number; owner: number; mesh: THREE.Mesh; }

const TRAIL_COLORS = ['#00d8ff', '#ff3355', '#a6ff24', '#ff9d1c', '#cc55ff', '#ffe933'];
const PHASES = ['Light snow', 'Snowfall', 'Heavy snow', 'Blizzard'];
const POWER_KINDS: PowerKind[] = ['Frost', 'Boost', 'Shield', 'Extend'];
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
  const camera = new THREE.PerspectiveCamera(56, innerWidth / innerHeight, 0.3, 850);
  const world = createWorld(renderer, scene, camera);
  const garage = createGarage(renderer);
  const audio = new InkAudio();
  const vfx = new InkVfx(scene);

  let screen: Screen = 'menu';
  let selectedMap = Math.min(MAP_DEFS.length - 1, Math.max(0, Number(new URLSearchParams(location.search).get('map')) || 0));
  let selectedCar = 0;
  let selectedColor = 0;
  let aiCount = 3;
  let quality: 'low' | 'med' | 'high' = 'med';

  let currentMap: BuiltMap | null = null;
  let drivers: Driver[] = [];
  let pickups: Pickup[] = [];
  let traps: Trap[] = [];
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
          verts[count * 6] = a.x + sx; verts[count * 6 + 1] = 0.2; verts[count * 6 + 2] = a.z + sz;
          verts[count * 6 + 3] = a.x - sx; verts[count * 6 + 4] = 0.2; verts[count * 6 + 5] = a.z - sz;
          haloVerts[count * 6] = a.x + hx; haloVerts[count * 6 + 1] = 0.17; haloVerts[count * 6 + 2] = a.z + hz;
          haloVerts[count * 6 + 3] = a.x - hx; haloVerts[count * 6 + 4] = 0.17; haloVerts[count * 6 + 5] = a.z - hz;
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
    drivers = []; pickups = []; traps = [];
    vfx.clear();
  }

  function rebuildWorld(mapId: number) {
    if (currentMap) {
      if (currentMap.def.id === mapId) return;
      scene.remove(currentMap.group);
      currentMap.group.traverse(o => { if (o instanceof THREE.Mesh) o.geometry.dispose(); });
    }
    currentMap = buildMap(mapId, scene);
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
      if (currentMap.landmarks.some(l => Math.hypot(l.x - x, l.z - z) < l.r + 3.5)) continue;
      if (currentMap.steam.some(s => Math.hypot(s.x - x, s.z - z) < s.r + 3)) continue;
      const kind = POWER_KINDS[Math.floor(Math.random() * POWER_KINDS.length)]!;
      const mesh = buildPickupMesh(kind);
      mesh.position.set(x, 1.35, z);
      scene.add(mesh);
      pickups.push({ x, z, kind, mesh });
      break;
    }
  }

  function renderMapCards() {
    const el = $('map-grid');
    el.innerHTML = '';
    const diffLabels = ['EASY', 'MEDIUM', 'HARD', 'MEDIUM', 'HARD'];
    const diffLevels = [1, 2, 3, 2, 3];
    for (const m of MAP_DEFS) {
      const c = document.createElement('div');
      c.className = 'pick-card map-card' + (selectedMap === m.id ? ' selected' : '');
      const recBadge = m.id === 0 ? '<span class="mc-rec">★ RECOMMENDED</span>' : '';
      const bars = [1, 2, 3].map(n => `<i class="${n <= (diffLevels[m.id] ?? 2) ? 'on' : ''}"></i>`).join('');
      const gripPct = Math.round(m.gripMul * 100);
      c.innerHTML = `
        <div class="mc-thumb-wrap">
          <img src="./maps/map-${m.id}.jpg" alt="${m.name}" loading="lazy" />
          ${recBadge}
          <span class="mc-num">0${m.id + 1}</span>
        </div>
        <div class="mc-body">
          <h3>${m.name}</h3>
          <p>${m.desc}</p>
          <div class="mc-meta">
            <span class="mc-diff">${bars} ${diffLabels[m.id] ?? 'MEDIUM'}</span>
            <span class="mc-grip">GRIP ${gripPct}%</span>
            <span class="mc-players">4–8</span>
          </div>
        </div>
      `;
      c.onclick = () => { selectedMap = m.id; rebuildWorld(selectedMap); renderMapCards(); };
      el.appendChild(c);
    }
  }

  const garageUI = initGarageUI(garage, {
    onBack: () => setScreen('menu'),
    onTestDrive: (raceCarId, color) => {
      selectedCar = raceCarId;
      const idx = TRAIL_COLORS.findIndex(c => c.toLowerCase() === color.toLowerCase());
      if (idx >= 0) selectedColor = idx;
      startMatch();
    },
    onExportGLB: () => exportGLB(garage.getCar() ?? buildVehicle(selectedCar, TRAIL_COLORS[selectedColor]), `frostline-car-${selectedCar}.glb`),
  });

  function renderCarCards() {
    garageUI.open();
  }

  function setScreen(next: Screen) {
    screen = next;
    for (const id of ['scr-menu', 'scr-maps', 'scr-cars', 'scr-pause', 'scr-end', 'hud-root']) {
      $(id).classList.add('hidden');
    }
    $('minimap-wrap').style.display = next === 'play' ? 'block' : 'none';
    if (next === 'menu') { $('scr-menu').classList.remove('hidden'); clearEntities(); hidePreviewCar(); rebuildWorld(selectedMap); }
    else if (next === 'maps') { $('scr-maps').classList.remove('hidden'); clearEntities(); hidePreviewCar(); renderMapCards(); }
    else if (next === 'cars') { $('scr-cars').classList.remove('hidden'); clearEntities(); showPreviewCar(); renderCarCards(); }
    else if (next === 'play') { hidePreviewCar(); $('hud-root').classList.remove('hidden'); }
    else if (next === 'pause') { $('hud-root').classList.remove('hidden'); $('scr-pause').classList.remove('hidden'); }
    else if (next === 'end') { $('scr-end').classList.remove('hidden'); }
  }

  function startMatch() {
    audio.unlock(); audio.play('click');
    hidePreviewCar(); clearEntities(); rebuildWorld(selectedMap);
    matchTime = 0; phase = 0; stepTime = aiCount === 3 ? 27 : 21;
    const total = aiCount + 1;
    const r = currentMap!.def.radius * 0.42;
    const palette = TRAIL_COLORS.filter((_, i) => i !== selectedColor);
    for (let i = 0; i < total; i++) {
      const a = (i / total) * Math.PI * 2;
      let sx = Math.sin(a) * r, sz = Math.cos(a) * r;
      if (currentMap!.landmarks.some(l => Math.hypot(l.x - sx, l.z - sz) < l.r + 3.5)) {
        sx = Math.sin(a) * (r + 12);
        sz = Math.cos(a) * (r + 12);
      }
      const carIdx = i === 0 ? selectedCar : i % VEHICLE_DEFS.length;
      const col = i === 0 ? TRAIL_COLORS[selectedColor]! : palette[(i - 1) % palette.length]!;
      const car = buildVehicle(carIdx, col);
      const trailMesh = makeTrailMesh(col);
      scene.add(car);
      drivers.push({
        id: i, name: i === 0 ? 'You' : `AI-${i}`, carIdx, car, trailMesh, color: col,
        x: sx, z: sz, angle: -Math.PI / 2 - a + (i ? 0.5 : 0),
        speed: 0, steer: 0, spin: 0, hp: 200, alive: true,
        shield: i === 0 && aiCount === 3 ? 1 : 0, boost: 0, frozen: 0,
        charges: 2, cool: 0, item: 'Boost', trailLife: 6,
        reverseHold: 0, reverse: false, braking: false,
        kills: 0, picks: 0, cause: '', trail: [], wake: [],
        cp: 0, steamHide: 0,
        ai: i === 0 ? null : createAiMemory(i),
      });
    }
    const initPickups = currentMap!.def.radius > 150 ? 18 : currentMap!.def.radius > 100 ? 12 : 8;
    for (let i = 0; i < initPickups; i++) spawnPickup();
    setScreen('play');
  }

  function useAbility(d: Driver | undefined, primary: boolean) {
    if (!d || !d.alive || d.frozen > 0 || screen !== 'play') return;
    if (primary) {
      if (d.charges <= 0 || d.cool > 0) return;
      d.charges--; d.cool = 2.0;
      const tx = d.x - 2.3 * Math.cos(d.angle), tz = d.z - 2.3 * Math.sin(d.angle);
      const mesh = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.15, 0.25, 6), new THREE.MeshStandardMaterial({ color: '#bdfaff', emissive: '#2fd8ee', emissiveIntensity: 0.8, roughness: 0.15, flatShading: true }));
      mesh.position.set(tx, 0.18, tz);
      scene.add(mesh);
      traps.push({ x: tx, z: tz, owner: d.id, mesh });
      if (d.id === 0) audio.play('frost');
      vfx.burst(tx, tz, '#61f5ff', 10, false);
    } else if (d.item) {
      d.item = null; d.boost = 3.5;
      if (d.id === 0) audio.play('boost');
      vfx.burst(d.x, d.z, '#ffcb3d', 12, false);
    }
  }

  const keys = new Set<string>();
  const touchIn = { left: false, right: false, gas: false, back: false };
  addEventListener('keydown', e => {
    const k = e.key.toLowerCase();
    if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' ', 'shift'].includes(k)) e.preventDefault();
    keys.add(k);
    if (screen === 'play') {
      if (k === ' ') useAbility(drivers[0], true);
      if (k === 'shift') useAbility(drivers[0], false);
      if (k === 'p' || k === 'escape') setScreen('pause');
    } else if (screen === 'pause' && (k === 'p' || k === 'escape')) setScreen('play');
  });
  addEventListener('keyup', e => keys.delete(e.key.toLowerCase()));
  if (matchMedia('(any-pointer:coarse)').matches || navigator.maxTouchPoints > 0) $('touch-ui').classList.add('show');
  for (const [id, key] of [['t-left', 'left'], ['t-right', 'right'], ['t-gas', 'gas'], ['t-back', 'back']] as const) {
    const el = $(id);
    el.addEventListener('pointerdown', e => { e.preventDefault(); touchIn[key] = true; });
    el.addEventListener('pointerup', () => touchIn[key] = false);
    el.addEventListener('pointercancel', () => touchIn[key] = false);
  }

  function stepSim(dt: number) {
    matchTime += dt;
    phase = Math.min(3, Math.floor(matchTime / stepTime));
    const weather = clamp((matchTime / stepTime - 1) / 2);
    const map = currentMap!;
    const r = map.def.radius;
    const mapGrip = map.def.gripMul;

    for (const d of drivers) {
      if (!d.alive) continue;
      d.boost = Math.max(0, d.boost - dt);
      d.frozen = Math.max(0, d.frozen - dt);
      d.cool = Math.max(0, d.cool - dt);
      d.steamHide = Math.max(0, d.steamHide - dt);
      while (d.trail.length && matchTime - d.trail[0]!.time > d.trailLife) d.trail.shift();

      let turn = 0, gas = 0;
      if (d.id === 0) {
        turn = ((keys.has('d') || keys.has('arrowright') || touchIn.right) ? 1 : 0) - ((keys.has('a') || keys.has('arrowleft') || touchIn.left) ? 1 : 0);
        gas = ((keys.has('w') || keys.has('arrowup') || touchIn.gas) ? 1 : 0) - ((keys.has('s') || keys.has('arrowdown') || touchIn.back) ? 1 : 0);
      } else {
        const dec = computeAiDecision(
          d, d.ai!, dt, matchTime, drivers, pickups, traps,
          map.landmarks, map.icePatches, r,
        );
        turn = dec.turn;
        gas = dec.gas;
        if (dec.useFrost) useAbility(d, true);
        if (dec.useBoost) useAbility(d, false);
      }

      if (d.frozen > 0) { d.speed = 0; d.braking = false; continue; }

      const ice = map.icePatches.some(ip => Math.hypot(d.x - ip.x, d.z - ip.z) < ip.r);
      const spec = VEHICLE_DEFS[d.carIdx % VEHICLE_DEFS.length]!;
      const out = simStepDriverWasm(
        dt, d.x, d.z, d.angle, d.speed, d.steer, d.spin, d.reverseHold, d.hp,
        turn, gas, spec.speed, spec.lock, d.boost > 0, weather, ice, mapGrip, r,
      );
      d.x = out[0]!; d.z = out[1]!; d.angle = out[2]!; d.speed = out[3]!;
      d.steer = out[4]!; d.spin = out[5]!; d.reverseHold = out[6]!; d.hp = out[7]!;
      d.reverse = out[8]! > 0.5; d.braking = out[9]! > 0.5;
      if (out[10]! > 0.5 && d.id === 0) { audio.play('impact'); vfx.addShake(0.28); }
      for (const l of map.landmarks) {
        const dx = d.x - l.x, dz = d.z - l.z, dd = Math.hypot(dx, dz), minD = l.r + 1.65;
        if (dd < minD && dd > 0.001) {
          d.x = l.x + dx / dd * minD; d.z = l.z + dz / dd * minD;
          d.speed *= 0.55; d.hp = Math.max(0, d.hp - 5);
          if (d.id === 0) { audio.play('impact'); vfx.addShake(0.24); }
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
        if (Math.hypot(d.x - p.x, d.z - p.z) > 2.2) continue;
        if (p.kind === 'Frost') { if (d.charges >= 3) continue; d.charges++; }
        else if (p.kind === 'Shield') { if (d.shield) continue; d.shield = 1; }
        else if (p.kind === 'Extend') { if (d.trailLife >= 12) continue; d.trailLife = Math.min(12, d.trailLife + 2); }
        else { if (d.item) continue; d.item = 'Boost'; }
        d.picks++;
        if (d.id === 0) audio.play('pickup');
        vfx.burst(p.x, p.z, p.kind === 'Frost' ? '#61f5ff' : p.kind === 'Shield' ? '#ac89ff' : p.kind === 'Extend' ? '#80ff83' : '#ffcb3d', 12, false);
        scene.remove(p.mesh); pickups.splice(i, 1); spawnPickup();
      }

      for (let i = traps.length - 1; i >= 0; i--) {
        const tr = traps[i]!;
        if (tr.owner !== d.id && Math.hypot(d.x - tr.x, d.z - tr.z) < 1.85) {
          d.frozen = 3.0; d.speed = 0; scene.remove(tr.mesh); traps.splice(i, 1);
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
        if (gap < 3.0) {
          a.hp = Math.max(0, a.hp - 20); b.hp = Math.max(0, b.hp - 20);
          const nx = (b.x - a.x) / Math.max(gap, 0.01), nz = (b.z - a.z) / Math.max(gap, 0.01);
          a.x -= nx * 0.9; a.z -= nz * 0.9; b.x += nx * 0.9; b.z += nz * 0.9;
          vfx.burst((a.x + b.x) * 0.5, (a.z + b.z) * 0.5, '#ff6838', 16, false);
          if (a.id === 0 || b.id === 0) audio.play('impact');
        }
      }
      for (const owner of drivers) {
        if (owner === a || !owner.alive) continue;
        const tr = owner.trail;
        for (let k = 0; k < tr.length; k++) {
          const p = tr[k]!;
          const dx = a.x - p.x, dz = a.z - p.z;
          if (dx * dx + dz * dz < 2.25) {
            if (a.shield > 0) { a.shield = 0; vfx.burst(a.x, a.z, '#ac89ff', 14, false); break; }
            vfx.burst(a.x, a.z, a.color, 34, true); audio.play('elim');
            a.alive = false; a.cause = `Hit ${owner.name} trail`; a.trail.length = 0; owner.kills++; break;
          }
        }
      }
    }

    const aliveList = drivers.filter(d => d.alive);
    if (aliveList.length <= 1 || !drivers[0]!.alive) {
      const win = drivers[0]!.alive;
      audio.updateEngine(0, false, false);
      audio.play(win ? 'win' : 'lose');
      $('end-title').textContent = win ? 'VICTORY' : 'DEFEAT';
      $('end-sub').textContent = win ? 'Last driver standing!' : drivers[0]!.cause;
      $('end-stats').textContent = `Eliminations: ${drivers[0]!.kills}  •  Pickups: ${drivers[0]!.picks}  •  Time: ${formatTime(matchTime)}`;
      setScreen('end');
    }
  }

  const cpEl = $('s-cp').parentElement!.parentElement!;
  const cpSep = cpEl.previousElementSibling as HTMLElement | null;
  const mmCtx = $<HTMLCanvasElement>('minimap').getContext('2d')!;
  const clusterEl = document.querySelector<HTMLElement>('.cluster');
  let hudTimer = 0, lastHp = 200, lastKills = 0, toastTimer = 0, dmgTimer = 0;
  function updateHUD(force = false) {
    if (!force && hudTimer < 0.066) return;
    hudTimer = 0;
    const me = drivers[0];
    if (!me || !currentMap) return;
    // Trigger damage vignette flash on HP drop
    if (me.hp < lastHp && me.hp > 0) { dmgTimer = 0.35; }
    lastHp = me.hp;
    if (dmgTimer > 0) {
      dmgTimer = Math.max(0, dmgTimer - 0.066);
      $('dmg-flash').style.opacity = String((dmgTimer / 0.35) * 0.65);
    } else {
      $('dmg-flash').style.opacity = '0';
    }
    // Trigger sleek elimination toast on kill
    if (me.kills > lastKills) {
      lastKills = me.kills;
      toastTimer = 2.6;
      $('hud-toast').textContent = `ELIMINATION #${me.kills} • +250 CR`;
      $('hud-toast').classList.remove('hidden');
    }
    if (toastTimer > 0) {
      toastTimer = Math.max(0, toastTimer - 0.066);
      if (toastTimer <= 0) $('hud-toast').classList.add('hidden');
    }
    clusterEl?.classList.toggle('low-hull', me.hp > 0 && me.hp <= 60);
    clusterEl?.classList.toggle('boosting', me.boost > 0);
    $('s-alive').textContent = `${drivers.filter(d => d.alive).length}/${drivers.length}`;
    $('s-elims').textContent = String(me.kills);
    $('s-time').textContent = formatTime(matchTime);
    $('s-weather').textContent = `${phase + 1}/4 ${PHASES[phase]}`;
    $('weather-fill').style.width = `${(phase + 1) * 25}%`;
    $('s-hp').textContent = `${me.hp}/200`;
    $('hp-fill').style.width = `${me.hp / 2}%`;
    const kmh = Math.round(Math.abs(me.speed) * 9);
    $('s-spd').textContent = String(kmh);
    $('spd-arc').style.strokeDashoffset = String(Math.max(0, 145 - (kmh / 180) * 145));
    $('s-gear').textContent = me.reverse ? 'R' : me.braking ? 'B' : 'D';
    $('s-trail').textContent = `${me.trailLife}s`;
    $('s-shield').textContent = me.shield ? 'Armed' : 'Empty';
    $('s-frost').textContent = me.cool > 0 ? `${me.cool.toFixed(1)}s` : `×${me.charges}`;
    $('s-boost').textContent = me.boost > 0 ? `${me.boost.toFixed(1)}s` : me.item ? 'Ready' : 'Empty';
    $('ab-frost').classList.toggle('spent', me.charges <= 0 || me.cool > 0);
    $('ab-boost').classList.toggle('spent', !me.item && me.boost <= 0);
    $('ab-boost').classList.toggle('ready', !!me.item && me.boost <= 0);
    const totalCp = currentMap.checkpoints.length;
    cpEl.style.display = totalCp ? '' : 'none';
    if (cpSep?.classList.contains('ms-sep')) cpSep.style.display = totalCp ? '' : 'none';
    $('s-cp').textContent = `${me.cp}/${totalCp}`;

    let warn = false;
    for (const o of drivers) {
      if (o.id === 0 || !o.alive) continue;
      for (const p of o.trail) {
        const dx = me.x - p.x, dz = me.z - p.z;
        if (dx * dx + dz * dz < 56.25) { warn = true; break; }
      }
      if (warn) break;
    }
    $('warn').style.display = warn ? 'block' : 'none';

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

  $('btn-play-now').onclick = startMatch;
  $('btn-maps').onclick = () => setScreen('maps');
  $('btn-cars').onclick = () => setScreen('cars');
  $('btn-map-next').onclick = () => setScreen('cars');
  $('btn-map-back').onclick = () => setScreen('menu');
  $('btn-map-glb').onclick = () => {
    rebuildWorld(selectedMap);
    const slug = MAP_DEFS[selectedMap]!.name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    exportGLB(currentMap!.group, `ink-map-${slug}.glb`);
  };
  $('btn-pause').onclick = () => { if (screen === 'play') setScreen('pause'); };
  $('btn-resume').onclick = () => setScreen('play');
  $('btn-restart-p').onclick = startMatch;
  $('btn-menu-p').onclick = () => setScreen('menu');
  $('btn-replay').onclick = startMatch;
  $('btn-menu-e').onclick = () => setScreen('menu');
  $('ab-frost').onclick = () => useAbility(drivers[0], true);
  $('ab-boost').onclick = () => useAbility(drivers[0], false);
  $('btn-sound').onclick = () => {
    audio.unlock(); audio.setMuted(!audio.muted);
    $('btn-sound').textContent = audio.muted ? 'Sound Off' : 'Sound On';
  };
  document.querySelectorAll<HTMLButtonElement>('[data-ai]').forEach(btn => {
    btn.onclick = () => {
      aiCount = Number(btn.dataset['ai']);
      document.querySelectorAll('[data-ai]').forEach(b => b.classList.toggle('selected', b === btn));
    };
  });
  $('btn-quality').onclick = () => {
    quality = quality === 'low' ? 'med' : quality === 'med' ? 'high' : 'low';
    $('btn-quality').textContent = quality[0]!.toUpperCase() + quality.slice(1);
    world.setQuality(quality);
    renderer.setPixelRatio(quality === 'high' ? Math.min(devicePixelRatio, 2) : quality === 'med' ? Math.min(devicePixelRatio, 1.25) : 0.85);
    resize();
  };

  function resize() {
    renderer.setSize(innerWidth, innerHeight);
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
    camera.fov = innerWidth < innerHeight ? 72 : 56;
    camera.updateProjectionMatrix();
    world.resize();
    garage.resize();
  }
  addEventListener('resize', resize);
  // Drag horizontally on the Garage canvas to spin the turntable smoothly
  let dragX: number | null = null;
  renderer.domElement.addEventListener('pointerdown', e => { if (screen === 'cars') dragX = e.clientX; });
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
  let acc = 0, fpsFrames = 0, fpsTimer = 0;
  let camHeading = 0, camHeight = 5.6, following = false;
  const focus = new THREE.Vector3();
  renderer.setAnimationLoop(() => {
    const dt = Math.min(clock.getDelta(), 0.05);
    const t = clock.elapsedTime;
    fpsFrames++; fpsTimer += dt;
    if (fpsTimer >= 0.5) {
      $('s-fps').textContent = `${Math.round(fpsFrames / fpsTimer)} FPS`;
      fpsFrames = 0; fpsTimer = 0;
    }

    if (screen === 'cars') {
      audio.updateEngine(0, false, false);
      garage.update(dt);
      renderer.render(garage.scene, garage.camera);
      return;
    }

    if (screen === 'play') {
      acc += dt;
      while (acc >= 1 / 60 && screen === 'play') { stepSim(1 / 60); acc -= 1 / 60; }
      for (const d of drivers) {
        d.car.visible = d.alive && d.steamHide <= 0;
        d.car.position.set(d.x, 0, d.z);
        d.car.rotation.y = -d.angle;
        (d.car.userData['setPose'] as (s: number, sp: number, b: boolean, r: boolean, bo: boolean) => void)(d.steer, d.spin, d.braking, d.reverse, d.boost > 0);
        d.trailMesh.update(d, matchTime);
        if (d.alive && Math.abs(d.speed) > 3 && Math.random() < dt * 16) vfx.spawnWheelSpray(d.x, d.z, d.angle, d.speed, d.steer, d.boost > 0);
        if (d.alive && (d.braking || (Math.abs(d.steer) > 0.35 && Math.abs(d.speed) > 6)) && Math.random() < dt * 20) vfx.spawnSkid(d.x, d.z, d.angle);
      }
      for (const p of pickups) { p.mesh.rotation.y = t * 2.2; p.mesh.position.y = 1.3 + Math.sin(t * 3 + p.x) * 0.25; }
      const me = drivers[0];
      if (me) {
        audio.updateEngine(me.speed, me.boost > 0, me.alive);
        const fx = Math.cos(me.angle), fz = Math.sin(me.angle);
        if (!following) { camHeading = me.angle; following = true; }
        camHeading += Math.atan2(Math.sin(me.angle - camHeading), Math.cos(me.angle - camHeading)) * Math.min(1, dt * 4);
        const cx = me.x - Math.cos(camHeading) * 11.5, cz = me.z - Math.sin(camHeading) * 11.5;
        // lift the camera over houses, trees and the peak instead of passing through them
        const blocked = currentMap!.landmarks.some(l => Math.hypot(cx - l.x, cz - l.z) < l.r + 1.5);
        camHeight += ((blocked ? 11 : 5.6) - camHeight) * Math.min(1, dt * 3);
        camera.position.set(cx, camHeight, cz);
        camera.lookAt(me.x + fx * 5, 1.2, me.z + fz * 5);
        // Smooth FOV speed punch when turbo boosting
        const baseFov = innerWidth < innerHeight ? 72 : 56;
        const targetFov = me.boost > 0 ? baseFov + 9 : baseFov;
        if (Math.abs(camera.fov - targetFov) > 0.05) {
          camera.fov += (targetFov - camera.fov) * Math.min(1, dt * 8);
          camera.updateProjectionMatrix();
        }
        focus.set(me.x, 0, me.z);
        world.setSnow(phase);
        world.setHeadlights(me.alive ? me.car : null);
      }
      vfx.update(dt, camera);
      hudTimer += dt;
      updateHUD();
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
