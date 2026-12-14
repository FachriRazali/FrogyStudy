import React, { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { X, CheckCircle2, AlertCircle, Menu, Flame, Coins } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useApp } from '../context/AppContext';
import { useReducedMotionPref } from '../context/MotionPreferencesContext';
import { useLitWorkspace } from '../hooks/useLitWorkspace';
import { FEATURE_P2 } from '../lib/featureFlags';
import { EASINGS } from '../lib/motion';
import { AuthModal } from './AuthModal';
import { UploadModal } from './UploadModal';
import { MissionDrawer } from './MissionDrawer';
import { CelebrationOverlay } from './CelebrationOverlay';
import { OfflineIndicator } from './OfflineIndicator';
import { FocusPill } from './FocusPill';
import { DeadlineRail } from './DeadlineRail';
import { LitMascot } from './mascot/LitMascot';
import { ThemeLangToggle } from './ThemeLangToggle';
import { Sidebar, BottomTabBar } from './ui';

const ROUTE_TITLES: Record<string, { id: string; en: string }> = {
  '/dashboard': { id: 'Hari Ini', en: 'Today' },
  '/tugas': { id: 'Tugas', en: 'Tasks' },
  '/drive': { id: 'Materi', en: 'Materials' },
  '/lobby': { id: 'Fokus', en: 'Focus' },
  '/arena': { id: 'Latihan', en: 'Practice' },
  '/settings': { id: 'Profil', en: 'Profile' },
  '/integrations/lms': { id: 'Kampus / LMS', en: 'Campus / LMS' },
  '/stats': { id: 'Statistik', en: 'Statistics' },
  '/langganan': { id: 'Langganan', en: 'Plans' },
  '/privasi': { id: 'Kebijakan Privasi', en: 'Privacy Policy' },
  '/syarat': { id: 'Syarat Layanan', en: 'Terms of Service' },
};

