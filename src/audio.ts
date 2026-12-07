/** Звуки й музика синтезом на WebAudio — без файлів, легка збірка. */

type Snd = Record<string, number>;

/** Мінімальний інтервал між однаковими звуками, с */
const GAP: Record<string, number> = {
  shoot: 0.07,
  rocket: 0.12,
  hit: 0.06,
  die: 0.05,
  coin: 0.035,
  boom: 0.09,
  hurt: 0.15,
  spit: 0.2,
  snipe: 0.15,
  flame: 0.18,
  zap: 0.1,
  medic: 0.3,
  blade: 0.08,
  charge: 0.3,
};
const MUSIC_VOL = 0.18;
const BPM = 128;
/** Бас (мі-мінор пентатоніка) — 16 вісімок, 0 — пауза */
const BASS = [40, 0, 40, 43, 0, 40, 45, 0, 38, 0, 38, 43, 0, 38, 47, 45];
const LEAD = [64, 0, 67, 0, 69, 0, 67, 64, 62, 0, 64, 0, 67, 0, 0, 0, 64, 0, 67, 0, 71, 0, 69, 67, 69, 0, 67, 0, 64, 0, 0, 0];

const midi = (n: number) => 440 * Math.pow(2, (n - 69) / 12);

class Audio {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private sfxBus: GainNode | null = null;
  private musicBus: GainNode | null = null;
  private noiseBuf: AudioBuffer | null = null;
  private last: Record<string, number> = {};
  private coinCombo = 0;
  private userMuted = false;
  private portalMuted = false;
  private paused = false;
  private musicOn = false;
  private nextNote = 0;
  private step = 0;
  /** Напруга музики: 1 — бос (додається барабан щільніше) */
  intensity = 0;

  /** Створити контекст після першого жесту (вимога браузерів) */
  unlock(): void {
    if (!this.ctx) {
      try {
        this.ctx = new AudioContext();
      } catch {
        return;
      }
      const c = this.ctx;
      this.master = c.createGain();
      this.master.connect(c.destination);
      this.sfxBus = c.createGain();
      this.sfxBus.gain.value = 0.7;
      this.sfxBus.connect(this.master);
      this.musicBus = c.createGain();
      this.musicBus.gain.value = MUSIC_VOL;
      this.musicBus.connect(this.master);
      const len = c.sampleRate;
      this.noiseBuf = c.createBuffer(1, len, c.sampleRate);
      const d = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      this.applyMute();
    }
    if (this.ctx.state === 'suspended' && !this.paused) void this.ctx.resume();
  }

  setMuted(m: boolean): void {
    this.userMuted = m;
    this.applyMute();
  }
  setPortalMuted(m: boolean): void {
    this.portalMuted = m;
    this.applyMute();
  }
  setPaused(p: boolean): void {
    this.paused = p;
    if (!this.ctx) return;
    if (p) void this.ctx.suspend();
    else void this.ctx.resume();
  }
  private applyMute(): void {
    if (this.master) this.master.gain.value = this.userMuted || this.portalMuted ? 0 : 1;
  }

  music(on: boolean): void {
    this.musicOn = on;
    if (on && this.ctx) this.nextNote = this.ctx.currentTime + 0.1;
  }

  /** Викликати щокадру: планує ноти музики трохи наперед */
  tick(): void {
    const c = this.ctx;
    if (!c || !this.musicOn || this.paused) return;
    const eighth = 60 / BPM / 2;
    if (this.nextNote < c.currentTime) this.nextNote = c.currentTime + 0.05;
    while (this.nextNote < c.currentTime + 0.2) {
      const t = this.nextNote;
      const s = this.step;
      const b = BASS[s % 16];
      if (b) this.note(midi(b), t, eighth * 0.9, 'triangle', 0.5, this.musicBus!);
      if (s % 4 === 0) this.kick(t);
      if (s % 2 === 1) this.hat(t, 0.08);
      if (this.intensity > 0 && s % 8 === 4) this.snare(t);
      const l = LEAD[s % 32];
      if (l && (this.intensity > 0 || s % 64 >= 32)) this.note(midi(l), t, eighth * 0.8, 'square', 0.1, this.musicBus!);
      this.nextNote += eighth;
      this.step++;
    }
  }

