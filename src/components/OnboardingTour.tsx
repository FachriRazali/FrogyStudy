import React, { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useLocation, useNavigate } from 'react-router-dom';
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
const OPEN_ONBOARDING_EVENT = 'animalstudy:open-onboarding';

export function resetOnboardingTour(): void {
  try {
    localStorage.removeItem(ONBOARDING_STORAGE_KEY);
  } catch {
    // ignore
  }
}

export function openOnboardingTour(): void {
  resetOnboardingTour();
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(OPEN_ONBOARDING_EVENT));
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
  const location = useLocation();
  const copy = APP_COPY[language].onboarding;

  const [open, setOpen] = useState<boolean>(() => {
    if (forceOpen) return true;
    return location.pathname === '/dashboard' && !hasCompletedOnboardingTour();
  });
  const [stepIdx, setStepIdx] = useState(0);

  useEffect(() => {
    if (forceOpen) {
      setStepIdx(0);
      setOpen(true);
    }
  }, [forceOpen]);

  // Auto-open on /dashboard if tour hasn't been completed yet
  useEffect(() => {
    if (location.pathname === '/dashboard' && !hasCompletedOnboardingTour()) {
      setStepIdx(0);
      setOpen(true);
    }
  }, [location.pathname]);

  // Listen to explicit Replay Quick Guide trigger from Settings or anywhere in the app
  useEffect(() => {
    const handleOpenEvent = () => {
      setStepIdx(0);
      setOpen(true);
    };
    window.addEventListener(OPEN_ONBOARDING_EVENT, handleOpenEvent);
    return () => window.removeEventListener(OPEN_ONBOARDING_EVENT, handleOpenEvent);
  }, []);

  const finishTour = useCallback(() => {
    try {
      localStorage.setItem(ONBOARDING_STORAGE_KEY, '1');
    } catch {
      // ignore
    }
    setOpen(false);
    onCloseForce?.();
  }, [onCloseForce]);

  // Lock background scroll & support Esc key while modal is open
  useEffect(() => {
    if (!open || typeof document === 'undefined') return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        finishTour();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, finishTour]);

  const total = copy.steps.length;
  const current = copy.steps[stepIdx] || copy.steps[0];
  const stepIcons = [UploadCloud, Compass, Swords, ShieldCheck];
  const StepIcon = stepIcons[stepIdx] || Sparkles;

  const handleActionClick = () => {
    finishTour();
    if (stepIdx === 0) {
      navigate('/dashboard');
      window.setTimeout(() => setUploadModalOpen(true), 60);
    } else if (stepIdx === 1) {
      navigate('/lobby');
    } else if (stepIdx === 2) {
      navigate('/arena');
    } else {
      navigate('/shop');
    }
  };

  if (typeof document === 'undefined') return null;

  return createPortal(
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-[80] overflow-y-auto overscroll-contain"
          role="dialog"
          aria-modal="true"
          aria-label={copy.badge}
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={finishTour}
            className="fixed inset-0 bg-black/50 backdrop-blur-[3px]"
          />

          <div className="relative z-10 flex min-h-full items-center justify-center p-3.5 sm:p-6 pt-[max(0.875rem,env(safe-area-inset-top))] pb-[max(0.875rem,env(safe-area-inset-bottom))] pl-[max(0.875rem,env(safe-area-inset-left))] pr-[max(0.875rem,env(safe-area-inset-right))]">
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 8 }}
              transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-[440px] sm:max-w-[540px] md:max-w-[560px] max-h-[calc(100dvh-2rem)] sm:max-h-[calc(100dvh-3rem)] flex flex-col overflow-hidden rounded-[22px] border border-[var(--line)] bg-[var(--surface)] shadow-[0_20px_50px_rgba(31,42,36,0.18)]"
            >
              {/* Pinned Header */}
              <div className="shrink-0 px-5 pt-4 pb-3.5 sm:px-6 sm:pt-5 border-b border-[var(--line)] bg-[var(--surface)]">
                <div className="flex items-center justify-between gap-3">
                  <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[var(--green-light)] text-[12px] sm:text-[13px] font-semibold text-[var(--green-dark)] dark:text-[#7CE0B0] min-w-0">
                    <Sparkles className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{copy.badge}</span>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-[12px] sm:text-[13px] font-semibold text-[var(--muted)] tabular-nums whitespace-nowrap">
                      {copy.stepOf(stepIdx + 1, total)}
                    </span>
                    <button
                      type="button"
                      onClick={finishTour}
                      className="w-9 h-9 flex items-center justify-center rounded-xl text-[var(--muted)] hover:text-[var(--ink)] hover:bg-[var(--soft)] transition-colors cursor-pointer"
                      aria-label={copy.skipBtn}
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <ProgressBar value={stepIdx + 1} max={total} height="sm" className="mt-3" />
              </div>

              {/* Scrollable Middle Content */}
              <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-5 py-4 sm:px-6 sm:py-5 space-y-4">
                <div className="flex items-center gap-3.5 sm:gap-4 p-3.5 sm:p-4 rounded-[18px] bg-[var(--green-light)]/55 border border-[var(--green)]/20">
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
                  <div className="min-w-0 flex-1 text-left space-y-1">
                    <div className="inline-flex items-center gap-1.5 text-[12px] sm:text-[13px] font-semibold text-[var(--green-dark)] dark:text-[#7CE0B0]">
                      <StepIcon className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
                      <span>{language === 'id' ? 'Panduan AnimalStudy' : 'AnimalStudy Guide'}</span>
                    </div>
                    <p className="text-[13.5px] sm:text-[14px] font-medium text-[var(--ink)] leading-relaxed">
                      “{current.frogyLine}”
                    </p>
                  </div>
                </div>

                <div className="space-y-2">
                  <h2 className="font-display text-[19px] sm:text-[21px] font-semibold text-[var(--ink)] leading-snug">
                    {current.title}
                  </h2>
                  <p className="text-[14px] text-[var(--muted)] leading-relaxed">
                    {current.desc}
                  </p>
                </div>

                <div className="pt-0.5">
                  <Button
                    variant="soft"
                    size="sm"
                    onClick={handleActionClick}
                    leftIcon={<StepIcon className="w-4 h-4 text-[var(--green)]" />}
                    rightIcon={<ArrowRight className="w-4 h-4" />}
                    className="w-full sm:w-auto"
                  >
                    {current.cta}
                  </Button>
                </div>
              </div>

              {/* Pinned Footer */}
              <div className="shrink-0 px-5 py-3.5 sm:px-6 sm:py-4 border-t border-[var(--line)] bg-[var(--soft)]/45 flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={finishTour}
                  className="text-[13px] font-semibold text-[var(--muted)] hover:text-[var(--ink)] cursor-pointer min-h-[40px] px-2.5 rounded-xl hover:bg-[var(--soft)] transition-colors shrink-0"
                >
                  {copy.skipBtn}
                </button>

                <div className="flex items-center gap-2 shrink-0">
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
    </AnimatePresence>,
    document.body
  );
}
