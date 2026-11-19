import React, { useEffect } from 'react';
import confetti from 'canvas-confetti';
import { AnimatePresence, motion } from 'motion/react';
import { Coins, Sparkles, Volume2, VolumeX, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useLofiAudio } from '../context/AudioContext';
import { APP_COPY } from '../lib/i18n';
import { playCelebrationSfx } from '../lib/soundEffects';
import { FrogyMascot } from './FrogyMascot';

export function CelebrationOverlay() {
  const { user, language, celebrationEvent, dismissCelebration } = useApp();
  const { sfxMuted, toggleSfxMuted } = useLofiAudio();
  const copy = APP_COPY[language].celebration;

  useEffect(() => {
    if (!celebrationEvent) return;

    playCelebrationSfx(celebrationEvent.kind, sfxMuted);

    try {
      confetti({
        particleCount: celebrationEvent.kind === 'bossDefeat' ? 130 : 95,
        spread: 85,
        origin: { y: 0.56 },
        colors:
          celebrationEvent.kind === 'streakFreeze'
            ? ['#38bdf8', '#64ffda', '#e0f2fe', '#7dd3fc']
            : ['#FF4081', '#64ffda', '#fbbf24', '#38bdf8', '#7C5CBF'],
      });
    } catch {
      // Ignore confetti error in headless environments
    }

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') dismissCelebration();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [celebrationEvent, sfxMuted, dismissCelebration]);

  if (!celebrationEvent) return null;

  const isFreeze = celebrationEvent.kind === 'streakFreeze';
  const isBoss = celebrationEvent.kind === 'bossDefeat';

  const eyebrow = isFreeze
    ? copy.freezeEyebrow
    : isBoss
      ? copy.bossEyebrow
      : copy.levelUpEyebrow;

  const title = isFreeze
    ? copy.freezeTitle(celebrationEvent.newStreak ?? user?.streakCount ?? 1)
    : isBoss
      ? copy.bossTitle(celebrationEvent.bossName || 'Boss')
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
          className="fixed inset-0 bg-[#040c18]/70 backdrop-blur-xs"
        />

        <motion.div
          initial={{ opacity: 0, scale: 0.9, y: 18 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.92, y: 12 }}
          transition={{ type: 'spring', stiffness: 280, damping: 22 }}
          className="relative z-10 w-full max-w-md rounded-3xl border border-[#c5d6ec] dark:border-[#2e4a72] bg-white dark:bg-[#172a45] p-6 sm:p-7 text-center shadow-2xl overflow-hidden"
        >
          {/* Top Action Bar: Mute SFX + Close */}
          <div className="flex items-center justify-between gap-2 mb-3">
            <button
              type="button"
              onClick={toggleSfxMuted}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl border border-[#c5d6ec] dark:border-[#233554] bg-[#edf4fc] dark:bg-[#0a192f] text-[11px] font-semibold text-[#324a6d] dark:text-[#a8b2d1] hover:border-[#64ffda] cursor-pointer"
            >
              {sfxMuted ? (
                <VolumeX className="w-3.5 h-3.5 text-[#ef4444]" />
              ) : (
                <Volume2 className="w-3.5 h-3.5 text-[#0f766e] dark:text-[#64ffda]" />
              )}
              <span>{sfxMuted ? copy.unmuteSfx : copy.muteSfx}</span>
            </button>

            <button
              type="button"
              onClick={dismissCelebration}
              className="p-1.5 rounded-lg text-[#4a6285] dark:text-[#a8b2d1] hover:bg-[#edf4fc] dark:hover:bg-[#0a192f] cursor-pointer"
              aria-label={copy.continueBtn}
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Jumping Happy Frogy Stage */}
          <div className="flex justify-center py-2">
            <motion.div
              animate={{
                y: [0, -16, 0, -10, 0],
                rotate: [0, -3, 3, -2, 0],
              }}
              transition={{
                duration: 1.35,
                repeat: Infinity,
                repeatDelay: 0.4,
                ease: 'easeInOut',
              }}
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

          <span
            className={`mt-2 inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider ${
              isFreeze
                ? 'text-[#0284c7] dark:text-[#38bdf8]'
                : 'text-[#0f766e] dark:text-[#64ffda]'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>{eyebrow}</span>
          </span>

          <h2 className="font-display text-2xl font-bold text-[#0a192f] dark:text-[#e6f1ff] mt-1.5 leading-snug">
            {title}
          </h2>

          <p className="text-sm text-[#324a6d] dark:text-[#a8b2d1] mt-2 leading-relaxed">
            {desc}
          </p>

          {(celebrationEvent.xpGained || celebrationEvent.coinsGained) && (
            <div className="mt-4 grid grid-cols-2 gap-2.5">
              {Boolean(celebrationEvent.xpGained) && (
                <div className="rounded-2xl border border-[#c5d6ec] dark:border-[#233554] bg-[#edf4fc] dark:bg-[#0a192f] p-3">
                  <p className="text-[11px] font-medium text-[#4a6285] dark:text-[#a8b2d1]">
                    {copy.xpLabel}
                  </p>
                  <p className="font-mono text-lg font-bold text-[#0f766e] dark:text-[#64ffda] mt-0.5">
                    +{celebrationEvent.xpGained} XP
                  </p>
                </div>
              )}
              {Boolean(celebrationEvent.coinsGained) && (
                <div className="rounded-2xl border border-[#c5d6ec] dark:border-[#233554] bg-[#edf4fc] dark:bg-[#0a192f] p-3">
                  <p className="text-[11px] font-medium text-[#4a6285] dark:text-[#a8b2d1]">
                    {copy.coinsLabel}
                  </p>
                  <p className="font-mono text-lg font-bold text-[#b45309] dark:text-[#fbbf24] mt-0.5 inline-flex items-center justify-center gap-1">
                    <Coins className="w-4 h-4" />
                    +{celebrationEvent.coinsGained}
                  </p>
                </div>
              )}
            </div>
          )}

          <button
            type="button"
            onClick={dismissCelebration}
            className="mt-5 w-full min-h-[44px] py-2.5 px-5 rounded-xl bg-[#FF4081] hover:bg-[#E73370] text-white text-sm font-bold transition-colors cursor-pointer"
          >
            {copy.continueBtn}
          </button>
        </motion.div>
      </div>
    </AnimatePresence>
  );
}