  /** Звуки з лічильників гри за кадр */
  consume(snd: Snd): void {
    for (const k of Object.keys(snd)) {
      if (snd[k] > 0) this.play(k);
      snd[k] = 0;
    }
  }

  play(name: string): void {
    const c = this.ctx;
    if (!c || this.paused) return;
    const now = c.currentTime;
    const gap = GAP[name] ?? 0;
    if (gap && now - (this.last[name] ?? -1) < gap) return;
    if (name === 'coin') this.coinCombo = now - (this.last.coin ?? -1) < 0.4 ? Math.min(12, this.coinCombo + 1) : 0;
    this.last[name] = now;
    const o = this.sfxBus!;
    switch (name) {
      case 'shoot':
        this.sweep(900 + Math.random() * 200, 380, now, 0.06, 'square', 0.05, o);
        break;
      case 'rocket':
        this.noise(now, 0.18, 0.12, 1800, 'bandpass', o);
        this.sweep(260, 90, now, 0.18, 'sawtooth', 0.06, o);
        break;
      case 'hit':
        this.noise(now, 0.03, 0.06, 3000, 'highpass', o);
        break;
      case 'die':
        this.sweep(520 + Math.random() * 120, 140, now, 0.12, 'triangle', 0.12, o);
        break;
      case 'coin': {
        const f = 1100 * Math.pow(2, this.coinCombo / 12);
        this.note(f, now, 0.05, 'sine', 0.12, o);
        this.note(f * 1.5, now + 0.04, 0.07, 'sine', 0.1, o);
        break;
      }
      case 'boom':
        this.noise(now, 0.35, 0.3, 700, 'lowpass', o);
        this.sweep(140, 40, now, 0.3, 'sine', 0.3, o);
        break;
      case 'hurt':
        this.sweep(240, 110, now, 0.1, 'square', 0.06, o);
        break;
      case 'spit':
        this.sweep(300, 700, now, 0.12, 'sawtooth', 0.05, o);
        break;
      case 'lost':
        this.sweep(420, 90, now, 0.35, 'sawtooth', 0.1, o);
        break;
      case 'recruit':
        this.arp([660, 880, 1320], now, 0.06, 'square', 0.07);
        break;
      case 'merge':
        this.arp([523, 784, 1047, 1568], now, 0.05, 'triangle', 0.12);
        break;
      case 'gate':
        this.arp([523, 659, 784, 1047, 1319], now, 0.07, 'square', 0.08);
        break;
      case 'wave':
        this.arp([392, 523, 659], now, 0.1, 'triangle', 0.14);
        break;
      case 'heal':
        this.sweep(400, 1200, now, 0.3, 'sine', 0.12, o);
        break;
      case 'boss':
        this.sweep(110, 45, now, 1.1, 'sawtooth', 0.18, o);
        this.noise(now, 0.8, 0.15, 400, 'lowpass', o);
        break;
      case 'bossDown':
        this.arp([523, 659, 784, 1047, 784, 1047, 1319], now, 0.09, 'square', 0.1);
        break;
      case 'over':
        this.arp([392, 330, 262, 196], now, 0.18, 'triangle', 0.16);
        break;
      case 'buy':
        this.arp([784, 1175], now, 0.07, 'square', 0.08);
        break;
      case 'deny':
        this.note(140, now, 0.15, 'square', 0.08, o);
        break;
      case 'click':
        this.note(1200, now, 0.03, 'triangle', 0.08, o);
        break;
      case 'snipe':
        this.noise(now, 0.12, 0.16, 2400, 'bandpass', o);
        this.sweep(1600, 200, now, 0.14, 'sawtooth', 0.06, o);
        break;
      case 'flame':
        this.noise(now, 0.2, 0.07, 900, 'lowpass', o);
        break;
      case 'zap':
        this.sweep(2200, 600, now, 0.09, 'sawtooth', 0.05, o);
        this.noise(now, 0.08, 0.06, 5000, 'highpass', o);
        break;
      case 'medic':
        this.note(1320, now, 0.08, 'sine', 0.06, o);
        this.note(1760, now + 0.06, 0.1, 'sine', 0.05, o);
        break;
      case 'blade':
        this.sweep(1800, 900, now, 0.06, 'triangle', 0.05, o);
        break;
      case 'charge':
        this.sweep(120, 260, now, 0.5, 'sawtooth', 0.06, o);
        break;
      case 'levelup':
        this.arp([523, 659, 784, 1047, 1319, 1568], now, 0.055, 'square', 0.09);
        break;
      case 'pick':
        this.arp([784, 1175, 1568], now, 0.06, 'triangle', 0.13);
        break;
      case 'combo':
        this.arp([880, 1109, 1319, 1760], now, 0.045, 'square', 0.08);
        break;
      case 'elite':
        this.sweep(200, 70, now, 0.6, 'square', 0.1, o);
        this.arp([392, 466], now, 0.12, 'triangle', 0.1);
        break;
      case 'chest':
        this.arp([659, 784, 988, 1319, 1568, 1976], now, 0.05, 'triangle', 0.12);
        break;
      case 'power':
        this.arp([523, 784, 1047, 1568], now, 0.05, 'square', 0.1);
        this.sweep(300, 1200, now, 0.3, 'sine', 0.1, o);
        break;
      case 'nuke':
        this.noise(now, 1.2, 0.45, 500, 'lowpass', o);
        this.sweep(160, 30, now, 1.1, 'sine', 0.45, o);
        break;
      case 'warn':
        this.note(880, now, 0.1, 'square', 0.07, o);
        this.note(880, now + 0.18, 0.1, 'square', 0.07, o);
        this.note(880, now + 0.36, 0.1, 'square', 0.07, o);
        break;
      case 'horde':
        this.sweep(90, 60, now, 0.8, 'sawtooth', 0.15, o);
        this.arp([220, 233, 220, 233], now, 0.12, 'square', 0.07);
        break;
      case 'unlock':
        this.arp([523, 659, 784, 1047, 784, 1047, 1319, 1568], now, 0.08, 'square', 0.1);
        break;
    }
  }

