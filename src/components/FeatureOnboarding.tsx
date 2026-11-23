import React, { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowRight,
  ChevronLeft,
  Compass,
  HelpCircle,
  Lightbulb,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useReducedMotionPref } from '../context/MotionPreferencesContext';
import { FEATURE_ONBOARDING_GUIDES } from '../lib/onboardingGuides';
import { OnboardingFeatureKey } from '../types';
import { FrogyMascot } from './FrogyMascot';
import { Button, ProgressBar } from './ui';

interface FeatureOnboardingProps {
  featureKey: OnboardingFeatureKey;
}

export function FeatureOnboarding({ featureKey }: FeatureOnboardingProps) {
  const { user, language, loadingUser, onboardingCompleted, markOnboardingCompleted } = useApp();
  const reducedMotion = useReducedMotionPref();

  const isCompleted = Boolean(onboardingCompleted?.[featureKey]);
  const [open, setOpen] = useState(false);
  const [stepIdx, setStepIdx] = useState(0);

  // Trigger automatically the first time a user visits a feature
  useEffect(() => {
    if (loadingUser) return;
    if (!isCompleted) {
      const timer = window.setTimeout(() => {
        setStepIdx(0);
        setOpen(true);
      }, 220);
      return () => window.clearTimeout(timer);
    }
    setOpen(false);
  }, [featureKey, isCompleted, loadingUser]);

  const handleClose = useCallback(() => {
    setOpen(false);
    void markOnboardingCompleted(featureKey);
  }, [featureKey, markOnboardingCompleted]);

  // Esc key & body scroll lock
  useEffect(() => {
    if (!open || typeof document === 'undefined') return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') handleClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, handleClose]);

  if (typeof document === 'undefined') return null;

  const guide = FEATURE_ONBOARDING_GUIDES[featureKey][language];
  const steps = guide.steps;
  const total = steps.length;
  const current = steps[stepIdx] || steps[0];
  const isEn = language === 'en';

  const accentTextClass =
    guide.accent === 'pink'
      ? 'text-[var(--pink)]'
      : guide.accent === 'blue'
        ? 'text-[var(--blue)]'
        : guide.accent === 'yellow'
          ? 'text-[#B45309] dark:text-[#FBBF24]'
          : 'text-[var(--green-dark)] dark:text-[#7CE0B0]';

  return createPortal(
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-[85] overflow-y-auto overscroll-contain"
          role="dialog"
          aria-modal="true"
          aria-label={guide.featureTitle}
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={handleClose}
            className="fixed inset-0 bg-black/50 backdrop-blur-[2px]"
          />

          <div className="relative z-10 flex min-h-full items-center justify-center p-4 sm:p-6">
            <motion.div
              initial={reducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.96, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={reducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.96, y: 8 }}
              transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-[520px] overflow-hidden rounded-[22px] border border-[var(--line)] bg-[var(--surface)] shadow-[0_20px_50px_rgba(31,42,36,0.2)] flex flex-col"
            >
              {/* Header */}
              <div className="px-5 pt-4 pb-3.5 sm:px-6 sm:pt-5 border-b border-[var(--line)]">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className={`inline-flex items-center gap-1.5 text-[12px] font-semibold ${accentTextClass}`}>
                      <Compass className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">{guide.featureTitle}</span>
                    </div>
                    <p className="text-[12px] text-[var(--muted)] mt-0.5 line-clamp-1">
                      {guide.subtitle}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-[12px] font-semibold text-[var(--muted)] tabular-nums whitespace-nowrap">
                      {isEn ? `Step ${stepIdx + 1} of ${total}` : `Langkah ${stepIdx + 1} dari ${total}`}
                    </span>
                    <button
                      type="button"
                      onClick={handleClose}
                      className="w-8 h-8 rounded-lg flex items-center justify-center text-[var(--muted)] hover:text-[var(--ink)] hover:bg-[var(--soft)] transition-colors cursor-pointer"
                      aria-label={isEn ? 'Skip guide' : 'Lewati panduan'}
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <ProgressBar value={stepIdx + 1} max={total} height="sm" className="mt-3" />
              </div>

              {/* Body */}
              <div className="px-5 py-4 sm:px-6 sm:py-5 space-y-4">
                <div className="flex items-center gap-3.5 p-3.5 rounded-[16px] border border-[var(--line)] bg-[var(--soft)]/70">
                  <div className="shrink-0">
                    <FrogyMascot
                      mood={stepIdx === total - 1 ? 'celebrating' : stepIdx === 0 ? 'happy' : 'studying'}
                      equippedMascot={user?.equippedMascot}
                      equippedHat={user?.equippedHat}
                      equippedGlasses={user?.equippedGlasses}
                      equippedBackground={user?.equippedBackground}
                      size="sm"
                    />
                  </div>
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <p className={`text-[12px] font-semibold ${accentTextClass}`}>
                      {current.spotlightLabel}
                    </p>
                    <h2 className="font-display text-[18px] sm:text-[19px] font-semibold text-[var(--ink)] leading-snug">
                      {current.title}
                    </h2>
                  </div>
                </div>

                <p className="text-[14px] text-[var(--ink)] leading-relaxed">
                  {current.desc}
                </p>

                <div className="rounded-[14px] border border-[var(--green)]/25 bg-[var(--green-light)]/50 px-3.5 py-2.5 flex items-start gap-2.5">
                  <Lightbulb className="w-4 h-4 text-[var(--green-dark)] dark:text-[#7CE0B0] shrink-0 mt-0.5" />
                  <p className="text-[13px] text-[var(--ink)] leading-relaxed">{current.tip}</p>
                </div>

                {/* Step dots */}
                <div className="flex items-center justify-center gap-1.5 pt-1" role="tablist" aria-label={isEn ? 'Guide steps' : 'Langkah panduan'}>
                  {steps.map((s, idx) => (
                    <button
                      key={s.title}
                      type="button"
                      onClick={() => setStepIdx(idx)}
                      aria-label={isEn ? `Go to step ${idx + 1}` : `Ke langkah ${idx + 1}`}
                      aria-selected={idx === stepIdx}
                      role="tab"
                      className={`h-2 rounded-full transition-all cursor-pointer ${
                        idx === stepIdx
                          ? 'w-6 bg-[var(--green)]'
                          : 'w-2 bg-[var(--line)] hover:bg-[var(--muted)]'
                      }`}
                    />
                  ))}
                </div>
              </div>

              {/* Footer */}
              <div className="px-5 py-3.5 sm:px-6 sm:py-4 border-t border-[var(--line)] bg-[var(--soft)]/45 flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={handleClose}
                  className="text-[13px] font-semibold text-[var(--muted)] hover:text-[var(--ink)] cursor-pointer min-h-[38px] px-2.5 rounded-xl hover:bg-[var(--soft)] transition-colors shrink-0 whitespace-nowrap"
                >
                  {isEn ? 'Skip' : 'Lewati'}
                </button>

                <div className="flex items-center gap-2 shrink-0">
                  {stepIdx > 0 && (
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => setStepIdx((i) => Math.max(0, i - 1))}
                      leftIcon={<ChevronLeft className="w-4 h-4" />}
                    >
                      {isEn ? 'Back' : 'Kembali'}
                    </Button>
                  )}

                  {stepIdx + 1 < total ? (
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={() => setStepIdx((i) => Math.min(total - 1, i + 1))}
                      rightIcon={<ArrowRight className="w-4 h-4" />}
                    >
                      {isEn ? 'Next' : 'Lanjut'}
                    </Button>
                  ) : (
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={handleClose}
                      rightIcon={<ArrowRight className="w-4 h-4" />}
                    >
                      {isEn ? 'Got it' : 'Mengerti'}
                    </Button>
                  )}
                </div>
              </div>
            </motion.div>
          </div>
        </div>
      )}
    </AnimatePresence>,
    document.body
  );
}

interface FeatureHelpButtonProps {
  featureKey: OnboardingFeatureKey;
  className?: string;
}

export function FeatureHelpButton({ featureKey, className = '' }: FeatureHelpButtonProps) {
  const { language, resetFeatureOnboarding } = useApp();
  const isEn = language === 'en';

  return (
    <button
      type="button"
      onClick={() => void resetFeatureOnboarding(featureKey)}
      title={isEn ? 'Replay feature guide' : 'Putar ulang panduan fitur'}
      aria-label={isEn ? 'Open feature guide' : 'Buka panduan fitur'}
      className={`inline-flex items-center justify-center gap-1.5 min-h-[38px] px-3 rounded-[12px] border border-[var(--line)] bg-[var(--surface)] hover:bg-[var(--soft)] text-[13px] font-semibold text-[var(--muted)] hover:text-[var(--ink)] transition-colors cursor-pointer whitespace-nowrap shrink-0 ${className}`}
    >
      <HelpCircle className="w-4 h-4 text-[var(--green)] shrink-0" />
      <span>{isEn ? 'Guide' : 'Panduan'}</span>
    </button>
  );
}
