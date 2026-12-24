export type SoundKind =
  | 'click' | 'pickup' | 'boost' | 'frost' | 'impact' | 'elim' | 'win' | 'lose'
  | 'menu_move' | 'confirm' | 'transition' | 'shield' | 'countdown_beep' | 'countdown_go';

export type CarId =
  | 'raven_gt' | 'ironclad' | 'polar_x' | 'volt_v12'
  | 'blizzard_rs' | 'frostbite' | 'ghostline' | 'icebreaker';

export type Surface = 'asphalt' | 'snow' | 'ice' | 'gravel';

export interface EngineOptions {
  throttle?: number;   // 0..1, guessed from speed if omitted
  slip?: number;       // 0..1, sideways sliding
  handbrake?: boolean;
  surface?: Surface;
}

// idle, low, mid, high: the RPM each loop was made at
const RPM: Record<Exclude<CarId, 'volt_v12'>, number[]> = {
  raven_gt: [900, 2400, 4500, 7200],
  ironclad: [700, 1900, 3600, 6200],
  polar_x: [750, 1600, 2800, 4600],
  blizzard_rs: [1100, 3000, 5300, 7800],
  frostbite: [1200, 3100, 5600, 8200],
  ghostline: [800, 2200, 4400, 7600],
  icebreaker: [1800, 4200, 6800, 9800],
};
const VOLT_POINTS = [0, 0.22, 0.55, 1];
const LAYERS = ['idle', 'low_rpm', 'acceleration', 'high_rpm'];
const HAS_TURBO: CarId[] = ['raven_gt', 'polar_x', 'blizzard_rs', 'frostbite', 'ghostline'];
const SURFACES: Surface[] = ['asphalt', 'snow', 'ice', 'gravel'];
const UI_FILE: Partial<Record<SoundKind, string>> = {
  click: 'click', pickup: 'pickup', frost: 'frost', elim: 'elimination', win: 'victory',
  lose: 'defeat', menu_move: 'menu_move', confirm: 'confirm', transition: 'transition',
  shield: 'shield', countdown_beep: 'countdown_beep', countdown_go: 'countdown_go',
};

const clamp = (v: number, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v));

interface Loop { src: AudioBufferSourceNode; gain: GainNode }

// Gentle, balanced web-game mix levels (no ear-crashing clipping!)
const MASTER_VOL = 0.36;
const BUS_ENGINE = 0.36;
const BUS_SURFACE = 0.22;
const BUS_SFX = 0.40;
const BUS_UI = 0.28;

export class InkAudio {
  muted = false;
  maxSpeed = 26;

  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private engineBus!: GainNode;
  private surfaceBus!: GainNode;
  private sfxBus!: GainNode;
  private uiBus!: GainNode;

  private car: CarId = 'raven_gt';
  private surface: Surface = 'snow';
  private buffers = new Map<string, Promise<AudioBuffer | null>>();
  private decoded = new Map<string, AudioBuffer>();
  private loops = new Map<string, Loop>();
  private loadToken = 0;

  private gear = 0;
  private lastSpeed = 0;
  private throttle = 0;
  private wasActive = false;
  private wasBoosting = false;
  private wasHandbrake = false;
  private startGraceUntil = 0;
  private lastBoostShot = -10;
  private lastDecel = -10;
  private lastImpact = -10;

  constructor(private base = './audio/') {}

