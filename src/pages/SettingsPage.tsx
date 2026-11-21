import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  BellRing,
  CalendarClock,
  CheckCircle2,
  Cloud,
  Compass,
  Download,
  GraduationCap,
  Languages,
  Moon,
  Settings,
  ShieldCheck,
  Smartphone,
  Sun,
  Trash2,
  Unlink,
} from 'lucide-react';
import { apiRequest } from '../lib/api';
import { useApp } from '../context/AppContext';
import { useLofiAudio } from '../context/AudioContext';
import { useMotionPreferences } from '../context/MotionPreferencesContext';
import { APP_COPY } from '../lib/i18n';
import { LmsIntegrationPage } from './LmsIntegrationPage';
import { openOnboardingTour } from '../components/OnboardingTour';
import { FrogyMascot } from '../components/FrogyMascot';
import { PWAInstallButton } from '../components/PWAInstallButton';
import {
  getNotificationPermission,
  getNotificationPrefs,
  requestStudyNotificationPermission,
  saveNotificationPrefs,
  showPwaNotification,
} from '../lib/notifications';
import { Badge, Button, Card, PageHeader, SegmentedControl } from '../components/ui';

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
    exportAccountData,
    deleteAccountData,
  } = useApp();
  const { sfxMuted, toggleSfxMuted } = useLofiAudio();
  const {
    animationsEnabled,
    toggleAnimations,
    sfxEnabled,
    setSfxEnabled,
    showFrogy,
    toggleShowFrogy,
    osReducedMotion,
  } = useMotionPreferences();

  const isEn = language === 'en';
  const t = APP_COPY[language].settings;
  const navT = APP_COPY[language].nav;
  const pwaT = APP_COPY[language].pwa;
  const [activeTab, setActiveTab] = useState<SettingsTab>('general');
  const [notifPrefs, setNotifPrefs] = useState(() => getNotificationPrefs());
  const [notifPerm, setNotifPerm] = useState(() => getNotificationPermission());
  const [exportingData, setExportingData] = useState(false);
  const [disconnectingLms, setDisconnectingLms] = useState(false);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [deletingAccount, setDeletingAccount] = useState(false);

  const handleExportMyData = async () => {
    setExportingData(true);
    try {
      await exportAccountData();
    } catch (err: any) {
      showToast(isEn ? 'Export failed' : 'Gagal mengekspor data', err?.message, 'error');
    } finally {
      setExportingData(false);
    }
  };

  const handleQuickDisconnectLms = async () => {
    if (!isFirebaseMode) {
      setAuthModalOpen(true);
      return;
    }
    setDisconnectingLms(true);
    try {
      await apiRequest('/api/lms/connection', { method: 'DELETE' });
      showToast(
        isEn ? 'LMS disconnected' : 'Koneksi LMS diputus',
        isEn ? 'Stored Moodle tokens were permanently deleted.' : 'Token LMS tersimpan telah dihapus permanen.',
        'sage'
      );
    } catch (err: any) {
      showToast(isEn ? 'Failed to disconnect LMS' : 'Gagal memutus LMS', err?.message, 'error');
    } finally {
      setDisconnectingLms(false);
    }
  };

  const expectedDeleteWord = isEn ? 'DELETE' : 'HAPUS';
  const handleConfirmDeleteAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (deleteConfirmText.trim().toUpperCase() !== expectedDeleteWord) return;
    setDeletingAccount(true);
    try {
      await deleteAccountData();
      setDeleteConfirmOpen(false);
      setDeleteConfirmText('');
    } catch (err: any) {
      showToast(isEn ? 'Account deletion failed' : 'Gagal menghapus akun', err?.message, 'error');
    } finally {
      setDeletingAccount(false);
    }
  };

  const handleEnableNotifications = async () => {
    const res = await requestStudyNotificationPermission();
    setNotifPerm(res);
    if (res === 'granted') {
      const next = { ...notifPrefs, enabled: true };
      setNotifPrefs(next);
      saveNotificationPrefs(next);
      await showPwaNotification(pwaT.notifTestSentTitle, pwaT.notifTestSentBody, 'animalstudy-enable');
    }
  };

  const handleTogglePref = (key: 'remind24h' | 'remind6h') => {
    const next = { ...notifPrefs, [key]: !notifPrefs[key] };
    setNotifPrefs(next);
    saveNotificationPrefs(next);
  };

  const handleTestNotification = async () => {
    const ok = await showPwaNotification(
      pwaT.notifTestSentTitle,
      pwaT.notifTestSentBody,
      'animalstudy-test'
    );
    if (ok) {
      showToast(pwaT.notifTestSentTitle, pwaT.notifTestSentBody, 'sage');
    }
  };

  const handleReplayTour = () => {
    openOnboardingTour();
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title={t.title}
        subtitle={t.subtitle}
        action={
          <SegmentedControl
            size="sm"
            value={activeTab}
            onChange={(val) => setActiveTab(val)}
            ariaLabel={t.title}
            options={[
              {
                value: 'general',
                label: t.tabGeneral,
                icon: <Settings className="w-3.5 h-3.5" />,
              },
              {
                value: 'lms',
                label: t.tabLms,
                icon: <GraduationCap className="w-3.5 h-3.5" />,
              },
            ]}
          />
        }
      />

      {activeTab === 'general' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Account Sync Card */}
          <Card padding="lg" className="lg:col-span-6 flex flex-col justify-between gap-4">
            <div className="space-y-4">
              <div className="flex items-center gap-2 text-[13px] font-semibold text-[var(--blue)]">
                <Cloud className="w-4 h-4" />
                <span>{t.accountCardTitle}</span>
              </div>

              <div className="flex items-center gap-4 pt-1">
                <FrogyMascot
                  mood={isFirebaseMode ? 'celebrating' : 'happy'}
                  equippedMascot={user?.equippedMascot}
                  equippedHat={user?.equippedHat}
                  equippedGlasses={user?.equippedGlasses}
                  equippedBackground={user?.equippedBackground}
                  size="sm"
                />
                <div className="min-w-0 flex-1">
                  <p className="text-[16px] font-semibold text-[var(--ink)] truncate">
                    {user?.name || (language === 'id' ? 'Pelajar AnimalStudy' : 'AnimalStudy Scholar')}
                  </p>
                  <p className="text-[13px] text-[var(--muted)] mt-0.5 leading-relaxed">
                    {isFirebaseMode && user ? t.accountConnected(user.name) : t.accountGuest}
                  </p>
                  {isFirebaseMode && (
                    <Badge variant="green" className="mt-2">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>{APP_COPY[language].auth.realtimeActive}</span>
                    </Badge>
                  )}
                </div>
              </div>
            </div>

            <div className="pt-4 border-t border-[var(--line)]">
              <Button
                variant="primary"
                size="md"
                onClick={() => setAuthModalOpen(true)}
                leftIcon={<Cloud className="w-4 h-4" />}
              >
                {isFirebaseMode ? t.manageAccountBtn : t.signInBtn}
              </Button>
            </div>
          </Card>

          {/* Appearance & Language Card */}
          <Card padding="lg" className="lg:col-span-6 space-y-3">
            <div>
              <h2 className="font-display text-[18px] font-semibold text-[var(--ink)]">
                {t.appearanceTitle}
              </h2>
              <p className="text-[13px] text-[var(--muted)] mt-0.5">{t.appearanceDesc}</p>
            </div>

            <div className="divide-y divide-[var(--line)]">
              <div className="flex items-center justify-between gap-3 py-3.5">
                <span className="text-[14px] font-semibold text-[var(--ink)]">{t.themeLabel}</span>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={toggleTheme}
                  leftIcon={
                    theme === 'light' ? (
                      <Sun className="w-4 h-4 text-[var(--yellow)]" />
                    ) : (
                      <Moon className="w-4 h-4 text-[var(--blue)]" />
                    )
                  }
                >
                  {theme === 'light' ? navT.themeLightLabel : navT.themeDarkLabel}
                </Button>
              </div>

              <div className="flex items-center justify-between gap-3 pt-3.5">
                <span className="inline-flex items-center gap-2 text-[14px] font-semibold text-[var(--ink)]">
                  <Languages className="w-4 h-4 text-[var(--green)]" />
                  <span>{t.langLabel}</span>
                </span>
                <SegmentedControl
                  size="sm"
                  value={language}
                  onChange={(lang) => setLanguage(lang)}
                  ariaLabel={t.langLabel}
                  options={[
                    { value: 'id', label: 'Indonesia' },
                    { value: 'en', label: 'English' },
                  ]}
                />
              </div>
            </div>
          </Card>

          {/* Audio, Motion & Companion Card */}
          <Card padding="lg" className="lg:col-span-6 divide-y divide-[var(--line)]">
            <div className="pb-4 space-y-3">
              <div>
                <h2 className="font-display text-[17px] font-semibold text-[var(--ink)]">
                  {t.audioTitle}
                </h2>
                <p className="text-[13px] text-[var(--muted)] mt-0.5">
                  {isEn
                    ? 'Control sound effects, UI animations, and Frogy companion.'
                    : 'Atur efek suara, animasi antarmuka, dan pendamping Frogy.'}
                </p>
              </div>

              <div className="divide-y divide-[var(--line)]">
                {/* Toggle: Animasi */}
                <div className="flex items-center justify-between gap-4 py-3">
                  <div className="min-w-0">
                    <p className="text-[14px] font-semibold text-[var(--ink)]">
                      {isEn ? 'Animations' : 'Animasi'}
                    </p>
                    <p className="text-[12px] text-[var(--muted)] mt-0.5">
                      {osReducedMotion
                        ? isEn
                          ? 'Reduced motion active in system settings.'
                          : 'Gerakan dikurangi mengikuti pengaturan perangkat.'
                        : animationsEnabled
                          ? isEn
                            ? 'Smooth transitions and celebrations active.'
                            : 'Transisi halus dan perayaan aktif.'
                          : isEn
                            ? 'Simple fade transitions only.'
                            : 'Hanya efek pudar sederhana.'}
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={animationsEnabled}
                    aria-label={isEn ? 'Animations' : 'Animasi'}
                    onClick={toggleAnimations}
                    className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border transition-colors cursor-pointer ${
                      animationsEnabled
                        ? 'bg-[var(--green)] border-[var(--green)]'
                        : 'bg-[var(--soft)] border-[var(--line)]'
                    }`}
                  >
                    <span
                      className={`inline-block h-5 w-5 rounded-full bg-white shadow-xs transition-transform ${
                        animationsEnabled ? 'translate-x-6' : 'translate-x-1'
                      }`}
                    />
                  </button>
                </div>

                {/* Toggle: Efek suara */}
                <div className="flex items-center justify-between gap-4 py-3">
                  <div className="min-w-0">
                    <p className="text-[14px] font-semibold text-[var(--ink)]">
                      {isEn ? 'Sound Effects' : 'Efek suara'}
                    </p>
                    <p className="text-[12px] text-[var(--muted)] mt-0.5">
                      {sfxEnabled && !sfxMuted ? t.sfxActive : t.sfxMuted}
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={sfxEnabled && !sfxMuted}
                    aria-label={isEn ? 'Sound Effects' : 'Efek suara'}
                    onClick={() => {
                      const next = !(sfxEnabled && !sfxMuted);
                      setSfxEnabled(next);
                      if (sfxMuted !== !next) toggleSfxMuted();
                    }}
                    className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border transition-colors cursor-pointer ${
                      sfxEnabled && !sfxMuted
                        ? 'bg-[var(--green)] border-[var(--green)]'
                        : 'bg-[var(--soft)] border-[var(--line)]'
                    }`}
                  >
                    <span
                      className={`inline-block h-5 w-5 rounded-full bg-white shadow-xs transition-transform ${
                        sfxEnabled && !sfxMuted ? 'translate-x-6' : 'translate-x-1'
                      }`}
                    />
                  </button>
                </div>

                {/* Toggle: Tampilkan Frogy */}
                <div className="flex items-center justify-between gap-4 pt-3">
                  <div className="min-w-0">
                    <p className="text-[14px] font-semibold text-[var(--ink)]">
                      {isEn ? 'Show Frogy' : 'Tampilkan Frogy'}
                    </p>
                    <p className="text-[12px] text-[var(--muted)] mt-0.5">
                      {showFrogy
                        ? isEn
                          ? 'Frogy accompanies you across pages.'
                          : 'Frogy menemanimu di setiap halaman.'
                        : isEn
                          ? 'Frogy companion is hidden.'
                          : 'Maskot pendamping disembunyikan.'}
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={showFrogy}
                    aria-label={isEn ? 'Show Frogy' : 'Tampilkan Frogy'}
                    onClick={toggleShowFrogy}
                    className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border transition-colors cursor-pointer ${
                      showFrogy
                        ? 'bg-[var(--green)] border-[var(--green)]'
                        : 'bg-[var(--soft)] border-[var(--line)]'
                    }`}
                  >
                    <span
                      className={`inline-block h-5 w-5 rounded-full bg-white shadow-xs transition-transform ${
                        showFrogy ? 'translate-x-6' : 'translate-x-1'
                      }`}
                    />
                  </button>
                </div>
              </div>
            </div>

            <div className="pt-4 space-y-3">
              <div>
                <h2 className="font-display text-[17px] font-semibold text-[var(--ink)]">
                  {t.tourTitle}
                </h2>
                <p className="text-[13px] text-[var(--muted)] mt-0.5 leading-relaxed">
                  {t.tourDesc}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={handleReplayTour}
                  leftIcon={<Compass className="w-4 h-4 text-[var(--green)]" />}
                >
                  {t.replayTourBtn}
                </Button>

                <div className="inline-flex items-center gap-1.5">
                  <Smartphone className="w-4 h-4 text-[var(--green)]" />
                  <PWAInstallButton />
                </div>
              </div>
            </div>
          </Card>

          {/* Notification Card */}
          <Card padding="lg" className="lg:col-span-6 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="font-display text-[17px] font-semibold text-[var(--ink)] flex items-center gap-2">
                  <BellRing className="w-4 h-4 text-[var(--green)]" />
                  <span>{pwaT.notifTitle}</span>
                </h2>
                <p className="text-[13px] text-[var(--muted)] mt-0.5 leading-relaxed">
                  {pwaT.notifDesc}
                </p>
              </div>
              <Link
                to="/calendar"
                className="inline-flex items-center gap-1 text-[13px] font-semibold text-[var(--green)] hover:underline shrink-0"
              >
                <CalendarClock className="w-4 h-4" />
                <span>{navT.calendar}</span>
              </Link>
            </div>

            {notifPerm === 'unsupported' ? (
              <p className="text-[13px] text-[var(--muted)] pt-3 border-t border-[var(--line)]">
                {pwaT.notifUnsupported}
              </p>
            ) : notifPerm === 'denied' ? (
              <p className="text-[13px] text-[#DC2626] pt-3 border-t border-[var(--line)]">
                {pwaT.notifBlockedHint}
              </p>
            ) : (
              <div className="space-y-3 pt-3 border-t border-[var(--line)]">
                <div className="flex flex-wrap items-center gap-2.5">
                  {notifPerm === 'granted' ? (
                    <Badge variant="green">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>{pwaT.notifEnabledBadge}</span>
                    </Badge>
                  ) : (
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={handleEnableNotifications}
                      leftIcon={<BellRing className="w-4 h-4" />}
                    >
                      {pwaT.notifEnableBtn}
                    </Button>
                  )}

                  {notifPerm === 'granted' && (
                    <Button variant="secondary" size="sm" onClick={handleTestNotification}>
                      {pwaT.notifTestBtn}
                    </Button>
                  )}
                </div>

                <div className="divide-y divide-[var(--line)]">
                  <label className="flex items-center gap-2.5 py-2.5 text-[13px] font-medium text-[var(--ink)] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={notifPrefs.remind24h}
                      onChange={() => handleTogglePref('remind24h')}
                      className="rounded accent-[var(--green)] w-4 h-4"
                    />
                    <span>{pwaT.remind24h}</span>
                  </label>
                  <label className="flex items-center gap-2.5 pt-2.5 text-[13px] font-medium text-[var(--ink)] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={notifPrefs.remind6h}
                      onChange={() => handleTogglePref('remind6h')}
                      className="rounded accent-[var(--green)] w-4 h-4"
                    />
                    <span>{pwaT.remind6h}</span>
                  </label>
                </div>
              </div>
            )}
          </Card>

          {/* Data Sovereignty & Privacy Card */}
          <Card padding="lg" className="lg:col-span-12 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="font-display text-[17px] font-semibold text-[var(--ink)] flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-[var(--green)]" />
                  <span>{isEn ? 'Privacy & Account Data Control' : 'Privasi & Kontrol Data Akun'}</span>
                </h2>
                <p className="text-[13px] text-[var(--muted)] mt-0.5 leading-relaxed">
                  {isEn
                    ? 'Export your personal data anytime, disconnect Campus LMS tokens, or permanently delete your account.'
                    : 'Ekspor arsip data pribadimu kapan saja, putuskan token LMS Kampus, atau hapus akun secara permanen.'}
                </p>
              </div>
              <Link
                to="/privasi"
                className="inline-flex items-center gap-1.5 min-h-[38px] px-3 rounded-[11px] border border-[var(--line)] bg-[var(--soft)] text-[13px] font-semibold text-[var(--green-dark)] dark:text-[#7CE0B0] hover:bg-[var(--line)]/50 transition-colors"
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>{isEn ? 'Privacy Policy' : 'Kebijakan Privasi'}</span>
              </Link>
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-[var(--line)]">
              <Button
                variant="secondary"
                size="sm"
                onClick={handleExportMyData}
                disabled={exportingData}
                leftIcon={<Download className="w-4 h-4 text-[var(--green)]" />}
              >
                {exportingData
                  ? isEn
                    ? 'Exporting...'
                    : 'Mengekspor...'
                  : isEn
                    ? 'Export Data (JSON)'
                    : 'Ekspor Data Saya (JSON)'}
              </Button>

              <Button
                variant="secondary"
                size="sm"
                onClick={handleQuickDisconnectLms}
                disabled={disconnectingLms}
                leftIcon={<Unlink className="w-4 h-4 text-[var(--blue)]" />}
              >
                {disconnectingLms
                  ? isEn
                    ? 'Disconnecting...'
                    : 'Memutus...'
                  : isEn
                    ? 'Disconnect LMS'
                    : 'Putuskan koneksi LMS'}
              </Button>

              {isFirebaseMode && (
                <button
                  type="button"
                  onClick={() => setDeleteConfirmOpen((v) => !v)}
                  className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-2 rounded-[12px] border border-rose-500/35 bg-rose-500/10 hover:bg-rose-500/20 text-[13px] font-semibold text-rose-700 dark:text-rose-300 transition-colors cursor-pointer sm:ml-auto"
                >
                  <Trash2 className="w-4 h-4" />
                  <span>{isEn ? 'Delete Account' : 'Hapus Akun'}</span>
                </button>
              )}
            </div>

            {isFirebaseMode && deleteConfirmOpen && (
              <form
                onSubmit={handleConfirmDeleteAccount}
                className="rounded-[16px] border border-rose-500/40 bg-rose-500/10 p-4 space-y-3"
              >
                <p className="text-[13px] font-semibold text-rose-700 dark:text-rose-300">
                  {isEn
                    ? `Permanent action: type "${expectedDeleteWord}" below to permanently delete your profile, files, notes, and LMS tokens.`
                    : `Tindakan permanen: ketik "${expectedDeleteWord}" di bawah ini untuk menghapus akun, materi, catatan, dan token LMS secara permanen.`}
                </p>
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                  <input
                    type="text"
                    value={deleteConfirmText}
                    onChange={(e) => setDeleteConfirmText(e.target.value)}
                    placeholder={expectedDeleteWord}
                    className="flex-1 min-h-[42px] px-3.5 py-2 rounded-[12px] border border-rose-500/40 bg-[var(--surface)] text-[14px] text-[var(--ink)] focus:outline-none focus:border-rose-500"
                  />
                  <div className="flex items-center gap-2">
                    <button
                      type="submit"
                      disabled={
                        deletingAccount ||
                        deleteConfirmText.trim().toUpperCase() !== expectedDeleteWord
                      }
                      className="min-h-[42px] px-4 py-2 rounded-[12px] bg-[#DC2626] hover:bg-[#B91C1C] disabled:opacity-50 text-white text-[13px] font-semibold cursor-pointer transition-colors"
                    >
                      {deletingAccount
                        ? isEn
                          ? 'Deleting...'
                          : 'Menghapus...'
                        : isEn
                          ? 'Confirm Permanent Delete'
                          : 'Hapus Permanen'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setDeleteConfirmOpen(false);
                        setDeleteConfirmText('');
                      }}
                      className="min-h-[42px] px-3.5 py-2 rounded-[12px] border border-[var(--line)] bg-[var(--surface)] text-[13px] font-semibold text-[var(--muted)] hover:text-[var(--ink)] cursor-pointer"
                    >
                      {isEn ? 'Cancel' : 'Batal'}
                    </button>
                  </div>
                </div>
              </form>
            )}
          </Card>
        </div>
      ) : (
        <LmsIntegrationPage embedded />
      )}
    </div>
  );
}
