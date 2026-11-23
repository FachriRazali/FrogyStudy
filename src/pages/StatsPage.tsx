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
import { FeatureHelpButton, FeatureOnboarding } from '../components/FeatureOnboarding';
import { Badge, Button, Card, PageHeader } from '../components/ui';

const COURSE_COLORS = ['#2F9E6B', '#3B6FD6', '#EC5F8C', '#B7791F', '#7C5CBF', '#23815A'];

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
      return (
        localStorage.getItem('animalstudy_pending_ref') ||
        localStorage.getItem('frogystudy_pending_ref') ||
        ''
      );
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

    const topSubject = subjectRows[0]?.name || folders[0]?.name || 'Belajar Umum';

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
      <FeatureOnboarding featureKey="wrapped" />
      <PageHeader
        title={t.title}
        subtitle={t.subtitle}
        action={
          <div className="flex flex-wrap items-center gap-2">
            <FeatureHelpButton featureKey="wrapped" />
            <Button
              variant="secondary"
              size="sm"
              onClick={() => logFocusMinutes(25, metrics.topSubject)}
              leftIcon={<Plus className="w-4 h-4" />}
            >
              {t.logQuickBtn}
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={() => setWrappedOpen(true)}
              leftIcon={<Share2 className="w-4 h-4" />}
            >
              {t.openWrappedBtn}
            </Button>
          </div>
        }
      />

      {/* Unified 4-Col KPI Metric Strip */}
      <Card
        padding="none"
        className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-[var(--line)] overflow-hidden"
      >
        <div className="p-4 sm:p-5">
          <span className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[var(--blue)]">
            <Clock className="w-4 h-4" />
            <span>{t.kpiTotalHours}</span>
          </span>
          <p className="text-[26px] sm:text-[30px] font-bold tabular-nums text-[var(--ink)] mt-1.5">
            {(metrics.totalMinutes / 60).toFixed(1)}{' '}
            <span className="text-[14px] font-semibold text-[var(--muted)]">{t.hoursUnit}</span>
          </p>
        </div>

        <div className="p-4 sm:p-5">
          <span className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[var(--green)]">
            <Calendar className="w-4 h-4" />
            <span>{t.kpiWeeklyHours}</span>
          </span>
          <p className="text-[26px] sm:text-[30px] font-bold tabular-nums text-[var(--ink)] mt-1.5">
            {(metrics.weeklyMinutes / 60).toFixed(1)}{' '}
            <span className="text-[14px] font-semibold text-[var(--muted)]">{t.hoursUnit}</span>
          </p>
        </div>

        <div className="p-4 sm:p-5">
          <span className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[#D97706]">
            <Flame className="w-4 h-4" />
            <span>{t.kpiLongestStreak}</span>
          </span>
          <p className="text-[26px] sm:text-[30px] font-bold tabular-nums text-[var(--ink)] mt-1.5">
            {metrics.bestStreak}{' '}
            <span className="text-[14px] font-semibold text-[var(--muted)]">{t.daysUnit}</span>
          </p>
        </div>

        <div className="p-4 sm:p-5">
          <span className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[var(--pink)]">
            <BarChart3 className="w-4 h-4" />
            <span>{t.kpiSessions}</span>
          </span>
          <p className="text-[26px] sm:text-[30px] font-bold tabular-nums text-[var(--ink)] mt-1.5">
            {metrics.totalSessions}
          </p>
        </div>
      </Card>

      {/* Per-Course Bar + Donut Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        <Card padding="lg" className="lg:col-span-7 space-y-4">
          <div>
            <h2 className="font-display text-[18px] font-semibold text-[var(--ink)]">
              {t.chartSubjectTitle}
            </h2>
            <p className="text-[13px] text-[var(--muted)] mt-0.5">{t.chartSubjectSub}</p>
          </div>

          {metrics.subjectRows.length === 0 ? (
            <p className="text-[13px] text-[var(--muted)] py-8 text-center">{t.noSubjectData}</p>
          ) : (
            <div className="space-y-3.5 pt-1">
              {metrics.subjectRows.map((row) => {
                const widthPct = Math.max(8, Math.round((row.minutes / maxSubjectMinutes) * 100));
                return (
                  <div key={row.name} className="space-y-1.5">
                    <div className="flex items-center justify-between text-[13px]">
                      <span className="font-semibold text-[var(--ink)] truncate pr-3">
                        {row.name}
                      </span>
                      <span className="font-semibold tabular-nums text-[var(--muted)] shrink-0">
                        {row.hours} {t.hoursUnit} ({row.minutes} {t.minsUnit})
                      </span>
                    </div>
                    <div className="h-3 rounded-full bg-[var(--soft)] overflow-hidden">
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
        </Card>

        <Card padding="lg" className="lg:col-span-5 flex flex-col justify-between gap-4">
          <h2 className="font-display text-[18px] font-semibold text-[var(--ink)]">
            {t.chartDonutTitle}
          </h2>

          {donutSegments.length === 0 ? (
            <p className="text-[13px] text-[var(--muted)] py-8 text-center">{t.noSubjectData}</p>
          ) : (
            <div className="flex flex-col sm:flex-row items-center gap-5 my-auto">
              <svg viewBox="0 0 150 150" className="w-36 h-36 shrink-0 -rotate-90">
                <circle
                  cx="75"
                  cy="75"
                  r="56"
                  fill="none"
                  stroke="var(--soft)"
                  strokeWidth="18"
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
                  <div key={seg.name} className="flex items-center justify-between gap-2 text-[13px]">
                    <span className="inline-flex items-center gap-2 min-w-0">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: seg.color }}
                      />
                      <span className="truncate text-[var(--ink)] font-medium">{seg.name}</span>
                    </span>
                    <span className="font-bold tabular-nums text-[var(--muted)] shrink-0">
                      {seg.pct}%
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </Card>
      </div>

      {/* 16-Week Daily Activity Heatmap */}
      <Card padding="lg" className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-[18px] font-semibold text-[var(--ink)]">
              {t.heatmapTitle}
            </h2>
            <p className="text-[13px] text-[var(--muted)] mt-0.5">{t.heatmapSub}</p>
          </div>

          <div className="flex items-center gap-1.5 text-[12px] text-[var(--muted)]">
            <span>{t.heatmapLess}</span>
            <span className="w-3.5 h-3.5 rounded-sm bg-[var(--soft)] border border-[var(--line)]" />
            <span className="w-3.5 h-3.5 rounded-sm bg-[#CBEAD8] dark:bg-[#193829]" />
            <span className="w-3.5 h-3.5 rounded-sm bg-[#84D1A7] dark:bg-[#1E563B]" />
            <span className="w-3.5 h-3.5 rounded-sm bg-[#46B47E]" />
            <span className="w-3.5 h-3.5 rounded-sm bg-[var(--green)]" />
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
                      ? 'bg-[var(--soft)] border border-[var(--line)]'
                      : cell.level === 1
                        ? 'bg-[#CBEAD8] dark:bg-[#193829]'
                        : cell.level === 2
                          ? 'bg-[#84D1A7] dark:bg-[#1E563B]'
                          : cell.level === 3
                            ? 'bg-[#46B47E]'
                            : 'bg-[var(--green)]';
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

        <p className="text-[13px] tabular-nums text-[var(--muted)]">
          {selectedDayInfo
            ? selectedDayInfo.minutes > 0
              ? t.heatmapTooltip(
                  selectedDayInfo.date,
                  selectedDayInfo.minutes,
                  selectedDayInfo.sessions
                )
              : `${selectedDayInfo.date} · ${t.heatmapEmptyCell}`
            : t.heatmapSub}
        </p>
      </Card>

      {/* Weekly Wrapped Launcher + Referral Hub */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        <Card tone="pink" padding="lg" className="lg:col-span-5 flex flex-col justify-between gap-4">
          <div className="space-y-2">
            <Badge variant="pink">
              <Sparkles className="w-3.5 h-3.5" />
              <span>9:16 Story & TikTok</span>
            </Badge>
            <h2 className="font-display text-[20px] font-semibold text-[var(--ink)]">
              {t.wrappedCardTitle}
            </h2>
            <p className="text-[13px] text-[var(--muted)] leading-relaxed">{t.wrappedCardDesc}</p>
          </div>

          <Button
            variant="primary"
            size="lg"
            fullWidth
            onClick={() => setWrappedOpen(true)}
            leftIcon={<Share2 className="w-4 h-4" />}
          >
            {t.openWrappedBtn}
          </Button>
        </Card>

        <Card padding="lg" className="lg:col-span-7 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="font-display text-[18px] font-semibold text-[var(--ink)] flex items-center gap-2">
                <Gift className="w-4 h-4 text-[var(--green)]" />
                <span>{t.referralTitle}</span>
              </h2>
              <p className="text-[13px] text-[var(--muted)] mt-0.5">{t.referralDesc}</p>
            </div>
            <Badge variant="green">
              <span className="tabular-nums">{t.invitedFriendsLabel(inviteCount)}</span>
            </Badge>
          </div>

          <div className="pt-3 border-t border-[var(--line)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <p className="text-[12px] font-semibold text-[var(--muted)]">{t.yourCodeLabel}</p>
              <p className="text-[20px] font-bold tracking-wide text-[var(--ink)] tabular-nums">
                {myReferralCode || 'ANI-...'}
              </p>
            </div>

            <Button
              variant="primary"
              size="sm"
              onClick={handleCopyReferralLink}
              leftIcon={<Copy className="w-4 h-4" />}
            >
              {t.copyReferralBtn}
            </Button>
          </div>

          {user?.referredBy ? (
            <p className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[var(--green-dark)]">
              <CheckCircle2 className="w-4 h-4" />
              <span>
                {t.redeemDoneBadge} ({user.referredBy})
              </span>
            </p>
          ) : (
            <form onSubmit={handleRedeemCode} className="space-y-2">
              <label className="block text-[13px] font-semibold text-[var(--ink)]">
                {t.redeemLabel}
              </label>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={redeemInput}
                  onChange={(e) => setRedeemInput(e.target.value.toUpperCase())}
                  placeholder={t.redeemPlaceholder}
                  className="flex-1 min-h-[44px] px-3.5 py-2 rounded-[12px] border border-[var(--line)] bg-[var(--soft)] text-[14px] font-semibold uppercase text-[var(--ink)] focus:outline-none focus:border-[var(--green)]"
                />
                <Button
                  type="submit"
                  variant="secondary"
                  size="md"
                  disabled={redeeming || !redeemInput.trim()}
                >
                  {t.redeemBtn}
                </Button>
              </div>
            </form>
          )}
        </Card>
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
