// Pure Web Audio procedural engine: 0 MB downloads, seamless continuous RPM per car,
// dynamic surface textures, turbo spool, gear shifts, impacts & musical UI cues.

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

interface CarSynthSpec {
  baseHz: number;
  maxHz: number;
  harmonics: [OscillatorType, number, number][]; // [type, frequency multiplier, gain weight]
  filterBase: number;
  filterRange: number;
  filterQ: number;
  drive: number;       // soft exhaust saturation 0.2..3.0
  lfoDepth: number;    // subtle cylinder firing flutter
  turbo?: { baseHz: number; topHz: number; vol: number };
  electric?: boolean;
}

const CAR_SYNTH: Record<CarId, CarSynthSpec> = {
  // Crisp twin-turbo V8 grand tourer
  raven_gt: {
    baseHz: 44, maxHz: 221,
    harmonics: [['sawtooth', 1, 0.50], ['triangle', 2, 0.34], ['sawtooth', 1.5, 0.20], ['sine', 0.5, 0.42]],
    filterBase: 260, filterRange: 1450, filterQ: 1.6, drive: 1.6, lfoDepth: 0.14,
    turbo: { baseHz: 950, topHz: 2800, vol: 0.11 },
  },
  // Deep heavy-torque muscle / armored V8
  ironclad: {
    baseHz: 32, maxHz: 146,
    harmonics: [['sawtooth', 1, 0.58], ['sine', 0.5, 0.58], ['triangle', 1.5, 0.22], ['square', 2, 0.12]],
    filterBase: 190, filterRange: 900, filterQ: 1.3, drive: 2.2, lfoDepth: 0.22,
  },
  // Mid-tone rally boxer / off-roader with turbo whistle
  polar_x: {
    baseHz: 36, maxHz: 161,
    harmonics: [['sawtooth', 1, 0.46], ['triangle', 1.33, 0.32], ['sawtooth', 2, 0.22], ['sine', 0.5, 0.46]],
    filterBase: 230, filterRange: 1200, filterQ: 1.8, drive: 1.75, lfoDepth: 0.18,
    turbo: { baseHz: 820, topHz: 2500, vol: 0.13 },
  },
  // Smooth dual-inverter electric hypercar
  volt_v12: {
    baseHz: 94, maxHz: 710,
    harmonics: [['sine', 1, 0.52], ['triangle', 2, 0.28], ['sine', 3.01, 0.14], ['sine', 0.5, 0.26]],
    filterBase: 420, filterRange: 2600, filterQ: 2.2, drive: 0.35, lfoDepth: 0.02,
    electric: true,
  },
  // Sharp high-revving rally inline-4
  blizzard_rs: {
    baseHz: 41, maxHz: 249,
    harmonics: [['sawtooth', 1, 0.44], ['triangle', 2, 0.38], ['sawtooth', 3, 0.14], ['sine', 0.5, 0.30]],
    filterBase: 300, filterRange: 1650, filterQ: 1.7, drive: 1.5, lfoDepth: 0.12,
    turbo: { baseHz: 1100, topHz: 3200, vol: 0.12 },
  },
  // Aggressive supercharged high-rev screamer
  frostbite: {
    baseHz: 55, maxHz: 265,
    harmonics: [['sawtooth', 1, 0.46], ['sawtooth', 2, 0.26], ['triangle', 1.5, 0.28], ['sine', 0.5, 0.28]],
    filterBase: 340, filterRange: 1850, filterQ: 2.0, drive: 1.85, lfoDepth: 0.10,
    turbo: { baseHz: 1350, topHz: 3600, vol: 0.14 },
  },
  // Dual motor stealth drive
  ghostline: {
    baseHz: 66, maxHz: 538,
    harmonics: [['sine', 1, 0.39], ['sine', 1.008, 0.12], ['triangle', 2, 0.10], ['sine', 0.5, 0.32]],
    filterBase: 270, filterRange: 1350, filterQ: 1.4, drive: 1.15, lfoDepth: 0.09,
    electric: true,
  },
  // Ultra-high-RPM turbine/formula edge
  icebreaker: {
    baseHz: 67, maxHz: 322,
    harmonics: [['sawtooth', 1, 0.40], ['triangle', 2, 0.34], ['sine', 3, 0.18], ['sine', 0.5, 0.24]],
    filterBase: 390, filterRange: 2150, filterQ: 2.1, drive: 1.35, lfoDepth: 0.08,
  },
};

