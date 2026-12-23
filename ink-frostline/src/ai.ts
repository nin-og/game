// Tactical AI driver controller — multi-ray trail/wall/landmark avoidance,
// predictive rival cut-offs, pickup hunting, anti-stuck recovery & active ability usage.

export interface AiNode { x: number; z: number; time: number; }
export interface AiCircle { x: number; z: number; r: number; }
export interface AiDriverView {
  id: number;
  x: number;
  z: number;
  angle: number;
  speed: number;
  alive: boolean;
  shield: number;
  boost: number;
  frozen: number;
  charges: number;
  cool: number;
  item: string | null;
  trailLife: number;
  trail: AiNode[];
}
export interface AiPickupView { x: number; z: number; kind: string; }
export interface AiTrapView { x: number; z: number; owner: number; }

export interface AiMemory {
  lastTurn: number;
  lastGas: number;
  decisionTimer: number;
  stuckTimer: number;
  escapeTimer: number;
  escapeDir: number;
  lastX: number;
  lastZ: number;
  decisionOffset: number;
  aggression: number; // 0.65..1.15 per bot personality
  style: 'hunter' | 'survivor' | 'flanker';
}

export interface AiDecision {
  turn: number;
  gas: number;
  useFrost: boolean;
  useBoost: boolean;
}

const wrapAngle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const clamp = (v: number, a = -1, b = 1) => Math.max(a, Math.min(b, v));

export function createAiMemory(id: number): AiMemory {
  const styles: AiMemory['style'][] = ['hunter', 'flanker', 'survivor'];
  return {
    lastTurn: 0,
    lastGas: 0.8,
    decisionTimer: (id % 4) * 0.018, // stagger bots across frames so CPU stays flat
    stuckTimer: 0,
    escapeTimer: 0,
    escapeDir: id % 2 === 0 ? 1 : -1,
    lastX: 0,
    lastZ: 0,
    decisionOffset: (id * 1.37) % (Math.PI * 2),
    aggression: 0.72 + ((id * 19) % 10) * 0.042,
    style: styles[id % styles.length]!,
  };
}

// Fast squared distance from point (px, pz) to trail segment (ax, az)-(bx, bz)
function distToSegSq(px: number, pz: number, ax: number, az: number, bx: number, bz: number): number {
  const vx = bx - ax, vz = bz - az;
  const wx = px - ax, wz = pz - az;
  const lenSq = vx * vx + vz * vz;
  const t = lenSq > 1e-6 ? Math.max(0, Math.min(1, (wx * vx + wz * vz) / lenSq)) : 0;
  const cx = ax + vx * t - px;
  const cz = az + vz * t - pz;
  return cx * cx + cz * cz;
}

/**
 * Evaluate how dangerous a single point (px, pz) is relative to all enemy trails,
 * traps, landmarks, and the arena boundary.
 * Returns a positive penalty (higher = worse). `fatal` means guaranteed crash/death.
 */
