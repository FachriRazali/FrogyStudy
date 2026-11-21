import React from 'react';
import { motion } from 'motion/react';
import { FrogyMood } from '../types';

export type MascotSpecies =
  | 'frogy'
  | 'neko'
  | 'shiba'
  | 'usagi'
  | 'kuma'
  | 'panda'
  | 'fukurou'
  | 'kitsune';

const VALID_SPECIES: MascotSpecies[] = [
  'frogy',
  'neko',
  'shiba',
  'usagi',
  'kuma',
  'panda',
  'fukurou',
  'kitsune',
];

export function resolveMascotSpecies(raw?: string | null): MascotSpecies {
  if (raw && (VALID_SPECIES as string[]).includes(raw)) {
    return raw as MascotSpecies;
  }
  return 'frogy';
}

const SPECIES_LABELS: Record<MascotSpecies, string> = {
  frogy: 'Frogy Si Katak',
  neko: 'Mochi Si Kucing',
  shiba: 'Koko Si Shiba Inu',
  usagi: 'Mimi Si Kelinci',
  kuma: 'Berry Si Beruang',
  panda: 'Boba Si Panda',
  fukurou: 'Hoot Si Burung Hantu',
  kitsune: 'Sora Si Rubah',
};

export function getMascotDisplayName(raw?: string | null): string {
  const species = resolveMascotSpecies(raw);
  return SPECIES_LABELS[species];
}

const SPECIES_PAW_COLORS: Record<MascotSpecies, { fill: string; stroke: string }> = {
  frogy: { fill: '#7A896B', stroke: '#5E6B51' },
  neko: { fill: '#E89B5C', stroke: '#B96E34' },
  shiba: { fill: '#E2A354', stroke: '#B3752B' },
  usagi: { fill: '#F1F5FA', stroke: '#B4C2D8' },
  kuma: { fill: '#9C6B49', stroke: '#6E472D' },
  panda: { fill: '#2B3342', stroke: '#161C27' },
  fukurou: { fill: '#5B6D92', stroke: '#3B4B6B' },
  kitsune: { fill: '#EA743B', stroke: '#B54E1E' },
};

