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
import { Badge, Button, Card } from '../components/ui';

export function LandingPage() {
  const { language, toggleLanguage, theme, toggleTheme, setAuthModalOpen, isFirebaseMode } =
    useApp();
  const t = APP_COPY[language].landing;
  const navT = APP_COPY[language].nav;

  const [previewIdx, setPreviewIdx] = useState(0);
  const activeTab = t.previewTabs[previewIdx] || t.previewTabs[0];

  const benefitIcons = [FileText, Compass, Swords];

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
              <Badge variant="green">
                <Sparkles className="w-3.5 h-3.5" />
                <span>{t.heroBadge}</span>
              </Badge>

              <h1 className="font-display text-3xl sm:text-5xl font-semibold tracking-tight text-[var(--ink)] leading-[1.15]">
                {t.heroTitle}
              </h1>

              <p className="text-[16px] sm:text-[17px] text-[var(--muted)] leading-relaxed max-w-xl">
                {t.heroSubtitle}
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <Link to="/dashboard">
                  <Button variant="primary" size="lg" rightIcon={<ArrowRight className="w-4 h-4" />}>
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
              </div>

              <p className="text-[13px] font-medium text-[var(--muted)]">{t.heroTrustNote}</p>
            </div>

            <div className="lg:col-span-6">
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
            </div>
          </div>
        </section>

        {/* 2. THREE KEY BENEFITS */}
        <section id="benefits" className="max-w-7xl mx-auto px-5 sm:px-8 py-12 sm:py-16">
          <div className="max-w-2xl mb-8">
            <p className="text-[13px] font-semibold uppercase tracking-wider text-[var(--green)]">
              {t.benefitsEyebrow}
            </p>
            <h2 className="font-display text-2xl sm:text-4xl font-semibold text-[var(--ink)] mt-1.5">
              {t.benefitsTitle}
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {t.benefits.map((item, idx) => {
              const Icon = benefitIcons[idx] || Sparkles;
              const accents = [
                'bg-[var(--pink-light)] text-[var(--pink)]',
                'bg-[var(--green-light)] text-[var(--green)]',
                'bg-[var(--blue-light)] text-[var(--blue)]',
              ];
              return (
                <Card key={item.title} padding="lg" className="flex flex-col justify-between gap-4">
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
              );
            })}
          </div>
        </section>

        {/* 3. INTERACTIVE APP PREVIEW SHOWCASE */}
        <section id="preview" className="max-w-7xl mx-auto px-5 sm:px-8 py-12 sm:py-16">
          <Card padding="lg" className="sm:p-8 lg:p-10">
            <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 mb-6">
              <div>
                <p className="text-[13px] font-semibold uppercase tracking-wider text-[var(--green)]">
                  {t.previewEyebrow}
                </p>
                <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[var(--ink)] mt-1">
                  {t.previewTitle}
                </h2>
                <p className="text-[14px] text-[var(--muted)] mt-1 max-w-xl">
                  {t.previewSubtitle}
                </p>
              </div>

              <div className="flex flex-wrap gap-1.5 p-1 rounded-[14px] bg-[var(--soft)] border border-[var(--line)]">
                {t.previewTabs.map((tab, idx) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setPreviewIdx(idx)}
                    className={`min-h-[38px] px-3.5 py-2 rounded-[10px] text-[13px] font-semibold transition-colors cursor-pointer ${
                      previewIdx === idx
                        ? 'bg-[var(--surface)] text-[var(--ink)] shadow-[var(--shadow-card)]'
                        : 'text-[var(--muted)] hover:text-[var(--ink)]'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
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
                        src={bossPreviewImg}
                        alt="Latihan kuis dan kartu hafalan di AnimalStudy"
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
            </div>
          </Card>
        </section>

        {/* 4. TESTIMONIALS */}
        <section className="max-w-7xl mx-auto px-5 sm:px-8 py-12 sm:py-16">
          <div className="max-w-2xl mb-8">
            <p className="text-[13px] font-semibold uppercase tracking-wider text-[var(--green)]">
              {t.testimonialsEyebrow}
            </p>
            <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[var(--ink)] mt-1.5">
              {t.testimonialsTitle}
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {t.testimonials.map((item) => (
              <Card key={item.name} padding="lg" className="flex flex-col justify-between gap-5">
                <p className="text-[15px] text-[var(--ink)] leading-relaxed">“{item.quote}”</p>
                <footer className="pt-4 border-t border-[var(--line)]">
                  <p className="font-display text-[15px] font-semibold text-[var(--ink)]">
                    {item.name}
                  </p>
                  <p className="text-[13px] text-[var(--muted)] mt-0.5">{item.role}</p>
                </footer>
              </Card>
            ))}
          </div>
        </section>

        {/* 5. PRICING */}
        <section id="pricing" className="max-w-7xl mx-auto px-5 sm:px-8 py-12 sm:py-16">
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
        </section>
      </main>

      <footer className="border-t border-[var(--line)] bg-[var(--surface)]">
        <div className="max-w-7xl mx-auto px-5 sm:px-8 py-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-[13px] text-[var(--muted)]">
          <div className="flex items-center gap-2.5">
            <FrogyLogo size="sm" />
            <span className="font-display font-semibold text-[var(--ink)]">AnimalStudy</span>
            <span>·</span>
            <span>{t.footerTagline}</span>
          </div>
          <Link to="/dashboard" className="font-semibold text-[var(--green)] hover:underline">
            {t.footerOpenApp} →
          </Link>
        </div>
      </footer>
    </div>
  );
}
