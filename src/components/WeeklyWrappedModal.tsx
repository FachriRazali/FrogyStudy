import React, { useState } from 'react';
import { Download, Share2, Copy, X, Sparkles, Flame, Trophy, BookCheck } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { useApp } from '../context/AppContext';
import { APP_COPY } from '../lib/i18n';
import { FrogyMascot } from './FrogyMascot';
import { Button } from './ui';

interface WeeklyWrappedProps {
  open: boolean;
  onClose: () => void;
  weeklyMinutes: number;
  bestStreak: number;
  topSubject: string;
  completedFiles: number;
}

type CardTheme = 'navy' | 'sakura';

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawVectorFrogyOnCanvas(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  scale: number
) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(scale, scale);

  ctx.fillStyle = 'rgba(47, 158, 107, 0.16)';
  ctx.beginPath();
  ctx.ellipse(0, 62, 108, 26, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#53B774';
  ctx.beginPath();
  ctx.ellipse(0, 26, 68, 48, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#E8F7E3';
  ctx.beginPath();
  ctx.ellipse(0, 34, 44, 30, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#62C783';
  ctx.beginPath();
  ctx.ellipse(0, -18, 62, 42, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#62C783';
  ctx.beginPath();
  ctx.arc(-28, -50, 20, 0, Math.PI * 2);
  ctx.arc(28, -50, 20, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath();
  ctx.arc(-28, -50, 14, 0, Math.PI * 2);
  ctx.arc(28, -50, 14, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#1F2A24';
  ctx.beginPath();
  ctx.arc(-26, -50, 7, 0, Math.PI * 2);
  ctx.arc(26, -50, 7, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath();
  ctx.arc(-29, -53, 2.5, 0, Math.PI * 2);
  ctx.arc(23, -53, 2.5, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = 'rgba(236, 95, 140, 0.72)';
  ctx.beginPath();
  ctx.ellipse(-38, -16, 11, 6, 0, 0, Math.PI * 2);
  ctx.ellipse(38, -16, 11, 6, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = '#1F2A24';
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(0, -18, 18, 0.2 * Math.PI, 0.8 * Math.PI);
  ctx.stroke();

  ctx.fillStyle = '#EC5F8C';
  ctx.beginPath();
  ctx.moveTo(0, -64);
  ctx.lineTo(-18, -76);
  ctx.lineTo(-14, -56);
  ctx.closePath();
  ctx.moveTo(0, -64);
  ctx.lineTo(18, -76);
  ctx.lineTo(14, -56);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.arc(0, -64, 5, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

function renderWrappedPngDataUrl(opts: {
  theme: CardTheme;
  userName: string;
  level: number;
  hoursLabel: string;
  bestStreak: number;
  completedFiles: number;
  topSubject: string;
  badgeText: string;
  focusHeadline: string;
  streakLabel: string;
  levelLabel: string;
  topSubjectLabel: string;
  materialsLabel: string;
  tagline: string;
}): string {
  const W = 1080;
  const H = 1920;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  const isDark = opts.theme === 'navy';
  const grad = ctx.createLinearGradient(0, 0, W, H);
  if (isDark) {
    grad.addColorStop(0, '#141B17');
    grad.addColorStop(0.55, '#1B251F');
    grad.addColorStop(1, '#22332A');
  } else {
    grad.addColorStop(0, '#FBF8F2');
    grad.addColorStop(0.55, '#E3F4EA');
    grad.addColorStop(1, '#FDE8EF');
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  ctx.strokeStyle = isDark ? 'rgba(63, 185, 130, 0.16)' : 'rgba(47, 158, 107, 0.16)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(920, 220, 220, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(140, 1680, 260, 0, Math.PI * 2);
  ctx.stroke();

  drawRoundedRect(ctx, 270, 120, 540, 62, 31);
  ctx.fillStyle = isDark ? 'rgba(63, 185, 130, 0.15)' : 'rgba(227, 244, 234, 0.9)';
  ctx.fill();
  ctx.fillStyle = isDark ? '#3FB982' : '#23815A';
  ctx.font = '600 24px Poppins, Inter, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(opts.badgeText, W / 2, 160);

  ctx.fillStyle = isDark ? '#EEF2EC' : '#1F2A24';
  ctx.font = '700 54px Poppins, Inter, sans-serif';
  ctx.fillText(opts.userName, W / 2, 268);

  drawVectorFrogyOnCanvas(ctx, W / 2, 470, 1.9);

  drawRoundedRect(ctx, 90, 670, W - 180, 310, 44);
  ctx.fillStyle = isDark ? 'rgba(27, 37, 31, 0.94)' : 'rgba(255, 255, 255, 0.94)';
  ctx.fill();
  ctx.strokeStyle = isDark ? '#2E3B33' : '#ECE5D8';
  ctx.lineWidth = 3;
  ctx.stroke();

  ctx.fillStyle = isDark ? '#9BA69B' : '#6B746B';
  ctx.font = '600 32px Inter, sans-serif';
  ctx.fillText(opts.focusHeadline, W / 2, 755);

  ctx.fillStyle = isDark ? '#3FB982' : '#2F9E6B';
  ctx.font = '700 112px Poppins, Inter, sans-serif';
  ctx.fillText(opts.hoursLabel, W / 2, 900);

  const boxW = (W - 220) / 2;
  const boxH = 225;
  const cards = [
    {
      x: 90,
      y: 1025,
      label: opts.streakLabel,
      value: `${opts.bestStreak}d`,
      color: '#D97706',
    },
    {
      x: 130 + boxW,
      y: 1025,
      label: opts.levelLabel,
      value: `Lv.${opts.level}`,
      color: '#EC5F8C',
    },
    {
      x: 90,
      y: 1290,
      label: opts.materialsLabel,
      value: `${opts.completedFiles}`,
      color: '#3B6FD6',
    },
    {
      x: 130 + boxW,
      y: 1290,
      label: opts.topSubjectLabel,
      value: opts.topSubject.length > 14 ? `${opts.topSubject.slice(0, 13)}…` : opts.topSubject,
      color: isDark ? '#3FB982' : '#2F9E6B',
    },
  ];

  for (const c of cards) {
    drawRoundedRect(ctx, c.x, c.y, boxW, boxH, 36);
    ctx.fillStyle = isDark ? 'rgba(27, 37, 31, 0.94)' : 'rgba(255, 255, 255, 0.92)';
    ctx.fill();
    ctx.strokeStyle = isDark ? '#2E3B33' : '#ECE5D8';
    ctx.lineWidth = 2.5;
    ctx.stroke();

    ctx.fillStyle = isDark ? '#9BA69B' : '#6B746B';
    ctx.font = '600 28px Inter, sans-serif';
    ctx.fillText(c.label, c.x + boxW / 2, c.y + 78);

    ctx.fillStyle = c.color;
    ctx.font = c.value.length > 8 ? '700 40px Poppins, sans-serif' : '700 62px Poppins, sans-serif';
    ctx.fillText(c.value, c.x + boxW / 2, c.y + 162);
  }

  ctx.fillStyle = isDark ? '#9BA69B' : '#6B746B';
  ctx.font = '600 32px Inter, sans-serif';
  ctx.fillText(opts.tagline, W / 2, 1665);

  ctx.fillStyle = isDark ? '#3FB982' : '#2F9E6B';
  ctx.font = '700 38px Poppins, sans-serif';
  ctx.fillText('animalstudy.app', W / 2, 1745);

  return canvas.toDataURL('image/png');
}

export function WeeklyWrappedModal({
  open,
  onClose,
  weeklyMinutes,
  bestStreak,
  topSubject,
  completedFiles,
}: WeeklyWrappedProps) {
  const { user, language, showToast } = useApp();
  const t = APP_COPY[language].wrapped;
  const statsT = APP_COPY[language].stats;
  const [cardTheme, setCardTheme] = useState<CardTheme>('sakura');

  const hoursVal = (weeklyMinutes / 60).toFixed(1);
  const hoursLabel =
    weeklyMinutes >= 60 ? `${hoursVal} ${statsT.hoursUnit}` : `${weeklyMinutes} ${statsT.minsUnit}`;

  const handleDownloadPng = () => {
    if (!user) return;
    const dataUrl = renderWrappedPngDataUrl({
      theme: cardTheme,
      userName: user.name,
      level: user.level,
      hoursLabel,
      bestStreak,
      completedFiles,
      topSubject,
      badgeText: t.badge,
      focusHeadline: t.focusHeadline,
      streakLabel: t.streakLabel,
      levelLabel: t.levelLabel,
      topSubjectLabel: t.topSubjectLabel,
      materialsLabel: t.materialsLabel,
      tagline: t.tagline,
    });
    if (!dataUrl) return;
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = `animalstudy-weekly-wrapped-${new Date().toISOString().slice(0, 10)}.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    showToast(t.downloadedToast, undefined, 'pink');
  };

  const handleCopyCaption = async () => {
    const caption =
      language === 'en'
        ? `My AnimalStudy Weekly Wrapped: ${hoursLabel} focused, ${bestStreak}-day streak, Lv.${user?.level ?? 1} on ${topSubject}! #AnimalStudy #StudyWithMe`
        : `Weekly Wrapped AnimalStudy minggu ini: ${hoursLabel} fokus, streak ${bestStreak} hari, Lv.${user?.level ?? 1} di ${topSubject}! #AnimalStudy #BelajarBareng`;
    try {
      await navigator.clipboard.writeText(caption);
      showToast(t.captionCopiedToast, undefined, 'sage');
    } catch {
      // ignore
    }
  };

  const handleNativeShare = async () => {
    if (!user) return;
    const dataUrl = renderWrappedPngDataUrl({
      theme: cardTheme,
      userName: user.name,
      level: user.level,
      hoursLabel,
      bestStreak,
      completedFiles,
      topSubject,
      badgeText: t.badge,
      focusHeadline: t.focusHeadline,
      streakLabel: t.streakLabel,
      levelLabel: t.levelLabel,
      topSubjectLabel: t.topSubjectLabel,
      materialsLabel: t.materialsLabel,
      tagline: t.tagline,
    });
    if (navigator.share && dataUrl) {
      try {
        const res = await fetch(dataUrl);
        const blob = await res.blob();
        const file = new File([blob], 'animalstudy-weekly-wrapped.png', { type: 'image/png' });
        if (navigator.canShare && navigator.canShare({ files: [file] })) {
          await navigator.share({
            title: 'AnimalStudy Weekly Wrapped',
            text: `${hoursLabel} · Streak ${bestStreak}d`,
            files: [file],
          });
          return;
        }
      } catch {
        // fallback
      }
    }
    handleDownloadPng();
  };

  if (!user) return null;

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/55 backdrop-blur-[2px] overflow-y-auto">
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 14 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 12 }}
            className="w-full max-w-2xl rounded-[24px] border border-[var(--line)] bg-[var(--surface)] p-5 sm:p-6 shadow-[var(--shadow-soft)] my-auto"
          >
            <div className="flex items-start justify-between gap-3 mb-4">
              <div>
                <h2 className="font-display text-[20px] font-semibold text-[var(--ink)]">
                  {t.title}
                </h2>
                <p className="text-[13px] text-[var(--muted)] mt-0.5">{t.subtitle}</p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label={t.closeAria}
                className="w-9 h-9 rounded-[10px] text-[var(--muted)] hover:text-[var(--ink)] hover:bg-[var(--soft)] flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-center">
              <div className="md:col-span-6 flex justify-center">
                <div
                  className={`w-[250px] aspect-[9/16] rounded-[24px] p-4 flex flex-col justify-between border shadow-[var(--shadow-card)] relative overflow-hidden ${
                    cardTheme === 'navy'
                      ? 'bg-gradient-to-br from-[#141B17] via-[#1B251F] to-[#22332A] border-[#2E3B33] text-[#EEF2EC]'
                      : 'bg-gradient-to-br from-[#FBF8F2] via-[#E3F4EA] to-[#FDE8EF] border-[#ECE5D8] text-[#1F2A24]'
                  }`}
                >
                  <div className="text-center space-y-1.5 relative z-10">
                    <span
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-semibold ${
                        cardTheme === 'navy'
                          ? 'bg-[#3FB982]/20 text-[#3FB982]'
                          : 'bg-[#E3F4EA] text-[#23815A]'
                      }`}
                    >
                      <Sparkles className="w-2.5 h-2.5" />
                      <span>{t.badge}</span>
                    </span>
                    <p className="font-display text-[15px] font-bold truncate">{user.name}</p>
                  </div>

                  <div className="flex justify-center my-1 relative z-10">
                    <FrogyMascot
                      mood="celebrating"
                      equippedMascot={user.equippedMascot}
                      equippedHat={user.equippedHat}
                      equippedGlasses={user.equippedGlasses}
                      equippedBackground={null}
                      size="sm"
                    />
                  </div>

                  <div
                    className={`rounded-[16px] p-3 text-center border relative z-10 ${
                      cardTheme === 'navy'
                        ? 'bg-[#1B251F]/90 border-[#2E3B33]'
                        : 'bg-white/90 border-[#ECE5D8]'
                    }`}
                  >
                    <p
                      className={`text-[10px] font-semibold ${
                        cardTheme === 'navy' ? 'text-[#9BA69B]' : 'text-[#6B746B]'
                      }`}
                    >
                      {t.focusHeadline}
                    </p>
                    <p
                      className={`text-[24px] font-bold tabular-nums mt-0.5 ${
                        cardTheme === 'navy' ? 'text-[#3FB982]' : 'text-[#2F9E6B]'
                      }`}
                    >
                      {hoursLabel}
                    </p>
                  </div>

                  <div className="grid grid-cols-2 gap-2 relative z-10">
                    <div
                      className={`rounded-[12px] p-2 text-center border ${
                        cardTheme === 'navy'
                          ? 'bg-[#1B251F]/90 border-[#2E3B33]'
                          : 'bg-white/90 border-[#ECE5D8]'
                      }`}
                    >
                      <p className="text-[10px] opacity-75 flex items-center justify-center gap-1">
                        <Flame className="w-2.5 h-2.5 text-[#D97706]" />
                        {t.streakLabel}
                      </p>
                      <p className="text-[14px] font-bold tabular-nums text-[#D97706]">
                        {bestStreak}d
                      </p>
                    </div>
                    <div
                      className={`rounded-[12px] p-2 text-center border ${
                        cardTheme === 'navy'
                          ? 'bg-[#1B251F]/90 border-[#2E3B33]'
                          : 'bg-white/90 border-[#ECE5D8]'
                      }`}
                    >
                      <p className="text-[10px] opacity-75 flex items-center justify-center gap-1">
                        <Trophy className="w-2.5 h-2.5 text-[#EC5F8C]" />
                        {t.levelLabel}
                      </p>
                      <p className="text-[14px] font-bold tabular-nums text-[#EC5F8C]">
                        Lv.{user.level}
                      </p>
                    </div>
                    <div
                      className={`rounded-[12px] p-2 text-center border ${
                        cardTheme === 'navy'
                          ? 'bg-[#1B251F]/90 border-[#2E3B33]'
                          : 'bg-white/90 border-[#ECE5D8]'
                      }`}
                    >
                      <p className="text-[10px] opacity-75 flex items-center justify-center gap-1">
                        <BookCheck className="w-2.5 h-2.5 text-[#3B6FD6]" />
                        {t.materialsLabel}
                      </p>
                      <p className="text-[14px] font-bold tabular-nums text-[#3B6FD6]">
                        {completedFiles}
                      </p>
                    </div>
                    <div
                      className={`rounded-[12px] p-2 text-center border ${
                        cardTheme === 'navy'
                          ? 'bg-[#1B251F]/90 border-[#2E3B33]'
                          : 'bg-white/90 border-[#ECE5D8]'
                      }`}
                    >
                      <p className="text-[10px] opacity-75 truncate">{t.topSubjectLabel}</p>
                      <p
                        className={`text-[11px] font-bold truncate ${
                          cardTheme === 'navy' ? 'text-[#3FB982]' : 'text-[#2F9E6B]'
                        }`}
                      >
                        {topSubject}
                      </p>
                    </div>
                  </div>

                  <div className="text-center relative z-10">
                    <p className="text-[10px] opacity-80">{t.tagline}</p>
                    <p
                      className={`text-[11px] font-bold ${
                        cardTheme === 'navy' ? 'text-[#3FB982]' : 'text-[#2F9E6B]'
                      }`}
                    >
                      animalstudy.app
                    </p>
                  </div>
                </div>
              </div>

              <div className="md:col-span-6 space-y-4">
                <div className="grid grid-cols-2 gap-2">
                  <Button
                    variant={cardTheme === 'sakura' ? 'primary' : 'secondary'}
                    size="sm"
                    onClick={() => setCardTheme('sakura')}
                  >
                    {t.themeSakuraBtn}
                  </Button>
                  <Button
                    variant={cardTheme === 'navy' ? 'primary' : 'secondary'}
                    size="sm"
                    onClick={() => setCardTheme('navy')}
                  >
                    {t.themeDarkBtn}
                  </Button>
                </div>

                <div className="space-y-2.5">
                  <Button
                    variant="primary"
                    size="lg"
                    fullWidth
                    onClick={handleDownloadPng}
                    leftIcon={<Download className="w-4 h-4" />}
                  >
                    {t.downloadBtn}
                  </Button>

                  <Button
                    variant="secondary"
                    size="lg"
                    fullWidth
                    onClick={handleNativeShare}
                    leftIcon={<Share2 className="w-4 h-4" />}
                  >
                    {t.shareBtn}
                  </Button>

                  <Button
                    variant="soft"
                    size="md"
                    fullWidth
                    onClick={handleCopyCaption}
                    leftIcon={<Copy className="w-4 h-4" />}
                  >
                    {t.copyCaptionBtn}
                  </Button>
                </div>
              </div>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