function pointDanger(
  px: number,
  pz: number,
  meId: number,
  meShield: boolean,
  drivers: AiDriverView[],
  landmarks: AiCircle[],
  traps: AiTrapView[],
  arenaR: number,
): { cost: number; fatal: boolean } {
  let cost = 0;
  let fatal = false;

  // 1. Arena boundary wall
  const rDist = Math.hypot(px, pz);
  const wallGap = arenaR - 2.6 - rDist;
  if (wallGap <= 0.6) {
    cost += 550;
    fatal = true;
  } else if (wallGap < 12) {
    const k = 1 - wallGap / 12;
    cost += k * k * 95;
  }

  // 2. Solid landmarks (houses, trees, grand tree, stalls, wells, rocks, arch pillars)
  for (let i = 0; i < landmarks.length; i++) {
    const l = landmarks[i]!;
    const gap = Math.hypot(px - l.x, pz - l.z) - (l.r + 2.0);
    if (gap <= 0.2) {
      cost += 480;
      fatal = true;
    } else if (gap < 7.5) {
      const k = 1 - gap / 7.5;
      cost += k * k * 85;
    }
  }

  // 3. Enemy lethal ink trails (stride-2 segments for speed, exact endpoint check)
  const trailWeight = meShield ? 0.52 : 1.0;
  for (let dIdx = 0; dIdx < drivers.length; dIdx++) {
    const o = drivers[dIdx]!;
    if (o.id === meId || !o.alive) continue;
    const tr = o.trail;
    const len = tr.length;
    if (len === 0) continue;
    // Quick bounding reject: check last and middle node before scanning
    for (let j = 0; j < len; j += 2) {
      const a = tr[j]!;
      const b = tr[Math.min(j + 2, len - 1)]!;
      const dSq = distToSegSq(px, pz, a.x, a.z, b.x, b.z);
      if (dSq < 6.76) { // < 2.6 units = fatal collision margin (hit radius is 1.5)
        cost += 900 * trailWeight;
        fatal = true;
      } else if (dSq < 36.0) { // < 6.0 units = warning buffer
        const dist = Math.sqrt(dSq);
        const k = 1 - (dist - 2.6) / 3.4;
        cost += k * k * 140 * trailWeight;
      }
    }
  }

  // 4. Enemy Frost traps
  for (let i = 0; i < traps.length; i++) {
    const tr = traps[i]!;
    if (tr.owner === meId) continue;
    const d = Math.hypot(px - tr.x, pz - tr.z);
    if (d < 2.8) {
      cost += 240;
      fatal = true;
    } else if (d < 7.5) {
      const k = 1 - (d - 2.8) / 4.7;
      cost += k * k * 45;
    }
  }

  return { cost, fatal };
}

