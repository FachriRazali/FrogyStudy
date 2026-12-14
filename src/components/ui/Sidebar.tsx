import React, { useEffect, useRef, useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  Sun,
  CheckSquare,
  FolderOpen,
  Clock,
  Sparkles,
  User,
  GraduationCap,
  BarChart3,
  CreditCard,
  ShieldCheck,
  LogOut,
  LogIn,
  ChevronUp,
  CheckCircle2,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useApp } from '../../context/AppContext';
import { useLitWorkspace } from '../../hooks/useLitWorkspace';
import { getCourseColor } from '../../lib/litStore';
import { LitLogo } from '../LitLogo';
import { LitMascot } from '../mascot/LitMascot';
import { ThemeLangToggle } from '../ThemeLangToggle';

export interface SidebarProps {
  mobileOpen?: boolean;
  onCloseMobile?: () => void;
}

const MAIN_NAV = [
  { to: '/dashboard', labelId: 'Hari Ini', labelEn: 'Today', icon: Sun },
  { to: '/tugas', labelId: 'Tugas', labelEn: 'Tasks', icon: CheckSquare },
  { to: '/drive', labelId: 'Materi', labelEn: 'Materials', icon: FolderOpen },
  { to: '/lobby', labelId: 'Fokus', labelEn: 'Focus', icon: Clock },
  { to: '/arena', labelId: 'Latihan', labelEn: 'Practice', icon: Sparkles },
];

