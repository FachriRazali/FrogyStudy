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

  if (!open) return null;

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
      <div
        className="fixed inset-0 z-50 flex items-center justify-center p-4"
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

        <motion.div
          initial={{ opacity: 0, scale: 0.95, y: 14 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 10 }}
          transition={{ duration: 0.18 }}
          className="relative z-10 w-full max-w-lg rounded-[20px] border border-[var(--line)] bg-[var(--surface)] p-5 sm:p-7 shadow-[var(--shadow-soft)]"
        >
          <div className="flex items-center justify-between gap-3">
            <span className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[var(--green-dark)] dark:text-[#7CE0B0]">
              <Sparkles className="w-4 h-4" />
              <span>{copy.badge}</span>
            </span>

            <div className="flex items-center gap-2">
              <span className="text-[13px] font-semibold text-[var(--muted)] tabular-nums">
                {copy.stepOf(stepIdx + 1, total)}
              </span>
              <button
                type="button"
                onClick={finishTour}
                className="p-2 rounded-lg text-[var(--muted)] hover:text-[var(--ink)] hover:bg-[var(--soft)] cursor-pointer"
                aria-label={copy.skipBtn}
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <ProgressBar value={stepIdx + 1} max={total} height="sm" className="mt-3" />

          <div className="mt-5 flex flex-col sm:flex-row items-center gap-4 p-4 rounded-[16px] bg-[var(--green-light)]/60 border border-[var(--green)]/20">
            <div className="shrink-0">
              <FrogyMascot
                mood={stepIdx === 3 ? 'celebrating' : stepIdx === 1 ? 'studying' : 'happy'}
                equippedMascot={user?.equippedMascot}
                equippedHat={user?.equippedHat}
                equippedGlasses={user?.equippedGlasses}
                equippedBackground={user?.equippedBackground}
                size="md"
              />
            </div>
            <div className="text-center sm:text-left">
              <div className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[var(--green-dark)] dark:text-[#7CE0B0] mb-1">
                <StepIcon className="w-4 h-4" />
                <span>{language === 'id' ? 'Panduan AnimalStudy' : 'AnimalStudy Guide'}</span>
              </div>
              <p className="text-[14px] font-medium text-[var(--ink)] leading-relaxed">
                “{current.frogyLine}”
              </p>
            </div>
          </div>

          <div className="mt-4">
            <h2 className="font-display text-[20px] font-semibold text-[var(--ink)]">
              {current.title}
            </h2>
            <p className="text-[14px] text-[var(--muted)] mt-1.5 leading-relaxed">
              {current.desc}
            </p>

            <Button
              variant="soft"
              size="sm"
              onClick={handleActionClick}
              leftIcon={<StepIcon className="w-4 h-4 text-[var(--green)]" />}
              rightIcon={<ArrowRight className="w-4 h-4" />}
              className="mt-3.5"
            >
              {current.cta}
            </Button>
          </div>

          <div className="mt-6 pt-4 border-t border-[var(--line)] flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={finishTour}
              className="text-[13px] font-semibold text-[var(--muted)] hover:text-[var(--ink)] cursor-pointer min-h-[44px] px-2"
            >
              {copy.skipBtn}
            </button>

            <div className="flex items-center gap-2">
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
    </AnimatePresence>
  );
}
