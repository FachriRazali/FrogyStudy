import React, { useState, useEffect, useRef } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import {
  LayoutDashboard,
  FolderOpen,
  ShoppingBag,
  Trophy,
  Target,
  Sun,
  Moon,
  Upload,
  Menu,
  X,
  CheckCircle2,
  AlertCircle,
  User,
  Cloud,
  Compass,
  Swords,
  Languages,
  ChevronDown,
  Gamepad2,
  Settings,
  Home,
  Users,
  BarChart3,
  CalendarClock,
  GraduationCap,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useApp } from '../context/AppContext';
import { APP_COPY } from '../lib/i18n';
import { AuthModal } from './AuthModal';
import { UploadModal } from './UploadModal';
import { MissionDrawer } from './MissionDrawer';
import { LofiPlayerDock } from './LofiPlayerDock';
import { CelebrationOverlay } from './CelebrationOverlay';
import { FrogyLogo } from './FrogyLogo';
import { PWAInstallButton } from './PWAInstallButton';
import { OfflineIndicator } from './OfflineIndicator';

function getPrimaryNavItems(lang: 'id' | 'en') {
  const n = APP_COPY[lang].nav;
  return [
    {
      to: '/dashboard',
      label: n.dashboard,
      navLabel: n.dashboard,
      icon: LayoutDashboard,
      color: 'text-[#0f766e] dark:text-[#64ffda]',
    },
    {
      to: '/drive',
      label: n.driveFull,
      navLabel: n.drive,
      icon: FolderOpen,
      color: 'text-[#0284c7] dark:text-[#38bdf8]',
    },
    {
      to: '/lobby',
      label: n.lobby,
      navLabel: n.lobby,
      icon: Compass,
      color: 'text-[#FF4081] dark:text-[#FF8AB3]',
    },
    {
      to: '/integrations/lms',
      label: n.lmsFull,
      navLabel: n.lms,
      icon: GraduationCap,
      color: 'text-[#0284c7] dark:text-[#64ffda]',
    },
  ];
}

function getPlayGroupItems(lang: 'id' | 'en') {
  const n = APP_COPY[lang].nav;
  return [
    {
      to: '/arena',
      label: n.arenaFull,
      navLabel: n.arena,
      icon: Swords,
      color: 'text-[#FF4081] dark:text-[#64ffda]',
    },
    {
      to: '/shop',
      label: n.shopFull,
      navLabel: n.shop,
      icon: ShoppingBag,
      color: 'text-[#7C5CBF] dark:text-[#c4b5fd]',
    },
    {
      to: '/rooms',
      label: n.roomsFull,
      navLabel: n.rooms,
      icon: Users,
      color: 'text-[#0284c7] dark:text-[#38bdf8]',
    },
    {
      to: '/stats',
      label: n.statsFull,
      navLabel: n.stats,
      icon: BarChart3,
      color: 'text-[#0f766e] dark:text-[#64ffda]',
    },
    {
      to: '/calendar',
      label: n.calendarFull,
      navLabel: n.calendar,
      icon: CalendarClock,
      color: 'text-[#ea580c] dark:text-[#fb923c]',
    },
    {
      to: '/leaderboard',
      label: n.leaderboardFull,
      navLabel: n.leaderboard,
      icon: Trophy,
      color: 'text-[#d97706] dark:text-[#fbbf24]',
    },
  ];
}

