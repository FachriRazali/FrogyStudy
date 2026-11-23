import React, { useEffect } from 'react';
import confetti from 'canvas-confetti';
import { AnimatePresence, motion } from 'motion/react';
import { Coins, Sparkles, Volume2, VolumeX, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useLofiAudio } from '../context/AudioContext';
import { useReducedMotionPref } from '../context/MotionPreferencesContext';
import { APP_COPY } from '../lib/i18n';
import { sfx } from '../lib/sfx';
import { FrogyMascot } from './FrogyMascot';
import { Badge, Button } from './ui';

export function CelebrationOverlay() {
  const { user, language, celebrationEvent, dismissCelebration } = useApp();
  const { sfxMuted, toggleSfxMuted } = useLofiAudio();
  const reducedMotion = useReducedMotionPref();
  const copy = APP_COPY[language].celebration;

  useEffect(() => {
    if (!celebrationEvent) return;

    sfx.play(celebrationEvent.kind === 'levelUp' ? 'levelup' : 'success', sfxMuted);

    if (!reducedMotion) {
      try {
        confetti({
          particleCount:
            celebrationEvent.kind === 'hunterVictory' || celebrationEvent.kind === 'bossDefeat'
              ? 120
              : 85,
          spread: 80,
          origin: { y: 0.56 },
          colors:
            celebrationEvent.kind === 'streakFreeze'
              ? ['#3B6FD6', '#2F9E6B', '#E6EEFB', '#E3F4EA']
              : ['#EC5F8C', '#2F9E6B', '#FDE8EF', '#FFF3D6'],
        });
      } catch {
        // Ignore confetti error in headless environments
      }
    }

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') dismissCelebration();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [celebrationEvent, sfxMuted, reducedMotion, dismissCelebration]);

  if (!celebrationEvent) return null;

  const isFreeze = celebrationEvent.kind === 'streakFreeze';
  const isBoss =
    celebrationEvent.kind === 'hunterVictory' || celebrationEvent.kind === 'bossDefeat';

  const eyebrow = isFreeze
    ? copy.freezeEyebrow
    : isBoss
      ? copy.bossEyebrow
      : copy.levelUpEyebrow;

  const title = isFreeze
    ? copy.freezeTitle(celebrationEvent.newStreak ?? user?.streakCount ?? 1)
    : isBoss
      ? copy.bossTitle(celebrationEvent.bossName || 'Hunter Target')
      : copy.levelUpTitle(celebrationEvent.level ?? user?.level ?? 2);

  const desc = isFreeze ? copy.freezeDesc : isBoss ? copy.bossDesc : copy.levelUpDesc;

  return (
    <AnimatePresence>
      <div
        className="fixed inset-0 z-50 flex items-center justify-center p-4"
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={dismissCelebration}
          className="fixed inset-0 bg-black/50 backdrop-blur-[2px]"
        />

        <motion.div
          initial={reducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.92, y: 16 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={reducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.94, y: 12 }}
          transition={{ duration: 0.2 }}
          className="relative z-10 w-full max-w-md rounded-[24px] border border-[var(--line)] bg-[var(--surface)] p-6 sm:p-7 text-center shadow-[var(--shadow-soft)] overflow-hidden"
        >
          {/* Top Action Bar */}
          <div className="flex items-center justify-between gap-2 mb-3">
            <button
              type="button"
              onClick={toggleSfxMuted}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-[var(--line)] bg-[var(--soft)] text-[12px] font-semibold text-[var(--muted)] hover:text-[var(--ink)] cursor-pointer"
            >
              {sfxMuted ? (
                <VolumeX className="w-3.5 h-3.5 text-[#DC2626]" />
              ) : (
                <Volume2 className="w-3.5 h-3.5 text-[var(--green)]" />
              )}
              <span>{sfxMuted ? copy.unmuteSfx : copy.muteSfx}</span>
            </button>

            <button
              type="button"
              onClick={dismissCelebration}
              className="w-9 h-9 rounded-full text-[var(--muted)] hover:text-[var(--ink)] hover:bg-[var(--soft)] flex items-center justify-center cursor-pointer"
              aria-label={copy.continueBtn}
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="flex justify-center py-2">
            <motion.div
              animate={
                reducedMotion
                  ? undefined
                  : {
                      y: [0, -12, 0, -6, 0],
                    }
              }
              transition={
                reducedMotion
                  ? undefined
                  : {
                      duration: 1.4,
                      repeat: Infinity,
                      repeatDelay: 0.5,
                      ease: 'easeInOut',
                    }
              }
            >
              <FrogyMascot
                mood="celebrating"
                equippedMascot={user?.equippedMascot}
                equippedHat={user?.equippedHat}
                equippedGlasses={user?.equippedGlasses}
                equippedBackground={isFreeze ? 'ponds-morning' : user?.equippedBackground}
                size="lg"
              />
            </motion.div>
          </div>

          <Badge variant={isFreeze ? 'blue' : 'pink'} className="mt-2">
            <Sparkles className="w-3.5 h-3.5" />
            <span>{eyebrow}</span>
          </Badge>

          <h2 className="font-display text-[22px] font-semibold text-[var(--ink)] mt-2 leading-snug">
            {title}
          </h2>

          <p className="text-[14px] text-[var(--muted)] mt-2 leading-relaxed">{desc}</p>

          {(celebrationEvent.xpGained || celebrationEvent.coinsGained) && (
            <div className="mt-4 grid grid-cols-2 gap-2.5">
              {Boolean(celebrationEvent.xpGained) && (
                <div className="rounded-[16px] border border-[var(--line)] bg-[var(--green-light)]/60 p-3">
                  <p className="text-[12px] font-medium text-[var(--muted)]">{copy.xpLabel}</p>
                  <p className="text-[18px] font-bold text-[var(--green-dark)] mt-0.5 tabular-nums">
                    +{celebrationEvent.xpGained} XP
                  </p>
                </div>
              )}
              {Boolean(celebrationEvent.coinsGained) && (
                <div className="rounded-[16px] border border-[var(--line)] bg-[var(--pink-light)]/70 p-3">
                  <p className="text-[12px] font-medium text-[var(--muted)]">{copy.coinsLabel}</p>
                  <p className="text-[18px] font-bold text-[var(--pink)] mt-0.5 inline-flex items-center justify-center gap-1 tabular-nums">
                    <Coins className="w-4 h-4" />+{celebrationEvent.coinsGained}
                  </p>
                </div>
              )}
            </div>
          )}

          <Button
            variant="primary"
            size="lg"
            fullWidth
            onClick={dismissCelebration}
            className="mt-5"
          >
            {copy.continueBtn}
          </Button>
        </motion.div>
      </div>
    </AnimatePresence>
  );
}
