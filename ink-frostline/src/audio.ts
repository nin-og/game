export type SoundKind = 'click' | 'pickup' | 'boost' | 'frost' | 'impact' | 'elim' | 'win' | 'lose';

export class InkAudio {
  private ctx: AudioContext | null = null;
  private engineOsc: OscillatorNode | null = null;
  private engineGain: GainNode | null = null;
  private ready = false;
  muted = false;

  unlock() {
    if (this.ready) {
      if (this.ctx && this.ctx.state === 'suspended') void this.ctx.resume().catch(() => {});
      return;
    }
    try {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.engineOsc = this.ctx.createOscillator();
      this.engineGain = this.ctx.createGain();
      this.engineOsc.type = 'sawtooth';
      this.engineOsc.frequency.value = 55;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 260;
      this.engineGain.gain.value = 0;
      this.engineOsc.connect(filter).connect(this.engineGain).connect(this.ctx.destination);
      this.engineOsc.start();
      this.ready = true;
    } catch {
      this.ready = false;
    }
  }

  setMuted(m: boolean) {
    this.muted = m;
    if (m && this.engineGain && this.ctx) {
      this.engineGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.05);
    }
  }

  updateEngine(speed: number, boosting: boolean, active: boolean) {
    if (!this.ready || !this.ctx || !this.engineOsc || !this.engineGain) return;
    const now = this.ctx.currentTime;
    if (this.muted || !active) {
      this.engineGain.gain.setTargetAtTime(0, now, 0.08);
      return;
    }
    const ratio = Math.min(1, Math.abs(speed) / 22);
    const freq = 48 + ratio * 125 + (boosting ? 45 : 0);
    this.engineOsc.frequency.setTargetAtTime(freq, now, 0.06);
    this.engineGain.gain.setTargetAtTime(0.018 + ratio * 0.032 + (boosting ? 0.018 : 0), now, 0.08);
  }

  play(type: SoundKind) {
    if (this.muted || !this.ready || !this.ctx) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const tone = (freq: number, endFreq: number, dur: number, vol: number, wave: OscillatorType = 'sine') => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = wave;
      o.frequency.setValueAtTime(freq, now);
      if (endFreq !== freq) o.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + dur);
      g.gain.setValueAtTime(vol, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + dur);
      o.connect(g).connect(ctx.destination);
      o.start(now);
      o.stop(now + dur + 0.02);
    };
    if (type === 'click') tone(520, 680, 0.06, 0.06, 'triangle');
    else if (type === 'pickup') { tone(523, 784, 0.14, 0.09, 'triangle'); setTimeout(() => tone(784, 1046, 0.16, 0.07, 'triangle'), 70); }
    else if (type === 'boost') tone(180, 620, 0.34, 0.11, 'sawtooth');
    else if (type === 'frost') tone(920, 260, 0.24, 0.10, 'triangle');
    else if (type === 'impact') tone(120, 38, 0.22, 0.18, 'triangle');
    else if (type === 'elim') { tone(160, 42, 0.38, 0.22, 'sawtooth'); setTimeout(() => tone(440, 220, 0.28, 0.10, 'triangle'), 90); }
    else if (type === 'win') [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => tone(f, f, 0.26, 0.09, 'triangle'), i * 95));
    else if (type === 'lose') [330, 294, 247, 196].forEach((f, i) => setTimeout(() => tone(f, f, 0.28, 0.09, 'triangle'), i * 110));
  }
}
