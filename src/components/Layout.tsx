import React, { useState } from 'react';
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
  Flame,
  Coins,
  CheckCircle2,
  AlertCircle,
  User,
  Cloud,
  Compass,
  GraduationCap,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useApp } from '../context/AppContext';
import { AuthModal } from './AuthModal';
import { UploadModal } from './UploadModal';
import { MissionDrawer } from './MissionDrawer';
import { LofiPlayerDock } from './LofiPlayerDock';
import { FrogyLogo } from './FrogyLogo';

const NAV_ITEMS = [
  { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard, color: 'text-[#0f766e] dark:text-[#64ffda]' },
  { to: '/lobby', label: 'Focus Town', icon: Compass, color: 'text-[#FF4081] dark:text-[#FF8AB3]' },
  { to: '/drive', label: 'Study Drive', icon: FolderOpen, color: 'text-[#0284c7] dark:text-[#38bdf8]' },
  { to: '/shop', label: 'Frogy Shop', shortLabel: 'Shop', icon: ShoppingBag, color: 'text-[#7C5CBF] dark:text-[#c4b5fd]' },
  { to: '/leaderboard', label: 'Leaderboard', shortLabel: 'Ranking', icon: Trophy, color: 'text-[#d97706] dark:text-[#fbbf24]' },
  { to: '/integrations/lms', label: 'LMS Kampus', shortLabel: 'LMS', icon: GraduationCap, color: 'text-[#0284c7] dark:text-[#64ffda]' },
];