  private note(f: number, t: number, dur: number, type: OscillatorType, vol: number, out: AudioNode): void {
    const c = this.ctx!;
    const osc = c.createOscillator();
    const g = c.createGain();
    osc.type = type;
    osc.frequency.value = f;
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(g).connect(out);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  private sweep(f0: number, f1: number, t: number, dur: number, type: OscillatorType, vol: number, out: AudioNode): void {
    const c = this.ctx!;
    const osc = c.createOscillator();
    const g = c.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(f0, t);
    osc.frequency.exponentialRampToValueAtTime(f1, t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(g).connect(out);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  private arp(fs: number[], t: number, step: number, type: OscillatorType, vol: number): void {
    fs.forEach((f, i) => this.note(f, t + i * step, step * 1.6, type, vol, this.sfxBus!));
  }

  private noise(t: number, dur: number, vol: number, freq: number, type: BiquadFilterType, out: AudioNode): void {
    const c = this.ctx!;
    const src = c.createBufferSource();
    src.buffer = this.noiseBuf;
    src.playbackRate.value = 0.8 + Math.random() * 0.4;
    const f = c.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    const g = c.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(f).connect(g).connect(out);
    src.start(t, Math.random() * 0.5);
    src.stop(t + dur + 0.02);
  }

  private kick(t: number): void {
    this.sweep(150, 45, t, 0.18, 'sine', 0.7, this.musicBus!);
  }
  private hat(t: number, vol: number): void {
    this.noise(t, 0.04, vol, 7000, 'highpass', this.musicBus!);
  }
  private snare(t: number): void {
    this.noise(t, 0.12, 0.3, 2500, 'bandpass', this.musicBus!);
  }
}

export const audio = new Audio();