const clamp = (v: number, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v));

const MASTER_VOL = 0.36;
const BUS_ENGINE = 0.38;
const BUS_SURFACE = 0.24;
const BUS_SFX = 0.42;
const BUS_UI = 0.30;

function makeDistortionCurve(amount: number) {
  const n = 256;
  const curve = new Float32Array(n);
  const k = Math.max(0.1, amount) * 3.0;
  for (let i = 0; i < n; i++) {
    const x = (i * 2) / n - 1;
    curve[i] = Math.tanh(x * k) / Math.tanh(k);
  }
  return curve;
}

interface EngineRig {
  groupGain: GainNode;
  filter: BiquadFilterNode;
  oscs: { osc: OscillatorNode; mult: number }[];
  lfo: OscillatorNode;
  lfoGain: GainNode;
  turboOsc: OscillatorNode | null;
  turboGain: GainNode | null;
  boostSrc: AudioBufferSourceNode;
  boostFilter: BiquadFilterNode;
  boostGain: GainNode;
}

interface SurfaceNode {
  filter: BiquadFilterNode;
  gain: GainNode;
}

export class InkAudio {
  muted = false;
  maxSpeed = 26;

  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private engineBus!: GainNode;
  private surfaceBus!: GainNode;
  private sfxBus!: GainNode;
  private uiBus!: GainNode;
  private whiteNoise!: AudioBuffer;
  private pinkNoise!: AudioBuffer;

  private car: CarId = 'raven_gt';
  private surface: Surface = 'snow';
  private rig: EngineRig | null = null;
  private surfaces = new Map<Surface | 'drift', SurfaceNode>();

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
  private revSmooth = 0;

  // Kept for constructor compatibility with game.ts
  constructor(_base = './audio/') {}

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

    // Gentle high-cut filter + soft limiter keeps everything silky and clip-free
    const silk = this.ctx.createBiquadFilter();
    silk.type = 'lowpass';
    silk.frequency.value = 13500;
    silk.Q.value = 0.5;

    const comp = this.ctx.createDynamicsCompressor();
    comp.threshold.value = -16;
    comp.knee.value = 14;
    comp.ratio.value = 4;
    comp.attack.value = 0.008;
    comp.release.value = 0.22;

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
    this.master.connect(silk).connect(comp).connect(this.ctx.destination);

