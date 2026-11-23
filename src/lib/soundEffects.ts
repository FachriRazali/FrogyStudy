export type CelebrationSfxKind = 'levelUp' | 'hunterVictory' | 'bossDefeat' | 'streakFreeze';

let sharedAudioCtx: AudioContext | null = null;

function getCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtor) return null;
  if (!sharedAudioCtx) {
    sharedAudioCtx = new AudioCtor();
  }
  if (sharedAudioCtx.state === 'suspended') {
    sharedAudioCtx.resume().catch(() => {});
  }
  return sharedAudioCtx;
}

export function playCelebrationSfx(kind: CelebrationSfxKind, muted = false): void {
  if (muted) return;
  try {
    const ctx = getCtx();
    if (!ctx) return;
    const now = ctx.currentTime;

    const scheduleNote = (
      freq: number,
      startOffset: number,
      duration: number,
      type: OscillatorType = 'triangle',
      peakGain = 0.14
    ) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now + startOffset);
      gain.gain.setValueAtTime(0.0001, now + startOffset);
      gain.gain.exponentialRampToValueAtTime(peakGain, now + startOffset + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + startOffset + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + startOffset);
      osc.stop(now + startOffset + duration + 0.03);
    };

    if (kind === 'levelUp') {
      // Bright upward celebratory major arpeggio + sparkle octave
      const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5];
      notes.forEach((n, idx) => scheduleNote(n, idx * 0.075, 0.28, 'triangle', 0.15));
      scheduleNote(1046.5, 0.42, 0.42, 'sine', 0.12);
    } else if (kind === 'hunterVictory' || kind === 'bossDefeat') {
      // Heroic victory fanfare
      scheduleNote(392.0, 0.0, 0.14, 'square', 0.08);
      scheduleNote(523.25, 0.11, 0.14, 'triangle', 0.14);
      scheduleNote(659.25, 0.22, 0.16, 'triangle', 0.14);
      scheduleNote(783.99, 0.34, 0.35, 'triangle', 0.16);
      scheduleNote(1046.5, 0.5, 0.55, 'sine', 0.15);
    } else {
      // Crystalline Streak Freeze chime
      scheduleNote(880, 0.0, 0.22, 'sine', 0.12);
      scheduleNote(1174.66, 0.09, 0.26, 'sine', 0.12);
      scheduleNote(1567.98, 0.18, 0.35, 'triangle', 0.11);
    }
  } catch {
    // Ignore autoplay restriction or WebAudio unavailability
  }
}
