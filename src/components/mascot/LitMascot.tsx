import React from 'react';

export type LitMascotKind = 'sala' | 'lumi';
export type LitMascotMood = 'happy' | 'focus' | 'proud' | 'remind' | 'sad' | 'sleep';

export interface LitMascotProps {
  kind: LitMascotKind;
  mood?: LitMascotMood;
  size?: number;
  animate?: boolean;
  className?: string;
  label?: string;
}

/**
 * Flat inline SVG mascots for LIT (Learn It) — PRD LIT v0.2:
 * - Sala si Salamander: Coral (#FF6F61) with Crimson (#9B1B30) spots, thin ink (#1B1A3A) outline.
 * - Lumi si Lumba-lumba: Indigo (#2E2A88) with Indigo-50 (#EEEDF9) belly, thin ink (#1B1A3A) outline.
 * Supports 6 moods: happy | focus | proud | remind | sad | sleep.
 */
export function LitMascot({
  kind,
  mood = 'happy',
  size = 64,
  animate = true,
  className = '',
  label,
}: LitMascotProps) {
  const ariaLabel = label || (kind === 'sala' ? 'Sala si Salamander' : 'Lumi si Lumba-lumba');

  return (
    <span
      role="img"
      aria-label={ariaLabel}
      style={{ width: size, height: size }}
      className={`inline-flex items-center justify-center shrink-0 select-none ${
        animate ? 'lit-mascot-idle' : ''
      } ${className}`}
    >
      {kind === 'sala' ? <SalaSvg mood={mood} /> : <LumiSvg mood={mood} />}
    </span>
  );
}

