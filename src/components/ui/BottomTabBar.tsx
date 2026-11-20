import React from 'react';
import { NavLink } from 'react-router-dom';
import { Home, FolderOpen, Clock, Sparkles } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { APP_COPY } from '../../lib/i18n';

export function BottomTabBar() {
  const { language } = useApp();
  const t = APP_COPY[language].nav;

  const tabs = [
    { to: '/dashboard', label: t.dashboard, icon: Home },
    { to: '/drive', label: t.drive, icon: FolderOpen },
    { to: '/lobby', label: t.lobby, icon: Clock },
    { to: '/arena', label: t.arena, icon: Sparkles },
  ];

  return (
    <nav
      aria-label={t.mainNavAria}
      className="lg:hidden fixed bottom-0 inset-x-0 z-40 h-[84px] bg-[var(--surface)]/95 backdrop-blur-md border-t border-[var(--line)] px-2 pb-[env(safe-area-inset-bottom)] flex items-center justify-around"
    >
      {tabs.map(({ to, label, icon: Icon }) => (
        <NavLink
          key={to}
          to={to}
          className={({ isActive }) =>
            `flex flex-col items-center justify-center gap-1 min-w-[68px] py-1.5 px-2.5 rounded-[14px] transition-colors duration-150 ${
              isActive
                ? 'bg-[var(--green-light)] text-[var(--green-dark)] dark:text-[#7CE0B0] font-semibold'
                : 'text-[var(--muted)] hover:text-[var(--ink)] font-medium'
            }`
          }
        >
          {({ isActive }) => (
            <>
              <Icon
                className={`w-6 h-6 shrink-0 ${
                  isActive ? 'text-[var(--green)]' : 'text-[var(--muted)]'
                }`}
              />
              <span className="text-[12px] leading-tight whitespace-nowrap">{label}</span>
            </>
          )}
        </NavLink>
      ))}
    </nav>
  );
}
