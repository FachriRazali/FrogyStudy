import React, { useState, useEffect } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { X, CheckCircle2, AlertCircle, Menu } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useApp } from '../context/AppContext';
import { useReducedMotionPref } from '../context/MotionPreferencesContext';
import { APP_COPY } from '../lib/i18n';
import { EASINGS } from '../lib/motion';
import { AuthModal } from './AuthModal';
import { UploadModal } from './UploadModal';
import { MissionDrawer } from './MissionDrawer';
import { LofiPlayerDock } from './LofiPlayerDock';
import { CelebrationOverlay } from './CelebrationOverlay';
import { FrogyLogo } from './FrogyLogo';
import { FrogyMascot } from './FrogyMascot';
import { OfflineIndicator } from './OfflineIndicator';
import { OnboardingTour } from './OnboardingTour';
import { Sidebar, BottomTabBar } from './ui';

export function Layout({ children }: { children: React.ReactNode }) {
  const { user, isFirebaseMode, language, toast, dismissToast, setAuthModalOpen } = useApp();
  const reducedMotion = useReducedMotionPref();
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const location = useLocation();
  const isLanding = location.pathname === '/';
  const isWideViewer = location.pathname.startsWith('/viewer');
  const copy = APP_COPY[language].nav;

  useEffect(() => {
    setMobileSidebarOpen(false);
  }, [location.pathname]);

  const sharedOverlays = (
    <>
      <AnimatePresence>
        {toast && (
          <motion.div
            initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 20, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 12, scale: 0.96 }}
            transition={reducedMotion ? { duration: 0.14 } : EASINGS.toastSpring}
            className="fixed bottom-24 lg:bottom-6 left-4 right-4 sm:left-auto sm:right-6 z-[70] sm:max-w-sm sm:w-full rounded-[20px] border border-[var(--line)] bg-[var(--surface)] p-4 shadow-[var(--shadow-soft)] flex items-start gap-3"
          >
            {toast.tone === 'error' ? (
              <AlertCircle className="w-5 h-5 text-[#DC2626] shrink-0 mt-0.5" />
            ) : (
              <CheckCircle2
                className={`w-5 h-5 shrink-0 mt-0.5 ${
                  toast.tone === 'pink' ? 'text-[var(--pink)]' : 'text-[var(--green)]'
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
              className="p-1.5 rounded-lg text-[var(--muted)] hover:text-[var(--ink)] hover:bg-[var(--soft)] cursor-pointer"
              aria-label={copy.closeToastAria}
            >
              <X className="w-4 h-4" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      <CelebrationOverlay />
      <MissionDrawer />
      <AuthModal />
      <UploadModal />
      <OfflineIndicator />
      {!isLanding && <OnboardingTour />}
    </>
  );

  if (isLanding) {
    return (
      <div className="min-h-screen flex flex-col pond-canvas-bg text-[var(--ink)] overflow-x-hidden">
        {children}
        {sharedOverlays}
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col lg:flex-row pond-canvas-bg text-[var(--ink)] overflow-x-clip">
      {/* Desktop Fixed Sidebar (>=1024px) & Mobile Slide-over Drawer (<1024px) */}
      <Sidebar
        mobileOpen={mobileSidebarOpen}
        onCloseMobile={() => setMobileSidebarOpen(false)}
      />

      {/* Right Column: Compact Mobile Top Bar + Page Content */}
      <div className="flex-1 min-w-0 flex flex-col min-h-screen lg:pl-[244px]">
        {/* Compact Mobile/Tablet Header (<1024px): Sidebar Drawer Trigger + Logo + Account Pill */}
        <header className="lg:hidden sticky top-0 z-30 h-16 px-4 sm:px-5 border-b border-[var(--line)] bg-[var(--surface)]/95 backdrop-blur-md flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => setMobileSidebarOpen(true)}
              aria-label={copy.openSidebarAria}
              aria-expanded={mobileSidebarOpen}
              className="inline-flex items-center justify-center w-11 h-11 rounded-[14px] border border-[var(--line)] bg-[var(--soft)]/70 text-[var(--ink)] hover:bg-[var(--soft)] transition-colors cursor-pointer shrink-0"
            >
              <Menu className="w-5 h-5" />
            </button>

            <NavLink to="/dashboard" className="inline-flex items-center gap-2 shrink-0">
              <FrogyLogo size="sm" />
              <span className="font-display text-[18px] font-semibold tracking-tight text-[var(--ink)]">
                Animal<span className="text-[var(--green)]">Study</span>
              </span>
            </NavLink>
          </div>

          <button
            type="button"
            onClick={() => setAuthModalOpen(true)}
            aria-label={isFirebaseMode ? copy.manageAccount : copy.connectGoogle}
            className="inline-flex items-center gap-2 min-h-[44px] pl-1.5 pr-3 py-1 rounded-full bg-[var(--soft)] border border-[var(--line)] hover:bg-[var(--line)]/60 transition-colors cursor-pointer shrink-0"
          >
            <FrogyMascot
              size="xs"
              mood="happy"
              equippedMascot={user?.equippedMascot}
              equippedHat={user?.equippedHat}
              equippedGlasses={user?.equippedGlasses}
              equippedBackground={user?.equippedBackground}
              className="!w-8 !h-8"
            />
            <span className="text-[13px] font-semibold text-[var(--ink)] max-w-[90px] truncate">
              {isFirebaseMode && user?.name
                ? user.name.split(' ')[0]
                : user?.name?.split(' ')[0] || copy.signIn}
            </span>
          </button>
        </header>

        {/* Main Content Container: 20px mobile padding, 32-40px desktop padding */}
        <main
          className={`flex-1 w-full min-w-0 mx-auto px-5 py-6 lg:px-9 lg:py-9 xl:px-10 pb-28 lg:pb-12 ${
            isWideViewer ? 'max-w-[1640px]' : 'max-w-[1220px]'
          }`}
        >
          {children}
        </main>
      </div>

      {/* Mobile & Tablet Fixed Bottom Tab Bar (<1024px) */}
      <BottomTabBar />

      {sharedOverlays}

      {/* Persistent Global Lofi Mini Dock */}
      <LofiPlayerDock />
    </div>
  );
}
