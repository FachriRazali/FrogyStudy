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
} from 'lucide-react';
import { motion } from 'motion/react';
import { formatRelativeDate } from '../lib/api';
import { useApp } from '../context/AppContext';
import { FrogyMood, StudyFile } from '../types';
import { FrogyMascot } from '../components/FrogyMascot';

const FROGY_TIPS = [
  'Coba teknik Fokus Sprint 15 menit bersama Frogy untuk menuntaskan 1 sub-bab materi tanpa distraksi.',
  'Menulis ringkasan dengan kata-katamu sendiri di Mode Viewer membantu ingatan bertahan jauh lebih lama.',
  'Buka menu Misi di navbar atas untuk mengklaim bonus kehadiran harian dan melihat daftar misi berhadiah XP & Koin!',
  'Koin hasil belajarmu bisa ditukar topi wisuda, kacamata bintang, dan latar taman sakura di Frogy Shop.',
];

const FOLDER_TINTS = [
  { bg: 'bg-[#EDF4EE] dark:bg-[#222B23]', border: 'border-[#839174]/35', accent: '#3E7B58' },
  { bg: 'bg-[#EDF6F8] dark:bg-[#1E2A2D]', border: 'border-[#2B8A9E]/35', accent: '#2B8A9E' },
  { bg: 'bg-[#FFF0F5] dark:bg-[#2E1F25]', border: 'border-[#FF4081]/30', accent: '#FF4081' },
  { bg: 'bg-[#FEF6E8] dark:bg-[#2D261C]', border: 'border-[#E59524]/35', accent: '#E59524' },
];

function getTypeAccent(fileType: string) {
  switch (fileType) {
    case 'PDF':
      return 'bg-[#FF4081]/14 text-[#D81B60] dark:bg-[#FF4081]/22 dark:text-[#FF8AB3]';
    case 'MD':
    case 'TXT':
      return 'bg-[#2B8A9E]/14 text-[#206B7B] dark:bg-[#2B8A9E]/24 dark:text-[#7CD0E2]';
    case 'DOCX':
      return 'bg-[#4F66D0]/14 text-[#3B4FA8] dark:bg-[#4F66D0]/24 dark:text-[#9CB0FF]';
    case 'PPTX':
      return 'bg-[#E59524]/16 text-[#B46E0D] dark:bg-[#E59524]/24 dark:text-[#F6C06B]';
    default:
      return 'bg-[#7C5CBF]/14 text-[#5F419B] dark:bg-[#7C5CBF]/24 dark:text-[#B9A4EB]';
  }
}