    this.buildNoiseBuffers();
    this.buildSurfaces();
    this.buildEngineRig(this.car);
  }

  private buildNoiseBuffers() {
    const ctx = this.ctx!;
    const len = ctx.sampleRate * 2;
    this.whiteNoise = ctx.createBuffer(1, len, ctx.sampleRate);
    this.pinkNoise = ctx.createBuffer(1, len, ctx.sampleRate);
    const w = this.whiteNoise.getChannelData(0);
    const p = this.pinkNoise.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0;
    for (let i = 0; i < len; i++) {
      const n = Math.random() * 2 - 1;
      w[i] = n;
      b0 = 0.997 * b0 + n * 0.029;
      b1 = 0.985 * b1 + n * 0.032;
      b2 = 0.950 * b2 + n * 0.048;
      p[i] = (b0 + b1 + b2 + n * 0.18) * 1.4;
    }
  }

  private buildSurfaces() {
    const ctx = this.ctx!;
    const defs: [Surface | 'drift', BiquadFilterType, number, number, boolean][] = [
      ['asphalt', 'bandpass', 240, 0.9, true],
      ['snow', 'bandpass', 880, 0.85, true],
      ['ice', 'bandpass', 3100, 1.8, false],
      ['gravel', 'bandpass', 1500, 1.2, false],
      ['drift', 'bandpass', 1120, 4.2, false],
    ];
    for (const [name, type, freq, Q, usePink] of defs) {
      const src = ctx.createBufferSource();
      src.buffer = usePink ? this.pinkNoise : this.whiteNoise;
      src.loop = true;
      const filter = ctx.createBiquadFilter();
      filter.type = type;
      filter.frequency.value = freq;
      filter.Q.value = Q;
      const gain = ctx.createGain();
      gain.gain.value = 0;
      src.connect(filter).connect(gain).connect(this.surfaceBus);
      src.start(ctx.currentTime, Math.random() * 1.5);
      this.surfaces.set(name, { filter, gain });
    }
  }

  private tearDownEngineRig() {
    const ctx = this.ctx;
    const old = this.rig;
    this.rig = null;
    if (!ctx || !old) return;
    const now = ctx.currentTime;
    try {
      old.groupGain.gain.cancelScheduledValues(now);
      old.groupGain.gain.setTargetAtTime(0, now, 0.025);
      const stopAt = now + 0.1;
      for (const o of old.oscs) o.osc.stop(stopAt);
      old.lfo.stop(stopAt);
      old.turboOsc?.stop(stopAt);
      old.boostSrc.stop(stopAt);
    } catch { /* already stopped */ }
  }

  private buildEngineRig(id: CarId) {
    const ctx = this.ctx;
    if (!ctx) return;
    this.tearDownEngineRig();
    const spec = CAR_SYNTH[id];

    const groupGain = ctx.createGain();
    groupGain.gain.value = 0;

    const shaper = ctx.createWaveShaper();
    shaper.curve = makeDistortionCurve(spec.drive);
    shaper.oversample = '2x';

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = spec.filterBase;
    filter.Q.value = spec.filterQ;

    const mix = ctx.createGain();
    mix.gain.value = 0.52;

    mix.connect(shaper).connect(filter).connect(groupGain).connect(this.engineBus);

    // Subtle cylinder-firing LFO modulation on mix gain
    const lfo = ctx.createOscillator();
    lfo.type = 'sine';
    lfo.frequency.value = spec.baseHz * 0.5;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = spec.lfoDepth * 0.18;
    lfo.connect(lfoGain).connect(mix.gain);
    lfo.start();

    const oscs: { osc: OscillatorNode; mult: number }[] = [];
    // Combustion pulse trains retain a distinct firing rhythm as load changes.
    const order = {raven_gt:4, ironclad:4, polar_x:3, volt_v12:1, blizzard_rs:2, frostbite:2, ghostline:1, icebreaker:5}[id];
    const real = new Float32Array(25), imag = new Float32Array(25);
    for (let n=1; n<imag.length; n++) {
      const phase = n * (spec.drive * .31 + Math.sin(n*order)*.14);
      const strength = (n % order === 0 ? 1.4 : .76) / Math.pow(n,.91);
      real[n] = Math.sin(phase)*strength;
      imag[n] = Math.cos(phase)*strength;
    }
    const pulses = ctx.createPeriodicWave(real,imag);
    for (const [type, mult, weight] of spec.harmonics) {
      const osc = ctx.createOscillator();
      if (!spec.electric && mult===1) osc.setPeriodicWave(pulses);
      else osc.type = type;
      osc.frequency.value = spec.baseHz * mult;
      const g = ctx.createGain();
      g.gain.value = weight;
      osc.connect(g).connect(mix);
      osc.start();
      oscs.push({ osc, mult });
    }

    let turboOsc: OscillatorNode | null = null;
    let turboGain: GainNode | null = null;
    if (spec.turbo) {
      turboOsc = ctx.createOscillator();
      turboOsc.type = 'sine';
      turboOsc.frequency.value = spec.turbo.baseHz;
      turboGain = ctx.createGain();
      turboGain.gain.value = 0;
      turboOsc.connect(turboGain).connect(groupGain);
      turboOsc.start();
    }

    const boostSrc = ctx.createBufferSource();
    boostSrc.buffer = this.pinkNoise;
    boostSrc.loop = true;
    const boostFilter = ctx.createBiquadFilter();
    boostFilter.type = 'bandpass';
    boostFilter.frequency.value = 520;
    boostFilter.Q.value = 1.4;
    const boostGain = ctx.createGain();
    boostGain.gain.value = 0;
    boostSrc.connect(boostFilter).connect(boostGain).connect(groupGain);
    boostSrc.start();

    this.rig = { groupGain, filter, oscs, lfo, lfoGain, turboOsc, turboGain, boostSrc, boostFilter, boostGain };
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
    this.revSmooth = 0;
    this.wasActive = false;
    this.wasBoosting = false;
    this.wasHandbrake = false;
    if (this.ctx) {
      this.startGraceUntil = this.ctx.currentTime + 0.45;
      if (this.rig) {
        this.rig.groupGain.gain.cancelScheduledValues(this.ctx.currentTime);
        this.rig.groupGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.05);
      }
      for (const s of this.surfaces.values()) {
        s.gain.gain.cancelScheduledValues(this.ctx.currentTime);
        s.gain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.05);
      }
    }
  }

  /** Call when the player picks a car. */
  setCar(id: CarId) {
    if (id === this.car) return;
    this.car = id;
    this.resetState();
    if (this.ctx) this.buildEngineRig(id);
  }

  /** Call every frame. */
  updateEngine(speed: number, boosting: boolean, active: boolean, opts: EngineOptions = {}) {
    const ctx = this.ctx;
    if (!ctx || !this.rig) return;
    if (opts.surface) this.surface = opts.surface;

    const now = ctx.currentTime;
    const rig = this.rig;

    if (!active) {
      if (this.wasActive) {
        this.ramp(rig.groupGain.gain, 0, 0.09);
        for (const s of this.surfaces.values()) this.ramp(s.gain.gain, 0, 0.09);
      }
      this.wasActive = false;
      this.wasBoosting = this.wasHandbrake = false;
      this.lastSpeed = speed;
      this.throttle *= 0.85;
      return;
    }

    if (!this.wasActive) {
      this.wasActive = true;
      this.startGraceUntil = Math.max(this.startGraceUntil, now + 0.4);
      this.lastSpeed = speed;
      this.gear = 0;
      this.throttle = 0;
      this.revSmooth = 0;
    }

    const inGrace = now < this.startGraceUntil;
    const fadeIn = inGrace ? clamp(1 - (this.startGraceUntil - now) / 0.4, 0.08, 1) : 1;

    const ratio = clamp(Math.abs(speed) / this.maxSpeed);
    const guess = speed > this.lastSpeed + 0.001 ? 1 : ratio > 0.05 ? 0.55 : 0;
    const target = opts.throttle ?? guess;
    const before = this.throttle;
    this.throttle += (target - this.throttle) * 0.1;
    this.lastSpeed = speed;

    const spec = CAR_SYNTH[this.car];
    let targetRev = ratio;

    // 5-speed automatic gearbox with hysteresis for non-electric cars
    if (!spec.electric) {
      const gears = 5;
      let gear = Math.min(gears - 1, Math.floor(ratio * gears));
      if (gear < this.gear && ratio * gears > this.gear - 0.16) gear = this.gear;
      if (gear !== this.gear) {
        if (!inGrace && gear > this.gear && ratio > 0.12) {
          this.playGearShift(!!spec.turbo);
        }
        this.gear = gear;
      }
      const inGear = clamp(ratio * gears - gear);
      targetRev = ratio < 0.02 ? 0 : clamp(0.24 + inGear * 0.39 + gear * 0.083 + (boosting ? 0.14 : 0));
    } else {
      targetRev = clamp(ratio + (boosting ? 0.18 : 0));
    }

    this.revSmooth += (targetRev - this.revSmooth) * 0.14;
    const freq = spec.baseHz + (spec.maxHz - spec.baseHz) * this.revSmooth;

    for (const o of rig.oscs) {
      this.ramp(o.osc.frequency, freq * o.mult, 0.045);
    }
    this.ramp(rig.lfo.frequency, freq * (spec.electric ? .018 : .25), 0.05);

    const load = 0.42 + 0.58 * this.throttle;
    const idleAtten = ratio < 0.03 ? 0.42 : 1.0;
    this.ramp(rig.groupGain.gain, load * idleAtten * fadeIn * 0.49, inGrace ? 0.12 : 0.06);

    const cutoff = spec.filterBase + spec.filterRange * (this.revSmooth * 0.72 + this.throttle * 0.28 + (boosting ? 0.22 : 0));
    this.ramp(rig.filter.frequency, cutoff, 0.06);

    if (rig.turboOsc && rig.turboGain && spec.turbo) {
      const tFreq = spec.turbo.baseHz + (spec.turbo.topHz - spec.turbo.baseHz) * this.revSmooth;
      this.ramp(rig.turboOsc.frequency, tFreq, 0.08);
      this.ramp(rig.turboGain.gain, this.throttle * this.revSmooth * spec.turbo.vol * fadeIn * (boosting ? 1.55 : 1), 0.14);
    }

    if (!inGrace && boosting && !this.wasBoosting) this.playBoostShot();
    this.wasBoosting = boosting;
    this.ramp(rig.boostGain.gain, boosting ? 0.30 * fadeIn : 0, 0.12);
    this.ramp(rig.boostFilter.frequency, 480 + this.revSmooth * 920, 0.1);

    if (!inGrace && !boosting && before > 0.7 && target < 0.2 && ratio > 0.36 && now - this.lastDecel > 2.2) {
      this.lastDecel = now;
      if (!spec.electric) this.playDecelBurble();
    }

    const slip = clamp(opts.slip ?? 0);
    for (const [name, s] of this.surfaces.entries()) {
      if (name === 'drift') {
        this.ramp(s.gain.gain, slip * ratio * fadeIn * 0.38, 0.09);
        this.ramp(s.filter.frequency, 920 + slip * 480 + ratio * 240, 0.08);
      } else {
        const vol = name === this.surface ? ratio * fadeIn * 0.34 : 0;
        this.ramp(s.gain.gain, vol, 0.12);
        const baseF = name === 'asphalt' ? 200 : name === 'snow' ? 760 : name === 'ice' ? 2600 : 1250;
        this.ramp(s.filter.frequency, baseF + ratio * (name === 'ice' ? 1400 : 520), 0.09);
      }
    }

    const hb = !!opts.handbrake;
    if (!inGrace && hb && !this.wasHandbrake) this.playHandbrake();
    this.wasHandbrake = hb;
  }

  /** strength is 0..1 and only matters for 'impact'. */
  play(type: SoundKind, strength = 0.5) {
    if (!this.ctx || this.muted) return;
    switch (type) {
      case 'boost': this.playBoostShot(); break;
      case 'impact': this.playImpact(clamp(strength)); break;
      case 'click': this.tone(680, 420, 0.045, 'triangle', 0.18, this.uiBus); break;
      case 'menu_move': this.tone(520, 620, 0.04, 'sine', 0.14, this.uiBus); break;
      case 'confirm':
        this.tone(523.25, 523.25, 0.08, 'triangle', 0.22, this.uiBus, 0);
        this.tone(659.25, 659.25, 0.12, 'triangle', 0.24, this.uiBus, 0.06);
        break;
      case 'transition':
        this.noiseBurst(0.18, 500, 2200, 0.14, this.uiBus, 'bandpass', 1.4);
        break;
      case 'pickup':
        this.tone(587.33, 587.33, 0.08, 'sine', 0.24, this.uiBus, 0);
        this.tone(880, 880, 0.10, 'sine', 0.22, this.uiBus, 0.06);
        this.tone(1174.66, 1174.66, 0.16, 'triangle', 0.18, this.uiBus, 0.12);
        break;
      case 'frost':
        this.noiseBurst(0.32, 4200, 1400, 0.22, this.sfxBus, 'bandpass', 2.4);
        this.tone(1480, 920, 0.26, 'sine', 0.18, this.sfxBus);
        break;
      case 'shield':
        this.tone(240, 480, 0.28, 'sine', 0.22, this.sfxBus);
        this.tone(360, 720, 0.24, 'triangle', 0.14, this.sfxBus, 0.04);
        break;
      case 'elim':
        this.tone(320, 90, 0.34, 'sawtooth', 0.24, this.sfxBus);
        this.noiseBurst(0.28, 900, 220, 0.28, this.sfxBus, 'lowpass', 1.2);
        break;
      case 'countdown_beep':
        this.tone(520, 520, 0.12, 'triangle', 0.26, this.uiBus);
        break;
      case 'countdown_go':
        this.tone(784, 784, 0.14, 'triangle', 0.28, this.uiBus, 0);
        this.tone(1046.5, 1046.5, 0.32, 'triangle', 0.30, this.uiBus, 0.05);
        break;
      case 'win':
        [523.25, 659.25, 783.99, 1046.5].forEach((f, i) =>
          this.tone(f, f, 0.36, 'triangle', 0.22, this.uiBus, i * 0.08),
        );
        break;
      case 'lose':
        [392.0, 349.23, 311.13, 261.63].forEach((f, i) =>
          this.tone(f, f * 0.96, 0.32, 'triangle', 0.20, this.uiBus, i * 0.11),
        );
        break;
    }
  }

  private playGearShift(hasTurbo: boolean) {
    if (!this.ctx) return;
    // Brief subtle cut on the engine bus
    const now = this.ctx.currentTime;
    if (this.rig) {
      this.rig.groupGain.gain.setTargetAtTime(0.18, now, 0.012);
      this.rig.groupGain.gain.setTargetAtTime(0.55, now + 0.05, 0.045);
    }
    if (hasTurbo) {
      // Soft blow-off valve flutter
      this.noiseBurst(0.11, 3200, 1400, 0.14, this.sfxBus, 'bandpass', 3.0);
    } else {
      this.noiseBurst(0.06, 900, 420, 0.12, this.sfxBus, 'bandpass', 1.6);
    }
  }

  private playBoostShot() {
    if (!this.ctx || this.ctx.currentTime - this.lastBoostShot < 0.8) return;
    this.lastBoostShot = this.ctx.currentTime;
    this.noiseBurst(0.36, 320, 1900, 0.28, this.sfxBus, 'bandpass', 1.2);
    this.tone(180, 560, 0.26, 'sawtooth', 0.14, this.sfxBus);
  }

  private playDecelBurble() {
    for (let i = 0; i < 3; i++) {
      this.noiseBurst(0.055, 240, 120, 0.12 - i * 0.02, this.sfxBus, 'lowpass', 1.8, i * 0.075);
    }
  }

  private playHandbrake() {
    this.noiseBurst(0.22, 1300, 820, 0.22, this.surfaceBus, 'bandpass', 3.5);
  }

  private playImpact(strength: number) {
    if (!this.ctx || this.ctx.currentTime - this.lastImpact < 0.14) return;
    this.lastImpact = this.ctx.currentTime;
    this.tone(140 - strength * 35, 38, 0.14 + strength * 0.14, 'triangle', 0.26 + strength * 0.28, this.sfxBus);
    this.noiseBurst(0.1 + strength * 0.14, 1600 + strength * 1200, 260, 0.16 + strength * 0.26, this.sfxBus, 'lowpass', 1.0);
  }

  private tone(
    f0: number,
    f1: number,
    dur: number,
    type: OscillatorType,
    vol: number,
    bus: GainNode,
    delay = 0,
  ) {
    const ctx = this.ctx!;
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(f0, t0);
    if (f1 !== f0) osc.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(vol, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g).connect(bus);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  private noiseBurst(
    dur: number,
    f0: number,
    f1: number,
    vol: number,
    bus: GainNode,
    type: BiquadFilterType = 'bandpass',
    Q = 1.5,
    delay = 0,
  ) {
    const ctx = this.ctx!;
    const t0 = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = this.whiteNoise;
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.setValueAtTime(f0, t0);
    if (f1 !== f0) filter.frequency.exponentialRampToValueAtTime(Math.max(40, f1), t0 + dur);
    filter.Q.value = Q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(vol, t0 + 0.014);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(filter).connect(g).connect(bus);
    src.start(t0, Math.random() * 1.2);
    src.stop(t0 + dur + 0.02);
  }

  private ramp(param: AudioParam, value: number, time = 0.06) {
    param.setTargetAtTime(value, this.ctx!.currentTime, time);
  }
}
