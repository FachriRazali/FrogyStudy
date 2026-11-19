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
import { LmsCachedDeadline, readCachedLmsSnapshot } from '../lib/lmsSyncHelper';
import {
  checkAndNotifyUpcomingDeadlines,
  getNotificationPermission,
  getNotificationPrefs,
  requestStudyNotificationPermission,
  saveNotificationPrefs,
  showPwaNotification,
} from '../lib/notifications';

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

  const lmsSnapshot = useMemo(() => readCachedLmsSnapshot(activeUid), [activeUid]);

  const allDeadlines = useMemo<LmsCachedDeadline[]>(() => {
    const fromLms: LmsCachedDeadline[] = (lmsSnapshot?.assignments || []).map((a) => ({
      ...a,
      source: 'lms',
    }));
    const fromCustom: LmsCachedDeadline[] = reminders.map((r) => ({
      id: r.id,
      courseShortname: r.courseShortname || 'Study',
      title: r.title,
      dueDate: r.dueDate,
      isCompleted: r.isCompleted,
      source: 'custom',
    }));
    return [...fromLms, ...fromCustom].sort((a, b) => {
      const ams = a.dueDate ? new Date(a.dueDate).getTime() : Number.MAX_SAFE_INTEGER;
      const bms = b.dueDate ? new Date(b.dueDate).getTime() : Number.MAX_SAFE_INTEGER;
      return ams - bms;
    });
  }, [lmsSnapshot, reminders]);

  // Trigger upcoming deadline browser/PWA notifications when enabled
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

  // Month grid cells (Monday-first 6 rows x 7 cols = 42 cells)
  const calendarCells = useMemo(() => {
    const year = currentMonth.getFullYear();
    const month = currentMonth.getMonth();
    const firstDayOfMonth = new Date(year, month, 1);
    const jsDay = firstDayOfMonth.getDay(); // 0 Sun..6 Sat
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
        courseShortname: courseInput.trim() || 'Study',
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
      await showPwaNotification(pwaT.notifTestSentTitle, pwaT.notifTestSentBody, 'frogystudy-cal-init');
      await checkAndNotifyUpcomingDeadlines(allDeadlines, language);
    }
  };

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
            {notifPerm === 'granted' ? (
              <span className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-xs font-bold">
                <BellRing className="w-3.5 h-3.5" />
                <span>{pwaT.notifEnabledBadge}</span>
              </span>
            ) : notifPerm !== 'unsupported' ? (
              <button
                type="button"
                onClick={handleEnablePush}
                className="inline-flex items-center gap-1.5 min-h-[40px] px-4 py-2 rounded-xl bg-[#FF4081] hover:bg-[#E73370] text-white text-xs font-bold cursor-pointer"
              >
                <BellRing className="w-4 h-4" />
                <span>{pwaT.notifEnableBtn}</span>
              </button>
            ) : null}

            <Link
              to="/settings"
              className="inline-flex items-center gap-1.5 min-h-[40px] px-4 py-2 rounded-xl border border-[#c5d6ec] dark:border-[#2e4a72] bg-[#edf4fc] dark:bg-[#0a192f] text-xs font-bold text-[#0a192f] dark:text-[#64ffda] hover:border-[#64ffda]"
            >
              <GraduationCap className="w-4 h-4" />
              <span>{t.connectLmsBtn}</span>
            </Link>
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Month Grid Calendar (7 cols) */}
        <section className="lg:col-span-7 rounded-3xl border border-[#c5d6ec] dark:border-[#233554] bg-white dark:bg-[#172a45] p-4 sm:p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-lg font-bold text-[#0a192f] dark:text-[#e6f1ff] capitalize">
              {monthLabel}
            </h2>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  const now = new Date();
                  setCurrentMonth(new Date(now.getFullYear(), now.getMonth(), 1));
                  setSelectedDate(toLocalDateStr(now));
                }}
                className="px-3 py-1.5 rounded-xl border border-[#c5d6ec] dark:border-[#2e4a72] text-xs font-semibold text-[#0a192f] dark:text-[#e6f1ff] cursor-pointer"
              >
                {t.todayBtn}
              </button>
              <button
                type="button"
                onClick={() =>
                  setCurrentMonth(new Date(currentMonth.getFullYear(), currentMonth.getMonth() - 1, 1))
                }
                aria-label={t.monthPrev}
                className="p-2 rounded-xl border border-[#c5d6ec] dark:border-[#2e4a72] text-[#0a192f] dark:text-[#e6f1ff] cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() =>
                  setCurrentMonth(new Date(currentMonth.getFullYear(), currentMonth.getMonth() + 1, 1))
                }
                aria-label={t.monthNext}
                className="p-2 rounded-xl border border-[#c5d6ec] dark:border-[#2e4a72] text-[#0a192f] dark:text-[#e6f1ff] cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-7 gap-1.5 text-center text-[11px] font-bold text-[#4a6285] dark:text-[#a8b2d1]">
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
                  className={`min-h-[52px] sm:min-h-[60px] p-1.5 rounded-xl border flex flex-col items-center justify-between transition-colors cursor-pointer ${
                    isSelected
                      ? 'border-[#FF4081] bg-[#FF4081]/12 dark:bg-[#FF4081]/20'
                      : isToday
                        ? 'border-[#0f766e] dark:border-[#64ffda] bg-[#edf4fc] dark:bg-[#0a192f]'
                        : 'border-[#dbe7f7] dark:border-[#233554] bg-[#f8fbff] dark:bg-[#0a192f]/60 hover:border-[#64ffda]/50'
                  } ${!cell.inMonth ? 'opacity-45' : ''}`}
                >
                  <span className="font-mono text-xs font-bold tabular-nums text-[#0a192f] dark:text-[#e6f1ff]">
                    {cell.dayNum}
                  </span>
                  <div className="flex items-center gap-1">
                    {hasLms && <span className="w-2 h-2 rounded-full bg-[#0284c7] dark:bg-[#64ffda]" />}
                    {hasCustom && <span className="w-2 h-2 rounded-full bg-[#FF4081]" />}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Selected Date Agenda */}
          <div className="pt-4 border-t border-[#dbe7f7] dark:border-[#233554] space-y-2.5">
            <h3 className="font-display text-sm font-bold text-[#0a192f] dark:text-[#e6f1ff]">
              {t.selectedDateHeading(selectedDate)}
            </h3>
            {selectedDayItems.length === 0 ? (
              <p className="text-xs text-[#4a6285] dark:text-[#a8b2d1]">{t.noDeadlinesDay}</p>
            ) : (
              <div className="space-y-2">
                {selectedDayItems.map((item) => (
                  <div
                    key={`${item.source}_${item.id}`}
                    className="p-3 rounded-2xl border border-[#dbe7f7] dark:border-[#233554] bg-[#edf4fc] dark:bg-[#0a192f] flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-md ${
                            item.source === 'lms'
                              ? 'bg-[#0284c7]/15 text-[#0284c7] dark:text-[#38bdf8]'
                              : 'bg-[#FF4081]/15 text-[#D81B60] dark:text-[#FF8AB3]'
                          }`}
                        >
                          {item.source === 'lms' ? t.lmsBadge : t.customBadge}
                        </span>
                        <span className="font-mono text-[11px] font-semibold text-[#4a6285] dark:text-[#a8b2d1]">
                          {item.courseShortname}
                        </span>
                      </div>
                      <p
                        className={`text-xs font-bold mt-1 ${
                          item.isCompleted
                            ? 'line-through text-[#4a6285] dark:text-[#a8b2d1]'
                            : 'text-[#0a192f] dark:text-[#e6f1ff]'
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
                          className="p-1.5 rounded-lg text-[#0f766e] dark:text-[#64ffda] cursor-pointer"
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
                          className="p-1.5 rounded-lg text-rose-500 cursor-pointer"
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
        </section>

        {/* Right 5 Cols: Add Custom Reminder + All Upcoming Deadlines */}
        <div className="lg:col-span-5 space-y-5">
          <section className="rounded-3xl border border-[#c5d6ec] dark:border-[#233554] bg-white dark:bg-[#172a45] p-5 space-y-3.5">
            <h2 className="font-display text-base font-bold text-[#0a192f] dark:text-[#e6f1ff] flex items-center gap-2">
              <Plus className="w-4 h-4 text-[#FF4081]" />
              <span>{t.addReminderTitle}</span>
            </h2>

            <form onSubmit={handleAddReminder} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-[#324a6d] dark:text-[#a8b2d1] mb-1">
                  {t.taskTitleLabel}
                </label>
                <input
                  type="text"
                  required
                  value={titleInput}
                  onChange={(e) => setTitleInput(e.target.value)}
                  placeholder={t.taskTitlePlaceholder}
                  className="w-full min-h-[40px] px-3.5 py-2 rounded-xl border border-[#c5d6ec] dark:border-[#2e4a72] bg-[#edf4fc] dark:bg-[#0a192f] text-xs text-[#0a192f] dark:text-[#e6f1ff] focus:outline-none focus:border-[#64ffda]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-semibold text-[#324a6d] dark:text-[#a8b2d1] mb-1">
                    {t.courseLabel}
                  </label>
                  <input
                    type="text"
                    value={courseInput}
                    onChange={(e) => setCourseInput(e.target.value)}
                    placeholder={t.coursePlaceholder}
                    className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-[#c5d6ec] dark:border-[#2e4a72] bg-[#edf4fc] dark:bg-[#0a192f] text-xs text-[#0a192f] dark:text-[#e6f1ff] focus:outline-none focus:border-[#64ffda]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#324a6d] dark:text-[#a8b2d1] mb-1">
                    {t.dueDateLabel}
                  </label>
                  <input
                    type="datetime-local"
                    required
                    value={dueDateInput}
                    onChange={(e) => setDueDateInput(e.target.value)}
                    className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-[#c5d6ec] dark:border-[#2e4a72] bg-[#edf4fc] dark:bg-[#0a192f] text-xs font-mono text-[#0a192f] dark:text-[#e6f1ff] focus:outline-none focus:border-[#64ffda]"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={saving}
                className="w-full min-h-[42px] px-4 py-2 rounded-xl bg-[#0f766e] dark:bg-[#64ffda] text-white dark:text-[#0a192f] text-xs font-bold cursor-pointer disabled:opacity-60"
              >
                {t.addBtn}
              </button>
            </form>
          </section>

          <section className="rounded-3xl border border-[#c5d6ec] dark:border-[#233554] bg-white dark:bg-[#172a45] p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-base font-bold text-[#0a192f] dark:text-[#e6f1ff] flex items-center gap-2">
                <CalendarClock className="w-4 h-4 text-[#0284c7] dark:text-[#38bdf8]" />
                <span>{t.upcomingTitle}</span>
              </h2>
              <span className="font-mono text-xs tabular-nums text-[#4a6285] dark:text-[#a8b2d1]">
                {allDeadlines.length}
              </span>
            </div>

            {allDeadlines.length === 0 ? (
              <p className="text-xs text-[#4a6285] dark:text-[#a8b2d1] py-4 leading-relaxed">
                {t.noDeadlinesAll}
              </p>
            ) : (
              <div className="space-y-2.5 max-h-[380px] overflow-y-auto pr-1">
                {allDeadlines.map((item) => {
                  const dueMs = item.dueDate ? new Date(item.dueDate).getTime() : null;
                  const isSoon =
                    !item.isCompleted && dueMs !== null && dueMs > Date.now() && dueMs - Date.now() <= 24 * 3600 * 1000;
                  return (
                    <div
                      key={`${item.source}_list_${item.id}`}
                      className="p-3 rounded-2xl border border-[#dbe7f7] dark:border-[#233554] bg-[#edf4fc] dark:bg-[#0a192f] flex items-start justify-between gap-2.5"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`text-[10px] font-bold px-2 py-0.5 rounded-md ${
                              item.source === 'lms'
                                ? 'bg-[#0284c7]/15 text-[#0284c7] dark:text-[#38bdf8]'
                                : 'bg-[#FF4081]/15 text-[#D81B60] dark:text-[#FF8AB3]'
                            }`}
                          >
                            {item.source === 'lms' ? t.lmsBadge : t.customBadge}
                          </span>
                          <span className="font-mono text-[11px] font-semibold text-[#4a6285] dark:text-[#a8b2d1]">
                            {item.courseShortname}
                          </span>
                          {isSoon && (
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-700 dark:text-amber-300">
                              {t.dueSoonLabel}
                            </span>
                          )}
                        </div>
                        <p
                          className={`text-xs font-bold mt-1 ${
                            item.isCompleted
                              ? 'line-through text-[#4a6285] dark:text-[#a8b2d1]'
                              : 'text-[#0a192f] dark:text-[#e6f1ff]'
                          }`}
                        >
                          {item.title}
                        </p>
                        {item.dueDate && (
                          <p className="text-[11px] font-mono text-[#4a6285] dark:text-[#a8b2d1] mt-0.5">
                            {new Date(item.dueDate).toLocaleString(language === 'en' ? 'en-US' : 'id-ID', {
                              day: 'numeric',
                              month: 'short',
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </p>
                        )}
                      </div>

                      {item.courseUrl ? (
                        <a
                          href={item.courseUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="p-1.5 rounded-lg text-[#0284c7] dark:text-[#38bdf8] shrink-0"
                        >
                          <ExternalLink className="w-4 h-4" />
                        </a>
                      ) : item.source === 'custom' ? (
                        <button
                          type="button"
                          onClick={() => toggleReminder(item.id, !item.isCompleted)}
                          className="p-1.5 rounded-lg text-[#0f766e] dark:text-[#64ffda] shrink-0 cursor-pointer"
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
          </section>
        </div>
      </div>
    </div>
  );
}