function StatusLabel({ status }: { status: StudyFile['status'] }) {
  if (status === 'COMPLETED') {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-medium text-[#3E7B58] dark:text-[#86CFA4]">
        <CheckCircle2 className="w-3.5 h-3.5" />
        <span>Selesai</span>
      </span>
    );
  }
  if (status === 'IN_PROGRESS') {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-medium text-[#C57712] dark:text-[#F6C06B]">
        <Clock className="w-3.5 h-3.5" />
        <span>Diproses</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 text-xs font-medium text-[#7B746B] dark:text-[#9E968C]">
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
      frogyMessage = 'Luar biasa! Target belajar hari ini sudah tuntas. Frogy bangga padamu!';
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
        <div className="lg:col-span-8 h-72 rounded-3xl bg-[#EAE6DE] dark:bg-[#26221F]" />
        <div className="lg:col-span-4 h-72 rounded-3xl bg-[#EAE6DE] dark:bg-[#26221F]" />
        <div className="lg:col-span-12 h-36 rounded-3xl bg-[#EAE6DE] dark:bg-[#26221F]" />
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
        <div className="rounded-2xl border border-[#839174]/35 bg-[#EEF4EE]/90 dark:bg-[#222B23] px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-xs sm:text-sm text-[#2E3B25] dark:text-[#DCE6D1]">
            <Cloud className="w-4 h-4 text-[#3E7B58] dark:text-[#86CFA4] shrink-0" />
            <span>
              Masuk dengan Google agar seluruh materi, catatan, XP, dan koin tersimpan permanen di Cloud Firestore.
            </span>
          </div>
          <button
            type="button"
            onClick={() => setAuthModalOpen(true)}
            className="px-3.5 py-1.5 rounded-xl bg-[#3E7B58] hover:bg-[#316346] text-white text-xs font-semibold whitespace-nowrap self-start sm:self-center cursor-pointer"
          >
            Hubungkan Google Firebase
          </button>
        </div>
      )}

      {/* Row 1: Niche Pond Sanctuary Hero + Interactive Focus Sprint Desk */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* Dominant Hero: Illustrated Botanical Pond Stage */}
        <section className="lg:col-span-8 relative overflow-hidden rounded-3xl border border-[#839174]/30 dark:border-[#839174]/35 bg-gradient-to-br from-[#EEF4EE] via-white to-[#FFF2F6] dark:from-[#212A22] dark:via-[#23201D] dark:to-[#2D1F25] p-6 sm:p-8 flex flex-col justify-between">
          {/* Subtle decorative pond rings */}
          <svg
            aria-hidden="true"
            className="pointer-events-none absolute -right-12 -top-12 w-64 h-64 opacity-25 dark:opacity-15"
            viewBox="0 0 200 200"
            fill="none"
          >
            <circle cx="100" cy="100" r="88" stroke="#839174" strokeWidth="1.5" strokeDasharray="6 6" />
            <circle cx="100" cy="100" r="58" stroke="#FF4081" strokeWidth="1.5" />
          </svg>

          <div className="relative flex flex-col sm:flex-row sm:items-center gap-6">
            <div className="shrink-0 self-start sm:self-center">
              <FrogyMascot
                mood={timerRunning ? 'studying' : frogyMood}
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
              <p className="text-xs font-semibold text-[#3E7B58] dark:text-[#86CFA4]">
                Meja Belajar {user.name.split(' ')[0]} · Level {user.level} Pelajar
              </p>
              <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#1F1D1A] dark:text-[#F4F1EC] mt-1 leading-tight">
                {timerRunning
                  ? 'Mode Fokus Aktif — Frogy ikut belajar!'
                  : frogyMood === 'celebrating'
                    ? 'Semua target harian tuntas!'
                    : 'Ayo lanjutkan progres belajarmu'}
              </h1>
              <p className="text-sm text-[#4F4A44] dark:text-[#C4BCB2] mt-2 leading-relaxed max-w-xl">
                {tipIndex !== null ? FROGY_TIPS[tipIndex] : frogyMessage}
              </p>

              <div className="mt-5 flex flex-wrap items-center gap-3">
                {nextStudyFile ? (
                  <button
                    type="button"
                    onClick={() => navigate(`/viewer/${nextStudyFile.id}`)}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#FF4081] hover:bg-[#E73370] text-white text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <BookOpen className="w-4 h-4" />
                    <span>Lanjutkan Baca</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setUploadModalOpen(true)}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#FF4081] hover:bg-[#E73370] text-white text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <UploadCloud className="w-4 h-4" />
                    <span>Unggah Materi</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setMissionDrawerOpen(true)}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-[#839174]/40 bg-white/80 dark:bg-[#2A2622] text-sm font-semibold text-[#2E3B25] dark:text-[#DCE6D1] hover:border-[#839174] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Target className="w-4 h-4 text-[#FF4081]" />
                  <span>
                    Misi Harian ({quests.filter((q) => q.isCompleted).length}/{quests.length})
                  </span>
                </button>
              </div>
            </div>
          </div>

          {/* Segmented Lily-Pad Daily Goal Bar */}
          <div className="relative mt-6 pt-5 border-t border-[#839174]/20">
            <div className="flex items-center justify-between gap-2 text-xs sm:text-sm mb-2.5">
              <span className="font-semibold text-[#1F1D1A] dark:text-[#F4F1EC]">
                Target Belajar Harian
              </span>
              <span className="font-mono text-xs tabular-nums text-[#5C564F] dark:text-[#B4ACA3]">
                {dailyGoal.completedToday} / {dailyGoal.targetToday} materi tuntas ({dailyGoal.percent}%)
              </span>
            </div>
            <div className="h-3 w-full rounded-full bg-white/80 dark:bg-[#1B1815] border border-[#E6E2DA] dark:border-[#342F2A] overflow-hidden p-0.5">
              <motion.div
                initial={{ width: 0 }}
                animate={{ width: `${dailyGoal.percent}%` }}
                transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
                className="h-full rounded-full bg-gradient-to-r from-[#839174] via-[#E59524] to-[#FF4081]"
              />
            </div>
          </div>
        </section>

        {/* Right Column: Live Focus Sprint Timer + Colorful Wallet Metrics */}
        <section className="lg:col-span-4 rounded-3xl border border-[#E6E2DA] dark:border-[#342F2A] bg-white dark:bg-[#24201D] p-6 flex flex-col justify-between gap-5">
          {/* Focus Sprint Timer */}
          <div>
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#2B8A9E] dark:text-[#7CD0E2]">
                <Timer className="w-4 h-4" />
                <span>Timer Fokus Frogy</span>
              </span>
              <div className="inline-flex items-center gap-1">
                {[5, 15, 25].map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => handleSelectPreset(m)}
                    className={`px-2 py-0.5 rounded-md font-mono text-[11px] font-semibold transition-colors cursor-pointer ${
                      presetMinutes === m
                        ? 'bg-[#2B8A9E] text-white'
                        : 'text-[#6B655D] dark:text-[#A39B91] hover:bg-[#F1EFEA] dark:hover:bg-[#302B27]'
                    }`}
                  >
                    {m}m
                  </button>
                ))}
              </div>
            </div>

            <div className="mt-3 flex items-center justify-between gap-3 p-3.5 rounded-2xl bg-[#EDF6F8] dark:bg-[#1D282B] border border-[#2B8A9E]/25">
              <span className="font-mono text-3xl font-bold tabular-nums text-[#154B57] dark:text-[#9BE2F0]">
                {minsDisplay}:{secsDisplay}
              </span>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setTimerRunning((r) => !r)}
                  className="p-2.5 rounded-xl bg-[#2B8A9E] hover:bg-[#227182] text-white transition-colors cursor-pointer"
                  aria-label={timerRunning ? 'Jeda timer' : 'Mulai timer'}
                >
                  {timerRunning ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                </button>
                <button
                  type="button"
                  onClick={() => handleSelectPreset(presetMinutes)}
                  className="p-2.5 rounded-xl bg-white/80 dark:bg-[#2A373B] text-[#35636E] dark:text-[#9BE2F0] hover:bg-white transition-colors cursor-pointer"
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
                  ? 'bg-[#EDF4EE] dark:bg-[#232B23] text-[#3E7B58] dark:text-[#86CFA4] cursor-default'
                  : 'bg-[#FF4081]/12 hover:bg-[#FF4081] text-[#D81B60] hover:text-white dark:text-[#FF8AB3]'
              }`}
            >
              {focusQuestDone
                ? 'Sesi Fokus Hari Ini Tuntas ✓'
                : claimingFocus
                  ? 'Mengklaim hadiah...'
                  : 'Selesaikan Sesi Fokus (+55 XP · +25 Koin)'}
            </button>
          </div>

          {/* Colorful Wallet & XP Summary */}
          <div className="pt-4 border-t border-[#EFECE5] dark:border-[#312C27] space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div className="p-3 rounded-2xl bg-[#FFF3EE] dark:bg-[#2F211D] border border-[#D94E28]/20">
                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#A83819] dark:text-[#FF9E80]">
                  <Flame className="w-3.5 h-3.5" />
                  <span>Streak</span>
                </span>
                <p className="font-mono text-xl font-bold tabular-nums text-[#1F1D1A] dark:text-[#F4F1EC] mt-0.5">
                  {user.streakCount} hari
                </p>
              </div>

              <div className="p-3 rounded-2xl bg-[#FEF7E6] dark:bg-[#2F281A] border border-[#E59524]/25">
                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#9A620D] dark:text-[#F6C06B]">
                  <Coins className="w-3.5 h-3.5" />
                  <span>Koin</span>
                </span>
                <p className="font-mono text-xl font-bold tabular-nums text-[#1F1D1A] dark:text-[#F4F1EC] mt-0.5">
                  {user.coins}
                </p>
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between text-xs mb-1">
                <span className="font-semibold text-[#7C5CBF] dark:text-[#C5B3F2]">
                  Level {user.level} · {user.xp} XP
                </span>
                <span className="font-mono tabular-nums text-[#6B655D] dark:text-[#A39B91]">
                  {user.xpInCurrentLevel}/{user.xpForNextLevel}
                </span>
              </div>
              <div className="h-2 rounded-full bg-[#EFECE5] dark:bg-[#312C27] overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-[#7C5CBF] to-[#FF4081] transition-all duration-300"
                  style={{ width: `${xpPercent}%` }}
                />
              </div>
            </div>
          </div>
        </section>
      </div>

      {/* Row 2: Colorful Subject Folders Bookshelf */}
      <section>
        <div className="flex items-center justify-between mb-3">
          <h2 className="font-display text-lg font-bold text-[#1F1D1A] dark:text-[#F4F1EC]">
            Rak Folder Mata Kuliah
          </h2>
          <Link
            to="/drive"
            className="inline-flex items-center gap-1 text-xs font-semibold text-[#2B8A9E] dark:text-[#7CD0E2] hover:underline"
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
                className={`group rounded-2xl border ${tint.border} ${tint.bg} p-4 transition-transform hover:-translate-y-0.5`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className="w-9 h-9 rounded-xl flex items-center justify-center text-white shrink-0"
                    style={{ backgroundColor: folder.color || tint.accent }}
                  >
                    <Folder className="w-4 h-4" />
                  </span>
                  <span className="font-mono text-xs font-semibold tabular-nums text-[#5C564F] dark:text-[#C4BCB2]">
                    {folder.completedCount}/{folder.fileCount} tuntas
                  </span>
                </div>
                <p className="mt-3 font-display text-sm font-bold text-[#1F1D1A] dark:text-[#F4F1EC] truncate">
                  {folder.name}
                </p>
                <div className="mt-2.5 h-1.5 rounded-full bg-white/75 dark:bg-[#1A1715]/60 overflow-hidden">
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
        <section className="lg:col-span-7 rounded-3xl border border-[#E6E2DA] dark:border-[#342F2A] bg-white dark:bg-[#24201D] p-6">
          <div className="flex items-center justify-between gap-4 mb-4">
            <h2 className="font-display text-lg font-bold text-[#1F1D1A] dark:text-[#F4F1EC]">
              Materi Belajar Terbaru
            </h2>
            <Link
              to="/drive"
              className="text-xs font-semibold text-[#3E7B58] dark:text-[#86CFA4] hover:underline whitespace-nowrap"
            >
              Semua File ({stats.totalFiles})
            </Link>
          </div>

          {recentFiles.length === 0 ? (
            <div className="py-10 text-center">
              <p className="text-sm text-[#6B655D] dark:text-[#A39B91]">
                Belum ada file materi di akun ini.
              </p>
              <button
                type="button"
                onClick={() => setUploadModalOpen(true)}
                className="mt-3 px-4 py-2 rounded-xl bg-[#FF4081] text-white text-xs font-semibold cursor-pointer"
              >
                Unggah Materi Pertama
              </button>
            </div>
          ) : (
            <div className="divide-y divide-[#EFECE5] dark:divide-[#312C27]">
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
                        className="text-sm font-semibold text-[#1F1D1A] dark:text-[#F4F1EC] hover:text-[#FF4081] transition-colors block truncate"
                      >
                        {file.title}
                      </Link>
                      <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#6B655D] dark:text-[#9E968C]">
                        <span>{file.folderName || 'Tanpa Folder'}</span>
                        <span aria-hidden="true">·</span>
                        <span>{formatRelativeDate(file.updatedAt)}</span>
                        <span aria-hidden="true">·</span>
                        <StatusLabel status={file.status} />
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                    <Link
                      to={`/viewer/${file.id}`}
                      className="px-3 py-1.5 rounded-xl border border-[#DFDBD2] dark:border-[#3A3530] text-xs font-semibold text-[#3D3934] dark:text-[#E5DFD7] hover:border-[#839174] transition-colors whitespace-nowrap"
                    >
                      Buka
                    </Link>
                    {file.status !== 'COMPLETED' && (
                      <button
                        type="button"
                        disabled={completingId === file.id}
                        onClick={() => handleMarkCompleted(file)}
                        className="px-3 py-1.5 rounded-xl bg-[#FF4081] hover:bg-[#E73370] disabled:opacity-60 text-white text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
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
        <section className="lg:col-span-5 rounded-3xl border border-[#E6E2DA] dark:border-[#342F2A] bg-white dark:bg-[#24201D] p-6">
          <div className="flex items-center justify-between gap-3 mb-4">
            <h2 className="font-display text-lg font-bold text-[#1F1D1A] dark:text-[#F4F1EC]">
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
                      ? 'border-[#839174]/30 bg-[#EEF4EE]/70 dark:bg-[#222B23]/70'
                      : 'border-[#EFECE5] dark:border-[#312C27] bg-[#FAF9F7] dark:bg-[#1D1A17]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2 min-w-0">
                      {quest.isCompleted ? (
                        <CheckCircle2 className="w-4 h-4 text-[#3E7B58] shrink-0 mt-0.5" />
                      ) : (
                        <Sparkles className="w-4 h-4 text-[#FF4081] shrink-0 mt-0.5" />
                      )}
                      <div className="min-w-0">
                        <p
                          className={`text-xs font-semibold ${
                            quest.isCompleted
                              ? 'line-through text-[#7B746B]'
                              : 'text-[#1F1D1A] dark:text-[#F4F1EC]'
                          }`}
                        >
                          {quest.title}
                        </p>
                        <p className="text-[11px] font-mono tabular-nums text-[#6B655D] dark:text-[#9E968C] mt-0.5">
                          +{quest.xpReward} XP · +{quest.coinReward} Koin
                        </p>
                      </div>
                    </div>
                    <span className="font-mono text-xs font-bold tabular-nums text-[#5C564F] dark:text-[#C4BCB2] shrink-0">
                      {quest.currentCount}/{quest.targetCount}
                    </span>
                  </div>

                  <div className="mt-2 h-1.5 rounded-full bg-white dark:bg-[#2B2622] overflow-hidden">
                    <div
                      className={`h-full rounded-full ${
                        quest.isCompleted ? 'bg-[#3E7B58]' : 'bg-[#FF4081]'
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
            className="mt-4 w-full py-2.5 px-4 rounded-xl bg-[#FFF0F5] dark:bg-[#331F27] hover:bg-[#FF4081] text-[#D81B60] hover:text-white dark:text-[#FF8AB3] text-xs font-semibold transition-colors cursor-pointer"
          >
            Buka Daftar Misi Lengkap & Klaim Hadiah
          </button>
        </section>
      </div>
    </div>
  );
}
