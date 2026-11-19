import React, { useState, useEffect, useMemo } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  Flame,
  Coins,
  CheckCircle2,
  Circle,
  Clock,
  Folder,
  ArrowRight,
  UploadCloud,
  BookOpen,
  Target,
  Play,
  Pause,
  RotateCcw,
  Timer,
  Sparkles,
  Cloud,
  Compass,
  Headphones,
} from 'lucide-react';
import { motion } from 'motion/react';
import { formatRelativeDate } from '../lib/api';
import { useApp } from '../context/AppContext';
import { FrogyMood, StudyFile } from '../types';
import { FrogyMascot } from '../components/FrogyMascot';

const FROGY_TIPS = [
  'Coba teknik Fokus Sprint 15 menit bersama maskotmu untuk menuntaskan 1 sub-bab materi tanpa distraksi.',
  'Menulis ringkasan dengan kata-katamu sendiri di Mode Viewer membantu ingatan bertahan jauh lebih lama.',
  'Buka menu Misi di navbar atas untuk mengklaim bonus kehadiran harian dan melihat daftar misi berhadiah XP & Koin!',
  'Koin hasil belajarmu bisa ditukar berbagai maskot hewan lucu, topi wisuda, dan latar taman sakura di Frogy Shop.',
];

const FOLDER_TINTS = [
  { bg: 'bg-white dark:bg-[#172a45]', border: 'border-[#c5d6ec] dark:border-[#233554]', accent: '#64ffda' },
  { bg: 'bg-white dark:bg-[#172a45]', border: 'border-[#c5d6ec] dark:border-[#233554]', accent: '#38bdf8' },
  { bg: 'bg-white dark:bg-[#172a45]', border: 'border-[#c5d6ec] dark:border-[#233554]', accent: '#FF4081' },
  { bg: 'bg-white dark:bg-[#172a45]', border: 'border-[#c5d6ec] dark:border-[#233554]', accent: '#fbbf24' },
];

function getTypeAccent(fileType: string) {
  switch (fileType) {
    case 'PDF':
      return 'bg-[#FF4081]/14 text-[#D81B60] dark:bg-[#FF4081]/22 dark:text-[#FF8AB3]';
    case 'MD':
    case 'TXT':
      return 'bg-[#0284c7]/14 text-[#0369a1] dark:bg-[#38bdf8]/20 dark:text-[#7dd3fc]';
    case 'DOCX':
      return 'bg-[#4F66D0]/14 text-[#3B4FA8] dark:bg-[#60a5fa]/20 dark:text-[#93c5fd]';
    case 'PPTX':
      return 'bg-[#d97706]/16 text-[#b45309] dark:bg-[#fbbf24]/20 dark:text-[#fcd34d]';
    default:
      return 'bg-[#7C5CBF]/14 text-[#5F419B] dark:bg-[#a78bfa]/20 dark:text-[#ddd6fe]';
  }
}

