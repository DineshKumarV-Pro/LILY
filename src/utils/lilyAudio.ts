// Gentle procedural harmonic soundscape & note chime using Web Audio API

const PENTATONIC_HZ = [261.63, 293.66, 329.63, 392.0, 440.0, 523.25, 587.33, 659.25];

class LilyAudioEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private padOscs: OscillatorNode[] = [];
  private active = false;
  private stepTimer: number | null = null;
  private noteIdx = 0;

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!this.ctx) {
      this.ctx = new AudioCtx();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.0001;
      this.master.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  start(): boolean {
    const ctx = this.ensureContext();
    if (!ctx || !this.master) return false;
    if (this.active) return true;
    this.active = true;

    const now = ctx.currentTime;
    this.master.gain.cancelScheduledValues(now);
    this.master.gain.setValueAtTime(Math.max(0.0001, this.master.gain.value), now);
    this.master.gain.exponentialRampToValueAtTime(0.18, now + 1.6);

    // Warm, hushed harmonic pad (Fmaj7 chord)
    const freqs = [174.61, 220.0, 261.63, 329.63];
    this.padOscs = freqs.map((f, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const filter = ctx.createBiquadFilter();
      osc.type = i % 2 === 0 ? 'sine' : 'triangle';
      osc.frequency.value = f;
      filter.type = 'lowpass';
      filter.frequency.value = 520;
      gain.gain.value = 0.06 / (i + 1);
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.master!);
      osc.start();
      return osc;
    });

    this.scheduleNextChime();
    return true;
  }

  private scheduleNextChime() {
    if (!this.active) return;
    this.playBell(PENTATONIC_HZ[this.noteIdx % PENTATONIC_HZ.length], 0.05);
    this.noteIdx = (this.noteIdx + 3) % PENTATONIC_HZ.length;
    const delay = 2200 + Math.random() * 2400;
    this.stepTimer = window.setTimeout(() => this.scheduleNextChime(), delay);
  }

  playBell(freq = 523.25, peak = 0.07) {
    if (!this.active || !this.ctx || !this.master) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const env = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now);
    env.gain.setValueAtTime(0.0001, now);
    env.gain.exponentialRampToValueAtTime(peak, now + 0.04);
    env.gain.exponentialRampToValueAtTime(0.0001, now + 2.8);
    osc.connect(env);
    env.connect(this.master);
    osc.start(now);
    osc.stop(now + 3.0);
  }

  playNoteTransition(index: number) {
    if (!this.active) return;
    const freq = PENTATONIC_HZ[(index + 2) % PENTATONIC_HZ.length];
    this.playBell(freq, 0.09);
  }

  stop() {
    this.active = false;
    if (this.stepTimer !== null) {
      clearTimeout(this.stepTimer);
      this.stepTimer = null;
    }
    if (this.ctx && this.master) {
      const now = this.ctx.currentTime;
      this.master.gain.cancelScheduledValues(now);
      this.master.gain.setValueAtTime(Math.max(0.0001, this.master.gain.value), now);
      this.master.gain.exponentialRampToValueAtTime(0.0001, now + 0.6);
    }
    const oscs = this.padOscs;
    this.padOscs = [];
    window.setTimeout(() => {
      for (const osc of oscs) {
        try {
          osc.stop();
          osc.disconnect();
        } catch {
          // already stopped
        }
      }
    }, 650);
  }
}

export const lilyAudio = new LilyAudioEngine();