export function computeAiDecision(
  me: AiDriverView,
  mem: AiMemory,
  dt: number,
  time: number,
  drivers: AiDriverView[],
  pickups: AiPickupView[],
  traps: AiTrapView[],
  landmarks: AiCircle[],
  icePatches: AiCircle[],
  arenaR: number,
): AiDecision {
  if (!me.alive || me.frozen > 0) {
    return { turn: 0, gas: 0, useFrost: false, useBoost: false };
  }

  // --- Anti-stuck detection & brief reverse escape ---
  const moved = Math.hypot(me.x - mem.lastX, me.z - mem.lastZ);
  mem.lastX = me.x;
  mem.lastZ = me.z;
  if (moved < Math.max(0.025, Math.abs(me.speed) * dt * 0.18)) {
    mem.stuckTimer += dt;
  } else {
    mem.stuckTimer = Math.max(0, mem.stuckTimer - dt * 2.5);
  }
  if (mem.stuckTimer > 0.55) {
    mem.escapeTimer = 0.72;
    mem.stuckTimer = 0;
    // Choose escape turn away from arena center or nearest wall
    const toCenter = wrapAngle(Math.atan2(-me.z, -me.x) - me.angle);
    mem.escapeDir = toCenter >= 0 ? -1 : 1;
  }
  if (mem.escapeTimer > 0) {
    mem.escapeTimer -= dt;
    return { turn: mem.escapeDir, gas: -1.0, useFrost: false, useBoost: false };
  }

  // Staggered ~15 Hz decision rate cuts AI CPU cost by ~4x while steering stays smooth every tick
  mem.decisionTimer -= dt;
  if (mem.decisionTimer > 0) {
    return { turn: clamp(mem.lastTurn, -1, 1), gas: mem.lastGas, useFrost: false, useBoost: false };
  }
  mem.decisionTimer = 0.068;

  // --- Select best rival target (prefer close, alive rival not right in front of our nose with trail) ---
  let bestTarget: AiDriverView | null = null;
  let bestTargetScore = Infinity;
  let chasingBehindUs = false;
  let nearestEnemyDist = Infinity;

  for (let i = 0; i < drivers.length; i++) {
    const o = drivers[i]!;
    if (o.id === me.id || !o.alive) continue;
    const d = Math.hypot(o.x - me.x, o.z - me.z);
    if (d < nearestEnemyDist) nearestEnemyDist = d;

    // Is rival behind us (good time to drop a Frost trap)?
    const angFromMe = wrapAngle(Math.atan2(o.z - me.z, o.x - me.x) - me.angle);
    if (d < 15 && Math.abs(angFromMe) > 2.0) chasingBehindUs = true;

    // Score prefers nearby rivals, slight preference to target player so matches stay exciting
    const sc = d - (o.id === 0 ? 12 : 0) + (o.shield ? 10 : 0);
    if (sc < bestTargetScore) {
      bestTargetScore = sc;
      bestTarget = o;
    }
  }

  // --- Build tactical goal point (predictive cut-off OR pickup OR open roam) ---
  let goalX = 0, goalZ = 0;
  let goalKind: 'attack' | 'pickup' | 'roam' = 'roam';

  if (bestTarget) {
    // Predict where the rival will be in ~1.0-1.6s to CUT them off instead of tailgating their trail
    const lead = mem.style === 'flanker' ? 1.55 : mem.style === 'hunter' ? 1.15 : 0.85;
    const px = bestTarget.x + Math.cos(bestTarget.angle) * bestTarget.speed * lead;
    const pz = bestTarget.z + Math.sin(bestTarget.angle) * bestTarget.speed * lead;
    // Offset slightly perpendicular to rival's heading to cross in front safely
    const flankSide = (me.id % 2 === 0 ? 1 : -1) * (mem.style === 'flanker' ? 6.5 : 3.2);
    const nx = -Math.sin(bestTarget.angle) * flankSide;
    const nz = Math.cos(bestTarget.angle) * flankSide;
    goalX = px + nx;
    goalZ = pz + nz;
    // Keep goal safely inside the arena
    const gDist = Math.hypot(goalX, goalZ);
    if (gDist > arenaR - 18) {
      goalX *= (arenaR - 18) / gDist;
      goalZ *= (arenaR - 18) / gDist;
    }
    goalKind = 'attack';
  }

  // Opportunistic pickup hunting when safe & useful
  let bestPick: AiPickupView | null = null;
  let bestPickDist = mem.style === 'survivor' ? 42 : 28;
  for (let i = 0; i < pickups.length; i++) {
    const p = pickups[i]!;
    const useful =
      (p.kind === 'Shield' && !me.shield) ||
      (p.kind === 'Frost' && me.charges < 3) ||
      (p.kind === 'Boost' && !me.item) ||
      (p.kind === 'Extend' && me.trailLife < 10);
    if (!useful) continue;
    const d = Math.hypot(p.x - me.x, p.z - me.z);
    const bonus = p.kind === 'Shield' ? -9 : p.kind === 'Boost' ? -6 : 0;
    if (d + bonus < bestPickDist) {
      bestPickDist = d + bonus;
      bestPick = p;
    }
  }
  if (bestPick && (goalKind !== 'attack' || bestPickDist < nearestEnemyDist * 0.85 || !me.shield)) {
    goalX = bestPick.x;
    goalZ = bestPick.z;
    goalKind = 'pickup';
  }

  // Survivor personality patrols wider open rings with gentle wander
  if (mem.style === 'survivor' && goalKind === 'attack' && nearestEnemyDist < 20) {
    const orbit = Math.atan2(me.z, me.x) + (me.id % 2 === 0 ? 1.15 : -1.15);
    const rr = arenaR * 0.48;
    goalX = Math.cos(orbit) * rr;
    goalZ = Math.sin(orbit) * rr;
    goalKind = 'roam';
  }

  const goalAng = Math.atan2(goalZ - me.z, goalX - me.x);
  const onIce = icePatches.some(ip => Math.hypot(me.x - ip.x, me.z - ip.z) < ip.r);
  const spd = Math.max(8, Math.abs(me.speed));

  // --- Multi-ray lookahead scoring across 13 candidate steering offsets ---
  const offsets = [-1.45, -1.1, -0.82, -0.56, -0.34, -0.16, 0, 0.16, 0.34, 0.56, 0.82, 1.1, 1.45];
  const stepDists = onIce
    ? [3.6, 7.2, 11.4, 16.0, 21.5]
    : [3.2, 6.4, 10.2, 14.2, 19.0];

  let bestOff = 0;
  let bestScore = -Infinity;
  let bestRayDanger = 0;
  let straightClear = true;

  for (let i = 0; i < offsets.length; i++) {
    const off = offsets[i]!;
    const ang = me.angle + off;
    const cosA = Math.cos(ang), sinA = Math.sin(ang);

    let rayDanger = 0;
    let firstFatalIdx = 99;
    for (let s = 0; s < stepDists.length; s++) {
      const dist = stepDists[s]! * (0.78 + spd * 0.018);
      // Curve projection slightly along turn offset so rays mirror actual car arcs
      const arcAng = me.angle + off * (0.45 + 0.55 * (s / (stepDists.length - 1)));
      const px = me.x + Math.cos(arcAng) * dist;
      const pz = me.z + Math.sin(arcAng) * dist;
      const res = pointDanger(px, pz, me.id, me.shield > 0, drivers, landmarks, traps, arenaR);
      const decay = 1.0 - s * 0.14;
      rayDanger += res.cost * decay;
      if (res.fatal && s < firstFatalIdx) firstFatalIdx = s;
    }

    if (Math.abs(off) < 0.05 && firstFatalIdx <= 3) straightClear = false;

    // Bonus for pointing toward our tactical goal
    const goalDiff = Math.abs(wrapAngle(goalAng - ang));
    const goalBonus = (1 - goalDiff / Math.PI) * 32 * mem.aggression;

    // Mild turn-smoothness bias so bots don't jitter left-right
    const smoothBias = -Math.abs(off - mem.lastTurn * 0.65) * 6.5;

    // Extra survival bonus for having maximum unobstructed distance forward
    const clearanceBonus = firstFatalIdx === 99 ? 42 : firstFatalIdx * 9.5;

    // Subtle open-space bias toward center when near outer rim
    const rDist = Math.hypot(me.x + cosA * 10, me.z + sinA * 10);
    const rimPenalty = rDist > arenaR - 14 ? (rDist - (arenaR - 14)) * 3.5 : 0;

    const score = clearanceBonus + goalBonus + smoothBias - rayDanger - rimPenalty;
    if (score > bestScore) {
      bestScore = score;
      bestOff = off;
      bestRayDanger = rayDanger;
    }
  }

  // Smooth steering output for natural human-like cornering
  const rawTurn = clamp(bestOff * 1.45, -1, 1);
  const smooth = 1 - Math.exp(-dt * (bestRayDanger > 120 ? 14 : 8));
  mem.lastTurn += (rawTurn - mem.lastTurn) * smooth;

  // Dynamic throttle: fast on clear straights, smart braking/feathering for hard swerves
  let gas = 0.88;
  const turnMag = Math.abs(rawTurn);
  if (bestRayDanger > 380 && turnMag > 0.65) {
    gas = -0.25; // hard emergency brake & turn to avoid trail/wall
  } else if (bestRayDanger > 140 || turnMag > 0.8) {
    gas = 0.34;
  } else if (turnMag > 0.45 || onIce) {
    gas = 0.62;
  } else if (goalKind === 'attack' || goalKind === 'pickup') {
    gas = 0.96;
  }

  // --- Active ability usage (like real players!) ---
  const useFrost =
    me.charges > 0 &&
    me.cool <= 0 &&
    (chasingBehindUs || (nearestEnemyDist < 12.5 && Math.sin(time * 2.1 + mem.decisionOffset) > 0.5));

  const useBoost =
    !!me.item &&
    me.boost <= 0 &&
    straightClear &&
    bestRayDanger < 35 &&
    turnMag < 0.25 &&
    (goalKind === 'attack' || (nearestEnemyDist > 12 && nearestEnemyDist < 42));

  mem.lastGas = gas;
  return {
    turn: clamp(mem.lastTurn, -1, 1),
    gas,
    useFrost,
    useBoost,
  };
}