interface FrogyMascotProps {
  mood?: FrogyMood;
  equippedHat?: string | null;
  equippedGlasses?: string | null;
  equippedBackground?: string | null;
  equippedMascot?: string | null;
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

function renderMascotAnatomy({
  species,
  mood,
  halfBody,
}: {
  species: MascotSpecies;
  mood: FrogyMood;
  halfBody: boolean;
}) {
  const headY = halfBody ? 94 : 96;
  const eyeY = halfBody ? 62 : 64;
  const cheekY = halfBody ? 94 : 96;
  const mouthY = halfBody ? 95 : 97;

  const paletteMap: Record<
    MascotSpecies,
    {
      body: string;
      head: string;
      belly: string;
      leg: string;
      arm: string;
      stroke: string;
      nose: string;
      cheek: string;
    }
  > = {
    frogy: {
      body: '#7FB285',
      head: '#88C190',
      belly: '#EDF5EE',
      leg: '#629169',
      arm: '#72A679',
      stroke: '#31543A',
      nose: '#3C6245',
      cheek: '#FF4081',
    },
    neko: {
      body: '#F0A465',
      head: '#F6B176',
      belly: '#FFF6EB',
      leg: '#D88446',
      arm: '#E89B5C',
      stroke: '#5E3820',
      nose: '#FF6B9D',
      cheek: '#FF5D92',
    },
    shiba: {
      body: '#E5A655',
      head: '#EEB466',
      belly: '#FFF7E8',
      leg: '#C78538',
      arm: '#DDA04F',
      stroke: '#523418',
      nose: '#23201E',
      cheek: '#FF6E8D',
    },
    usagi: {
      body: '#EEF3FA',
      head: '#F8FBFF',
      belly: '#FFFFFF',
      leg: '#D3DFEE',
      arm: '#E2ECF8',
      stroke: '#43536B',
      nose: '#FF70A2',
      cheek: '#FF75A5',
    },
    kuma: {
      body: '#A16E4C',
      head: '#B27C58',
      belly: '#F6E5D4',
      leg: '#7D5134',
      arm: '#966545',
      stroke: '#422819',
      nose: '#2B1B12',
      cheek: '#FF6D91',
    },
    panda: {
      body: '#EEF2F7',
      head: '#FFFFFF',
      belly: '#F8FAFD',
      leg: '#273142',
      arm: '#273142',
      stroke: '#1B2230',
      nose: '#1E2533',
      cheek: '#FF6495',
    },
    fukurou: {
      body: '#5D729A',
      head: '#6B82AC',
      belly: '#DCE6F7',
      leg: '#F2B24C',
      arm: '#53678D',
      stroke: '#24314A',
      nose: '#F59E0B',
      cheek: '#FF759F',
    },
    kitsune: {
      body: '#EB773C',
      head: '#F6884B',
      belly: '#FFF8F2',
      leg: '#C35723',
      arm: '#DF6D34',
      stroke: '#4D220D',
      nose: '#1F1B18',
      cheek: '#FF5E8E',
    },
  };

  const p = paletteMap[species];

  return (
    <>
      {!halfBody && (
        <>
          <ellipse cx="100" cy="170" rx="44" ry="8" fill="#040C18" opacity="0.28" />
          <ellipse cx="64" cy="160" rx="18" ry="10" fill={p.leg} />
          <ellipse cx="136" cy="160" rx="18" ry="10" fill={p.leg} />
        </>
      )}

      {/* Plump Body & Belly */}
      <ellipse cx="100" cy="134" rx={halfBody ? 54 : 52} ry="38" fill={p.body} />
      <ellipse cx="100" cy={halfBody ? 140 : 142} rx="34" ry="24" fill={p.belly} />

      {/* Owl chest feathers pattern */}
      {species === 'fukurou' && (
        <g stroke="#8CA4CE" strokeWidth="2.2" strokeLinecap="round" fill="none" opacity="0.65">
          <path d="M84 128 Q90 134 96 128" />
          <path d="M104 128 Q110 134 116 128" />
          <path d="M94 139 Q100 145 106 139" />
        </g>
      )}

      {/* Ears behind head (for non-frog animals) */}
      {species === 'neko' && (
        <g>
          <polygon points="48,76 52,32 84,56" fill={p.head} stroke={p.stroke} strokeWidth="2.2" strokeLinejoin="round" />
          <polygon points="152,76 148,32 116,56" fill={p.head} stroke={p.stroke} strokeWidth="2.2" strokeLinejoin="round" />
          <polygon points="54,70 57,42 77,58" fill="#FF9EBD" />
          <polygon points="146,70 143,42 123,58" fill="#FF9EBD" />
        </g>
      )}

      {species === 'shiba' && (
        <g>
          <polygon points="48,74 50,34 82,56" fill={p.head} stroke={p.stroke} strokeWidth="2.2" strokeLinejoin="round" />
          <polygon points="152,74 150,34 118,56" fill={p.head} stroke={p.stroke} strokeWidth="2.2" strokeLinejoin="round" />
          <polygon points="54,68 56,43 75,57" fill="#FFF3DC" />
          <polygon points="146,68 144,43 125,57" fill="#FFF3DC" />
        </g>
      )}

      {species === 'usagi' && (
        <g>
          <ellipse cx="70" cy="34" rx="14" ry="30" transform="rotate(-10 70 34)" fill={p.head} stroke="#CBD6E8" strokeWidth="2" />
          <ellipse cx="130" cy="34" rx="14" ry="30" transform="rotate(10 130 34)" fill={p.head} stroke="#CBD6E8" strokeWidth="2" />
          <ellipse cx="70" cy="35" rx="7.5" ry="21" transform="rotate(-10 70 35)" fill="#FFB3CE" />
          <ellipse cx="130" cy="35" rx="7.5" ry="21" transform="rotate(10 130 35)" fill="#FFB3CE" />
        </g>
      )}

      {species === 'kuma' && (
        <g>
          <circle cx="56" cy="54" r="19" fill={p.head} stroke={p.stroke} strokeWidth="2" />
          <circle cx="144" cy="54" r="19" fill={p.head} stroke={p.stroke} strokeWidth="2" />
          <circle cx="56" cy="54" r="10.5" fill="#F2D4BA" />
          <circle cx="144" cy="54" r="10.5" fill="#F2D4BA" />
        </g>
      )}

      {species === 'panda' && (
        <g>
          <circle cx="55" cy="52" r="19" fill="#232B3A" />
          <circle cx="145" cy="52" r="19" fill="#232B3A" />
        </g>
      )}

      {species === 'fukurou' && (
        <g>
          <polygon points="45,62 42,30 74,48" fill="#46587C" />
          <polygon points="155,62 158,30 126,48" fill="#46587C" />
        </g>
      )}

      {species === 'kitsune' && (
        <g>
          <polygon points="46,74 46,26 84,54" fill={p.head} stroke={p.stroke} strokeWidth="2" strokeLinejoin="round" />
          <polygon points="154,74 154,26 116,54" fill={p.head} stroke={p.stroke} strokeWidth="2" strokeLinejoin="round" />
          <polygon points="46,26 57,41 47,47" fill="#FFF7F0" />
          <polygon points="154,26 143,41 153,47" fill="#FFF7F0" />
          <polygon points="53,68 55,44 76,56" fill="#2B221E" opacity="0.85" />
          <polygon points="147,68 145,44 124,56" fill="#2B221E" opacity="0.85" />
        </g>
      )}

      {/* Head Base */}
      <ellipse cx="100" cy={headY} rx="56" ry="42" fill={p.head} />

      {/* Species facial markings */}
      {species === 'shiba' && (
        <>
          <ellipse cx="76" cy={headY + 14} rx="22" ry="18" fill="#FFF7E8" />
          <ellipse cx="124" cy={headY + 14} rx="22" ry="18" fill="#FFF7E8" />
          <ellipse cx="100" cy={headY + 18} rx="28" ry="16" fill="#FFF7E8" />
          {/* Iconic shiba cream eyebrow dots */}
          <ellipse cx="73" cy={eyeY - 12} rx="6" ry="3.2" fill="#FFF7E8" />
          <ellipse cx="127" cy={eyeY - 12} rx="6" ry="3.2" fill="#FFF7E8" />
        </>
      )}

      {species === 'kitsune' && (
        <>
          <path d={`M45 ${headY + 4} Q75 ${headY - 2} 100 ${headY + 14} Q125 ${headY - 2} 155 ${headY + 4} Q150 ${headY + 40} 100 ${headY + 42} Q50 ${headY + 40} 45 ${headY + 4} Z`} fill="#FFF8F2" />
        </>
      )}

      {species === 'kuma' && (
        <ellipse cx="100" cy={headY + 6} rx="22" ry="16" fill="#F5E2CE" />
      )}

      {species === 'neko' && (
        <g stroke="#CE7534" strokeWidth="3.2" strokeLinecap="round" opacity="0.7">
          <line x1="94" y1={headY - 32} x2="94" y2={headY - 22} />
          <line x1="100" y1={headY - 34} x2="100" y2={headY - 21} />
          <line x1="106" y1={headY - 32} x2="106" y2={headY - 22} />
        </g>
      )}

      {species === 'panda' && (
        <g>
          <ellipse cx="67" cy={eyeY + 3} rx="19" ry="16" transform={`rotate(-14 67 ${eyeY + 3})`} fill="#232B3A" />
          <ellipse cx="133" cy={eyeY + 3} rx="19" ry="16" transform={`rotate(14 133 ${eyeY + 3})`} fill="#232B3A" />
        </g>
      )}

      {species === 'fukurou' && (
        <g>
          <circle cx="67" cy={eyeY + 3} r="22" fill="#DCE6F7" />
          <circle cx="133" cy={eyeY + 3} r="22" fill="#DCE6F7" />
        </g>
      )}

      {/* Frog Twin Eye Bumps + Sclera */}
      {species === 'frogy' ? (
        <>
          <circle cx="67" cy={eyeY} r="22" fill={p.head} />
          <circle cx="133" cy={eyeY} r="22" fill={p.head} />
          <circle cx="67" cy={eyeY} r="15" fill="#FFFFFF" />
          <circle cx="133" cy={eyeY} r="15" fill="#FFFFFF" />
        </>
      ) : (
        <>
          <circle cx="67" cy={eyeY + 4} r="12.5" fill="#FFFFFF" />
          <circle cx="133" cy={eyeY + 4} r="12.5" fill="#FFFFFF" />
        </>
      )}

      {/* Eyes based on mood */}
      {(() => {
        const ey = species === 'frogy' ? eyeY : eyeY + 4;
        if (mood === 'celebrating' || (halfBody && false)) {
          return (
            <>
              <path d={`M58 ${ey + 2} Q67 ${ey - 9} 76 ${ey + 2}`} stroke="#162133" strokeWidth="4.2" strokeLinecap="round" fill="none" />
              <path d={`M124 ${ey + 2} Q133 ${ey - 9} 142 ${ey + 2}`} stroke="#162133" strokeWidth="4.2" strokeLinecap="round" fill="none" />
            </>
          );
        }
        if (mood === 'reminder') {
          return (
            <>
              <circle cx="68" cy={ey + 2} r="8" fill="#162133" />
              <circle cx="132" cy={ey + 2} r="8" fill="#162133" />
              <circle cx="64" cy={ey - 2} r="3" fill="#FFFFFF" />
              <circle cx="128" cy={ey - 2} r="3" fill="#FFFFFF" />
              <circle cx="71" cy={ey + 5} r="1.5" fill="#FFFFFF" />
              <circle cx="135" cy={ey + 5} r="1.5" fill="#FFFFFF" />
              {species === 'frogy' && (
                <>
                  <path d="M55 48 L74 44" stroke={p.stroke} strokeWidth="3.5" strokeLinecap="round" />
                  <path d="M145 48 L126 44" stroke={p.stroke} strokeWidth="3.5" strokeLinecap="round" />
                </>
              )}
              <path
                d="M156 76 C156 76 162 84 162 88 C162 91.5 159.3 94 156 94 C152.7 94 150 91.5 150 88 C150 84 156 76 156 76 Z"
                fill="#7EC8E3"
              />
            </>
          );
        }
        const pupilR = species === 'frogy' ? 8 : 7.5;
        return (
          <>
            <circle cx={mood === 'studying' ? 68 : 67} cy={mood === 'studying' ? ey + 2.5 : ey} r={pupilR} fill="#162133" />
            <circle cx={mood === 'studying' ? 132 : 133} cy={mood === 'studying' ? ey + 2.5 : ey} r={pupilR} fill="#162133" />
            <circle cx={mood === 'studying' ? 65 : 64} cy={mood === 'studying' ? ey - 0.5 : ey - 3} r="2.8" fill="#FFFFFF" />
            <circle cx={mood === 'studying' ? 129 : 130} cy={mood === 'studying' ? ey - 0.5 : ey - 3} r="2.8" fill="#FFFFFF" />
            {mood === 'studying' && species === 'frogy' && (
              <>
                <path d="M56 50 L76 53" stroke={p.stroke} strokeWidth="3" strokeLinecap="round" />
                <path d="M144 50 L124 53" stroke={p.stroke} strokeWidth="3" strokeLinecap="round" />
              </>
            )}
          </>
        );
      })()}

      {/* Rosy cheeks */}
      <ellipse cx="57" cy={cheekY} rx="10.5" ry="6" fill={p.cheek} opacity="0.55" />
      <ellipse cx="143" cy={cheekY} rx="10.5" ry="6" fill={p.cheek} opacity="0.55" />

      {/* Nostrils / Beak / Cute Animal Nose */}
      {species === 'frogy' ? (
        <>
          <circle cx="94" cy={cheekY - 10} r="1.8" fill={p.nose} />
          <circle cx="106" cy={cheekY - 10} r="1.8" fill={p.nose} />
        </>
      ) : species === 'fukurou' ? (
        <polygon points={`94,${cheekY - 10} 106,${cheekY - 10} 100,${cheekY - 1}`} fill={p.nose} stroke="#B45309" strokeWidth="1.5" strokeLinejoin="round" />
      ) : (
        <ellipse cx="100" cy={cheekY - 6} rx="5.2" ry="3.8" fill={p.nose} />
      )}

      {/* Cat / Fox / Bunny Whiskers */}
      {(species === 'neko' || species === 'kitsune' || species === 'usagi') && (
        <g stroke={p.stroke} strokeWidth="2" strokeLinecap="round" opacity="0.55">
          <line x1="42" y1={cheekY - 4} x2="58" y2={cheekY - 1} />
          <line x1="40" y1={cheekY + 4} x2="57" y2={cheekY + 3} />
          <line x1="158" y1={cheekY - 4} x2="142" y2={cheekY - 1} />
          <line x1="160" y1={cheekY + 4} x2="143" y2={cheekY + 3} />
        </g>
      )}

      {/* Mouth */}
      {mood === 'celebrating' ? (
        <>
          <path
            d={`M80 ${mouthY} Q100 ${mouthY + 21} 120 ${mouthY} Z`}
            fill="#FF4081"
            stroke={p.stroke}
            strokeWidth="3"
            strokeLinejoin="round"
          />
          <path d={`M89 ${mouthY + 8} Q100 ${mouthY + 15} 111 ${mouthY + 8}`} fill="#FF8AB3" />
        </>
      ) : mood === 'reminder' ? (
        <path
          d={`M86 ${mouthY + 9} Q100 ${mouthY} 114 ${mouthY + 9}`}
          stroke={p.stroke}
          strokeWidth="3.4"
          strokeLinecap="round"
          fill="none"
        />
      ) : mood === 'studying' ? (
        <path
          d={`M89 ${mouthY + 4} Q100 ${mouthY + 8} 111 ${mouthY + 4}`}
          stroke={p.stroke}
          strokeWidth="3.2"
          strokeLinecap="round"
          fill="none"
        />
      ) : species === 'neko' || species === 'usagi' || species === 'shiba' ? (
        <path
          d={`M84 ${mouthY + 1} Q92 ${mouthY + 11} 100 ${mouthY + 1} Q108 ${mouthY + 11} 116 ${mouthY + 1}`}
          stroke={p.stroke}
          strokeWidth="3.3"
          strokeLinecap="round"
          fill="none"
        />
      ) : (
        <path
          d={`M80 ${mouthY + 1} Q100 ${mouthY + 16} 120 ${mouthY + 1}`}
          stroke={p.stroke}
          strokeWidth="3.5"
          strokeLinecap="round"
          fill="none"
        />
      )}

      {/* Full-body Arms */}
      {!halfBody &&
        (mood === 'celebrating' ? (
          <>
            <path d="M56 128 Q36 106 44 90" stroke={p.arm} strokeWidth="12" strokeLinecap="round" />
            <path d="M144 128 Q164 106 156 90" stroke={p.arm} strokeWidth="12" strokeLinecap="round" />
          </>
        ) : (
          <>
            <path d="M58 130 Q48 145 64 150" stroke={p.arm} strokeWidth="11" strokeLinecap="round" />
            <path d="M142 130 Q152 145 136 150" stroke={p.arm} strokeWidth="11" strokeLinecap="round" />
          </>
        ))}

      {/* Studying open book prop */}
      {!halfBody && mood === 'studying' && (
        <g transform="translate(68, 134)">
          <path d="M0 10 Q16 4 32 10 L32 34 Q16 28 0 34 Z" fill="#FFFFFF" stroke="#FF4081" strokeWidth="2.4" />
          <path d="M32 10 Q48 4 64 10 L64 34 Q48 28 32 34 Z" fill="#FFF5F8" stroke="#FF4081" strokeWidth="2.4" />
          <line x1="8" y1="18" x2="24" y2="17" stroke="#38bdf8" strokeWidth="2" strokeLinecap="round" />
          <line x1="8" y1="24" x2="22" y2="23" stroke="#38bdf8" strokeWidth="2" strokeLinecap="round" />
          <line x1="40" y1="17" x2="56" y2="18" stroke="#38bdf8" strokeWidth="2" strokeLinecap="round" />
          <line x1="40" y1="23" x2="54" y2="24" stroke="#38bdf8" strokeWidth="2" strokeLinecap="round" />
        </g>
      )}
    </>
  );
}

function renderAccessories({
  equippedGlasses,
  equippedHat,
  halfBody,
}: {
  equippedGlasses: string | null;
  equippedHat: string | null;
  halfBody: boolean;
}) {
  const dy = halfBody ? -2 : 0;

  return (
    <g transform={`translate(0, ${dy})`}>
      {/* EQUIPPED GLASSES LAYER */}
      {equippedGlasses === 'kacamata-bulat' && (
        <g stroke="#2C2623" strokeWidth="3.2" fill="rgba(255,255,255,0.2)">
          <circle cx="67" cy="67" r="15.5" />
          <circle cx="133" cy="67" r="15.5" />
          <path d="M82.5 67 Q100 62 117.5 67" fill="none" />
        </g>
      )}

      {equippedGlasses === 'kacamata-bintang' && (
        <g>
          <polygon
            points="67,47 72,59 85,60 75,69 78,82 67,75 56,82 59,69 49,60 62,59"
            fill="rgba(255, 64, 129, 0.25)"
            stroke="#FF4081"
            strokeWidth="3"
            strokeLinejoin="round"
          />
          <polygon
            points="133,47 138,59 151,60 141,69 144,82 133,75 122,82 125,69 115,60 128,59"
            fill="rgba(255, 64, 129, 0.25)"
            stroke="#FF4081"
            strokeWidth="3"
            strokeLinejoin="round"
          />
          <line x1="83" y1="65" x2="117" y2="65" stroke="#FF4081" strokeWidth="3" />
        </g>
      )}

      {equippedGlasses === 'kacamata-pixel' && (
        <g>
          <rect x="49" y="58" width="36" height="16" fill="#0a192f" />
          <rect x="115" y="58" width="36" height="16" fill="#0a192f" />
          <rect x="85" y="62" width="30" height="6" fill="#0a192f" />
          <rect x="55" y="62" width="6" height="4" fill="#64ffda" />
          <rect x="63" y="66" width="6" height="4" fill="#FFFFFF" />
          <rect x="121" y="62" width="6" height="4" fill="#64ffda" />
          <rect x="129" y="66" width="6" height="4" fill="#FFFFFF" />
        </g>
      )}

      {/* EQUIPPED HAT LAYER */}
      {equippedHat === 'pita-pink' && (
        <g transform="translate(100, 51)">
          <path d="M0 0 C-10 -14 -26 -14 -24 2 C-22 14 -6 10 0 2 Z" fill="#FF4081" />
          <path d="M0 0 C10 -14 26 -14 24 2 C22 14 6 10 0 2 Z" fill="#FF4081" />
          <circle cx="0" cy="1" r="6" fill="#D81B60" />
        </g>
      )}

      {equippedHat === 'topi-wisuda' && (
        <g transform="translate(100, 44)">
          <polygon points="0,-18 46,-2 0,14 -46,-2" fill="#172a45" stroke="#0a192f" strokeWidth="2" />
          <path d="M-22 6 L-22 18 Q0 25 22 18 L22 6 Z" fill="#233554" />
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
            stroke="#0a192f"
            strokeWidth="8"
            strokeLinecap="round"
            fill="none"
          />
          <path
            d="M52 50 C76 32 124 32 148 50"
            stroke="#64ffda"
            strokeWidth="4"
            strokeLinecap="round"
            fill="none"
          />
          <rect x="34" y="76" width="16" height="30" rx="8" fill="#FF4081" stroke="#0a192f" strokeWidth="2.5" />
          <rect x="150" y="76" width="16" height="30" rx="8" fill="#FF4081" stroke="#0a192f" strokeWidth="2.5" />
        </g>
      )}

      {equippedHat === 'baret-seni' && (
        <g transform="translate(100, 46)">
          <ellipse cx="-2" cy="2" rx="38" ry="15" transform="rotate(-10)" fill="#FF4081" stroke="#C2185B" strokeWidth="2" />
          <path d="M-4 -14 Q0 -22 6 -18" stroke="#C2185B" strokeWidth="3.5" strokeLinecap="round" fill="none" />
        </g>
      )}
    </g>
  );
}

export function FrogyMascot({
  mood = 'happy',
  equippedHat = null,
  equippedGlasses = null,
  equippedBackground = null,
  equippedMascot = null,
  size = 'md',
  interactive = false,
  onClick,
  className = '',
}: FrogyMascotProps) {
  const px = SIZE_MAP[size];
  const species = resolveMascotSpecies(equippedMascot);
  const clipId = `mascot-bg-${size}-${species}-${equippedBackground || 'none'}`;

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
      aria-label={`${SPECIES_LABELS[species]} mascot (${mood})`}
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
          <clipPath id={clipId}>
            <rect x="8" y="8" width="184" height="184" rx="44" />
          </clipPath>
        </defs>

        {/* Background Layer */}
        <g clipPath={`url(#${clipId})`}>
          {equippedBackground === 'bg-teratai' && (
            <>
              <rect x="8" y="8" width="184" height="184" rx="44" fill="#DCE8DF" />
              <ellipse cx="100" cy="176" rx="84" ry="30" fill="#B5CEBC" />
              <ellipse cx="42" cy="166" rx="28" ry="12" fill="#6F9A76" />
              <path d="M42 166 L66 161 L64 170 Z" fill="#B5CEBC" />
              <ellipse cx="162" cy="170" rx="22" ry="9" fill="#5A8362" />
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
              <rect x="8" y="8" width="184" height="184" rx="44" fill="#0f233f" />
              <rect x="20" y="34" width="160" height="6" fill="#233b5e" />
              <rect x="26" y="16" width="12" height="18" rx="2" fill="#64ffda" opacity="0.85" />
              <rect x="40" y="18" width="10" height="16" rx="2" fill="#FF4081" opacity="0.85" />
              <rect x="52" y="14" width="14" height="20" rx="2" fill="#fbbf24" />
              <rect x="136" y="16" width="12" height="18" rx="2" fill="#38bdf8" />
              <rect x="150" y="19" width="14" height="15" rx="2" fill="#f472b6" />
              <circle cx="100" cy="110" r="64" fill="#64ffda" opacity="0.09" />
              <rect x="12" y="162" width="176" height="32" fill="#172a45" />
            </>
          )}

          {!equippedBackground && (
            <rect
              x="8"
              y="8"
              width="184"
              height="184"
              rx="44"
              className="fill-[#E3F4EA] dark:fill-[#193829]"
            />
          )}
        </g>

        {/* Crisp frame border */}
        <rect
          x="8.5"
          y="8.5"
          width="183"
          height="183"
          rx="43.5"
          className="stroke-[#C6E3D2] dark:stroke-[#2E4F3D]"
          strokeWidth="1.5"
        />

        {/* Animated Mascot Group */}
        <motion.g animate={bodyAnimation} transition={bodyTransition}>
          {renderMascotAnatomy({ species, mood, halfBody: false })}
          {renderAccessories({ equippedGlasses, equippedHat, halfBody: false })}

          {/* Celebration stars */}
          {mood === 'celebrating' && (
            <g>
              <path d="M32 42 L35 50 L43 53 L35 56 L32 64 L29 56 L21 53 L29 50 Z" fill="#FF4081" />
              <path d="M168 38 L170 44 L176 46 L170 48 L168 54 L166 48 L160 46 L166 44 Z" fill="#64ffda" />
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
  if (category === 'Utility' || slug === 'streak-freeze') {
    return (
      <div className="w-[100px] h-[100px] rounded-3xl bg-gradient-to-br from-[#e0f2fe] via-[#bae6fd] to-[#a7f3d0] dark:from-[#0f2942] dark:via-[#163a59] dark:to-[#134e4a] border border-[#7dd3fc]/60 dark:border-[#38bdf8]/40 flex items-center justify-center shadow-inner">
        <svg viewBox="0 0 120 120" className="w-20 h-20" fill="none" aria-hidden="true">
          <path
            d="M60 12 L98 28 V58 C98 82 80 100 60 108 C40 100 22 82 22 58 V28 L60 12 Z"
            fill="#38bdf8"
            fillOpacity="0.22"
            stroke="#0284c7"
            strokeWidth="3.5"
            strokeLinejoin="round"
          />
          <path
            d="M60 22 L88 34 V57 C88 76 74 90 60 97 C46 90 32 76 32 57 V34 L60 22 Z"
            fill="#64ffda"
            fillOpacity="0.28"
            stroke="#64ffda"
            strokeWidth="2"
            strokeLinejoin="round"
          />
          {/* Crystal Flame + Snowflake motif */}
          <path
            d="M60 36 C68 48 73 56 73 65 C73 73 67 79 60 79 C53 79 47 73 47 65 C47 56 52 48 60 36 Z"
            fill="#FF4081"
            stroke="#FFFFFF"
            strokeWidth="2.5"
          />
          <circle cx="88" cy="24" r="5" fill="#fbbf24" />
          <path d="M29 22 L31 27 L36 29 L31 31 L29 36 L27 31 L22 29 L27 27 Z" fill="#0284c7" />
        </svg>
      </div>
    );
  }
  if (category === 'Mascot') {
    return (
      <FrogyMascot
        mood="happy"
        equippedMascot={slug}
        size="md"
      />
    );
  }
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
  equippedMascot?: string | null;
  isWaving?: boolean;
  width?: number;
  className?: string;
}

/**
 * Half-body mascot peeking upward from a bottom screen edge / corner,
 * supporting all 8 animal species, hats, glasses, and interactive tap waves.
 */
export function FrogyHalfBody({
  mood = 'happy',
  equippedHat = null,
  equippedGlasses = null,
  equippedMascot = null,
  isWaving = false,
  width = 112,
  className = '',
}: FrogyHalfBodyProps) {
  const height = Math.round(width * 0.66);
  const species = resolveMascotSpecies(equippedMascot);
  const paw = SPECIES_PAW_COLORS[species];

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
          {renderMascotAnatomy({
            species,
            mood: isWaving ? 'celebrating' : mood,
            halfBody: true,
          })}
          {renderAccessories({ equippedGlasses, equippedHat, halfBody: true })}

          {/* Tiny paws gripping the bottom edge, or waving right paw on tap */}
          <g>
            <ellipse cx="58" cy="131" rx="14" ry="7.5" fill={paw.fill} stroke={paw.stroke} strokeWidth="2" />
            <circle cx="51" cy="127" r="3" fill={paw.fill} />
            <circle cx="58" cy="125.5" r="3" fill={paw.fill} />
            <circle cx="65" cy="127" r="3" fill={paw.fill} />

            {isWaving ? (
              <motion.g
                animate={{ rotate: [0, 18, -14, 16, 0] }}
                transition={{ duration: 0.65, ease: 'easeInOut' }}
                style={{ transformOrigin: '146px 124px' }}
              >
                <path d="M138 130 Q158 112 162 96" stroke={paw.fill} strokeWidth="12" strokeLinecap="round" />
                <circle cx="163" cy="94" r="7" fill={paw.fill} />
              </motion.g>
            ) : (
              <>
                <ellipse cx="142" cy="131" rx="14" ry="7.5" fill={paw.fill} stroke={paw.stroke} strokeWidth="2" />
                <circle cx="135" cy="127" r="3" fill={paw.fill} />
                <circle cx="142" cy="125.5" r="3" fill={paw.fill} />
                <circle cx="149" cy="127" r="3" fill={paw.fill} />
              </>
            )}
          </g>

          {(isWaving || mood === 'celebrating') && (
            <g>
              <path d="M28 48 L31 55 L38 58 L31 61 L28 68 L25 61 L18 58 L25 55 Z" fill="#FF4081" />
              <path d="M170 40 L172 46 L178 48 L172 50 L170 56 L168 50 L162 48 L168 46 Z" fill="#64ffda" />
            </g>
          )}
        </motion.g>
      </g>
    </svg>
  );
}