  /** Call from a click or key press. Browsers block sound until then. */
  unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume().catch(() => {});
      return;
    }
    const AC = window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();

    // Soft limiter/compressor to prevent any harsh spikes when multiple WAVs overlap
    const comp = this.ctx.createDynamicsCompressor();
    comp.threshold.value = -16;
    comp.knee.value = 14;
    comp.ratio.value = 4;
    comp.attack.value = 0.01;
    comp.release.value = 0.25;

    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : MASTER_VOL;

    this.engineBus = this.ctx.createGain();
    this.engineBus.gain.value = BUS_ENGINE;
    this.surfaceBus = this.ctx.createGain();
    this.surfaceBus.gain.value = BUS_SURFACE;
    this.sfxBus = this.ctx.createGain();
    this.sfxBus.gain.value = BUS_SFX;
    this.uiBus = this.ctx.createGain();
    this.uiBus.gain.value = BUS_UI;

    this.engineBus.connect(this.master);
    this.surfaceBus.connect(this.master);
    this.sfxBus.connect(this.master);
    this.uiBus.connect(this.master);
    this.master.connect(comp).connect(this.ctx.destination);

    for (const f of Object.values(UI_FILE)) if (f) void this.load(`ui/${f}`);
    void this.load('surfaces/handbrake');
    void this.startLoops();
  }

  setMuted(m: boolean) {
    this.muted = m;
    if (this.ctx) this.master.gain.setTargetAtTime(m ? 0 : MASTER_VOL, this.ctx.currentTime, 0.06);
  }

  /** Reset transient kinematics state on race start/restart so no stale shift/decel pop plays. */
  resetState() {
    this.gear = 0;
    this.lastSpeed = 0;
    this.throttle = 0;
    this.wasActive = false;
    this.wasBoosting = false;
    this.wasHandbrake = false;
    if (this.ctx) {
      this.startGraceUntil = this.ctx.currentTime + 0.55;
      for (const l of this.loops.values()) {
        l.gain.gain.cancelScheduledValues(this.ctx.currentTime);
        l.gain.gain.setValueAtTime(0, this.ctx.currentTime);
      }
    }
  }

  /** Call when the player picks a car. */
  setCar(id: CarId) {
    if (id === this.car) return;
    this.car = id;
    this.resetState();
    if (this.ctx) void this.startLoops();
  }

  /** Call every frame. */
  updateEngine(speed: number, boosting: boolean, active: boolean, opts: EngineOptions = {}) {
    const ctx = this.ctx;
    if (!ctx) return;
    if (opts.surface) this.surface = opts.surface;

    const now = ctx.currentTime;

    if (!active) {
      if (this.wasActive) {
        for (const l of this.loops.values()) this.ramp(l.gain.gain, 0, 0.08);
      }
      this.wasActive = false;
      this.wasBoosting = this.wasHandbrake = false;
      this.lastSpeed = speed;
      this.throttle *= 0.85;
      return;
    }

    // Smooth fade-in whenever race starts or resumes so engines never pop in at frame 0
    if (!this.wasActive) {
      this.wasActive = true;
      this.startGraceUntil = Math.max(this.startGraceUntil, now + 0.45);
      this.lastSpeed = speed;
      this.gear = 0;
      this.throttle = 0;
    }
    const inGrace = now < this.startGraceUntil;
    const fadeIn = inGrace ? clamp(1 - (this.startGraceUntil - now) / 0.45, 0.08, 1) : 1;

    const ratio = clamp(Math.abs(speed) / this.maxSpeed);
    const guess = speed > this.lastSpeed + 0.001 ? 1 : ratio > 0.05 ? 0.55 : 0;
    const target = opts.throttle ?? guess;
    const before = this.throttle;
    this.throttle += (target - this.throttle) * 0.1;
    this.lastSpeed = speed;

    const electric = this.car === 'volt_v12';

    // Simulate a 5-speed gearbox with hysteresis
    let rev = ratio;
    if (!electric) {
      const gears = 5;
      let gear = Math.min(gears - 1, Math.floor(ratio * gears));
      if (gear < this.gear && ratio * gears > this.gear - 0.15) gear = this.gear;
      if (gear !== this.gear) {
        if (!inGrace && gear > this.gear && ratio > 0.12) {
          this.shot(`vehicles/${this.car}/gear_shift`, 0.24, 1, this.sfxBus);
        }
        this.gear = gear;
      }
      const inGear = clamp(ratio * gears - gear);
      rev = ratio < 0.02 ? 0 : clamp(0.28 + inGear * 0.55 + gear * 0.04);
    }

    const points = electric
      ? VOLT_POINTS
      : RPM[this.car as keyof typeof RPM].map((r, _, a) => (r - a[0]) / (a[3] - a[0]));
    let i = 0;
    while (i < 2 && rev > points[i + 1]) i++;
    const mix = clamp((rev - points[i]) / (points[i + 1] - points[i]));
    const load = 0.62 + 0.38 * this.throttle;

    // Gentle idle presence (not loud humming at 0 km/h)
    const speedAtten = ratio < 0.04 ? 0.48 : 1.0;

    LAYERS.forEach((name, k) => {
      const loop = this.loops.get(name);
      if (!loop) return;
      const weight = k === i ? Math.cos(mix * Math.PI / 2) : k === i + 1 ? Math.sin(mix * Math.PI / 2) : 0;
      let rate: number;
      if (electric) {
        rate = (70 + 1500 * rev) / (70 + 1500 * points[k]);
      } else {
        const rpm = RPM[this.car as keyof typeof RPM];
        rate = (rpm[0] + rev * (rpm[3] - rpm[0])) / rpm[k];
      }
      this.ramp(loop.gain.gain, weight * load * speedAtten * fadeIn * 0.42, inGrace ? 0.14 : 0.07);
      this.ramp(loop.src.playbackRate, clamp(rate, 0.7, 1.48), 0.08);
    });

    const turbo = this.loops.get('turbo_spool');
    if (turbo) {
      this.ramp(turbo.gain.gain, this.throttle * rev * fadeIn * 0.14, 0.22);
      this.ramp(turbo.src.playbackRate, 0.72 + rev * 0.46, 0.12);
    }

    if (!inGrace && boosting && !this.wasBoosting) this.boostShot();
    this.wasBoosting = boosting;
    const bl = this.loops.get('boost_loop');
    if (bl) this.ramp(bl.gain.gain, boosting ? 0.26 * fadeIn : 0, 0.14);

    if (!inGrace && !boosting && before > 0.7 && target < 0.2 && ratio > 0.35 && now - this.lastDecel > 2.2) {
      this.lastDecel = now;
      this.shot(`vehicles/${this.car}/deceleration`, 0.24, 1, this.sfxBus);
    }

    const slip = clamp(opts.slip ?? 0);
    for (const s of SURFACES) {
      const l = this.loops.get(s);
      if (!l) continue;
      this.ramp(l.gain.gain, s === this.surface ? ratio * fadeIn * 0.28 : 0, 0.14);
      this.ramp(l.src.playbackRate, 0.75 + ratio * 0.48, 0.1);
    }
    const drift = this.loops.get('drift');
    if (drift) this.ramp(drift.gain.gain, slip * ratio * fadeIn * 0.34, 0.1);

    const hb = !!opts.handbrake;
    if (!inGrace && hb && !this.wasHandbrake) this.shot('surfaces/handbrake', 0.32, 1, this.surfaceBus);
    this.wasHandbrake = hb;
  }

  /** strength is 0..1 and only matters for 'impact'. */
  play(type: SoundKind, strength = 0.5) {
    if (!this.ctx || this.muted) return;
    if (type === 'boost') return this.boostShot();
    if (type === 'impact') {
      if (this.ctx.currentTime - this.lastImpact < 0.14) return;
      this.lastImpact = this.ctx.currentTime;
      const level = strength < 0.34 ? 'light' : strength < 0.67 ? 'medium' : 'heavy';
      this.shot(
        `vehicles/${this.car}/collision_${level}`,
        0.28 + strength * 0.30,
        0.95 + Math.random() * 0.1,
        this.sfxBus,
      );
      return;
    }
    const file = UI_FILE[type];
    if (!file) return;
    const vol =
      type === 'menu_move' ? 0.28 :
      type === 'click' ? 0.32 :
      type === 'transition' ? 0.34 :
      type === 'confirm' ? 0.38 :
      type === 'pickup' ? 0.40 :
      type === 'shield' ? 0.42 :
      type === 'frost' ? 0.46 :
      type === 'elim' ? 0.52 :
      0.46;
    const bus = (type === 'frost' || type === 'shield' || type === 'elim') ? this.sfxBus : this.uiBus;
    this.shot(`ui/${file}`, vol, 1, bus);
  }

  private boostShot() {
    if (!this.ctx || this.ctx.currentTime - this.lastBoostShot < 0.85) return;
    this.lastBoostShot = this.ctx.currentTime;
    this.shot(`vehicles/${this.car}/boost`, 0.44, 1, this.sfxBus);
  }

  private ramp(param: AudioParam, value: number, time = 0.06) {
    param.setTargetAtTime(value, this.ctx!.currentTime, time);
  }

  private load(path: string): Promise<AudioBuffer | null> {
    let p = this.buffers.get(path);
    if (!p) {
      p = fetch(`${this.base}${path}.wav`)
        .then(r => {
          if (!r.ok) throw new Error(`${r.status}`);
          return r.arrayBuffer();
        })
        .then(data => this.ctx!.decodeAudioData(data))
        .then(buf => { this.decoded.set(path, buf); return buf; })
        .catch(err => {
          console.warn(`[audio] could not load ${path}`, err);
          this.buffers.delete(path);
          return null;
        });
      this.buffers.set(path, p);
    }
    return p;
  }

  /** Plays a one-shot only if it is already loaded, so nothing arrives late. */
  private shot(path: string, volume: number, rate = 1, bus?: GainNode) {
    const buf = this.decoded.get(path);
    if (!buf || !this.ctx) { void this.load(path); return; }
    const src = this.ctx.createBufferSource();
    const gain = this.ctx.createGain();
    src.buffer = buf;
    src.playbackRate.value = rate;
    gain.gain.value = volume;
    src.connect(gain).connect(bus ?? this.uiBus);
    src.start();
  }

  private stopLoopsSmooth() {
    const ctx = this.ctx;
    const oldLoops = Array.from(this.loops.values());
    this.loops.clear();
    if (!ctx) return;
    const now = ctx.currentTime;
    for (const l of oldLoops) {
      try {
        l.gain.gain.cancelScheduledValues(now);
        l.gain.gain.setTargetAtTime(0, now, 0.025);
        l.src.stop(now + 0.09);
      } catch { /* already stopped */ }
    }
  }

  private async startLoops() {
    const token = ++this.loadToken;
    this.stopLoopsSmooth();

    const dir = `vehicles/${this.car}/`;
    const names = [...LAYERS, 'boost_loop', ...(HAS_TURBO.includes(this.car) ? ['turbo_spool'] : [])];
    const wanted: [string, string][] = [
      ...names.map(n => [n, dir + n] as [string, string]),
      ...[...SURFACES, 'drift'].map(n => [n, `surfaces/${n}`] as [string, string]),
    ];
    for (const n of ['boost', 'deceleration', 'gear_shift',
      'collision_light', 'collision_medium', 'collision_heavy']) void this.load(dir + n);

    const bufs = await Promise.all(wanted.map(([, path]) => this.load(path)));
    if (token !== this.loadToken || !this.ctx) return;

    const now = this.ctx.currentTime;
    wanted.forEach(([name], k) => {
      const buf = bufs[k];
      if (!buf) return;
      const src = this.ctx!.createBufferSource();
      const gain = this.ctx!.createGain();
      src.buffer = buf;
      src.loop = true;
      gain.gain.setValueAtTime(0, now);
      const isSurface = SURFACES.includes(name as Surface) || name === 'drift';
      const targetBus = isSurface ? this.surfaceBus : this.engineBus;
      src.connect(gain).connect(targetBus);
      // Slight staggered random offset avoids phase-popping when multiple loops begin together
      src.start(now, Math.random() * Math.min(0.25, buf.duration * 0.2));
      this.loops.set(name, { src, gain });
    });
  }
}
