// Bridge to the zero-dependency Rust/WASM core (public/frostline_core.wasm).
import * as THREE from 'three';

interface RustCoreExports {
  memory: WebAssembly.Memory;
  buf_a_ptr: () => number;
  buf_b_ptr: () => number;
  buf_c_ptr: () => number;
  gen_snow: (size: number) => void;
  gen_road: (size: number) => void;
  gen_brick: (size: number, r: number, g: number, b: number) => void;
  gen_brick_normal: (size: number) => void;
  gen_plank: (size: number) => void;
  gen_stone: (size: number) => void;
  gen_shingle: (size: number, r: number, g: number, b: number) => void;
  gen_paving: (size: number) => void;
  gen_peeling: (size: number) => void;
  gen_rock: (size: number) => void;
  gen_ice: (size: number) => void;
  gen_wave_normal: (size: number) => void;
  gen_awning: (size: number) => void;
  gen_candy: (size: number) => void;
  gen_brush: (w: number, h: number) => void;
  gen_speckled: (size: number, r: number, g: number, b: number, blotch: number, grain: number, freq: number, seed: number) => void;
  gen_concrete: (size: number) => void;
  gen_paver: (size: number) => void;
  gen_wall: (size: number, r: number, g: number, b: number, seed: number) => void;
  gen_snowy_green: (size: number) => void;
  gen_granite: (size: number) => void;
  gen_campus_asphalt: (size: number) => void;
  gen_campus_noise: (size: number) => void;
  gen_campus_ao_rough: (size: number) => void;
  sim_out_ptr: () => number;
  trail_buf_ptr: () => number;
  cricket_poly_ptr: () => number;
  sim_set_cricket_bounds: (x0: number, x1: number, z0: number, z1: number, count: number, depth: number, ramp: number) => void;
  sim_cricket_height_at: (x: number, z: number) => number;
  sim_check_trail_hit_buf: (px: number, pz: number, hitR: number, count: number) => number;
  sim_step_driver: (
    dt: number, x: number, z: number, angle: number, speed: number,
    steer: number, spin: number, reverseHold: number, hp: number,
    turn: number, gas: number, specSpeed: number, specLock: number,
    boostActive: number, weather: number, ice: number, mapGrip: number, arenaR: number,
  ) => void;
}

export let core: RustCoreExports | null = null;
export let wasmHeapKB = 0;

export async function initWasm(): Promise<void> {
  if (core) return;
  const resp = await fetch('./frostline_core.wasm');
  if (!resp.ok) throw new Error(`frostline_core.wasm HTTP ${resp.status}`);
  const { instance } = await WebAssembly.instantiateStreaming(resp, {}).catch(async () => {
    const buf = await (await fetch('./frostline_core.wasm')).arrayBuffer();
    return WebAssembly.instantiate(buf, {});
  });
  core = instance.exports as unknown as RustCoreExports;
  wasmHeapKB = Math.round(core.memory.buffer.byteLength / 1024);
}

/** Upload an RGBA buffer straight from Rust/WASM linear memory into a DataTexture (zero canvas allocation). */
export function texFromWasm(
  ptr: number,
  w: number,
  h: number,
  rep: [number, number] = [1, 1],
  srgb = true,
): THREE.DataTexture {
  const data = new Uint8Array(core!.memory.buffer, ptr, w * h * 4).slice();
  const t = new THREE.DataTexture(data, w, h, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(rep[0], rep[1]);
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.needsUpdate = true;
  return t;
}

/** Run one driver kinematics + boundary collision step in Rust/WASM. */
export function simStepDriverWasm(
  dt: number, x: number, z: number, angle: number, speed: number,
  steer: number, spin: number, reverseHold: number, hp: number,
  turn: number, gas: number, specSpeed: number, specLock: number,
  boostActive: boolean, weather: number, ice: boolean, mapGrip: number, arenaR: number,
): Float32Array {
  const c = core!;
  c.sim_step_driver(
    dt, x, z, angle, speed, steer, spin, reverseHold, hp,
    turn, gas, specSpeed, specLock, boostActive ? 1 : 0, weather, ice ? 1 : 0, mapGrip, arenaR,
  );
  return new Float32Array(c.memory.buffer, c.sim_out_ptr(), 11);
}

/** Upload the campus cricket bowl polygon once into Rust/WASM linear memory. */
export function setCricketBoundsWasm(
  poly: readonly (readonly [number, number])[],
  x0: number, x1: number, z0: number, z1: number, depth: number, ramp: number,
): void {
  const c = core;
  if (!c) return;
  const n = Math.min(16, poly.length);
  const view = new Float32Array(c.memory.buffer, c.cricket_poly_ptr(), n * 2);
  for (let i = 0; i < n; i++) {
    view[i * 2] = poly[i]![0];
    view[i * 2 + 1] = poly[i]![1];
  }
  c.sim_set_cricket_bounds(x0, x1, z0, z1, n, depth, ramp);
}

/** Fast Rust/WASM cricket-bowl height sampling (exact point-in-polygon + smoothstep). */
export function cricketHeightAtWasm(x: number, z: number): number | null {
  return core ? core.sim_cricket_height_at(x, z) : null;
}

/** Fast zero-allocation batch trail collision check in Rust/WASM. */
export function checkTrailHitWasm(
  px: number,
  pz: number,
  hitR: number,
  trail: readonly { x: number; z: number }[],
): boolean {
  const c = core;
  if (!c || trail.length === 0) return false;
  const n = Math.min(1024, trail.length);
  const view = new Float32Array(c.memory.buffer, c.trail_buf_ptr(), n * 2);
  for (let i = 0; i < n; i++) {
    const pt = trail[i]!;
    view[i * 2] = pt.x;
    view[i * 2 + 1] = pt.z;
  }
  return c.sim_check_trail_hit_buf(px, pz, hitR, n) !== 0;
}
