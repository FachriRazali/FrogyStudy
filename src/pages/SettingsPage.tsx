import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Bell,
  BellOff,
  BellRing,
  CalendarClock,
  CheckCircle2,
  Cloud,
  Compass,
  GraduationCap,
  Languages,
  Moon,
  Settings,
  Smartphone,
  Sun,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useLofiAudio } from '../context/AudioContext';
import { APP_COPY } from '../lib/i18n';
import { LmsIntegrationPage } from './LmsIntegrationPage';
import { resetOnboardingTour } from '../components/OnboardingTour';
import { FrogyMascot } from '../components/FrogyMascot';
import { PWAInstallButton } from '../components/PWAInstallButton';
import {
  getNotificationPermission,
  getNotificationPrefs,
  requestStudyNotificationPermission,
  saveNotificationPrefs,
  showPwaNotification,
} from '../lib/notifications';

type SettingsTab = 'general' | 'lms';

export function SettingsPage() {
  const {
    user,
    isFirebaseMode,
    theme,
    toggleTheme,
    language,
    setLanguage,
    setAuthModalOpen,
    showToast,
  } = useApp();
  const { sfxMuted, toggleSfxMuted } = useLofiAudio();
  const navigate = useNavigate();

  const t = APP_COPY[language].settings;
  const navT = APP_COPY[language].nav;
  const pwaT = APP_COPY[language].pwa;
  const [activeTab, setActiveTab] = useState<SettingsTab>('general');
  const [notifPrefs, setNotifPrefs] = useState(() => getNotificationPrefs());
  const [notifPerm, setNotifPerm] = useState(() => getNotificationPermission());

  const handleEnableNotifications = async () => {
    const res = await requestStudyNotificationPermission();
    setNotifPerm(res);
    if (res === 'granted') {
      const next = { ...notifPrefs, enabled: true };
      setNotifPrefs(next);
      saveNotificationPrefs(next);
      await showPwaNotification(pwaT.notifTestSentTitle, pwaT.notifTestSentBody, 'frogystudy-enable');
    }
  };

  const handleTogglePref = (key: 'remind24h' | 'remind6h') => {
    const next = { ...notifPrefs, [key]: !notifPrefs[key] };
    setNotifPrefs(next);
    saveNotificationPrefs(next);
  };

  const handleTestNotification = async () => {
    const ok = await showPwaNotification(pwaT.notifTestSentTitle, pwaT.notifTestSentBody, 'frogystudy-test');
    if (ok) {
      showToast(pwaT.notifTestSentTitle, pwaT.notifTestSentBody, 'sage');
    }
  };

  const handleReplayTour = () => {
    resetOnboardingTour();
    navigate('/dashboard');
  };

  return (
    <div className="space-y-6">
      {/* Settings Header & Tab Switcher */}
      <section className="rounded-3xl border border-[#b9cde8] dark:border-[#233554] bg-white dark:bg-[#172a45] p-5 sm:p-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="w-11 h-11 rounded-2xl bg-[#0f766e]/12 dark:bg-[#64ffda]/15 text-[#0f766e] dark:text-[#64ffda] flex items-center justify-center shrink-0">
              <Settings className="w-5 h-5" />
            </div>
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-[#0f766e] dark:text-[#64ffda]">
                {t.eyebrow}
              </p>
              <h1 className="font-display text-2xl font-bold text-[#0a192f] dark:text-[#e6f1ff] mt-0.5">
                {t.title}
              </h1>
              <p className="text-sm text-[#324a6d] dark:text-[#a8b2d1] mt-1 max-w-2xl">
                {t.subtitle}
              </p>
            </div>
          </div>

          <div className="inline-flex p-1 rounded-xl bg-[#e6f1ff] dark:bg-[#0a192f] border border-[#c5d6ec] dark:border-[#233554] self-start lg:self-center">
            <button
              type="button"
              onClick={() => setActiveTab('general')}
              className={`inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                activeTab === 'general'
                  ? 'bg-white dark:bg-[#172a45] text-[#0a192f] dark:text-[#64ffda] shadow-xs'
                  : 'text-[#324a6d] dark:text-[#a8b2d1] hover:text-[#0a192f] dark:hover:text-[#e6f1ff]'
              }`}
            >
              <Settings className="w-3.5 h-3.5" />
              <span>{t.tabGeneral}</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('lms')}
              className={`inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                activeTab === 'lms'
                  ? 'bg-white dark:bg-[#172a45] text-[#0a192f] dark:text-[#64ffda] shadow-xs'
                  : 'text-[#324a6d] dark:text-[#a8b2d1] hover:text-[#0a192f] dark:hover:text-[#e6f1ff]'
              }`}
            >
              <GraduationCap className="w-3.5 h-3.5" />
              <span>{t.tabLms}</span>
            </button>
          </div>
        </div>
      </section>

      {activeTab === 'general' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Account Sync Card */}
          <section className="lg:col-span-6 rounded-3xl border border-[#c5d6ec] dark:border-[#233554] bg-white dark:bg-[#172a45] p-5 sm:p-6 space-y-4">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#0284c7] dark:text-[#38bdf8]">
              <Cloud className="w-4 h-4" />
              <span>{t.accountCardTitle}</span>
            </div>

            <div className="flex items-center gap-4 p-4 rounded-2xl bg-[#edf4fc] dark:bg-[#0a192f] border border-[#c5d6ec] dark:border-[#233554]">
              <FrogyMascot
                mood={isFirebaseMode ? 'celebrating' : 'happy'}
                equippedMascot={user?.equippedMascot}
                equippedHat={user?.equippedHat}
                equippedGlasses={user?.equippedGlasses}
                equippedBackground={user?.equippedBackground}
                size="sm"
              />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-bold text-[#0a192f] dark:text-[#e6f1ff] truncate">
                  {user?.name || (language === 'id' ? 'Pelajar Animal Study' : 'Animal Study Scholar')}
                </p>
                <p className="text-xs text-[#324a6d] dark:text-[#a8b2d1] mt-0.5 leading-relaxed">
                  {isFirebaseMode && user
                    ? t.accountConnected(user.name)
                    : t.accountGuest}
                </p>
                {isFirebaseMode && (
                  <p className="inline-flex items-center gap-1 text-xs font-semibold text-[#0f766e] dark:text-[#64ffda] mt-1">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>{APP_COPY[language].auth.realtimeActive}</span>
                  </p>
                )}
              </div>
            </div>

            <button
              type="button"
              onClick={() => setAuthModalOpen(true)}
              className="inline-flex items-center justify-center gap-2 w-full sm:w-auto min-h-[42px] px-5 py-2.5 rounded-xl bg-[#FF4081] hover:bg-[#E73370] text-white text-xs font-bold transition-colors cursor-pointer"
            >
              <Cloud className="w-4 h-4" />
              <span>{isFirebaseMode ? t.manageAccountBtn : t.signInBtn}</span>
            </button>
          </section>

          {/* Appearance & Language Card */}
          <section className="lg:col-span-6 rounded-3xl border border-[#c5d6ec] dark:border-[#233554] bg-white dark:bg-[#172a45] p-5 sm:p-6 space-y-4">
            <div>
              <h2 className="font-display text-lg font-bold text-[#0a192f] dark:text-[#e6f1ff]">
                {t.appearanceTitle}
              </h2>
              <p className="text-xs text-[#324a6d] dark:text-[#a8b2d1] mt-1">
                {t.appearanceDesc}
              </p>
            </div>

            <div className="space-y-3">
              <div className="flex items-center justify-between gap-3 p-3.5 rounded-2xl bg-[#edf4fc] dark:bg-[#0a192f] border border-[#c5d6ec] dark:border-[#233554]">
                <span className="text-xs font-semibold text-[#0a192f] dark:text-[#e6f1ff]">
                  {t.themeLabel}
                </span>
                <button
                  type="button"
                  onClick={toggleTheme}
                  className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-[#c5d6ec] dark:border-[#2e4a72] bg-white dark:bg-[#172a45] text-xs font-semibold text-[#0a192f] dark:text-[#e6f1ff] hover:border-[#64ffda] cursor-pointer"
                >
                  {theme === 'light' ? (
                    <>
                      <Sun className="w-3.5 h-3.5 text-[#d97706]" />
                      <span>{navT.themeLightLabel}</span>
                    </>
                  ) : (
                    <>
                      <Moon className="w-3.5 h-3.5 text-[#38bdf8]" />
                      <span>{navT.themeDarkLabel}</span>
                    </>
                  )}
                </button>
              </div>

              <div className="flex items-center justify-between gap-3 p-3.5 rounded-2xl bg-[#edf4fc] dark:bg-[#0a192f] border border-[#c5d6ec] dark:border-[#233554]">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0a192f] dark:text-[#e6f1ff]">
                  <Languages className="w-4 h-4 text-[#0f766e] dark:text-[#64ffda]" />
                  <span>{t.langLabel}</span>
                </span>
                <div className="inline-flex p-1 rounded-xl bg-white dark:bg-[#172a45] border border-[#c5d6ec] dark:border-[#233554]">
                  {(['id', 'en'] as const).map((lang) => (
                    <button
                      key={lang}
                      type="button"
                      onClick={() => setLanguage(lang)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                        language === lang
                          ? 'bg-[#0f766e] dark:bg-[#64ffda] text-white dark:text-[#0a192f]'
                          : 'text-[#324a6d] dark:text-[#a8b2d1]'
                      }`}
                    >
                      {lang === 'id' ? 'Indonesia' : 'English'}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </section>

          {/* Celebration SFX Mute Card */}
          <section className="lg:col-span-6 rounded-3xl border border-[#c5d6ec] dark:border-[#233554] bg-white dark:bg-[#172a45] p-5 sm:p-6 flex flex-col justify-between gap-4">
            <div>
              <h2 className="font-display text-lg font-bold text-[#0a192f] dark:text-[#e6f1ff]">
                {t.audioTitle}
              </h2>
              <p className="text-xs text-[#324a6d] dark:text-[#a8b2d1] mt-1">
                {t.audioDesc}
              </p>
            </div>

            <div className="flex items-center justify-between gap-3 p-3.5 rounded-2xl bg-[#edf4fc] dark:bg-[#0a192f] border border-[#c5d6ec] dark:border-[#233554]">
              <div>
                <p className="text-xs font-semibold text-[#0a192f] dark:text-[#e6f1ff]">
                  {t.sfxLabel}
                </p>
                <p className="text-[11px] text-[#4a6285] dark:text-[#a8b2d1] mt-0.5">
                  {sfxMuted ? t.sfxMuted : t.sfxActive}
                </p>
              </div>
              <button
                type="button"
                onClick={toggleSfxMuted}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                  sfxMuted
                    ? 'border border-[#c5d6ec] dark:border-[#2e4a72] bg-white dark:bg-[#172a45] text-[#4a6285] dark:text-[#a8b2d1]'
                    : 'bg-[#0f766e] dark:bg-[#64ffda] text-white dark:text-[#0a192f]'
                }`}
              >
                {sfxMuted ? <BellOff className="w-4 h-4" /> : <Bell className="w-4 h-4" />}
                <span>{sfxMuted ? navT.sfxOff : navT.sfxOn}</span>
              </button>
            </div>
          </section>

          {/* PWA Push Notification & Offline App Card */}
          <section className="lg:col-span-6 rounded-3xl border border-[#c5d6ec] dark:border-[#233554] bg-white dark:bg-[#172a45] p-5 sm:p-6 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="font-display text-lg font-bold text-[#0a192f] dark:text-[#e6f1ff] flex items-center gap-2">
                  <BellRing className="w-5 h-5 text-[#FF4081]" />
                  <span>{pwaT.notifTitle}</span>
                </h2>
                <p className="text-xs text-[#324a6d] dark:text-[#a8b2d1] mt-1 leading-relaxed">
                  {pwaT.notifDesc}
                </p>
              </div>
              <Link
                to="/calendar"
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#0f766e] dark:text-[#64ffda] hover:underline shrink-0"
              >
                <CalendarClock className="w-3.5 h-3.5" />
                <span>{navT.calendar}</span>
              </Link>
            </div>

            {notifPerm === 'unsupported' ? (
              <p className="text-xs text-[#4a6285] dark:text-[#a8b2d1] p-3 rounded-xl bg-[#edf4fc] dark:bg-[#0a192f]">
                {pwaT.notifUnsupported}
              </p>
            ) : notifPerm === 'denied' ? (
              <p className="text-xs text-rose-600 dark:text-rose-300 p-3 rounded-xl bg-rose-500/10 border border-rose-500/25">
                {pwaT.notifBlockedHint}
              </p>
            ) : (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center gap-2.5">
                  {notifPerm === 'granted' ? (
                    <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-xs font-bold">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>{pwaT.notifEnabledBadge}</span>
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={handleEnableNotifications}
                      className="inline-flex items-center gap-2 min-h-[40px] px-4 py-2 rounded-xl bg-[#FF4081] hover:bg-[#E73370] text-white text-xs font-bold cursor-pointer"
                    >
                      <BellRing className="w-4 h-4" />
                      <span>{pwaT.notifEnableBtn}</span>
                    </button>
                  )}

                  {notifPerm === 'granted' && (
                    <button
                      type="button"
                      onClick={handleTestNotification}
                      className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-1.5 rounded-xl border border-[#c5d6ec] dark:border-[#2e4a72] bg-[#edf4fc] dark:bg-[#0a192f] text-xs font-semibold text-[#0a192f] dark:text-[#64ffda] hover:border-[#64ffda] cursor-pointer"
                    >
                      <span>{pwaT.notifTestBtn}</span>
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                  <label className="flex items-center gap-2.5 p-3 rounded-xl bg-[#edf4fc] dark:bg-[#0a192f] border border-[#c5d6ec] dark:border-[#233554] text-xs font-medium text-[#0a192f] dark:text-[#e6f1ff] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={notifPrefs.remind24h}
                      onChange={() => handleTogglePref('remind24h')}
                      className="rounded accent-[#FF4081]"
                    />
                    <span>{pwaT.remind24h}</span>
                  </label>
                  <label className="flex items-center gap-2.5 p-3 rounded-xl bg-[#edf4fc] dark:bg-[#0a192f] border border-[#c5d6ec] dark:border-[#233554] text-xs font-medium text-[#0a192f] dark:text-[#e6f1ff] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={notifPrefs.remind6h}
                      onChange={() => handleTogglePref('remind6h')}
                      className="rounded accent-[#FF4081]"
                    />
                    <span>{pwaT.remind6h}</span>
                  </label>
                </div>
              </div>
            )}
          </section>

          {/* Replay Onboarding Tour & Install App Card */}
          <section className="lg:col-span-6 rounded-3xl border border-[#c5d6ec] dark:border-[#233554] bg-white dark:bg-[#172a45] p-5 sm:p-6 flex flex-col justify-between gap-4">
            <div>
              <h2 className="font-display text-lg font-bold text-[#0a192f] dark:text-[#e6f1ff]">
                {t.tourTitle}
              </h2>
              <p className="text-xs text-[#324a6d] dark:text-[#a8b2d1] mt-1 leading-relaxed">
                {t.tourDesc}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={handleReplayTour}
                className="inline-flex items-center justify-center gap-2 min-h-[42px] px-5 py-2.5 rounded-xl border border-[#2e4a72] bg-[#edf4fc] dark:bg-[#0a192f] hover:border-[#64ffda] text-xs font-bold text-[#0a192f] dark:text-[#64ffda] transition-colors cursor-pointer"
              >
                <Compass className="w-4 h-4" />
                <span>{t.replayTourBtn}</span>
              </button>

              <div className="inline-flex items-center gap-1.5">
                <Smartphone className="w-4 h-4 text-[#0f766e] dark:text-[#64ffda]" />
                <PWAInstallButton />
              </div>
            </div>
          </section>
        </div>
      ) : (
        <LmsIntegrationPage embedded />
      )}
    </div>
  );
}
