// Procedural WebAudio sound effects and a layered adaptive music sequencer.

export type MusicMode = 'none' | 'title' | 'explore' | 'boss1' | 'boss2' | 'boss3' | 'victory' | 'bloom';

const mtof = (m: number): number => 440 * Math.pow(2, (m - 69) / 12);

// Saved sound settings: mute plus separate music and effects volumes (0..1).
export interface AudioSettings {
  muted: boolean;
  music: number;
  sfx: number;
}

const AUDIO_SETTINGS_KEY = 'aetherfall-audio-settings';
const MASTER_GAIN = 0.62;
const DEFAULT_SETTINGS: AudioSettings = { muted: false, music: 0.7, sfx: 0.95 };

const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));

function loadAudioSettings(): AudioSettings {
  try {
    const raw = localStorage.getItem(AUDIO_SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const data = JSON.parse(raw) as Partial<AudioSettings>;
    return {
      muted: typeof data.muted === 'boolean' ? data.muted : DEFAULT_SETTINGS.muted,
      music: typeof data.music === 'number' ? clamp01(data.music) : DEFAULT_SETTINGS.music,
      sfx: typeof data.sfx === 'number' ? clamp01(data.sfx) : DEFAULT_SETTINGS.sfx,
    };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

interface MusicConfig {
  bpm: number;
  chords: number[][];
  padVol: number;
  padType: OscillatorType;
  padAttack: number;
  padRelease: number;
  padCutoff: number;
  bass: 'none' | 'soft' | 'pulse' | 'drive';
  kick: number[];
  snare: number[];
  hat: number[];
  arp: number[];
  arpVol: number;
  bell: number[];
  bellVol: number;
  drone?: number;
  chordEvery: number;
}

const EXPLORE_CHORDS = [
  [50, 57, 62, 64, 65],
  [46, 53, 57, 62, 65],
  [43, 50, 55, 58, 62],
  [45, 52, 57, 62, 64],
];
const BOSS_CHORDS = [
  [38, 50, 57, 62, 65],
  [38, 50, 57, 62, 65],
  [34, 46, 53, 58, 62],
  [33, 45, 52, 57, 61],
];
const VICTORY_CHORDS = [
  [50, 57, 62, 66, 69],
  [43, 50, 55, 59, 62],
  [47, 54, 59, 62, 66],
  [45, 52, 57, 61, 64],
];

const CONFIG: Record<Exclude<MusicMode, 'none'>, MusicConfig> = {
  title: {
    bpm: 62, chords: EXPLORE_CHORDS, padVol: 0.032, padType: 'triangle', padAttack: 1.2, padRelease: 2.0, padCutoff: 1100,
    bass: 'none', kick: [], snare: [], hat: [], arp: [], arpVol: 0,
    bell: [2, 10, 18, 26, 34, 42, 50, 58], bellVol: 0.035, chordEvery: 16,
  },
  explore: {
    bpm: 74, chords: EXPLORE_CHORDS, padVol: 0.028, padType: 'triangle', padAttack: 0.9, padRelease: 1.8, padCutoff: 1000,
    bass: 'soft', kick: [], snare: [], hat: [], arp: [], arpVol: 0,
    bell: [2, 6, 10, 14, 18, 22, 27, 30, 34, 38, 43, 46, 50, 54, 59, 62], bellVol: 0.032, chordEvery: 16,
  },
  boss1: {
    bpm: 102, chords: BOSS_CHORDS, padVol: 0.024, padType: 'sawtooth', padAttack: 0.12, padRelease: 0.5, padCutoff: 760,
    bass: 'pulse', kick: [0, 8], snare: [], hat: [4, 12], arp: [], arpVol: 0,
    bell: [0, 3, 6, 8, 11, 14], bellVol: 0.03, chordEvery: 8, drone: 38,
  },
  boss2: {
    bpm: 116, chords: BOSS_CHORDS, padVol: 0.024, padType: 'sawtooth', padAttack: 0.08, padRelease: 0.35, padCutoff: 900,
    bass: 'drive', kick: [0, 4, 8, 12], snare: [4, 12], hat: [0, 2, 4, 6, 8, 10, 12, 14], arp: [62, 65, 69, 70, 74, 70, 69, 65], arpVol: 0.026,
    bell: [0, 6, 8, 14], bellVol: 0.025, chordEvery: 8, drone: 38,
  },
  boss3: {
    bpm: 130, chords: BOSS_CHORDS, padVol: 0.026, padType: 'sawtooth', padAttack: 0.05, padRelease: 0.3, padCutoff: 1150,
    bass: 'drive', kick: [0, 4, 8, 12, 14], snare: [4, 12], hat: [0, 2, 4, 6, 8, 10, 12, 14], arp: [62, 65, 69, 70, 74, 77, 74, 70, 69, 65, 62, 65, 69, 74, 77, 81], arpVol: 0.034,
    bell: [0, 4, 8, 12], bellVol: 0.03, chordEvery: 8, drone: 38,
  },
  victory: {
    bpm: 86, chords: VICTORY_CHORDS, padVol: 0.036, padType: 'triangle', padAttack: 0.5, padRelease: 1.6, padCutoff: 1500,
    bass: 'soft', kick: [], snare: [], hat: [], arp: [], arpVol: 0,
    bell: [0, 4, 8, 12, 16, 20, 24, 28, 32, 36, 40, 44, 48, 52, 56, 60], bellVol: 0.04, chordEvery: 16,
  },
  bloom: {
    bpm: 78, chords: VICTORY_CHORDS, padVol: 0.034, padType: 'triangle', padAttack: 0.9, padRelease: 1.9, padCutoff: 1400,
    bass: 'soft', kick: [], snare: [], hat: [], arp: [], arpVol: 0,
    bell: [2, 6, 10, 14, 18, 22, 26, 30, 34, 38, 42, 46, 50, 54, 58, 62], bellVol: 0.036, chordEvery: 16,
  },
};

const BELLS: Record<string, number[]> = {
  title: [74, 77, 81, 84, 86, 89, 93],
  explore: [74, 77, 79, 81, 84, 86, 89, 91],
  victory: [74, 78, 81, 86, 90, 93],
  bloom: [74, 78, 81, 83, 86, 90, 93],
  boss: [62, 65, 69, 70, 74, 77, 80, 82],
};

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private musicBus!: GainNode;
  private sfxBus!: GainNode;
  private noiseBuf: AudioBuffer | null = null;

  readonly settings: AudioSettings = loadAudioSettings();
  muted = this.settings.muted;
  mode: MusicMode = 'none';
  private cfg: MusicConfig = CONFIG.explore;
  private step = 0;
  private nextStepTime = 0;

  get ready(): boolean { return !!this.ctx; }

  unlock(): void {
    if (!this.ctx) {
      try {
        const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        this.ctx = new AC();
        this.master = this.ctx.createGain();
        this.master.gain.value = this.muted ? 0 : MASTER_GAIN;
        this.master.connect(this.ctx.destination);
        this.musicBus = this.ctx.createGain();
        this.musicBus.gain.value = this.settings.music;
        this.musicBus.connect(this.master);
        this.sfxBus = this.ctx.createGain();
        this.sfxBus.gain.value = this.settings.sfx;
        this.sfxBus.connect(this.master);
        this.noiseBuf = this.makeNoise(this.ctx);
        this.nextStepTime = this.ctx.currentTime + 0.08;
      } catch {
        this.ctx = null;
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') void this.ctx.resume();
  }

  private makeNoise(ctx: AudioContext): AudioBuffer {
    const len = Math.floor(ctx.sampleRate * 1.2);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    return buf;
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    this.settings.muted = muted;
    this.saveSettings();
    if (this.ctx) {
      const now = this.ctx.currentTime;
      this.master.gain.cancelScheduledValues(now);
      this.master.gain.setTargetAtTime(muted ? 0 : MASTER_GAIN, now, 0.04);
    }
  }

  setMusicVolume(volume: number): void {
    const v = clamp01(volume);
    this.settings.music = v;
    this.saveSettings();
    if (this.ctx) this.musicBus.gain.setTargetAtTime(v, this.ctx.currentTime, 0.03);
  }

  setSfxVolume(volume: number): void {
    const v = clamp01(volume);
    this.settings.sfx = v;
    this.saveSettings();
    if (this.ctx) this.sfxBus.gain.setTargetAtTime(v, this.ctx.currentTime, 0.03);
  }

  private saveSettings(): void {
    try {
      localStorage.setItem(AUDIO_SETTINGS_KEY, JSON.stringify(this.settings));
    } catch {
      // Private mode or a full quota: the settings still apply for this session.
    }
  }

  toggleMute(): boolean {
    this.setMuted(!this.muted);
    return this.muted;
  }

  setMusic(mode: MusicMode): void {
    if (this.mode === mode) return;
    this.mode = mode;
    if (mode !== 'none') {
      this.cfg = CONFIG[mode];
      this.step = 0;
      if (this.ctx) this.nextStepTime = this.ctx.currentTime + 0.07;
    }
  }

  // ---------- Synth primitives ----------

  private tone(
    freq: number, dur: number, type: OscillatorType, vol: number,
    opts: { to?: number; delay?: number; attack?: number; bus?: GainNode; cutoff?: number; detune?: number; q?: number } = {},
  ): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime + (opts.delay ?? 0);
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, freq), t);
    if (opts.to !== undefined) osc.frequency.exponentialRampToValueAtTime(Math.max(20, opts.to), t + dur);
    if (opts.detune) osc.detune.value = opts.detune;
    const attack = opts.attack ?? 0.008;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(attack + 0.01, dur));
    let node: AudioNode = g;
    if (opts.cutoff) {
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = opts.cutoff;
      f.Q.value = opts.q ?? 0.7;
      g.connect(f);
      node = f;
    }
    osc.connect(g);
    node.connect(opts.bus ?? this.sfxBus);
    osc.start(t);
    osc.stop(t + dur + 0.08);
  }

  private noise(
    dur: number, vol: number, filterType: BiquadFilterType, freq: number,
    opts: { delay?: number; q?: number; bus?: GainNode; to?: number; attack?: number } = {},
  ): void {
    const ctx = this.ctx;
    if (!ctx || !this.noiseBuf) return;
    const t = ctx.currentTime + (opts.delay ?? 0);
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = filterType;
    f.frequency.setValueAtTime(freq, t);
    if (opts.to) f.frequency.exponentialRampToValueAtTime(Math.max(30, opts.to), t + dur);
    f.Q.value = opts.q ?? 1;
    const g = ctx.createGain();
    const attack = opts.attack ?? 0.004;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f);
    f.connect(g);
    g.connect(opts.bus ?? this.sfxBus);
    src.start(t, Math.random() * 0.4);
    src.stop(t + dur + 0.05);
  }

  // ---------- Music ----------

  update(): void {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running' || this.mode === 'none') return;
    const now = ctx.currentTime;
    if (this.nextStepTime < now - 0.3) this.nextStepTime = now + 0.05;
    let guard = 0;
    while (this.nextStepTime < now + 0.16 && guard < 12) {
      this.scheduleStep(this.step, this.nextStepTime);
      this.step = (this.step + 1) % 64;
      this.nextStepTime += 60 / this.cfg.bpm / 4;
      guard++;
    }
  }

  private schedulePad(chord: number[], time: number, cfg: MusicConfig): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const durSteps = cfg.chordEvery;
    const stepDur = 60 / cfg.bpm / 4;
    const total = durSteps * stepDur + cfg.padRelease;
    for (let i = 0; i < chord.length; i++) {
      const note = chord[i] + (i === 0 ? 0 : 12);
      for (const detune of [-6, 5]) {
        if (cfg.padType === 'sawtooth' && i === 0) continue;
        const osc = ctx.createOscillator();
        osc.type = cfg.padType;
        osc.frequency.value = mtof(note);
        osc.detune.value = detune;
        const g = ctx.createGain();
        const vol = cfg.padVol * (i === 0 ? 1.3 : 1);
        g.gain.setValueAtTime(0.0001, time);
        g.gain.linearRampToValueAtTime(vol, time + cfg.padAttack);
        const sustainEnd = time + durSteps * stepDur;
        g.gain.setValueAtTime(vol, Math.max(time + cfg.padAttack, sustainEnd - 0.08));
        g.gain.exponentialRampToValueAtTime(0.0001, sustainEnd + cfg.padRelease);
        const f = ctx.createBiquadFilter();
        f.type = 'lowpass';
        f.frequency.value = cfg.padCutoff + i * 120;
        f.Q.value = 0.6;
        osc.connect(g);
        g.connect(f);
        f.connect(this.musicBus);
        osc.start(time);
        osc.stop(sustainEnd + cfg.padRelease + 0.1);
      }
    }
  }

  private scheduleStep(s: number, t: number): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const cfg = this.cfg;
    const stepDur = 60 / cfg.bpm / 4;
    const inLoop = s % 64;
    const chordIdx = Math.floor(inLoop / cfg.chordEvery) % cfg.chords.length;
    const chord = cfg.chords[chordIdx];
    const beat = inLoop % 16;

    if (inLoop % cfg.chordEvery === 0) this.schedulePad(chord, t, cfg);

    // Bass
    if (cfg.bass !== 'none' && inLoop % 2 === 0) {
      const root = chord[0] - (chord[0] > 40 ? 12 : 0);
      if (cfg.bass === 'soft' && inLoop % 8 === 0) {
        this.musicTone(mtof(root), 1.2, 'triangle', 0.065, t, root + 0);
      } else if (cfg.bass === 'pulse' && (inLoop % 16 === 0 || inLoop % 16 === 6 || inLoop % 16 === 8 || inLoop % 16 === 11)) {
        this.musicTone(mtof(root), 0.3, 'sawtooth', 0.085, t, root, 320);
      } else if (cfg.bass === 'drive' && inLoop % 2 === 0) {
        const accent = inLoop % 4 === 0 ? 1.25 : 0.8;
        const note = inLoop % 8 === 6 ? root + 7 : root;
        this.musicTone(mtof(note), 0.16, 'sawtooth', 0.08 * accent, t, note, 520);
        if (cfg.bpm >= 128 && inLoop % 4 === 2) this.musicTone(mtof(note + 12), 0.08, 'square', 0.022, t + stepDur, note + 12, 900);
      }
    }

    // Percussion
    if (cfg.kick.includes(beat)) {
      this.musicTone(125, 0.2, 'sine', 0.26, t, 42, 180);
      this.noise(0.03, 0.06, 'lowpass', 700, { bus: this.musicBus, delay: t - ctx.currentTime });
    }
    if (cfg.snare.includes(beat)) {
      this.noise(0.13, 0.11, 'bandpass', 1700, { q: 0.8, bus: this.musicBus, delay: t - ctx.currentTime });
      this.musicTone(190, 0.08, 'triangle', 0.06, t, 110, 900);
    }
    if (cfg.hat.includes(beat)) {
      const vol = beat % 4 === 2 ? 0.032 : 0.016;
      this.noise(0.035, vol, 'highpass', 7400, { bus: this.musicBus, delay: t - ctx.currentTime });
    }

    // Arpeggio (16th notes)
    if (cfg.arp.length > 0) {
      const note = cfg.arp[inLoop % cfg.arp.length];
      this.musicTone(mtof(note), 0.16, 'triangle', cfg.arpVol, t, note, 2200);
      if (cfg === CONFIG.boss3 && inLoop % 4 === 0) {
        this.musicTone(mtof(note + 12), 0.12, 'sine', cfg.arpVol * 0.6, t, note + 12, 3000);
      }
    }

    // Bells / plucked melody
    if (cfg.bellVol > 0 && cfg.bell.includes(inLoop)) {
      const scaleKey = this.mode === 'boss1' || this.mode === 'boss2' || this.mode === 'boss3' ? 'boss'
        : this.mode === 'victory' ? 'victory' : this.mode === 'bloom' ? 'bloom' : this.mode === 'title' ? 'title' : 'explore';
      const scale = BELLS[scaleKey];
      const pick = scale[(inLoop * 7 + chordIdx * 3) % scale.length];
      this.musicTone(mtof(pick), 0.9, 'sine', cfg.bellVol, t, pick, 4000);
      this.musicTone(mtof(pick + 12), 0.5, 'triangle', cfg.bellVol * 0.25, t, pick + 12, 5000);
    }

    // Persistent low drone for tension
    if (cfg.drone !== undefined && inLoop % 32 === 0) {
      this.musicTone(mtof(cfg.drone), 3.2, 'sawtooth', 0.035, t, cfg.drone, 160);
      this.musicTone(mtof(cfg.drone + 1), 3.2, 'sawtooth', 0.025, t, cfg.drone + 1, 170);
    }
  }

  private musicTone(
    freq: number, dur: number, type: OscillatorType, vol: number, time: number, _midi: number, cutoff?: number,
  ): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, freq), time);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, time);
    g.gain.linearRampToValueAtTime(vol, time + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, time + Math.max(0.06, dur));
    let node: AudioNode = g;
    if (cutoff) {
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = cutoff;
      f.Q.value = 0.9;
      g.connect(f);
      node = f;
    }
    osc.connect(g);
    node.connect(this.musicBus);
    osc.start(time);
    osc.stop(time + Math.max(0.08, dur) + 0.05);
  }

  // ---------- Sound effects ----------

  sfx(name: string): void {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;
    const t = (delay = 0, dur = 0) => { void delay; void dur; };
    void t;
    switch (name) {
      case 'click':
        this.tone(640, 0.05, 'square', 0.05, { to: 480, cutoff: 1800 });
        break;
      case 'open':
        this.tone(420, 0.12, 'sine', 0.07, { to: 700 });
        this.tone(840, 0.2, 'triangle', 0.04, { delay: 0.05 });
        break;
      case 'close':
        this.tone(560, 0.1, 'sine', 0.06, { to: 320 });
        break;
      case 'jump':
        this.tone(280, 0.14, 'sine', 0.12, { to: 550 });
        this.noise(0.06, 0.035, 'highpass', 1200);
        break;
      case 'doubleJump':
        this.tone(420, 0.16, 'triangle', 0.11, { to: 820 });
        this.noise(0.1, 0.05, 'highpass', 2000);
        break;
      case 'dash':
        this.noise(0.2, 0.2, 'bandpass', 600, { to: 2600, q: 0.8 });
        this.tone(190, 0.18, 'triangle', 0.1, { to: 760 });
        break;
      case 'dashDing':
        this.tone(1480, 0.14, 'sine', 0.12, { to: 2100 });
        this.tone(2220, 0.1, 'sine', 0.06, { delay: 0.02 });
        break;
      case 'land':
        this.noise(0.08, 0.08, 'lowpass', 360, { to: 120 });
        break;
      case 'splash':
        this.noise(0.26, 0.16, 'bandpass', 1100, { to: 360, q: 0.7 });
        this.tone(210, 0.18, 'sine', 0.07, { to: 80 });
        break;
      case 'sizzle':
        this.noise(0.34, 0.13, 'highpass', 2600, { to: 900, attack: 0.02 });
        this.tone(110, 0.22, 'sawtooth', 0.05, { to: 55, cutoff: 420 });
        break;
      case 'swing':
        this.noise(0.15, 0.13, 'bandpass', 1500, { to: 420, q: 0.9 });
        this.tone(330, 0.1, 'triangle', 0.035, { to: 190 });
        break;
      case 'swingHeavy':
        this.noise(0.22, 0.18, 'bandpass', 1200, { to: 260, q: 0.7 });
        this.tone(220, 0.2, 'sawtooth', 0.07, { to: 80, cutoff: 900 });
        this.tone(880, 0.25, 'sine', 0.05, { delay: 0.04 });
        break;
      case 'hit':
        this.tone(160, 0.1, 'square', 0.11, { to: 70, cutoff: 1200 });
        this.noise(0.09, 0.13, 'bandpass', 1100, { q: 0.8 });
        break;
      case 'crit':
        this.tone(190, 0.12, 'square', 0.12, { to: 80, cutoff: 1400 });
        this.noise(0.12, 0.15, 'bandpass', 1600, { q: 0.8 });
        this.tone(1320, 0.16, 'sine', 0.07, { to: 880, delay: 0.01 });
        break;
      case 'hurt':
        this.tone(230, 0.26, 'sawtooth', 0.16, { to: 80, cutoff: 900 });
        this.noise(0.2, 0.14, 'lowpass', 900, { to: 200 });
        break;
      case 'mine':
        this.noise(0.055, 0.11, 'bandpass', 900, { q: 1.2 });
        this.tone(105, 0.05, 'square', 0.055, { to: 80, cutoff: 700 });
        break;
      case 'break':
        this.noise(0.2, 0.2, 'lowpass', 800, { to: 180 });
        this.tone(92, 0.16, 'square', 0.1, { to: 48, cutoff: 500 });
        break;
      case 'place':
        this.tone(260, 0.09, 'sine', 0.1, { to: 170 });
        this.noise(0.05, 0.06, 'lowpass', 600);
        break;
      case 'pickup':
        this.tone(880, 0.08, 'triangle', 0.085, { to: 1320 });
        break;
      case 'buy':
        this.tone(1046, 0.08, 'square', 0.05, { cutoff: 2600 });
        this.tone(1568, 0.14, 'square', 0.045, { delay: 0.06, cutoff: 3000 });
        break;
      case 'star':
        [660, 880, 1100, 1320, 1760].forEach((f, i) => this.tone(f, 0.35, 'sine', 0.08, { delay: i * 0.065 }));
        this.noise(0.5, 0.035, 'highpass', 5000);
        break;
      case 'craft':
        [523, 659, 784, 1046].forEach((f, i) => this.tone(f, 0.42, 'triangle', 0.09, { delay: i * 0.08 }));
        this.noise(0.35, 0.05, 'highpass', 3500, { delay: 0.12 });
        break;
      case 'upgradeSuccess':
        [440, 554, 659, 880, 1108, 1318].forEach((f, i) => this.tone(f, 0.36, 'triangle', 0.095, { delay: i * 0.07 }));
        this.noise(0.5, 0.055, 'highpass', 4200, { delay: 0.2 });
        this.tone(110, 0.5, 'sine', 0.09, { delay: 0.3, to: 220 });
        break;
      case 'upgradeFail':
        [330, 262, 196, 147].forEach((f, i) => this.tone(f, 0.22, 'sawtooth', 0.075, { delay: i * 0.09, cutoff: 900 }));
        this.noise(0.25, 0.08, 'lowpass', 500, { delay: 0.1 });
        break;
      case 'orb':
        this.tone(700, 0.24, 'triangle', 0.08, { to: 1400 });
        this.tone(1050, 0.3, 'sine', 0.055, { delay: 0.04, to: 1750 });
        this.noise(0.3, 0.035, 'highpass', 4500, { delay: 0.05 });
        break;
      case 'orbFail':
        this.tone(170, 0.2, 'square', 0.06, { to: 110, cutoff: 600 });
        break;
      case 'rest':
        [261, 329, 392, 523].forEach((f, i) => this.tone(f, 1.0, 'sine', 0.06, { delay: i * 0.09, attack: 0.08 }));
        this.noise(0.8, 0.04, 'lowpass', 900, { attack: 0.2 });
        break;
      case 'shoot':
        this.tone(540, 0.14, 'sine', 0.07, { to: 250 });
        this.noise(0.07, 0.04, 'bandpass', 1400);
        break;
      case 'bossRoar':
        this.tone(72, 1.1, 'sawtooth', 0.22, { to: 38, cutoff: 380 });
        this.tone(77, 1.1, 'sawtooth', 0.14, { to: 41, cutoff: 320, delay: 0.04 });
        this.noise(0.9, 0.16, 'lowpass', 450, { to: 120, attack: 0.08 });
        break;
      case 'phase':
        this.tone(60, 1.0, 'sawtooth', 0.2, { to: 110, cutoff: 300 });
        this.noise(0.9, 0.18, 'bandpass', 400, { to: 2800, q: 0.7 });
        [392, 523, 659, 784].forEach((f, i) => this.tone(f, 0.5, 'sine', 0.06, { delay: 0.35 + i * 0.07 }));
        break;
      case 'slam':
        this.tone(90, 0.5, 'sine', 0.32, { to: 34 });
        this.noise(0.4, 0.25, 'lowpass', 500, { to: 100 });
        this.tone(160, 0.2, 'square', 0.07, { to: 60, delay: 0.01, cutoff: 600 });
        break;
      case 'explosion':
        this.tone(110, 0.32, 'sine', 0.2, { to: 36 });
        this.noise(0.32, 0.22, 'lowpass', 900, { to: 140 });
        break;
      case 'laser':
        this.tone(160, 1.1, 'sawtooth', 0.09, { to: 95, cutoff: 900 });
        this.tone(1300, 1.0, 'sine', 0.045, { to: 900, delay: 0.03 });
        this.noise(0.9, 0.07, 'highpass', 1800, { attack: 0.04 });
        break;
      case 'teleport':
        this.tone(180, 0.4, 'sine', 0.1, { to: 760 });
        this.noise(0.35, 0.06, 'highpass', 2200);
        break;
      case 'victory':
        [392, 523, 659, 784, 1046, 1318].forEach((f, i) => this.tone(f, 0.7, 'triangle', 0.1, { delay: i * 0.13 }));
        this.tone(146.8, 2.2, 'sine', 0.1, { delay: 0.2, attack: 0.2 });
        this.tone(220, 2.2, 'sine', 0.08, { delay: 0.2, attack: 0.2 });
        this.noise(1.4, 0.05, 'highpass', 4200, { delay: 0.5, attack: 0.2 });
        break;
      case 'death':
        [330, 262, 196, 130, 98].forEach((f, i) => this.tone(f, 0.55, 'sawtooth', 0.085, { delay: i * 0.18, cutoff: 700 }));
        break;
      case 'shock':
        this.tone(1320, 0.12, 'square', 0.055, { to: 520, cutoff: 2600 });
        this.noise(0.16, 0.1, 'highpass', 2400);
        this.tone(220, 0.14, 'sawtooth', 0.06, { to: 90, delay: 0.02, cutoff: 900 });
        break;
      case 'shield':
        this.tone(520, 0.22, 'triangle', 0.09, { to: 1040 });
        this.tone(1560, 0.3, 'sine', 0.07, { delay: 0.04 });
        this.noise(0.2, 0.05, 'highpass', 3000);
        break;
      case 'cook':
        this.tone(392, 0.18, 'sine', 0.08, { to: 523 });
        this.tone(587, 0.22, 'triangle', 0.06, { delay: 0.08 });
        this.noise(0.25, 0.04, 'bandpass', 1200, { delay: 0.05 });
        break;
      case 'chest':
        this.tone(180, 0.16, 'triangle', 0.1, { to: 240 });
        this.noise(0.12, 0.07, 'bandpass', 700, { delay: 0.03 });
        this.tone(660, 0.14, 'sine', 0.045, { delay: 0.1 });
        break;
      case 'fishCast':
        this.noise(0.2, 0.12, 'bandpass', 700, { to: 2400, q: 0.8 });
        this.tone(420, 0.12, 'triangle', 0.05, { to: 900 });
        break;
      case 'fishLand':
        this.noise(0.22, 0.12, 'bandpass', 900, { to: 300, q: 0.7 });
        this.tone(240, 0.16, 'sine', 0.07, { to: 90 });
        this.tone(1180, 0.08, 'sine', 0.035, { delay: 0.05 });
        break;
      case 'fishNibble':
        this.noise(0.08, 0.05, 'bandpass', 800, { q: 1.2 });
        this.tone(520, 0.06, 'sine', 0.035, { to: 380 });
        break;
      case 'fishBite':
        this.noise(0.28, 0.17, 'bandpass', 1000, { to: 280, q: 0.7 });
        this.tone(200, 0.2, 'sine', 0.08, { to: 80 });
        this.tone(1320, 0.12, 'triangle', 0.085, { delay: 0.03 });
        this.tone(1760, 0.16, 'sine', 0.06, { delay: 0.09 });
        break;
      case 'fishHook':
        this.noise(0.14, 0.09, 'bandpass', 1500, { to: 600, q: 0.9 });
        this.tone(300, 0.1, 'triangle', 0.06, { to: 620 });
        break;
      case 'fishReel':
        this.noise(0.045, 0.055, 'bandpass', 2100, { q: 2 });
        this.tone(880, 0.045, 'square', 0.022, { to: 760, cutoff: 2200 });
        break;
      case 'fishCatch':
        [523, 659, 784, 1046].forEach((f, i) => this.tone(f, 0.22, 'triangle', 0.08, { delay: i * 0.055 }));
        this.noise(0.2, 0.04, 'highpass', 3800, { delay: 0.1 });
        break;
      case 'fishRare':
        [523, 659, 784, 1046, 1318, 1568].forEach((f, i) => this.tone(f, 0.34, 'triangle', 0.095, { delay: i * 0.075 }));
        this.tone(146.8, 0.9, 'sine', 0.08, { delay: 0.12, attack: 0.1 });
        this.noise(0.5, 0.055, 'highpass', 4600, { delay: 0.22 });
        break;
      case 'fishFail':
        this.tone(330, 0.14, 'triangle', 0.06, { to: 220 });
        this.tone(247, 0.18, 'triangle', 0.055, { delay: 0.1, to: 160 });
        this.noise(0.12, 0.05, 'bandpass', 600, { delay: 0.04 });
        break;
    }
  }
}
