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
          className="fixed inset-0 bg-[#040c18]/70 backdrop-blur-xs"
        />

        <motion.div
          initial={{ opacity: 0, scale: 0.94, y: 16 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.94, y: 12 }}
          transition={{ duration: 0.2 }}
          className="relative z-10 w-full max-w-lg rounded-3xl border border-[#c5d6ec] dark:border-[#2e4a72] bg-white dark:bg-[#172a45] p-5 sm:p-7 shadow-2xl"
        >
          {/* Header Row */}
          <div className="flex items-center justify-between gap-3">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#0f766e] dark:text-[#64ffda]">
              <Sparkles className="w-3.5 h-3.5" />
              <span>{copy.badge}</span>
            </span>

            <div className="flex items-center gap-2">
              <span className="font-mono text-xs font-semibold text-[#4a6285] dark:text-[#a8b2d1]">
                {copy.stepOf(stepIdx + 1, total)}
              </span>
              <button
                type="button"
                onClick={finishTour}
                className="p-1.5 rounded-lg text-[#4a6285] dark:text-[#a8b2d1] hover:bg-[#edf4fc] dark:hover:bg-[#0a192f] cursor-pointer"
                aria-label={copy.skipBtn}
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Step Progress Bar */}
          <div className="mt-3 grid grid-cols-4 gap-1.5">
            {copy.steps.map((_, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => setStepIdx(idx)}
                aria-label={copy.stepOf(idx + 1, total)}
                className={`h-1.5 rounded-full transition-colors cursor-pointer ${
                  idx <= stepIdx
                    ? 'bg-[#FF4081] dark:bg-[#64ffda]'
                    : 'bg-[#d8e6f7] dark:bg-[#0a192f]'
                }`}
              />
            ))}
          </div>

          {/* Frogy Speech Bubble + Stage */}
          <div className="mt-5 flex flex-col sm:flex-row items-center gap-4 p-4 rounded-2xl bg-[#edf4fc] dark:bg-[#0a192f] border border-[#c5d6ec] dark:border-[#233554]">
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
              <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#FF4081] mb-1">
                <StepIcon className="w-3.5 h-3.5" />
                <span>{language === 'id' ? 'Panduan Animal Study' : 'Animal Study Guide'}</span>
              </div>
              <p className="text-xs sm:text-sm font-medium text-[#0a192f] dark:text-[#e6f1ff] leading-relaxed">
                “{current.frogyLine}”
              </p>
            </div>
          </div>

          {/* Step Body */}
          <div className="mt-4">
            <h2 className="font-display text-xl font-bold text-[#0a192f] dark:text-[#e6f1ff]">
              {current.title}
            </h2>
            <p className="text-sm text-[#324a6d] dark:text-[#a8b2d1] mt-1.5 leading-relaxed">
              {current.desc}
            </p>

            <button
              type="button"
              onClick={handleActionClick}
              className="mt-3.5 inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-[#FF4081]/40 bg-[#FF4081]/10 hover:bg-[#FF4081] text-[#D81B60] hover:text-white dark:text-[#FF8AB3] dark:hover:text-white text-xs font-bold transition-colors cursor-pointer"
            >
              <StepIcon className="w-3.5 h-3.5" />
              <span>{current.cta}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Navigation Footer */}
          <div className="mt-6 pt-4 border-t border-[#dbe7f7] dark:border-[#233554] flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={finishTour}
              className="text-xs font-semibold text-[#4a6285] dark:text-[#a8b2d1] hover:text-[#0a192f] dark:hover:text-[#e6f1ff] cursor-pointer"
            >
              {copy.skipBtn}
            </button>

            <div className="flex items-center gap-2">
              {stepIdx > 0 && (
                <button
                  type="button"
                  onClick={() => setStepIdx((i) => Math.max(0, i - 1))}
                  className="inline-flex items-center gap-1 min-h-[40px] px-3.5 py-2 rounded-xl border border-[#c5d6ec] dark:border-[#2e4a72] text-xs font-semibold text-[#0a192f] dark:text-[#e6f1ff] hover:border-[#64ffda] cursor-pointer"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                  <span>{copy.backBtn}</span>
                </button>
              )}

              {stepIdx + 1 < total ? (
                <button
                  type="button"
                  onClick={() => setStepIdx((i) => Math.min(total - 1, i + 1))}
                  className="inline-flex items-center gap-1.5 min-h-[40px] px-5 py-2 rounded-xl bg-[#FF4081] hover:bg-[#E73370] text-white text-xs font-bold transition-colors cursor-pointer"
                >
                  <span>{copy.nextBtn}</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={finishTour}
                  className="inline-flex items-center gap-1.5 min-h-[40px] px-5 py-2 rounded-xl bg-[#0f766e] dark:bg-[#64ffda] text-white dark:text-[#0a192f] text-xs font-bold transition-opacity hover:opacity-90 cursor-pointer"
                >
                  <span>{copy.finishBtn}</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
}
