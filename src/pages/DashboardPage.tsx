import React, { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Clock,
  FileImage,
  FileText,
  Flame,
  Lightbulb,
  Play,
  Presentation,
  Sparkles,
  Target,
  UploadCloud,
} from 'lucide-react';
import { motion } from 'motion/react';
import { formatRelativeDate } from '../lib/api';
import { fadeUp, stagger } from '../lib/motion';
import { useApp } from '../context/AppContext';
import { useReducedMotionPref } from '../context/MotionPreferencesContext';
import { StudyFile } from '../types';
import { FrogyMascot } from '../components/FrogyMascot';
import { FeatureHelpButton, FeatureOnboarding } from '../components/FeatureOnboarding';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  PageHeader,
  ProgressBar,
  Skeleton,
} from '../components/ui';

function getGreeting(name: string, language: 'id' | 'en'): string {
  const hour = new Date().getHours();
  const firstName = name.split(' ')[0] || (language === 'en' ? 'Friend' : 'Teman');
  if (language === 'en') {
    if (hour < 12) return `Good morning, ${firstName} 👋`;
    if (hour < 18) return `Good afternoon, ${firstName} 👋`;
    return `Good evening, ${firstName} 👋`;
  }
  if (hour < 11) return `Selamat pagi, ${firstName} 👋`;
  if (hour < 15) return `Selamat siang, ${firstName} 👋`;
  if (hour < 19) return `Selamat sore, ${firstName} 👋`;
  return `Selamat malam, ${firstName} 👋`;
}

function getFileIconMeta(fileType: string) {
  switch (fileType) {
    case 'PDF':
      return {
        icon: FileText,
        boxClass: 'bg-[var(--pink-light)] text-[#A82D57] dark:text-[#FF95B8]',
      };
    case 'PPTX':
      return {
        icon: Presentation,
        boxClass: 'bg-[var(--yellow-light)] text-[#8A580F] dark:text-[#F6C873]',
      };
    case 'IMAGE':
      return {
        icon: FileImage,
        boxClass: 'bg-[var(--green-light)] text-[var(--green-dark)] dark:text-[#7CE0B0]',
      };
    default:
      return {
        icon: BookOpen,
        boxClass: 'bg-[var(--blue-light)] text-[#254F9F] dark:text-[#9BC0FF]',
      };
  }
}

function getStatusBadge(status: StudyFile['status'], language: 'id' | 'en') {
  if (status === 'COMPLETED') {
    return (
      <Badge variant="green">
        <CheckCircle2 className="w-3.5 h-3.5" />
        <span>{language === 'en' ? 'Completed' : 'Selesai'}</span>
      </Badge>
    );
  }
  if (status === 'IN_PROGRESS') {
    return (
      <Badge variant="yellow">
        <Clock className="w-3.5 h-3.5" />
        <span>{language === 'en' ? 'Reading' : 'Sedang dibaca'}</span>
      </Badge>
    );
  }
  return (
    <Badge variant="neutral">
      <span>{language === 'en' ? 'Unread' : 'Belum dibaca'}</span>
    </Badge>
  );
}

const FROGY_TIPS_ID = [
  'Baca 15 menit dulu tanpa target berat — yang penting mulai membuka materinya.',
  'Tulis rangkuman singkat pakai bahasamu sendiri di sebelah kanan materi agar 2x lebih cepat ingat.',
  'Gunakan Ruang Fokus dan pilih suasana Hujan atau Kafe kalau sedang susah konsentrasi.',
  'Uji ingatanmu setelah membaca lewat Kartu Hafalan atau Kuis 5 Soal di menu Latihan.',
];

const FROGY_TIPS_EN = [
  'Read for just 15 minutes without pressure — getting started is the hardest step.',
  'Summarize key ideas in your own words in the notes panel so you remember twice as much.',
  'Try Focus Room with Gentle Rain or Café ambiance whenever distractions creep in.',
  'Check what you learned right away using Flashcards or a quick 5-question quiz in Practice.',
];

