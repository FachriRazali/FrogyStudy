import React, { useMemo } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  BookOpen,
  CalendarClock,
  Check,
  Clock,
  Coins,
  Flame,
  GraduationCap,
  Play,
  Plus,
  Sparkles,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useFocusTimer } from '../context/FocusTimerContext';
import { useLitWorkspace } from '../hooks/useLitWorkspace';
import { LitMascot } from '../components/mascot/LitMascot';
import { getTimeOfDayGreeting, getMascotDisplayName } from '../lib/mascotCopy';
import {
  formatDeadlineCountdown,
  getCourseColor,
  getDeadlineUrgency,
  getUrgencyColorClasses,
} from '../lib/litStore';
import { Button, Card, Skeleton } from '../components/ui';

function formatTodayDate(lang: 'id' | 'en'): string {
  return new Date().toLocaleDateString(lang === 'en' ? 'en-US' : 'id-ID', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });
}

function getTodayMinutes(studyLogs: Array<{ date: string; minutes: number }>): number {
  const now = new Date();
  const key = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate()
  ).padStart(2, '0')}`;
  const found = studyLogs.find((l) => l.date === key);
  return found?.minutes ?? 0;
}

export function DashboardPage() {
  const navigate = useNavigate();
  const { user, files, studyLogs, loadingUser, language, showToast } = useApp();
  const { startFocus } = useFocusTimer();
  const {
    prefs,
    exams,
    lastMaterial,
    lmsSnapshot,
    lmsConnected,
    upcomingDeadlines,
    weekDeadlines,
    toggleDeadlineDone,
  } = useLitWorkspace();
  const isEn = language === 'en';
  const locale = isEn ? 'en-US' : 'id-ID';

  const todayFocusMinutes = useMemo(() => getTodayMinutes(studyLogs), [studyLogs]);
  const targetMinutes = prefs.dailyFocusTargetMinutes || 50;
  const focusPct = Math.min(100, Math.round((todayFocusMinutes / Math.max(1, targetMinutes)) * 100));

  const heroTask = upcomingDeadlines[0] || null;
  const nextThree = useMemo(() => {
    if (!heroTask) return [];
    return upcomingDeadlines.slice(1, 4);
  }, [upcomingDeadlines, heroTask]);

  const todaySchedule = useMemo(() => {
    const now = new Date();
    const todayStr = now.toISOString().slice(0, 10);
    const todayDow = now.getDay();
    const items: Array<{ id: string; time: string; title: string; course: string }> = [];

    (lmsSnapshot?.schedules || []).forEach((s) => {
      if (s.isActive && s.dayOfWeek === todayDow) {
        items.push({
          id: `sch_${s.id}`,
          time: `${s.startTime}–${s.endTime}`,
          title: `${
            s.sessionType === 'tutorial'
              ? 'Tutorial'
              : isEn
                ? 'Lecture'
                : 'Kuliah'
          } ${s.courseName}`,
          course: s.courseCode,
        });
      }
    });

    (lmsSnapshot?.calendarEvents || []).forEach((ev) => {
      if (ev.startAt && ev.startAt.slice(0, 10) === todayStr) {
        const dt = new Date(ev.startAt);
        items.push({
          id: `cal_${ev.id}`,
          time: dt.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' }),
          title: ev.title,
          course: ev.courseShortname || 'LMS',
        });
      }
    });

    return items.sort((a, b) => a.time.localeCompare(b.time)).slice(0, 4);
  }, [lmsSnapshot, isEn, locale]);

  const nearestExam = useMemo(() => {
    const todayMs = new Date().setHours(0, 0, 0, 0);
    return (
      exams
        .map((ex) => {
          const diffDays = Math.ceil(
            (new Date(ex.examDate).getTime() - todayMs) / (24 * 60 * 60 * 1000)
          );
          return { ...ex, diffDays };
        })
        .filter((ex) => ex.diffDays >= 0 && ex.diffDays <= 21)
        .sort((a, b) => a.diffDays - b.diffDays)[0] || null
    );
  }, [exams]);

  const continueMaterial = useMemo(() => {
    if (lastMaterial) {
      const exists = files.find((f) => f.id === lastMaterial.fileId);
      if (exists) return lastMaterial;
    }
    const fallbackFile =
      files.find((f) => f.status === 'IN_PROGRESS') ||
      files.find((f) => f.status !== 'COMPLETED') ||
      files[0];
    if (!fallbackFile) return null;
    const estTotal = fallbackFile.contentText
      ? Math.max(1, Math.ceil(fallbackFile.contentText.length / 1800))
      : 12;
    const estPage =
      fallbackFile.status === 'COMPLETED'
        ? estTotal
        : fallbackFile.status === 'IN_PROGRESS'
          ? Math.max(1, Math.round(estTotal * 0.4))
          : 1;
    return {
      fileId: fallbackFile.id,
      title: fallbackFile.title,
      courseName: fallbackFile.folderName || (isEn ? 'Materials' : 'Materi'),
      currentPage: estPage,
      totalPages: estTotal,
    };
  }, [lastMaterial, files, isEn]);

  if (loadingUser || !user) {
    return (
      <div className="space-y-5">
        <Skeleton className="h-16 w-full rounded-[12px]" />
        <Skeleton className="h-44 w-full rounded-[12px]" />
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <Skeleton className="h-24 rounded-[12px]" />
          <Skeleton className="h-24 rounded-[12px]" />
          <Skeleton className="h-24 rounded-[12px]" />
        </div>
      </div>
    );
  }

  const firstName = user.name?.split(' ')[0] || (isEn ? 'Friend' : 'Teman');
  const mascotName = getMascotDisplayName(prefs.mascotKind, prefs.mascotNickname);
  const heroUrgency = heroTask ? getDeadlineUrgency(heroTask.dueDate, heroTask.isCompleted) : 'indigo';
  const heroColors = getUrgencyColorClasses(heroUrgency);

  const handleWorkOnHero = () => {
    if (!heroTask) return;
    const matchedFile =
      files.find((f) => f.id === heroTask.linkedFileId) ||
      files.find(
        (f) =>
          f.folderName?.toLowerCase().includes(heroTask.courseShortname.toLowerCase()) ||
          f.title.toLowerCase().includes(heroTask.courseShortname.toLowerCase())
      );

    startFocus({
      id: heroTask.id,
      title: heroTask.title,
      courseName: heroTask.courseShortname,
      fileId: matchedFile?.id || null,
    });

    if (matchedFile) {
      navigate(`/viewer/${matchedFile.id}`);
    } else {
      navigate('/lobby');
    }
  };

  const handleMarkHeroDone = async () => {
    if (!heroTask) return;
    await toggleDeadlineDone(heroTask);
    showToast(isEn ? 'Task marked done' : 'Tugas ditandai selesai', heroTask.title, 'sage');
  };

  return (
    <div className="space-y-6">
      {/* 1. GREETING BAND */}
      <section className="flex items-start justify-between gap-4">
        <div className="flex items-center gap-3.5 min-w-0">
          <div
            className={`rounded-full flex items-center justify-center shrink-0 ${
              prefs.mascotKind === 'sala' ? 'bg-[var(--action-50)]' : 'bg-[var(--brand-50)]'
            } ${prefs.minimalMode ? 'w-10 h-10' : 'w-16 h-16'}`}
          >
            <LitMascot
              kind={prefs.mascotKind}
              mood={heroUrgency === 'crimson' ? 'remind' : 'happy'}
              size={prefs.minimalMode ? 32 : 56}
            />
          </div>
          <div className="min-w-0 space-y-0.5">
            <p className="font-mono text-[12px] font-medium text-[var(--muted)] tabular-nums">
              {formatTodayDate(language)}
            </p>
            <h1 className="font-display text-[22px] sm:text-[26px] font-bold text-[var(--ink)] leading-snug">
              {getTimeOfDayGreeting(firstName, weekDeadlines.length, language)}
            </h1>
          </div>
        </div>

        <div className="hidden lg:flex items-center gap-3 pt-1 shrink-0 font-mono text-[13px] font-semibold tabular-nums">
          <span
            className="inline-flex items-center gap-1.5 text-[var(--action-deep)]"
            title={isEn ? 'Daily streak' : 'Streak harian'}
          >
            <Flame className="w-4 h-4 text-[var(--action)]" />
            <span>
              {user.streakCount} {isEn ? 'days' : 'hari'}
            </span>
          </span>
          <span className="text-[var(--line)]" aria-hidden="true">
            ·
          </span>
          <span
            className="inline-flex items-center gap-1.5 text-[var(--brand)]"
            title={isEn ? 'Study coins' : 'Koin belajar'}
          >
            <Coins className="w-4 h-4" />
            <span>{user.coins}</span>
          </span>
        </div>
      </section>

      {/* Optional Exam Mode Banner */}
      {nearestExam && (
        <div className="rounded-[12px] border border-[var(--urgent)]/25 bg-[var(--urgent-50)] px-4 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="font-mono text-[12px] font-bold px-2 py-0.5 rounded-full bg-[var(--urgent)] text-white shrink-0 tabular-nums">
              {nearestExam.examType} · {isEn ? 'D' : 'H'}-{nearestExam.diffDays}
            </span>
            <p className="text-[13.5px] font-semibold text-[var(--ink)] truncate">
              {isEn ? 'Exam Mode active' : 'Mode Ujian aktif'}: {nearestExam.courseName}
            </p>
          </div>
          <Link
            to="/settings?tab=exam"
            className="text-[12.5px] font-semibold text-[var(--urgent)] hover:underline shrink-0"
          >
            {isEn ? 'Plan' : 'Rencana'}
          </Link>
        </div>
      )}

      {/* 2. "WORK ON NOW" HERO CARD */}
      <section aria-label={isEn ? 'Do this now' : 'Kerjakan sekarang'}>
        {heroTask ? (
          <Card padding="lg" className="relative overflow-hidden border-[var(--brand)]/20">
            <div
              className={`absolute inset-y-0 left-0 w-1 ${heroColors.bar}`}
              aria-hidden="true"
            />
            <div className="pl-2 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-[12px] font-semibold">
                  <span className="uppercase tracking-[0.06em] text-[var(--muted)]">
                    {isEn ? 'Do this now' : 'Kerjakan sekarang'}
                  </span>
                  <span className="text-[var(--line)]">·</span>
                  <span className="inline-flex items-center gap-1.5 text-[var(--brand)]">
                    <span
                      className="w-2 h-2 rounded-full"
                      style={{ backgroundColor: getCourseColor(heroTask.courseShortname) }}
                    />
                    {heroTask.courseShortname}
                  </span>
                </div>

                <span
                  className={`font-mono text-[13px] font-semibold tabular-nums px-2.5 py-0.5 rounded-full ${heroColors.badge}`}
                >
                  {formatDeadlineCountdown(heroTask.dueDate, heroTask.isCompleted, language)}
                </span>
              </div>

              <div className="space-y-1">
                <h2 className="font-display text-[22px] sm:text-[24px] font-bold text-[var(--ink)] leading-snug">
                  {heroTask.title}
                </h2>
                {heroTask.notes && (
                  <p className="text-[13.5px] text-[var(--muted)] line-clamp-2">
                    {heroTask.notes}
                  </p>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2.5 pt-1">
                <Button
                  variant="primary"
                  size="lg"
                  onClick={handleWorkOnHero}
                  leftIcon={<Play className="w-4 h-4 fill-current" />}
                >
                  {isEn ? 'Start now' : 'Kerjakan'}
                </Button>
                <Button
                  variant="secondary"
                  size="lg"
                  onClick={handleMarkHeroDone}
                  leftIcon={<Check className="w-4 h-4 text-[var(--success)]" />}
                >
                  {isEn ? 'Mark done' : 'Tandai selesai'}
                </Button>
              </div>
            </div>
          </Card>
        ) : !lmsConnected ? (
          <Card padding="lg" className="space-y-4 border-[var(--brand)]/20">
            <div className="space-y-1.5">
              <p className="text-[12px] font-semibold uppercase tracking-[0.06em] text-[var(--brand)]">
                {isEn ? 'Ready in 2 minutes' : 'Mulai dalam 2 menit'}
              </p>
              <h2 className="font-display text-[22px] font-bold text-[var(--ink)] leading-snug">
                {isEn
                  ? 'Connect your LMS to see your deadlines'
                  : 'Hubungkan LMS untuk melihat tenggatmu'}
              </h2>
              <p className="text-[14px] text-[var(--muted)] leading-relaxed">
                {isEn
                  ? 'Assignments and class schedules sync automatically without manual typing. Or add tasks manually if your campus is not supported yet.'
                  : 'Tugas dan jadwal kuliah langsung masuk otomatis tanpa ketik satu-satu. Atau tambah tugas manual kalau kampusmu belum didukung.'}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <Button
                variant="primary"
                size="lg"
                onClick={() => navigate('/integrations/lms')}
                leftIcon={<GraduationCap className="w-4 h-4" />}
              >
                {isEn ? 'Connect LMS' : 'Hubungkan LMS'}
              </Button>
              <Button
                variant="secondary"
                size="lg"
                onClick={() => navigate('/tugas?new=1')}
                leftIcon={<Plus className="w-4 h-4" />}
              >
                {isEn ? 'Add manual task' : 'Tambah tugas manual'}
              </Button>
            </div>
          </Card>
        ) : (
          <Card padding="lg" className="space-y-3">
            <div className="space-y-1">
              <p className="text-[12px] font-semibold uppercase tracking-[0.06em] text-[var(--success)]">
                {isEn ? 'All caught up' : 'Semua tenggat beres'}
              </p>
              <h2 className="font-display text-[21px] font-bold text-[var(--ink)]">
                {isEn ? 'No urgent tasks today' : 'Tidak ada tugas mendesak hari ini'}
              </h2>
              <p className="text-[14px] text-[var(--muted)]">
                {isEn
                  ? `${mascotName} says you can use this calm window to review notes or run a quick quiz.`
                  : `${mascotName} bilang kamu bisa pakai waktu ini untuk cicil baca materi atau latihan kuis ringan.`}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              <Button
                variant="primary"
                size="md"
                onClick={() => navigate('/lobby')}
                leftIcon={<Clock className="w-4 h-4" />}
              >
                {isEn ? 'Start 25-min focus' : 'Mulai fokus 25 menit'}
              </Button>
              <Button
                variant="secondary"
                size="md"
                onClick={() => navigate('/tugas?new=1')}
                leftIcon={<Plus className="w-4 h-4" />}
              >
                {isEn ? 'Add task' : 'Tambah tugas'}
              </Button>
            </div>
          </Card>
        )}
      </section>

      {/* 3. UPCOMING DEADLINES */}
      <section aria-label={isEn ? 'Upcoming deadlines' : 'Tenggat terdekat'} className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-[17px] font-bold text-[var(--ink)]">
            {isEn ? 'Upcoming deadlines' : 'Tenggat terdekat'}
          </h2>
          <Link
            to="/tugas"
            className="inline-flex items-center gap-1 text-[13px] font-semibold text-[var(--brand)] hover:underline"
          >
            <span>{isEn ? 'All tasks' : 'Semua tugas'}</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>

        {nextThree.length === 0 ? (
          <div className="rounded-[12px] border border-dashed border-[var(--line)] px-4 py-4 flex items-center justify-between gap-3">
            <p className="text-[13.5px] text-[var(--muted)]">
              {heroTask
                ? isEn
                  ? 'Only one active deadline right now.'
                  : 'Hanya ada satu tenggat aktif saat ini.'
                : isEn
                  ? 'No other deadlines recorded yet.'
                  : 'Belum ada tenggat lain yang masuk.'}
            </p>
            <Link
              to="/tugas?new=1"
              className="text-[13px] font-semibold text-[var(--brand)] hover:underline shrink-0"
            >
              {isEn ? '+ Add' : '+ Tambah'}
            </Link>
          </div>
        ) : (
          <div className="flex gap-3 overflow-x-auto no-scrollbar pb-1 -mx-4 px-4 sm:mx-0 sm:px-0 sm:grid sm:grid-cols-3">
            {nextThree.map((item) => {
              const urgency = getDeadlineUrgency(item.dueDate, item.isCompleted);
              const colors = getUrgencyColorClasses(urgency);
              const countdown = formatDeadlineCountdown(item.dueDate, item.isCompleted, language);
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => navigate('/tugas')}
                  className="min-w-[220px] sm:min-w-0 text-left rounded-[12px] border border-[var(--line)] bg-[var(--surface)] hover:border-[var(--brand)]/35 p-4 transition-colors cursor-pointer flex flex-col justify-between gap-3"
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-[11.5px] font-semibold text-[var(--muted)] truncate">
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ backgroundColor: getCourseColor(item.courseShortname) }}
                        />
                        <span className="truncate">{item.courseShortname}</span>
                      </span>
                      <span
                        className={`font-mono text-[11.5px] font-semibold tabular-nums shrink-0 ${colors.text}`}
                      >
                        {countdown}
                      </span>
                    </div>
                    <p className="text-[14px] font-semibold text-[var(--ink)] line-clamp-2 leading-snug">
                      {item.title}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* 4. TODAY'S SCHEDULE */}
      <section aria-label={isEn ? "Today's schedule" : 'Jadwal hari ini'} className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-[17px] font-bold text-[var(--ink)]">
            {isEn ? "Today's schedule" : 'Jadwal hari ini'}
          </h2>
          <Link
            to="/integrations/lms"
            className="text-[13px] font-semibold text-[var(--brand)] hover:underline"
          >
            {lmsConnected
              ? isEn
                ? 'Sync LMS'
                : 'Sinkron LMS'
              : isEn
                ? 'Set schedule'
                : 'Atur jadwal'}
          </Link>
        </div>

        <Card padding="md">
          {todaySchedule.length === 0 ? (
            <div className="flex items-center justify-between gap-3 py-1">
              <div className="flex items-center gap-3 min-w-0">
                <CalendarClock className="w-5 h-5 text-[var(--muted)] shrink-0" />
                <p className="text-[13.5px] text-[var(--muted)]">
                  {isEn
                    ? 'No classes or scheduled events today.'
                    : 'Tidak ada kelas atau agenda terjadwal hari ini.'}
                </p>
              </div>
              <Link
                to="/tugas?import=ical"
                className="text-[13px] font-semibold text-[var(--brand)] hover:underline shrink-0"
              >
                {isEn ? 'Import iCal' : 'Impor iCal'}
              </Link>
            </div>
          ) : (
            <ol className="relative border-l border-[var(--line)] ml-2 space-y-4 py-1">
              {todaySchedule.map((ev) => (
                <li key={ev.id} className="pl-5 relative">
                  <span
                    className="w-2.5 h-2.5 rounded-full bg-[var(--brand)] absolute -left-[5.5px] top-1.5 ring-4 ring-[var(--surface)]"
                    aria-hidden="true"
                  />
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <p className="text-[14px] font-semibold text-[var(--ink)]">{ev.title}</p>
                    <span className="font-mono text-[12px] font-medium text-[var(--muted)] tabular-nums">
                      {ev.time}
                    </span>
                  </div>
                  <p className="text-[12px] text-[var(--muted)] mt-0.5">{ev.course}</p>
                </li>
              ))}
            </ol>
          )}
        </Card>
      </section>

      {/* 5. CONTINUE STUDYING */}
      <section aria-label={isEn ? 'Continue studying' : 'Lanjutkan belajar'} className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-[17px] font-bold text-[var(--ink)]">
            {isEn ? 'Continue studying' : 'Lanjutkan belajar'}
          </h2>
          <Link
            to="/drive"
            className="text-[13px] font-semibold text-[var(--brand)] hover:underline"
          >
            {isEn ? 'All materials' : 'Semua materi'}
          </Link>
        </div>

        {continueMaterial ? (
          <Card
            padding="md"
            hoverable
            onClick={() => navigate(`/viewer/${continueMaterial.fileId}`)}
            className="cursor-pointer flex items-center justify-between gap-4"
          >
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="w-11 h-11 rounded-[10px] bg-[var(--brand-50)] text-[var(--brand)] flex items-center justify-center shrink-0">
                <BookOpen className="w-5 h-5" />
              </div>
              <div className="min-w-0 space-y-0.5">
                <p className="text-[14.5px] font-semibold text-[var(--ink)] truncate">
                  {continueMaterial.title}
                </p>
                <p className="text-[12.5px] text-[var(--muted)] font-mono tabular-nums">
                  {continueMaterial.courseName} ·{' '}
                  {isEn
                    ? `p. ${continueMaterial.currentPage} of ${continueMaterial.totalPages}`
                    : `hal. ${continueMaterial.currentPage} dari ${continueMaterial.totalPages}`}
                </p>
              </div>
            </div>
            <span className="inline-flex items-center gap-1 text-[13px] font-semibold text-[var(--brand)] shrink-0">
              <span className="hidden sm:inline">{isEn ? 'Keep reading' : 'Lanjut baca'}</span>
              <ArrowRight className="w-4 h-4" />
            </span>
          </Card>
        ) : (
          <Card padding="md" className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <Sparkles className="w-5 h-5 text-[var(--brand)] shrink-0" />
              <p className="text-[13.5px] text-[var(--muted)]">
                {isEn
                  ? 'Upload your first PDF, lecture slides, or notes to start reading.'
                  : 'Unggah PDF, slide, atau catatan kuliah pertamamu untuk mulai membaca.'}
              </p>
            </div>
            <Button variant="secondary" size="sm" onClick={() => navigate('/drive')}>
              {isEn ? 'Open Materials' : 'Buka Materi'}
            </Button>
          </Card>
        )}
      </section>

      {/* 6. DAILY TARGET */}
      <section aria-label={isEn ? 'Daily focus goal' : 'Target harian'}>
        <Card padding="md" className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[13.5px] font-semibold text-[var(--ink)]">
              {isEn ? 'Daily focus goal' : 'Target fokus harian'}
            </span>
            <span className="font-mono text-[13px] font-semibold tabular-nums text-[var(--brand)]">
              {todayFocusMinutes} / {targetMinutes} {isEn ? 'focus mins' : 'menit fokus'}
            </span>
          </div>
          <div
            role="progressbar"
            aria-valuenow={todayFocusMinutes}
            aria-valuemin={0}
            aria-valuemax={targetMinutes}
            className="h-2 w-full rounded-full bg-[var(--brand-50)] overflow-hidden"
          >
            <div
              className="h-full rounded-full bg-[var(--brand)] transition-all duration-300"
              style={{ width: `${focusPct}%` }}
            />
          </div>
        </Card>
      </section>
    </div>
  );
}