function SalaSvg({ mood }: { mood: LitMascotMood }) {
  const stroke = '#1B1A3A';
  const coral = '#FF6F61';
  const coralSoft = '#FFF0EE';
  const crimson = '#9B1B30';
  const rock = '#D9D7F2';
  const spark = '#FF6F61';

  return (
    <svg viewBox="0 0 96 96" className="w-full h-full" fill="none" xmlns="http://www.w3.org/2000/svg">
      {/* Subtle warm ground / focus rock */}
      {mood === 'focus' ? (
        <ellipse cx="48" cy="79" rx="34" ry="8" fill={rock} stroke={stroke} strokeWidth="2" />
      ) : (
        <ellipse cx="48" cy="82" rx="28" ry="5" fill="#EEEDF9" opacity="0.7" />
      )}

      {/* Glowing tail tip for proud/happy */}
      {mood === 'proud' && (
        <>
          <circle cx="80" cy="54" r="9" fill="#FFF0EE" />
          <path
            d="M80 42L81.6 46.4L86 48L81.6 49.6L80 54L78.4 49.6L74 48L78.4 46.4L80 42Z"
            fill={spark}
          />
        </>
      )}

      {/* Curled Salamander Tail */}
      <path
        d="M64 68 C78 68 85 59 81 51 C78 46 72 49 74 54 C76 58 71 61 65 61"
        fill={coral}
        stroke={stroke}
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="77" cy="57" r="2.2" fill={crimson} />

      {/* Body */}
      <path
        d="M27 57 C25 46 34 38 48 38 C62 38 70 47 68 59 C66 69 58 75 47 75 C35 75 29 68 27 57 Z"
        fill={coral}
        stroke={stroke}
        strokeWidth="2.5"
        strokeLinejoin="round"
      />

      {/* Soft belly */}
      <ellipse cx="47" cy="61" rx="13" ry="9" fill={coralSoft} />

      {/* Crimson salamander spots on back/side */}
      <circle cx="33" cy="52" r="2.8" fill={crimson} />
      <circle cx="62" cy="51" r="2.5" fill={crimson} />
      <circle cx="59" cy="60" r="2" fill={crimson} />

      {/* Tiny feet */}
      <path
        d="M34 73 L30 78 M37 74 L35 79 M57 74 L60 79 M60 72 L64 77"
        stroke={stroke}
        strokeWidth="2.4"
        strokeLinecap="round"
      />

      {/* Salamander external gills (3 cute coral fronds on each side of head) */}
      <path
        d="M23 31 C16 28 14 24 16 22 M21 36 C13 35 12 32 14 30 M22 41 C15 42 14 40 16 38"
        stroke={crimson}
        strokeWidth="3.2"
        strokeLinecap="round"
      />
      <path
        d="M73 31 C80 28 82 24 80 22 M75 36 C83 35 84 32 82 30 M74 41 C81 42 82 40 80 38"
        stroke={crimson}
        strokeWidth="3.2"
        strokeLinecap="round"
      />

      {/* Head */}
      <ellipse
        cx="48"
        cy="36"
        rx="25"
        ry="19"
        fill={coral}
        stroke={stroke}
        strokeWidth="2.5"
      />

      {/* Crimson spots on forehead */}
      <circle cx="38" cy="23" r="2.6" fill={crimson} />
      <circle cx="48" cy="21" r="2" fill={crimson} />
      <circle cx="58" cy="23.5" r="2.4" fill={crimson} />

      {/* Cheeks */}
      <ellipse cx="30" cy="40" rx="3.4" ry="2" fill={crimson} opacity="0.28" />
      <ellipse cx="66" cy="40" rx="3.4" ry="2" fill={crimson} opacity="0.28" />

      {/* Eyes by mood */}
      {mood === 'sleep' ? (
        <>
          <path d="M33 35 Q37 38 41 35" stroke={stroke} strokeWidth="2.4" strokeLinecap="round" />
          <path d="M55 35 Q59 38 63 35" stroke={stroke} strokeWidth="2.4" strokeLinecap="round" />
          <text x="68" y="18" fill="#5E5B7A" fontSize="10" fontWeight="700" fontFamily="monospace">
            z
          </text>
          <text x="75" y="13" fill="#5E5B7A" fontSize="8" fontWeight="700" fontFamily="monospace">
            z
          </text>
        </>
      ) : mood === 'proud' ? (
        <>
          <path d="M33 36 Q37 31 41 36" stroke={stroke} strokeWidth="2.6" strokeLinecap="round" />
          <path d="M55 36 Q59 31 63 36" stroke={stroke} strokeWidth="2.6" strokeLinecap="round" />
        </>
      ) : mood === 'focus' ? (
        <>
          <circle cx="37" cy="35" r="4" fill={stroke} />
          <circle cx="59" cy="35" r="4" fill={stroke} />
          <circle cx="38.2" cy="33.8" r="1.3" fill="#FFFFFF" />
          <circle cx="60.2" cy="33.8" r="1.3" fill="#FFFFFF" />
          {/* Calm focused brow */}
          <path d="M33 29.5 L41 31" stroke={stroke} strokeWidth="2" strokeLinecap="round" />
          <path d="M63 29.5 L55 31" stroke={stroke} strokeWidth="2" strokeLinecap="round" />
        </>
      ) : mood === 'sad' ? (
        <>
          <circle cx="37" cy="36" r="3.6" fill={stroke} />
          <circle cx="59" cy="36" r="3.6" fill={stroke} />
          <circle cx="36" cy="34.8" r="1.2" fill="#FFFFFF" />
          <circle cx="58" cy="34.8" r="1.2" fill="#FFFFFF" />
          <path d="M32 30.5 L40 29" stroke={stroke} strokeWidth="2" strokeLinecap="round" />
          <path d="M64 30.5 L56 29" stroke={stroke} strokeWidth="2" strokeLinecap="round" />
        </>
      ) : (
        <>
          <circle cx="37" cy="35" r="4.2" fill={stroke} />
          <circle cx="59" cy="35" r="4.2" fill={stroke} />
          <circle cx="38.3" cy="33.6" r="1.5" fill="#FFFFFF" />
          <circle cx="60.3" cy="33.6" r="1.5" fill="#FFFFFF" />
        </>
      )}

      {/* Remind exclamation dot */}
      {mood === 'remind' && (
        <g>
          <circle cx="77" cy="18" r="7.5" fill="#9B1B30" stroke={stroke} strokeWidth="2" />
          <path d="M77 14V18.5" stroke="#FFFFFF" strokeWidth="2.2" strokeLinecap="round" />
          <circle cx="77" cy="21.5" r="1.2" fill="#FFFFFF" />
        </g>
      )}

      {/* Mouth by mood */}
      {mood === 'sad' ? (
        <path d="M43 45 Q48 41.5 53 45" stroke={stroke} strokeWidth="2.3" strokeLinecap="round" />
      ) : mood === 'sleep' ? (
        <ellipse cx="48" cy="43.5" rx="2.5" ry="1.8" fill={stroke} />
      ) : mood === 'remind' ? (
        <circle cx="48" cy="43.5" r="2.6" fill={stroke} />
      ) : mood === 'focus' ? (
        <path d="M44 43.5 Q48 45.2 52 43.5" stroke={stroke} strokeWidth="2.2" strokeLinecap="round" />
      ) : (
        <path d="M41 42.5 Q48 48 55 42.5" stroke={stroke} strokeWidth="2.4" strokeLinecap="round" />
      )}
    </svg>
  );
}

