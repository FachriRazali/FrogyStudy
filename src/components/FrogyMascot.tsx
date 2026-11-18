import React from 'react';
import { motion } from 'motion/react';
import { FrogyMood } from '../types';

interface FrogyMascotProps {
  mood?: FrogyMood;
  equippedHat?: string | null;
  equippedGlasses?: string | null;
  equippedBackground?: string | null;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  interactive?: boolean;
  onClick?: () => void;
  className?: string;
}

const SIZE_MAP = {
  xs: 44,
  sm: 64,
  md: 112,
  lg: 156,
  xl: 204,
};

export function FrogyMascot({
  mood = 'happy',
  equippedHat = null,
  equippedGlasses = null,
  equippedBackground = null,
  size = 'md',
  interactive = false,
  onClick,
  className = '',
}: FrogyMascotProps) {
  const px = SIZE_MAP[size];

  const shouldAnimateIdle = size === 'lg' || size === 'xl' || mood === 'celebrating';

  const bodyAnimation = shouldAnimateIdle
    ? mood === 'celebrating'
      ? { y: [0, -8, 0, -5, 0], rotate: [0, -2.5, 2.5, -1.5, 0] }
      : mood === 'studying'
        ? { y: [0, -2, 0] }
        : mood === 'reminder'
          ? { y: [0, 2, 0], rotate: [0, -1.5, 1.5, 0] }
          : { y: [0, -4, 0] }
    : undefined;

  const bodyTransition = shouldAnimateIdle
    ? mood === 'celebrating'
      ? { duration: 1.4, repeat: Infinity, ease: 'easeInOut' as const }
      : { duration: 3.4, repeat: Infinity, ease: 'easeInOut' as const }
    : undefined;

  return (
    <motion.div
      onClick={onClick}
      whileHover={interactive ? { scale: 1.05 } : undefined}
      whileTap={interactive ? { scale: 0.96 } : undefined}
      className={`relative inline-flex items-center justify-center select-none shrink-0 ${
        interactive ? 'cursor-pointer' : ''
      } ${className}`}
      style={{ width: px, height: px }}
      aria-label={`Maskot Frogy sedang ${mood}`}
    >
      <svg
        viewBox="0 0 200 200"
        width={px}
        height={px}
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="overflow-visible"
      >
        <defs>
          <clipPath id={`frogy-bg-clip-${size}-${equippedBackground || 'none'}`}>
            <rect x="8" y="8" width="184" height="184" rx="44" />
          </clipPath>
        </defs>

        {/* Background Layer */}
        <g clipPath={`url(#frogy-bg-clip-${size}-${equippedBackground || 'none'})`}>
          {equippedBackground === 'bg-teratai' && (
            <>
              <rect x="8" y="8" width="184" height="184" rx="44" fill="#DCE8DF" />
              <ellipse cx="100" cy="176" rx="84" ry="30" fill="#B5CEBC" />
              <ellipse cx="42" cy="166" rx="28" ry="12" fill="#839174" />
              <path d="M42 166 L66 161 L64 170 Z" fill="#B5CEBC" />
              <ellipse cx="162" cy="170" rx="22" ry="9" fill="#6F8060" />
              {/* Lotus flower */}
              <path d="M150 156 Q158 140 166 156 Q158 160 150 156 Z" fill="#FF4081" />
              <path d="M144 158 Q152 146 158 158 Z" fill="#FF79A8" />
              <path d="M158 158 Q166 146 172 158 Z" fill="#FF79A8" />
              <circle cx="46" cy="44" r="14" fill="#FFF7D6" opacity="0.9" />
            </>
          )}

          {equippedBackground === 'bg-sakura' && (
            <>
              <rect x="8" y="8" width="184" height="184" rx="44" fill="#FFEAF2" />
              <path d="M8 58 Q60 44 96 66" stroke="#8C6B63" strokeWidth="6" strokeLinecap="round" />
              <circle cx="42" cy="48" r="10" fill="#FF8AB3" />
              <circle cx="58" cy="40" r="8" fill="#FF4081" opacity="0.85" />
              <circle cx="76" cy="54" r="9" fill="#FFA6C5" />
              <circle cx="154" cy="44" r="6" fill="#FF8AB3" />
              <circle cx="166" cy="80" r="5" fill="#FF4081" opacity="0.65" />
              <circle cx="34" cy="112" r="5" fill="#FF8AB3" opacity="0.8" />
              <ellipse cx="100" cy="184" rx="88" ry="26" fill="#FFD3E3" />
            </>
          )}

          {equippedBackground === 'bg-perpustakaan' && (
            <>
              <rect x="8" y="8" width="184" height="184" rx="44" fill="#2A2420" />
              {/* Warm bookshelves */}
              <rect x="20" y="34" width="160" height="6" fill="#463C35" />
              <rect x="26" y="16" width="12" height="18" rx="2" fill="#839174" />
              <rect x="40" y="18" width="10" height="16" rx="2" fill="#FF4081" opacity="0.85" />
              <rect x="52" y="14" width="14" height="20" rx="2" fill="#C9A875" />
              <rect x="136" y="16" width="12" height="18" rx="2" fill="#95A584" />
              <rect x="150" y="19" width="14" height="15" rx="2" fill="#D97B66" />
              {/* Warm study lamp glow */}
              <circle cx="100" cy="110" r="64" fill="#FFD9A0" opacity="0.14" />
              <rect x="12" y="162" width="176" height="32" fill="#3C322B" />
            </>
          )}

          {!equippedBackground && (
            <rect
              x="8"
              y="8"
              width="184"
              height="184"
              rx="44"
              className="fill-[#ECEFE8] dark:fill-[#2B2723]"
            />
          )}
        </g>

        {/* Subtle frame border */}
        <rect
          x="8.5"
          y="8.5"
          width="183"
          height="183"
          rx="43.5"
          className="stroke-[#839174]/25 dark:stroke-[#839174]/30"
          strokeWidth="1.5"
        />

        {/* Animated Frogy Character Group */}
        <motion.g animate={bodyAnimation} transition={bodyTransition}>
          {/* Ground shadow */}
          <ellipse cx="100" cy="170" rx="44" ry="8" fill="#1A1715" opacity="0.12" />

          {/* Back legs / feet */}
          <ellipse cx="64" cy="160" rx="18" ry="10" fill="#6D7C5E" />
          <ellipse cx="136" cy="160" rx="18" ry="10" fill="#6D7C5E" />

          {/* Main plump body */}
          <ellipse cx="100" cy="134" rx="52" ry="38" fill="#839174" />
          {/* Cream belly */}
          <ellipse cx="100" cy="142" rx="34" ry="24" fill="#F4F1EA" />

          {/* Head */}
          <ellipse cx="100" cy="96" rx="56" ry="42" fill="#8D9C7E" />

          {/* Iconic frog eye bumps */}
          <circle cx="67" cy="64" r="22" fill="#8D9C7E" />
          <circle cx="133" cy="64" r="22" fill="#8D9C7E" />

          {/* Eye whites */}
          <circle cx="67" cy="64" r="15" fill="#FFFFFF" />
          <circle cx="133" cy="64" r="15" fill="#FFFFFF" />

          {/* Eyes based on mood */}
          {mood === 'celebrating' ? (
            <>
              {/* Happy curved arcs */}
              <path
                d="M58 66 Q67 55 76 66"
                stroke="#1F1D1A"
                strokeWidth="4.2"
                strokeLinecap="round"
                fill="none"
              />
              <path
                d="M124 66 Q133 55 142 66"
                stroke="#1F1D1A"
                strokeWidth="4.2"
                strokeLinecap="round"
                fill="none"
              />
            </>
          ) : mood === 'reminder' ? (
            <>
              {/* Soft pleading eyes */}
              <circle cx="68" cy="66" r="8.5" fill="#1F1D1A" />
              <circle cx="132" cy="66" r="8.5" fill="#1F1D1A" />
              <circle cx="64" cy="62" r="3.2" fill="#FFFFFF" />
              <circle cx="128" cy="62" r="3.2" fill="#FFFFFF" />
              <circle cx="71" cy="69" r="1.6" fill="#FFFFFF" />
              <circle cx="135" cy="69" r="1.6" fill="#FFFFFF" />
              {/* Worried brows */}
              <path d="M55 48 L74 44" stroke="#536146" strokeWidth="3.5" strokeLinecap="round" />
              <path d="M145 48 L126 44" stroke="#536146" strokeWidth="3.5" strokeLinecap="round" />
              {/* Tiny reminder sweat drop */}
              <path
                d="M156 76 C156 76 162 84 162 88 C162 91.5 159.3 94 156 94 C152.7 94 150 91.5 150 88 C150 84 156 76 156 76 Z"
                fill="#7EC8E3"
              />
            </>
          ) : (
            <>
              {/* Happy / Studying eyes */}
              <circle cx={mood === 'studying' ? 68 : 67} cy={mood === 'studying' ? 67 : 64} r="8" fill="#1F1D1A" />
              <circle cx={mood === 'studying' ? 132 : 133} cy={mood === 'studying' ? 67 : 64} r="8" fill="#1F1D1A" />
              <circle cx={mood === 'studying' ? 65 : 64} cy={mood === 'studying' ? 64 : 61} r="2.8" fill="#FFFFFF" />
              <circle cx={mood === 'studying' ? 129 : 130} cy={mood === 'studying' ? 64 : 61} r="2.8" fill="#FFFFFF" />
              {mood === 'studying' && (
                <>
                  <path d="M56 50 L76 53" stroke="#536146" strokeWidth="3" strokeLinecap="round" />
                  <path d="M144 50 L124 53" stroke="#536146" strokeWidth="3" strokeLinecap="round" />
                </>
              )}
            </>
          )}

          {/* Signature Vibrant Hot Pink rosy cheeks */}
          <ellipse cx="57" cy="96" rx="11" ry="6.5" fill="#FF4081" opacity="0.55" />
          <ellipse cx="143" cy="96" rx="11" ry="6.5" fill="#FF4081" opacity="0.55" />

          {/* Tiny nostrils */}
          <circle cx="94" cy="86" r="1.8" fill="#4B593F" />
          <circle cx="106" cy="86" r="1.8" fill="#4B593F" />

          {/* Mouth by mood */}
          {mood === 'celebrating' && (
            <>
              <path
                d="M78 97 Q100 120 122 97 Z"
                fill="#FF4081"
                stroke="#3A4531"
                strokeWidth="3"
                strokeLinejoin="round"
              />
              <path d="M88 106 Q100 113 112 106" fill="#FF8AB3" />
            </>
          )}
          {mood === 'happy' && (
            <path
              d="M79 98 Q100 114 121 98"
              stroke="#3A4531"
              strokeWidth="3.6"
              strokeLinecap="round"
              fill="none"
            />
          )}
          {mood === 'studying' && (
            <path
              d="M88 101 Q100 105 112 101"
              stroke="#3A4531"
              strokeWidth="3.2"
              strokeLinecap="round"
              fill="none"
            />
          )}
          {mood === 'reminder' && (
            <path
              d="M86 106 Q100 97 114 106"
              stroke="#3A4531"
              strokeWidth="3.4"
              strokeLinecap="round"
              fill="none"
            />
          )}

          {/* Arms */}
          {mood === 'celebrating' ? (
            <>
              <path d="M56 128 Q36 106 44 90" stroke="#7A896B" strokeWidth="12" strokeLinecap="round" />
              <path d="M144 128 Q164 106 156 90" stroke="#7A896B" strokeWidth="12" strokeLinecap="round" />
            </>
          ) : (
            <>
              <path d="M58 130 Q48 145 64 150" stroke="#7A896B" strokeWidth="11" strokeLinecap="round" />
              <path d="M142 130 Q152 145 136 150" stroke="#7A896B" strokeWidth="11" strokeLinecap="round" />
            </>
          )}

          {/* Studying open book prop */}
          {mood === 'studying' && (
            <g transform="translate(68, 134)">
              <path d="M0 10 Q16 4 32 10 L32 34 Q16 28 0 34 Z" fill="#FFFFFF" stroke="#FF4081" strokeWidth="2.4" />
              <path d="M32 10 Q48 4 64 10 L64 34 Q48 28 32 34 Z" fill="#FFF5F8" stroke="#FF4081" strokeWidth="2.4" />
              <line x1="8" y1="18" x2="24" y2="17" stroke="#839174" strokeWidth="2" strokeLinecap="round" />
              <line x1="8" y1="24" x2="22" y2="23" stroke="#839174" strokeWidth="2" strokeLinecap="round" />
              <line x1="40" y1="17" x2="56" y2="18" stroke="#839174" strokeWidth="2" strokeLinecap="round" />
              <line x1="40" y1="23" x2="54" y2="24" stroke="#839174" strokeWidth="2" strokeLinecap="round" />
            </g>
          )}

          {/* EQUIPPED GLASSES LAYER */}
          {equippedGlasses === 'kacamata-bulat' && (
            <g stroke="#2C2623" strokeWidth="3.2" fill="rgba(255,255,255,0.18)">
              <circle cx="67" cy="66" r="16" />
              <circle cx="133" cy="66" r="16" />
              <path d="M83 66 Q100 61 117 66" fill="none" />
            </g>
          )}

          {equippedGlasses === 'kacamata-bintang' && (
            <g>
              <polygon
                points="67,46 72,58 85,59 75,68 78,81 67,74 56,81 59,68 49,59 62,58"
                fill="rgba(255, 64, 129, 0.25)"
                stroke="#FF4081"
                strokeWidth="3"
                strokeLinejoin="round"
              />
              <polygon
                points="133,46 138,58 151,59 141,68 144,81 133,74 122,81 125,68 115,59 128,58"
                fill="rgba(255, 64, 129, 0.25)"
                stroke="#FF4081"
                strokeWidth="3"
                strokeLinejoin="round"
              />
              <line x1="83" y1="64" x2="117" y2="64" stroke="#FF4081" strokeWidth="3" />
            </g>
          )}

          {equippedGlasses === 'kacamata-pixel' && (
            <g>
              <rect x="49" y="57" width="36" height="16" fill="#1A1715" />
              <rect x="115" y="57" width="36" height="16" fill="#1A1715" />
              <rect x="85" y="61" width="30" height="6" fill="#1A1715" />
              <rect x="55" y="61" width="6" height="4" fill="#FFFFFF" />
              <rect x="63" y="65" width="6" height="4" fill="#FFFFFF" />
              <rect x="121" y="61" width="6" height="4" fill="#FFFFFF" />
              <rect x="129" y="65" width="6" height="4" fill="#FFFFFF" />
            </g>
          )}

          {/* EQUIPPED HAT LAYER */}
          {equippedHat === 'pita-pink' && (
            <g transform="translate(100, 52)">
              <path d="M0 0 C-10 -14 -26 -14 -24 2 C-22 14 -6 10 0 2 Z" fill="#FF4081" />
              <path d="M0 0 C10 -14 26 -14 24 2 C22 14 6 10 0 2 Z" fill="#FF4081" />
              <circle cx="0" cy="1" r="6" fill="#D81B60" />
            </g>
          )}

          {equippedHat === 'topi-wisuda' && (
            <g transform="translate(100, 44)">
              <polygon points="0,-18 46,-2 0,14 -46,-2" fill="#2A2624" stroke="#1A1715" strokeWidth="2" />
              <path d="M-22 6 L-22 18 Q0 25 22 18 L22 6 Z" fill="#3B3532" />
              <path d="M0 -2 L34 6 L34 22" stroke="#FF4081" strokeWidth="3" strokeLinecap="round" fill="none" />
              <circle cx="34" cy="24" r="4" fill="#FF4081" />
            </g>
          )}

          {equippedHat === 'mahkota-pink' && (
            <g transform="translate(100, 46)">
              <path
                d="M-28 12 L-32 -14 L-12 0 L0 -20 L12 0 L32 -14 L28 12 Z"
                fill="#F7C948"
                stroke="#C9961A"
                strokeWidth="2.5"
                strokeLinejoin="round"
              />
              <circle cx="0" cy="-2" r="4.5" fill="#FF4081" />
              <circle cx="-17" cy="4" r="3" fill="#FF4081" />
              <circle cx="17" cy="4" r="3" fill="#FF4081" />
            </g>
          )}

          {equippedHat === 'headphone-lofi' && (
            <g>
              <path
                d="M42 84 C42 30 158 30 158 84"
                stroke="#2C2623"
                strokeWidth="8"
                strokeLinecap="round"
                fill="none"
              />
              <path
                d="M52 50 C76 32 124 32 148 50"
                stroke="#FF4081"
                strokeWidth="4"
                strokeLinecap="round"
                fill="none"
              />
              <rect x="34" y="76" width="16" height="30" rx="8" fill="#FF4081" stroke="#2C2623" strokeWidth="2.5" />
              <rect x="150" y="76" width="16" height="30" rx="8" fill="#FF4081" stroke="#2C2623" strokeWidth="2.5" />
            </g>
          )}

          {equippedHat === 'baret-seni' && (
            <g transform="translate(100, 46)">
              <ellipse cx="-2" cy="2" rx="38" ry="15" transform="rotate(-10)" fill="#FF4081" stroke="#C2185B" strokeWidth="2" />
              <path d="M-4 -14 Q0 -22 6 -18" stroke="#C2185B" strokeWidth="3.5" strokeLinecap="round" fill="none" />
            </g>
          )}

          {/* Celebration stars */}
          {mood === 'celebrating' && (
            <g>
              <path d="M32 42 L35 50 L43 53 L35 56 L32 64 L29 56 L21 53 L29 50 Z" fill="#FF4081" />
              <path d="M168 38 L170 44 L176 46 L170 48 L168 54 L166 48 L160 46 L166 44 Z" fill="#F7C948" />
            </g>
          )}
        </motion.g>
      </svg>
    </motion.div>
  );
}

