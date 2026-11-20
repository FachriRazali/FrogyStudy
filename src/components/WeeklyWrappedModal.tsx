import React, { useState } from 'react';
import { Download, Share2, Copy, X, Sparkles, Flame, Trophy, BookCheck } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { useApp } from '../context/AppContext';
import { APP_COPY } from '../lib/i18n';
import { FrogyMascot } from './FrogyMascot';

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

function drawVectorFrogyOnCanvas(ctx: CanvasRenderingContext2D, cx: number, cy: number, scale: number) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(scale, scale);

  // Subtle glow pond
  ctx.fillStyle = 'rgba(100, 255, 218, 0.16)';
  ctx.beginPath();
  ctx.ellipse(0, 62, 108, 26, 0, 0, Math.PI * 2);
  ctx.fill();

  // Body
  ctx.fillStyle = '#53B774';
  ctx.beginPath();
  ctx.ellipse(0, 26, 68, 48, 0, 0, Math.PI * 2);
  ctx.fill();

  // Belly
  ctx.fillStyle = '#E8F7E3';
  ctx.beginPath();
  ctx.ellipse(0, 34, 44, 30, 0, 0, Math.PI * 2);
  ctx.fill();

  // Head
  ctx.fillStyle = '#62C783';
  ctx.beginPath();
  ctx.ellipse(0, -18, 62, 42, 0, 0, Math.PI * 2);
  ctx.fill();

  // Eye bumps
  ctx.fillStyle = '#62C783';
  ctx.beginPath();
  ctx.arc(-28, -50, 20, 0, Math.PI * 2);
  ctx.arc(28, -50, 20, 0, Math.PI * 2);
  ctx.fill();

  // Whites
  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath();
  ctx.arc(-28, -50, 14, 0, Math.PI * 2);
  ctx.arc(28, -50, 14, 0, Math.PI * 2);
  ctx.fill();

  // Pupils
  ctx.fillStyle = '#0A192F';
  ctx.beginPath();
  ctx.arc(-26, -50, 7, 0, Math.PI * 2);
  ctx.arc(26, -50, 7, 0, Math.PI * 2);
  ctx.fill();

  // Sparkle eye dots
  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath();
  ctx.arc(-29, -53, 2.5, 0, Math.PI * 2);
  ctx.arc(23, -53, 2.5, 0, Math.PI * 2);
  ctx.fill();

  // Cheeks
  ctx.fillStyle = 'rgba(255, 107, 157, 0.72)';
  ctx.beginPath();
  ctx.ellipse(-38, -16, 11, 6, 0, 0, Math.PI * 2);
  ctx.ellipse(38, -16, 11, 6, 0, 0, Math.PI * 2);
  ctx.fill();

  // Smile
  ctx.strokeStyle = '#0A192F';
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(0, -18, 18, 0.2 * Math.PI, 0.8 * Math.PI);
  ctx.stroke();

  // Pink bow accessory
  ctx.fillStyle = '#FF4081';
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

  const isNavy = opts.theme === 'navy';
  const grad = ctx.createLinearGradient(0, 0, W, H);
  if (isNavy) {
    grad.addColorStop(0, '#0A192F');
    grad.addColorStop(0.55, '#112240');
    grad.addColorStop(1, '#1A3359');
  } else {
    grad.addColorStop(0, '#FFF1F7');
    grad.addColorStop(0.55, '#FFE4F0');
    grad.addColorStop(1, '#E6F1FF');
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  // Subtle geometric accents
  ctx.strokeStyle = isNavy ? 'rgba(100, 255, 218, 0.14)' : 'rgba(255, 64, 129, 0.15)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(920, 220, 220, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(140, 1680, 260, 0, Math.PI * 2);
  ctx.stroke();

  // Top badge
  drawRoundedRect(ctx, 270, 120, 540, 62, 31);
  ctx.fillStyle = isNavy ? 'rgba(100, 255, 218, 0.14)' : 'rgba(255, 64, 129, 0.14)';
  ctx.fill();
  ctx.fillStyle = isNavy ? '#64FFDA' : '#D81B60';
  ctx.font = '700 24px Inter, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(opts.badgeText, W / 2, 160);

  // User title
  ctx.fillStyle = isNavy ? '#E6F1FF' : '#0A192F';
  ctx.font = '800 54px Inter, sans-serif';
  ctx.fillText(opts.userName, W / 2, 268);

  // Frogy mascot illustration
  drawVectorFrogyOnCanvas(ctx, W / 2, 470, 1.9);

  // Hero Focus Hours Card
  drawRoundedRect(ctx, 90, 670, W - 180, 310, 44);
  ctx.fillStyle = isNavy ? 'rgba(23, 42, 69, 0.92)' : 'rgba(255, 255, 255, 0.92)';
  ctx.fill();
  ctx.strokeStyle = isNavy ? '#2E4A72' : '#FBCFE8';
  ctx.lineWidth = 3;
  ctx.stroke();

  ctx.fillStyle = isNavy ? '#A8B2D1' : '#4A6285';
  ctx.font = '600 32px Inter, sans-serif';
  ctx.fillText(opts.focusHeadline, W / 2, 755);

  ctx.fillStyle = isNavy ? '#64FFDA' : '#FF4081';
  ctx.font = '800 112px Inter, sans-serif';
  ctx.fillText(opts.hoursLabel, W / 2, 900);

  // 2x2 Metrics Bento Grid
  const boxW = (W - 220) / 2;
  const boxH = 225;
  const cards = [
    {
      x: 90,
      y: 1025,
      label: opts.streakLabel,
      value: `${opts.bestStreak}d`,
      color: '#F59E0B',
    },
    {
      x: 130 + boxW,
      y: 1025,
      label: opts.levelLabel,
      value: `Lv.${opts.level}`,
      color: '#FF4081',
    },
    {
      x: 90,
      y: 1290,
      label: opts.materialsLabel,
      value: `${opts.completedFiles}`,
      color: isNavy ? '#38BDF8' : '#0284C7',
    },
    {
      x: 130 + boxW,
      y: 1290,
      label: opts.topSubjectLabel,
      value: opts.topSubject.length > 14 ? `${opts.topSubject.slice(0, 13)}…` : opts.topSubject,
      color: isNavy ? '#64FFDA' : '#0F766E',
    },
  ];

  for (const c of cards) {
    drawRoundedRect(ctx, c.x, c.y, boxW, boxH, 36);
    ctx.fillStyle = isNavy ? 'rgba(17, 34, 64, 0.92)' : 'rgba(255, 255, 255, 0.9)';
    ctx.fill();
    ctx.strokeStyle = isNavy ? '#233554' : '#C5D6EC';
    ctx.lineWidth = 2.5;
    ctx.stroke();

    ctx.fillStyle = isNavy ? '#A8B2D1' : '#4A6285';
    ctx.font = '600 28px Inter, sans-serif';
    ctx.fillText(c.label, c.x + boxW / 2, c.y + 78);

    ctx.fillStyle = c.color;
    ctx.font = c.value.length > 8 ? '800 40px Inter, sans-serif' : '800 62px Inter, sans-serif';
    ctx.fillText(c.value, c.x + boxW / 2, c.y + 162);
  }

  // Footer
  ctx.fillStyle = isNavy ? '#CCD6F6' : '#324A6D';
  ctx.font = '600 32px Inter, sans-serif';
  ctx.fillText(opts.tagline, W / 2, 1665);

  ctx.fillStyle = isNavy ? '#64FFDA' : '#FF4081';
  ctx.font = '800 38px Inter, sans-serif';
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
  const [cardTheme, setCardTheme] = useState<CardTheme>('navy');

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
        ? `My Animal Study Weekly Wrapped: ${hoursLabel} focused, ${bestStreak}-day streak, Lv.${user?.level ?? 1} on ${topSubject}! #AnimalStudy #StudyWithMe`
        : `Weekly Wrapped Animal Study minggu ini: ${hoursLabel} fokus, streak ${bestStreak} hari, Lv.${user?.level ?? 1} di ${topSubject}! #AnimalStudy #BelajarBareng`;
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
            title: 'Animal Study Weekly Wrapped',
            text: `${hoursLabel} · Streak ${bestStreak}d`,
            files: [file],
          });
          return;
        }
      } catch {
        // fallback to PNG download
      }
    }
    handleDownloadPng();
  };

  if (!user) return null;

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-[#040c18]/75 backdrop-blur-xs overflow-y-auto">
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 14 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 12 }}
            className="w-full max-w-2xl rounded-3xl border border-[#c5d6ec] dark:border-[#2e4a72] bg-white dark:bg-[#172a45] p-5 sm:p-6 shadow-2xl my-auto"
          >
            <div className="flex items-start justify-between gap-3 mb-4">
              <div>
                <h2 className="font-display text-xl font-bold text-[#0a192f] dark:text-[#e6f1ff]">
                  {t.title}
                </h2>
                <p className="text-xs text-[#4a6285] dark:text-[#a8b2d1] mt-0.5">{t.subtitle}</p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label={t.closeAria}
                className="p-2 rounded-xl text-[#4a6285] dark:text-[#a8b2d1] hover:bg-[#edf4fc] dark:hover:bg-[#0a192f] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-center">
              {/* 9:16 Live Preview Card */}
              <div className="md:col-span-6 flex justify-center">
                <div
                  className={`w-[250px] aspect-[9/16] rounded-[28px] p-4 flex flex-col justify-between border shadow-lg relative overflow-hidden ${
                    cardTheme === 'navy'
                      ? 'bg-gradient-to-br from-[#0A192F] via-[#112240] to-[#1A3359] border-[#2E4A72] text-[#E6F1FF]'
                      : 'bg-gradient-to-br from-[#FFF1F7] via-[#FFE4F0] to-[#E6F1FF] border-[#FBCFE8] text-[#0A192F]'
                  }`}
                >
                  <div className="text-center space-y-1.5 relative z-10">
                    <span
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[9px] font-bold tracking-wider ${
                        cardTheme === 'navy'
                          ? 'bg-[#64ffda]/15 text-[#64ffda]'
                          : 'bg-[#FF4081]/15 text-[#D81B60]'
                      }`}
                    >
                      <Sparkles className="w-2.5 h-2.5" />
                      <span>{t.badge}</span>
                    </span>
                    <p className="font-display text-sm font-extrabold truncate">{user.name}</p>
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
                    className={`rounded-2xl p-3 text-center border relative z-10 ${
                      cardTheme === 'navy'
                        ? 'bg-[#172a45]/90 border-[#2e4a72]'
                        : 'bg-white/90 border-[#FBCFE8]'
                    }`}
                  >
                    <p
                      className={`text-[10px] font-semibold ${
                        cardTheme === 'navy' ? 'text-[#a8b2d1]' : 'text-[#4a6285]'
                      }`}
                    >
                      {t.focusHeadline}
                    </p>
                    <p
                      className={`font-mono text-2xl font-extrabold tabular-nums mt-0.5 ${
                        cardTheme === 'navy' ? 'text-[#64ffda]' : 'text-[#FF4081]'
                      }`}
                    >
                      {hoursLabel}
                    </p>
                  </div>

                  <div className="grid grid-cols-2 gap-2 relative z-10">
                    <div
                      className={`rounded-xl p-2 text-center border ${
                        cardTheme === 'navy'
                          ? 'bg-[#112240]/90 border-[#233554]'
                          : 'bg-white/85 border-[#c5d6ec]'
                      }`}
                    >
                      <p className="text-[9px] opacity-75 flex items-center justify-center gap-1">
                        <Flame className="w-2.5 h-2.5 text-[#f59e0b]" />
                        {t.streakLabel}
                      </p>
                      <p className="font-mono text-sm font-bold tabular-nums text-[#f59e0b]">
                        {bestStreak}d
                      </p>
                    </div>
                    <div
                      className={`rounded-xl p-2 text-center border ${
                        cardTheme === 'navy'
                          ? 'bg-[#112240]/90 border-[#233554]'
                          : 'bg-white/85 border-[#c5d6ec]'
                      }`}
                    >
                      <p className="text-[9px] opacity-75 flex items-center justify-center gap-1">
                        <Trophy className="w-2.5 h-2.5 text-[#FF4081]" />
                        {t.levelLabel}
                      </p>
                      <p className="font-mono text-sm font-bold tabular-nums text-[#FF4081]">
                        Lv.{user.level}
                      </p>
                    </div>
                    <div
                      className={`rounded-xl p-2 text-center border ${
                        cardTheme === 'navy'
                          ? 'bg-[#112240]/90 border-[#233554]'
                          : 'bg-white/85 border-[#c5d6ec]'
                      }`}
                    >
                      <p className="text-[9px] opacity-75 flex items-center justify-center gap-1">
                        <BookCheck className="w-2.5 h-2.5 text-[#38bdf8]" />
                        {t.materialsLabel}
                      </p>
                      <p className="font-mono text-sm font-bold tabular-nums text-[#38bdf8]">
                        {completedFiles}
                      </p>
                    </div>
                    <div
                      className={`rounded-xl p-2 text-center border ${
                        cardTheme === 'navy'
                          ? 'bg-[#112240]/90 border-[#233554]'
                          : 'bg-white/85 border-[#c5d6ec]'
                      }`}
                    >
                      <p className="text-[9px] opacity-75 truncate">{t.topSubjectLabel}</p>
                      <p
                        className={`text-[11px] font-bold truncate ${
                          cardTheme === 'navy' ? 'text-[#64ffda]' : 'text-[#0f766e]'
                        }`}
                      >
                        {topSubject}
                      </p>
                    </div>
                  </div>

                  <div className="text-center relative z-10">
                    <p className="text-[10px] opacity-80">{t.tagline}</p>
                    <p
                      className={`text-[11px] font-extrabold ${
                        cardTheme === 'navy' ? 'text-[#64ffda]' : 'text-[#FF4081]'
                      }`}
                    >
                      animalstudy.app
                    </p>
                  </div>
                </div>
              </div>

              {/* Theme & Share Actions */}
              <div className="md:col-span-6 space-y-4">
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setCardTheme('navy')}
                    className={`min-h-[40px] px-3 py-2 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                      cardTheme === 'navy'
                        ? 'bg-[#0a192f] text-[#64ffda] border-[#64ffda]'
                        : 'bg-[#edf4fc] dark:bg-[#0a192f] text-[#324a6d] dark:text-[#a8b2d1] border-[#c5d6ec] dark:border-[#233554]'
                    }`}
                  >
                    {t.themeDarkBtn}
                  </button>
                  <button
                    type="button"
                    onClick={() => setCardTheme('sakura')}
                    className={`min-h-[40px] px-3 py-2 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                      cardTheme === 'sakura'
                        ? 'bg-[#FF4081] text-white border-[#FF4081]'
                        : 'bg-[#edf4fc] dark:bg-[#0a192f] text-[#324a6d] dark:text-[#a8b2d1] border-[#c5d6ec] dark:border-[#233554]'
                    }`}
                  >
                    {t.themeSakuraBtn}
                  </button>
                </div>

                <div className="space-y-2.5">
                  <button
                    type="button"
                    onClick={handleDownloadPng}
                    className="w-full inline-flex items-center justify-center gap-2 min-h-[44px] px-5 py-2.5 rounded-xl bg-[#FF4081] hover:bg-[#E73370] text-white text-sm font-bold shadow-xs transition-colors cursor-pointer"
                  >
                    <Download className="w-4 h-4" />
                    <span>{t.downloadBtn}</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleNativeShare}
                    className="w-full inline-flex items-center justify-center gap-2 min-h-[44px] px-5 py-2.5 rounded-xl bg-[#0f766e] dark:bg-[#64ffda] text-white dark:text-[#0a192f] text-sm font-bold transition-opacity hover:opacity-95 cursor-pointer"
                  >
                    <Share2 className="w-4 h-4" />
                    <span>{t.shareBtn}</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleCopyCaption}
                    className="w-full inline-flex items-center justify-center gap-2 min-h-[42px] px-4 py-2 rounded-xl border border-[#c5d6ec] dark:border-[#2e4a72] bg-[#edf4fc] dark:bg-[#0a192f] text-xs font-bold text-[#0a192f] dark:text-[#e6f1ff] hover:border-[#64ffda] transition-colors cursor-pointer"
                  >
                    <Copy className="w-4 h-4" />
                    <span>{t.copyCaptionBtn}</span>
                  </button>
                </div>
              </div>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
