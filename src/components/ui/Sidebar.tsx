import React, { useEffect, useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  Home,
  FolderOpen,
  Clock,
  Sparkles,
  GraduationCap,
  CalendarClock,
  BarChart3,
  Users,
  Trophy,
  ShoppingBag,
  Target,
  Settings,
  Languages,
  Sun,
  Moon,
  ChevronDown,
  X,
  LogIn,
  ExternalLink,
  ShieldCheck,
} from 'lucide-react';
import { AnimatePresence, LayoutGroup, motion } from 'motion/react';
import { useApp } from '../../context/AppContext';
import { useReducedMotionPref } from '../../context/MotionPreferencesContext';
import { APP_COPY } from '../../lib/i18n';
import { EASINGS } from '../../lib/motion';
import { FrogyLogo } from '../FrogyLogo';
import { FrogyMascot } from '../FrogyMascot';

export interface SidebarProps {
  mobileOpen?: boolean;
  onCloseMobile?: () => void;
}

type GroupKey = 'academic' | 'rewards' | 'prefs';

export function Sidebar({ mobileOpen = false, onCloseMobile }: SidebarProps) {
  const {
    user,
    quests,
    language,
    toggleLanguage,
    theme,
    toggleTheme,
    isFirebaseMode,
    setAuthModalOpen,
    setMissionDrawerOpen,
  } = useApp();
  const location = useLocation();
  const navigate = useNavigate();
  const reducedMotion = useReducedMotionPref();
  const t = APP_COPY[language].nav;

  const completedMissions = quests.filter((q) => q.isCompleted).length;
  const totalMissions = quests.length || 7;

  const isAcademicRoute =
    location.pathname.startsWith('/integrations/lms') ||
    location.pathname.startsWith('/spectrum') ||
    location.pathname.startsWith('/calendar') ||
    location.pathname.startsWith('/stats');

  const isRewardsRoute =
    location.pathname.startsWith('/rooms') ||
    location.pathname.startsWith('/leaderboard') ||
    location.pathname.startsWith('/shop');

  const isPrefsRoute = location.pathname.startsWith('/settings');

  const [openGroups, setOpenGroups] = useState<Record<GroupKey, boolean>>({
    academic: isAcademicRoute,
    rewards: isRewardsRoute,
    prefs: isPrefsRoute,
  });

  // Automatically expand whichever dropdown owns the active route
  useEffect(() => {
    setOpenGroups((prev) => ({
      academic: isAcademicRoute ? true : prev.academic,
      rewards: isRewardsRoute ? true : prev.rewards,
      prefs: isPrefsRoute ? true : prev.prefs,
    }));
  }, [isAcademicRoute, isRewardsRoute, isPrefsRoute]);

  // Close mobile drawer on Escape
  useEffect(() => {
    if (!mobileOpen || !onCloseMobile) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseMobile();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [mobileOpen, onCloseMobile]);

  const toggleGroup = (key: GroupKey) => {
    setOpenGroups((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const primaryItems = [
    { to: '/dashboard', label: t.dashboard, icon: Home },
    { to: '/drive', label: t.drive, icon: FolderOpen },
    { to: '/lobby', label: t.lobby, icon: Clock },
    { to: '/arena', label: t.arena, icon: Sparkles },
  ];

  const academicItems = [
    { to: '/integrations/lms', label: t.lms, icon: GraduationCap },
    { to: '/calendar', label: t.calendar, icon: CalendarClock },
    { to: '/stats', label: t.stats, icon: BarChart3 },
  ];

  const rewardsItems = [
    { to: '/rooms', label: t.rooms, icon: Users },
    { to: '/leaderboard', label: t.leaderboard, icon: Trophy },
    { to: '/shop', label: t.shop, icon: ShoppingBag },
  ];

  const handleNavClick = () => {
    onCloseMobile?.();
  };

  const renderSidebarBody = (isMobileDrawer: boolean) => (
    <LayoutGroup id={isMobileDrawer ? 'sidebar-mobile-group' : 'sidebar-desktop-group'}>
      <div className="flex flex-col h-full bg-[var(--surface)] select-none">
      {/* Header: Logo + optional Mobile Close */}
      <div className="px-5 pt-5 pb-4 flex items-center justify-between gap-2">
        <NavLink
          to="/dashboard"
          onClick={handleNavClick}
          className="inline-flex items-center gap-2.5 rounded-[14px] py-1 pr-2"
        >
          <FrogyLogo size="md" />
          <span className="font-display text-[20px] font-semibold tracking-tight text-[var(--ink)]">
            Animal<span className="text-[var(--green)]">Study</span>
          </span>
        </NavLink>

        {isMobileDrawer && onCloseMobile && (
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label={t.closeSidebarAria}
            className="inline-flex items-center justify-center w-10 h-10 rounded-[12px] text-[var(--muted)] hover:text-[var(--ink)] hover:bg-[var(--soft)] cursor-pointer transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        )}
      </div>

      {/* Scrollable Navigation + Dropdown Groups */}
      <nav
        className="flex-1 px-3 pb-4 space-y-5 overflow-y-auto"
        aria-label={t.mainNavAria}
      >
        {/* Core 4 Navigation Items */}
        <div className="space-y-1">
          <p className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-wider text-[var(--muted)]/80">
            {t.groupMain}
          </p>
          {primaryItems.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              onClick={handleNavClick}
              className={({ isActive }) =>
                `relative flex items-center gap-3 min-h-[44px] px-3.5 rounded-[14px] text-[15px] transition-colors duration-150 ${
                  isActive
                    ? 'text-[var(--green-dark)] dark:text-[#7CE0B0] font-semibold'
                    : 'text-[var(--muted)] hover:bg-[var(--soft)] hover:text-[var(--ink)] font-medium'
                }`
              }
            >
              {({ isActive }) => (
                <>
                  {isActive &&
                    (reducedMotion ? (
                      <span
                        className="absolute inset-0 rounded-[14px] bg-[var(--green-light)]"
                        aria-hidden="true"
                      />
                    ) : (
                      <motion.span
                        layoutId={isMobileDrawer ? 'sidebar-pill-mobile' : 'sidebar-pill-desktop'}
                        transition={EASINGS.spring}
                        className="absolute inset-0 rounded-[14px] bg-[var(--green-light)]"
                        aria-hidden="true"
                      />
                    ))}
                  <Icon
                    className={`relative z-10 w-5 h-5 shrink-0 ${
                      isActive ? 'text-[var(--green)]' : 'text-[var(--muted)]'
                    }`}
                  />
                  <span className="relative z-10 truncate">{label}</span>
                </>
              )}
            </NavLink>
          ))}
        </div>

        {/* Collapsible Dropdown Sections for Additional Features */}
        <div className="pt-3 border-t border-[var(--line)] space-y-1.5">
          {/* 1. Akademik & Progres Dropdown */}
          <div>
            <button
              type="button"
              onClick={() => toggleGroup('academic')}
              aria-expanded={openGroups.academic}
              className={`w-full flex items-center justify-between gap-2 min-h-[44px] px-3.5 rounded-[14px] text-[14px] font-semibold transition-colors cursor-pointer ${
                isAcademicRoute && !openGroups.academic
                  ? 'bg-[var(--green-light)]/70 text-[var(--green-dark)] dark:text-[#7CE0B0]'
                  : 'text-[var(--ink)] hover:bg-[var(--soft)]'
              }`}
            >
              <span className="flex items-center gap-3 min-w-0">
                <GraduationCap
                  className={`w-[18px] h-[18px] shrink-0 ${
                    isAcademicRoute ? 'text-[var(--green)]' : 'text-[var(--muted)]'
                  }`}
                />
                <span className="truncate">{t.groupAcademic}</span>
              </span>
              <ChevronDown
                className={`w-4 h-4 text-[var(--muted)] shrink-0 transition-transform duration-150 ${
                  openGroups.academic ? 'rotate-180' : ''
                }`}
              />
            </button>

            <AnimatePresence initial={false}>
              {openGroups.academic && (
                <motion.div
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                  transition={{ duration: 0.16 }}
                  className="overflow-hidden"
                >
                  <div className="mt-1 ml-4 pl-3 border-l border-[var(--line)] space-y-1 py-0.5">
                    {academicItems.map(({ to, label, icon: Icon }) => (
                      <NavLink
                        key={to}
                        to={to}
                        onClick={handleNavClick}
                        className={({ isActive }) =>
                          `relative flex items-center gap-2.5 min-h-[40px] px-3 rounded-[12px] text-[14px] transition-colors ${
                            isActive
                              ? 'text-[var(--green-dark)] dark:text-[#7CE0B0] font-semibold'
                              : 'text-[var(--muted)] hover:bg-[var(--soft)] hover:text-[var(--ink)] font-medium'
                          }`
                        }
                      >
                        {({ isActive }) => (
                          <>
                            {isActive &&
                              (reducedMotion ? (
                                <span
                                  className="absolute inset-0 rounded-[12px] bg-[var(--green-light)]"
                                  aria-hidden="true"
                                />
                              ) : (
                                <motion.span
                                  layoutId={
                                    isMobileDrawer ? 'sidebar-pill-mobile' : 'sidebar-pill-desktop'
                                  }
                                  transition={EASINGS.spring}
                                  className="absolute inset-0 rounded-[12px] bg-[var(--green-light)]"
                                  aria-hidden="true"
                                />
                              ))}
                            <Icon
                              className={`relative z-10 w-4 h-4 shrink-0 ${
                                isActive ? 'text-[var(--green)]' : 'text-[var(--muted)]'
                              }`}
                            />
                            <span className="relative z-10 truncate">{label}</span>
                          </>
                        )}
                      </NavLink>
                    ))}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* 2. Komunitas & Hadiah Dropdown */}
          <div>
            <button
              type="button"
              onClick={() => toggleGroup('rewards')}
              aria-expanded={openGroups.rewards}
              className={`w-full flex items-center justify-between gap-2 min-h-[44px] px-3.5 rounded-[14px] text-[14px] font-semibold transition-colors cursor-pointer ${
                isRewardsRoute && !openGroups.rewards
                  ? 'bg-[var(--green-light)]/70 text-[var(--green-dark)] dark:text-[#7CE0B0]'
                  : 'text-[var(--ink)] hover:bg-[var(--soft)]'
              }`}
            >
              <span className="flex items-center gap-3 min-w-0">
                <Trophy
                  className={`w-[18px] h-[18px] shrink-0 ${
                    isRewardsRoute ? 'text-[var(--green)]' : 'text-[var(--muted)]'
                  }`}
                />
                <span className="truncate">{t.groupRewards}</span>
              </span>
              <ChevronDown
                className={`w-4 h-4 text-[var(--muted)] shrink-0 transition-transform duration-150 ${
                  openGroups.rewards ? 'rotate-180' : ''
                }`}
              />
            </button>

            <AnimatePresence initial={false}>
              {openGroups.rewards && (
                <motion.div
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                  transition={{ duration: 0.16 }}
                  className="overflow-hidden"
                >
                  <div className="mt-1 ml-4 pl-3 border-l border-[var(--line)] space-y-1 py-0.5">
                    {rewardsItems.map(({ to, label, icon: Icon }) => (
                      <NavLink
                        key={to}
                        to={to}
                        onClick={handleNavClick}
                        className={({ isActive }) =>
                          `relative flex items-center gap-2.5 min-h-[40px] px-3 rounded-[12px] text-[14px] transition-colors ${
                            isActive
                              ? 'text-[var(--green-dark)] dark:text-[#7CE0B0] font-semibold'
                              : 'text-[var(--muted)] hover:bg-[var(--soft)] hover:text-[var(--ink)] font-medium'
                          }`
                        }
                      >
                        {({ isActive }) => (
                          <>
                            {isActive &&
                              (reducedMotion ? (
                                <span
                                  className="absolute inset-0 rounded-[12px] bg-[var(--green-light)]"
                                  aria-hidden="true"
                                />
                              ) : (
                                <motion.span
                                  layoutId={
                                    isMobileDrawer ? 'sidebar-pill-mobile' : 'sidebar-pill-desktop'
                                  }
                                  transition={EASINGS.spring}
                                  className="absolute inset-0 rounded-[12px] bg-[var(--green-light)]"
                                  aria-hidden="true"
                                />
                              ))}
                            <Icon
                              className={`relative z-10 w-4 h-4 shrink-0 ${
                                isActive ? 'text-[var(--green)]' : 'text-[var(--muted)]'
                              }`}
                            />
                            <span className="relative z-10 truncate">{label}</span>
                          </>
                        )}
                      </NavLink>
                    ))}

                    <button
                      type="button"
                      onClick={() => {
                        onCloseMobile?.();
                        setMissionDrawerOpen(true);
                      }}
                      className="w-full flex items-center justify-between gap-2 min-h-[40px] px-3 rounded-[12px] text-[14px] font-medium text-[var(--muted)] hover:bg-[var(--soft)] hover:text-[var(--ink)] transition-colors cursor-pointer"
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <Target className="w-4 h-4 text-[var(--pink)] shrink-0" />
                        <span className="truncate">{t.missionsFull}</span>
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-[var(--pink-light)] text-[var(--pink)] text-[12px] font-semibold tabular-nums shrink-0">
                        {completedMissions}/{totalMissions}
                      </span>
                    </button>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* 3. Preferensi & Pengaturan Dropdown */}
          <div>
            <button
              type="button"
              onClick={() => toggleGroup('prefs')}
              aria-expanded={openGroups.prefs}
              className={`w-full flex items-center justify-between gap-2 min-h-[44px] px-3.5 rounded-[14px] text-[14px] font-semibold transition-colors cursor-pointer ${
                isPrefsRoute && !openGroups.prefs
                  ? 'bg-[var(--green-light)]/70 text-[var(--green-dark)] dark:text-[#7CE0B0]'
                  : 'text-[var(--ink)] hover:bg-[var(--soft)]'
              }`}
            >
              <span className="flex items-center gap-3 min-w-0">
                <Settings
                  className={`w-[18px] h-[18px] shrink-0 ${
                    isPrefsRoute ? 'text-[var(--green)]' : 'text-[var(--muted)]'
                  }`}
                />
                <span className="truncate">{t.groupPrefs}</span>
              </span>
              <ChevronDown
                className={`w-4 h-4 text-[var(--muted)] shrink-0 transition-transform duration-150 ${
                  openGroups.prefs ? 'rotate-180' : ''
                }`}
              />
            </button>

            <AnimatePresence initial={false}>
              {openGroups.prefs && (
                <motion.div
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                  transition={{ duration: 0.16 }}
                  className="overflow-hidden"
                >
                  <div className="mt-1 ml-4 pl-3 border-l border-[var(--line)] space-y-1 py-0.5">
                    <NavLink
                      to="/settings"
                      onClick={handleNavClick}
                      className={({ isActive }) =>
                        `relative flex items-center gap-2.5 min-h-[40px] px-3 rounded-[12px] text-[14px] transition-colors ${
                          isActive
                            ? 'text-[var(--green-dark)] dark:text-[#7CE0B0] font-semibold'
                            : 'text-[var(--muted)] hover:bg-[var(--soft)] hover:text-[var(--ink)] font-medium'
                        }`
                      }
                    >
                      {({ isActive }) => (
                        <>
                          {isActive &&
                            (reducedMotion ? (
                              <span
                                className="absolute inset-0 rounded-[12px] bg-[var(--green-light)]"
                                aria-hidden="true"
                              />
                            ) : (
                              <motion.span
                                layoutId={
                                  isMobileDrawer ? 'sidebar-pill-mobile' : 'sidebar-pill-desktop'
                                }
                                transition={EASINGS.spring}
                                className="absolute inset-0 rounded-[12px] bg-[var(--green-light)]"
                                aria-hidden="true"
                              />
                            ))}
                          <Settings
                            className={`relative z-10 w-4 h-4 shrink-0 ${
                              isActive ? 'text-[var(--green)]' : 'text-[var(--muted)]'
                            }`}
                          />
                          <span className="relative z-10 truncate">{t.settings}</span>
                        </>
                      )}
                    </NavLink>

                    <button
                      type="button"
                      onClick={toggleLanguage}
                      className="w-full flex items-center justify-between gap-2 min-h-[40px] px-3 rounded-[12px] text-[14px] font-medium text-[var(--muted)] hover:bg-[var(--soft)] hover:text-[var(--ink)] transition-colors cursor-pointer"
                      aria-label={t.languageLabel}
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <Languages className="w-4 h-4 text-[var(--green)] shrink-0" />
                        <span className="truncate">{t.languageLabel}</span>
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-[var(--soft)] text-[var(--ink)] text-[12px] font-semibold">
                        {language === 'id' ? 'ID' : 'EN'}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={toggleTheme}
                      className="w-full flex items-center justify-between gap-2 min-h-[40px] px-3 rounded-[12px] text-[14px] font-medium text-[var(--muted)] hover:bg-[var(--soft)] hover:text-[var(--ink)] transition-colors cursor-pointer"
                      aria-label={t.toggleThemeAria}
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        {theme === 'light' ? (
                          <Moon className="w-4 h-4 text-[var(--muted)] shrink-0" />
                        ) : (
                          <Sun className="w-4 h-4 text-[#E1A948] shrink-0" />
                        )}
                        <span className="truncate">
                          {theme === 'light' ? t.themeDarkLabel : t.themeLightLabel}
                        </span>
                      </span>
                    </button>

                    <NavLink
                      to="/privasi"
                      onClick={handleNavClick}
                      className={({ isActive }) =>
                        `flex items-center gap-2.5 min-h-[40px] px-3 rounded-[12px] text-[14px] transition-colors ${
                          isActive
                            ? 'bg-[var(--green-light)] text-[var(--green-dark)] dark:text-[#7CE0B0] font-semibold'
                            : 'text-[var(--muted)] hover:bg-[var(--soft)] hover:text-[var(--ink)] font-medium'
                        }`
                      }
                    >
                      <ShieldCheck className="w-4 h-4 text-[var(--green)] shrink-0" />
                      <span className="truncate">
                        {language === 'id' ? 'Kebijakan Privasi' : 'Privacy Policy'}
                      </span>
                    </NavLink>

                    <button
                      type="button"
                      onClick={() => {
                        onCloseMobile?.();
                        navigate('/');
                      }}
                      className="w-full flex items-center gap-2.5 min-h-[40px] px-3 rounded-[12px] text-[14px] font-medium text-[var(--muted)] hover:bg-[var(--soft)] hover:text-[var(--ink)] transition-colors cursor-pointer"
                    >
                      <ExternalLink className="w-4 h-4 shrink-0" />
                      <span className="truncate">{t.home}</span>
                    </button>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>
      </nav>

      {/* Bottom Profile / Account Card */}
      <div className="p-3 border-t border-[var(--line)]">
        <button
          type="button"
          onClick={() => {
            onCloseMobile?.();
            setAuthModalOpen(true);
          }}
          className="w-full flex items-center gap-3 p-2.5 rounded-[16px] bg-[var(--soft)]/60 hover:bg-[var(--soft)] border border-[var(--line)] transition-colors text-left cursor-pointer"
        >
          <FrogyMascot
            size="xs"
            mood="happy"
            equippedMascot={user?.equippedMascot}
            equippedHat={user?.equippedHat}
            equippedGlasses={user?.equippedGlasses}
            equippedBackground={user?.equippedBackground}
          />
          <div className="min-w-0 flex-1">
            <p className="text-[14px] font-semibold text-[var(--ink)] truncate">
              {isFirebaseMode && user?.name ? user.name : user?.name || t.signIn}
            </p>
            <p className="text-[12px] text-[var(--muted)] truncate">
              {isFirebaseMode ? t.manageAccount : t.connectGoogle}
            </p>
          </div>
          <LogIn className="w-4 h-4 text-[var(--green)] shrink-0" />
        </button>
      </div>
      </div>
    </LayoutGroup>
  );

  return (
    <>
      {/* Desktop Fixed Sidebar (>=1024px) */}
      <aside
        aria-label={t.mainNavAria}
        className="hidden lg:flex lg:flex-col lg:fixed lg:inset-y-0 lg:left-0 lg:w-[244px] lg:h-screen bg-[var(--surface)] border-r border-[var(--line)] z-30"
      >
        {renderSidebarBody(false)}
      </aside>

      {/* Mobile & Tablet Slide-Over Sidebar Drawer (<1024px) */}
      <AnimatePresence>
        {mobileOpen && (
          <div className="lg:hidden fixed inset-0 z-50 flex">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.16 }}
              onClick={onCloseMobile}
              className="fixed inset-0 bg-black/40 backdrop-blur-xs"
              aria-hidden="true"
            />
            <motion.aside
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ duration: 0.2, ease: 'easeOut' }}
              aria-label={t.mainNavAria}
              className="relative z-10 w-[280px] max-w-[85vw] h-full bg-[var(--surface)] border-r border-[var(--line)] shadow-xl"
            >
              {renderSidebarBody(true)}
            </motion.aside>
          </div>
        )}
      </AnimatePresence>
    </>
  );
}
