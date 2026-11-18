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
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useApp } from '../context/AppContext';
import { AuthModal } from './AuthModal';
import { UploadModal } from './UploadModal';
import { MissionDrawer } from './MissionDrawer';

const NAV_ITEMS = [
  { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard, color: 'text-[#3E7B58] dark:text-[#86CFA4]' },
  { to: '/drive', label: 'Study Drive', icon: FolderOpen, color: 'text-[#2B8A9E] dark:text-[#7CD0E2]' },
  { to: '/shop', label: 'Frogy Shop', icon: ShoppingBag, color: 'text-[#7C5CBF] dark:text-[#B9A4EB]' },
  { to: '/leaderboard', label: 'Leaderboard', icon: Trophy, color: 'text-[#E59524] dark:text-[#F6C06B]' },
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
    <div className="min-h-screen flex flex-col pond-canvas-bg text-[#1F1D1A] dark:text-[#F4F1EC] overflow-x-hidden">
      {/* Responsive Top Navbar (HP, iPad Portrait/Landscape & Desktop) */}
      <header className="sticky top-0 z-30 border-b border-[#E6E2DA] dark:border-[#342F2A] bg-[#F9F8F6]/96 dark:bg-[#1A1715]/96">
        <div className="max-w-[1460px] mx-auto px-3 sm:px-5 lg:px-6 xl:px-8 h-14 sm:h-16 flex items-center justify-between gap-2 md:gap-3 lg:gap-5">
          {/* Zone 1: Brand Wordmark + Mobile Menu Trigger */}
          <div className="flex items-center gap-2 sm:gap-2.5 shrink-0 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="md:hidden p-2 -ml-1.5 rounded-xl text-[#5C564F] dark:text-[#B4ACA3] hover:bg-[#EFECE5] dark:hover:bg-[#2C2723] cursor-pointer"
              aria-label="Buka menu navigasi"
            >
              <Menu className="w-5 h-5" />
            </button>

            <NavLink
              to="/dashboard"
              className="flex items-center gap-2 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF4081] rounded-xl"
            >
              <span className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-gradient-to-br from-[#839174] to-[#566B47] flex items-center justify-center shrink-0 shadow-xs">
                <svg viewBox="0 0 32 32" className="w-4 h-4 sm:w-5 sm:h-5" fill="none">
                  <circle cx="10.5" cy="11" r="4.5" fill="#F9F8F6" />
                  <circle cx="21.5" cy="11" r="4.5" fill="#F9F8F6" />
                  <circle cx="10.5" cy="11" r="2.2" fill="#1F1D1A" />
                  <circle cx="21.5" cy="11" r="2.2" fill="#1F1D1A" />
                  <circle cx="7.5" cy="19" r="2.5" fill="#FF4081" />
                  <circle cx="24.5" cy="19" r="2.5" fill="#FF4081" />
                  <path d="M11 20 Q16 25 21 20" stroke="#F9F8F6" strokeWidth="2.4" strokeLinecap="round" />
                </svg>
              </span>
              <span className="font-display text-base sm:text-lg font-bold tracking-tight text-[#1F1D1A] dark:text-[#F4F1EC]">
                FrogyStudy
              </span>
            </NavLink>
          </div>

          {/* Zone 2: Tablet (md+) & Desktop Navigation */}
          <nav className="hidden md:flex items-center gap-0.5 lg:gap-1.5 min-w-0" aria-label="Navigasi Utama">
            {NAV_ITEMS.map(({ to, label, icon: Icon, color }) => (
              <NavLink
                key={to}
                to={to}
                className={({ isActive }) =>
                  `inline-flex items-center gap-1.5 lg:gap-2 px-2.5 lg:px-3 xl:px-3.5 py-1.5 lg:py-2 rounded-xl text-xs lg:text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                    isActive
                      ? 'bg-white dark:bg-[#28231F] text-[#1F1D1A] dark:text-[#F4F1EC] font-semibold shadow-xs border border-[#E6E2DA] dark:border-[#3A342E]'
                      : 'text-[#5C564F] dark:text-[#B4ACA3] hover:text-[#1F1D1A] dark:hover:text-[#F4F1EC] hover:bg-white/60 dark:hover:bg-[#24201D]'
                  }`
                }
              >
                {({ isActive }) => (
                  <>
                    <Icon className={`hidden lg:inline w-4 h-4 shrink-0 ${isActive ? color : ''}`} />
                    <span>{label}</span>
                  </>
                )}
              </NavLink>
            ))}

            {/* Navbar Mission List Trigger */}
            <button
              type="button"
              onClick={() => setMissionDrawerOpen(true)}
              className="inline-flex items-center gap-1.5 px-2.5 lg:px-3 py-1.5 lg:py-2 rounded-xl text-xs lg:text-sm font-semibold text-[#D81B60] dark:text-[#FF8AB3] bg-[#FF4081]/10 dark:bg-[#FF4081]/16 hover:bg-[#FF4081]/18 transition-colors whitespace-nowrap shrink-0 cursor-pointer ml-0.5 lg:ml-1"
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
            {/* Mobile (<md) Mission Button */}
            <button
              type="button"
              onClick={() => setMissionDrawerOpen(true)}
              className="md:hidden inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-semibold text-[#D81B60] dark:text-[#FF8AB3] bg-[#FF4081]/10 cursor-pointer whitespace-nowrap shrink-0"
              aria-label="Buka Daftar Misi"
            >
              <Target className="w-3.5 h-3.5 shrink-0" />
              <span className="font-mono tabular-nums">{completedMissions}/{totalMissions}</span>
            </button>

            <button
              type="button"
              onClick={() => setAuthModalOpen(true)}
              className="inline-flex items-center gap-1.5 sm:gap-2 px-2.5 sm:px-3 py-1.5 rounded-xl border border-[#E6E2DA] dark:border-[#342F2A] bg-white dark:bg-[#24201D] hover:border-[#839174] transition-colors cursor-pointer whitespace-nowrap shrink-0"
              title={isFirebaseMode ? 'Terhubung ke Cloud Firestore' : 'Masuk dengan Google (Firebase)'}
            >
              {user && (
                <>
                  <span className="hidden xl:inline-flex items-center gap-1 font-mono text-xs font-semibold tabular-nums text-[#D94E28] dark:text-[#FF8562]">
                    <Flame className="w-3.5 h-3.5" />
                    {user.streakCount}h
                  </span>
                  <span className="hidden xl:inline text-[#DCD6CC] dark:text-[#3D3731]">|</span>
                  <span className="hidden xl:inline-flex items-center gap-1 font-mono text-xs font-semibold tabular-nums text-[#A47910] dark:text-[#F5C542]">
                    <Coins className="w-3.5 h-3.5" />
                    {user.coins}
                  </span>
                  <span className="hidden xl:inline text-[#DCD6CC] dark:text-[#3D3731]">|</span>
                </>
              )}
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1F1D1A] dark:text-[#F4F1EC] max-w-[78px] sm:max-w-[110px] truncate">
                <Cloud
                  className={`w-3.5 h-3.5 shrink-0 ${
                    isFirebaseMode ? 'text-[#3E7B58] dark:text-[#86CFA4]' : 'text-[#FF4081]'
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
              className="hidden sm:inline-flex p-2 lg:p-2.5 rounded-xl border border-[#E6E2DA] dark:border-[#342F2A] bg-white dark:bg-[#24201D] text-[#5C564F] dark:text-[#D5CEC5] hover:border-[#839174] transition-colors cursor-pointer shrink-0"
              aria-label="Ganti mode terang atau gelap"
              title={theme === 'light' ? 'Aktifkan Mode Gelap' : 'Aktifkan Mode Terang'}
            >
              {theme === 'light' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={() => setUploadModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 xl:px-4 py-2 rounded-xl bg-[#FF4081] hover:bg-[#E73370] text-white text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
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
              className="fixed inset-0 bg-black/45 z-40 md:hidden"
            />
            <motion.aside
              initial={{ x: -280 }}
              animate={{ x: 0 }}
              exit={{ x: -280 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              className="fixed inset-y-0 left-0 w-[280px] bg-white dark:bg-[#221E1B] border-r border-[#E6E2DA] dark:border-[#342F2A] z-50 md:hidden flex flex-col p-4"
            >
              <div className="flex items-center justify-between pb-4 border-b border-[#EFECE5] dark:border-[#312C27]">
                <span className="font-display text-lg font-bold">FrogyStudy</span>
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  className="p-1.5 rounded-lg text-[#6B655D]"
                  aria-label="Tutup menu"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <nav className="py-4 space-y-1 flex-1">
                {NAV_ITEMS.map(({ to, label, icon: Icon }) => (
                  <NavLink
                    key={to}
                    to={to}
                    onClick={() => setMobileMenuOpen(false)}
                    className={({ isActive }) =>
                      `flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium ${
                        isActive
                          ? 'bg-[#839174]/16 text-[#3E4C32] dark:text-[#DCE6D1] font-semibold'
                          : 'text-[#5C564F] dark:text-[#B4ACA3]'
                      }`
                    }
                  >
                    <Icon className="w-4 h-4" />
                    <span>{label}</span>
                  </NavLink>
                ))}

                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    setMissionDrawerOpen(true);
                  }}
                  className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-sm font-semibold text-[#D81B60] dark:text-[#FF8AB3] bg-[#FF4081]/10"
                >
                  <span className="flex items-center gap-3">
                    <Target className="w-4 h-4" />
                    <span>Daftar Misi</span>
                  </span>
                  <span className="font-mono text-xs tabular-nums">
                    {completedMissions}/{totalMissions}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={toggleTheme}
                  className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-sm font-medium text-[#5C564F] dark:text-[#B4ACA3] hover:bg-[#F5F2EC] dark:hover:bg-[#2C2723]"
                >
                  <span className="flex items-center gap-3">
                    {theme === 'light' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
                    <span>{theme === 'light' ? 'Mode Gelap' : 'Mode Terang'}</span>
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
                  className="pt-4 border-t border-[#EFECE5] dark:border-[#312C27] flex items-center gap-3 text-left"
                >
                  <span className="w-9 h-9 rounded-xl bg-[#FF4081]/14 text-[#FF4081] flex items-center justify-center shrink-0">
                    <User className="w-4 h-4" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold truncate">
                      {isFirebaseMode ? user.name : 'Hubungkan Google Firebase'}
                    </p>
                    <p className="text-xs text-[#6B655D] font-mono tabular-nums">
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
        className={`flex-1 w-full mx-auto px-3 sm:px-6 lg:px-8 py-5 sm:py-6 lg:py-8 ${
          isWideViewer ? 'max-w-[1460px]' : 'max-w-[1320px]'
        }`}
      >
        {children}
      </main>

      {/* Celebratory / Status Toast */}
      <AnimatePresence>
        {toast && (
          <motion.div
            initial={{ opacity: 0, y: 20, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.96 }}
            transition={{ duration: 0.2 }}
            className="fixed bottom-5 right-5 z-50 max-w-sm w-[calc(100%-2.5rem)] rounded-2xl border border-[#E6E2DA] dark:border-[#3A342E] bg-white dark:bg-[#26221F] p-4 shadow-xl flex items-start gap-3"
          >
            {toast.tone === 'error' ? (
              <AlertCircle className="w-5 h-5 text-[#DC2626] shrink-0 mt-0.5" />
            ) : (
              <CheckCircle2
                className={`w-5 h-5 shrink-0 mt-0.5 ${
                  toast.tone === 'pink' ? 'text-[#FF4081]' : 'text-[#3E7B58]'
                }`}
              />
            )}
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-[#1F1D1A] dark:text-[#F4F1EC]">
                {toast.title}
              </p>
              {toast.subtitle && (
                <p className="text-xs text-[#6B655D] dark:text-[#A8A096] mt-0.5 font-mono tabular-nums">
                  {toast.subtitle}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={dismissToast}
              className="p-1 rounded-lg text-[#8C857B] hover:text-[#1F1D1A] dark:hover:text-white"
              aria-label="Tutup notifikasi"
            >
              <X className="w-4 h-4" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Global Drawers & Modals */}
      <MissionDrawer />
      <AuthModal />
      <UploadModal />
    </div>
  );
}
