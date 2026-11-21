import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowRight,
  ChevronLeft,
  Compass,
  ShieldCheck,
  Sparkles,
  Swords,
  UploadCloud,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { APP_COPY } from '../lib/i18n';
import { FrogyMascot } from './FrogyMascot';
import { Button, ProgressBar } from './ui';

const ONBOARDING_STORAGE_KEY = 'frogystudy_onboarding_done_v1';

export function resetOnboardingTour(): void {
  try {
    localStorage.removeItem(ONBOARDING_STORAGE_KEY);
  } catch {
    // ignore
  }
}

export function hasCompletedOnboardingTour(): boolean {
  try {
    return localStorage.getItem(ONBOARDING_STORAGE_KEY) === '1';
  } catch {
    return true;
  }
}

interface OnboardingTourProps {
  forceOpen?: boolean;
  onCloseForce?: () => void;
}

export function OnboardingTour({ forceOpen = false, onCloseForce }: OnboardingTourProps) {
  const { user, language, setUploadModalOpen } = useApp();
  const navigate = useNavigate();
  const copy = APP_COPY[language].onboarding;

  const [open, setOpen] = useState<boolean>(() => {
    if (forceOpen) return true;
    return !hasCompletedOnboardingTour();
  });
  const [stepIdx, setStepIdx] = useState(0);

  useEffect(() => {
    if (forceOpen) {
      setStepIdx(0);
      setOpen(true);
    }
  }, [forceOpen]);

  const finishTour = () => {
    try {
      localStorage.setItem(ONBOARDING_STORAGE_KEY, '1');
    } catch {
      // ignore
    }
    setOpen(false);
    onCloseForce?.();
  };

  const total = copy.steps.length;
  const current = copy.steps[stepIdx] || copy.steps[0];
  const stepIcons = [UploadCloud, Compass, Swords, ShieldCheck];
  const StepIcon = stepIcons[stepIdx] || Sparkles;

  const handleActionClick = () => {
    finishTour();
    if (stepIdx === 0) {
      setUploadModalOpen(true);
    } else if (stepIdx === 1) {
      navigate('/lobby');
    } else if (stepIdx === 2) {
      navigate('/arena');
    } else {
      navigate('/shop');
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-50 overflow-y-auto overscroll-contain"
          role="dialog"
          aria-modal="true"
          aria-label={copy.badge}
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={finishTour}
            className="fixed inset-0 bg-black/45 backdrop-blur-[2px]"
          />

          <div className="flex min-h-full items-center justify-center p-3 sm:p-6 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))] pl-[max(0.75rem,env(safe-area-inset-left))] pr-[max(0.75rem,env(safe-area-inset-right))]">
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 14 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 10 }}
              transition={{ duration: 0.18 }}
              className="relative z-10 w-full max-w-[440px] sm:max-w-[540px] md:max-w-[580px] max-h-[calc(100dvh-1.5rem)] sm:max-h-[calc(100dvh-3rem)] flex flex-col overflow-hidden rounded-[22px] border border-[var(--line)] bg-[var(--surface)] shadow-[var(--shadow-soft)]"
            >
              {/* Pinned Header */}
              <div className="shrink-0 px-4 pt-4 pb-3 sm:px-6 sm:pt-5 border-b border-[var(--line)]/60">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[var(--green-dark)] dark:text-[#7CE0B0] min-w-0 truncate">
                    <Sparkles className="w-4 h-4 shrink-0" />
                    <span className="truncate">{copy.badge}</span>
                  </span>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="text-[12px] sm:text-[13px] font-semibold text-[var(--muted)] tabular-nums whitespace-nowrap">
                      {copy.stepOf(stepIdx + 1, total)}
                    </span>
                    <button
                      type="button"
                      onClick={finishTour}
                      className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl text-[var(--muted)] hover:text-[var(--ink)] hover:bg-[var(--soft)] cursor-pointer"
                      aria-label={copy.skipBtn}
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <ProgressBar value={stepIdx + 1} max={total} height="sm" className="mt-2.5" />
              </div>

              {/* Scrollable Body for small iPhone portrait/landscape & iPad Split View */}
              <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 py-4 sm:px-6 sm:py-5 space-y-4">
                <div className="flex flex-row items-center gap-3 sm:gap-4 p-3.5 sm:p-4 rounded-[16px] bg-[var(--green-light)]/60 border border-[var(--green)]/20">
                  <div className="shrink-0 sm:hidden">
                    <FrogyMascot
                      mood={stepIdx === 3 ? 'celebrating' : stepIdx === 1 ? 'studying' : 'happy'}
                      equippedMascot={user?.equippedMascot}
                      equippedHat={user?.equippedHat}
                      equippedGlasses={user?.equippedGlasses}
                      equippedBackground={user?.equippedBackground}
                      size="sm"
                    />
                  </div>
                  <div className="hidden sm:block shrink-0">
                    <FrogyMascot
                      mood={stepIdx === 3 ? 'celebrating' : stepIdx === 1 ? 'studying' : 'happy'}
                      equippedMascot={user?.equippedMascot}
                      equippedHat={user?.equippedHat}
                      equippedGlasses={user?.equippedGlasses}
                      equippedBackground={user?.equippedBackground}
                      size="md"
                    />
                  </div>
                  <div className="min-w-0 text-left">
                    <div className="inline-flex items-center gap-1.5 text-[12px] sm:text-[13px] font-semibold text-[var(--green-dark)] dark:text-[#7CE0B0] mb-1">
                      <StepIcon className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
                      <span>{language === 'id' ? 'Panduan AnimalStudy' : 'AnimalStudy Guide'}</span>
                    </div>
                    <p className="text-[13.5px] sm:text-[14px] font-medium text-[var(--ink)] leading-relaxed">
                      “{current.frogyLine}”
                    </p>
                  </div>
                </div>

                <div>
                  <h2 className="font-display text-[18px] sm:text-[20px] font-semibold text-[var(--ink)] leading-snug">
                    {current.title}
                  </h2>
                  <p className="text-[13.5px] sm:text-[14px] text-[var(--muted)] mt-1.5 leading-relaxed">
                    {current.desc}
                  </p>

                  <Button
                    variant="soft"
                    size="sm"
                    onClick={handleActionClick}
                    leftIcon={<StepIcon className="w-4 h-4 text-[var(--green)]" />}
                    rightIcon={<ArrowRight className="w-4 h-4" />}
                    className="mt-3.5 w-full sm:w-auto"
                  >
                    {current.cta}
                  </Button>
                </div>
              </div>

              {/* Pinned Footer */}
              <div className="shrink-0 px-4 py-3 sm:px-6 sm:py-4 border-t border-[var(--line)] bg-[var(--surface)] flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={finishTour}
                  className="text-[13px] font-semibold text-[var(--muted)] hover:text-[var(--ink)] cursor-pointer min-h-[44px] px-2"
                >
                  {copy.skipBtn}
                </button>

                <div className="flex items-center gap-2 ml-auto">
                  {stepIdx > 0 && (
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => setStepIdx((i) => Math.max(0, i - 1))}
                      leftIcon={<ChevronLeft className="w-4 h-4" />}
                    >
                      {copy.backBtn}
                    </Button>
                  )}

                  {stepIdx + 1 < total ? (
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={() => setStepIdx((i) => Math.min(total - 1, i + 1))}
                      rightIcon={<ArrowRight className="w-4 h-4" />}
                    >
                      {copy.nextBtn}
                    </Button>
                  ) : (
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={finishTour}
                      rightIcon={<ArrowRight className="w-4 h-4" />}
                    >
                      {copy.finishBtn}
                    </Button>
                  )}
                </div>
              </div>
            </motion.div>
          </div>
        </div>
      )}
    </AnimatePresence>
  );
}