export function Layout({ children }: { children: React.ReactNode }) {
  const {
    user,
    quests,
    isFirebaseMode,
    theme,
    toggleTheme,
    toast,
    dismissToast,
    setAuthModalOpen,
    setUploadModalOpen,
    setMissionDrawerOpen,
  } = useApp();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const location = useLocation();
  const isWideViewer = location.pathname.startsWith('/viewer');

  const completedMissions = quests.filter((q) => q.isCompleted).length;
  const totalMissions = quests.length || 7;

  return (
    <div className="min-h-screen flex flex-col pond-canvas-bg text-[#0a192f] dark:text-[#e6f1ff] overflow-x-hidden">
      {/* Responsive Top Navbar (HP, iPad Portrait/Landscape & Desktop) */}
      <header className="sticky top-0 z-30 border-b border-[#c5d6ec] dark:border-[#233554] bg-[#e6f1ff]/96 dark:bg-[#172a45]/96 backdrop-blur-md">
        <div className="max-w-[1460px] mx-auto px-3 sm:px-5 lg:px-6 xl:px-8 h-14 sm:h-16 flex items-center justify-between gap-2 md:gap-3 lg:gap-5">
          {/* Zone 1: Brand Wordmark + Mobile Menu Trigger */}
          <div className="flex items-center gap-2 sm:gap-2.5 shrink-0 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="md:hidden min-w-[40px] min-h-[40px] flex items-center justify-center -ml-1.5 rounded-xl text-[#172a45] dark:text-[#a8b2d1] hover:bg-[#d7e5f8] dark:hover:bg-[#233554] cursor-pointer shrink-0"
              aria-label="Buka menu navigasi"
            >
              <Menu className="w-5 h-5" />
            </button>

            <NavLink
              to="/dashboard"
              className="flex items-center gap-2.5 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#64ffda] rounded-xl"
            >
              <FrogyLogo size="md" />
              <span className="font-display text-base sm:text-lg font-bold tracking-tight text-[#0a192f] dark:text-[#e6f1ff]">
                Frogy<span className="text-[#FF4081] dark:text-[#64ffda]">Study</span>
              </span>
            </NavLink>
          </div>

          {/* Zone 2: Tablet (md+) & Desktop Navigation */}
          <nav className="hidden md:flex items-center gap-0.5 lg:gap-1 min-w-0" aria-label="Navigasi Utama">
            {NAV_ITEMS.map(({ to, label, shortLabel, icon: Icon, color }) => (
              <NavLink
                key={to}
                to={to}
                className={({ isActive }) =>
                  `inline-flex items-center gap-1.5 px-2 lg:px-2.5 xl:px-3 py-1.5 lg:py-2 rounded-xl text-xs lg:text-[13px] xl:text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                    isActive
                      ? 'bg-white dark:bg-[#0a192f] text-[#0a192f] dark:text-[#e6f1ff] font-semibold shadow-xs border border-[#c5d6ec] dark:border-[#2e4a72]'
                      : 'text-[#324a6d] dark:text-[#a8b2d1] hover:text-[#0a192f] dark:hover:text-[#e6f1ff] hover:bg-white/70 dark:hover:bg-[#1d3456]'
                  }`
                }
              >
                {({ isActive }) => (
                  <>
                    <Icon className={`hidden xl:inline w-4 h-4 shrink-0 ${isActive ? color : ''}`} />
                    <span className="xl:hidden">{shortLabel || label}</span>
                    <span className="hidden xl:inline">{label}</span>
                  </>
                )}
              </NavLink>
            ))}

            {/* Navbar Mission List Trigger */}
            <button
              type="button"
              onClick={() => setMissionDrawerOpen(true)}
              className="inline-flex items-center gap-1.5 px-2 lg:px-2.5 xl:px-3 py-1.5 lg:py-2 rounded-xl text-xs lg:text-[13px] xl:text-sm font-semibold text-[#D81B60] dark:text-[#FF8AB3] bg-[#FF4081]/12 dark:bg-[#FF4081]/18 hover:bg-[#FF4081]/24 transition-colors whitespace-nowrap shrink-0 cursor-pointer ml-0.5 lg:ml-1"
            >
              <Target className="w-3.5 h-3.5 lg:w-4 lg:h-4 shrink-0" />
              <span>Misi</span>
              <span className="font-mono text-[11px] lg:text-xs tabular-nums">
                {completedMissions}/{totalMissions}
              </span>
            </button>
          </nav>

          {/* Zone 3: Wallet / Account / Theme / Primary Upload Action */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {/* Tablet (sm..md) Mission Button — moved to mobile drawer on <sm so 360px header stays uncluttered */}
            <button
              type="button"
              onClick={() => setMissionDrawerOpen(true)}
              className="hidden sm:inline-flex md:hidden items-center gap-1 min-h-[38px] px-2.5 py-1.5 rounded-xl text-xs font-semibold text-[#D81B60] dark:text-[#FF8AB3] bg-[#FF4081]/12 dark:bg-[#FF4081]/18 cursor-pointer whitespace-nowrap shrink-0"
              aria-label="Buka Daftar Misi"
            >
              <Target className="w-3.5 h-3.5 shrink-0" />
              <span className="font-mono tabular-nums">{completedMissions}/{totalMissions}</span>
            </button>

            <button
              type="button"
              onClick={() => setAuthModalOpen(true)}
              className="inline-flex items-center gap-1.5 sm:gap-2 min-h-[38px] px-2.5 sm:px-3 py-1.5 rounded-xl border border-[#c5d6ec] dark:border-[#233554] bg-white dark:bg-[#0a192f] hover:border-[#64ffda] transition-colors cursor-pointer whitespace-nowrap shrink-0"
              title={isFirebaseMode ? 'Terhubung ke Cloud Firestore' : 'Masuk dengan Google (Firebase)'}
            >
              {user && (
                <>
                  <span className="hidden xl:inline-flex items-center gap-1 font-mono text-xs font-semibold tabular-nums text-[#ea580c] dark:text-[#fb923c]">
                    <Flame className="w-3.5 h-3.5" />
                    {user.streakCount}h
                  </span>
                  <span className="hidden xl:inline text-[#c5d6ec] dark:text-[#233554]">|</span>
                  <span className="hidden xl:inline-flex items-center gap-1 font-mono text-xs font-semibold tabular-nums text-[#b45309] dark:text-[#fbbf24]">
                    <Coins className="w-3.5 h-3.5" />
                    {user.coins}
                  </span>
                  <span className="hidden xl:inline text-[#c5d6ec] dark:text-[#233554]">|</span>
                </>
              )}
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0a192f] dark:text-[#e6f1ff] max-w-[78px] sm:max-w-[110px] truncate">
                <Cloud
                  className={`w-3.5 h-3.5 shrink-0 ${
                    isFirebaseMode ? 'text-[#0f766e] dark:text-[#64ffda]' : 'text-[#FF4081]'
                  }`}
                />
                <span className="truncate sm:hidden">
                  {isFirebaseMode && user ? user.name.split(' ')[0] : 'Masuk'}
                </span>
                <span className="hidden sm:inline truncate">
                  {isFirebaseMode && user ? user.name.split(' ')[0] : 'Masuk Google'}
                </span>
              </span>
            </button>

            <button
              type="button"
              onClick={toggleTheme}
              className="hidden sm:inline-flex min-h-[38px] min-w-[38px] items-center justify-center p-2 lg:p-2.5 rounded-xl border border-[#c5d6ec] dark:border-[#233554] bg-white dark:bg-[#0a192f] text-[#172a45] dark:text-[#e6f1ff] hover:border-[#64ffda] transition-colors cursor-pointer shrink-0"
              aria-label="Ganti mode terang atau gelap"
              title={theme === 'light' ? 'Aktifkan Deep Navy Slate' : 'Aktifkan Soft White Terang'}
            >
              {theme === 'light' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4 text-[#fbbf24]" />}
            </button>

            <button
              type="button"
              onClick={() => setUploadModalOpen(true)}
              className="inline-flex items-center justify-center gap-1.5 min-h-[38px] px-3 sm:px-3 xl:px-4 py-1.5 rounded-xl bg-[#FF4081] hover:bg-[#E73370] text-white text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              aria-label="Unggah file materi"
            >
              <Upload className="w-4 h-4 shrink-0" />
              <span className="hidden xl:inline">Unggah</span>
            </button>
          </div>
        </div>
      </header>

      {/* Mobile Navigation Drawer (< md) */}
      <AnimatePresence>
        {mobileMenuOpen && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setMobileMenuOpen(false)}
              className="fixed inset-0 bg-[#040c18]/65 z-40 md:hidden"
            />
            <motion.aside
              initial={{ x: -280 }}
              animate={{ x: 0 }}
              exit={{ x: -280 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              className="fixed inset-y-0 left-0 w-[280px] bg-white dark:bg-[#172a45] border-r border-[#c5d6ec] dark:border-[#233554] z-50 md:hidden flex flex-col p-4"
            >
              <div className="flex items-center justify-between pb-4 border-b border-[#dbe7f7] dark:border-[#233554]">
                <div className="flex items-center gap-2.5">
                  <FrogyLogo size="sm" />
                  <span className="font-display text-lg font-bold text-[#0a192f] dark:text-[#e6f1ff]">
                    Frogy<span className="text-[#FF4081] dark:text-[#64ffda]">Study</span>
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  className="p-1.5 rounded-lg text-[#324a6d] dark:text-[#a8b2d1] hover:bg-[#e6f1ff] dark:hover:bg-[#0a192f]"
                  aria-label="Tutup menu"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <nav className="py-4 space-y-1.5 flex-1 overflow-y-auto">
                {NAV_ITEMS.map(({ to, label, icon: Icon }) => (
                  <NavLink
                    key={to}
                    to={to}
                    onClick={() => setMobileMenuOpen(false)}
                    className={({ isActive }) =>
                      `flex items-center gap-3 min-h-[44px] px-3.5 py-2.5 rounded-xl text-sm font-medium ${
                        isActive
                          ? 'bg-[#e6f1ff] dark:bg-[#0a192f] text-[#0a192f] dark:text-[#64ffda] font-semibold border border-[#c5d6ec] dark:border-[#2e4a72]'
                          : 'text-[#324a6d] dark:text-[#a8b2d1]'
                      }`
                    }
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{label}</span>
                  </NavLink>
                ))}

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
                    <span>Daftar Misi</span>
                  </span>
                  <span className="font-mono text-xs tabular-nums">
                    {completedMissions}/{totalMissions}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={toggleTheme}
                  className="w-full flex items-center justify-between min-h-[44px] px-3.5 py-2.5 rounded-xl text-sm font-medium text-[#324a6d] dark:text-[#a8b2d1] hover:bg-[#e6f1ff] dark:hover:bg-[#0a192f] cursor-pointer"
                >
                  <span className="flex items-center gap-3">
                    {theme === 'light' ? <Moon className="w-4 h-4 shrink-0" /> : <Sun className="w-4 h-4 text-[#fbbf24] shrink-0" />}
                    <span>{theme === 'light' ? 'Deep Navy Slate' : 'Soft White Terang'}</span>
                  </span>
                </button>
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
                      {isFirebaseMode ? user.name : 'Hubungkan Google Firebase'}
                    </p>
                    <p className="text-xs text-[#4a6285] dark:text-[#8892b0] font-mono tabular-nums">
                      Lv.{user.level} · {user.coins} Koin · {user.streakCount}h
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

      {/* Celebratory / Status Toast (positioned cleanly above Lofi Dock) */}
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
              className="p-1 rounded-lg text-[#4a6285] dark:text-[#8892b0] hover:text-[#0a192f] dark:hover:text-[#e6f1ff]"
              aria-label="Tutup notifikasi"
            >
              <X className="w-4 h-4" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Persistent Global Lofi & Focus Soundscape Mini Dock */}
      <LofiPlayerDock />

      {/* Global Drawers & Modals */}
      <MissionDrawer />
      <AuthModal />
      <UploadModal />
    </div>
  );
}
