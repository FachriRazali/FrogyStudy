import React from 'react';
import { BossId } from '../lib/arenaData';

interface ArenaBossVisualProps {
  bossId: BossId;
  state: 'idle' | 'hit' | 'attack' | 'defeated';
  size?: 'sm' | 'md' | 'lg';
}

export function ArenaBossVisual({ bossId, state, size = 'lg' }: ArenaBossVisualProps) {
  const sizeCls =
    size === 'sm' ? 'w-16 h-16' : size === 'md' ? 'w-24 h-24' : 'w-32 h-32 sm:w-40 sm:h-40';

  const motionCls =
    state === 'hit'
      ? 'translate-x-2 -rotate-6 scale-95 opacity-80'
      : state === 'attack'
        ? '-translate-x-3 scale-110'
        : state === 'defeated'
          ? 'translate-y-4 rotate-12 opacity-40 grayscale'
          : 'translate-y-0 scale-100';

  if (bossId === 'slime') {
    return (
      <svg
        viewBox="0 0 120 120"
        className={`${sizeCls} transition-transform duration-200 ${motionCls}`}
        aria-label="Procrastination Slime Hunter Target"
      >
        <ellipse cx="60" cy="105" rx="40" ry="7" fill="rgba(10,25,47,0.35)" />
        {/* Slime Body */}
        <path
          d="M22 86 C20 50, 38 26, 60 26 C84 26, 102 50, 98 86 C96 98, 24 98, 22 86 Z"
          fill={state === 'hit' ? '#FF4081' : '#2dd4bf'}
          stroke="#0a192f"
          strokeWidth="3.5"
        />
        {/* Crown / Clock antenna */}
        <circle cx="60" cy="18" r="7" fill="#fbbf24" stroke="#0a192f" strokeWidth="3" />
        <path d="M60 18 L60 14 M60 18 L63 18" stroke="#0a192f" strokeWidth="2" strokeLinecap="round" />
        {/* Shine */}
        <ellipse cx="42" cy="48" rx="7" ry="12" transform="rotate(-18 42 48)" fill="#e6f1ff" opacity="0.45" />
        {/* Eyes */}
        {state === 'defeated' ? (
          <>
            <path d="M40 60 L48 68 M48 60 L40 68" stroke="#0a192f" strokeWidth="3.2" strokeLinecap="round" />
            <path d="M72 60 L80 68 M80 60 L72 68" stroke="#0a192f" strokeWidth="3.2" strokeLinecap="round" />
          </>
        ) : (
          <>
            <circle cx="44" cy="64" r="6" fill="#0a192f" />
            <circle cx="76" cy="64" r="6" fill="#0a192f" />
            <circle cx="42.5" cy="62" r="2" fill="#ffffff" />
            <circle cx="74.5" cy="62" r="2" fill="#ffffff" />
            {/* Angry brows when attacking */}
            <path d="M36 55 L50 59" stroke="#0a192f" strokeWidth="3" strokeLinecap="round" />
            <path d="M84 55 L70 59" stroke="#0a192f" strokeWidth="3" strokeLinecap="round" />
          </>
        )}
        {/* Mouth */}
        <path
          d={state === 'attack' ? 'M47 78 Q60 90 73 78 Z' : 'M49 78 Q60 72 71 78'}
          fill={state === 'attack' ? '#0a192f' : 'none'}
          stroke="#0a192f"
          strokeWidth="3"
          strokeLinecap="round"
        />
      </svg>
    );
  }

  if (bossId === 'golem') {
    return (
      <svg
        viewBox="0 0 120 120"
        className={`${sizeCls} transition-transform duration-200 ${motionCls}`}
        aria-label="Midterm Golem Hunter Target"
      >
        <ellipse cx="60" cy="108" rx="42" ry="7" fill="rgba(10,25,47,0.4)" />
        {/* Shoulders / Arms */}
        <rect
          x="14"
          y="46"
          width="18"
          height="42"
          rx="6"
          fill="#475569"
          stroke="#0a192f"
          strokeWidth="3.5"
        />
        <rect
          x="88"
          y="46"
          width="18"
          height="42"
          rx="6"
          fill="#475569"
          stroke="#0a192f"
          strokeWidth="3.5"
        />
        {/* Main Stone Torso */}
        <polygon
          points="32,34 88,34 96,96 24,96"
          fill={state === 'hit' ? '#fb7185' : '#64748b'}
          stroke="#0a192f"
          strokeWidth="3.5"
          strokeLinejoin="round"
        />
        {/* Glowing Rune */}
        <polygon
          points="60,68 70,79 60,90 50,79"
          fill={state === 'attack' ? '#FF4081' : '#38bdf8'}
          stroke="#0a192f"
          strokeWidth="2.5"
        />
        {/* Head Visor */}
        <rect x="40" y="18" width="40" height="24" rx="6" fill="#334155" stroke="#0a192f" strokeWidth="3.5" />
        {state === 'defeated' ? (
          <path d="M46 30 L74 30" stroke="#94a3b8" strokeWidth="3" strokeDasharray="4 4" />
        ) : (
          <>
            <rect x="46" y="25" width="28" height="9" rx="4" fill="#0a192f" />
            <circle cx="53" cy="29.5" r="3" fill={state === 'attack' ? '#FF4081' : '#38bdf8'} />
            <circle cx="67" cy="29.5" r="3" fill={state === 'attack' ? '#FF4081' : '#38bdf8'} />
          </>
        )}
      </svg>
    );
  }

  // Dragon
  return (
    <svg
      viewBox="0 0 120 120"
      className={`${sizeCls} transition-transform duration-200 ${motionCls}`}
      aria-label="Final Deadline Dragon Hunter Target"
    >
      <ellipse cx="60" cy="108" rx="44" ry="7" fill="rgba(10,25,47,0.42)" />
      {/* Wings */}
      <path
        d="M36 52 L10 24 L18 62 Z"
        fill="#be185d"
        stroke="#0a192f"
        strokeWidth="3"
        strokeLinejoin="round"
      />
      <path
        d="M84 52 L110 24 L102 62 Z"
        fill="#be185d"
        stroke="#0a192f"
        strokeWidth="3"
        strokeLinejoin="round"
      />
      {/* Horns */}
      <path d="M44 26 L34 8 L50 22 Z" fill="#fbbf24" stroke="#0a192f" strokeWidth="2.5" />
      <path d="M76 26 L86 8 L70 22 Z" fill="#fbbf24" stroke="#0a192f" strokeWidth="2.5" />
      {/* Body */}
      <path
        d="M34 40 C34 24, 86 24, 86 40 L92 94 C92 100, 28 100, 28 94 Z"
        fill={state === 'hit' ? '#fb923c' : '#FF4081'}
        stroke="#0a192f"
        strokeWidth="3.5"
      />
      {/* Belly Scales */}
      <path
        d="M44 58 L76 58 L78 96 L42 96 Z"
        fill="#fde68a"
        stroke="#0a192f"
        strokeWidth="2.5"
      />
      <path d="M45 70 L75 70 M44 82 L76 82" stroke="#d97706" strokeWidth="2" />
      {/* Eyes */}
      {state === 'defeated' ? (
        <>
          <path d="M42 36 L50 44 M50 36 L42 44" stroke="#0a192f" strokeWidth="3" strokeLinecap="round" />
          <path d="M70 36 L78 44 M78 36 L70 44" stroke="#0a192f" strokeWidth="3" strokeLinecap="round" />
        </>
      ) : (
        <>
          <polygon points="41,38 52,41 44,45" fill="#fef08a" stroke="#0a192f" strokeWidth="2" />
          <polygon points="79,38 68,41 76,45" fill="#fef08a" stroke="#0a192f" strokeWidth="2" />
        </>
      )}
      {/* Flame snout / Mouth */}
      <path
        d="M48 51 L60 56 L72 51"
        fill="none"
        stroke="#0a192f"
        strokeWidth="3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export const ArenaHunterVisual = ArenaBossVisual;
