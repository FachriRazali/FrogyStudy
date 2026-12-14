import React from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Pause, Play, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useFocusTimer } from '../context/FocusTimerContext';
import { useLitWorkspace } from '../hooks/useLitWorkspace';
import { LitMascot } from './mascot/LitMascot';

export function FocusPill() {
  const location = useLocation();
  const navigate = useNavigate();
  const { language } = useApp();
  const { prefs } = useLitWorkspace();
  const { isRunning, hasStarted, secondsLeft, formattedTime, activeTask, toggleRunning, stopAndClearPill } =
    useFocusTimer();
  const isEn = language === 'en';

  const isOnFocusPage = location.pathname === '/lobby';
  const isLandingOrOnboarding =
    location.pathname === '/' || location.pathname.startsWith('/onboarding');

  if (!hasStarted || secondsLeft <= 0 || isOnFocusPage || isLandingOrOnboarding) {
    return null;
  }

  return (
    <div className="fixed bottom-[76px] lg:bottom-6 left-1/2 -translate-x-1/2 z-40 max-w-[calc(100vw-24px)]">
      <div
        role="region"
        aria-label={isEn ? 'Active focus timer' : 'Timer fokus aktif'}
        className="flex items-center gap-2.5 pl-2.5 pr-2 py-1.5 rounded-full bg-[var(--surface)] border border-[var(--brand)]/25 shadow-[var(--shadow-soft)]"
      >
        <button
          type="button"
          onClick={() => navigate('/lobby')}
          className="flex items-center gap-2 min-w-0 min-h-[36px] text-left cursor-pointer"
          title={isEn ? 'Return to Focus screen' : 'Kembali ke halaman Fokus'}
        >
          <span className="w-7 h-7 rounded-full bg-[var(--action-50)] flex items-center justify-center shrink-0">
            <LitMascot
              kind={prefs.mascotKind}
              mood={isRunning ? 'focus' : 'happy'}
              size={24}
              animate={false}
            />
          </span>
          <span
            className={`font-mono text-[14px] font-semibold tabular-nums shrink-0 ${
              isRunning ? 'text-[var(--action-deep)]' : 'text-[var(--brand)]'
            }`}
          >
            {formattedTime}
          </span>
          <span className="text-[var(--muted)] text-[12px]" aria-hidden="true">
            ·
          </span>
          <span className="text-[13px] font-medium text-[var(--ink)] truncate max-w-[140px] sm:max-w-[200px]">
            {activeTask?.title || (isEn ? 'Focus session' : 'Sesi fokus')}
          </span>
        </button>

        <button
          type="button"
          onClick={toggleRunning}
          aria-label={
            isRunning
              ? isEn
                ? 'Pause focus timer'
                : 'Jeda timer fokus'
              : isEn
                ? 'Resume focus timer'
                : 'Lanjutkan timer fokus'
          }
          className="inline-flex items-center justify-center w-9 h-9 rounded-full bg-[var(--action)] hover:bg-[var(--action-hover)] text-[var(--ink-on-action)] transition-colors cursor-pointer shrink-0"
        >
          {isRunning ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
        </button>

        {!isRunning && (
          <button
            type="button"
            onClick={stopAndClearPill}
            aria-label={isEn ? 'Dismiss focus timer' : 'Tutup timer fokus'}
            className="inline-flex items-center justify-center w-8 h-8 rounded-full text-[var(--muted)] hover:text-[var(--ink)] hover:bg-[var(--soft)] transition-colors cursor-pointer shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
    </div>
  );
}
