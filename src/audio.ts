/** Музика — петлі з Runware (src/assets/audio, scripts/loop_music.py). Звуки — CC0-файли (src/assets/sfx),
 *  поки файл не декодовано (або його немає) — синтез WebAudio. */

type Snd = Record<string, number>;
export type Track = 'menu' | 'meadow' | 'desert' | 'tundra' | 'lava' | 'boss';

/** Петлі: кросфейд уже запечено, тож loop = true без шва. Вантажиться лише потрібний трек. */
const MUSIC = import.meta.glob<string>('./assets/audio/music_*.mp3', { query: '?url', import: 'default', eager: true });
/** Звуки: <назва>.mp3 або варіанти <назва>_1.mp3, <назва>_2.mp3… */
const SFX_URL = import.meta.glob<string>('./assets/sfx/*.mp3', { query: '?url', import: 'default', eager: true });
/** Файли зведені до однакової гучності (scripts/master_sfx.py), тут — ярус у міксі:
 *  часті звуки бою тихі, рідкісні події — гучніші, але жоден не вибивається */
const SFX_VOL: Record<string, number> = {
  // часті: десятки разів на секунду
  shoot: 0.3,
  // Свій постріл у кожної гармати (CC0, Freesound — art/credits.md); решта стріляє як shoot / rocket / snipe / flame / zap
  'shot-pistol': 0.3,
  'shot-smg': 0.24,
  'shot-rifle': 0.3,
  'shot-shotgun': 0.4,
  'shot-minigun': 0.22,
  'shot-plasma': 0.32,
  hit: 0.3,
  die: 0.5,
  coin: 0.35,
  blade: 0.3,
  flame: 0.35,
  zap: 0.35,
  spit: 0.4,
  // бій
  rocket: 0.5,
  snipe: 0.45,
  boom: 0.55,
  hurt: 0.5,
  charge: 0.5,
  medic: 0.7,
  // інтерфейс
  click: 1,
  pick: 0.5,
  buy: 1,
  deny: 0.5,
  // події
  power: 0.65,
  chest: 1,
  combo: 0.6,
  warn: 0.6,
  elite: 0.6,
  horde: 0.65,
  heal: 0.6,
  lost: 0.6,
  merge: 0.6,
  wave: 0.7,
  // великі моменти
  levelup: 0.8,
  unlock: 0.8,
  gate: 0.8,
  boss: 0.8,
  nuke: 0.8,
  bossDown: 0.85,
  over: 0.8,
};
/** Звуки, яким не треба змінювати висоту (джинґли) */
const NO_PITCH = new Set(['gate', 'bossDown', 'over', 'unlock', 'levelup', 'warn', 'combo', 'chest', 'power', 'pick', 'buy']);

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
const MUSIC_VOL = 0.45;
const FADE = 0.8;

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
  private want: Track | null = null;
  private cur: { name: Track; src: AudioBufferSourceNode; g: GainNode } | null = null;
  private bufs = new Map<string, Promise<AudioBuffer | null>>();
  private sfx = new Map<string, AudioBuffer[]>();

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
      this.sfxBus.gain.value = 0.7 * this.vol.sfx;
      this.sfxBus.connect(this.master);
      this.musicBus = c.createGain();
      this.musicBus.gain.value = MUSIC_VOL * this.vol.music;
      this.musicBus.connect(this.master);
      const len = c.sampleRate;
      this.noiseBuf = c.createBuffer(1, len, c.sampleRate);
      const d = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      this.applyMute();
      this.loadSfx();
      if (this.want) this.startTrack(this.want);
    }
    if (this.ctx.state === 'suspended' && !this.paused) void this.ctx.resume();
  }

  private vol = { music: 1, sfx: 1 };
  /** Поточна гармата загону — для її звуку пострілу */
  gun = '';
  /** Гучність музики й ефектів, 0..1 (повзунки в налаштуваннях) */
  setVolume(music: number, sfx: number): void {
    this.vol = { music, sfx };
    if (this.musicBus) this.musicBus.gain.value = MUSIC_VOL * music;
    if (this.sfxBus) this.sfxBus.gain.value = 0.7 * sfx;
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

  /** Яка музика має грати (null — тиша). Перемикання — плавний кросфейд. */
  music(t: Track | null): void {
    if (t === this.want) return;
    this.want = t;
    if (this.ctx) this.startTrack(t);
  }

  private load(url: string): Promise<AudioBuffer | null> {
    let p = this.bufs.get(url);
    if (!p) {
      const c = this.ctx!;
      p = fetch(url)
        .then((r) => r.arrayBuffer())
        .then((b) => c.decodeAudioData(b))
        .catch(() => null);
      this.bufs.set(url, p);
    }
    return p;
  }

  private startTrack(t: Track | null): void {
    const c = this.ctx!;
    const now = c.currentTime;
    const old = this.cur;
    if (old && old.name === t) return;
    if (old) {
      old.g.gain.cancelScheduledValues(now);
      old.g.gain.setValueAtTime(old.g.gain.value, now);
      old.g.gain.linearRampToValueAtTime(0, now + FADE);
      old.src.stop(now + FADE + 0.05);
      this.cur = null;
    }
    const url = t && MUSIC[`./assets/audio/music_${t}.mp3`];
    if (!url) return;
    void this.load(url).then((buf) => {
      // Поки вантажилось, гра могла вже попросити інший трек
      if (!buf || this.want !== t || this.cur) return;
      const n = c.currentTime;
      const src = c.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      const g = c.createGain();
      g.gain.setValueAtTime(0, n);
      g.gain.linearRampToValueAtTime(1, n + FADE);
      src.connect(g).connect(this.musicBus!);
      src.start(n);
      this.cur = { name: t, src, g };
    });
  }

  private loadSfx(): void {
    for (const [path, url] of Object.entries(SFX_URL)) {
      const name = path.slice(path.lastIndexOf('/') + 1, -4).replace(/_\d+$/, '');
      void this.load(url).then((buf) => {
        if (!buf) return;
        const list = this.sfx.get(name) ?? [];
        list.push(buf);
        this.sfx.set(name, list);
      });
    }
  }

  /** Звук із файлу; false — файлу немає, грає синтез */
  private file(name: string, now: number): boolean {
    const list = this.sfx.get(name);
    if (!list) return false;
    const c = this.ctx!;
    const src = c.createBufferSource();
    src.buffer = list[Math.floor(Math.random() * list.length)];
    // Монети вище й вище в серії, решта — трохи різна висота, щоб часті звуки не «стріляли» однаково
    src.playbackRate.value = name === 'coin' ? Math.pow(2, this.coinCombo / 24) : NO_PITCH.has(name) ? 1 : 0.92 + Math.random() * 0.16;
    const g = c.createGain();
    g.gain.value = SFX_VOL[name] ?? 1;
    src.connect(g).connect(this.sfxBus!);
    src.start(now);
    return true;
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
    if (name === 'shoot' && this.sfx.has(`shot-${this.gun}`) && this.file(`shot-${this.gun}`, now)) return;
    if (this.file(name, now)) return;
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
}

export const audio = new Audio();