export function DashboardPage() {
  const {
    user,
    quests,
    files,
    loadingUser,
    isFirebaseMode,
    language,
    setAuthModalOpen,
    setUploadModalOpen,
    setMissionDrawerOpen,
  } = useApp();

  const navigate = useNavigate();
  const reducedMotion = useReducedMotionPref();
  const [tipIndex, setTipIndex] = useState(0);

  const tips = language === 'en' ? FROGY_TIPS_EN : FROGY_TIPS_ID;

  const derived = useMemo(() => {
    const mainGoalQuest = quests.find((q) => q.questKey === 'complete_file');
    const targetToday = mainGoalQuest?.targetCount ?? 2;
    const completedToday = mainGoalQuest?.currentCount ?? 0;
    const remainingMissions = quests.filter((q) => !q.isCompleted).length;

    const lastMaterial =
      files.find((f) => f.status === 'IN_PROGRESS') ||
      files.find((f) => f.status !== 'COMPLETED') ||
      files[0] ||
      null;

    return {
      targetToday,
      completedToday,
      remainingMissions,
      lastMaterial,
    };
  }, [quests, files]);

  if (loadingUser || !user) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-14 w-2/3 rounded-[16px]" />
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-8 space-y-5">
            <Skeleton className="h-56 rounded-[20px]" />
            <div className="grid grid-cols-3 gap-4">
              <Skeleton className="h-28 rounded-[20px]" />
              <Skeleton className="h-28 rounded-[20px]" />
              <Skeleton className="h-28 rounded-[20px]" />
            </div>
          </div>
          <div className="lg:col-span-4 space-y-5">
            <Skeleton className="h-48 rounded-[20px]" />
            <Skeleton className="h-36 rounded-[20px]" />
          </div>
        </div>
      </div>
    );
  }

  const { targetToday, completedToday, remainingMissions, lastMaterial } = derived;
  const recentMaterials = files.slice(0, 4);

  const getMaterialProgress = (file: StudyFile) => {
    if (file.status === 'COMPLETED') return 100;
    if (file.status === 'IN_PROGRESS') return 45;
    return 10;
  };

  const getMaterialPageSubtitle = (file: StudyFile) => {
    const subject = file.folderName || (language === 'en' ? 'General' : 'Umum');
    const totalPages =
      file.contentText && file.contentText.trim().length > 0
        ? Math.max(1, Math.ceil(file.contentText.trim().length / 1800))
        : null;
    if (totalPages && totalPages > 1) {
      const currentPage =
        file.status === 'COMPLETED'
          ? totalPages
          : file.status === 'IN_PROGRESS'
            ? Math.max(1, Math.round(totalPages * 0.45))
            : 1;
      return language === 'en'
        ? `${subject} · page ${currentPage} of ${totalPages}`
        : `${subject} · halaman ${currentPage} dari ${totalPages}`;
    }
    const statusText =
      file.status === 'COMPLETED'
        ? language === 'en'
          ? 'Completed'
          : 'Sudah selesai'
        : file.status === 'IN_PROGRESS'
          ? language === 'en'
            ? 'In progress'
            : 'Sedang dibaca'
          : language === 'en'
            ? 'Ready to read'
            : 'Siap dibaca';
    return `${subject} · ${statusText}`;
  };

  const subtitleText =
    completedToday >= targetToday
      ? language === 'en'
        ? 'Today’s study target is complete!'
        : 'Target belajar hari ini sudah selesai!'
      : language === 'en'
        ? 'Ready for a calm study session today?'
        : 'Siap lanjutkan belajar hari ini dengan tenang?';

  return (
    <div className="space-y-6">
      <FeatureOnboarding featureKey="dashboard" />
      {/* Top Greeting Header */}
      <PageHeader
        title={getGreeting(user.name, language)}
        subtitle={subtitleText}
        action={
          <div className="flex items-center gap-2 shrink-0">
            <FeatureHelpButton featureKey="dashboard" />
            <Button
              variant="primary"
              size="md"
              onClick={() => setUploadModalOpen(true)}
              leftIcon={<UploadCloud className="w-4 h-4" />}
            >
              {language === 'en' ? 'Upload Material' : 'Unggah Materi'}
            </Button>
          </div>
        }
      />

      {/* Transparent Demo Mode Notice when not signed in */}
      {!isFirebaseMode && (
        <div className="rounded-[16px] border border-[var(--line)] bg-[var(--surface)] px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5 text-[14px] text-[var(--ink)]">
            <Badge variant="yellow">
              {language === 'en' ? 'Demo Mode' : 'Mode Demo'}
            </Badge>
            <span className="text-[var(--muted)]">
              {language === 'en'
                ? 'Sample materials are shown for preview. Sign in with Google to save your own files.'
                : 'Ini adalah contoh materi demo. Masuk dengan Google agar materi dan catatanmu tersimpan aman.'}
            </span>
          </div>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => setAuthModalOpen(true)}
            className="self-start sm:self-center shrink-0"
          >
            {language === 'en' ? 'Sign in with Google' : 'Masuk dengan Google'}
          </Button>
        </div>
      )}

      {/* Main 2-Column Layout */}
      <motion.div
        variants={reducedMotion ? undefined : stagger(0.06)}
        initial={reducedMotion ? false : 'hidden'}
        animate="visible"
        className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start"
      >
        {/* Left Main Column */}
        <motion.div
          variants={reducedMotion ? undefined : fadeUp}
          className="lg:col-span-8 space-y-6 min-w-0"
        >
          {/* 1. Hero Card: LANJUTKAN BELAJAR or Friendly Empty State */}
          {lastMaterial ? (
            <Card tone="green" padding="lg">
              <div className="flex flex-col sm:flex-row sm:items-center gap-5 sm:gap-6">
                <div className="shrink-0 self-start sm:self-center">
                  <FrogyMascot
                    mood={completedToday >= targetToday ? 'celebrating' : 'studying'}
                    equippedMascot={user.equippedMascot}
                    equippedHat={user.equippedHat}
                    equippedGlasses={user.equippedGlasses}
                    equippedBackground={user.equippedBackground}
                    size="md"
                  />
                </div>

                <div className="flex-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[12px] font-semibold uppercase tracking-wider text-[var(--green-dark)] dark:text-[#7CE0B0]">
                      {language === 'en' ? 'CONTINUE STUDYING' : 'LANJUTKAN BELAJAR'}
                    </span>
                    {!isFirebaseMode && (
                      <Badge variant="neutral">
                        {language === 'en' ? 'Demo' : 'Contoh'}
                      </Badge>
                    )}
                  </div>

                  <h2 className="mt-1.5 font-display text-[20px] sm:text-[23px] font-semibold text-[var(--ink)] leading-snug line-clamp-2">
                    {lastMaterial.title}
                  </h2>

                  <p className="mt-1 text-[14px] text-[var(--muted)]">
                    {getMaterialPageSubtitle(lastMaterial)}
                  </p>

                  <ProgressBar
                    value={getMaterialProgress(lastMaterial)}
                    height="md"
                    ariaLabel={lastMaterial.title}
                    className="mt-4 bg-[var(--surface)]/80"
                  />

                  <div className="mt-5 flex flex-wrap items-center gap-3">
                    <Button
                      variant="primary"
                      size="lg"
                      onClick={() => navigate(`/viewer/${lastMaterial.id}`)}
                      leftIcon={<Play className="w-4 h-4 fill-current" />}
                    >
                      {language === 'en' ? 'Continue Reading' : 'Lanjut Baca'}
                    </Button>

                    <Button
                      variant="secondary"
                      size="lg"
                      onClick={() => navigate('/drive')}
                    >
                      {language === 'en' ? 'Choose another material' : 'Pilih materi lain'}
                    </Button>
                  </div>
                </div>
              </div>
            </Card>
          ) : (
            <EmptyState
              equippedMascot={user.equippedMascot}
              equippedHat={user.equippedHat}
              equippedGlasses={user.equippedGlasses}
              equippedBackground={user.equippedBackground}
              title={
                language === 'en'
                  ? 'No materials yet. Let’s upload your first one!'
                  : 'Belum ada materi. Yuk unggah yang pertama!'
              }
              description={
                language === 'en'
                  ? 'Upload a PDF, PowerPoint slide, or photo of your notes to read and take notes side by side.'
                  : 'Unggah PDF, slide PowerPoint, atau foto catatanmu untuk langsung dibaca dan dirangkum.'
              }
              action={
                <Button
                  variant="primary"
                  size="lg"
                  onClick={() => setUploadModalOpen(true)}
                  leftIcon={<UploadCloud className="w-5 h-5" />}
                >
                  {language === 'en' ? 'Upload First Material' : 'Unggah Materi Pertama'}
                </Button>
              }
            />
          )}

          {/* 2. Three Action Tiles (3 compact icon+label columns on mobile, rich tiles on sm+) */}
          <div className="grid grid-cols-3 gap-3 sm:gap-4">
            <button
              type="button"
              onClick={() => setUploadModalOpen(true)}
              className="group text-center sm:text-left rounded-[20px] border border-[var(--line)] bg-[var(--surface)] hover:border-[var(--green)]/45 p-3.5 sm:p-5 transition-all duration-150 shadow-[var(--shadow-card)] cursor-pointer flex flex-col items-center sm:items-start gap-2.5"
            >
              <div className="w-11 h-11 rounded-[14px] bg-[var(--blue-light)] text-[var(--blue)] flex items-center justify-center shrink-0">
                <UploadCloud className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <p className="font-display text-[14px] sm:text-[17px] font-semibold text-[var(--ink)] leading-snug">
                  <span className="sm:hidden">{language === 'en' ? 'Upload' : 'Unggah'}</span>
                  <span className="hidden sm:inline">
                    {language === 'en' ? 'Upload material' : 'Unggah materi'}
                  </span>
                </p>
                <p className="hidden sm:block mt-1 text-[13px] text-[var(--muted)] leading-snug">
                  {language === 'en' ? 'PDF, slides, or notes' : 'PDF, slide, atau foto catatan'}
                </p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => navigate('/lobby')}
              className="group text-center sm:text-left rounded-[20px] border border-[var(--line)] bg-[var(--surface)] hover:border-[var(--green)]/45 p-3.5 sm:p-5 transition-all duration-150 shadow-[var(--shadow-card)] cursor-pointer flex flex-col items-center sm:items-start gap-2.5"
            >
              <div className="w-11 h-11 rounded-[14px] bg-[var(--green-light)] text-[var(--green)] flex items-center justify-center shrink-0">
                <Clock className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <p className="font-display text-[14px] sm:text-[17px] font-semibold text-[var(--ink)] leading-snug">
                  <span className="sm:hidden">{language === 'en' ? 'Focus' : 'Fokus'}</span>
                  <span className="hidden sm:inline">
                    {language === 'en' ? 'Start focus' : 'Mulai fokus'}
                  </span>
                </p>
                <p className="hidden sm:block mt-1 text-[13px] text-[var(--muted)] leading-snug">
                  {language === 'en'
                    ? 'Timer & calm background music'
                    : 'Timer belajar + suasana nyaman'}
                </p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => navigate('/arena')}
              className="group text-center sm:text-left rounded-[20px] border border-[var(--line)] bg-[var(--surface)] hover:border-[var(--green)]/45 p-3.5 sm:p-5 transition-all duration-150 shadow-[var(--shadow-card)] cursor-pointer flex flex-col items-center sm:items-start gap-2.5"
            >
              <div className="w-11 h-11 rounded-[14px] bg-[var(--yellow-light)] text-[var(--yellow)] flex items-center justify-center shrink-0">
                <Sparkles className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <p className="font-display text-[14px] sm:text-[17px] font-semibold text-[var(--ink)] leading-snug">
                  <span className="sm:hidden">{language === 'en' ? 'Practice' : 'Latihan'}</span>
                  <span className="hidden sm:inline">
                    {language === 'en' ? 'Practice quiz' : 'Latihan kuis'}
                  </span>
                </p>
                <p className="hidden sm:block mt-1 text-[13px] text-[var(--muted)] leading-snug">
                  {language === 'en'
                    ? 'Flashcards & quick quizzes'
                    : 'Kartu hafalan & kuis singkat'}
                </p>
              </div>
            </button>
          </div>

          {/* 3. Recent Materials Card (max 4 items) */}
          <Card padding="md">
            <div className="flex items-center justify-between gap-3 mb-4">
              <h2 className="font-display text-[18px] sm:text-[20px] font-semibold text-[var(--ink)]">
                {language === 'en' ? 'Recent materials' : 'Materi terakhir'}
              </h2>
              <Link
                to="/drive"
                className="inline-flex items-center gap-1 text-[14px] font-semibold text-[var(--green-dark)] dark:text-[#7CE0B0] hover:underline whitespace-nowrap"
              >
                <span>{language === 'en' ? 'View all →' : 'Lihat semua →'}</span>
              </Link>
            </div>

            {recentMaterials.length === 0 ? (
              <div className="py-6 text-center">
                <p className="text-[14px] text-[var(--muted)]">
                  {language === 'en'
                    ? 'Your uploaded files will appear here.'
                    : 'Materi yang kamu unggah akan muncul di sini.'}
                </p>
              </div>
            ) : (
              <div className="divide-y divide-[var(--line)]">
                {recentMaterials.map((file) => {
                  const iconMeta = getFileIconMeta(file.fileType);
                  const TypeIcon = iconMeta.icon;
                  return (
                    <Link
                      key={file.id}
                      to={`/viewer/${file.id}`}
                      className="py-3.5 first:pt-1 last:pb-1 flex items-center justify-between gap-3 group"
                    >
                      <div className="flex items-center gap-3.5 min-w-0 flex-1">
                        <div
                          className={`w-10 h-10 rounded-[12px] flex items-center justify-center shrink-0 ${iconMeta.boxClass}`}
                        >
                          <TypeIcon className="w-5 h-5" />
                        </div>

                        <div className="min-w-0 flex-1">
                          <p className="text-[15px] font-semibold text-[var(--ink)] group-hover:text-[var(--green-dark)] transition-colors truncate">
                            {file.title}
                          </p>
                          <p className="text-[13px] text-[var(--muted)] truncate mt-0.5">
                            {file.folderName || (language === 'en' ? 'General' : 'Umum')} ·{' '}
                            {formatRelativeDate(file.updatedAt, language)}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {getStatusBadge(file.status, language)}
                        <ArrowRight className="w-4 h-4 text-[var(--muted)] group-hover:text-[var(--green)] hidden sm:block transition-colors" />
                      </div>
                    </Link>
                  );
                })}
              </div>
            )}
          </Card>
        </motion.div>

        {/* Right Side Column */}
        <motion.div
          variants={reducedMotion ? undefined : fadeUp}
          className="lg:col-span-4 space-y-5 min-w-0"
        >
          {/* Today's Target Card */}
          <Card padding="md">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-[17px] font-semibold text-[var(--ink)]">
                {language === 'en' ? 'Today’s target' : 'Target hari ini'}
              </h2>
              <Target className="w-5 h-5 text-[var(--green)] shrink-0" />
            </div>

            <p className="mt-3 font-display text-[22px] font-semibold text-[var(--ink)] tabular-nums leading-snug">
              {language === 'en'
                ? `${completedToday} of ${targetToday} materials done`
                : `${completedToday} dari ${targetToday} materi selesai`}
            </p>

            <ProgressBar
              value={completedToday}
              max={targetToday}
              height="md"
              ariaLabel={language === 'en' ? 'Daily study target' : 'Target belajar hari ini'}
              className="mt-3"
            />

            <div className="mt-5 pt-4 border-t border-[var(--line)] space-y-3">
              <div className="flex items-center justify-between text-[14px]">
                <span className="flex items-center gap-2 text-[var(--muted)]">
                  <Flame className="w-4 h-4 text-[#D97706]" />
                  <span>{language === 'en' ? 'Study streak' : 'Semangat harian'}</span>
                </span>
                <span className="font-semibold text-[var(--ink)] tabular-nums">
                  {user.streakCount} {language === 'en' ? 'days' : 'hari'}
                </span>
              </div>

              <button
                type="button"
                onClick={() => setMissionDrawerOpen(true)}
                className="w-full flex items-center justify-between text-[14px] py-1.5 rounded-[10px] hover:bg-[var(--soft)] px-2 -mx-2 transition-colors cursor-pointer"
              >
                <span className="text-[var(--muted)]">
                  {language === 'en' ? 'Daily missions left' : 'Misi tersisa hari ini'}
                </span>
                <span className="font-semibold text-[var(--green-dark)] dark:text-[#7CE0B0] tabular-nums">
                  {remainingMissions === 0
                    ? language === 'en'
                      ? 'All done ✓'
                      : 'Semua selesai ✓'
                    : language === 'en'
                      ? `${remainingMissions} left →`
                      : `${remainingMissions} misi →`}
                </span>
              </button>
            </div>
          </Card>

          {/* Frogy Tips Card (Soft Yellow) */}
          <Card tone="yellow" padding="md">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-[12px] bg-[var(--surface)]/80 text-[var(--yellow)] flex items-center justify-center shrink-0">
                <Lightbulb className="w-5 h-5" />
              </div>
              <div className="min-w-0 flex-1">
                <h2 className="font-display text-[17px] font-semibold text-[var(--ink)]">
                  {language === 'en' ? 'Frogy’s Tip' : 'Tips Frogy'}
                </h2>
                <p className="mt-1.5 text-[14px] text-[var(--ink)]/90 leading-relaxed">
                  {tips[tipIndex]}
                </p>
                <button
                  type="button"
                  onClick={() => setTipIndex((i) => (i + 1) % tips.length)}
                  className="mt-3 text-[13px] font-semibold text-[#8A580F] dark:text-[#F6C873] hover:underline cursor-pointer"
                >
                  {language === 'en' ? 'Next tip →' : 'Tips lainnya →'}
                </button>
              </div>
            </div>
          </Card>
        </motion.div>
      </motion.div>
    </div>
  );
}
