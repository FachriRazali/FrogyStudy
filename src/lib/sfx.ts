import { Howl } from 'howler';
import { getSfxEnabledSync } from '../context/MotionPreferencesContext';

export type SfxName = 'coin' | 'success' | 'levelup' | 'wrong' | 'pop' | 'hop';

const SFX_FILES: Record<SfxName, string> = {
  coin: '/sfx/coin.mp3',
  success: '/sfx/success.mp3',
  levelup: '/sfx/levelup.mp3',
  wrong: '/sfx/wrong.mp3',
  pop: '/sfx/pop.mp3',
  hop: '/sfx/hop.mp3',
};

const howlCache: Partial<Record<SfxName, Howl>> = {};

function getHowl(name: SfxName): Howl | null {
  if (typeof window === 'undefined') return null;
  if (!howlCache[name]) {
    try {
      howlCache[name] = new Howl({
        src: [SFX_FILES[name]],
        volume: 0.4,
        preload: true,
      });
    } catch {
      return null;
    }
  }
  return howlCache[name] ?? null;
}

export function play(name: SfxName, forceMute = false): void {
  if (forceMute || !getSfxEnabledSync()) return;
  try {
    const sound = getHowl(name);
    if (!sound) return;
    sound.volume(0.4);
    sound.play();
  } catch {
    // Ignore audio playback issues when user hasn't interacted yet
  }
}

export const sfx = {
  play,
};