/**
 * Clean standalone icon preview for Frogy's Wardrobe shop cards
 */
export function ShopItemPreview({ slug, category }: { slug: string; category: string }) {
  if (category === 'Background') {
    return (
      <FrogyMascot
        mood="happy"
        equippedBackground={slug}
        size="md"
      />
    );
  }
  if (category === 'Hat') {
    return (
      <FrogyMascot
        mood="happy"
        equippedHat={slug}
        size="md"
      />
    );
  }
  return (
    <FrogyMascot
      mood="happy"
      equippedGlasses={slug}
      size="md"
    />
  );
}

interface FrogyHalfBodyProps {
  mood?: FrogyMood;
  equippedHat?: string | null;
  equippedGlasses?: string | null;
  isWaving?: boolean;
  width?: number;
  className?: string;
}

/**
 * Half-body Frogy mascot peeking upward from a bottom screen edge / corner,
 * with tiny paws gripping the edge and full support for hats, glasses, and tap animations.
 */
export function FrogyHalfBody({
  mood = 'happy',
  equippedHat = null,
  equippedGlasses = null,
  isWaving = false,
  width = 112,
  className = '',
}: FrogyHalfBodyProps) {
  const height = Math.round(width * 0.66);

  return (
    <svg
      viewBox="0 10 200 130"
      width={width}
      height={height}
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={`overflow-visible select-none ${className}`}
      aria-hidden="true"
    >
      <defs>
        <clipPath id="frogy-halfbody-bottom-clip">
          <rect x="-10" y="-20" width="220" height="156" />
        </clipPath>
      </defs>

      <g clipPath="url(#frogy-halfbody-bottom-clip)">
        <motion.g
          animate={
            isWaving
              ? { y: [0, -9, -2, -6, 0], rotate: [0, -3, 3, -2, 0] }
              : mood === 'celebrating'
                ? { y: [0, -5, 0], rotate: [0, -1.5, 1.5, 0] }
                : { y: [0, -2.5, 0] }
          }
          transition={
            isWaving
              ? { duration: 0.65, ease: 'easeOut' }
              : { duration: 3.2, repeat: Infinity, ease: 'easeInOut' }
          }
        >
          {/* Upper chest & shoulders (half-body cropped cleanly at bottom edge) */}
          <ellipse cx="100" cy="134" rx="54" ry="38" fill="#839174" />
          <ellipse cx="100" cy="140" rx="35" ry="24" fill="#F4F1EA" />

          {/* Head */}
          <ellipse cx="100" cy="94" rx="56" ry="42" fill="#8D9C7E" />

          {/* Iconic eye bumps */}
          <circle cx="67" cy="62" r="22" fill="#8D9C7E" />
          <circle cx="133" cy="62" r="22" fill="#8D9C7E" />

          {/* Eye whites */}
          <circle cx="67" cy="62" r="15" fill="#FFFFFF" />
          <circle cx="133" cy="62" r="15" fill="#FFFFFF" />

          {/* Eyes */}
          {mood === 'celebrating' || isWaving ? (
            <>
              <path
                d="M58 64 Q67 53 76 64"
                stroke="#1F1D1A"
                strokeWidth="4.2"
                strokeLinecap="round"
                fill="none"
              />
              <path
                d="M124 64 Q133 53 142 64"
                stroke="#1F1D1A"
                strokeWidth="4.2"
                strokeLinecap="round"
                fill="none"
              />
            </>
          ) : mood === 'reminder' ? (
            <>
              <circle cx="68" cy="64" r="8.2" fill="#1F1D1A" />
              <circle cx="132" cy="64" r="8.2" fill="#1F1D1A" />
              <circle cx="64" cy="60" r="3.1" fill="#FFFFFF" />
              <circle cx="128" cy="60" r="3.1" fill="#FFFFFF" />
            </>
          ) : (
            <>
              <circle cx={mood === 'studying' ? 68 : 67} cy={mood === 'studying' ? 65 : 62} r="8" fill="#1F1D1A" />
              <circle cx={mood === 'studying' ? 132 : 133} cy={mood === 'studying' ? 65 : 62} r="8" fill="#1F1D1A" />
              <circle cx={mood === 'studying' ? 65 : 64} cy={mood === 'studying' ? 62 : 59} r="2.8" fill="#FFFFFF" />
              <circle cx={mood === 'studying' ? 129 : 130} cy={mood === 'studying' ? 62 : 59} r="2.8" fill="#FFFFFF" />
            </>
          )}

          {/* Hot pink cheeks */}
          <ellipse cx="56" cy="94" rx="11" ry="6.5" fill="#FF4081" opacity="0.58" />
          <ellipse cx="144" cy="94" rx="11" ry="6.5" fill="#FF4081" opacity="0.58" />

          {/* Nostrils */}
          <circle cx="94" cy="84" r="1.8" fill="#4B593F" />
          <circle cx="106" cy="84" r="1.8" fill="#4B593F" />

          {/* Mouth */}
          {mood === 'celebrating' || isWaving ? (
            <>
              <path
                d="M79 95 Q100 116 121 95 Z"
                fill="#FF4081"
                stroke="#3A4531"
                strokeWidth="3"
                strokeLinejoin="round"
              />
              <path d="M89 103 Q100 110 111 103" fill="#FF8AB3" />
            </>
          ) : (
            <path
              d="M80 96 Q100 111 120 96"
              stroke="#3A4531"
              strokeWidth="3.5"
              strokeLinecap="round"
              fill="none"
            />
          )}

          {/* Equipped Glasses */}
          {equippedGlasses === 'kacamata-bulat' && (
            <g stroke="#2C2623" strokeWidth="3.2" fill="rgba(255,255,255,0.18)">
              <circle cx="67" cy="64" r="16" />
              <circle cx="133" cy="64" r="16" />
              <path d="M83 64 Q100 59 117 64" fill="none" />
            </g>
          )}

          {equippedGlasses === 'kacamata-bintang' && (
            <g>
              <polygon
                points="67,44 72,56 85,57 75,66 78,79 67,72 56,79 59,66 49,57 62,56"
                fill="rgba(255, 64, 129, 0.25)"
                stroke="#FF4081"
                strokeWidth="3"
                strokeLinejoin="round"
              />
              <polygon
                points="133,44 138,56 151,57 141,66 144,79 133,72 122,79 125,66 115,57 128,56"
                fill="rgba(255, 64, 129, 0.25)"
                stroke="#FF4081"
                strokeWidth="3"
                strokeLinejoin="round"
              />
              <line x1="83" y1="62" x2="117" y2="62" stroke="#FF4081" strokeWidth="3" />
            </g>
          )}

          {equippedGlasses === 'kacamata-pixel' && (
            <g>
              <rect x="49" y="55" width="36" height="16" fill="#1A1715" />
              <rect x="115" y="55" width="36" height="16" fill="#1A1715" />
              <rect x="85" y="59" width="30" height="6" fill="#1A1715" />
              <rect x="55" y="59" width="6" height="4" fill="#FFFFFF" />
              <rect x="63" y="63" width="6" height="4" fill="#FFFFFF" />
              <rect x="121" y="59" width="6" height="4" fill="#FFFFFF" />
              <rect x="129" y="63" width="6" height="4" fill="#FFFFFF" />
            </g>
          )}

          {/* Equipped Hat */}
          {equippedHat === 'pita-pink' && (
            <g transform="translate(100, 50)">
              <path d="M0 0 C-10 -14 -26 -14 -24 2 C-22 14 -6 10 0 2 Z" fill="#FF4081" />
              <path d="M0 0 C10 -14 26 -14 24 2 C22 14 6 10 0 2 Z" fill="#FF4081" />
              <circle cx="0" cy="1" r="6" fill="#D81B60" />
            </g>
          )}

          {equippedHat === 'topi-wisuda' && (
            <g transform="translate(100, 42)">
              <polygon points="0,-18 46,-2 0,14 -46,-2" fill="#2A2624" stroke="#1A1715" strokeWidth="2" />
              <path d="M-22 6 L-22 18 Q0 25 22 18 L22 6 Z" fill="#3B3532" />
              <path d="M0 -2 L34 6 L34 22" stroke="#FF4081" strokeWidth="3" strokeLinecap="round" fill="none" />
              <circle cx="34" cy="24" r="4" fill="#FF4081" />
            </g>
          )}

          {equippedHat === 'mahkota-pink' && (
            <g transform="translate(100, 44)">
              <path
                d="M-28 12 L-32 -14 L-12 0 L0 -20 L12 0 L32 -14 L28 12 Z"
                fill="#F7C948"
                stroke="#C9961A"
                strokeWidth="2.5"
                strokeLinejoin="round"
              />
              <circle cx="0" cy="-2" r="4.5" fill="#FF4081" />
              <circle cx="-17" cy="4" r="3" fill="#FF4081" />
              <circle cx="17" cy="4" r="3" fill="#FF4081" />
            </g>
          )}

          {equippedHat === 'headphone-lofi' && (
            <g>
              <path
                d="M42 82 C42 28 158 28 158 82"
                stroke="#2C2623"
                strokeWidth="8"
                strokeLinecap="round"
                fill="none"
              />
              <path
                d="M52 48 C76 30 124 30 148 48"
                stroke="#FF4081"
                strokeWidth="4"
                strokeLinecap="round"
                fill="none"
              />
              <rect x="34" y="74" width="16" height="30" rx="8" fill="#FF4081" stroke="#2C2623" strokeWidth="2.5" />
              <rect x="150" y="74" width="16" height="30" rx="8" fill="#FF4081" stroke="#2C2623" strokeWidth="2.5" />
            </g>
          )}

          {equippedHat === 'baret-seni' && (
            <g transform="translate(100, 44)">
              <ellipse cx="-2" cy="2" rx="38" ry="15" transform="rotate(-10)" fill="#FF4081" stroke="#C2185B" strokeWidth="2" />
              <path d="M-4 -14 Q0 -22 6 -18" stroke="#C2185B" strokeWidth="3.5" strokeLinecap="round" fill="none" />
            </g>
          )}

          {/* Tiny frog paws gripping the bottom edge, or waving right paw on tap! */}
          <g>
            {/* Left paw */}
            <ellipse cx="58" cy="131" rx="14" ry="7.5" fill="#7A896B" stroke="#5E6B51" strokeWidth="2" />
            <circle cx="51" cy="127" r="3" fill="#7A896B" />
            <circle cx="58" cy="125.5" r="3" fill="#7A896B" />
            <circle cx="65" cy="127" r="3" fill="#7A896B" />

            {/* Right paw: raises & waves when tapped! */}
            {isWaving ? (
              <motion.g
                animate={{ rotate: [0, 18, -14, 16, 0] }}
                transition={{ duration: 0.65, ease: 'easeInOut' }}
                style={{ transformOrigin: '146px 124px' }}
              >
                <path d="M138 130 Q158 112 162 96" stroke="#7A896B" strokeWidth="12" strokeLinecap="round" />
                <circle cx="163" cy="94" r="7" fill="#7A896B" />
              </motion.g>
            ) : (
              <>
                <ellipse cx="142" cy="131" rx="14" ry="7.5" fill="#7A896B" stroke="#5E6B51" strokeWidth="2" />
                <circle cx="135" cy="127" r="3" fill="#7A896B" />
                <circle cx="142" cy="125.5" r="3" fill="#7A896B" />
                <circle cx="149" cy="127" r="3" fill="#7A896B" />
              </>
            )}
          </g>

          {/* Tap / Celebration Sparkles */}
          {(isWaving || mood === 'celebrating') && (
            <g>
              <path d="M28 48 L31 55 L38 58 L31 61 L28 68 L25 61 L18 58 L25 55 Z" fill="#FF4081" />
              <path d="M170 40 L172 46 L178 48 L172 50 L170 56 L168 50 L162 48 L168 46 Z" fill="#F7C948" />
            </g>
          )}
        </motion.g>
      </g>
    </svg>
  );
}
