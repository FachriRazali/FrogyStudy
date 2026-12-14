import React from 'react';
import { NavLink } from 'react-router-dom';
import { Sun, CheckSquare, FolderOpen, Clock, Sparkles } from 'lucide-react';
import { useApp } from '../../context/AppContext';

const TABS = [
  { to: '/dashboard', labelId: 'Hari Ini', labelEn: 'Today', icon: Sun },
  { to: '/tugas', labelId: 'Tugas', labelEn: 'Tasks', icon: CheckSquare },
  { to: '/drive', labelId: 'Materi', labelEn: 'Materials', icon: FolderOpen },
  { to: '/lobby', labelId: 'Fokus', labelEn: 'Focus', icon: Clock },
  { to: '/arena', labelId: 'Latihan', labelEn: 'Practice', icon: Sparkles },
];

export function BottomTabBar() {
  const { language } = useApp();
  const isEn = language === 'en';

  return (
    <nav
      aria-label={isEn ? 'Bottom navigation' : 'Navigasi bawah'}
      className="lg:hidden fixed bottom-0 inset-x-0 z-40 h-[64px] bg-[var(--surface)]/95 backdrop-blur-md border-t border-[var(--line)] px-1 pb-[env(safe-area-inset-bottom)] grid grid-cols-5 items-center"
    >
      {TABS.map(({ to, labelId, labelEn, icon: Icon }) => (
        <NavLink
          key={to}
          to={to}
          className={({ isActive }) =>
            `flex flex-col items-center justify-center gap-0.5 min-h-[48px] rounded-[12px] transition-colors ${
              isActive
                ? 'text-[var(--brand)] font-semibold'
                : 'text-[var(--muted)] hover:text-[var(--ink)] font-medium'
            }`
          }
        >
          {({ isActive }) => (
            <>
              <span
                className={`inline-flex items-center justify-center w-9 h-7 rounded-full transition-colors ${
                  isActive ? 'bg-[var(--brand-50)]' : ''
                }`}
              >
                <Icon className="w-[20px] h-[20px] shrink-0" />
              </span>
              <span className="text-[11px] leading-tight whitespace-nowrap">
                {isEn ? labelEn : labelId}
              </span>
            </>
          )}
        </NavLink>
      ))}
    </nav>
  );
}
