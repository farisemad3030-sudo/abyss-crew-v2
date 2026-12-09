export class SoundManager {
  private static readonly STORAGE_KEY = 'abyss_muted';
  private static readonly MASTER_VOLUME = 0.85;

  private muted: boolean;
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private ambientStarted = false;
  private tensionLevel = 0;
  private tensionTimer: number | null = null;

  private readonly handleUserGesture = (): void => {
    this.unlock();
  };

  constructor() {
    this.muted = SoundManager.loadMuted();
    try {
      if (typeof window !== 'undefined') {
        window.addEventListener('pointerdown', this.handleUserGesture, { passive: true });
        window.addEventListener('keydown', this.handleUserGesture, { passive: true });
      }
    } catch {
      // ignore
    }
  }

  isMuted(): boolean {
    return this.muted;
  }

  toggleMute(): boolean {
    this.muted = !this.muted;
    try {
      localStorage.setItem(SoundManager.STORAGE_KEY, this.muted ? 'true' : 'false');
    } catch {
      // ignore
    }
    try {
      if (this.masterGain) {
        this.masterGain.gain.value = this.muted ? 0 : SoundManager.MASTER_VOLUME;
      }
    } catch {
      // ignore
    }
    return this.muted;
  }

  unlock(): void {
    try {
      this.getOrCreateContext();
    } catch {
      // ignore
    }
  }

  playClick(): void {
    this.tone(860, 0, 0.06, 'triangle', 0.09);
  }

  playTaskOpen(): void {
    this.tone(523.25, 0, 0.12, 'sine', 0.11);
    this.tone(783.99, 0.06, 0.18, 'sine', 0.11);
  }

  playTaskSuccess(): void {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, idx) => {
      this.tone(freq, idx * 0.065, idx === notes.length - 1 ? 0.26 : 0.15, 'sine', 0.12);
    });
  }

  playTaskFail(): void {
    const notes = [360, 300, 230];
    notes.forEach((freq, idx) => {
      this.tone(freq, idx * 0.1, 0.2, 'triangle', 0.11);
    });
  }

  playRoleReveal(isSaboteur: boolean): void {
    const notes = isSaboteur ? [329.63, 261.63, 207.65] : [523.25, 659.25, 783.99];
    notes.forEach((freq, idx) => {
      this.tone(freq, idx * 0.1, 0.26, isSaboteur ? 'triangle' : 'sine', 0.12);
    });
  }

  playGameOver(crewWon: boolean): void {
    const notes = crewWon ? [523.25, 659.25, 783.99, 1046.5] : [392, 349.23, 311.13, 246.94];
    notes.forEach((freq, idx) => {
      this.tone(
        freq,
        idx * 0.12,
        idx === notes.length - 1 ? 0.45 : 0.25,
        crewWon ? 'sine' : 'triangle',
        0.12
      );
    });
  }

  playBell(): void {
    this.tone(987.77, 0, 0.35, 'sine', 0.16);
    this.tone(1318.5, 0.08, 0.4, 'sine', 0.13);
  }

  playAlarm(): void {
    this.tone(440, 0, 0.16, 'sawtooth', 0.08);
    this.tone(330, 0.18, 0.2, 'sawtooth', 0.08);
  }

  playCannon(): void {
    this.tone(110, 0, 0.32, 'sawtooth', 0.18);
    this.tone(65, 0.05, 0.42, 'triangle', 0.18);
  }

  setTension(level: number): void {
    this.tensionLevel = Math.max(0, Math.min(1, level));
    if (this.tensionLevel > 0.25 && this.tensionTimer === null) {
      this.tensionTimer = window.setInterval(() => {
        if (this.muted || this.tensionLevel <= 0.25) return;
        this.tone(72, 0, 0.18, 'sine', 0.06 + this.tensionLevel * 0.06);
      }, 1100);
    } else if (this.tensionLevel <= 0.25 && this.tensionTimer !== null) {
      clearInterval(this.tensionTimer);
      this.tensionTimer = null;
    }
  }

  private startOceanAmbience(ctx: AudioContext, master: GainNode): void {
    if (this.ambientStarted) return;
    this.ambientStarted = true;
    try {
      const bufferSize = ctx.sampleRate * 2;
      const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      let lastOut = 0;
      for (let i = 0; i < bufferSize; i++) {
        const white = Math.random() * 2 - 1;
        data[i] = (lastOut + 0.02 * white) / 1.02;
        lastOut = data[i]!;
        data[i]! *= 1.8;
      }
      const noise = ctx.createBufferSource();
      noise.buffer = buffer;
      noise.loop = true;

      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 340;

      const gain = ctx.createGain();
      gain.gain.value = 0.045;

      noise.connect(filter);
      filter.connect(gain);
      gain.connect(master);
      noise.start();
    } catch {
      // ignore
    }
  }

  private tone(
    frequency: number,
    delay: number,
    duration: number,
    type: OscillatorType,
    volume: number
  ): void {
    if (this.muted) return;
    try {
      const ctx = this.getOrCreateContext();
      if (!ctx || !this.masterGain) return;
      const startTime = ctx.currentTime + delay;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(frequency, startTime);
      gain.gain.setValueAtTime(0, startTime);
      gain.gain.linearRampToValueAtTime(volume, startTime + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(startTime);
      osc.stop(startTime + duration + 0.04);
    } catch {
      // never throw
    }
  }

  private getOrCreateContext(): AudioContext | null {
    try {
      if (this.ctx) {
        if (this.ctx.state !== 'running') {
          void this.ctx.resume().catch(() => undefined);
        }
        return this.ctx;
      }
      const scope = globalThis as unknown as {
        AudioContext?: typeof AudioContext;
        webkitAudioContext?: typeof AudioContext;
      };
      const Ctor = scope.AudioContext ?? scope.webkitAudioContext;
      if (!Ctor) return null;
      this.ctx = new Ctor();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : SoundManager.MASTER_VOLUME;
      this.masterGain.connect(this.ctx.destination);
      this.startOceanAmbience(this.ctx, this.masterGain);
      if (this.ctx.state !== 'running') {
        void this.ctx.resume().catch(() => undefined);
      }
      return this.ctx;
    } catch {
      this.ctx = null;
      this.masterGain = null;
      return null;
    }
  }

  private static loadMuted(): boolean {
    try {
      const v = localStorage.getItem(SoundManager.STORAGE_KEY);
      return v === 'true' || v === '1';
    } catch {
      return false;
    }
  }
}
