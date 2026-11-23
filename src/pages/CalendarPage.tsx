import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  BellRing,
  CalendarClock,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Circle,
  ExternalLink,
  GraduationCap,
  Plus,
  Trash2,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { APP_COPY } from '../lib/i18n';
import { addDaysToYmd, getZonedParts, zonedWallClockToUtcMs } from '../lib/attendanceSchedule';
import { LmsCachedDeadline, LmsCachedSnapshot, readCachedLmsSnapshot } from '../lib/lmsSyncHelper';
import {
  checkAndNotifyUpcomingDeadlines,
  getNotificationPermission,
  getNotificationPrefs,
  requestStudyNotificationPermission,
  saveNotificationPrefs,
  showPwaNotification,
} from '../lib/notifications';
import { Badge, Button, Card, PageHeader } from '../components/ui';

function toLocalDateStr(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function CalendarPage() {
  const {
    user,
    firebaseUser,
    reminders,
    language,
    addReminder,
    toggleReminder,
    deleteReminder,
    showToast,
  } = useApp();

  const t = APP_COPY[language].calendar;
  const pwaT = APP_COPY[language].pwa;
  const activeUid = firebaseUser?.uid || user?.id || 'demo_preview';

  const [currentMonth, setCurrentMonth] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });
  const [selectedDate, setSelectedDate] = useState(() => toLocalDateStr(new Date()));

  const [titleInput, setTitleInput] = useState('');
  const [courseInput, setCourseInput] = useState('');
  const [dueDateInput, setDueDateInput] = useState(() => {
    const tomorrow = new Date(Date.now() + 86400000);
    tomorrow.setHours(23, 59, 0, 0);
    return `${toLocalDateStr(tomorrow)}T23:59`;
  });
  const [saving, setSaving] = useState(false);

  const [notifPerm, setNotifPerm] = useState(() => getNotificationPermission());
  const [notifPrefs, setNotifPrefs] = useState(() => getNotificationPrefs());

  const [lmsSnapshot, setLmsSnapshot] = useState<LmsCachedSnapshot | null>(null);

  useEffect(() => {
    let cancelled = false;
    void readCachedLmsSnapshot(activeUid).then((snap) => {
      if (!cancelled) {
        setLmsSnapshot(snap);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [activeUid]);

  const allDeadlines = useMemo<LmsCachedDeadline[]>(() => {
    const fromLms: LmsCachedDeadline[] = (lmsSnapshot?.assignments || []).map((a) => ({
      ...a,
      source: 'lms',
    }));

    const existingLmsIds = new Set(fromLms.map((a) => a.title.toLowerCase()));
    const fromCalendarEvents: LmsCachedDeadline[] = (lmsSnapshot?.calendarEvents || [])
      .filter((ev) => !existingLmsIds.has(ev.title.toLowerCase()))
      .map((ev) => ({
        id: `calev_${ev.id}`,
        courseShortname: ev.courseShortname || 'SPeCTRUM',
        title: ev.title,
        dueDate: ev.startAt,
        courseUrl: ev.url || undefined,
        isCompleted: false,
        source: 'lms' as const,
      }));

    const fromSchedules: LmsCachedDeadline[] = [];
    const nowMs = Date.now();
    for (const sched of lmsSnapshot?.schedules || []) {
      if (!sched.isActive) continue;
      const todayYmd = getZonedParts(nowMs, sched.timezone).ymd;
      for (let offset = 0; offset < 14; offset++) {
        const ymd = addDaysToYmd(todayYmd, offset);
        const middayMs = zonedWallClockToUtcMs(ymd, '12:00', sched.timezone);
        if (getZonedParts(middayMs, sched.timezone).dayOfWeek !== sched.dayOfWeek) continue;
        const startIso = new Date(
          zonedWallClockToUtcMs(ymd, sched.startTime, sched.timezone)
        ).toISOString();
        fromSchedules.push({
          id: `sched_${sched.id}_${ymd}`,
          courseShortname: sched.courseCode,
          title: `${sched.courseName || sched.courseCode} (${sched.sessionType}${sched.occ ? ` · ${sched.occ}` : ''}) ${sched.startTime}–${sched.endTime}`,
          dueDate: startIso,
          isCompleted: false,
          source: 'lms' as const,
        });
      }
    }

    const fromCustom: LmsCachedDeadline[] = reminders.map((r) => ({
      id: r.id,
      courseShortname: r.courseShortname || 'Belajar',
      title: r.title,
      dueDate: r.dueDate,
      isCompleted: r.isCompleted,
      source: 'custom',
    }));
    return [...fromLms, ...fromCalendarEvents, ...fromSchedules, ...fromCustom].sort((a, b) => {
      const ams = a.dueDate ? new Date(a.dueDate).getTime() : Number.MAX_SAFE_INTEGER;
      const bms = b.dueDate ? new Date(b.dueDate).getTime() : Number.MAX_SAFE_INTEGER;
      return ams - bms;
    });
  }, [lmsSnapshot, reminders]);

  useEffect(() => {
    if (allDeadlines.length > 0) {
      void checkAndNotifyUpcomingDeadlines(allDeadlines, language);
    }
  }, [allDeadlines, language]);

  const deadlinesByDay = useMemo(() => {
    const map = new Map<string, LmsCachedDeadline[]>();
    for (const item of allDeadlines) {
      if (!item.dueDate) continue;
      const d = new Date(item.dueDate);
      if (Number.isNaN(d.getTime())) continue;
      const key = toLocalDateStr(d);
      const list = map.get(key) || [];
      list.push(item);
      map.set(key, list);
    }
    return map;
  }, [allDeadlines]);

  const calendarCells = useMemo(() => {
    const year = currentMonth.getFullYear();
    const month = currentMonth.getMonth();
    const firstDayOfMonth = new Date(year, month, 1);
    const jsDay = firstDayOfMonth.getDay();
    const mondayOffset = jsDay === 0 ? 6 : jsDay - 1;
    const gridStart = new Date(year, month, 1 - mondayOffset);

    const cells: Array<{ dateStr: string; dayNum: number; inMonth: boolean }> = [];
    for (let i = 0; i < 42; i++) {
      const d = new Date(gridStart);
      d.setDate(gridStart.getDate() + i);
      cells.push({
        dateStr: toLocalDateStr(d),
        dayNum: d.getDate(),
        inMonth: d.getMonth() === month,
      });
    }
    return cells;
  }, [currentMonth]);

  const todayStr = toLocalDateStr(new Date());
  const selectedDayItems = deadlinesByDay.get(selectedDate) || [];
  const monthLabel = currentMonth.toLocaleDateString(language === 'en' ? 'en-US' : 'id-ID', {
    month: 'long',
    year: 'numeric',
  });

  const handleAddReminder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!titleInput.trim() || !dueDateInput) return;
    setSaving(true);
    try {
      await addReminder({
        title: titleInput.trim(),
        courseShortname: courseInput.trim() || 'Belajar',
        dueDate: new Date(dueDateInput).toISOString(),
      });
      setSelectedDate(dueDateInput.slice(0, 10));
      setTitleInput('');
      setCourseInput('');
      showToast(t.savedReminderToast, undefined, 'sage');
    } finally {
      setSaving(false);
    }
  };

  const handleEnablePush = async () => {
    const perm = await requestStudyNotificationPermission();
    setNotifPerm(perm);
    if (perm === 'granted') {
      const next = { ...notifPrefs, enabled: true };
      setNotifPrefs(next);
      saveNotificationPrefs(next);
      await showPwaNotification(
        pwaT.notifTestSentTitle,
        pwaT.notifTestSentBody,
        'animalstudy-cal-init'
      );
      await checkAndNotifyUpcomingDeadlines(allDeadlines, language);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title={t.title}
        subtitle={t.subtitle}
        action={
          <div className="flex flex-wrap items-center gap-2">
            {notifPerm === 'granted' ? (
              <Badge variant="green">
                <BellRing className="w-3.5 h-3.5" />
                <span>{pwaT.notifEnabledBadge}</span>
              </Badge>
            ) : notifPerm !== 'unsupported' ? (
              <Button
                variant="secondary"
                size="sm"
                onClick={handleEnablePush}
                leftIcon={<BellRing className="w-4 h-4 text-[var(--green)]" />}
              >
                {pwaT.notifEnableBtn}
              </Button>
            ) : null}

            <Link to="/integrations/lms">
              <Button variant="secondary" size="sm" leftIcon={<GraduationCap className="w-4 h-4" />}>
                {t.connectLmsBtn}
              </Button>
            </Link>
          </div>
        }
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Month Grid Calendar (7 cols) */}
        <Card padding="lg" className="lg:col-span-7 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-[19px] font-semibold text-[var(--ink)] capitalize">
              {monthLabel}
            </h2>
            <div className="flex items-center gap-1.5">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  const now = new Date();
                  setCurrentMonth(new Date(now.getFullYear(), now.getMonth(), 1));
                  setSelectedDate(toLocalDateStr(now));
                }}
                className="!min-h-[36px] !px-3"
              >
                {t.todayBtn}
              </Button>
              <button
                type="button"
                onClick={() =>
                  setCurrentMonth(
                    new Date(currentMonth.getFullYear(), currentMonth.getMonth() - 1, 1)
                  )
                }
                aria-label={t.monthPrev}
                className="w-9 h-9 rounded-[12px] border border-[var(--line)] bg-[var(--surface)] text-[var(--ink)] hover:bg-[var(--soft)] flex items-center justify-center cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() =>
                  setCurrentMonth(
                    new Date(currentMonth.getFullYear(), currentMonth.getMonth() + 1, 1)
                  )
                }
                aria-label={t.monthNext}
                className="w-9 h-9 rounded-[12px] border border-[var(--line)] bg-[var(--surface)] text-[var(--ink)] hover:bg-[var(--soft)] flex items-center justify-center cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-7 gap-1.5 text-center text-[12px] font-semibold text-[var(--muted)]">
            {t.weekdays.map((wd) => (
              <div key={wd} className="py-1">
                {wd}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-1.5">
            {calendarCells.map((cell) => {
              const items = deadlinesByDay.get(cell.dateStr) || [];
              const hasLms = items.some((i) => i.source === 'lms');
              const hasCustom = items.some((i) => i.source === 'custom');
              const isSelected = cell.dateStr === selectedDate;
              const isToday = cell.dateStr === todayStr;
              return (
                <button
                  key={cell.dateStr}
                  type="button"
                  onClick={() => setSelectedDate(cell.dateStr)}
                  className={`min-h-[52px] sm:min-h-[60px] p-1.5 rounded-[12px] border flex flex-col items-center justify-between transition-colors cursor-pointer ${
                    isSelected
                      ? 'border-[var(--green)] bg-[var(--green-light)]'
                      : isToday
                        ? 'border-[var(--blue)] bg-[var(--blue-light)]/60'
                        : 'border-[var(--line)] bg-[var(--soft)]/40 hover:border-[var(--green)]/60'
                  } ${!cell.inMonth ? 'opacity-45' : ''}`}
                >
                  <span className="text-[13px] font-semibold tabular-nums text-[var(--ink)]">
                    {cell.dayNum}
                  </span>
                  <div className="flex items-center gap-1">
                    {hasLms && <span className="w-2 h-2 rounded-full bg-[var(--blue)]" />}
                    {hasCustom && <span className="w-2 h-2 rounded-full bg-[var(--green)]" />}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Selected Date Agenda */}
          <div className="pt-4 border-t border-[var(--line)] space-y-2.5">
            <h3 className="font-display text-[15px] font-semibold text-[var(--ink)]">
              {t.selectedDateHeading(selectedDate)}
            </h3>
            {selectedDayItems.length === 0 ? (
              <p className="text-[13px] text-[var(--muted)]">{t.noDeadlinesDay}</p>
            ) : (
              <div className="divide-y divide-[var(--line)]">
                {selectedDayItems.map((item) => (
                  <div
                    key={`${item.source}_${item.id}`}
                    className="py-2.5 first:pt-0 last:pb-0 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 text-[12px]">
                        <span
                          className={`font-semibold ${
                            item.source === 'lms' ? 'text-[var(--blue)]' : 'text-[var(--green-dark)]'
                          }`}
                        >
                          {item.source === 'lms' ? t.lmsBadge : t.customBadge}
                        </span>
                        <span className="text-[var(--line)]">·</span>
                        <span className="text-[var(--muted)]">{item.courseShortname}</span>
                      </div>
                      <p
                        className={`text-[14px] font-semibold mt-0.5 ${
                          item.isCompleted ? 'line-through text-[var(--muted)]' : 'text-[var(--ink)]'
                        }`}
                      >
                        {item.title}
                      </p>
                    </div>

                    {item.source === 'custom' && (
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => toggleReminder(item.id, !item.isCompleted)}
                          className="p-1.5 rounded-[10px] text-[var(--green)] hover:bg-[var(--green-light)] cursor-pointer"
                          aria-label={t.doneLabel}
                        >
                          {item.isCompleted ? (
                            <CheckCircle2 className="w-4 h-4" />
                          ) : (
                            <Circle className="w-4 h-4" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => deleteReminder(item.id)}
                          className="p-1.5 rounded-[10px] text-[#DC2626] hover:bg-[#FEE2E2] cursor-pointer"
                          aria-label={t.deleteBtn}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </Card>

        {/* Right 5 Cols: Add Reminder + Upcoming Deadlines */}
        <div className="lg:col-span-5 space-y-5">
          <Card padding="md" className="space-y-3.5">
            <h2 className="font-display text-[17px] font-semibold text-[var(--ink)] flex items-center gap-2">
              <Plus className="w-4 h-4 text-[var(--green)]" />
              <span>{t.addReminderTitle}</span>
            </h2>

            <form onSubmit={handleAddReminder} className="space-y-3">
              <div>
                <label className="block text-[13px] font-semibold text-[var(--muted)] mb-1">
                  {t.taskTitleLabel}
                </label>
                <input
                  type="text"
                  required
                  value={titleInput}
                  onChange={(e) => setTitleInput(e.target.value)}
                  placeholder={t.taskTitlePlaceholder}
                  className="w-full min-h-[44px] px-3.5 py-2 rounded-[12px] border border-[var(--line)] bg-[var(--soft)] text-[14px] text-[var(--ink)] focus:outline-none focus:border-[var(--green)]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[13px] font-semibold text-[var(--muted)] mb-1">
                    {t.courseLabel}
                  </label>
                  <input
                    type="text"
                    value={courseInput}
                    onChange={(e) => setCourseInput(e.target.value)}
                    placeholder={t.coursePlaceholder}
                    className="w-full min-h-[44px] px-3 py-2 rounded-[12px] border border-[var(--line)] bg-[var(--soft)] text-[14px] text-[var(--ink)] focus:outline-none focus:border-[var(--green)]"
                  />
                </div>
                <div>
                  <label className="block text-[13px] font-semibold text-[var(--muted)] mb-1">
                    {t.dueDateLabel}
                  </label>
                  <input
                    type="datetime-local"
                    required
                    value={dueDateInput}
                    onChange={(e) => setDueDateInput(e.target.value)}
                    className="w-full min-h-[44px] px-3 py-2 rounded-[12px] border border-[var(--line)] bg-[var(--soft)] text-[13px] tabular-nums text-[var(--ink)] focus:outline-none focus:border-[var(--green)]"
                  />
                </div>
              </div>

              <Button type="submit" variant="primary" size="md" fullWidth disabled={saving}>
                {t.addBtn}
              </Button>
            </form>
          </Card>

          <Card padding="md" className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-[17px] font-semibold text-[var(--ink)] flex items-center gap-2">
                <CalendarClock className="w-4 h-4 text-[var(--blue)]" />
                <span>{t.upcomingTitle}</span>
              </h2>
              <Badge variant="neutral">
                <span className="tabular-nums">{allDeadlines.length}</span>
              </Badge>
            </div>

            {allDeadlines.length === 0 ? (
              <p className="text-[13px] text-[var(--muted)] py-4 leading-relaxed">
                {t.noDeadlinesAll}
              </p>
            ) : (
              <div className="divide-y divide-[var(--line)] max-h-[380px] overflow-y-auto pr-1">
                {allDeadlines.map((item) => {
                  const dueMs = item.dueDate ? new Date(item.dueDate).getTime() : null;
                  const isSoon =
                    !item.isCompleted &&
                    dueMs !== null &&
                    dueMs > Date.now() &&
                    dueMs - Date.now() <= 24 * 3600 * 1000;
                  return (
                    <div
                      key={`${item.source}_list_${item.id}`}
                      className="py-2.5 first:pt-0 last:pb-0 flex items-start justify-between gap-2.5"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5 text-[12px]">
                          <span
                            className={`font-semibold ${
                              item.source === 'lms'
                                ? 'text-[var(--blue)]'
                                : 'text-[var(--green-dark)]'
                            }`}
                          >
                            {item.source === 'lms' ? t.lmsBadge : t.customBadge}
                          </span>
                          <span className="text-[var(--line)]">·</span>
                          <span className="text-[var(--muted)]">{item.courseShortname}</span>
                          {isSoon && (
                            <span className="font-semibold text-[var(--yellow)]">
                              · {t.dueSoonLabel}
                            </span>
                          )}
                        </div>
                        <p
                          className={`text-[14px] font-semibold mt-0.5 ${
                            item.isCompleted
                              ? 'line-through text-[var(--muted)]'
                              : 'text-[var(--ink)]'
                          }`}
                        >
                          {item.title}
                        </p>
                        {item.dueDate && (
                          <p className="text-[12px] tabular-nums text-[var(--muted)] mt-0.5">
                            {new Date(item.dueDate).toLocaleString(
                              language === 'en' ? 'en-US' : 'id-ID',
                              {
                                day: 'numeric',
                                month: 'short',
                                hour: '2-digit',
                                minute: '2-digit',
                              }
                            )}
                          </p>
                        )}
                      </div>

                      {item.courseUrl ? (
                        <a
                          href={item.courseUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="p-1.5 rounded-[10px] text-[var(--blue)] hover:bg-[var(--blue-light)] shrink-0"
                          aria-label="Buka di LMS"
                        >
                          <ExternalLink className="w-4 h-4" />
                        </a>
                      ) : item.source === 'custom' ? (
                        <button
                          type="button"
                          onClick={() => toggleReminder(item.id, !item.isCompleted)}
                          className="p-1.5 rounded-[10px] text-[var(--green)] hover:bg-[var(--green-light)] shrink-0 cursor-pointer"
                          aria-label={t.doneLabel}
                        >
                          {item.isCompleted ? (
                            <CheckCircle2 className="w-4 h-4" />
                          ) : (
                            <Circle className="w-4 h-4" />
                          )}
                        </button>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}
