import React, { useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  Clock,
  Copy,
  Flame,
  Gift,
  Sparkles,
  CheckCircle2,
  Calendar,
  Share2,
  Plus,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { APP_COPY } from '../lib/i18n';
import { WeeklyWrappedModal } from '../components/WeeklyWrappedModal';

const COURSE_COLORS = ['#FF4081', '#0f766e', '#0284c7', '#7C5CBF', '#E59524', '#10b981'];

export function StatsPage() {
  const {
    user,
    folders,
    files,
    studyLogs,
    referralClaims,
    language,
    logFocusMinutes,
    ensureReferralCode,
    applyReferralCode,
    showToast,
  } = useApp();

  const t = APP_COPY[language].stats;

  const [wrappedOpen, setWrappedOpen] = useState(false);
  const [selectedDayInfo, setSelectedDayInfo] = useState<{
    date: string;
    minutes: number;
    sessions: number;
  } | null>(null);
  const [redeemInput, setRedeemInput] = useState(() => {
    try {
      return localStorage.getItem('frogystudy_pending_ref') || '';
    } catch {
      return '';
    }
  });
  const [redeeming, setRedeeming] = useState(false);
  const [myReferralCode, setMyReferralCode] = useState(user?.referralCode || '');

  useEffect(() => {
    if (user?.referralCode) {
      setMyReferralCode(user.referralCode);
    } else if (user) {
      void ensureReferralCode().then((code) => setMyReferralCode(code));
    }
  }, [user, ensureReferralCode]);

  const metrics = useMemo(() => {
    const totalMinutesLogs = studyLogs.reduce((acc, l) => acc + l.minutes, 0);
    const totalMinutes = Math.max(totalMinutesLogs, user?.totalFocusMinutes ?? 0);
    const totalSessions = studyLogs.reduce((acc, l) => acc + l.sessions, 0);
    const sevenDaysAgo = new Date(Date.now() - 6 * 86400000).toISOString().slice(0, 10);
    const weeklyMinutes = studyLogs
      .filter((l) => l.date >= sevenDaysAgo)
      .reduce((acc, l) => acc + l.minutes, 0);

    const bestStreak = Math.max(user?.longestStreak ?? 0, user?.streakCount ?? 0);
    const completedFiles = files.filter((f) => f.status === 'COMPLETED').length;

    // Aggregate per-course focus minutes from logs + folder names
    const subjectTotals: Record<string, number> = {};
    for (const log of studyLogs) {
      for (const [sub, mins] of Object.entries(log.subjectBreakdown || {})) {
        subjectTotals[sub] = (subjectTotals[sub] || 0) + mins;
      }
    }
    for (const folder of folders) {
      if (!(folder.name in subjectTotals) && folder.completedCount > 0) {
        subjectTotals[folder.name] = folder.completedCount * 25;
      }
    }

    const subjectRows = Object.entries(subjectTotals)
      .map(([name, minutes], idx) => ({
        name,
        minutes,
        hours: Number((minutes / 60).toFixed(1)),
        color:
          folders.find((f) => f.name === name)?.color ||
          COURSE_COLORS[idx % COURSE_COLORS.length],
      }))
      .sort((a, b) => b.minutes - a.minutes)
      .slice(0, 6);

    const topSubject = subjectRows[0]?.name || folders[0]?.name || 'General Study';

    return {
      totalMinutes,
      totalSessions,
      weeklyMinutes,
      bestStreak,
      completedFiles,
      subjectRows,
      topSubject,
    };
  }, [studyLogs, user, files, folders]);

  // 16-week (112 days) GitHub-style Heatmap Matrix: 16 columns x 7 rows
  const heatmapGrid = useMemo(() => {
    const logMap = new Map(studyLogs.map((l) => [l.date, l]));
    const today = new Date();
    const cells: Array<{ date: string; minutes: number; sessions: number; level: number }> = [];
    for (let i = 111; i >= 0; i--) {
      const d = new Date(today);
      d.setDate(today.getDate() - i);
      const iso = d.toISOString().slice(0, 10);
      const found = logMap.get(iso);
      const mins = found?.minutes ?? 0;
      const sessions = found?.sessions ?? 0;
      const level = mins === 0 ? 0 : mins < 25 ? 1 : mins < 50 ? 2 : mins < 85 ? 3 : 4;
      cells.push({ date: iso, minutes: mins, sessions, level });
    }
    const weeks: Array<typeof cells> = [];
    for (let w = 0; w < 16; w++) {
      weeks.push(cells.slice(w * 7, w * 7 + 7));
    }
    return weeks;
  }, [studyLogs]);

  // SVG Donut chart segments
  const donutSegments = useMemo(() => {
    const total = metrics.subjectRows.reduce((acc, s) => acc + s.minutes, 0);
    if (total <= 0) return [];
    const radius = 56;
    const circumference = 2 * Math.PI * radius;
    let offset = 0;
    return metrics.subjectRows.map((row) => {
      const pct = row.minutes / total;
      const dash = pct * circumference;
      const seg = {
        ...row,
        pct: Math.round(pct * 100),
        dasharray: `${dash} ${circumference - dash}`,
        dashoffset: -offset,
      };
      offset += dash;
      return seg;
    });
  }, [metrics.subjectRows]);

  const handleCopyReferralLink = async () => {
    const code = myReferralCode || (await ensureReferralCode());
    const link = `${window.location.origin}/?ref=${encodeURIComponent(code)}`;
    try {
      await navigator.clipboard.writeText(link);
      showToast(t.copiedReferralToast, link, 'sage');
    } catch {
      // ignore
    }
  };

  const handleRedeemCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!redeemInput.trim()) return;
    setRedeeming(true);
    try {
      await applyReferralCode(redeemInput.trim());
      setRedeemInput('');
      showToast(t.redeemSuccessToast, undefined, 'pink');
    } catch (err: any) {
      showToast(err?.message || 'Referral error', undefined, 'error');
    } finally {
      setRedeeming(false);
    }
  };

  const maxSubjectMinutes = Math.max(1, ...metrics.subjectRows.map((r) => r.minutes));
  const inviteCount = Math.max(user?.referralCount ?? 0, referralClaims.length);

  return (
    <div className="space-y-6">
      {/* Header */}
      <section className="rounded-3xl border border-[#c5d6ec] dark:border-[#233554] bg-white dark:bg-[#172a45] p-5 sm:p-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-[#0f766e] dark:text-[#64ffda]">
              {t.eyebrow}
            </p>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#0a192f] dark:text-[#e6f1ff] mt-0.5">
              {t.title}
            </h1>
            <p className="text-sm text-[#324a6d] dark:text-[#a8b2d1] mt-1 max-w-2xl">
              {t.subtitle}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 self-start lg:self-center">
            <button
              type="button"
              onClick={() => logFocusMinutes(25, metrics.topSubject)}
              className="inline-flex items-center gap-1.5 min-h-[40px] px-4 py-2 rounded-xl border border-[#c5d6ec] dark:border-[#2e4a72] bg-[#edf4fc] dark:bg-[#0a192f] text-xs font-bold text-[#0a192f] dark:text-[#64ffda] hover:border-[#64ffda] cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{t.logQuickBtn}</span>
            </button>

            <button
              type="button"
              onClick={() => setWrappedOpen(true)}
              className="inline-flex items-center gap-2 min-h-[42px] px-4 py-2 rounded-xl bg-[#FF4081] hover:bg-[#E73370] text-white text-xs sm:text-sm font-bold shadow-xs transition-colors cursor-pointer"
            >
              <Share2 className="w-4 h-4" />
              <span>{t.openWrappedBtn}</span>
            </button>
          </div>
        </div>
      </section>

      {/* Top KPI Cards */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-3xl border border-[#c5d6ec] dark:border-[#233554] bg-white dark:bg-[#172a45] p-4 sm:p-5">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0284c7] dark:text-[#38bdf8]">
            <Clock className="w-4 h-4" />
            <span>{t.kpiTotalHours}</span>
          </span>
          <p className="font-mono text-2xl sm:text-3xl font-bold tabular-nums text-[#0a192f] dark:text-[#e6f1ff] mt-2">
            {(metrics.totalMinutes / 60).toFixed(1)}{' '}
            <span className="text-sm font-semibold text-[#4a6285] dark:text-[#a8b2d1]">
              {t.hoursUnit}
            </span>
          </p>
        </div>

        <div className="rounded-3xl border border-[#c5d6ec] dark:border-[#233554] bg-white dark:bg-[#172a45] p-4 sm:p-5">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0f766e] dark:text-[#64ffda]">
            <Calendar className="w-4 h-4" />
            <span>{t.kpiWeeklyHours}</span>
          </span>
          <p className="font-mono text-2xl sm:text-3xl font-bold tabular-nums text-[#0a192f] dark:text-[#e6f1ff] mt-2">
            {(metrics.weeklyMinutes / 60).toFixed(1)}{' '}
            <span className="text-sm font-semibold text-[#4a6285] dark:text-[#a8b2d1]">
              {t.hoursUnit}
            </span>
          </p>
        </div>

        <div className="rounded-3xl border border-[#c5d6ec] dark:border-[#233554] bg-white dark:bg-[#172a45] p-4 sm:p-5">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#ea580c] dark:text-[#fb923c]">
            <Flame className="w-4 h-4" />
            <span>{t.kpiLongestStreak}</span>
          </span>
          <p className="font-mono text-2xl sm:text-3xl font-bold tabular-nums text-[#0a192f] dark:text-[#e6f1ff] mt-2">
            {metrics.bestStreak}{' '}
            <span className="text-sm font-semibold text-[#4a6285] dark:text-[#a8b2d1]">
              {t.daysUnit}
            </span>
          </p>
        </div>

        <div className="rounded-3xl border border-[#c5d6ec] dark:border-[#233554] bg-white dark:bg-[#172a45] p-4 sm:p-5">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#FF4081]">
            <BarChart3 className="w-4 h-4" />
            <span>{t.kpiSessions}</span>
          </span>
          <p className="font-mono text-2xl sm:text-3xl font-bold tabular-nums text-[#0a192f] dark:text-[#e6f1ff] mt-2">
            {metrics.totalSessions}
          </p>
        </div>
      </section>

      {/* Per-Course Bar + Donut Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        <section className="lg:col-span-7 rounded-3xl border border-[#c5d6ec] dark:border-[#233554] bg-white dark:bg-[#172a45] p-5 sm:p-6 space-y-4">
          <div>
            <h2 className="font-display text-lg font-bold text-[#0a192f] dark:text-[#e6f1ff]">
              {t.chartSubjectTitle}
            </h2>
            <p className="text-xs text-[#4a6285] dark:text-[#a8b2d1] mt-0.5">{t.chartSubjectSub}</p>
          </div>

          {metrics.subjectRows.length === 0 ? (
            <p className="text-xs text-[#4a6285] dark:text-[#a8b2d1] py-8 text-center">
              {t.noSubjectData}
            </p>
          ) : (
            <div className="space-y-3.5 pt-1">
              {metrics.subjectRows.map((row) => {
                const widthPct = Math.max(8, Math.round((row.minutes / maxSubjectMinutes) * 100));
                return (
                  <div key={row.name} className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-[#0a192f] dark:text-[#e6f1ff] truncate pr-3">
                        {row.name}
                      </span>
                      <span className="font-mono font-bold tabular-nums text-[#324a6d] dark:text-[#a8b2d1] shrink-0">
                        {row.hours} {t.hoursUnit} ({row.minutes} {t.minsUnit})
                      </span>
                    </div>
                    <div className="h-3 rounded-full bg-[#edf4fc] dark:bg-[#0a192f] overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all duration-500"
                        style={{ width: `${widthPct}%`, backgroundColor: row.color }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <section className="lg:col-span-5 rounded-3xl border border-[#c5d6ec] dark:border-[#233554] bg-white dark:bg-[#172a45] p-5 sm:p-6 flex flex-col justify-between gap-4">
          <h2 className="font-display text-lg font-bold text-[#0a192f] dark:text-[#e6f1ff]">
            {t.chartDonutTitle}
          </h2>

          {donutSegments.length === 0 ? (
            <p className="text-xs text-[#4a6285] dark:text-[#a8b2d1] py-8 text-center">
              {t.noSubjectData}
            </p>
          ) : (
            <div className="flex flex-col sm:flex-row items-center gap-5 my-auto">
              <svg viewBox="0 0 150 150" className="w-36 h-36 shrink-0 -rotate-90">
                <circle
                  cx="75"
                  cy="75"
                  r="56"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="18"
                  className="text-[#edf4fc] dark:text-[#0a192f]"
                />
                {donutSegments.map((seg) => (
                  <circle
                    key={seg.name}
                    cx="75"
                    cy="75"
                    r="56"
                    fill="none"
                    stroke={seg.color}
                    strokeWidth="18"
                    strokeDasharray={seg.dasharray}
                    strokeDashoffset={seg.dashoffset}
                    strokeLinecap="butt"
                  />
                ))}
              </svg>

              <div className="space-y-2 w-full min-w-0">
                {donutSegments.map((seg) => (
                  <div key={seg.name} className="flex items-center justify-between gap-2 text-xs">
                    <span className="inline-flex items-center gap-2 min-w-0">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: seg.color }}
                      />
                      <span className="truncate text-[#0a192f] dark:text-[#e6f1ff] font-medium">
                        {seg.name}
                      </span>
                    </span>
                    <span className="font-mono font-bold tabular-nums text-[#4a6285] dark:text-[#a8b2d1] shrink-0">
                      {seg.pct}%
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      </div>

      {/* 16-Week Daily Activity Heatmap */}
      <section className="rounded-3xl border border-[#c5d6ec] dark:border-[#233554] bg-white dark:bg-[#172a45] p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-bold text-[#0a192f] dark:text-[#e6f1ff]">
              {t.heatmapTitle}
            </h2>
            <p className="text-xs text-[#4a6285] dark:text-[#a8b2d1] mt-0.5">{t.heatmapSub}</p>
          </div>

          <div className="flex items-center gap-1.5 text-[11px] text-[#4a6285] dark:text-[#a8b2d1]">
            <span>{t.heatmapLess}</span>
            <span className="w-3.5 h-3.5 rounded-sm bg-[#e2ecf8] dark:bg-[#0a192f] border border-[#c5d6ec] dark:border-[#233554]" />
            <span className="w-3.5 h-3.5 rounded-sm bg-[#9be9a8] dark:bg-[#0e4429]" />
            <span className="w-3.5 h-3.5 rounded-sm bg-[#40c463] dark:bg-[#006d32]" />
            <span className="w-3.5 h-3.5 rounded-sm bg-[#30a14e] dark:bg-[#26a641]" />
            <span className="w-3.5 h-3.5 rounded-sm bg-[#216e39] dark:bg-[#39d353]" />
            <span>{t.heatmapMore}</span>
          </div>
        </div>

        <div className="overflow-x-auto pb-1">
          <div className="inline-grid grid-flow-col gap-1.5 min-w-max">
            {heatmapGrid.map((week, wIdx) => (
              <div key={wIdx} className="grid grid-rows-7 gap-1.5">
                {week.map((cell) => {
                  const bgClass =
                    cell.level === 0
                      ? 'bg-[#e2ecf8] dark:bg-[#0a192f] border border-[#c5d6ec]/60 dark:border-[#233554]'
                      : cell.level === 1
                        ? 'bg-[#9be9a8] dark:bg-[#0e4429]'
                        : cell.level === 2
                          ? 'bg-[#40c463] dark:bg-[#006d32]'
                          : cell.level === 3
                            ? 'bg-[#30a14e] dark:bg-[#26a641]'
                            : 'bg-[#216e39] dark:bg-[#39d353]';
                  return (
                    <button
                      key={cell.date}
                      type="button"
                      onMouseEnter={() => setSelectedDayInfo(cell)}
                      onClick={() => setSelectedDayInfo(cell)}
                      title={t.heatmapTooltip(cell.date, cell.minutes, cell.sessions)}
                      aria-label={t.heatmapTooltip(cell.date, cell.minutes, cell.sessions)}
                      className={`w-4 h-4 sm:w-5 sm:h-5 rounded-[4px] transition-transform hover:scale-110 cursor-pointer ${bgClass}`}
                    />
                  );
                })}
              </div>
            ))}
          </div>
        </div>

        <p className="text-xs font-mono tabular-nums text-[#324a6d] dark:text-[#a8b2d1]">
          {selectedDayInfo
            ? selectedDayInfo.minutes > 0
              ? t.heatmapTooltip(selectedDayInfo.date, selectedDayInfo.minutes, selectedDayInfo.sessions)
              : `${selectedDayInfo.date} · ${t.heatmapEmptyCell}`
            : t.heatmapSub}
        </p>
      </section>

      {/* Weekly Wrapped Launcher + Referral Hub */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        <section className="lg:col-span-5 rounded-3xl border border-[#FF4081]/40 bg-gradient-to-br from-[#fff5f9] to-white dark:from-[#1f2947] dark:to-[#172a45] p-5 sm:p-6 flex flex-col justify-between gap-4">
          <div className="space-y-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#FF4081]">
              <Sparkles className="w-4 h-4" />
              <span>9:16 Story & TikTok</span>
            </span>
            <h2 className="font-display text-xl font-bold text-[#0a192f] dark:text-[#e6f1ff]">
              {t.wrappedCardTitle}
            </h2>
            <p className="text-xs text-[#324a6d] dark:text-[#a8b2d1] leading-relaxed">
              {t.wrappedCardDesc}
            </p>
          </div>

          <button
            type="button"
            onClick={() => setWrappedOpen(true)}
            className="w-full inline-flex items-center justify-center gap-2 min-h-[44px] px-5 py-2.5 rounded-xl bg-[#FF4081] hover:bg-[#E73370] text-white text-sm font-bold cursor-pointer"
          >
            <Share2 className="w-4 h-4" />
            <span>{t.openWrappedBtn}</span>
          </button>
        </section>

        <section className="lg:col-span-7 rounded-3xl border border-[#c5d6ec] dark:border-[#233554] bg-white dark:bg-[#172a45] p-5 sm:p-6 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="font-display text-lg font-bold text-[#0a192f] dark:text-[#e6f1ff] flex items-center gap-2">
                <Gift className="w-5 h-5 text-[#0f766e] dark:text-[#64ffda]" />
                <span>{t.referralTitle}</span>
              </h2>
              <p className="text-xs text-[#324a6d] dark:text-[#a8b2d1] mt-1">{t.referralDesc}</p>
            </div>
            <span className="font-mono text-xs font-bold tabular-nums px-2.5 py-1 rounded-lg bg-[#0f766e]/12 dark:bg-[#64ffda]/15 text-[#0f766e] dark:text-[#64ffda] shrink-0">
              {t.invitedFriendsLabel(inviteCount)}
            </span>
          </div>

          <div className="p-3.5 rounded-2xl bg-[#edf4fc] dark:bg-[#0a192f] border border-[#c5d6ec] dark:border-[#233554] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <p className="text-[11px] font-semibold text-[#4a6285] dark:text-[#a8b2d1]">
                {t.yourCodeLabel}
              </p>
              <p className="font-mono text-lg font-extrabold tracking-wide text-[#0a192f] dark:text-[#64ffda]">
                {myReferralCode || 'FRG-...'}
              </p>
            </div>

            <button
              type="button"
              onClick={handleCopyReferralLink}
              className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-4 py-2 rounded-xl bg-[#0f766e] dark:bg-[#64ffda] text-white dark:text-[#0a192f] text-xs font-bold cursor-pointer shrink-0"
            >
              <Copy className="w-3.5 h-3.5" />
              <span>{t.copyReferralBtn}</span>
            </button>
          </div>

          {user?.referredBy ? (
            <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
              <CheckCircle2 className="w-4 h-4" />
              <span>
                {t.redeemDoneBadge} ({user.referredBy})
              </span>
            </p>
          ) : (
            <form onSubmit={handleRedeemCode} className="space-y-1.5">
              <label className="block text-xs font-semibold text-[#324a6d] dark:text-[#a8b2d1]">
                {t.redeemLabel}
              </label>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={redeemInput}
                  onChange={(e) => setRedeemInput(e.target.value.toUpperCase())}
                  placeholder={t.redeemPlaceholder}
                  className="flex-1 min-h-[40px] px-3.5 py-2 rounded-xl border border-[#c5d6ec] dark:border-[#2e4a72] bg-[#edf4fc] dark:bg-[#0a192f] font-mono text-xs font-bold uppercase text-[#0a192f] dark:text-[#e6f1ff] focus:outline-none focus:border-[#64ffda]"
                />
                <button
                  type="submit"
                  disabled={redeeming || !redeemInput.trim()}
                  className="min-h-[40px] px-4 py-2 rounded-xl bg-[#FF4081] hover:bg-[#E73370] text-white text-xs font-bold cursor-pointer disabled:opacity-60"
                >
                  {t.redeemBtn}
                </button>
              </div>
            </form>
          )}
        </section>
      </div>

      <WeeklyWrappedModal
        open={wrappedOpen}
        onClose={() => setWrappedOpen(false)}
        weeklyMinutes={metrics.weeklyMinutes}
        bestStreak={metrics.bestStreak}
        topSubject={metrics.topSubject}
        completedFiles={metrics.completedFiles}
      />
    </div>
  );
}
