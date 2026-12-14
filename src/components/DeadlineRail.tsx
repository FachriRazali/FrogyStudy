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
import { useApp } from '../context/AppContext';
import { useFocusTimer } from '../context/FocusTimerContext';
import { useLitWorkspace } from '../hooks/useLitWorkspace';
import {
  formatDeadlineCountdown,
  getCourseColor,
  getDeadlineUrgency,
  getUrgencyColorClasses,
} from '../lib/litStore';
import { getMascotProfile, getMascotTipHeading } from '../lib/mascotCopy';

interface DeadlineRailProps {
  collapsed: boolean;
  onToggleCollapse: () => void;
}

export function DeadlineRail({ collapsed, onToggleCollapse }: DeadlineRailProps) {
  const navigate = useNavigate();
  const { language } = useApp();
  const { prefs, upcomingDeadlines, lmsConnected } = useLitWorkspace();
  const { formattedTime, isRunning, activeTask, toggleRunning, startFocus } = useFocusTimer();
  const [tipIndex, setTipIndex] = useState(0);
  const isEn = language === 'en';

  const profile = getMascotProfile(prefs.mascotKind, language);
  const tipHeading = getMascotTipHeading(prefs.mascotKind, prefs.mascotNickname, language);
  const currentTip = profile.tips[tipIndex % profile.tips.length];
  const nextFive = upcomingDeadlines.slice(0, 5);

  if (collapsed) {
    return (
      <aside
        aria-label={isEn ? 'Deadline rail' : 'Panel tenggat'}
        className="hidden xl:flex flex-col items-center py-5 px-2 w-[52px] shrink-0 border-l border-[var(--line)] bg-[var(--surface)]/60 sticky top-0 h-screen"
      >
        <button
          type="button"
          onClick={onToggleCollapse}
          aria-label={isEn ? 'Open deadline rail' : 'Buka panel tenggat'}
          title={isEn ? 'Open deadline rail' : 'Buka panel tenggat'}
          className="inline-flex items-center justify-center w-9 h-9 rounded-full text-[var(--muted)] hover:text-[var(--ink)] hover:bg-[var(--brand-50)] transition-colors cursor-pointer"
        >
          <PanelRightOpen className="w-4 h-4" />
        </button>
      </aside>
    );
  }

  return (
    <aside
      aria-label={isEn ? 'Deadline rail' : 'Panel tenggat'}
      className="hidden xl:flex flex-col w-[320px] shrink-0 border-l border-[var(--line)] bg-[var(--surface)]/70 sticky top-0 h-screen overflow-y-auto px-5 py-6 space-y-6"
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <CalendarClock className="w-4 h-4 text-[var(--brand)] shrink-0" />
          <h2 className="font-display text-[15px] font-bold text-[var(--ink)] truncate">
            {isEn ? 'Upcoming deadlines' : 'Tenggat terdekat'}
          </h2>
        </div>
        <button
          type="button"
          onClick={onToggleCollapse}
          aria-label={isEn ? 'Hide deadline rail' : 'Sembunyikan panel tenggat'}
          title={isEn ? 'Hide deadline rail' : 'Sembunyikan panel tenggat'}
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
              {isEn ? 'No deadlines yet' : 'Belum ada tenggat tercatat'}
            </p>
            <p className="text-[12px] text-[var(--muted)] leading-relaxed">
              {lmsConnected
                ? isEn
                  ? 'All synced assignments are done.'
                  : 'Semua tugas yang tersinkron sudah beres.'
                : isEn
                  ? 'Connect your campus LMS or add a task manually.'
                  : 'Hubungkan LMS kampus atau tambah tugas manual.'}
            </p>
            <Link
              to={lmsConnected ? '/tugas' : '/integrations/lms'}
              className="inline-flex items-center gap-1 text-[12px] font-semibold text-[var(--brand)] hover:underline"
            >
              <span>
                {lmsConnected
                  ? isEn
                    ? 'Open Tasks'
                    : 'Buka Tugas'
                  : isEn
                    ? 'Connect LMS'
                    : 'Hubungkan LMS'}
              </span>
              <ChevronRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        ) : (
          nextFive.map((item) => {
            const urgency = getDeadlineUrgency(item.dueDate, item.isCompleted);
            const colors = getUrgencyColorClasses(urgency);
            const countdown = formatDeadlineCountdown(item.dueDate, item.isCompleted, language);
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
            <span>
              {isEn
                ? `View all (${upcomingDeadlines.length})`
                : `Lihat semua (${upcomingDeadlines.length})`}
            </span>
            <ChevronRight className="w-3.5 h-3.5" />
          </Link>
        )}
      </div>

      {/* Mini Timer */}
      <div className="rounded-[12px] border border-[var(--line)] bg-[var(--surface)] p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-[var(--muted)]">
            <Clock className="w-3.5 h-3.5 text-[var(--brand)]" />
            <span>{isEn ? 'Focus Timer' : 'Timer Fokus'}</span>
          </span>
          <Link
            to="/lobby"
            className="text-[12px] font-semibold text-[var(--brand)] hover:underline"
          >
            {isEn ? 'Open' : 'Buka'}
          </Link>
        </div>
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="font-mono text-[24px] font-semibold tabular-nums text-[var(--ink)] leading-none">
              {formattedTime}
            </p>
            <p className="text-[12px] text-[var(--muted)] truncate mt-1">
              {activeTask?.title ||
                (isEn ? 'Ready for a 25-min focus sprint' : 'Siap mulai fokus 25 menit')}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              if (isRunning) {
                toggleRunning();
              } else {
                startFocus(
                  activeTask || {
                    title: nextFive[0]?.title || (isEn ? 'Focus session' : 'Belajar fokus'),
                  }
                );
              }
            }}
            aria-label={
              isRunning
                ? isEn
                  ? 'Pause timer'
                  : 'Jeda timer'
                : isEn
                  ? 'Start timer'
                  : 'Mulai timer'
            }
            className="inline-flex items-center justify-center w-11 h-11 rounded-full bg-[var(--brand)] hover:bg-[var(--brand-hover)] text-white dark:text-[#13122B] transition-colors cursor-pointer shrink-0"
          >
            {isRunning ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
          </button>
        </div>
      </div>

      {/* Tips from Sala / Lumi */}
      <div className="rounded-[12px] border border-[var(--line)] bg-[var(--bg)] p-4 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <p className="text-[12px] font-semibold text-[var(--brand)]">{tipHeading}</p>
          <button
            type="button"
            onClick={() => setTipIndex((i) => i + 1)}
            aria-label={isEn ? 'Next tip' : 'Tips lainnya'}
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