function StatusLabel({ status }: { status: StudyFile['status'] }) {
  if (status === 'COMPLETED') {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-medium text-[#0f766e] dark:text-[#64ffda]">
        <CheckCircle2 className="w-3.5 h-3.5" />
        <span>Selesai</span>
      </span>
    );
  }
  if (status === 'IN_PROGRESS') {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-medium text-[#b45309] dark:text-[#fbbf24]">
        <Clock className="w-3.5 h-3.5" />
        <span>Diproses</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 text-xs font-medium text-[#4a6285] dark:text-[#8892b0]">
      <Circle className="w-3.5 h-3.5" />
      <span>Belum dibaca</span>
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
    setAuthModalOpen,
    setUploadModalOpen,
    setMissionDrawerOpen,
    showToast,
    toggleFileComplete,
    triggerMission,
  } = useApp();

  const [completingId, setCompletingId] = useState<string | null>(null);
  const [tipIndex, setTipIndex] = useState<number | null>(null);
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  // Focus Sprint Timer state (defaults to 15 min, supports 5/15/25 min)
  const [presetMinutes, setPresetMinutes] = useState(15);
  const [secondsLeft, setSecondsLeft] = useState(15 * 60);
  const [timerRunning, setTimerRunning] = useState(false);
  const [claimingFocus, setClaimingFocus] = useState(false);

  // Auto-start focus timer if routed from Mission Drawer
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

  const handleSelectPreset = (mins: number) => {
    setTimerRunning(false);
    setPresetMinutes(mins);
    setSecondsLeft(mins * 60);
  };

  const handleCompleteFocusSprint = async () => {
    setClaimingFocus(true);
    try {
      await triggerMission('focus_sprint');
      setTimerRunning(false);
      setSecondsLeft(presetMinutes * 60);
    } catch (err: any) {
      showToast('Sesi fokus sudah diklaim hari ini', err.message, 'sage');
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
      showToast('Gagal memperbarui status', err.message, 'error');
    } finally {
      setCompletingId(null);
    }
  };

  const derived = useMemo(() => {
    const mainGoalQuest = quests.find((q) => q.questKey === 'complete_file');
    const targetToday = mainGoalQuest?.targetCount ?? 2;
    const completedToday = mainGoalQuest?.currentCount ?? 0;
    const goalPercent = Math.min(100, Math.round((completedToday / targetToday) * 100));

    const completedFiles = files.filter((f) => f.status === 'COMPLETED').length;
    const inProgressFiles = files.filter((f) => f.status === 'IN_PROGRESS').length;
    const recentFiles = files.slice(0, 6);

    const todayStr = new Date().toISOString().slice(0, 10);
    let frogyMood: FrogyMood = 'happy';
    let frogyMessage = 'Yuk lanjutkan 1 materi hari ini agar streak belajarmu terus menyala!';
    if (goalPercent >= 100) {
      frogyMood = 'celebrating';
      frogyMessage = 'Luar biasa! Target belajar hari ini sudah tuntas. Maskotmu bangga padamu!';
    } else if (user && user.lastActiveDate !== todayStr && user.streakCount > 0) {
      frogyMood = 'reminder';
      frogyMessage = `Streak ${user.streakCount} harimu menunggu! Selesaikan 1 materi hari ini agar tidak padam.`;
    } else if (inProgressFiles > 0) {
      frogyMood = 'studying';
      frogyMessage = 'Kamu punya materi yang sedang dipelajari. Buka Mode Viewer atau selesaikan sekarang!';
    }

    return {
      dailyGoal: { completedToday, targetToday, percent: goalPercent },
      stats: {
        totalFiles: files.length,
        completedFiles,
        inProgressFiles,
        totalFolders: folders.length,
      },
      recentFiles,
      frogyMood,
      frogyMessage,
    };
  }, [quests, files, folders, user]);

  if (loadingUser || !user) {
    return (
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 animate-pulse">
        <div className="lg:col-span-8 h-72 rounded-3xl bg-[#d6e4f7] dark:bg-[#172a45]" />
        <div className="lg:col-span-4 h-72 rounded-3xl bg-[#d6e4f7] dark:bg-[#172a45]" />
        <div className="lg:col-span-12 h-36 rounded-3xl bg-[#d6e4f7] dark:bg-[#172a45]" />
      </div>
    );
  }

  const { dailyGoal, stats, recentFiles, frogyMood, frogyMessage } = derived;
  const nextStudyFile = recentFiles.find((f) => f.status !== 'COMPLETED') || recentFiles[0];
  const xpPercent = Math.min(100, Math.round((user.xpInCurrentLevel / user.xpForNextLevel) * 100));
  const focusQuestDone = quests.find((q) => q.questKey === 'focus_sprint')?.isCompleted;

  const minsDisplay = String(Math.floor(secondsLeft / 60)).padStart(2, '0');
  const secsDisplay = String(secondsLeft % 60).padStart(2, '0');

  return (
    <div className="space-y-6">
      {/* Subtle Non-Blocking Firebase Sync Prompt when in Preview Mode */}
      {!isFirebaseMode && (
        <div className="rounded-2xl border border-[#b9cde8] dark:border-[#233554] bg-white dark:bg-[#172a45] px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-xs sm:text-sm text-[#0a192f] dark:text-[#e6f1ff]">
            <Cloud className="w-4 h-4 text-[#0f766e] dark:text-[#64ffda] shrink-0" />
            <span>
              Masuk dengan Google agar seluruh materi, catatan, XP, dan koin tersimpan permanen di Cloud Firestore.
            </span>
          </div>
          <button
            type="button"
            onClick={() => setAuthModalOpen(true)}
            className="px-3.5 py-1.5 rounded-xl bg-[#0f766e] dark:bg-[#64ffda] text-white dark:text-[#0a192f] hover:opacity-90 text-xs font-semibold whitespace-nowrap self-start sm:self-center cursor-pointer"
          >
            Hubungkan Google Firebase
          </button>
        </div>
      )}

      {/* Row 1: Cool Slate Study Hero + Interactive Focus Sprint Desk */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* Dominant Hero */}
        <section className="lg:col-span-8 relative overflow-hidden rounded-3xl border border-[#b9cde8] dark:border-[#233554] bg-gradient-to-br from-white via-[#eef5ff] to-[#e6f1ff] dark:from-[#172a45] dark:via-[#14253e] dark:to-[#0f1f36] p-4 sm:p-7 flex flex-col justify-between">
          <svg
            aria-hidden="true"
            className="pointer-events-none absolute -right-12 -top-12 w-64 h-64 opacity-25 dark:opacity-20"
            viewBox="0 0 200 200"
            fill="none"
          >
            <circle cx="100" cy="100" r="88" stroke="#64ffda" strokeWidth="1.5" strokeDasharray="6 6" />
            <circle cx="100" cy="100" r="58" stroke="#FF4081" strokeWidth="1.5" />
          </svg>

          <div className="relative flex flex-col sm:flex-row sm:items-center gap-6">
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
                  setTipIndex((prev) => (prev === null ? 0 : (prev + 1) % FROGY_TIPS.length))
                }
              />
            </div>

            <div className="flex-1 min-w-0">
              <p className="text-xs font-semibold text-[#0f766e] dark:text-[#64ffda]">
                Meja Belajar {user.name.split(' ')[0]} · Level {user.level} Pelajar
              </p>
              <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#0a192f] dark:text-[#e6f1ff] mt-1 leading-tight">
                {timerRunning
                  ? 'Mode Fokus Aktif — Maskotmu ikut belajar!'
                  : frogyMood === 'celebrating'
                    ? 'Semua target harian tuntas!'
                    : 'Ayo lanjutkan progres belajarmu'}
              </h1>
              <p className="text-sm text-[#324a6d] dark:text-[#a8b2d1] mt-2 leading-relaxed max-w-xl">
                {tipIndex !== null ? FROGY_TIPS[tipIndex] : frogyMessage}
              </p>

              <div className="mt-4 sm:mt-5 grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2.5 sm:gap-3">
                {nextStudyFile ? (
                  <button
                    type="button"
                    onClick={() => navigate(`/viewer/${nextStudyFile.id}`)}
                    className="col-span-2 sm:col-span-1 inline-flex items-center justify-center gap-2 min-h-[42px] px-4 py-2.5 rounded-xl bg-[#FF4081] hover:bg-[#E73370] text-white text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <BookOpen className="w-4 h-4" />
                    <span>Lanjutkan Baca</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setUploadModalOpen(true)}
                    className="col-span-2 sm:col-span-1 inline-flex items-center justify-center gap-2 min-h-[42px] px-4 py-2.5 rounded-xl bg-[#FF4081] hover:bg-[#E73370] text-white text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <UploadCloud className="w-4 h-4" />
                    <span>Unggah Materi</span>
                  </button>
                )}

                <Link
                  to="/lobby"
                  className="inline-flex items-center justify-center gap-1.5 min-h-[42px] px-3 sm:px-4 py-2.5 rounded-xl border border-[#2e4a72] bg-white dark:bg-[#0a192f] text-xs sm:text-sm font-semibold text-[#0a192f] dark:text-[#64ffda] hover:border-[#64ffda] transition-colors whitespace-nowrap shrink-0"
                >
                  <Compass className="w-4 h-4 text-[#0284c7] dark:text-[#38bdf8] shrink-0" />
                  <span>Focus Town</span>
                  <Headphones className="hidden sm:inline w-3.5 h-3.5 opacity-80" />
                </Link>

                <button
                  type="button"
                  onClick={() => setMissionDrawerOpen(true)}
                  className="inline-flex items-center justify-center gap-1.5 min-h-[42px] px-3 sm:px-4 py-2.5 rounded-xl border border-[#c5d6ec] dark:border-[#233554] bg-white dark:bg-[#0a192f] text-xs sm:text-sm font-semibold text-[#0a192f] dark:text-[#e6f1ff] hover:border-[#FF4081] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Target className="w-4 h-4 text-[#FF4081] shrink-0" />
                  <span>
                    Misi ({quests.filter((q) => q.isCompleted).length}/{quests.length})
                  </span>
                </button>
              </div>
            </div>
          </div>

          {/* Daily Goal Bar */}
          <div className="relative mt-6 pt-5 border-t border-[#c5d6ec] dark:border-[#233554]">
            <div className="flex items-center justify-between gap-2 text-xs sm:text-sm mb-2.5">
              <span className="font-semibold text-[#0a192f] dark:text-[#e6f1ff]">
                Target Belajar Harian
              </span>
              <span className="font-mono text-xs tabular-nums text-[#324a6d] dark:text-[#a8b2d1]">
                {dailyGoal.completedToday} / {dailyGoal.targetToday} materi tuntas ({dailyGoal.percent}%)
              </span>
            </div>
            <div className="h-3 w-full rounded-full bg-[#dce8f8] dark:bg-[#0a192f] border border-[#c5d6ec] dark:border-[#233554] overflow-hidden p-0.5">
              <motion.div
                initial={{ width: 0 }}
                animate={{ width: `${dailyGoal.percent}%` }}
                transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
                className="h-full rounded-full bg-gradient-to-r from-[#64ffda] via-[#38bdf8] to-[#FF4081]"
              />
            </div>
          </div>
        </section>

        {/* Right Column: Live Focus Sprint Timer + Wallet Metrics */}
        <section className="lg:col-span-4 rounded-3xl border border-[#c5d6ec] dark:border-[#233554] bg-white dark:bg-[#172a45] p-4 sm:p-6 flex flex-col justify-between gap-4 sm:gap-5">
          <div>
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0284c7] dark:text-[#38bdf8]">
                <Timer className="w-4 h-4" />
                <span>Timer Fokus</span>
              </span>
              <div className="inline-flex items-center gap-1">
                {[5, 15, 25].map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => handleSelectPreset(m)}
                    className={`px-2 py-0.5 rounded-md font-mono text-[11px] font-semibold transition-colors cursor-pointer ${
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

            <div className="mt-3 flex items-center justify-between gap-3 p-3.5 rounded-2xl bg-[#edf4fc] dark:bg-[#0a192f] border border-[#c5d6ec] dark:border-[#233554]">
              <span className="font-mono text-3xl font-bold tabular-nums text-[#0a192f] dark:text-[#e6f1ff]">
                {minsDisplay}:{secsDisplay}
              </span>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setTimerRunning((r) => !r)}
                  className="p-2.5 rounded-xl bg-[#FF4081] hover:bg-[#E73370] text-white transition-colors cursor-pointer"
                  aria-label={timerRunning ? 'Jeda timer' : 'Mulai timer'}
                >
                  {timerRunning ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                </button>
                <button
                  type="button"
                  onClick={() => handleSelectPreset(presetMinutes)}
                  className="p-2.5 rounded-xl border border-[#c5d6ec] dark:border-[#233554] bg-white dark:bg-[#172a45] text-[#0a192f] dark:text-[#e6f1ff] hover:border-[#64ffda] transition-colors cursor-pointer"
                  aria-label="Reset timer"
                >
                  <RotateCcw className="w-4 h-4" />
                </button>
              </div>
            </div>

            <button
              type="button"
              disabled={claimingFocus || focusQuestDone}
              onClick={handleCompleteFocusSprint}
              className={`mt-2.5 w-full py-2 px-3 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                focusQuestDone
                  ? 'bg-[#e6f1ff] dark:bg-[#0a192f] text-[#0f766e] dark:text-[#64ffda] border border-[#64ffda]/30 cursor-default'
                  : 'bg-[#FF4081]/14 hover:bg-[#FF4081] text-[#D81B60] hover:text-white dark:text-[#FF8AB3]'
              }`}
            >
              {focusQuestDone
                ? 'Sesi Fokus Hari Ini Tuntas ✓'
                : claimingFocus
                  ? 'Mengklaim hadiah...'
                  : 'Selesaikan Sesi Fokus (+55 XP · +25 Koin)'}
            </button>
          </div>

          {/* Wallet & XP Summary */}
          <div className="pt-4 border-t border-[#dbe7f7] dark:border-[#233554] space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div className="p-3 rounded-2xl bg-[#edf4fc] dark:bg-[#0a192f] border border-[#c5d6ec] dark:border-[#233554]">
                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#ea580c] dark:text-[#fb923c]">
                  <Flame className="w-3.5 h-3.5" />
                  <span>Streak</span>
                </span>
                <p className="font-mono text-xl font-bold tabular-nums text-[#0a192f] dark:text-[#e6f1ff] mt-0.5">
                  {user.streakCount} hari
                </p>
              </div>

              <div className="p-3 rounded-2xl bg-[#edf4fc] dark:bg-[#0a192f] border border-[#c5d6ec] dark:border-[#233554]">
                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#b45309] dark:text-[#fbbf24]">
                  <Coins className="w-3.5 h-3.5" />
                  <span>Koin</span>
                </span>
                <p className="font-mono text-xl font-bold tabular-nums text-[#0a192f] dark:text-[#e6f1ff] mt-0.5">
                  {user.coins}
                </p>
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between text-xs mb-1">
                <span className="font-semibold text-[#7C5CBF] dark:text-[#c4b5fd]">
                  Level {user.level} · {user.xp} XP
                </span>
                <span className="font-mono tabular-nums text-[#4a6285] dark:text-[#a8b2d1]">
                  {user.xpInCurrentLevel}/{user.xpForNextLevel}
                </span>
              </div>
              <div className="h-2 rounded-full bg-[#dbe7f7] dark:bg-[#0a192f] overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-[#38bdf8] via-[#64ffda] to-[#FF4081] transition-all duration-300"
                  style={{ width: `${xpPercent}%` }}
                />
              </div>
            </div>
          </div>
        </section>
      </div>

      {/* Row 2: Subject Folders Bookshelf */}
      <section>
        <div className="flex items-center justify-between mb-3">
          <h2 className="font-display text-lg font-bold text-[#0a192f] dark:text-[#e6f1ff]">
            Rak Folder Mata Kuliah
          </h2>
          <Link
            to="/drive"
            className="inline-flex items-center gap-1 text-xs font-semibold text-[#0284c7] dark:text-[#64ffda] hover:underline"
          >
            <span>Buka Study Drive</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {folders.map((folder, idx) => {
            const tint = FOLDER_TINTS[idx % FOLDER_TINTS.length];
            const pct =
              folder.fileCount > 0
                ? Math.round((folder.completedCount / folder.fileCount) * 100)
                : 0;
            return (
              <Link
                key={folder.id}
                to={`/drive?folder=${folder.id}`}
                className={`group rounded-2xl border ${tint.border} ${tint.bg} p-4 transition-transform hover:-translate-y-0.5 hover:border-[#64ffda]`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className="w-9 h-9 rounded-xl flex items-center justify-center text-[#0a192f] shrink-0 font-bold"
                    style={{ backgroundColor: folder.color || tint.accent }}
                  >
                    <Folder className="w-4 h-4 text-white" />
                  </span>
                  <span className="font-mono text-xs font-semibold tabular-nums text-[#4a6285] dark:text-[#a8b2d1]">
                    {folder.completedCount}/{folder.fileCount} tuntas
                  </span>
                </div>
                <p className="mt-3 font-display text-sm font-bold text-[#0a192f] dark:text-[#e6f1ff] truncate">
                  {folder.name}
                </p>
                <div className="mt-2.5 h-1.5 rounded-full bg-[#dce8f8] dark:bg-[#0a192f] overflow-hidden">
                  <div
                    className="h-full rounded-full"
                    style={{ width: `${pct}%`, backgroundColor: folder.color || tint.accent }}
                  />
                </div>
              </Link>
            );
          })}
        </div>
      </section>

      {/* Row 3: Recent Materials + Quick Mission Preview */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <section className="lg:col-span-7 rounded-3xl border border-[#c5d6ec] dark:border-[#233554] bg-white dark:bg-[#172a45] p-4 sm:p-6">
          <div className="flex items-center justify-between gap-4 mb-4">
            <h2 className="font-display text-lg font-bold text-[#0a192f] dark:text-[#e6f1ff]">
              Materi Belajar Terbaru
            </h2>
            <Link
              to="/drive"
              className="text-xs font-semibold text-[#0f766e] dark:text-[#64ffda] hover:underline whitespace-nowrap"
            >
              Semua File ({stats.totalFiles})
            </Link>
          </div>

          {recentFiles.length === 0 ? (
            <div className="py-10 text-center">
              <p className="text-sm text-[#4a6285] dark:text-[#a8b2d1]">
                Belum ada file materi di akun ini.
              </p>
              <button
                type="button"
                onClick={() => setUploadModalOpen(true)}
                className="mt-3 px-4 py-2.5 rounded-xl bg-[#FF4081] text-white text-xs font-semibold cursor-pointer"
              >
                Unggah Materi Pertama
              </button>
            </div>
          ) : (
            <div className="divide-y divide-[#dbe7f7] dark:divide-[#233554]">
              {recentFiles.map((file) => (
                <div
                  key={file.id}
                  className="py-3.5 first:pt-1 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="flex items-start gap-3 min-w-0">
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
                        className="text-sm font-semibold text-[#0a192f] dark:text-[#e6f1ff] hover:text-[#FF4081] dark:hover:text-[#64ffda] transition-colors block truncate"
                      >
                        {file.title}
                      </Link>
                      <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#4a6285] dark:text-[#8892b0]">
                        <span>{file.folderName || 'Tanpa Folder'}</span>
                        <span aria-hidden="true">·</span>
                        <span>{formatRelativeDate(file.updatedAt)}</span>
                        <span aria-hidden="true">·</span>
                        <StatusLabel status={file.status} />
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0 w-full sm:w-auto">
                    <Link
                      to={`/viewer/${file.id}`}
                      className="flex-1 sm:flex-initial inline-flex items-center justify-center min-h-[38px] px-3.5 py-1.5 rounded-xl border border-[#c5d6ec] dark:border-[#2e4a72] text-xs font-semibold text-[#0a192f] dark:text-[#e6f1ff] hover:border-[#64ffda] transition-colors whitespace-nowrap"
                    >
                      Buka
                    </Link>
                    {file.status !== 'COMPLETED' && (
                      <button
                        type="button"
                        disabled={completingId === file.id}
                        onClick={() => handleMarkCompleted(file)}
                        className="flex-1 sm:flex-initial inline-flex items-center justify-center min-h-[38px] px-3.5 py-1.5 rounded-xl bg-[#FF4081] hover:bg-[#E73370] disabled:opacity-60 text-white text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
                      >
                        {completingId === file.id ? '...' : 'Selesai +50 XP'}
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Active Missions Snapshot Card */}
        <section className="lg:col-span-5 rounded-3xl border border-[#c5d6ec] dark:border-[#233554] bg-white dark:bg-[#172a45] p-4 sm:p-6">
          <div className="flex items-center justify-between gap-3 mb-4">
            <h2 className="font-display text-lg font-bold text-[#0a192f] dark:text-[#e6f1ff]">
              Misi Hari Ini
            </h2>
            <button
              type="button"
              onClick={() => setMissionDrawerOpen(true)}
              className="text-xs font-semibold text-[#FF4081] hover:underline cursor-pointer whitespace-nowrap"
            >
              Lihat Semua ({quests.length})
            </button>
          </div>

          <div className="space-y-3">
            {quests.slice(0, 4).map((quest) => {
              const pct = Math.min(100, Math.round((quest.currentCount / quest.targetCount) * 100));
              return (
                <div
                  key={quest.id}
                  className={`p-3.5 rounded-2xl border ${
                    quest.isCompleted
                      ? 'border-[#64ffda]/35 bg-[#e6f7f2] dark:bg-[#0f293c]'
                      : 'border-[#dbe7f7] dark:border-[#233554] bg-[#edf4fc] dark:bg-[#0a192f]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2 min-w-0">
                      {quest.isCompleted ? (
                        <CheckCircle2 className="w-4 h-4 text-[#0f766e] dark:text-[#64ffda] shrink-0 mt-0.5" />
                      ) : (
                        <Sparkles className="w-4 h-4 text-[#FF4081] shrink-0 mt-0.5" />
                      )}
                      <div className="min-w-0">
                        <p
                          className={`text-xs font-semibold ${
                            quest.isCompleted
                              ? 'line-through text-[#4a6285] dark:text-[#8892b0]'
                              : 'text-[#0a192f] dark:text-[#e6f1ff]'
                          }`}
                        >
                          {quest.title}
                        </p>
                        <p className="text-[11px] font-mono tabular-nums text-[#4a6285] dark:text-[#a8b2d1] mt-0.5">
                          +{quest.xpReward} XP · +{quest.coinReward} Koin
                        </p>
                      </div>
                    </div>
                    <span className="font-mono text-xs font-bold tabular-nums text-[#324a6d] dark:text-[#a8b2d1] shrink-0">
                      {quest.currentCount}/{quest.targetCount}
                    </span>
                  </div>

                  <div className="mt-2 h-1.5 rounded-full bg-white dark:bg-[#172a45] overflow-hidden">
                    <div
                      className={`h-full rounded-full ${
                        quest.isCompleted ? 'bg-[#0f766e] dark:bg-[#64ffda]' : 'bg-[#FF4081]'
                      }`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => setMissionDrawerOpen(true)}
            className="mt-4 w-full py-2.5 px-4 rounded-xl bg-[#FF4081]/14 dark:bg-[#0a192f] border border-[#FF4081]/30 hover:bg-[#FF4081] text-[#D81B60] hover:text-white dark:text-[#FF8AB3] text-xs font-semibold transition-colors cursor-pointer"
          >
            Buka Daftar Misi Lengkap & Klaim Hadiah
          </button>
        </section>
      </div>
    </div>
  );
}