function LumiSvg({ mood }: { mood: LitMascotMood }) {
  const stroke = '#1B1A3A';
  const indigo = '#2E2A88';
  const belly = '#EEEDF9';
  const coral = '#FF6F61';
  const wave = '#D9D7F2';

  return (
    <svg viewBox="0 0 96 96" className="w-full h-full" fill="none" xmlns="http://www.w3.org/2000/svg">
      {/* Subtle water ripple */}
      <path
        d={
          mood === 'proud'
            ? 'M16 80 Q32 74 48 80 Q64 86 80 80'
            : 'M20 81 Q36 77 48 81 Q60 85 76 81'
        }
        stroke={wave}
        strokeWidth="3.5"
        strokeLinecap="round"
      />

      {/* Sparkle when proud */}
      {mood === 'proud' && (
        <path
          d="M78 16L79.8 20.6L84.4 22.4L79.8 24.2L78 28.8L76.2 24.2L71.6 22.4L76.2 20.6L78 16Z"
          fill={coral}
        />
      )}

      {/* Dorsal fin */}
      <path
        d="M52 21 C59 13 67 16 64 27"
        fill={indigo}
        stroke={stroke}
        strokeWidth="2.5"
        strokeLinejoin="round"
      />

      {/* Dolphin tail fluke */}
      <path
        d="M66 64 C74 67 82 65 86 58 C82 56 77 56 73 59 C78 63 82 69 78 75 C72 74 66 70 63 66"
        fill={indigo}
        stroke={stroke}
        strokeWidth="2.5"
        strokeLinejoin="round"
      />

      {/* Main Dolphin Body + Head Silhouette */}
      <path
        d="M21 48 C18 32 30 20 47 20 C62 20 73 32 72 48 C71 63 60 74 46 74 C31 74 23 63 21 48 Z"
        fill={indigo}
        stroke={stroke}
        strokeWidth="2.5"
        strokeLinejoin="round"
      />

      {/* Friendly snout */}
      <path
        d="M22 47 C13 48 12 56 21 57"
        fill={indigo}
        stroke={stroke}
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      {/* Indigo-50 belly */}
      <path
        d="M27 54 C30 66 40 72 52 71 C59 70 64 64 65 56 C57 60 39 60 27 54 Z"
        fill={belly}
      />

      {/* Side flippers */}
      <path
        d="M32 58 C24 62 24 69 31 68 C35 67 37 64 38 60"
        fill={indigo}
        stroke={stroke}
        strokeWidth="2.4"
        strokeLinejoin="round"
      />
      <path
        d="M62 56 C69 59 69 66 63 65 C60 64 58 61 58 58"
        fill={indigo}
        stroke={stroke}
        strokeWidth="2.4"
        strokeLinejoin="round"
      />

      {/* Soft cheek blush */}
      <ellipse cx="29" cy="48" rx="3.2" ry="1.9" fill={coral} opacity="0.55" />
      <ellipse cx="60" cy="48" rx="3.2" ry="1.9" fill={coral} opacity="0.55" />

      {/* Eyes by mood */}
      {mood === 'sleep' ? (
        <>
          <path d="M33 41 Q37 44 41 41" stroke="#FFFFFF" strokeWidth="2.4" strokeLinecap="round" />
          <path d="M51 41 Q55 44 59 41" stroke="#FFFFFF" strokeWidth="2.4" strokeLinecap="round" />
          <text x="69" y="18" fill="#8E8AF0" fontSize="10" fontWeight="700" fontFamily="monospace">
            z
          </text>
          <text x="76" y="12" fill="#8E8AF0" fontSize="8" fontWeight="700" fontFamily="monospace">
            z
          </text>
        </>
      ) : mood === 'proud' ? (
        <>
          <path d="M33 42 Q37 37 41 42" stroke="#FFFFFF" strokeWidth="2.6" strokeLinecap="round" />
          <path d="M51 42 Q55 37 59 42" stroke="#FFFFFF" strokeWidth="2.6" strokeLinecap="round" />
        </>
      ) : mood === 'focus' ? (
        <>
          <circle cx="37" cy="41" r="4.2" fill="#FFFFFF" />
          <circle cx="55" cy="41" r="4.2" fill="#FFFFFF" />
          <circle cx="36.2" cy="41.4" r="2.2" fill={stroke} />
          <circle cx="54.2" cy="41.4" r="2.2" fill={stroke} />
          <path d="M33 35.5 L41 37" stroke="#EEEDF9" strokeWidth="2" strokeLinecap="round" />
          <path d="M59 35.5 L51 37" stroke="#EEEDF9" strokeWidth="2" strokeLinecap="round" />
        </>
      ) : mood === 'sad' ? (
        <>
          <circle cx="37" cy="42" r="4" fill="#FFFFFF" />
          <circle cx="55" cy="42" r="4" fill="#FFFFFF" />
          <circle cx="37" cy="42.8" r="2" fill={stroke} />
          <circle cx="55" cy="42.8" r="2" fill={stroke} />
          <path d="M32 37 L40 35" stroke="#EEEDF9" strokeWidth="2" strokeLinecap="round" />
          <path d="M60 37 L52 35" stroke="#EEEDF9" strokeWidth="2" strokeLinecap="round" />
        </>
      ) : (
        <>
          <circle cx="37" cy="41" r="4.4" fill="#FFFFFF" />
          <circle cx="55" cy="41" r="4.4" fill="#FFFFFF" />
          <circle cx="36.6" cy="41.2" r="2.3" fill={stroke} />
          <circle cx="54.6" cy="41.2" r="2.3" fill={stroke} />
          <circle cx="37.6" cy="40" r="0.9" fill="#FFFFFF" />
          <circle cx="55.6" cy="40" r="0.9" fill="#FFFFFF" />
        </>
      )}

      {/* Remind exclamation badge */}
      {mood === 'remind' && (
        <g>
          <circle cx="77" cy="18" r="7.5" fill={coral} stroke={stroke} strokeWidth="2" />
          <path d="M77 14V18.5" stroke={stroke} strokeWidth="2.2" strokeLinecap="round" />
          <circle cx="77" cy="21.5" r="1.2" fill={stroke} />
        </g>
      )}

      {/* Mouth */}
      {mood === 'sad' ? (
        <path d="M40 52 Q45 48.5 50 52" stroke="#FFFFFF" strokeWidth="2.2" strokeLinecap="round" />
      ) : mood === 'sleep' ? (
        <ellipse cx="45" cy="50" rx="2.4" ry="1.6" fill="#FFFFFF" />
      ) : mood === 'remind' ? (
        <circle cx="45" cy="50" r="2.5" fill="#FFFFFF" />
      ) : mood === 'focus' ? (
        <path d="M41 50 Q45 51.8 49 50" stroke="#FFFFFF" strokeWidth="2.2" strokeLinecap="round" />
      ) : (
        <path d="M38 49 Q45 54.5 52 49" stroke="#FFFFFF" strokeWidth="2.4" strokeLinecap="round" />
      )}
    </svg>
  );
}