export function Layout({ children }: { children: React.ReactNode }) {
  const {
    user,
    quests,
    isFirebaseMode,
    theme,
    toggleTheme,
    language,
    toggleLanguage,
    toast,
    dismissToast,
    setAuthModalOpen,
    setUploadModalOpen,
    setMissionDrawerOpen,
  } = useApp();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [playDropdownOpen, setPlayDropdownOpen] = useState(false);
  const playDropdownRef = useRef<HTMLDivElement | null>(null);
  const location = useLocation();
  const isLanding = location.pathname === '/';
  const isWideViewer = location.pathname.startsWith('/viewer');
  const primaryNavItems = getPrimaryNavItems(language);
  const playItems = getPlayGroupItems(language);
  const copy = APP_COPY[language].nav;

  const isPlayActive =
    location.pathname.startsWith('/arena') ||
    location.pathname.startsWith('/shop') ||
    location.pathname.startsWith('/rooms') ||
    location.pathname.startsWith('/stats') ||
    location.pathname.startsWith('/calendar') ||
    location.pathname.startsWith('/leaderboard');

  const isSettingsActive = location.pathname.startsWith('/settings');

  useEffect(() => {
    setPlayDropdownOpen(false);
    setMobileMenuOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!playDropdownOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (playDropdownRef.current && !playDropdownRef.current.contains(e.target as Node)) {
        setPlayDropdownOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPlayDropdownOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [playDropdownOpen]);

  const completedMissions = quests.filter((q) => q.isCompleted).length;
  const totalMissions = quests.length || 7;

  const sharedOverlays = (
    <>
      {/* Celebratory / Status Toast */}
      <AnimatePresence>
        {toast && (
          <motion.div
            initial={{ opacity: 0, y: 20, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.96 }}
            transition={{ duration: 0.2 }}
            className="fixed bottom-16 sm:bottom-18 left-3 right-3 sm:left-auto sm:right-5 z-50 sm:max-w-sm sm:w-full rounded-2xl border border-[#c5d6ec] dark:border-[#2e4a72] bg-white dark:bg-[#172a45] p-3.5 sm:p-4 shadow-xl flex items-start gap-3"
          >
            {toast.tone === 'error' ? (
              <AlertCircle className="w-5 h-5 text-[#ef4444] shrink-0 mt-0.5" />
            ) : (
              <CheckCircle2
                className={`w-5 h-5 shrink-0 mt-0.5 ${
                  toast.tone === 'pink' ? 'text-[#FF4081]' : 'text-[#0f766e] dark:text-[#64ffda]'
                }`}
              />
            )}
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-[#0a192f] dark:text-[#e6f1ff]">
                {toast.title}
              </p>
              {toast.subtitle && (
                <p className="text-xs text-[#4a6285] dark:text-[#a8b2d1] mt-0.5 font-mono tabular-nums">
                  {toast.subtitle}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={dismissToast}
              className="p-1 rounded-lg text-[#4a6285] dark:text-[#a8b2d1] hover:text-[#0a192f] dark:hover:text-[#e6f1ff] cursor-pointer"
              aria-label={copy.closeToastAria}
            >
              <X className="w-4 h-4" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Global Celebrations, Drawers & Modals */}
      <CelebrationOverlay />
      <MissionDrawer />
      <AuthModal />
      <UploadModal />
      <OfflineIndicator />
    </>
  );

  if (isLanding) {
    return (
      <div className="min-h-screen flex flex-col pond-canvas-bg text-[#0a192f] dark:text-[#e6f1ff] overflow-x-hidden">
        {children}
        {sharedOverlays}
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col pond-canvas-bg text-[#0a192f] dark:text-[#e6f1ff] overflow-x-hidden">
      {/* Balanced 3-Zone Top Navbar */}
      <header className="sticky top-0 z-30 border-b border-[#c5d6ec] dark:border-[#233554] bg-[#e6f1ff]/95 dark:bg-[#172a45]/95 backdrop-blur-md">
        <div className="max-w-[1440px] mx-auto px-3 sm:px-5 lg:px-6 h-16 flex items-center justify-between gap-4">
          {/* Zone 1: Mobile Drawer Trigger + Brand */}
          <div className="flex items-center gap-2.5 shrink-0 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden w-10 h-10 flex items-center justify-center -ml-1 rounded-xl text-[#172a45] dark:text-[#a8b2d1] hover:bg-[#d7e5f8] dark:hover:bg-[#233554] cursor-pointer shrink-0"
              aria-label={copy.openMenu}
            >
              <Menu className="w-5 h-5" />
            </button>

            <NavLink
              to="/dashboard"
              className="flex items-center gap-2.5 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#64ffda] rounded-xl"
            >
              <FrogyLogo size="md" />
              <span className="font-display text-base sm:text-lg font-bold tracking-tight text-[#0a192f] dark:text-[#e6f1ff]">
                Animal<span className="text-[#FF4081] dark:text-[#64ffda]">Study</span>
              </span>
            </NavLink>
          </div>

          {/* Zone 2: Simplified 5-Slot Single-Row Navigation Rail (lg+) */}
          <nav
            className="hidden lg:flex items-center p-1 rounded-2xl bg-[#d8e6f8]/70 dark:bg-[#0a192f]/65 border border-[#c5d6ec]/80 dark:border-[#233554] min-w-0"
            aria-label={copy.mainNavAria}
          >
            {primaryNavItems.map(({ to, label, navLabel, icon: Icon, color }) => (
              <NavLink
                key={to}
                to={to}
                title={label}
                className={({ isActive }) => {
                  const active =
                    isActive ||
                    (to === '/integrations/lms' && location.pathname.startsWith('/spectrum'));
                  return `h-9 inline-flex items-center gap-1.5 px-2.5 xl:px-3.5 rounded-xl text-[13px] font-medium transition-all whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-white dark:bg-[#172a45] text-[#0a192f] dark:text-[#64ffda] font-semibold shadow-xs'
                      : 'text-[#324a6d] dark:text-[#a8b2d1] hover:text-[#0a192f] dark:hover:text-[#e6f1ff] hover:bg-white/45 dark:hover:bg-[#172a45]/50'
                  }`;
                }}
              >
                {({ isActive }) => {
                  const active =
                    isActive ||
                    (to === '/integrations/lms' && location.pathname.startsWith('/spectrum'));
                  return (
                    <>
                      <Icon
                        className={`hidden xl:inline w-3.5 h-3.5 shrink-0 ${
                          active ? color : 'opacity-75'
                        }`}
                      />
                      <span>{navLabel}</span>
                    </>
                  );
                }}
              </NavLink>
            ))}

            {/* Grouped "Main / Play" Dropdown (Arena, Shop, Leaderboard) */}
            <div ref={playDropdownRef} className="relative">
              <button
                type="button"
                onClick={() => setPlayDropdownOpen((v) => !v)}
                aria-expanded={playDropdownOpen}
                title={copy.playDesc}
                className={`h-9 inline-flex items-center gap-1.5 px-3 xl:px-3.5 rounded-xl text-[13px] font-medium transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                  isPlayActive
                    ? 'bg-white dark:bg-[#172a45] text-[#0a192f] dark:text-[#64ffda] font-semibold shadow-xs'
                    : 'text-[#324a6d] dark:text-[#a8b2d1] hover:text-[#0a192f] dark:hover:text-[#e6f1ff] hover:bg-white/45 dark:hover:bg-[#172a45]/50'
                }`}
              >
                <Gamepad2
                  className={`hidden xl:inline w-3.5 h-3.5 shrink-0 ${
                    isPlayActive ? 'text-[#FF4081] dark:text-[#64ffda]' : 'opacity-75'
                  }`}
                />
                <span>{copy.play}</span>
                <ChevronDown
                  className={`w-3.5 h-3.5 transition-transform duration-150 ${
                    playDropdownOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>

              <AnimatePresence>
                {playDropdownOpen && (
                  <motion.div
                    initial={{ opacity: 0, y: 6, scale: 0.97 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 4, scale: 0.97 }}
                    transition={{ duration: 0.14 }}
                    className="absolute left-0 top-full mt-2 w-56 rounded-2xl border border-[#c5d6ec] dark:border-[#2e4a72] bg-white dark:bg-[#172a45] p-1.5 shadow-xl z-40"
                  >
                    {playItems.map(({ to, label, icon: Icon, color }) => (
                      <NavLink
                        key={to}
                        to={to}
                        onClick={() => setPlayDropdownOpen(false)}
                        className={({ isActive }) =>
                          `flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-semibold transition-colors ${
                            isActive
                              ? 'bg-[#e6f1ff] dark:bg-[#0a192f] text-[#0a192f] dark:text-[#64ffda]'
                              : 'text-[#324a6d] dark:text-[#a8b2d1] hover:bg-[#f4f8ff] dark:hover:bg-[#0a192f]/60 hover:text-[#0a192f] dark:hover:text-[#e6f1ff]'
                          }`
                        }
                      >
                        <Icon className={`w-4 h-4 shrink-0 ${color}`} />
                        <span>{label}</span>
                      </NavLink>
                    ))}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {/* Settings */}
            <NavLink
              to="/settings"
              title={copy.settingsFull}
              className={() =>
                `h-9 inline-flex items-center gap-1.5 px-2.5 xl:px-3.5 rounded-xl text-[13px] font-medium transition-all whitespace-nowrap shrink-0 ${
                  isSettingsActive
                    ? 'bg-white dark:bg-[#172a45] text-[#0a192f] dark:text-[#64ffda] font-semibold shadow-xs'
                    : 'text-[#324a6d] dark:text-[#a8b2d1] hover:text-[#0a192f] dark:hover:text-[#e6f1ff] hover:bg-white/45 dark:hover:bg-[#172a45]/50'
                }`
              }
            >
              <Settings
                className={`hidden xl:inline w-3.5 h-3.5 shrink-0 ${
                  isSettingsActive ? 'text-[#0284c7] dark:text-[#64ffda]' : 'opacity-75'
                }`}
              />
              <span>{copy.settings}</span>
            </NavLink>
          </nav>

          {/* Zone 3: Uniform Height Utility Controls + Single Primary CTA */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setMissionDrawerOpen(true)}
              className="hidden sm:inline-flex items-center gap-1.5 h-9 px-3 rounded-xl border border-[#c5d6ec] dark:border-[#233554] bg-white/85 dark:bg-[#0a192f]/85 hover:border-[#FF4081] text-xs font-semibold text-[#172a45] dark:text-[#e6f1ff] transition-colors cursor-pointer whitespace-nowrap shrink-0"
              aria-label={copy.missionsFull}
              title={copy.missionsFull}
            >
              <Target className="w-3.5 h-3.5 text-[#FF4081] shrink-0" />
              <span className="hidden md:inline">{copy.missions}</span>
              <span className="font-mono tabular-nums text-[#D81B60] dark:text-[#FF8AB3]">
                {completedMissions}/{totalMissions}
              </span>
            </button>

            <div className="hidden sm:inline-flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={toggleTheme}
                className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-[#c5d6ec] dark:border-[#233554] bg-white/85 dark:bg-[#0a192f]/85 text-[#172a45] dark:text-[#e6f1ff] hover:border-[#64ffda] transition-colors cursor-pointer shrink-0"
                aria-label={copy.toggleThemeAria}
                title={theme === 'light' ? copy.themeDarkLabel : copy.themeLightLabel}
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
                className="inline-flex h-9 items-center gap-1.5 px-2.5 rounded-xl border border-[#c5d6ec] dark:border-[#233554] bg-white/85 dark:bg-[#0a192f]/85 text-[#172a45] dark:text-[#e6f1ff] hover:border-[#64ffda] transition-colors cursor-pointer shrink-0 text-xs font-bold"
                aria-label={language === 'id' ? 'Switch language to English' : 'Ganti bahasa ke Indonesia'}
                title={
                  language === 'id'
                    ? 'Bahasa: Indonesia (klik untuk English)'
                    : 'Language: English (click for Indonesia)'
                }
              >
                <Languages className="w-3.5 h-3.5 text-[#0f766e] dark:text-[#64ffda] shrink-0" />
                <span className="font-mono uppercase">{language}</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => setAuthModalOpen(true)}
              className="inline-flex items-center gap-1.5 h-9 px-3 rounded-xl border border-[#c5d6ec] dark:border-[#233554] bg-white/85 dark:bg-[#0a192f]/85 hover:border-[#64ffda] transition-colors cursor-pointer whitespace-nowrap shrink-0"
              title={isFirebaseMode ? copy.connectedCloud : copy.signInCloud}
            >
              <Cloud
                className={`w-3.5 h-3.5 shrink-0 ${
                  isFirebaseMode ? 'text-[#0f766e] dark:text-[#64ffda]' : 'text-[#FF4081]'
                }`}
              />
              <span className="text-xs font-semibold text-[#0a192f] dark:text-[#e6f1ff] max-w-[80px] truncate">
                {isFirebaseMode && user ? user.name.split(' ')[0] : copy.signIn}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setUploadModalOpen(true)}
              className="inline-flex items-center justify-center gap-1.5 h-9 px-3.5 rounded-xl bg-[#FF4081] hover:bg-[#E73370] text-white text-xs sm:text-sm font-semibold shadow-xs transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              aria-label={copy.uploadFileAria}
            >
              <Upload className="w-4 h-4 shrink-0" />
              <span className="hidden sm:inline">{copy.upload}</span>
            </button>
          </div>
        </div>
      </header>

      {/* Mobile & Tablet Navigation Drawer (< lg) */}
      <AnimatePresence>
        {mobileMenuOpen && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setMobileMenuOpen(false)}
              className="fixed inset-0 bg-[#040c18]/65 z-40 lg:hidden"
            />
            <motion.aside
              initial={{ x: -288 }}
              animate={{ x: 0 }}
              exit={{ x: -288 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              className="fixed inset-y-0 left-0 w-[288px] bg-white dark:bg-[#172a45] border-r border-[#c5d6ec] dark:border-[#233554] z-50 lg:hidden flex flex-col p-4"
            >
              <div className="flex items-center justify-between pb-4 border-b border-[#dbe7f7] dark:border-[#233554]">
                <div className="flex items-center gap-2.5">
                  <FrogyLogo size="sm" />
                  <span className="font-display text-lg font-bold text-[#0a192f] dark:text-[#e6f1ff]">
                    Animal<span className="text-[#FF4081] dark:text-[#64ffda]">Study</span>
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  className="w-9 h-9 flex items-center justify-center rounded-lg text-[#324a6d] dark:text-[#a8b2d1] hover:bg-[#e6f1ff] dark:hover:bg-[#0a192f]"
                  aria-label={copy.closeMenu}
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <nav className="py-4 space-y-1.5 flex-1 overflow-y-auto">
                {primaryNavItems.map(({ to, label, icon: Icon, color }) => (
                  <NavLink
                    key={to}
                    to={to}
                    onClick={() => setMobileMenuOpen(false)}
                    className={({ isActive }) =>
                      `flex items-center gap-3 min-h-[44px] px-3.5 py-2.5 rounded-xl text-sm font-medium ${
                        isActive
                          ? 'bg-[#e6f1ff] dark:bg-[#0a192f] text-[#0a192f] dark:text-[#64ffda] font-semibold border border-[#c5d6ec] dark:border-[#2e4a72]'
                          : 'text-[#324a6d] dark:text-[#a8b2d1] hover:bg-[#f4f8ff] dark:hover:bg-[#0a192f]/40'
                      }`
                    }
                  >
                    {({ isActive }) => (
                      <>
                        <Icon className={`w-4 h-4 shrink-0 ${isActive ? color : ''}`} />
                        <span>{label}</span>
                      </>
                    )}
                  </NavLink>
                ))}

                {/* Grouped Play / Main section */}
                <div className="pt-2 mt-2 border-t border-[#dbe7f7] dark:border-[#233554] space-y-1">
                  <p className="px-3.5 py-1 text-[11px] font-bold uppercase tracking-wider text-[#4a6285] dark:text-[#a8b2d1] flex items-center gap-1.5">
                    <Gamepad2 className="w-3.5 h-3.5" />
                    <span>{copy.play}</span>
                  </p>
                  {playItems.map(({ to, label, icon: Icon, color }) => (
                    <NavLink
                      key={to}
                      to={to}
                      onClick={() => setMobileMenuOpen(false)}
                      className={({ isActive }) =>
                        `flex items-center gap-3 min-h-[42px] px-3.5 py-2 rounded-xl text-sm font-medium ${
                          isActive
                            ? 'bg-[#e6f1ff] dark:bg-[#0a192f] text-[#0a192f] dark:text-[#64ffda] font-semibold border border-[#c5d6ec] dark:border-[#2e4a72]'
                            : 'text-[#324a6d] dark:text-[#a8b2d1] hover:bg-[#f4f8ff] dark:hover:bg-[#0a192f]/40'
                        }`
                      }
                    >
                      {({ isActive }) => (
                        <>
                          <Icon className={`w-4 h-4 shrink-0 ${isActive ? color : ''}`} />
                          <span>{label}</span>
                        </>
                      )}
                    </NavLink>
                  ))}
                </div>

                {/* Settings & Home */}
                <div className="pt-2 mt-2 border-t border-[#dbe7f7] dark:border-[#233554] space-y-1">
                  <NavLink
                    to="/settings"
                    onClick={() => setMobileMenuOpen(false)}
                    className={() =>
                      `flex items-center gap-3 min-h-[44px] px-3.5 py-2.5 rounded-xl text-sm font-medium ${
                        isSettingsActive
                          ? 'bg-[#e6f1ff] dark:bg-[#0a192f] text-[#0a192f] dark:text-[#64ffda] font-semibold border border-[#c5d6ec] dark:border-[#2e4a72]'
                          : 'text-[#324a6d] dark:text-[#a8b2d1] hover:bg-[#f4f8ff] dark:hover:bg-[#0a192f]/40'
                      }`
                    }
                  >
                    <Settings className="w-4 h-4 shrink-0" />
                    <span>{copy.settingsFull}</span>
                  </NavLink>

                  <NavLink
                    to="/"
                    onClick={() => setMobileMenuOpen(false)}
                    className="flex items-center gap-3 min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-medium text-[#4a6285] dark:text-[#a8b2d1] hover:bg-[#f4f8ff] dark:hover:bg-[#0a192f]/40"
                  >
                    <Home className="w-4 h-4 shrink-0" />
                    <span>{copy.home}</span>
                  </NavLink>
                </div>

                <div className="pt-2 mt-2 border-t border-[#dbe7f7] dark:border-[#233554] space-y-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      setMissionDrawerOpen(true);
                    }}
                    className="w-full flex items-center justify-between min-h-[44px] px-3.5 py-2.5 rounded-xl text-sm font-semibold text-[#D81B60] dark:text-[#FF8AB3] bg-[#FF4081]/12 dark:bg-[#FF4081]/18 cursor-pointer"
                  >
                    <span className="flex items-center gap-3">
                      <Target className="w-4 h-4 shrink-0" />
                      <span>{copy.missionsFull}</span>
                    </span>
                    <span className="font-mono text-xs tabular-nums">
                      {completedMissions}/{totalMissions}
                    </span>
                  </button>

                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={toggleTheme}
                      className="flex items-center justify-center gap-2 min-h-[44px] px-3 py-2.5 rounded-xl text-xs font-semibold text-[#324a6d] dark:text-[#a8b2d1] bg-[#f4f8ff] dark:bg-[#0a192f] border border-[#c5d6ec] dark:border-[#233554] cursor-pointer"
                    >
                      {theme === 'light' ? (
                        <Moon className="w-4 h-4 shrink-0" />
                      ) : (
                        <Sun className="w-4 h-4 text-[#fbbf24] shrink-0" />
                      )}
                      <span className="truncate">
                        {theme === 'light' ? copy.darkModeBtn : copy.lightModeBtn}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={toggleLanguage}
                      className="flex items-center justify-center gap-2 min-h-[44px] px-3 py-2.5 rounded-xl text-xs font-bold text-[#0a192f] dark:text-[#64ffda] bg-[#f4f8ff] dark:bg-[#0a192f] border border-[#c5d6ec] dark:border-[#233554] cursor-pointer"
                    >
                      <Languages className="w-4 h-4 shrink-0" />
                      <span>{language === 'id' ? 'ID · Indo' : 'EN · Eng'}</span>
                    </button>
                  </div>

                  <PWAInstallButton variant="full" />
                </div>
              </nav>

              {user && (
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    setAuthModalOpen(true);
                  }}
                  className="pt-4 border-t border-[#dbe7f7] dark:border-[#233554] flex items-center gap-3 text-left min-h-[48px] cursor-pointer"
                >
                  <span className="w-9 h-9 rounded-xl bg-[#FF4081]/14 text-[#FF4081] flex items-center justify-center shrink-0">
                    <User className="w-4 h-4" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold truncate text-[#0a192f] dark:text-[#e6f1ff]">
                      {isFirebaseMode ? user.name : copy.connectGoogle}
                    </p>
                    <p className="text-xs text-[#4a6285] dark:text-[#a8b2d1] font-mono tabular-nums">
                      Lv.{user.level} · {user.coins} {copy.coinsShort} · {user.streakCount}{copy.dayShort}
                    </p>
                  </div>
                </button>
              )}
            </motion.aside>
          </>
        )}
      </AnimatePresence>

      {/* Main Content Container */}
      <main
        className={`flex-1 w-full mx-auto px-3 sm:px-5 lg:px-7 pt-4 sm:pt-7 pb-24 sm:pb-16 ${
          isWideViewer ? 'max-w-[1720px]' : 'max-w-[1320px]'
        }`}
      >
        {children}
      </main>

      {sharedOverlays}

      {/* Persistent Global Lofi & Focus Soundscape Mini Dock */}
      <LofiPlayerDock />
    </div>
  );
}
