import React from 'react';
import { NavLink } from 'react-router-dom';
import { Sun, CheckSquare, FolderOpen, Clock, Sparkles } from 'lucide-react';

const TABS = [
  { to: '/dashboard', label: 'Hari Ini', icon: Sun },
  { to: '/tugas', label: 'Tugas', icon: CheckSquare },
  { to: '/drive', label: 'Materi', icon: FolderOpen },
  { to: '/lobby', label: 'Fokus', icon: Clock },
  { to: '/arena', label: 'Latihan', icon: Sparkles },
];

/**
 * Mobile Bottom Tab Bar (PRD LIT v0.2 §3):
 * Exactly 5 destinations: Hari Ini, Tugas, Materi, Fokus, Latihan.
 * Touch targets >= 44px; compact 64px height to preserve >= 85% scroll viewport.
 */
export function BottomTabBar() {
  return (
    <nav
      aria-label="Navigasi bawah"
      className="lg:hidden fixed bottom-0 inset-x-0 z-40 h-[64px] bg-[var(--surface)]/95 backdrop-blur-md border-t border-[var(--line)] px-1 pb-[env(safe-area-inset-bottom)] grid grid-cols-5 items-center"
    >
      {TABS.map(({ to, label, icon: Icon }) => (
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
              <span className="text-[11px] leading-tight whitespace-nowrap">{label}</span>
            </>
          )}
        </NavLink>
      ))}
    </nav>
  );
}
