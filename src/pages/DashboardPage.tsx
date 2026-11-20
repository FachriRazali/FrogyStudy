import React, { useState, useEffect, useMemo } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  Flame,
  Coins,
  CheckCircle2,
  Circle,
  Clock,
  ArrowRight,
  UploadCloud,
  Play,
  Pause,
  RotateCcw,
  Timer,
  Cloud,
  Compass,
  Shield,
  GraduationCap,
  HelpCircle,
  Sparkles,
} from 'lucide-react';
import { motion } from 'motion/react';
import { formatRelativeDate } from '../lib/api';
import { APP_COPY, AppLanguage } from '../lib/i18n';
import { useApp } from '../context/AppContext';
import { FrogyMood, StudyFile } from '../types';
import { FrogyMascot } from '../components/FrogyMascot';
import { OnboardingTour } from '../components/OnboardingTour';

function getTypeAccent(fileType: string) {
  switch (fileType) {
    case 'PDF':
      return 'bg-[#FF4081]/12 text-[#D81B60] dark:bg-[#FF4081]/20 dark:text-[#FF8AB3]';
    case 'MD':
    case 'TXT':
      return 'bg-[#0284c7]/12 text-[#0369a1] dark:bg-[#38bdf8]/18 dark:text-[#7dd3fc]';
    case 'DOCX':
      return 'bg-[#4F66D0]/12 text-[#3B4FA8] dark:bg-[#60a5fa]/18 dark:text-[#93c5fd]';
    case 'PPTX':
      return 'bg-[#d97706]/14 text-[#b45309] dark:bg-[#fbbf24]/18 dark:text-[#fcd34d]';
    default:
      return 'bg-[#7C5CBF]/12 text-[#5F419B] dark:bg-[#a78bfa]/18 dark:text-[#ddd6fe]';
  }
}

