import React, { useEffect, useState } from 'react';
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
import { AnimatePresence, motion } from 'motion/react';
import heroStudyImg from '../assets/images/frogy_hero_study_1795115574220.jpg';
import hunterPreviewImg from '../assets/images/frogy_boss_preview_1795115573479.jpg';
import { useApp } from '../context/AppContext';
import { useReducedMotionPref } from '../context/MotionPreferencesContext';
import { APP_COPY } from '../lib/i18n';
import { EASINGS, fadeUp, stagger } from '../lib/motion';
import { FrogyLogo } from '../components/FrogyLogo';
import { FrogyMascot } from '../components/FrogyMascot';
import { AnimatedText } from '../components/landing/AnimatedText';
import { Badge, Button, Card } from '../components/ui';

export function LandingPage() {
  const { language, toggleLanguage, theme, toggleTheme, setAuthModalOpen, isFirebaseMode } =
    useApp();
  const reducedMotion = useReducedMotionPref();
  const t = APP_COPY[language].landing;
  const navT = APP_COPY[language].nav;

  const [previewIdx, setPreviewIdx] = useState(0);
  const [heroSlideIdx, setHeroSlideIdx] = useState(0);
  const activeTab = t.previewTabs[previewIdx] || t.previewTabs[0];

  const benefitIcons = [FileText, Compass, Swords];
  const isEn = language === 'en';

  const heroSlides = isEn
    ? [
        {
          fullText: t.heroTitle,
          highlightPhrase: 'PDFs & Lecture Slides',
          calmPhrase: 'Stress.',
        },
        {
          fullText: 'Read Side-by-Side, Take Crisp Notes, and Stay in Deep Focus.',
          highlightPhrase: 'Read Side-by-Side,',
          calmPhrase: 'Deep Focus.',
        },
        {
          fullText: 'Turn Lecture Notes Into Flashcards, Quizzes, and Daily Streaks.',
          highlightPhrase: 'Flashcards, Quizzes,',
          calmPhrase: 'Daily Streaks.',
        },
      ]
    : [
        {
          fullText: t.heroTitle,
          highlightPhrase: 'PDF & Slide Kuliah',
          calmPhrase: 'Lebih Mudah',
        },
        {
          fullText: 'Baca Materi & Catat Berdampingan dalam Ruang Fokus Tenang.',
          highlightPhrase: 'Baca Materi & Catat',
          calmPhrase: 'Fokus Tenang.',
        },
        {
          fullText: 'Ubah Catatan Kuliah Jadi Kartu Hafalan & Kuis Seru Setiap Hari.',
          highlightPhrase: 'Kartu Hafalan & Kuis',
          calmPhrase: 'Setiap Hari.',
        },
      ];

  const activeHeroSlide = heroSlides[heroSlideIdx] || heroSlides[0];

  useEffect(() => {
    setHeroSlideIdx(0);
  }, [language]);

  useEffect(() => {
    const interval = window.setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      setHeroSlideIdx((prev) => (prev + 1) % heroSlides.length);
    }, 3200);
    return () => window.clearInterval(interval);
  }, [heroSlides.length]);

  return (
    <div className="min-h-screen pond-canvas-bg text-[var(--ink)] flex flex-col">
      {/* Warm Marketing Header */}
      <header className="sticky top-0 z-30 border-b border-[var(--line)] bg-[var(--surface)]/95 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-5 sm:px-8 h-16 flex items-center justify-between gap-4">
          <Link to="/" className="flex items-center gap-2.5 whitespace-nowrap shrink-0">
            <FrogyLogo size="md" />
            <span className="font-display text-[19px] font-semibold tracking-tight text-[var(--ink)]">
              Animal<span className="text-[var(--green)]">Study</span>
            </span>
          </Link>

          <nav className="hidden md:flex items-center gap-6 text-[14px] font-semibold text-[var(--muted)]">
            <a href="#benefits" className="hover:text-[var(--ink)] transition-colors">
              {t.navFeatures}
            </a>
            <a href="#preview" className="hover:text-[var(--ink)] transition-colors">
              {t.navPreview}
            </a>
            <a href="#pricing" className="hover:text-[var(--ink)] transition-colors">
              {t.navPricing}
            </a>
          </nav>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={toggleTheme}
              className="inline-flex h-10 w-10 items-center justify-center rounded-[12px] text-[var(--muted)] hover:text-[var(--ink)] hover:bg-[var(--soft)] transition-colors cursor-pointer"
              aria-label={navT.toggleThemeAria}
            >
              {theme === 'light' ? (
                <Moon className="w-4 h-4" />
              ) : (
                <Sun className="w-4 h-4 text-[var(--yellow)]" />
              )}
            </button>

            <button
              type="button"
              onClick={toggleLanguage}
              className="inline-flex h-10 items-center gap-1.5 px-3 rounded-[12px] text-[13px] font-semibold text-[var(--ink)] hover:bg-[var(--soft)] transition-colors cursor-pointer"
              aria-label={
                language === 'id' ? 'Switch language to English' : 'Ganti bahasa ke Indonesia'
              }
            >
              <Languages className="w-4 h-4 text-[var(--green)]" />
              <span className="uppercase">{language}</span>
            </button>

            {!isFirebaseMode && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setAuthModalOpen(true)}
                className="hidden sm:inline-flex"
              >
                {t.navSignIn}
              </Button>
            )}

            <Link to="/dashboard">
              <Button variant="primary" size="sm" rightIcon={<ArrowRight className="w-4 h-4" />}>
                {t.navTryFree}
              </Button>
            </Link>
          </div>
        </div>
      </header>

      <main className="flex-1">
        {/* 1. HERO SECTION */}
        <section className="max-w-7xl mx-auto px-5 sm:px-8 pt-10 sm:pt-16 pb-12 sm:pb-16">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-center">
            <div className="lg:col-span-6 space-y-5">
              <motion.div
                initial={reducedMotion ? { opacity: 1 } : { opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.3, ease: EASINGS.easeOut }}
              >
                <Badge variant="green">
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>{t.heroBadge}</span>
                </Badge>
              </motion.div>

              <div className="space-y-3">
                <div className="relative min-h-[120px] sm:min-h-[168px] flex items-center overflow-hidden py-1">
                  <AnimatePresence mode="popLayout" initial={false}>
                    <motion.h1
                      key={`${language}-${heroSlideIdx}`}
                      initial={reducedMotion ? { opacity: 0 } : { opacity: 0, x: 44 }}
                      animate={{ opacity: 1, x: 0 }}
                      exit={reducedMotion ? { opacity: 0 } : { opacity: 0, x: -44 }}
                      transition={{ duration: reducedMotion ? 0.16 : 0.38, ease: EASINGS.easeOut }}
                      style={{ willChange: 'transform, opacity' }}
                      className="font-display text-3xl sm:text-5xl font-semibold tracking-tight text-[var(--ink)] leading-[1.18] w-full"
                    >
                      <AnimatedText
                        variant="hero"
                        fullText={activeHeroSlide.fullText}
                        highlightPhrase={activeHeroSlide.highlightPhrase}
                        calmPhrase={activeHeroSlide.calmPhrase}
                      />
                    </motion.h1>
                  </AnimatePresence>
                </div>

                <div className="flex items-center gap-2" aria-label="Slide headline">
                  {heroSlides.map((slide, idx) => {
                    const active = idx === heroSlideIdx;
                    return (
                      <button
                        key={slide.fullText}
                        type="button"
                        onClick={() => setHeroSlideIdx(idx)}
                        aria-label={`Slide ${idx + 1}`}
                        aria-current={active ? 'true' : undefined}
                        className={`h-1.5 rounded-full transition-all duration-300 cursor-pointer ${
                          active
                            ? 'w-8 bg-[var(--green)]'
                            : 'w-2.5 bg-[var(--line)] hover:bg-[var(--muted)]/50'
                        }`}
                      />
                    );
                  })}
                </div>
              </div>

              <motion.p
                initial={reducedMotion ? { opacity: 1 } : { opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.36, delay: reducedMotion ? 0 : 0.72, ease: EASINGS.easeOut }}
                className="text-[16px] sm:text-[17px] text-[var(--muted)] leading-relaxed max-w-xl"
              >
                {t.heroSubtitle}
              </motion.p>

              <motion.div
                initial={reducedMotion ? { opacity: 1 } : { opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.36, delay: reducedMotion ? 0 : 0.85, ease: EASINGS.easeOut }}
                className="flex flex-wrap items-center gap-3 pt-1"
              >
                <Link to="/dashboard">
                  <Button
                    variant="primary"
                    size="lg"
                    rightIcon={
                      <motion.span
                        className="inline-flex"
                        animate={reducedMotion ? undefined : { x: [0, 4, 0] }}
                        transition={reducedMotion ? undefined : { duration: 0.65, delay: 1.25 }}
                      >
                        <ArrowRight className="w-4 h-4" />
                      </motion.span>
                    }
                  >
                    {t.heroPrimaryCta}
                  </Button>
                </Link>

                <a href="#preview">
                  <Button
                    variant="secondary"
                    size="lg"
                    leftIcon={<BookOpen className="w-4 h-4 text-[var(--green)]" />}
                  >
                    {t.heroSecondaryCta}
                  </Button>
                </a>
              </motion.div>

              <motion.p
                initial={reducedMotion ? { opacity: 1 } : { opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ duration: 0.32, delay: reducedMotion ? 0 : 0.95 }}
                className="text-[13px] font-medium text-[var(--muted)]"
              >
                {t.heroTrustNote}
              </motion.p>
            </div>

            <motion.div
              initial={reducedMotion ? { opacity: 1 } : { opacity: 0, y: 18, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              transition={{ duration: 0.45, delay: reducedMotion ? 0 : 0.35, ease: EASINGS.easeOut }}
              className="lg:col-span-6"
            >
              <Card padding="sm" className="shadow-[var(--shadow-soft)]">
                <div className="aspect-[4/3] w-full overflow-hidden rounded-[14px] bg-[var(--soft)]">
                  <img
                    src={heroStudyImg}
                    alt="Maskot AnimalStudy sedang belajar dengan nyaman"
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="mt-3 flex items-center justify-between gap-3 px-2 py-1 text-[13px]">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <FrogyMascot
                      mood="celebrating"
                      equippedHat="ribbon-bow"
                      equippedGlasses="reading-glasses"
                      size="xs"
                    />
                    <span className="font-semibold text-[var(--ink)] truncate">
                      {language === 'id'
                        ? 'Baca & Catat · Ruang Fokus · Latihan Kuis'
                        : 'Read & Notes · Focus Room · Quiz Practice'}
                    </span>
                  </div>
                  <span className="font-semibold text-[var(--green-dark)] shrink-0 tabular-nums">
                    Lv.4 · 420 XP
                  </span>
                </div>
              </Card>
            </motion.div>
          </div>
        </section>

        {/* 2. THREE KEY BENEFITS */}
        <motion.section
          id="benefits"
          initial={reducedMotion ? undefined : 'hidden'}
          whileInView={reducedMotion ? undefined : 'visible'}
          viewport={{ once: true, amount: 0.25 }}
          variants={stagger(0.08)}
          className="max-w-7xl mx-auto px-5 sm:px-8 py-12 sm:py-16"
        >
          <motion.div variants={fadeUp} className="max-w-2xl mb-8">
            <p className="text-[13px] font-semibold uppercase tracking-wider text-[var(--green)]">
              {t.benefitsEyebrow}
            </p>
            <h2 className="font-display text-2xl sm:text-4xl font-semibold text-[var(--ink)] mt-1.5">
              {t.benefitsTitle}
            </h2>
          </motion.div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {t.benefits.map((item, idx) => {
              const Icon = benefitIcons[idx] || Sparkles;
              const accents = [
                'bg-[var(--pink-light)] text-[var(--pink)]',
                'bg-[var(--green-light)] text-[var(--green)]',
                'bg-[var(--blue-light)] text-[var(--blue)]',
              ];
              return (
                <motion.div key={item.title} variants={fadeUp} className="flex">
                  <Card padding="lg" hoverable className="flex flex-col justify-between gap-4 w-full">
                    <div>
                      <div
                        className={`w-12 h-12 rounded-[14px] flex items-center justify-center ${
                          accents[idx % accents.length]
                        }`}
                      >
                        <Icon className="w-6 h-6" />
                      </div>
                      <h3 className="font-display text-[20px] font-semibold text-[var(--ink)] mt-4">
                        {item.title}
                      </h3>
                      <p className="text-[14px] text-[var(--muted)] mt-2 leading-relaxed">
                        {item.desc}
                      </p>
                    </div>
                  </Card>
                </motion.div>
              );
            })}
          </div>
        </motion.section>

        {/* 3. INTERACTIVE APP PREVIEW SHOWCASE */}
        <section id="preview" className="max-w-7xl mx-auto px-5 sm:px-8 py-12 sm:py-16 overflow-hidden">
          <Card padding="lg" className="sm:p-8 lg:p-10">
            <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 mb-6">
              <div>
                <p className="text-[13px] font-semibold uppercase tracking-wider text-[var(--green)]">
                  {t.previewEyebrow}
                </p>
                <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[var(--ink)] mt-1 leading-snug">
                  <AnimatedText
                    variant="assemble"
                    fullText={t.previewTitle}
                    assemblePhrase={isEn ? 'Everything You Need' : 'Semua Alat Belajar'}
                    restPhrase={
                      isEn ? 'in One Clean Workspace' : 'dalam Satu Tempat yang Rapi'
                    }
                    shineWord={isEn ? 'Clean' : 'Rapi'}
                  />
                </h2>
                <p className="text-[14px] text-[var(--muted)] mt-1 max-w-xl">
                  {t.previewSubtitle}
                </p>
              </div>

              <div className="flex flex-wrap gap-1.5 p-1 rounded-[14px] bg-[var(--soft)] border border-[var(--line)]">
                {t.previewTabs.map((tab, idx) => {
                  const isActive = previewIdx === idx;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setPreviewIdx(idx)}
                      className={`relative min-h-[38px] px-3.5 py-2 rounded-[10px] text-[13px] font-semibold transition-colors cursor-pointer ${
                        isActive ? 'text-[var(--ink)]' : 'text-[var(--muted)] hover:text-[var(--ink)]'
                      }`}
                    >
                      {isActive && (
                        <motion.span
                          layoutId="landing-preview-tab"
                          transition={reducedMotion ? { duration: 0.01 } : EASINGS.spring}
                          className="absolute inset-0 rounded-[10px] bg-[var(--surface)] shadow-[var(--shadow-card)]"
                        />
                      )}
                      <span className="relative z-10">{tab.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <AnimatePresence mode="wait">
              <motion.div
                key={activeTab.id}
                initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: -6 }}
                transition={{ duration: 0.2, ease: EASINGS.easeOut }}
                className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center"
              >
              <div className="lg:col-span-5 space-y-4">
                <h3 className="font-display text-xl sm:text-2xl font-semibold text-[var(--ink)]">
                  {activeTab.headline}
                </h3>
                <p className="text-[14px] text-[var(--muted)] leading-relaxed">{activeTab.desc}</p>
                <ul className="space-y-2.5 pt-1">
                  {activeTab.bullets.map((b) => (
                    <li
                      key={b}
                      className="flex items-start gap-2.5 text-[14px] text-[var(--ink)]"
                    >
                      <Check className="w-4 h-4 text-[var(--green)] shrink-0 mt-0.5" />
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
                  >
                    <Button variant="primary" size="md" rightIcon={<ArrowRight className="w-4 h-4" />}>
                      {t.heroPrimaryCta}
                    </Button>
                  </Link>
                </div>
              </div>

              <div className="lg:col-span-7">
                {activeTab.id === 'arena' ? (
                  <div className="rounded-[18px] border border-[var(--line)] overflow-hidden">
                    <div className="aspect-video w-full overflow-hidden">
                      <img
                        src={hunterPreviewImg}
                        alt={
                          language === 'id'
                            ? 'Latihan kuis, kartu hafalan, dan Mode Hunter di AnimalStudy'
                            : 'Quizzes, flashcards, and Hunter Mode in AnimalStudy'
                        }
                        className="w-full h-full object-cover"
                      />
                    </div>
                  </div>
                ) : activeTab.id === 'town' ? (
                  <Card tone="green" padding="lg" className="space-y-4">
                    <div className="flex items-center justify-between">
                      <span className="text-[13px] font-semibold text-[var(--green-dark)]">
                        {language === 'id' ? 'Ruang Fokus · Taman' : 'Focus Room · Garden'}
                      </span>
                      <span className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[#D97706] tabular-nums">
                        <Flame className="w-4 h-4" />
                        Streak 14 hari
                      </span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
                      <div className="flex items-center gap-3 p-4 rounded-[16px] bg-[var(--surface)] border border-[var(--line)]">
                        <FrogyMascot
                          mood="studying"
                          equippedHat="headphones"
                          equippedBackground="sakura-garden"
                          size="md"
                        />
                        <div className="min-w-0">
                          <p className="text-[14px] font-semibold text-[var(--ink)] tabular-nums">
                            Nadia · 24:12
                          </p>
                          <p className="text-[12px] text-[var(--muted)] mt-0.5">
                            Lofi Taman · Suara Hujan
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-3 p-4 rounded-[16px] bg-[var(--surface)] border border-[var(--line)]">
                        <FrogyMascot
                          mood="happy"
                          equippedMascot="cat"
                          equippedHat="graduation-cap"
                          size="md"
                        />
                        <div className="min-w-0">
                          <p className="text-[14px] font-semibold text-[var(--ink)]">
                            Raka · Kafe Matcha
                          </p>
                          <p className="text-[12px] text-[var(--muted)] mt-0.5">
                            18 semangat diterima
                          </p>
                        </div>
                      </div>
                    </div>
                  </Card>
                ) : (
                  <Card tone="soft" padding="lg" className="space-y-4">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <Card padding="md" className="space-y-2">
                        <Badge variant="pink">PDF · Algoritma Graf</Badge>
                        <p className="text-[15px] font-semibold text-[var(--ink)]">
                          G = (V, E) · Dijkstra Shortest Path
                        </p>
                        <div className="p-2.5 rounded-[10px] bg-[var(--soft)] font-mono text-[12px] text-[var(--green-dark)]">
                          dist[source] = 0
                        </div>
                      </Card>
                      <Card padding="md" className="space-y-2">
                        <p className="text-[12px] font-semibold text-[var(--green-dark)]">
                          {language === 'id'
                            ? 'Catatanku · ✓ Tersimpan otomatis'
                            : 'My Notes · ✓ Auto-saved'}
                        </p>
                        <p className="text-[13px] text-[var(--muted)] leading-relaxed">
                          {language === 'id'
                            ? 'Ringkasan terstruktur lengkap dengan konsep inti, contoh graf, dan poin ujian.'
                            : 'Structured summary with core definitions, graph walkthroughs, and exam takeaways.'}
                        </p>
                      </Card>
                    </div>
                  </Card>
                )}
              </div>
              </motion.div>
            </AnimatePresence>
          </Card>
        </section>

        {/* 4. TESTIMONIALS */}
        <motion.section
          initial={reducedMotion ? undefined : 'hidden'}
          whileInView={reducedMotion ? undefined : 'visible'}
          viewport={{ once: true, amount: 0.25 }}
          variants={stagger(0.08)}
          className="max-w-7xl mx-auto px-5 sm:px-8 py-12 sm:py-16"
        >
          <div className="max-w-2xl mb-8">
            <p className="text-[13px] font-semibold uppercase tracking-wider text-[var(--green)]">
              {t.testimonialsEyebrow}
            </p>
            <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[var(--ink)] mt-1.5 leading-snug">
              <AnimatedText
                variant="stickers"
                fullText={t.testimonialsTitle}
                introPhrase={isEn ? 'Trusted for' : 'Dipakai'}
                stickers={
                  isEn
                    ? ['Midterms,', 'Finals,', 'Daily Study']
                    : ['Pelajar', 'Mahasiswa', 'Setiap Hari']
                }
              />
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {t.testimonials.map((item) => (
              <motion.div key={item.name} variants={fadeUp} className="flex">
                <Card padding="lg" hoverable className="flex flex-col justify-between gap-5 w-full">
                  <p className="text-[15px] text-[var(--ink)] leading-relaxed">“{item.quote}”</p>
                  <footer className="pt-4 border-t border-[var(--line)]">
                    <p className="font-display text-[15px] font-semibold text-[var(--ink)]">
                      {item.name}
                    </p>
                    <p className="text-[13px] text-[var(--muted)] mt-0.5">{item.role}</p>
                  </footer>
                </Card>
              </motion.div>
            ))}
          </div>
        </motion.section>

        {/* 5. PRICING */}
        <motion.section
          id="pricing"
          initial={reducedMotion ? undefined : 'hidden'}
          whileInView={reducedMotion ? undefined : 'visible'}
          viewport={{ once: true, amount: 0.2 }}
          variants={fadeUp}
          className="max-w-7xl mx-auto px-5 sm:px-8 py-12 sm:py-16"
        >
          <div className="text-center max-w-2xl mx-auto mb-10">
            <p className="text-[13px] font-semibold uppercase tracking-wider text-[var(--green)]">
              {t.pricingEyebrow}
            </p>
            <h2 className="font-display text-2xl sm:text-4xl font-semibold text-[var(--ink)] mt-1.5">
              {t.pricingTitle}
            </h2>
            <p className="text-[15px] text-[var(--muted)] mt-2">{t.pricingSubtitle}</p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 max-w-4xl mx-auto">
            <Card padding="lg" className="flex flex-col justify-between gap-6">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-display text-[20px] font-semibold text-[var(--ink)]">
                    {t.plans.free.name}
                  </h3>
                  <Badge variant="neutral">{t.plans.free.badge}</Badge>
                </div>

                <div className="mt-4 flex items-baseline gap-1.5">
                  <span className="font-display text-3xl sm:text-4xl font-semibold text-[var(--ink)]">
                    {t.plans.free.price}
                  </span>
                  <span className="text-[13px] text-[var(--muted)]">{t.plans.free.period}</span>
                </div>

                <p className="text-[14px] text-[var(--muted)] mt-3 leading-relaxed">
                  {t.plans.free.desc}
                </p>

                <ul className="mt-5 space-y-2.5">
                  {t.plans.free.features.map((feat) => (
                    <li
                      key={feat}
                      className="flex items-start gap-2.5 text-[14px] text-[var(--ink)]"
                    >
                      <Check className="w-4 h-4 text-[var(--green)] shrink-0 mt-0.5" />
                      <span>{feat}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <Link to="/dashboard">
                <Button
                  variant="secondary"
                  size="lg"
                  fullWidth
                  rightIcon={<ArrowRight className="w-4 h-4" />}
                >
                  {t.plans.free.cta}
                </Button>
              </Link>
            </Card>

            <Card
              tone="green"
              padding="lg"
              className="flex flex-col justify-between gap-6 border-[var(--green)]"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-display text-[20px] font-semibold text-[var(--ink)]">
                    {t.plans.premium.name}
                  </h3>
                  <Badge variant="green">{t.plans.premium.badge}</Badge>
                </div>

                <div className="mt-4 flex items-baseline gap-1.5">
                  <span className="font-display text-3xl sm:text-4xl font-semibold text-[var(--green-dark)]">
                    {t.plans.premium.price}
                  </span>
                  <span className="text-[13px] text-[var(--muted)]">{t.plans.premium.period}</span>
                </div>

                <p className="text-[14px] text-[var(--muted)] mt-3 leading-relaxed">
                  {t.plans.premium.desc}
                </p>

                <ul className="mt-5 space-y-2.5">
                  {t.plans.premium.features.map((feat) => (
                    <li
                      key={feat}
                      className="flex items-start gap-2.5 text-[14px] text-[var(--ink)]"
                    >
                      <ShieldCheck className="w-4 h-4 text-[var(--green)] shrink-0 mt-0.5" />
                      <span>{feat}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <Link to="/dashboard">
                <Button
                  variant="primary"
                  size="lg"
                  fullWidth
                  rightIcon={<ArrowRight className="w-4 h-4" />}
                >
                  {t.plans.premium.cta}
                </Button>
              </Link>
            </Card>
          </div>
        </motion.section>
      </main>

      <footer className="border-t border-[var(--line)] bg-[var(--surface)]">
        <div className="max-w-7xl mx-auto px-5 sm:px-8 py-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-[13px] text-[var(--muted)]">
          <div className="flex items-center gap-2.5">
            <FrogyLogo size="sm" />
            <span className="font-display font-semibold text-[var(--ink)]">AnimalStudy</span>
            <span>·</span>
            <span>{t.footerTagline}</span>
          </div>
          <div className="flex items-center gap-4">
            <Link to="/privasi" className="font-medium hover:text-[var(--ink)] hover:underline">
              {language === 'id' ? 'Kebijakan Privasi' : 'Privacy Policy'}
            </Link>
            <Link to="/dashboard" className="font-semibold text-[var(--green)] hover:underline">
              {t.footerOpenApp} →
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
