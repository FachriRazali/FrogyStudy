import React from 'react';
import { NavLink } from 'react-router-dom';
import { Home, FolderOpen, Clock, Sparkles } from 'lucide-react';
import { LayoutGroup, motion } from 'motion/react';
import { useApp } from '../../context/AppContext';
import { useReducedMotionPref } from '../../context/MotionPreferencesContext';
import { APP_COPY } from '../../lib/i18n';
import { EASINGS } from '../../lib/motion';

export function BottomTabBar() {
  const { language } = useApp();
  const reducedMotion = useReducedMotionPref();
  const t = APP_COPY[language].nav;

  const tabs = [
    { to: '/dashboard', label: t.dashboard, icon: Home },
    { to: '/drive', label: t.drive, icon: FolderOpen },
    { to: '/lobby', label: t.lobby, icon: Clock },
    { to: '/arena', label: t.arena, icon: Sparkles },
  ];

  return (
    <LayoutGroup id="bottom-tab-bar-group">
      <nav
        aria-label={t.mainNavAria}
        data-mascot-avoid="true"
        className="lg:hidden fixed bottom-0 inset-x-0 z-40 h-[84px] bg-[var(--surface)]/95 backdrop-blur-md border-t border-[var(--line)] px-2 pb-[env(safe-area-inset-bottom)] flex items-center justify-around"
      >
        {tabs.map(({ to, label, icon: Icon }) => (
          <NavLink
            key={to}
            to={to}
            className={({ isActive }) =>
              `relative flex flex-col items-center justify-center gap-1 min-w-[68px] py-1.5 px-2.5 rounded-[14px] transition-colors duration-150 ${
                isActive
                  ? 'text-[var(--green-dark)] dark:text-[#7CE0B0] font-semibold'
                  : 'text-[var(--muted)] hover:text-[var(--ink)] font-medium'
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
                      layoutId="bottom-tab-active-pill"
                      transition={EASINGS.spring}
                      className="absolute inset-0 rounded-[14px] bg-[var(--green-light)]"
                      aria-hidden="true"
                    />
                  ))}
                <Icon
                  className={`relative z-10 w-6 h-6 shrink-0 ${
                    isActive ? 'text-[var(--green)]' : 'text-[var(--muted)]'
                  }`}
                />
                <span className="relative z-10 text-[12px] leading-tight whitespace-nowrap">
                  {label}
                </span>
              </>
            )}
          </NavLink>
        ))}
      </nav>
    </LayoutGroup>
  );
}
