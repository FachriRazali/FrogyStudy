import React, { useEffect, useRef } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import {
  ShoppingBag,
  Target,
  Trophy,
  GraduationCap,
  Settings,
  Languages,
  Sun,
  Moon,
  LogIn,
  LogOut,
  Users,
  CalendarClock,
  BarChart3,
  ChevronRight,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useApp } from '../../context/AppContext';
import { APP_COPY } from '../../lib/i18n';

interface ProfileMenuProps {
  open: boolean;
  onClose: () => void;
  anchor?: 'sidebar' | 'topbar';
  triggerRef?: React.RefObject<HTMLElement | null>;
}

export function ProfileMenu({
  open,
  onClose,
  anchor = 'sidebar',
  triggerRef,
}: ProfileMenuProps) {
  const {
    quests,
    theme,
    toggleTheme,
    language,
    toggleLanguage,
    isFirebaseMode,
    setAuthModalOpen,
    setMissionDrawerOpen,
  } = useApp();
  const menuRef = useRef<HTMLDivElement | null>(null);
  const navigate = useNavigate();
  const t = APP_COPY[language].nav;

  const completedMissions = quests.filter((q) => q.isCompleted).length;
  const totalMissions = quests.length || 7;

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        menuRef.current &&
        !menuRef.current.contains(target) &&
        (!triggerRef?.current || !triggerRef.current.contains(target))
      ) {
        onClose();
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [open, onClose, triggerRef]);

  const positionClass =
    anchor === 'sidebar'
      ? 'left-3 right-3 bottom-full mb-2'
      : 'right-4 top-full mt-2 w-[272px]';

  const navItems = [
    { to: '/shop', label: t.shop, icon: ShoppingBag },
    { to: '/leaderboard', label: t.leaderboard, icon: Trophy },
    { to: '/integrations/lms', label: t.lms, icon: GraduationCap },
    { to: '/rooms', label: t.rooms, icon: Users },
    { to: '/calendar', label: t.calendar, icon: CalendarClock },
    { to: '/stats', label: t.stats, icon: BarChart3 },
    { to: '/settings', label: t.settings, icon: Settings },
  ];

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          ref={menuRef}
          initial={{ opacity: 0, y: anchor === 'sidebar' ? 8 : -6, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: anchor === 'sidebar' ? 6 : -4, scale: 0.98 }}
          transition={{ duration: 0.15 }}
          role="menu"
          className={`absolute ${positionClass} z-50 rounded-[20px] border border-[var(--line)] bg-[var(--surface)] p-2 shadow-[var(--shadow-soft)] max-h-[76vh] overflow-y-auto`}
        >
          {/* Daily Missions button */}
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onClose();
              setMissionDrawerOpen(true);
            }}
            className="w-full flex items-center justify-between gap-2 px-3 py-2.5 min-h-[44px] rounded-[12px] text-[14px] font-medium text-[var(--ink)] hover:bg-[var(--green-light)] hover:text-[var(--green-dark)] transition-colors cursor-pointer"
          >
            <span className="flex items-center gap-2.5">
              <Target className="w-4 h-4 text-[var(--pink)] shrink-0" />
              <span>{t.missionsFull}</span>
            </span>
            <span className="text-[13px] font-semibold tabular-nums text-[var(--muted)]">
              {completedMissions}/{totalMissions}
            </span>
          </button>

          <div className="my-1.5 border-t border-[var(--line)]" />

          {/* Secondary feature pages */}
          <div className="space-y-0.5">
            {navItems.map(({ to, label, icon: Icon }) => (
              <NavLink
                key={to}
                to={to}
                role="menuitem"
                onClick={() => onClose()}
                className={({ isActive }) =>
                  `w-full flex items-center justify-between gap-2 px-3 py-2.5 min-h-[42px] rounded-[12px] text-[14px] font-medium transition-colors ${
                    isActive
                      ? 'bg-[var(--green-light)] text-[var(--green-dark)] dark:text-[#7CE0B0] font-semibold'
                      : 'text-[var(--ink)] hover:bg-[var(--soft)]'
                  }`
                }
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <Icon className="w-4 h-4 text-[var(--muted)] shrink-0" />
                  <span className="truncate">{label}</span>
                </span>
                <ChevronRight className="w-3.5 h-3.5 text-[var(--muted)] opacity-60 shrink-0" />
              </NavLink>
            ))}
          </div>

          <div className="my-1.5 border-t border-[var(--line)]" />

          {/* Language & Theme toggles */}
          <div className="grid grid-cols-2 gap-1.5 px-0.5">
            <button
              type="button"
              role="menuitem"
              onClick={toggleLanguage}
              className="flex items-center justify-center gap-1.5 min-h-[42px] px-2.5 rounded-[12px] bg-[var(--soft)] hover:bg-[var(--line)] text-[13px] font-semibold text-[var(--ink)] transition-colors cursor-pointer"
              aria-label={t.languageLabel}
            >
              <Languages className="w-4 h-4 text-[var(--green)] shrink-0" />
              <span>{language === 'id' ? 'ID' : 'EN'}</span>
            </button>

            <button
              type="button"
              role="menuitem"
              onClick={toggleTheme}
              className="flex items-center justify-center gap-1.5 min-h-[42px] px-2.5 rounded-[12px] bg-[var(--soft)] hover:bg-[var(--line)] text-[13px] font-semibold text-[var(--ink)] transition-colors cursor-pointer"
              aria-label={t.toggleThemeAria}
            >
              {theme === 'light' ? (
                <>
                  <Moon className="w-4 h-4 text-[var(--muted)] shrink-0" />
                  <span>{t.darkModeBtn}</span>
                </>
              ) : (
                <>
                  <Sun className="w-4 h-4 text-[#E1A948] shrink-0" />
                  <span>{t.lightModeBtn}</span>
                </>
              )}
            </button>
          </div>

          <div className="mt-1.5 pt-1.5 border-t border-[var(--line)]">
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                onClose();
                if (!isFirebaseMode) {
                  setAuthModalOpen(true);
                } else {
                  setAuthModalOpen(true);
                }
              }}
              className="w-full flex items-center gap-2.5 px-3 py-2.5 min-h-[44px] rounded-[12px] text-[14px] font-semibold text-[var(--ink)] hover:bg-[var(--soft)] transition-colors cursor-pointer"
            >
              {isFirebaseMode ? (
                <>
                  <LogOut className="w-4 h-4 text-[var(--muted)] shrink-0" />
                  <span>{t.manageAccount}</span>
                </>
              ) : (
                <>
                  <LogIn className="w-4 h-4 text-[var(--green)] shrink-0" />
                  <span className="text-[var(--green-dark)] dark:text-[#7CE0B0]">
                    {t.connectGoogle}
                  </span>
                </>
              )}
            </button>

            <button
              type="button"
              role="menuitem"
              onClick={() => {
                onClose();
                navigate('/');
              }}
              className="w-full text-left px-3 py-2 rounded-[10px] text-[13px] text-[var(--muted)] hover:text-[var(--ink)] hover:bg-[var(--soft)] transition-colors cursor-pointer"
            >
              {t.home}
            </button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
