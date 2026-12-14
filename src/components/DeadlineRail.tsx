import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ChevronRight,
  Clock,
  Pause,
  Play,
  RefreshCw,
  PanelRightClose,
  PanelRightOpen,
  CalendarClock,
} from 'lucide-react';
import { useFocusTimer } from '../context/FocusTimerContext';
import { useLitWorkspace } from '../hooks/useLitWorkspace';
import {
  formatDeadlineCountdown,
  getCourseColor,
  getDeadlineUrgency,
  getUrgencyColorClasses,
} from '../lib/litStore';
import { getMascotTipHeading, MASCOT_PROFILES } from '../lib/mascotCopy';

interface DeadlineRailProps {
  collapsed: boolean;
  onToggleCollapse: () => void;
}

/**
 * Collapsible 320px right "Deadline Rail" on desktop (>= 1280px)
 * shown on Hari Ini, Tugas, and Materi per PRD LIT v0.2 §3.
 */
export function DeadlineRail({ collapsed, onToggleCollapse }: DeadlineRailProps) {
  const navigate = useNavigate();
  const { prefs, upcomingDeadlines, lmsConnected } = useLitWorkspace();
  const { formattedTime, isRunning, activeTask, toggleRunning, startFocus } = useFocusTimer();
  const [tipIndex, setTipIndex] = useState(0);

  const profile = MASCOT_PROFILES[prefs.mascotKind];
  const tipHeading = getMascotTipHeading(prefs.mascotKind, prefs.mascotNickname);
  const currentTip = profile.tips[tipIndex % profile.tips.length];
  const nextFive = upcomingDeadlines.slice(0, 5);

  if (collapsed) {
    return (
      <aside
        aria-label="Panel tenggat"
        className="hidden xl:flex flex-col items-center py-5 px-2 w-[52px] shrink-0 border-l border-[var(--line)] bg-[var(--surface)]/60 sticky top-0 h-screen"
      >
        <button
          type="button"
          onClick={onToggleCollapse}
          aria-label="Buka panel tenggat"
          title="Buka panel tenggat"
          className="inline-flex items-center justify-center w-9 h-9 rounded-full text-[var(--muted)] hover:text-[var(--ink)] hover:bg-[var(--brand-50)] transition-colors cursor-pointer"
        >
          <PanelRightOpen className="w-4 h-4" />
        </button>
      </aside>
    );
  }

  return (
    <aside
      aria-label="Panel tenggat"
      className="hidden xl:flex flex-col w-[320px] shrink-0 border-l border-[var(--line)] bg-[var(--surface)]/70 sticky top-0 h-screen overflow-y-auto px-5 py-6 space-y-6"
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <CalendarClock className="w-4 h-4 text-[var(--brand)] shrink-0" />
          <h2 className="font-display text-[15px] font-bold text-[var(--ink)] truncate">
            Tenggat terdekat
          </h2>
        </div>
        <button
          type="button"
          onClick={onToggleCollapse}
          aria-label="Sembunyikan panel tenggat"
          title="Sembunyikan panel tenggat"
          className="inline-flex items-center justify-center w-8 h-8 rounded-full text-[var(--muted)] hover:text-[var(--ink)] hover:bg-[var(--soft)] transition-colors cursor-pointer"
        >
          <PanelRightClose className="w-4 h-4" />
        </button>
      </div>

      {/* Next 5 deadlines */}
      <div className="space-y-2.5">
        {nextFive.length === 0 ? (
          <div className="rounded-[12px] border border-[var(--line)] bg-[var(--surface)] p-4 space-y-2">
            <p className="text-[13px] font-semibold text-[var(--ink)]">
              Belum ada tenggat tercatat
            </p>
            <p className="text-[12px] text-[var(--muted)] leading-relaxed">
              {lmsConnected
                ? 'Semua tugas yang tersinkron sudah beres.'
                : 'Hubungkan LMS kampus atau tambah tugas manual.'}
            </p>
            <Link
              to={lmsConnected ? '/tugas' : '/integrations/lms'}
              className="inline-flex items-center gap-1 text-[12px] font-semibold text-[var(--brand)] hover:underline"
            >
              <span>{lmsConnected ? 'Buka Tugas' : 'Hubungkan LMS'}</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        ) : (
          nextFive.map((item) => {
            const urgency = getDeadlineUrgency(item.dueDate, item.isCompleted);
            const colors = getUrgencyColorClasses(urgency);
            const countdown = formatDeadlineCountdown(item.dueDate, item.isCompleted);
            const dotColor = getCourseColor(item.courseShortname);

            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navigate('/tugas')}
                className="w-full text-left rounded-[12px] border border-[var(--line)] bg-[var(--surface)] hover:border-[var(--brand)]/35 p-3 transition-colors cursor-pointer flex items-start justify-between gap-2.5"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[var(--muted)]">
                    <span
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{ backgroundColor: dotColor }}
                      aria-hidden="true"
                    />
                    <span className="truncate">{item.courseShortname}</span>
                  </div>
                  <p className="text-[13px] font-semibold text-[var(--ink)] line-clamp-2 leading-snug">
                    {item.title}
                  </p>
                </div>
                <span
                  className={`font-mono text-[11px] font-semibold tabular-nums shrink-0 mt-0.5 ${colors.text}`}
                >
                  {countdown}
                </span>
              </button>
            );
          })
        )}

        {upcomingDeadlines.length > 5 && (
          <Link
            to="/tugas"
            className="flex items-center justify-center gap-1 py-2 text-[12px] font-semibold text-[var(--brand)] hover:underline"
          >
            <span>Lihat semua ({upcomingDeadlines.length})</span>
            <ChevronRight className="w-3.5 h-3.5" />
          </Link>
        )}
      </div>

      {/* Mini Timer */}
      <div className="rounded-[12px] border border-[var(--line)] bg-[var(--surface)] p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-[var(--muted)]">
            <Clock className="w-3.5 h-3.5 text-[var(--brand)]" />
            <span>Timer Fokus</span>
          </span>
          <Link
            to="/lobby"
            className="text-[12px] font-semibold text-[var(--brand)] hover:underline"
          >
            Buka
          </Link>
        </div>
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="font-mono text-[24px] font-semibold tabular-nums text-[var(--ink)] leading-none">
              {formattedTime}
            </p>
            <p className="text-[12px] text-[var(--muted)] truncate mt-1">
              {activeTask?.title || 'Siap mulai fokus 25 menit'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              if (isRunning) {
                toggleRunning();
              } else {
                startFocus(activeTask || { title: nextFive[0]?.title || 'Belajar fokus' });
              }
            }}
            aria-label={isRunning ? 'Jeda timer' : 'Mulai timer'}
            className="inline-flex items-center justify-center w-11 h-11 rounded-full bg-[var(--brand)] hover:bg-[var(--brand-hover)] text-white dark:text-[#13122B] transition-colors cursor-pointer shrink-0"
          >
            {isRunning ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
          </button>
        </div>
      </div>

      {/* Tips dari Sala / Lumi */}
      <div className="rounded-[12px] border border-[var(--line)] bg-[var(--bg)] p-4 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <p className="text-[12px] font-semibold text-[var(--brand)]">{tipHeading}</p>
          <button
            type="button"
            onClick={() => setTipIndex((i) => i + 1)}
            aria-label="Tips lainnya"
            className="inline-flex items-center justify-center w-7 h-7 rounded-full text-[var(--muted)] hover:text-[var(--ink)] hover:bg-[var(--surface)] transition-colors cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </button>
        </div>
        <p className="text-[13px] text-[var(--muted)] leading-relaxed">{currentTip}</p>
      </div>
    </aside>
  );
}