function StatusLabel({ status, language }: { status: StudyFile['status']; language: AppLanguage }) {
  const t = APP_COPY[language].dashboard;
  if (status === 'COMPLETED') {
    return (
      <span className="inline-flex items-center gap-1 font-medium text-[#0f766e] dark:text-[#64ffda]">
        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
        <span>{t.statusCompleted}</span>
      </span>
    );
  }
  if (status === 'IN_PROGRESS') {
    return (
      <span className="inline-flex items-center gap-1 font-medium text-[#b45309] dark:text-[#fbbf24]">
        <Clock className="w-3.5 h-3.5 shrink-0" />
        <span>{t.statusInProgress}</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 font-medium text-[#4a6285] dark:text-[#a8b2d1]">
      <Circle className="w-3.5 h-3.5 shrink-0" />
      <span>{t.statusUnread}</span>
    </span>
  );
}

export function DashboardPage() {
  const {
    user,
    quests,
    folders,
    files,
    loadingUser,
    isFirebaseMode,
    language,
    setAuthModalOpen,
    setUploadModalOpen,
    setMissionDrawerOpen,
    showToast,
    toggleFileComplete,
    triggerMission,
    logFocusMinutes,
  } = useApp();

  const t = APP_COPY[language].dashboard;

  const [completingId, setCompletingId] = useState<string | null>(null);
  const [tipIndex, setTipIndex] = useState<number | null>(null);
  const [selectedFolderId, setSelectedFolderId] = useState<string>('ALL');
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  // Focus Timer state (5 / 15 / 25 min)
  const [presetMinutes, setPresetMinutes] = useState(25);
  const [secondsLeft, setSecondsLeft] = useState(25 * 60);
  const [timerRunning, setTimerRunning] = useState(false);
  const [claimingFocus, setClaimingFocus] = useState(false);

  useEffect(() => {
    if (searchParams.get('focus') === '1') {
      setTimerRunning(true);
    }
  }, [searchParams]);

  useEffect(() => {
    if (!timerRunning) return;
    const id = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          setTimerRunning(false);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [timerRunning]);

  const defaultFocusSubject = useMemo(() => {
    const firstActive = files.find((f) => f.status !== 'COMPLETED') || files[0];
    return firstActive?.folderName || t.noFolder;
  }, [files, t.noFolder]);

  useEffect(() => {
    if (timerRunning && secondsLeft === 0) {
      setTimerRunning(false);
      void logFocusMinutes(presetMinutes, defaultFocusSubject);
    }
  }, [timerRunning, secondsLeft, presetMinutes, defaultFocusSubject, logFocusMinutes]);

  const handleSelectPreset = (mins: number) => {
    setTimerRunning(false);
    setPresetMinutes(mins);
    setSecondsLeft(mins * 60);
  };

  const handleCompleteFocusSprint = async () => {
    setClaimingFocus(true);
    try {
      await logFocusMinutes(presetMinutes, defaultFocusSubject);
      await triggerMission('focus_sprint');
      setTimerRunning(false);
      setSecondsLeft(presetMinutes * 60);
    } catch (err: any) {
      showToast(t.focusClaimedTitle, err.message, 'sage');
    } finally {
      setClaimingFocus(false);
    }
  };

  const handleMarkCompleted = async (file: StudyFile) => {
    if (file.status === 'COMPLETED' || completingId) return;
    setCompletingId(file.id);
    try {
      await toggleFileComplete(file);
    } catch (err: any) {
      showToast(t.statusErrTitle, err.message, 'error');
    } finally {
      setCompletingId(null);
    }
  };

  const derived = useMemo(() => {
    const mainGoalQuest = quests.find((q) => q.questKey === 'complete_file');
    const targetToday = mainGoalQuest?.targetCount ?? 2;
    const completedToday = mainGoalQuest?.currentCount ?? 0;
    const goalPercent = Math.min(100, Math.round((completedToday / targetToday) * 100));

    const nextStudyFile = files.find((f) => f.status !== 'COMPLETED') || files[0] || null;
    const todayStr = new Date().toISOString().slice(0, 10);

    let frogyMood: FrogyMood = 'happy';
    let frogyMessage: string = t.frogyMsgDefault;
    if (goalPercent >= 100) {
      frogyMood = 'celebrating';
      frogyMessage = t.frogyMsgDone;
    } else if (user && user.lastActiveDate !== todayStr && user.streakCount > 0) {
      frogyMood = 'reminder';
      frogyMessage = t.frogyMsgStreak(user.streakCount);
    } else if (nextStudyFile && nextStudyFile.status === 'IN_PROGRESS') {
      frogyMood = 'studying';
      frogyMessage = t.frogyMsgInProgress(nextStudyFile.title);
    }

    const questsDoneCount = quests.filter((q) => q.isCompleted).length;

    return {
      dailyGoal: { completedToday, targetToday, percent: goalPercent },
      nextStudyFile,
      frogyMood,
      frogyMessage,
      questsDoneCount,
    };
  }, [quests, files, user, t]);

  const visibleFiles = useMemo(() => {
    const filtered =
      selectedFolderId === 'ALL'
        ? files
        : files.filter((f) => f.folderId === selectedFolderId);
    return filtered.slice(0, 6);
  }, [files, selectedFolderId]);

  if (loadingUser || !user) {
    return (
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 animate-pulse">
        <div className="lg:col-span-8 h-72 rounded-3xl bg-[#d6e4f7] dark:bg-[#172a45]" />
        <div className="lg:col-span-4 h-72 rounded-3xl bg-[#d6e4f7] dark:bg-[#172a45]" />
        <div className="lg:col-span-12 h-56 rounded-3xl bg-[#d6e4f7] dark:bg-[#172a45]" />
      </div>
    );
  }

  const { dailyGoal, nextStudyFile, frogyMood, frogyMessage, questsDoneCount } = derived;
  const focusQuestDone = quests.find((q) => q.questKey === 'focus_sprint')?.isCompleted;
  const minsDisplay = String(Math.floor(secondsLeft / 60)).padStart(2, '0');
  const secsDisplay = String(secondsLeft % 60).padStart(2, '0');

  const handlePrimaryStartStudy = () => {
    if (nextStudyFile) {
      navigate(`/viewer/${nextStudyFile.id}`);
    } else {
      setUploadModalOpen(true);
    }
  };

  return (
    <div className="space-y-6">
      <OnboardingTour />

      {/* Subtle single-line Cloud Save Prompt when unauthenticated */}
      {!isFirebaseMode && (
        <div className="rounded-2xl border border-[#b9cde8] dark:border-[#233554] bg-white dark:bg-[#172a45] px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-xs sm:text-sm text-[#0a192f] dark:text-[#e6f1ff]">
            <Cloud className="w-4 h-4 text-[#0f766e] dark:text-[#64ffda] shrink-0" />
            <span>{t.firebaseBanner}</span>
          </div>
          <button
            type="button"
            onClick={() => setAuthModalOpen(true)}
            className="px-3.5 py-1.5 rounded-xl bg-[#0f766e] dark:bg-[#64ffda] text-white dark:text-[#0a192f] hover:opacity-90 text-xs font-semibold whitespace-nowrap self-start sm:self-center cursor-pointer"
          >
            {t.connectGoogleBtn}
          </button>
        </div>
      )}

      {/* SECTION 1: Hero & Quick Focus Timer */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* Dominant Action Hero (8 Cols) */}
        <section className="lg:col-span-8 rounded-3xl border border-[#c5d6ec] dark:border-[#233554] bg-white dark:bg-[#172a45] p-6 sm:p-8 flex flex-col justify-between gap-6">
          <div className="flex flex-col sm:flex-row sm:items-center gap-6">
            <div className="shrink-0 self-start sm:self-center">
              <FrogyMascot
                mood={timerRunning ? 'studying' : frogyMood}
                equippedMascot={user.equippedMascot}
                equippedHat={user.equippedHat}
                equippedGlasses={user.equippedGlasses}
                equippedBackground={user.equippedBackground}
                size="lg"
                interactive
                onClick={() =>
                  setTipIndex((prev) => (prev === null ? 0 : (prev + 1) % t.tips.length))
                }
              />
            </div>

            <div className="flex-1 min-w-0">
              <p className="text-xs font-semibold text-[#0f766e] dark:text-[#64ffda]">
                {t.heroEyebrow(user.name.split(' ')[0], user.level)}
              </p>

              <h1 className="font-display text-2xl sm:text-4xl font-bold tracking-tight text-[#0a192f] dark:text-[#e6f1ff] mt-1.5 leading-tight">
                {timerRunning
                  ? t.heroFocusActive
                  : frogyMood === 'celebrating'
                    ? t.heroAllDone
                    : t.heroContinue}
              </h1>

              <p className="text-sm sm:text-base text-[#324a6d] dark:text-[#a8b2d1] mt-2 leading-relaxed max-w-xl">
                {tipIndex !== null ? t.tips[tipIndex] : frogyMessage}
              </p>

              {/* Single Dominant CTA + Calm Subordinate Actions */}
              <div className="mt-6 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={handlePrimaryStartStudy}
                  className="inline-flex items-center justify-center gap-2.5 min-h-[50px] px-7 py-3 rounded-2xl bg-[#FF4081] hover:bg-[#E73370] text-white text-base font-bold transition-colors whitespace-nowrap shrink-0 shadow-sm cursor-pointer"
                >
                  <Play className="w-4 h-4 fill-current" />
                  <span>{t.startStudyCta}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>

                {nextStudyFile && (
                  <button
                    type="button"
                    onClick={() => setUploadModalOpen(true)}
                    className="inline-flex items-center justify-center gap-2 min-h-[46px] px-4 py-2.5 rounded-xl border border-[#c5d6ec] dark:border-[#2e4a72] bg-white dark:bg-[#0a192f] text-sm font-semibold text-[#0a192f] dark:text-[#e6f1ff] hover:border-[#64ffda] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <UploadCloud className="w-4 h-4 text-[#0f766e] dark:text-[#64ffda]" />
                    <span>{t.uploadMaterial}</span>
                  </button>
                )}

                <Link
                  to="/lobby"
                  className="inline-flex items-center gap-1.5 min-h-[44px] px-3 py-2 text-sm font-semibold text-[#0284c7] dark:text-[#38bdf8] hover:underline whitespace-nowrap shrink-0"
                >
                  <Compass className="w-4 h-4 shrink-0" />
                  <span>{t.focusTown}</span>
                </Link>
              </div>
            </div>
          </div>

          {/* Quiet Unboxed Progress & Metrics Strip */}
          <div className="pt-5 border-t border-[#e2ecfa] dark:border-[#233554] space-y-3.5">
            <div>
              <div className="flex items-center justify-between gap-2 text-xs sm:text-sm mb-1.5">
                <span className="font-semibold text-[#0a192f] dark:text-[#e6f1ff]">
                  {t.dailyGoal}
                </span>
                <span className="font-mono text-xs tabular-nums text-[#324a6d] dark:text-[#a8b2d1]">
                  {t.dailyGoalProgress(dailyGoal.completedToday, dailyGoal.targetToday, dailyGoal.percent)}
                </span>
              </div>
              <div className="h-2 w-full rounded-full bg-[#e6effb] dark:bg-[#0a192f] overflow-hidden">
                <motion.div
                  initial={{ width: 0 }}
                  animate={{ width: `${dailyGoal.percent}%` }}
                  transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
                  className="h-full rounded-full bg-gradient-to-r from-[#0f766e] via-[#38bdf8] to-[#FF4081]"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-[#324a6d] dark:text-[#a8b2d1]">
              <span className="inline-flex items-center gap-1.5 font-mono tabular-nums">
                <Flame className="w-3.5 h-3.5 text-[#ea580c] dark:text-[#fb923c]" />
                <strong className="text-[#0a192f] dark:text-[#e6f1ff]">
                  {user.streakCount} {t.daysUnit}
                </strong>
                <span>{t.streakLabel}</span>
              </span>

              {(user.streakFreezes ?? 0) > 0 && (
                <span className="inline-flex items-center gap-1 text-[#0284c7] dark:text-[#38bdf8] font-medium">
                  <Shield className="w-3.5 h-3.5" />
                  <span>{t.streakFreezeReady(user.streakFreezes ?? 0)}</span>
                </span>
              )}

              <span className="inline-flex items-center gap-1.5 font-mono tabular-nums">
                <Sparkles className="w-3.5 h-3.5 text-[#7C5CBF] dark:text-[#c4b5fd]" />
                <strong className="text-[#0a192f] dark:text-[#e6f1ff]">
                  {t.levelXp(user.level, user.xp)}
                </strong>
              </span>

              <span className="inline-flex items-center gap-1.5 font-mono tabular-nums">
                <Coins className="w-3.5 h-3.5 text-[#b45309] dark:text-[#fbbf24]" />
                <strong className="text-[#0a192f] dark:text-[#e6f1ff]">{user.coins}</strong>
                <span>{t.coinsLabel}</span>
              </span>
            </div>
          </div>
        </section>

        {/* Right Column: Pure Distraction-Free Focus Timer (4 Cols) */}
        <section className="lg:col-span-4 rounded-3xl border border-[#c5d6ec] dark:border-[#233554] bg-white dark:bg-[#172a45] p-6 flex flex-col justify-between gap-5">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0284c7] dark:text-[#38bdf8]">
              <Timer className="w-4 h-4" />
              <span>{t.focusTimer}</span>
            </span>

            <div className="inline-flex items-center gap-1">
              {[5, 15, 25].map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => handleSelectPreset(m)}
                  className={`px-2.5 py-1 rounded-lg font-mono text-xs font-semibold transition-colors cursor-pointer ${
                    presetMinutes === m
                      ? 'bg-[#0284c7] dark:bg-[#64ffda] text-white dark:text-[#0a192f]'
                      : 'text-[#4a6285] dark:text-[#a8b2d1] hover:bg-[#e6f1ff] dark:hover:bg-[#0a192f]'
                  }`}
                >
                  {m}m
                </button>
              ))}
            </div>
          </div>

          <div className="py-5 px-4 rounded-2xl bg-[#f3f7fd] dark:bg-[#0a192f] flex flex-col items-center justify-center gap-4">
            <span className="font-mono text-5xl font-bold tabular-nums tracking-tight text-[#0a192f] dark:text-[#e6f1ff]">
              {minsDisplay}:{secsDisplay}
            </span>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setTimerRunning((r) => !r)}
                className="inline-flex items-center gap-2 min-h-[42px] px-5 py-2 rounded-xl bg-[#FF4081] hover:bg-[#E73370] text-white text-xs font-bold transition-colors cursor-pointer"
                aria-label={timerRunning ? t.pauseTimer : t.startTimer}
              >
                {timerRunning ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                <span>{timerRunning ? t.pauseTimer : t.startTimer}</span>
              </button>

              <button
                type="button"
                onClick={() => handleSelectPreset(presetMinutes)}
                className="p-2.5 min-h-[42px] rounded-xl border border-[#c5d6ec] dark:border-[#233554] bg-white dark:bg-[#172a45] text-[#0a192f] dark:text-[#e6f1ff] hover:border-[#64ffda] transition-colors cursor-pointer"
                aria-label={t.resetTimer}
              >
                <RotateCcw className="w-4 h-4" />
              </button>
            </div>
          </div>

          <button
            type="button"
            disabled={claimingFocus || focusQuestDone}
            onClick={handleCompleteFocusSprint}
            className={`w-full min-h-[42px] py-2.5 px-3 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
              focusQuestDone
                ? 'bg-[#e6f7f2] dark:bg-[#0a192f] text-[#0f766e] dark:text-[#64ffda] cursor-default'
                : 'bg-[#FF4081]/12 hover:bg-[#FF4081] text-[#D81B60] hover:text-white dark:text-[#FF8AB3]'
            }`}
          >
            {focusQuestDone
              ? t.focusDone
              : claimingFocus
                ? t.claimingReward
                : t.finishFocusSession}
          </button>
        </section>
      </div>

      {/* SECTION 2: Clean Study Materials List with Simple Folder Filter */}
      <section className="rounded-3xl border border-[#c5d6ec] dark:border-[#233554] bg-white dark:bg-[#172a45] p-5 sm:p-7">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="font-display text-lg sm:text-xl font-bold text-[#0a192f] dark:text-[#e6f1ff]">
              {t.recentMaterials}
            </h2>

            {folders.length > 0 && (
              <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
                <button
                  type="button"
                  onClick={() => setSelectedFolderId('ALL')}
                  className={`px-3 py-1 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                    selectedFolderId === 'ALL'
                      ? 'bg-[#e6f1ff] dark:bg-[#0a192f] text-[#0a192f] dark:text-[#64ffda]'
                      : 'text-[#4a6285] dark:text-[#a8b2d1] hover:text-[#0a192f] dark:hover:text-[#e6f1ff]'
                  }`}
                >
                  {t.allFoldersFilter}
                </button>
                {folders.slice(0, 5).map((folder) => (
                  <button
                    key={folder.id}
                    type="button"
                    onClick={() => setSelectedFolderId(folder.id)}
                    className={`px-3 py-1 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                      selectedFolderId === folder.id
                        ? 'bg-[#e6f1ff] dark:bg-[#0a192f] text-[#0a192f] dark:text-[#64ffda]'
                        : 'text-[#4a6285] dark:text-[#a8b2d1] hover:text-[#0a192f] dark:hover:text-[#e6f1ff]'
                    }`}
                  >
                    {folder.name}
                  </button>
                ))}
              </div>
            )}
          </div>

          <Link
            to="/drive"
            className="inline-flex items-center gap-1 text-xs font-semibold text-[#0f766e] dark:text-[#64ffda] hover:underline whitespace-nowrap shrink-0"
          >
            <span>{t.allFiles(files.length)}</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>

        {visibleFiles.length === 0 ? (
          <div className="py-12 text-center space-y-2.5">
            <p className="text-sm font-semibold text-[#0a192f] dark:text-[#e6f1ff]">{t.noFiles}</p>
            <p className="text-xs text-[#4a6285] dark:text-[#a8b2d1] max-w-md mx-auto">
              {t.noFilesHint}
            </p>
            <button
              type="button"
              onClick={() => setUploadModalOpen(true)}
              className="mt-2 inline-flex items-center gap-2 min-h-[42px] px-5 py-2.5 rounded-xl bg-[#FF4081] hover:bg-[#E73370] text-white text-xs font-bold cursor-pointer"
            >
              <UploadCloud className="w-4 h-4" />
              <span>{t.uploadFirst}</span>
            </button>
          </div>
        ) : (
          <div className="divide-y divide-[#e2ecfa] dark:divide-[#233554]">
            {visibleFiles.map((file) => (
              <div
                key={file.id}
                className="py-3.5 first:pt-1 last:pb-1 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="flex items-start gap-3.5 min-w-0">
                  <div
                    className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 font-mono text-[11px] font-bold ${getTypeAccent(
                      file.fileType
                    )}`}
                  >
                    {file.fileType.slice(0, 4)}
                  </div>

                  <div className="min-w-0">
                    <Link
                      to={`/viewer/${file.id}`}
                      className="text-sm sm:text-base font-semibold text-[#0a192f] dark:text-[#e6f1ff] hover:text-[#FF4081] dark:hover:text-[#64ffda] transition-colors block truncate"
                    >
                      {file.title}
                    </Link>

                    <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#4a6285] dark:text-[#a8b2d1]">
                      <span>{file.folderName || t.noFolder}</span>
                      <span aria-hidden="true">·</span>
                      <span>{formatRelativeDate(file.updatedAt, language)}</span>
                      <span aria-hidden="true">·</span>
                      <StatusLabel status={file.status} language={language} />
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0 w-full sm:w-auto">
                  <Link
                    to={`/viewer/${file.id}`}
                    className="flex-1 sm:flex-initial inline-flex items-center justify-center min-h-[38px] px-4 py-1.5 rounded-xl bg-[#f3f7fd] dark:bg-[#0a192f] border border-[#c5d6ec] dark:border-[#2e4a72] text-xs font-semibold text-[#0a192f] dark:text-[#e6f1ff] hover:border-[#64ffda] transition-colors whitespace-nowrap"
                  >
                    {t.openBtn}
                  </Link>

                  {file.status !== 'COMPLETED' && (
                    <button
                      type="button"
                      disabled={completingId === file.id}
                      onClick={() => handleMarkCompleted(file)}
                      className="flex-1 sm:flex-initial inline-flex items-center justify-center min-h-[38px] px-3.5 py-1.5 rounded-xl border border-[#FF4081]/35 bg-[#FF4081]/10 hover:bg-[#FF4081] disabled:opacity-60 text-[#D81B60] dark:text-[#FF8AB3] hover:text-white text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
                    >
                      {completingId === file.id ? '...' : t.completeBtn}
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* SECTION 3: 3 Minimal Shortcut Links */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Link
          to="/integrations/lms"
          className="rounded-2xl border border-[#c5d6ec] dark:border-[#233554] bg-white dark:bg-[#172a45] p-4 hover:border-[#0284c7] dark:hover:border-[#38bdf8] transition-colors flex items-center gap-3.5"
        >
          <span className="w-10 h-10 rounded-xl bg-[#0284c7]/12 text-[#0284c7] dark:text-[#38bdf8] flex items-center justify-center shrink-0">
            <GraduationCap className="w-5 h-5" />
          </span>
          <div className="min-w-0">
            <p className="font-display text-sm font-bold text-[#0a192f] dark:text-[#e6f1ff]">
              {t.shortcutLmsTitle}
            </p>
            <p className="text-xs text-[#4a6285] dark:text-[#a8b2d1] mt-0.5 truncate">
              {t.shortcutLmsDesc}
            </p>
          </div>
        </Link>

        <Link
          to="/arena"
          className="rounded-2xl border border-[#c5d6ec] dark:border-[#233554] bg-white dark:bg-[#172a45] p-4 hover:border-[#0f766e] dark:hover:border-[#64ffda] transition-colors flex items-center gap-3.5"
        >
          <span className="w-10 h-10 rounded-xl bg-[#0f766e]/12 dark:bg-[#64ffda]/15 text-[#0f766e] dark:text-[#64ffda] flex items-center justify-center shrink-0">
            <HelpCircle className="w-5 h-5" />
          </span>
          <div className="min-w-0">
            <p className="font-display text-sm font-bold text-[#0a192f] dark:text-[#e6f1ff]">
              {t.shortcutQuizTitle}
            </p>
            <p className="text-xs text-[#4a6285] dark:text-[#a8b2d1] mt-0.5 truncate">
              {t.shortcutQuizDesc}
            </p>
          </div>
        </Link>

        <button
          type="button"
          onClick={() => setMissionDrawerOpen(true)}
          className="text-left rounded-2xl border border-[#c5d6ec] dark:border-[#233554] bg-white dark:bg-[#172a45] p-4 hover:border-[#FF4081] transition-colors flex items-center gap-3.5 cursor-pointer"
        >
          <span className="w-10 h-10 rounded-xl bg-[#FF4081]/12 text-[#D81B60] dark:text-[#FF8AB3] flex items-center justify-center shrink-0">
            <Sparkles className="w-5 h-5" />
          </span>
          <div className="min-w-0">
            <p className="font-display text-sm font-bold text-[#0a192f] dark:text-[#e6f1ff]">
              {t.shortcutMissionsTitle}
            </p>
            <p className="text-xs text-[#4a6285] dark:text-[#a8b2d1] mt-0.5 truncate">
              {t.shortcutMissionsDesc(questsDoneCount, quests.length)}
            </p>
          </div>
        </button>
      </section>
    </div>
  );
}