export function Sidebar({ mobileOpen = false, onCloseMobile }: SidebarProps) {
  const { user, folders, isFirebaseMode, language, setAuthModalOpen, signOutFirebase } = useApp();
  const { prefs, courses, lmsConnected, lmsSnapshot } = useLitWorkspace();
  const navigate = useNavigate();
  const location = useLocation();
  const isEn = language === 'en';

  const [avatarMenuOpen, setAvatarMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setAvatarMenuOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!avatarMenuOpen) return;
    const onDocClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setAvatarMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setAvatarMenuOpen(false);
    };
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [avatarMenuOpen]);

  useEffect(() => {
    if (!mobileOpen || !onCloseMobile) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseMobile();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [mobileOpen, onCloseMobile]);

  const courseEntries =
    courses.length > 0
      ? courses.slice(0, 6).map((c) => ({
          id: c.id,
          label: c.code,
          color: getCourseColor(c.code),
          to: `/tugas?course=${encodeURIComponent(c.code)}`,
        }))
      : folders.slice(0, 6).map((f) => ({
          id: f.id,
          label: f.name,
          color: f.color || getCourseColor(f.name),
          to: `/drive?folder=${encodeURIComponent(f.id)}`,
        }));

  const handleNav = (path: string) => {
    setAvatarMenuOpen(false);
    onCloseMobile?.();
    navigate(path);
  };

  const renderBody = (isDrawer: boolean) => (
    <div className="flex flex-col h-full bg-[var(--surface)] select-none">
      {/* Brand header */}
      <div className="px-5 pt-5 pb-4 flex items-center justify-between gap-2">
        <NavLink
          to="/dashboard"
          onClick={() => onCloseMobile?.()}
          className="inline-flex items-center rounded-[10px] py-0.5"
        >
          <LitLogo size="md" showTagline />
        </NavLink>

        {isDrawer && onCloseMobile && (
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label={isEn ? 'Close menu' : 'Tutup menu'}
            className="inline-flex items-center justify-center w-10 h-10 rounded-full text-[var(--muted)] hover:text-[var(--ink)] hover:bg-[var(--soft)] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        )}
      </div>

      {/* Main 5 Nav Items + Courses */}
      <nav
        className="flex-1 px-3 pb-4 overflow-y-auto space-y-6"
        aria-label={isEn ? 'Main navigation' : 'Navigasi utama'}
      >
        <div className="space-y-1">
          {MAIN_NAV.map(({ to, labelId, labelEn, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              onClick={() => onCloseMobile?.()}
              className={({ isActive }) =>
                `flex items-center gap-3 min-h-[44px] px-3.5 rounded-[12px] text-[14px] transition-colors ${
                  isActive
                    ? 'bg-[var(--brand-50)] text-[var(--brand)] font-semibold'
                    : 'text-[var(--muted)] hover:bg-[var(--soft)] hover:text-[var(--ink)] font-medium'
                }`
              }
            >
              {({ isActive }) => (
                <>
                  <Icon
                    className={`w-[18px] h-[18px] shrink-0 ${
                      isActive ? 'text-[var(--brand)]' : 'text-[var(--muted)]'
                    }`}
                  />
                  <span className="truncate">{isEn ? labelEn : labelId}</span>
                </>
              )}
            </NavLink>
          ))}
        </div>

        {/* Courses section */}
        <div className="pt-4 border-t border-[var(--line)] space-y-1.5">
          <div className="px-3.5 flex items-center justify-between">
            <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--muted)]">
              {isEn ? 'Courses' : 'Mata kuliah'}
            </p>
            <LinkButton
              onClick={() => handleNav('/integrations/lms')}
              label={isEn ? 'Manage' : 'Atur'}
            />
          </div>

          {courseEntries.length === 0 ? (
            <button
              type="button"
              onClick={() => handleNav('/integrations/lms')}
              className="w-full text-left px-3.5 py-2 rounded-[10px] text-[13px] text-[var(--muted)] hover:bg-[var(--soft)] hover:text-[var(--ink)] transition-colors cursor-pointer"
            >
              {isEn ? 'No courses yet · Connect LMS' : 'Belum ada mata kuliah · Hubungkan LMS'}
            </button>
          ) : (
            <div className="space-y-0.5">
              {courseEntries.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => handleNav(c.to)}
                  className="w-full flex items-center gap-2.5 min-h-[38px] px-3.5 rounded-[10px] text-[13px] font-medium text-[var(--muted)] hover:bg-[var(--soft)] hover:text-[var(--ink)] transition-colors text-left cursor-pointer"
                >
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{ backgroundColor: c.color }}
                    aria-hidden="true"
                  />
                  <span className="truncate">{c.label}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      </nav>

      {/* Bottom: Theme & Language toggle + LMS status chip + Profile Avatar Menu */}
      <div className="p-3 border-t border-[var(--line)] space-y-2.5 relative" ref={menuRef}>
        <ThemeLangToggle variant="full" />

        {/* LMS status chip */}
        <button
          type="button"
          onClick={() => handleNav('/integrations/lms')}
          className={`w-full flex items-center justify-between gap-2 min-h-[38px] px-3 rounded-full text-[12px] font-semibold transition-colors cursor-pointer ${
            lmsConnected
              ? 'bg-[var(--brand-50)] text-[var(--brand)] hover:bg-[var(--brand-100)]'
              : 'bg-[var(--soft)] text-[var(--muted)] hover:text-[var(--ink)] border border-[var(--line)]'
          }`}
        >
          <span className="flex items-center gap-1.5 min-w-0">
            {lmsConnected ? (
              <CheckCircle2 className="w-3.5 h-3.5 text-[var(--success)] shrink-0" />
            ) : (
              <GraduationCap className="w-3.5 h-3.5 shrink-0" />
            )}
            <span className="truncate">
              {lmsConnected
                ? `${lmsSnapshot?.universityName?.includes('Malaya') ? 'SPeCTRUM' : 'LMS'} ${
                    isEn ? 'connected' : 'terhubung'
                  }`
                : isEn
                  ? 'Connect campus LMS'
                  : 'Hubungkan LMS kampus'}
            </span>
          </span>
        </button>

        {/* Avatar Menu Popover */}
        <AnimatePresence>
          {avatarMenuOpen && (
            <motion.div
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 6 }}
              transition={{ duration: 0.14 }}
              role="menu"
              className="absolute bottom-[74px] left-3 right-3 rounded-[14px] border border-[var(--line)] bg-[var(--surface)] shadow-[var(--shadow-soft)] p-1.5 z-50 space-y-0.5"
            >
              <MenuAction
                icon={User}
                label={isEn ? 'Profile & Reminders' : 'Profil & Pengingat'}
                onClick={() => handleNav('/settings')}
              />
              <MenuAction
                icon={GraduationCap}
                label={isEn ? 'Campus / LMS' : 'Kampus / LMS'}
                onClick={() => handleNav('/integrations/lms')}
              />
              <MenuAction
                icon={BarChart3}
                label={isEn ? 'Statistics' : 'Statistik'}
                onClick={() => handleNav('/stats')}
              />
              <MenuAction
                icon={CreditCard}
                label={isEn ? 'Plans & Pricing' : 'Langganan'}
                onClick={() => handleNav('/langganan')}
              />
              <MenuAction
                icon={ShieldCheck}
                label={isEn ? 'Privacy Policy' : 'Kebijakan Privasi'}
                onClick={() => handleNav('/privasi')}
              />
              <div className="my-1 border-t border-[var(--line)]" />
              {isFirebaseMode ? (
                <MenuAction
                  icon={LogOut}
                  label={isEn ? 'Sign out' : 'Keluar'}
                  danger
                  onClick={() => {
                    setAvatarMenuOpen(false);
                    onCloseMobile?.();
                    void signOutFirebase();
                  }}
                />
              ) : (
                <MenuAction
                  icon={LogIn}
                  label={isEn ? 'Sign in with Google' : 'Masuk dengan Google'}
                  onClick={() => {
                    setAvatarMenuOpen(false);
                    onCloseMobile?.();
                    setAuthModalOpen(true);
                  }}
                />
              )}
            </motion.div>
          )}
        </AnimatePresence>

        {/* Profile Trigger */}
        <button
          type="button"
          onClick={() => setAvatarMenuOpen((v) => !v)}
          aria-expanded={avatarMenuOpen}
          aria-haspopup="menu"
          className="w-full flex items-center gap-2.5 p-2 rounded-[12px] hover:bg-[var(--soft)] border border-transparent hover:border-[var(--line)] transition-colors text-left cursor-pointer"
        >
          <span
            className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${
              prefs.mascotKind === 'sala' ? 'bg-[var(--action-50)]' : 'bg-[var(--brand-50)]'
            }`}
          >
            <LitMascot kind={prefs.mascotKind} mood="happy" size={30} animate={false} />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[13px] font-semibold text-[var(--ink)] truncate">
              {user?.name || (isEn ? 'LIT Guest' : 'Tamu LIT')}
            </p>
            <p className="text-[11px] text-[var(--muted)] truncate">
              {isFirebaseMode
                ? isEn
                  ? 'Google account active'
                  : 'Akun Google aktif'
                : isEn
                  ? 'Preview mode'
                  : 'Mode pratinjau'}
            </p>
          </div>
          <ChevronUp
            className={`w-4 h-4 text-[var(--muted)] shrink-0 transition-transform ${
              avatarMenuOpen ? '' : 'rotate-180'
            }`}
          />
        </button>
      </div>
    </div>
  );

  return (
    <>
      <aside
        aria-label={isEn ? 'Sidebar navigation' : 'Navigasi samping'}
        className="hidden lg:flex lg:flex-col lg:fixed lg:inset-y-0 lg:left-0 lg:w-[240px] lg:h-screen bg-[var(--surface)] border-r border-[var(--line)] z-30"
      >
        {renderBody(false)}
      </aside>

      <AnimatePresence>
        {mobileOpen && (
          <div className="lg:hidden fixed inset-0 z-50 flex">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.16 }}
              onClick={onCloseMobile}
              className="fixed inset-0 bg-[#1B1A3A]/40"
              aria-hidden="true"
            />
            <motion.aside
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ duration: 0.2, ease: 'easeOut' }}
              aria-label={isEn ? 'Navigation menu' : 'Menu navigasi'}
              className="relative z-10 w-[272px] max-w-[84vw] h-full bg-[var(--surface)] border-r border-[var(--line)] shadow-xl"
            >
              {renderBody(true)}
            </motion.aside>
          </div>
        )}
      </AnimatePresence>
    </>
  );
}

function LinkButton({ onClick, label }: { onClick: () => void; label: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="text-[11px] font-semibold text-[var(--brand)] hover:underline cursor-pointer"
    >
      {label}
    </button>
  );
}

function MenuAction({
  icon: Icon,
  label,
  onClick,
  danger = false,
}: {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  onClick: () => void;
  danger?: boolean;
}) {
  return (
    <button
      type="button"
      role="menuitem"
      onClick={onClick}
      className={`w-full flex items-center gap-2.5 min-h-[40px] px-3 rounded-[10px] text-[13px] font-medium transition-colors text-left cursor-pointer ${
        danger
          ? 'text-[var(--urgent)] hover:bg-[var(--urgent-50)]'
          : 'text-[var(--ink)] hover:bg-[var(--soft)]'
      }`}
    >
      <Icon className="w-4 h-4 shrink-0 opacity-80" />
      <span className="truncate">{label}</span>
    </button>
  );
}
