export type LofiTrackId =
  | 'sakura-rhodes'
  | 'matcha-cafe'
  | 'rain-library'
  | 'morning-garden';

export type AmbientLayerKey = 'rain' | 'pond' | 'cafe' | 'vinyl';

export interface LofiTrackMeta {
  id: LofiTrackId;
  title: string;
  subtitle: string;
  bpm: number;
  accentColor: string;
  zoneHint: string;
}

export const LOFI_TRACKS: LofiTrackMeta[] = [
  {
    id: 'sakura-rhodes',
    title: 'Senja di Kolam Teratai',
    subtitle: 'Warm Rhodes · Fmaj7 – Em7 – Dm7 – Cmaj7',
    bpm: 72,
    accentColor: '#FF4081',
    zoneHint: 'Cocok untuk Taman Sakura & membaca santai',
  },
  {
    id: 'matcha-cafe',
    title: 'Kafe Matcha Tengah Malam',
    subtitle: 'Jazzy Lo-Fi · Am9 – D9 – Gmaj7 – Cmaj7',
    bpm: 68,
    accentColor: '#3E7B58',
    zoneHint: 'Cocok untuk Kafe Matcha & merangkum materi',
  },
  {
    id: 'rain-library',
    title: 'Perpustakaan Hujan',
    subtitle: 'Dreamy Felt Keys · Dbmaj7 – Bbm7 – Ebm9 – Ab13',
    bpm: 64,
    accentColor: '#2B8A9E',
    zoneHint: 'Cocok untuk Deep Focus & soal latihan',
  },
  {
    id: 'morning-garden',
    title: 'Pagi Cerah di Taman',
    subtitle: 'Soft Acoustic Chill · Gmaj7 – F#m7 – Em7 – Dmaj7',
    bpm: 76,
    accentColor: '#E59524',
    zoneHint: 'Cocok untuk memulai sesi belajar pagi',
  },
];

interface TrackPattern {
  bpm: number;
  chords: number[][]; // MIDI note numbers
  bass: number[];
  melodyPool: number[];
}

const TRACK_PATTERNS: Record<LofiTrackId, TrackPattern> = {
  'sakura-rhodes': {
    bpm: 72,
    chords: [
      [65, 69, 72, 76], // Fmaj7
      [64, 67, 71, 74], // Em7
      [62, 65, 69, 72], // Dm7
      [60, 64, 67, 71], // Cmaj7
    ],
    bass: [41, 40, 38, 36],
    melodyPool: [72, 74, 76, 79, 81, 84],
  },
  'matcha-cafe': {
    bpm: 68,
    chords: [
      [60, 64, 67, 71, 74], // Am9-ish upper voicing
      [60, 62, 66, 69],     // D9
      [59, 62, 66, 71],     // Gmaj7
      [60, 64, 67, 71],     // Cmaj7
    ],
    bass: [45, 38, 43, 36],
    melodyPool: [71, 74, 76, 78, 81, 83],
  },
  'rain-library': {
    bpm: 64,
    chords: [
      [61, 65, 68, 72], // Dbmaj7
      [58, 61, 65, 68], // Bbm7
      [63, 66, 70, 72], // Ebm7/9
      [60, 63, 66, 70], // Ab13-ish
    ],
    bass: [37, 46, 39, 44],
    melodyPool: [72, 73, 77, 80, 82, 85],
  },
  'morning-garden': {
    bpm: 76,
    chords: [
      [59, 62, 66, 71], // Gmaj7
      [57, 61, 64, 69], // F#m7
      [59, 62, 64, 67], // Em7
      [57, 61, 66, 69], // Dmaj7
    ],
    bass: [43, 42, 40, 38],
    melodyPool: [71, 74, 76, 78, 81, 83],
  },
};

function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

class LofiAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private musicBus: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  private isPlayingMusic = false;
  private beatEnabled = true;
  private currentTrackId: LofiTrackId = 'sakura-rhodes';
  private masterVolume = 0.7;
  private muted = false;

  private ambientVolumes: Record<AmbientLayerKey, number> = {
    rain: 0,
    pond: 0,
    cafe: 0,
    vinyl: 0.2,
  };

  private ambientNodes: Partial<
    Record<
      AmbientLayerKey,
      {
        gain: GainNode;
        sources: AudioNode[];
        timerId?: number;
      }
    >
  > = {};

  private schedulerTimer: number | null = null;
  private stepIndex = 0;

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;

    if (!this.ctx) {
      this.ctx = new AudioCtx();
      const compressor = this.ctx.createDynamicsCompressor();
      compressor.threshold.value = -16;
      compressor.knee.value = 18;
      compressor.ratio.value = 3;
      compressor.attack.value = 0.01;
      compressor.release.value = 0.25;

      const warmFilter = this.ctx.createBiquadFilter();
      warmFilter.type = 'lowpass';
      warmFilter.frequency.value = 4600;
      warmFilter.Q.value = 0.6;

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : this.masterVolume;

      this.musicBus = this.ctx.createGain();
      this.musicBus.gain.value = 0.65;

      this.musicBus.connect(warmFilter);
      warmFilter.connect(compressor);
      compressor.connect(this.masterGain);
      this.masterGain.connect(this.ctx.destination);

      this.noiseBuffer = this.createPinkNoiseBuffer(this.ctx, 4);
    }

    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  private createPinkNoiseBuffer(ctx: AudioContext, seconds: number): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * seconds);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    let b3 = 0;
    let b4 = 0;
    let b5 = 0;
    let b6 = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.96900 * b2 + white * 0.1538520;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.0168980;
      data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.08;
      b6 = white * 0.115926;
    }
    return buffer;
  }

  private syncAmbientNodes() {
    const anyAmbientActive = Object.values(this.ambientVolumes).some((v) => v > 0.01);
    if (!anyAmbientActive && !this.ctx) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain || !this.noiseBuffer) return;

    (['rain', 'pond', 'cafe', 'vinyl'] as AmbientLayerKey[]).forEach((key) => {
      const targetVol = this.ambientVolumes[key] ?? 0;
      const existing = this.ambientNodes[key];

      if (targetVol <= 0.005) {
        if (existing) {
          existing.gain.gain.setTargetAtTime(0, ctx.currentTime, 0.08);
          if (existing.timerId) window.clearInterval(existing.timerId);
          window.setTimeout(() => {
            existing.sources.forEach((n) => {
              try {
                if ('stop' in n && typeof (n as AudioScheduledSourceNode).stop === 'function') {
                  (n as AudioScheduledSourceNode).stop();
                }
                n.disconnect();
              } catch {
                // ignore
              }
            });
          }, 250);
          delete this.ambientNodes[key];
        }
        return;
      }

      if (existing) {
        existing.gain.gain.setTargetAtTime(targetVol * this.getAmbientMaxGain(key), ctx.currentTime, 0.1);
        return;
      }

      // Spin up generator for this ambient key
      const layerGain = ctx.createGain();
      layerGain.gain.setValueAtTime(0.0001, ctx.currentTime);
      layerGain.gain.setTargetAtTime(targetVol * this.getAmbientMaxGain(key), ctx.currentTime, 0.25);
      layerGain.connect(this.masterGain!);

      const sources: AudioNode[] = [layerGain];
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      src.loop = true;

      let timerId: number | undefined;

      if (key === 'rain') {
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.value = 1450;
        bp.Q.value = 0.55;

        const hs = ctx.createBiquadFilter();
        hs.type = 'lowpass';
        hs.frequency.value = 3400;

        src.connect(bp);
        bp.connect(hs);
        hs.connect(layerGain);
        src.start();
        sources.push(src, bp, hs);

        // Occasional delicate raindrop pings
        timerId = window.setInterval(() => {
          if (!this.ctx || !this.ambientNodes.rain || Math.random() > 0.45) return;
          this.triggerRainDrop(this.ctx, layerGain);
        }, 420);
      } else if (key === 'pond') {
        const lp = ctx.createBiquadFilter();
        lp.type = 'bandpass';
        lp.frequency.value = 340;
        lp.Q.value = 0.8;

        const lfo = ctx.createOscillator();
        const lfoGain = ctx.createGain();
        lfo.frequency.value = 0.11;
        lfoGain.gain.value = 130;
        lfo.connect(lfoGain);
        lfoGain.connect(lp.frequency);
        lfo.start();

        src.connect(lp);
        lp.connect(layerGain);
        src.start();
        sources.push(src, lp, lfo, lfoGain);
      } else if (key === 'cafe') {
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.value = 520;
        bp.Q.value = 0.7;

        src.connect(bp);
        bp.connect(layerGain);
        src.start();
        sources.push(src, bp);

        // Soft distant ceramic chime
        timerId = window.setInterval(() => {
          if (!this.ctx || !this.ambientNodes.cafe || Math.random() > 0.2) return;
          this.triggerCupClink(this.ctx, layerGain);
        }, 1800);
      } else if (key === 'vinyl') {
        const hp = ctx.createBiquadFilter();
        hp.type = 'highpass';
        hp.frequency.value = 1800;
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = 5200;

        src.connect(hp);
        hp.connect(lp);
        lp.connect(layerGain);
        src.start();
        sources.push(src, hp, lp);

        timerId = window.setInterval(() => {
          if (!this.ctx || !this.ambientNodes.vinyl || Math.random() > 0.55) return;
          this.triggerVinylCrackle(this.ctx, layerGain);
        }, 280);
      }

      this.ambientNodes[key] = { gain: layerGain, sources, timerId };
    });
  }

  private getAmbientMaxGain(key: AmbientLayerKey): number {
    switch (key) {
      case 'rain':
        return 0.42;
      case 'pond':
        return 0.55;
      case 'cafe':
        return 0.36;
      case 'vinyl':
        return 0.14;
    }
  }

  private triggerRainDrop(ctx: AudioContext, dest: AudioNode) {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    const startFreq = 720 + Math.random() * 680;
    osc.frequency.setValueAtTime(startFreq, now);
    osc.frequency.exponentialRampToValueAtTime(startFreq * 0.65, now + 0.08);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.045, now + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.11);
    osc.connect(g);
    g.connect(dest);
    osc.start(now);
    osc.stop(now + 0.13);
  }

  private triggerCupClink(ctx: AudioContext, dest: AudioNode) {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(1450 + Math.random() * 520, now);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.035, now + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.22);
    osc.connect(g);
    g.connect(dest);
    osc.start(now);
    osc.stop(now + 0.25);
  }

  private triggerVinylCrackle(ctx: AudioContext, dest: AudioNode) {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(2200 + Math.random() * 1900, now);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.055, now + 0.002);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.018);
    osc.connect(g);
    g.connect(dest);
    osc.start(now);
    osc.stop(now + 0.025);
  }

  private playRhodesChord(ctx: AudioContext, notes: number[], durationSec: number) {
    if (!this.musicBus) return;
    const now = ctx.currentTime;
    const wobble = (Math.random() - 0.5) * 6; // subtle tape pitch warmth

    notes.forEach((midi, idx) => {
      const freq = midiToFreq(midi);
      const startAt = now + idx * 0.018; // gentle arpeggiated strum

      const osc1 = ctx.createOscillator();
      const osc2 = ctx.createOscillator();
      const noteGain = ctx.createGain();

      osc1.type = 'sine';
      osc1.frequency.setValueAtTime(freq, startAt);
      osc1.detune.setValueAtTime(wobble - 3, startAt);

      osc2.type = 'triangle';
      osc2.frequency.setValueAtTime(freq * 2, startAt);
      osc2.detune.setValueAtTime(wobble + 4, startAt);

      const overtoneGain = ctx.createGain();
      overtoneGain.gain.setValueAtTime(0.16, startAt);
      overtoneGain.gain.exponentialRampToValueAtTime(0.02, startAt + durationSec * 0.7);

      noteGain.gain.setValueAtTime(0.0001, startAt);
      noteGain.gain.linearRampToValueAtTime(0.11, startAt + 0.045);
      noteGain.gain.exponentialRampToValueAtTime(0.055, startAt + 0.35);
      noteGain.gain.exponentialRampToValueAtTime(0.0001, startAt + durationSec + 0.35);

      osc1.connect(noteGain);
      osc2.connect(overtoneGain);
      overtoneGain.connect(noteGain);
      noteGain.connect(this.musicBus!);

      osc1.start(startAt);
      osc2.start(startAt);
      osc1.stop(startAt + durationSec + 0.45);
      osc2.stop(startAt + durationSec + 0.45);
    });
  }

  private playBassNote(ctx: AudioContext, midi: number, durationSec: number) {
    if (!this.musicBus) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const lp = ctx.createBiquadFilter();
    const g = ctx.createGain();

    osc.type = 'triangle';
    osc.frequency.setValueAtTime(midiToFreq(midi), now);
    lp.type = 'lowpass';
    lp.frequency.value = 210;

    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.22, now + 0.03);
    g.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

    osc.connect(lp);
    lp.connect(g);
    g.connect(this.musicBus);
    osc.start(now);
    osc.stop(now + durationSec + 0.05);
  }

  private playMelodyBell(ctx: AudioContext, midi: number, durationSec: number) {
    if (!this.musicBus) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(midiToFreq(midi), now);

    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.065, now + 0.025);
    g.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

    osc.connect(g);
    g.connect(this.musicBus);
    osc.start(now);
    osc.stop(now + durationSec + 0.05);
  }

  private playSoftKick(ctx: AudioContext) {
    if (!this.musicBus) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(102, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.13);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.28, now + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.22);
    osc.connect(g);
    g.connect(this.musicBus);
    osc.start(now);
    osc.stop(now + 0.25);
  }

  private playBrushedSnare(ctx: AudioContext) {
    if (!this.musicBus || !this.noiseBuffer) return;
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1750;
    bp.Q.value = 0.8;

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.11, now + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.14);

    src.connect(bp);
    bp.connect(g);
    g.connect(this.musicBus);
    src.start(now, Math.random() * 2, 0.16);
  }

  private playSoftHat(ctx: AudioContext, accent = false) {
    if (!this.musicBus || !this.noiseBuffer) return;
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 5400;

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(accent ? 0.055 : 0.03, now + 0.003);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.045);

    src.connect(hp);
    hp.connect(g);
    g.connect(this.musicBus);
    src.start(now, Math.random() * 2, 0.06);
  }

  private scheduleStep() {
    if (!this.isPlayingMusic) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    const pattern = TRACK_PATTERNS[this.currentTrackId];
    const eighthSec = 60 / pattern.bpm / 2;
    const barLength = 8; // 8 eighth notes per chord bar
    const stepInBar = this.stepIndex % barLength;
    const chordIdx = Math.floor(this.stepIndex / barLength) % pattern.chords.length;

    // Beat 1 of bar: chord + bass
    if (stepInBar === 0) {
      this.playRhodesChord(ctx, pattern.chords[chordIdx], eighthSec * 7.4);
      this.playBassNote(ctx, pattern.bass[chordIdx], eighthSec * 6.5);
    }

    // Gentle melodic accent notes
    if ((stepInBar === 2 || stepInBar === 5 || stepInBar === 7) && Math.random() < 0.65) {
      const note =
        pattern.melodyPool[Math.floor(Math.random() * pattern.melodyPool.length)];
      this.playMelodyBell(ctx, note, eighthSec * 2.4);
    }

    // Soft lo-fi drum groove
    if (this.beatEnabled) {
      if (stepInBar === 0 || stepInBar === 5) {
        this.playSoftKick(ctx);
      }
      if (stepInBar === 2 || stepInBar === 6) {
        this.playBrushedSnare(ctx);
      }
      this.playSoftHat(ctx, stepInBar % 2 === 0);
    }

    this.stepIndex++;
    // Subtle lo-fi swing feel on alternating eighth notes
    const swingRatio = stepInBar % 2 === 0 ? 1.1 : 0.9;
    this.schedulerTimer = window.setTimeout(() => {
      this.scheduleStep();
    }, eighthSec * swingRatio * 1000);
  }

  public startMusic(trackId?: LofiTrackId) {
    if (trackId) this.currentTrackId = trackId;
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (this.schedulerTimer) {
      window.clearTimeout(this.schedulerTimer);
      this.schedulerTimer = null;
    }
    this.isPlayingMusic = true;
    this.stepIndex = 0;
    this.scheduleStep();
    this.syncAmbientNodes();
  }

  public stopMusic() {
    this.isPlayingMusic = false;
    if (this.schedulerTimer) {
      window.clearTimeout(this.schedulerTimer);
      this.schedulerTimer = null;
    }
  }

  public setTrack(trackId: LofiTrackId) {
    this.currentTrackId = trackId;
    if (this.isPlayingMusic) {
      this.startMusic(trackId);
    }
  }

  public setBeatEnabled(enabled: boolean) {
    this.beatEnabled = enabled;
  }

  public setMasterVolume(volume: number) {
    this.masterVolume = Math.max(0, Math.min(1, volume));
    if (this.ctx && this.masterGain) {
      this.masterGain.gain.setTargetAtTime(
        this.muted ? 0 : this.masterVolume,
        this.ctx.currentTime,
        0.04
      );
    }
  }

  public setMuted(muted: boolean) {
    this.muted = muted;
    if (this.ctx && this.masterGain) {
      this.masterGain.gain.setTargetAtTime(
        this.muted ? 0 : this.masterVolume,
        this.ctx.currentTime,
        0.04
      );
    }
  }

  public setAmbientVolume(key: AmbientLayerKey, volume: number) {
    this.ambientVolumes[key] = Math.max(0, Math.min(1, volume));
    this.syncAmbientNodes();
  }
}

export const lofiAudioEngine = new LofiAudioEngine();
