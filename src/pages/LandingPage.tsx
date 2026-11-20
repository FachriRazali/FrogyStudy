import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BookOpen,
  Check,
  Compass,
  FileText,
  Flame,
  Languages,
  Moon,
  ShieldCheck,
  Sparkles,
  Sun,
  Swords,
} from 'lucide-react';
import heroStudyImg from '../assets/images/frogy_hero_study_1795115574220.jpg';
import bossPreviewImg from '../assets/images/frogy_boss_preview_1795115573479.jpg';
import { useApp } from '../context/AppContext';
import { APP_COPY } from '../lib/i18n';
import { FrogyLogo } from '../components/FrogyLogo';
import { FrogyMascot } from '../components/FrogyMascot';

export function LandingPage() {
  const { language, toggleLanguage, theme, toggleTheme, setAuthModalOpen, isFirebaseMode } = useApp();
  const t = APP_COPY[language].landing;
  const navT = APP_COPY[language].nav;

  const [previewIdx, setPreviewIdx] = useState(0);
  const activeTab = t.previewTabs[previewIdx] || t.previewTabs[0];

  const benefitIcons = [FileText, Compass, Swords];

  return (
    <div className="min-h-screen pond-canvas-bg text-[#0a192f] dark:text-[#e6f1ff] flex flex-col">
      {/* Clean 3-Zone Marketing Header */}
      <header className="sticky top-0 z-30 border-b border-[#c5d6ec] dark:border-[#233554] bg-[#e6f1ff]/95 dark:bg-[#172a45]/95 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          <Link
            to="/"
            className="flex items-center gap-2.5 whitespace-nowrap shrink-0"
          >
            <FrogyLogo size="md" />
            <span className="font-display text-lg font-bold tracking-tight text-[#0a192f] dark:text-[#e6f1ff]">
              Animal<span className="text-[#FF4081] dark:text-[#64ffda]">Study</span>
            </span>
          </Link>

          <nav className="hidden md:flex items-center gap-6 text-sm font-semibold text-[#324a6d] dark:text-[#a8b2d1]">
            <a href="#benefits" className="hover:text-[#0a192f] dark:hover:text-[#64ffda] transition-colors">
              {t.navFeatures}
            </a>
            <a href="#preview" className="hover:text-[#0a192f] dark:hover:text-[#64ffda] transition-colors">
              {t.navPreview}
            </a>
            <a href="#pricing" className="hover:text-[#0a192f] dark:hover:text-[#64ffda] transition-colors">
              {t.navPricing}
            </a>
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={toggleTheme}
              className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-[#c5d6ec] dark:border-[#233554] bg-white/85 dark:bg-[#0a192f]/85 text-[#172a45] dark:text-[#e6f1ff] hover:border-[#64ffda] cursor-pointer"
              aria-label={navT.toggleThemeAria}
            >
              {theme === 'light' ? (
                <Moon className="w-4 h-4" />
              ) : (
                <Sun className="w-4 h-4 text-[#fbbf24]" />
              )}
            </button>

            <button
              type="button"
              onClick={toggleLanguage}
              className="inline-flex h-9 items-center gap-1.5 px-2.5 rounded-xl border border-[#c5d6ec] dark:border-[#233554] bg-white/85 dark:bg-[#0a192f]/85 text-xs font-bold text-[#172a45] dark:text-[#e6f1ff] hover:border-[#64ffda] cursor-pointer"
              aria-label={language === 'id' ? 'Switch language to English' : 'Ganti bahasa ke Indonesia'}
            >
              <Languages className="w-3.5 h-3.5 text-[#0f766e] dark:text-[#64ffda]" />
              <span className="font-mono uppercase">{language}</span>
            </button>

            {!isFirebaseMode && (
              <button
                type="button"
                onClick={() => setAuthModalOpen(true)}
                className="hidden sm:inline-flex h-9 items-center px-3.5 rounded-xl border border-[#c5d6ec] dark:border-[#2e4a72] bg-white/85 dark:bg-[#0a192f]/85 text-xs font-semibold text-[#0a192f] dark:text-[#e6f1ff] hover:border-[#64ffda] cursor-pointer"
              >
                {t.navSignIn}
              </button>
            )}

            <Link
              to="/dashboard"
              className="inline-flex items-center gap-1.5 h-9 px-4 rounded-xl bg-[#FF4081] hover:bg-[#E73370] text-white text-xs sm:text-sm font-bold shadow-xs transition-colors whitespace-nowrap"
            >
              <span>{t.navTryFree}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        </div>
      </header>

      <main className="flex-1">
        {/* 1. HERO SECTION */}
        <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-10 sm:pt-16 pb-12 sm:pb-16">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-center">
            <div className="lg:col-span-6 space-y-5">
              <p className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#0f766e] dark:text-[#64ffda]">
                <Sparkles className="w-4 h-4 text-[#FF4081]" />
                <span>{t.heroBadge}</span>
              </p>

              <h1 className="font-display text-3xl sm:text-5xl font-bold tracking-tight text-[#0a192f] dark:text-[#e6f1ff] leading-[1.12]">
                {t.heroTitle}
              </h1>

              <p className="text-base sm:text-lg text-[#324a6d] dark:text-[#a8b2d1] leading-relaxed max-w-xl">
                {t.heroSubtitle}
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <Link
                  to="/dashboard"
                  className="inline-flex items-center justify-center gap-2 min-h-[48px] px-6 py-3 rounded-2xl bg-[#FF4081] hover:bg-[#E73370] text-white text-sm sm:text-base font-bold shadow-md transition-colors"
                >
                  <span>{t.heroPrimaryCta}</span>
                  <ArrowRight className="w-4 h-4" />
                </Link>

                <a
                  href="#preview"
                  className="inline-flex items-center justify-center gap-2 min-h-[48px] px-5 py-3 rounded-2xl border border-[#2e4a72] bg-white dark:bg-[#172a45] text-sm font-semibold text-[#0a192f] dark:text-[#e6f1ff] hover:border-[#64ffda] transition-colors"
                >
                  <BookOpen className="w-4 h-4 text-[#0f766e] dark:text-[#64ffda]" />
                  <span>{t.heroSecondaryCta}</span>
                </a>
              </div>

              <p className="text-xs font-medium text-[#4a6285] dark:text-[#a8b2d1]">
                {t.heroTrustNote}
              </p>
            </div>

            <div className="lg:col-span-6">
              <div className="relative rounded-3xl border border-[#b9cde8] dark:border-[#2e4a72] bg-white dark:bg-[#172a45] p-3 sm:p-4 shadow-xl">
                <div className="aspect-[4/3] w-full overflow-hidden rounded-2xl bg-[#edf4fc] dark:bg-[#0a192f]">
                  <img
                    src={heroStudyImg}
                    alt="Animal Study mascot studying happily at a desk with notebook and matcha"
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="mt-3 flex items-center justify-between gap-3 px-2 py-1 text-xs">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <FrogyMascot
                      mood="celebrating"
                      equippedHat="ribbon-bow"
                      equippedGlasses="reading-glasses"
                      size="xs"
                    />
                    <span className="font-semibold text-[#0a192f] dark:text-[#e6f1ff] truncate">
                      {language === 'id'
                        ? 'Baca & Catat · Ruang Fokus · Latihan Kuis'
                        : 'Read & Notes · Focus Room · Quiz Practice'}
                    </span>
                  </div>
                  <span className="font-mono font-bold text-[#0f766e] dark:text-[#64ffda] shrink-0">
                    Lv.4 · 420 XP
                  </span>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 2. THREE KEY BENEFITS (ASYMMETRIC BENTO GRID) */}
        <section id="benefits" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-16">
          <div className="max-w-2xl mb-8">
            <p className="text-xs font-bold uppercase tracking-wider text-[#0f766e] dark:text-[#64ffda]">
              {t.benefitsEyebrow}
            </p>
            <h2 className="font-display text-2xl sm:text-4xl font-bold text-[#0a192f] dark:text-[#e6f1ff] mt-1.5">
              {t.benefitsTitle}
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {t.benefits.map((item, idx) => {
              const Icon = benefitIcons[idx] || Sparkles;
              const accents = [
                'bg-[#FF4081]/14 text-[#D81B60] dark:text-[#FF8AB3]',
                'bg-[#0f766e]/14 text-[#0f766e] dark:bg-[#64ffda]/15 dark:text-[#64ffda]',
                'bg-[#0284c7]/14 text-[#0284c7] dark:bg-[#38bdf8]/18 dark:text-[#38bdf8]',
              ];
              return (
                <article
                  key={item.title}
                  className="rounded-3xl border border-[#c5d6ec] dark:border-[#233554] bg-white dark:bg-[#172a45] p-6 sm:p-7 flex flex-col justify-between gap-4"
                >
                  <div>
                    <div
                      className={`w-12 h-12 rounded-2xl flex items-center justify-center ${
                        accents[idx % accents.length]
                      }`}
                    >
                      <Icon className="w-6 h-6" />
                    </div>
                    <h3 className="font-display text-xl font-bold text-[#0a192f] dark:text-[#e6f1ff] mt-4">
                      {item.title}
                    </h3>
                    <p className="text-sm text-[#324a6d] dark:text-[#a8b2d1] mt-2 leading-relaxed">
                      {item.desc}
                    </p>
                  </div>
                </article>
              );
            })}
          </div>
        </section>

        {/* 3. INTERACTIVE APP PREVIEW SHOWCASE */}
        <section id="preview" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-16">
          <div className="rounded-3xl border border-[#b9cde8] dark:border-[#233554] bg-white dark:bg-[#172a45] p-5 sm:p-8 lg:p-10 shadow-sm">
            <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 mb-6">
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-[#0f766e] dark:text-[#64ffda]">
                  {t.previewEyebrow}
                </p>
                <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#0a192f] dark:text-[#e6f1ff] mt-1">
                  {t.previewTitle}
                </h2>
                <p className="text-sm text-[#324a6d] dark:text-[#a8b2d1] mt-1 max-w-xl">
                  {t.previewSubtitle}
                </p>
              </div>

              <div className="flex flex-wrap gap-1.5 p-1.5 rounded-2xl bg-[#e6f1ff] dark:bg-[#0a192f] border border-[#c5d6ec] dark:border-[#233554]">
                {t.previewTabs.map((tab, idx) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setPreviewIdx(idx)}
                    className={`min-h-[38px] px-3.5 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                      previewIdx === idx
                        ? 'bg-[#FF4081] text-white shadow-xs'
                        : 'text-[#324a6d] dark:text-[#a8b2d1] hover:text-[#0a192f] dark:hover:text-[#e6f1ff]'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
              <div className="lg:col-span-5 space-y-4">
                <h3 className="font-display text-xl sm:text-2xl font-bold text-[#0a192f] dark:text-[#e6f1ff]">
                  {activeTab.headline}
                </h3>
                <p className="text-sm text-[#324a6d] dark:text-[#a8b2d1] leading-relaxed">
                  {activeTab.desc}
                </p>
                <ul className="space-y-2.5 pt-1">
                  {activeTab.bullets.map((b) => (
                    <li
                      key={b}
                      className="flex items-start gap-2.5 text-sm text-[#0a192f] dark:text-[#e6f1ff]"
                    >
                      <Check className="w-4 h-4 text-[#0f766e] dark:text-[#64ffda] shrink-0 mt-0.5" />
                      <span>{b}</span>
                    </li>
                  ))}
                </ul>

                <div className="pt-2">
                  <Link
                    to={
                      activeTab.id === 'arena'
                        ? '/arena'
                        : activeTab.id === 'town'
                          ? '/lobby'
                          : '/dashboard'
                    }
                    className="inline-flex items-center gap-2 min-h-[42px] px-5 py-2.5 rounded-xl bg-[#0f766e] dark:bg-[#64ffda] text-white dark:text-[#0a192f] text-xs font-bold hover:opacity-90 transition-opacity"
                  >
                    <span>{t.heroPrimaryCta}</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                </div>
              </div>

              {/* Interactive Mockup Visual Stage */}
              <div className="lg:col-span-7">
                {activeTab.id === 'arena' ? (
                  <div className="rounded-2xl border border-[#c5d6ec] dark:border-[#2e4a72] bg-[#0a192f] overflow-hidden shadow-lg">
                    <div className="aspect-video w-full overflow-hidden">
                      <img
                        src={bossPreviewImg}
                        alt="Animal Study mascot practicing randomized quiz cards"
                        className="w-full h-full object-cover"
                      />
                    </div>
                  </div>
                ) : activeTab.id === 'town' ? (
                  <div className="rounded-2xl border border-[#c5d6ec] dark:border-[#2e4a72] bg-gradient-to-br from-[#e0f2fe] via-[#f0fdf4] to-[#fff1f2] dark:from-[#0a192f] dark:via-[#112240] dark:to-[#1d2e4d] p-5 sm:p-6 space-y-4">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-[#0f766e] dark:text-[#64ffda]">
                        {language === 'id' ? 'Ruang Fokus · Taman Sakura' : 'Focus Room · Sakura Park'}
                      </span>
                      <span className="inline-flex items-center gap-1.5 font-mono text-xs font-bold text-[#ea580c] dark:text-[#fb923c]">
                        <Flame className="w-3.5 h-3.5" />
                        Streak 14d · Shield Ready
                      </span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
                      <div className="flex items-center gap-3 p-4 rounded-2xl bg-white/90 dark:bg-[#172a45] border border-[#c5d6ec] dark:border-[#233554]">
                        <FrogyMascot
                          mood="studying"
                          equippedHat="headphones"
                          equippedBackground="sakura-garden"
                          size="md"
                        />
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-[#0a192f] dark:text-[#e6f1ff]">
                            Nadia · 24:12
                          </p>
                          <p className="text-[11px] text-[#324a6d] dark:text-[#a8b2d1] mt-0.5">
                            Lofi Sakura Rhodes · 72 BPM
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-3 p-4 rounded-2xl bg-white/90 dark:bg-[#172a45] border border-[#c5d6ec] dark:border-[#233554]">
                        <FrogyMascot
                          mood="happy"
                          equippedMascot="cat"
                          equippedHat="graduation-cap"
                          size="md"
                        />
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-[#0a192f] dark:text-[#e6f1ff]">
                            Raka · Kafe Matcha
                          </p>
                          <p className="text-[11px] text-[#324a6d] dark:text-[#a8b2d1] mt-0.5">
                            18 cheers received
                          </p>
                        </div>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="rounded-2xl border border-[#c5d6ec] dark:border-[#2e4a72] bg-[#edf4fc] dark:bg-[#0a192f] p-4 sm:p-6 space-y-4">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="rounded-xl border border-[#c5d6ec] dark:border-[#233554] bg-white dark:bg-[#172a45] p-4 space-y-2">
                        <p className="font-mono text-[11px] font-bold text-[#0284c7] dark:text-[#38bdf8]">
                          Algoritma Graf · PDF
                        </p>
                        <p className="text-sm font-bold text-[#0a192f] dark:text-[#e6f1ff]">
                          G = (V, E) · Dijkstra Shortest Path
                        </p>
                        <div className="p-2.5 rounded-lg bg-[#edf4fc] dark:bg-[#0a192f] font-mono text-[11px] text-[#0f766e] dark:text-[#64ffda]">
                          dist[source] = 0
                        </div>
                      </div>
                      <div className="rounded-xl border border-[#64ffda]/50 bg-white dark:bg-[#172a45] p-4 space-y-2">
                        <p className="text-[11px] font-bold text-[#FF4081]">
                          {language === 'id' ? 'Asisten Belajar · Panel Kanan' : 'Study Buddy · Right Panel'}
                        </p>
                        <p className="text-xs text-[#324a6d] dark:text-[#a8b2d1] leading-relaxed">
                          {language === 'id'
                            ? 'Ringkasan otomatis terstruktur lengkap dengan konsep inti, contoh graf, dan poin ujian!'
                            : 'Structured full summary with core definitions, graph walkthroughs, and exam takeaways!'}
                        </p>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </section>

        {/* 4. STUDENT TESTIMONIALS */}
        <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-16">
          <div className="max-w-2xl mb-8">
            <p className="text-xs font-bold uppercase tracking-wider text-[#0f766e] dark:text-[#64ffda]">
              {t.testimonialsEyebrow}
            </p>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#0a192f] dark:text-[#e6f1ff] mt-1.5">
              {t.testimonialsTitle}
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {t.testimonials.map((item) => (
              <blockquote
                key={item.name}
                className="rounded-3xl border border-[#c5d6ec] dark:border-[#233554] bg-white dark:bg-[#172a45] p-6 flex flex-col justify-between gap-5"
              >
                <p className="text-sm text-[#0a192f] dark:text-[#e6f1ff] leading-relaxed">
                  “{item.quote}”
                </p>
                <footer className="pt-4 border-t border-[#dbe7f7] dark:border-[#233554]">
                  <p className="font-display text-sm font-bold text-[#0a192f] dark:text-[#e6f1ff]">
                    {item.name}
                  </p>
                  <p className="text-xs text-[#4a6285] dark:text-[#a8b2d1] mt-0.5">
                    {item.role}
                  </p>
                </footer>
              </blockquote>
            ))}
          </div>
        </section>

        {/* 5. PRICING COMPARISON TABLE (FREE vs PREMIUM) */}
        <section id="pricing" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-16">
          <div className="text-center max-w-2xl mx-auto mb-10">
            <p className="text-xs font-bold uppercase tracking-wider text-[#0f766e] dark:text-[#64ffda]">
              {t.pricingEyebrow}
            </p>
            <h2 className="font-display text-2xl sm:text-4xl font-bold text-[#0a192f] dark:text-[#e6f1ff] mt-1.5">
              {t.pricingTitle}
            </h2>
            <p className="text-sm text-[#324a6d] dark:text-[#a8b2d1] mt-2">
              {t.pricingSubtitle}
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 max-w-4xl mx-auto">
            {/* Free Plan */}
            <article className="rounded-3xl border border-[#c5d6ec] dark:border-[#233554] bg-white dark:bg-[#172a45] p-6 sm:p-8 flex flex-col justify-between gap-6">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-display text-xl font-bold text-[#0a192f] dark:text-[#e6f1ff]">
                    {t.plans.free.name}
                  </h3>
                  <span className="px-2.5 py-1 rounded-lg bg-[#edf4fc] dark:bg-[#0a192f] text-[11px] font-semibold text-[#324a6d] dark:text-[#a8b2d1]">
                    {t.plans.free.badge}
                  </span>
                </div>

                <div className="mt-4 flex items-baseline gap-1.5">
                  <span className="font-display text-3xl sm:text-4xl font-bold text-[#0a192f] dark:text-[#e6f1ff]">
                    {t.plans.free.price}
                  </span>
                  <span className="text-xs text-[#4a6285] dark:text-[#a8b2d1]">
                    {t.plans.free.period}
                  </span>
                </div>

                <p className="text-xs sm:text-sm text-[#324a6d] dark:text-[#a8b2d1] mt-3 leading-relaxed">
                  {t.plans.free.desc}
                </p>

                <ul className="mt-5 space-y-2.5">
                  {t.plans.free.features.map((feat) => (
                    <li
                      key={feat}
                      className="flex items-start gap-2.5 text-xs sm:text-sm text-[#0a192f] dark:text-[#e6f1ff]"
                    >
                      <Check className="w-4 h-4 text-[#0f766e] dark:text-[#64ffda] shrink-0 mt-0.5" />
                      <span>{feat}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <Link
                to="/dashboard"
                className="w-full min-h-[46px] inline-flex items-center justify-center gap-2 rounded-xl border border-[#2e4a72] bg-[#edf4fc] dark:bg-[#0a192f] hover:border-[#64ffda] text-sm font-bold text-[#0a192f] dark:text-[#e6f1ff] transition-colors"
              >
                <span>{t.plans.free.cta}</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
            </article>

            {/* Premium Plan */}
            <article className="rounded-3xl border-2 border-[#FF4081] bg-gradient-to-b from-white to-[#fff5f9] dark:from-[#172a45] dark:to-[#1d223f] p-6 sm:p-8 flex flex-col justify-between gap-6 shadow-lg">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-display text-xl font-bold text-[#0a192f] dark:text-[#e6f1ff]">
                    {t.plans.premium.name}
                  </h3>
                  <span className="px-2.5 py-1 rounded-lg bg-[#FF4081] text-white text-[11px] font-bold">
                    {t.plans.premium.badge}
                  </span>
                </div>

                <div className="mt-4 flex items-baseline gap-1.5">
                  <span className="font-display text-3xl sm:text-4xl font-bold text-[#FF4081]">
                    {t.plans.premium.price}
                  </span>
                  <span className="text-xs text-[#4a6285] dark:text-[#a8b2d1]">
                    {t.plans.premium.period}
                  </span>
                </div>

                <p className="text-xs sm:text-sm text-[#324a6d] dark:text-[#a8b2d1] mt-3 leading-relaxed">
                  {t.plans.premium.desc}
                </p>

                <ul className="mt-5 space-y-2.5">
                  {t.plans.premium.features.map((feat) => (
                    <li
                      key={feat}
                      className="flex items-start gap-2.5 text-xs sm:text-sm text-[#0a192f] dark:text-[#e6f1ff]"
                    >
                      <ShieldCheck className="w-4 h-4 text-[#FF4081] shrink-0 mt-0.5" />
                      <span>{feat}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <Link
                to="/dashboard"
                className="w-full min-h-[46px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#FF4081] hover:bg-[#E73370] text-white text-sm font-bold transition-colors"
              >
                <span>{t.plans.premium.cta}</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
            </article>
          </div>
        </section>
      </main>

      {/* Clean Footer */}
      <footer className="border-t border-[#c5d6ec] dark:border-[#233554] bg-white/75 dark:bg-[#172a45]/75">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-[#4a6285] dark:text-[#a8b2d1]">
          <div className="flex items-center gap-2.5">
            <FrogyLogo size="sm" />
            <span className="font-display font-bold text-[#0a192f] dark:text-[#e6f1ff]">
              Animal Study
            </span>
            <span>·</span>
            <span>{t.footerTagline}</span>
          </div>
          <Link
            to="/dashboard"
            className="font-bold text-[#0f766e] dark:text-[#64ffda] hover:underline"
          >
            {t.footerOpenApp} →
          </Link>
        </div>
      </footer>
    </div>
  );
}
