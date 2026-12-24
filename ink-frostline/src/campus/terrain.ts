// The campus is flat except the cricket ground, which lies below the hostels, courts and football
// ground and is reached by a smooth grass slope on every side.
import { CRICKET, W, type Pt } from './data';
import { cricketHeightAtWasm, setCricketBoundsWasm } from '../wasm';

export const CRICKET_DEPTH = 3.5; // metres below the rest of the campus
const RAMP = 20; // metres from the rim to the flat outfield: about 15 degrees at its steepest

export const CRICKET_POLY: Pt[] = CRICKET.map(W);
const xs = CRICKET_POLY.map(p => p[0]), zs = CRICKET_POLY.map(p => p[1]);
export const BOWL = { x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs), z1: Math.max(...zs) };

let wasmBoundsReady = false;

/** Ground height in metres at a world position (accelerated in Rust/WASM). */
export function heightAt(x: number, z: number) {
  if (!wasmBoundsReady) {
    setCricketBoundsWasm(CRICKET_POLY, BOWL.x0, BOWL.x1, BOWL.z0, BOWL.z1, CRICKET_DEPTH, RAMP);
    wasmBoundsReady = true;
  }
  const w = cricketHeightAtWasm(x, z);
  if (w !== null) return w;
  if (x <= BOWL.x0 || x >= BOWL.x1 || z <= BOWL.z0 || z >= BOWL.z1) return 0;
  let inside = false, edge = Infinity;
  for (let i = 0, j = CRICKET_POLY.length - 1; i < CRICKET_POLY.length; j = i++) {
    const [ax, az] = CRICKET_POLY[j]!, [bx, bz] = CRICKET_POLY[i]!;
    if ((az > z) !== (bz > z) && x < ((bx - ax) * (z - az)) / (bz - az) + ax) inside = !inside;
    const dx = bx - ax, dz = bz - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
    edge = Math.min(edge, Math.hypot(x - ax - dx * t, z - az - dz * t));
  }
  if (!inside) return 0;
  const t = Math.min(1, edge / RAMP);
  return -CRICKET_DEPTH * t * t * (3 - 2 * t);
}

/** Grid lines shared by the ground and the turf on it, so the two surfaces follow each other exactly. */
export const CELL = 1.25;
export function gridLines(min: number, max: number, lo: number, hi: number) {
  const out = [min];
  for (let v = Math.floor(lo / CELL) * CELL; v <= hi + CELL; v += CELL) out.push(v);
  out.push(max);
  return out;
}