export function Layout({ children }: { children: React.ReactNode }) {
  const { user, toast, dismissToast, language } = useApp();
  const { prefs } = useLitWorkspace();
  const reducedMotion = useReducedMotionPref();
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [railCollapsed, setRailCollapsed] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();
  const isEn = language === 'en';

  const isStandalone =
    location.pathname === '/' || location.pathname.startsWith('/onboarding');
  const isWideWorkspace =
    location.pathname.startsWith('/viewer') ||
    location.pathname.startsWith('/integrations/lms');
  const showDeadlineRail =
    location.pathname === '/dashboard' ||
    location.pathname === '/tugas' ||
    location.pathname === '/drive';
  const isTodayPage = location.pathname === '/dashboard';

  useEffect(() => {
    setMobileSidebarOpen(false);
  }, [location.pathname]);

  const matchedTitle = ROUTE_TITLES[location.pathname];
  const pageTitle = matchedTitle ? (isEn ? matchedTitle.en : matchedTitle.id) : 'LIT';

  const sharedOverlays = (
    <>
      <AnimatePresence>
        {toast && (
          <motion.div
            initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 16, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 10, scale: 0.97 }}
            transition={reducedMotion ? { duration: 0.14 } : EASINGS.toastSpring}
            className="fixed bottom-20 lg:bottom-6 left-4 right-4 sm:left-auto sm:right-6 z-[70] sm:max-w-sm sm:w-full rounded-[12px] border border-[var(--line)] bg-[var(--surface)] p-4 shadow-[var(--shadow-soft)] flex items-start gap-3"
          >
            {toast.tone === 'error' ? (
              <AlertCircle className="w-5 h-5 text-[var(--urgent)] shrink-0 mt-0.5" />
            ) : (
              <CheckCircle2
                className={`w-5 h-5 shrink-0 mt-0.5 ${
                  toast.tone === 'pink' ? 'text-[var(--action-deep)]' : 'text-[var(--success)]'
                }`}
              />
            )}
            <div className="min-w-0 flex-1">
              <p className="text-[14px] font-semibold text-[var(--ink)]">{toast.title}</p>
              {toast.subtitle && (
                <p className="text-[13px] text-[var(--muted)] mt-0.5 tabular-nums">
                  {toast.subtitle}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={dismissToast}
              className="p-1.5 rounded-full text-[var(--muted)] hover:text-[var(--ink)] hover:bg-[var(--soft)] cursor-pointer"
              aria-label={isEn ? 'Close notification' : 'Tutup notifikasi'}
            >
              <X className="w-4 h-4" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      <CelebrationOverlay />
      {FEATURE_P2 && <MissionDrawer />}
      <AuthModal />
      <UploadModal />
      <OfflineIndicator />
      <FocusPill />
    </>
  );

  if (isStandalone) {
    return (
      <div className="min-h-screen flex flex-col lit-canvas text-[var(--ink)] overflow-x-hidden">
        {children}
        {sharedOverlays}
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col lg:flex-row lit-canvas text-[var(--ink)] overflow-x-clip">
      {/* Left 240px Sidebar (Desktop) & Slide-Over Drawer (Mobile) */}
      <Sidebar
        mobileOpen={mobileSidebarOpen}
        onCloseMobile={() => setMobileSidebarOpen(false)}
      />

      {/* Center Desk + Right Deadline Rail */}
      <div className="flex-1 min-w-0 flex flex-col min-h-screen lg:pl-[240px]">
        {/* Mobile Top Bar (<1024px): compact 56px height */}
        <header className="lg:hidden sticky top-0 z-30 h-14 px-3 sm:px-4 border-b border-[var(--line)] bg-[var(--surface)]/95 backdrop-blur-md flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => setMobileSidebarOpen(true)}
              aria-label={isEn ? 'Open menu' : 'Buka menu'}
              aria-expanded={mobileSidebarOpen}
              className="inline-flex items-center justify-center w-10 h-10 -ml-1 rounded-full text-[var(--ink)] hover:bg-[var(--soft)] transition-colors cursor-pointer shrink-0"
            >
              <Menu className="w-5 h-5" />
            </button>
            <span className="font-display text-[17px] font-bold text-[var(--ink)] truncate">
              {pageTitle}
            </span>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {/* Small streak + coin counts live on Today only */}
            {isTodayPage && user && (
              <div className="hidden sm:flex items-center gap-2 text-[12px] font-mono font-semibold tabular-nums text-[var(--muted)] mr-1">
                <span className="inline-flex items-center gap-1 text-[var(--action-deep)]">
                  <Flame className="w-3.5 h-3.5 text-[var(--action)]" />
                  {user.streakCount}
                </span>
                <span className="inline-flex items-center gap-1 text-[var(--brand)]">
                  <Coins className="w-3.5 h-3.5" />
                  {user.coins}
                </span>
              </div>
            )}

            <ThemeLangToggle variant="compact" />

            <button
              type="button"
              onClick={() => navigate('/settings')}
              aria-label={isEn ? 'Open Profile' : 'Buka Profil'}
              className={`inline-flex items-center justify-center w-9 h-9 rounded-full border border-[var(--line)] cursor-pointer shrink-0 ${
                prefs.mascotKind === 'sala' ? 'bg-[var(--action-50)]' : 'bg-[var(--brand-50)]'
              }`}
            >
              <LitMascot kind={prefs.mascotKind} mood="happy" size={26} animate={false} />
            </button>
          </div>
        </header>

        <div className="flex-1 flex min-w-0">
          {/* Center Desk */}
          <main className="flex-1 min-w-0 px-4 py-5 sm:px-6 lg:px-8 lg:py-8 pb-28 lg:pb-12">
            <div
              className={`mx-auto w-full ${
                isWideWorkspace
                  ? 'max-w-[1440px]'
                  : showDeadlineRail
                    ? 'max-w-[720px]'
                    : 'max-w-[920px]'
              }`}
            >
              {children}
            </div>
          </main>

          {/* Collapsible 320px Right Deadline Rail on Hari Ini, Tugas, Materi */}
          {showDeadlineRail && (
            <DeadlineRail
              collapsed={railCollapsed}
              onToggleCollapse={() => setRailCollapsed((c) => !c)}
            />
          )}
        </div>
      </div>

      {/* Mobile Bottom Tab Bar (exact 5 tabs) */}
      <BottomTabBar />

      {sharedOverlays}
    </div>
  );
}
