import React from 'react';
import { motion } from 'motion/react';
import {
  BookOpen,
  Coffee,
  Flower2,
  CloudRain,
  Telescope,
  Heart,
  Timer,
} from 'lucide-react';
import { FrogyMascot } from './FrogyMascot';
import { FrogyMood, TownPresenceEntry, TownWeather, TownZoneId } from '../types';
import { useApp } from '../context/AppContext';
import type { AppLanguage } from '../lib/i18n';

export interface TownZoneDef {
  id: TownZoneId;
  name: string;
  shortName: string;
  description: string;
  accent: string;
  icon: React.ComponentType<{ className?: string }>;
  // Percentage anchor coordinates on the 16:10 town canvas
  x: number;
  y: number;
  seats: Array<{ dx: number; dy: number; label: string }>;
}

export const TOWN_ZONES: TownZoneDef[] = [
  {
    id: 'library',
    name: 'Perpustakaan Teratai',
    shortName: 'Perpustakaan',
    description: 'Meja kayu tenang dengan rak buku tinggi dan lampu baca hangat.',
    accent: '#3E7B58',
    icon: BookOpen,
    x: 20,
    y: 34,
    seats: [
      { dx: -5, dy: 10, label: 'Meja Jendela' },
      { dx: 5, dy: 10, label: 'Meja Lampu' },
      { dx: -2, dy: 14, label: 'Sudut Arsip' },
      { dx: 8, dy: 14, label: 'Balkon Buku' },
    ],
  },
  {
    id: 'observatory',
    name: 'Menara Bintang',
    shortName: 'Menara',
    description: 'Puncak kayu dengan teleskop untuk sesi belajar fokus mendalam.',
    accent: '#7C5CBF',
    icon: Telescope,
    x: 50,
    y: 26,
    seats: [
      { dx: -5, dy: 12, label: 'Dek Teleskop' },
      { dx: 5, dy: 12, label: 'Meja Peta' },
      { dx: 0, dy: 16, label: 'Serambi Atas' },
    ],
  },
  {
    id: 'cafe',
    name: 'Kafe Matcha Fokus',
    shortName: 'Kafe Matcha',
    description: 'Kedai matcha hangat dengan aroma teh hijau & alunan musik lofi.',
    accent: '#E59524',
    icon: Coffee,
    x: 80,
    y: 34,
    seats: [
      { dx: -6, dy: 10, label: 'Meja Barista' },
      { dx: 4, dy: 10, label: 'Teras Lampion' },
      { dx: -3, dy: 14, label: 'Pojok Matcha' },
      { dx: 6, dy: 14, label: 'Bangku Jendela' },
    ],
  },
  {
    id: 'sakura',
    name: 'Taman Sakura',
    shortName: 'Taman Sakura',
    description: 'Bangku taman batu di bawah pohon sakura yang bermekaran.',
    accent: '#FF4081',
    icon: Flower2,
    x: 28,
    y: 74,
    seats: [
      { dx: -7, dy: 9, label: 'Bawah Pohon' },
      { dx: 4, dy: 9, label: 'Bangku Lampion' },
      { dx: -1, dy: 14, label: 'Jalan Setapak' },
      { dx: 9, dy: 13, label: 'Tepi Bunga' },
    ],
  },
  {
    id: 'pavilion',
    name: 'Paviliun Kolam Hujan',
    shortName: 'Paviliun Kolam',
    description: 'Gazebo kayu di atas kolam teratai dengan suara riak air.',
    accent: '#2B8A9E',
    icon: CloudRain,
    x: 73,
    y: 74,
    seats: [
      { dx: -6, dy: 9, label: 'Tepi Teratai' },
      { dx: 5, dy: 9, label: 'Gazebo Tengah' },
      { dx: -1, dy: 14, label: 'Dermaga Kayu' },
      { dx: 8, dy: 13, label: 'Bangku Hujan' },
    ],
  },
];

const TOWN_ZONES_EN: Record<
  TownZoneId,
  { name: string; shortName: string; description: string; seatLabels: string[] }
> = {
  library: {
    name: 'Lotus Library',
    shortName: 'Library',
    description: 'Quiet wooden desks with tall bookshelves and warm reading lamps.',
    seatLabels: ['Window Desk', 'Lamp Desk', 'Archive Corner', 'Book Balcony'],
  },
  observatory: {
    name: 'Starlight Tower',
    shortName: 'Observatory',
    description: 'Wooden hilltop dome with a telescope for deep focus sessions.',
    seatLabels: ['Telescope Deck', 'Star Map Desk', 'Upper Veranda'],
  },
  cafe: {
    name: 'Focus Matcha Café',
    shortName: 'Matcha Café',
    description: 'Warm matcha house with gentle green tea aroma & lo-fi beats.',
    seatLabels: ['Barista Counter', 'Lantern Terrace', 'Matcha Nook', 'Window Bench'],
  },
  sakura: {
    name: 'Sakura Garden',
    shortName: 'Sakura Park',
    description: 'Stone garden benches beneath blooming cherry blossom trees.',
    seatLabels: ['Under Blossom', 'Lantern Bench', 'Garden Path', 'Petal Edge'],
  },
  pavilion: {
    name: 'Rainy Pond Pavilion',
    shortName: 'Pond Pavilion',
    description: 'Wooden gazebo above the lotus pond with soothing water ripples.',
    seatLabels: ['Lotus Edge', 'Center Gazebo', 'Wooden Pier', 'Rain Bench'],
  },
};

export function localizeTownZone(zone: TownZoneDef, lang: AppLanguage): TownZoneDef {
  if (lang !== 'en') return zone;
  const en = TOWN_ZONES_EN[zone.id];
  if (!en) return zone;
  return {
    ...zone,
    name: en.name,
    shortName: en.shortName,
    description: en.description,
    seats: zone.seats.map((s, idx) => ({
      ...s,
      label: en.seatLabels[idx] ?? s.label,
    })),
  };
}

interface FocusTownCanvasProps {
  weather: TownWeather;
  selectedZone: TownZoneId;
  selectedSeat: number;
  myName: string;
  myHat: string | null;
  myGlasses: string | null;
  myMascot?: string | null;
  myMood: FrogyMood;
  myStatusText: string;
  myFocusing: boolean;
  presences: TownPresenceEntry[];
  onSelectSeat: (zoneId: TownZoneId, seatIndex: number) => void;
  onSelectBuddy?: (buddy: TownPresenceEntry) => void;
}

const WEATHER_THEMES: Record<
  TownWeather,
  {
    skyTop: string;
    skyBottom: string;
    hillBack: string;
    hillFront: string;
    meadow: string;
    pond: string;
    windowGlow: string;
    isDark: boolean;
  }
> = {
  morning: {
    skyTop: '#CFEBF7',
    skyBottom: '#F5F7EC',
    hillBack: '#A8C29F',
    hillFront: '#88A67E',
    meadow: '#DFEAD5',
    pond: '#7DC3D1',
    windowGlow: '#FFF4C8',
    isDark: false,
  },
  sunset: {
    skyTop: '#F7B199',
    skyBottom: '#FCE4C0',
    hillBack: '#9A8B97',
    hillFront: '#7B7D69',
    meadow: '#D6D4B8',
    pond: '#7CAAB8',
    windowGlow: '#FFD57A',
    isDark: false,
  },
  night: {
    skyTop: '#171E36',
    skyBottom: '#2B3554',
    hillBack: '#263442',
    hillFront: '#22352C',
    meadow: '#233027',
    pond: '#214A5E',
    windowGlow: '#FFE18C',
    isDark: true,
  },
  rain: {
    skyTop: '#6A8396',
    skyBottom: '#B4C7CE',
    hillBack: '#6E8579',
    hillFront: '#587261',
    meadow: '#A8BEAC',
    pond: '#558FA0',
    windowGlow: '#FFE79E',
    isDark: false,
  },
};

export function FocusTownCanvas({
  weather,
  selectedZone,
  selectedSeat,
  myName,
  myHat,
  myGlasses,
  myMascot = null,
  myMood,
  myStatusText,
  myFocusing,
  presences,
  onSelectSeat,
  onSelectBuddy,
}: FocusTownCanvasProps) {
  const { language } = useApp();
  const palette = WEATHER_THEMES[weather];

  const myInTown = presences.find((p) => p.isCurrentUser);
  const peers = presences.filter((p) => !p.isCurrentUser);

  const localizedZones = React.useMemo(
    () => TOWN_ZONES.map((z) => localizeTownZone(z, language)),
    [language]
  );

  const activeZoneDef = localizedZones.find((z) => z.id === selectedZone) || localizedZones[0];
  const activeSeatOffset =
    activeZoneDef.seats[selectedSeat % activeZoneDef.seats.length] || activeZoneDef.seats[0];

  const myCoord = {
    x: activeZoneDef.x + activeSeatOffset.dx,
    y: activeZoneDef.y + activeSeatOffset.dy,
  };

  return (
    <div className="relative w-full aspect-[4/3] sm:aspect-[16/10] min-h-[390px] sm:min-h-[440px] rounded-3xl overflow-hidden border border-[#c5d6ec] dark:border-[#233554] shadow-sm select-none">
      {/* Illustrated SVG Village Backdrop */}
      <svg
        viewBox="0 0 1000 625"
        preserveAspectRatio="xMidYMid slice"
        className="absolute inset-0 w-full h-full"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id="town-sky-grad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={palette.skyTop} />
            <stop offset="100%" stopColor={palette.skyBottom} />
          </linearGradient>
        </defs>

        {/* Sky */}
        <rect x="0" y="0" width="1000" height="625" fill="url(#town-sky-grad)" />

        {/* Celestial body / Stars */}
        {weather === 'morning' && (
          <g>
            <circle cx="840" cy="86" r="40" fill="#FFF4BD" opacity="0.9" />
            <ellipse cx="180" cy="85" rx="68" ry="22" fill="#FFFFFF" opacity="0.7" />
            <ellipse cx="220" cy="78" rx="45" ry="18" fill="#FFFFFF" opacity="0.8" />
            <ellipse cx="660" cy="70" rx="58" ry="18" fill="#FFFFFF" opacity="0.6" />
          </g>
        )}
        {weather === 'sunset' && (
          <g>
            <circle cx="500" cy="145" r="56" fill="#FF9E6D" opacity="0.7" />
            <ellipse cx="220" cy="95" rx="75" ry="20" fill="#FFE0C2" opacity="0.55" />
            <ellipse cx="780" cy="88" rx="66" ry="18" fill="#FFE0C2" opacity="0.45" />
          </g>
        )}
        {weather === 'night' && (
          <g>
            <circle cx="850" cy="82" r="28" fill="#FFF2B8" />
            <circle cx="860" cy="76" r="24" fill={palette.skyTop} />
            {[
              [120, 54],
              [210, 88],
              [330, 42],
              [440, 74],
              [590, 46],
              [710, 72],
              [930, 110],
              [80, 120],
            ].map(([sx, sy], i) => (
              <circle key={i} cx={sx} cy={sy} r={i % 2 === 0 ? 2.4 : 1.7} fill="#FFF8D8" opacity="0.85" />
            ))}
          </g>
        )}

        {/* Rolling Botanical Hills */}
        <path d="M0 245 Q220 155 480 230 T1000 215 L1000 625 L0 625 Z" fill={palette.hillBack} />
        <path d="M0 285 Q290 210 560 275 T1000 250 L1000 625 L0 625 Z" fill={palette.hillFront} />

        {/* Village Meadow Ground */}
        <path d="M0 300 Q500 270 1000 300 L1000 625 L0 625 Z" fill={palette.meadow} />

        {/* Curved Cobblestone Paths */}
        <path
          d="M210 285 Q380 340 500 265 Q640 345 790 285"
          stroke={palette.isDark ? '#43403B' : '#E7DEC9'}
          strokeWidth="26"
          strokeLinecap="round"
          fill="none"
        />
        <path
          d="M500 265 Q480 390 310 470"
          stroke={palette.isDark ? '#43403B' : '#E7DEC9'}
          strokeWidth="24"
          strokeLinecap="round"
          fill="none"
        />
        <path
          d="M500 320 Q600 410 725 465"
          stroke={palette.isDark ? '#43403B' : '#E7DEC9'}
          strokeWidth="22"
          strokeLinecap="round"
          fill="none"
        />

        {/* Lotus Pond on Bottom Right */}
        <ellipse cx="740" cy="492" rx="185" ry="92" fill={palette.pond} />
        <ellipse
          cx="740"
          cy="492"
          rx="168"
          ry="78"
          fill="none"
          stroke="#FFFFFF"
          strokeWidth="2"
          opacity="0.24"
        />
        {/* Lily Pads */}
        <ellipse cx="628" cy="512" rx="22" ry="10" fill="#6D9468" />
        <ellipse cx="842" cy="522" rx="26" ry="11" fill="#5D8458" />
        <path d="M838 514 Q844 500 850 514 Z" fill="#FF4081" />

        {/* Zone 1: Perpustakaan Teratai (Top Left: ~20%, 34%) */}
        <g transform="translate(115, 118)">
          <rect x="16" y="54" width="150" height="86" rx="10" fill={palette.isDark ? '#4B3E35' : '#F3EDE0'} stroke="#7A6554" strokeWidth="2.5" />
          <path d="M4 58 L91 8 L178 58 Z" fill="#4B755B" stroke="#365943" strokeWidth="2.5" strokeLinejoin="round" />
          {/* Library windows */}
          <rect x="32" y="74" width="28" height="36" rx="14" fill={palette.windowGlow} stroke="#7A6554" strokeWidth="2" />
          <rect x="122" y="74" width="28" height="36" rx="14" fill={palette.windowGlow} stroke="#7A6554" strokeWidth="2" />
          {/* Door */}
          <rect x="75" y="92" width="32" height="48" rx="6" fill="#7D5842" />
          <circle cx="91" cy="36" r="10" fill="#FFF3D2" stroke="#365943" strokeWidth="2" />
        </g>

        {/* Zone 2: Menara Bintang (Top Center: ~50%, 26%) */}
        <g transform="translate(432, 72)">
          <rect x="36" y="54" width="64" height="92" rx="8" fill={palette.isDark ? '#3F3A4D' : '#EFE9F7'} stroke="#66588A" strokeWidth="2.5" />
          <path d="M26 56 Q68 12 110 56 Z" fill="#7C5CBF" stroke="#533B8A" strokeWidth="2.5" />
          {/* Brass Telescope */}
          <line x1="88" y1="30" x2="120" y2="14" stroke="#E59524" strokeWidth="6" strokeLinecap="round" />
          <circle cx="68" cy="86" r="14" fill={palette.windowGlow} stroke="#66588A" strokeWidth="2" />
          <rect x="52" y="114" width="32" height="32" rx="4" fill="#5A4B7C" />
        </g>

        {/* Zone 3: Kafe Matcha Fokus (Top Right: ~80%, 34%) */}
        <g transform="translate(715, 122)">
          <rect x="12" y="56" width="154" height="82" rx="10" fill={palette.isDark ? '#4A3C31' : '#FAF0E1'} stroke="#8C6B4D" strokeWidth="2.5" />
          {/* Striped Cafe Awning */}
          <path d="M4 58 L16 28 L164 28 L174 58 Z" fill="#E59524" stroke="#9B6010" strokeWidth="2.5" />
          <rect x="28" y="30" width="22" height="26" fill="#FFF7EA" opacity="0.85" />
          <rect x="78" y="30" width="22" height="26" fill="#FFF7EA" opacity="0.85" />
          <rect x="128" y="30" width="22" height="26" fill="#FFF7EA" opacity="0.85" />
          {/* Windows & Sign */}
          <rect x="28" y="76" width="54" height="34" rx="6" fill={palette.windowGlow} stroke="#8C6B4D" strokeWidth="2" />
          <rect x="102" y="84" width="38" height="54" rx="6" fill="#6F8C5C" />
          {/* Hanging paper lantern */}
          <circle cx="160" cy="74" r="9" fill="#FF7B54" />
        </g>

        {/* Zone 4: Taman Sakura (Bottom Left: ~28%, 72%) */}
        <g transform="translate(155, 330)">
          {/* Tree Trunks */}
          <path d="M52 130 Q58 84 44 50" stroke="#7A5648" strokeWidth="14" strokeLinecap="round" fill="none" />
          <path d="M180 132 Q174 88 188 58" stroke="#7A5648" strokeWidth="12" strokeLinecap="round" fill="none" />
          {/* Sakura Blossoms */}
          <circle cx="42" cy="48" r="38" fill="#FF9FC0" />
          <circle cx="76" cy="54" r="30" fill="#FFB8D0" />
          <circle cx="18" cy="64" r="26" fill="#FF85AE" />
          <circle cx="188" cy="56" r="34" fill="#FF9FC0" />
          <circle cx="158" cy="64" r="26" fill="#FFC2D7" />
          {/* Wooden Study Bench */}
          <rect x="78" y="106" width="76" height="14" rx="4" fill="#9E7353" />
          <rect x="86" y="120" width="8" height="14" fill="#704F37" />
          <rect x="138" y="120" width="8" height="14" fill="#704F37" />
        </g>

        {/* Zone 5: Paviliun Kolam Hujan (Bottom Right: ~73%, 72%) */}
        <g transform="translate(642, 335)">
          <rect x="18" y="108" width="150" height="14" rx="4" fill="#8C6242" />
          <rect x="36" y="54" width="8" height="56" fill="#7A5337" />
          <rect x="142" y="54" width="8" height="56" fill="#7A5337" />
          <path d="M4 56 L93 12 L182 56 Z" fill="#2B8A9E" stroke="#1E6270" strokeWidth="2.5" strokeLinejoin="round" />
          <circle cx="93" cy="68" r="10" fill={palette.windowGlow} />
        </g>

        {/* Ambient Fireflies in Night / Raindrops in Rain */}
        {weather === 'night' && (
          <g>
            {[
              [240, 390],
              [350, 440],
              [620, 420],
              [780, 370],
              [480, 310],
            ].map(([fx, fy], idx) => (
              <circle key={idx} cx={fx} cy={fy} r="3.2" fill="#FFE787" opacity="0.85" />
            ))}
          </g>
        )}
      </svg>

      {/* Rain animation overlay when weather === 'rain' */}
      {weather === 'rain' && (
        <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
          {Array.from({ length: 24 }).map((_, idx) => (
            <motion.span
              key={idx}
              initial={{ y: -20, x: (idx * 43) % 980, opacity: 0.4 }}
              animate={{ y: 520, x: ((idx * 43) % 980) - 45, opacity: [0.15, 0.55, 0.15] }}
              transition={{
                duration: 1.1 + (idx % 5) * 0.2,
                repeat: Infinity,
                delay: (idx % 7) * 0.16,
                ease: 'linear',
              }}
              className="absolute top-0 w-[1.5px] h-6 bg-white/60 rounded-full rotate-12"
              style={{ left: `${(idx * 4.2) % 100}%` }}
            />
          ))}
        </div>
      )}

      {/* Interactive Zone Markers & Seat Hotspots */}
      {localizedZones.map((zone) => {
        const isZoneSelected = zone.id === selectedZone;
        const Icon = zone.icon;
        const occupantsInZone = presences.filter((p) => p.zoneId === zone.id).length;

        return (
          <React.Fragment key={zone.id}>
            {/* Clickable Building Label Pill */}
            <button
              type="button"
              onClick={() => onSelectSeat(zone.id, 0)}
              style={{
                left: `${zone.x}%`,
                top: `${zone.id === 'sakura' || zone.id === 'pavilion' ? zone.y - 9 : zone.y - 13}%`,
              }}
              className={`-translate-x-1/2 -translate-y-1/2 absolute z-20 inline-flex items-center gap-1 sm:gap-1.5 px-2 sm:px-2.5 py-0.5 sm:py-1 rounded-full text-[10px] sm:text-[11px] font-semibold border transition-all whitespace-nowrap cursor-pointer shadow-sm ${
                isZoneSelected
                  ? 'bg-[#0a192f] dark:bg-[#64ffda] text-[#e6f1ff] dark:text-[#0a192f] border-transparent scale-105'
                  : 'bg-white/94 dark:bg-[#172a45]/94 text-[#0a192f] dark:text-[#e6f1ff] border-[#c5d6ec] dark:border-[#2e4a72] hover:scale-105'
              }`}
            >
              <span style={{ color: isZoneSelected ? undefined : zone.accent }} className="inline-flex">
                <Icon className="w-3 h-3 shrink-0" />
              </span>
              <span>{zone.shortName}</span>
              {occupantsInZone > 0 && (
                <span className="font-mono text-[9px] sm:text-[10px] opacity-80">· {occupantsInZone}</span>
              )}
            </button>

            {/* Clickable Seat Hotspots inside Zone */}
            {zone.seats.map((seat, sIdx) => {
              const isMySeat = isZoneSelected && selectedSeat === sIdx;
              const peerHere = peers.find((p) => p.zoneId === zone.id && p.seatIndex === sIdx);
              if (isMySeat || peerHere) return null;

              return (
                <button
                  key={`${zone.id}-seat-${sIdx}`}
                  type="button"
                  onClick={() => onSelectSeat(zone.id, sIdx)}
                  style={{
                    left: `${zone.x + seat.dx}%`,
                    top: `${zone.y + seat.dy}%`,
                  }}
                  title={
                    language === 'en'
                      ? `Sit in ${zone.name} (${seat.label})`
                      : `Duduk di ${zone.name} (${seat.label})`
                  }
                  className="absolute -translate-x-1/2 -translate-y-1/2 z-10 w-5 h-5 rounded-full border-2 border-white/90 dark:border-[#0a192f] shadow-sm transition-transform hover:scale-125 cursor-pointer flex items-center justify-center"
                  aria-label={
                    language === 'en'
                      ? `Select seat ${seat.label} in ${zone.name}`
                      : `Pilih kursi ${seat.label} di ${zone.name}`
                  }
                >
                  <span
                    className="w-2.5 h-2.5 rounded-full"
                    style={{ backgroundColor: zone.accent, opacity: isZoneSelected ? 0.95 : 0.65 }}
                  />
                </button>
              );
            })}
          </React.Fragment>
        );
      })}

      {/* Other Real Learners in FocusTown */}
      {peers.map((buddy) => {
        const zone = localizedZones.find((z) => z.id === buddy.zoneId) || localizedZones[0];
        const seat = zone.seats[buddy.seatIndex % zone.seats.length] || zone.seats[0];
        return (
          <motion.button
            key={buddy.id}
            type="button"
            onClick={() => onSelectBuddy?.(buddy)}
            initial={{ opacity: 0, scale: 0.85 }}
            animate={{ opacity: 1, scale: 1 }}
            style={{
              left: `${zone.x + seat.dx}%`,
              top: `${zone.y + seat.dy}%`,
            }}
            className="absolute -translate-x-1/2 -translate-y-1/2 z-20 flex flex-col items-center group cursor-pointer"
          >
            <div className="relative">
              <FrogyMascot
                mood={buddy.isFocusing ? 'studying' : buddy.mood}
                equippedMascot={buddy.equippedMascot}
                equippedHat={buddy.equippedHat}
                equippedGlasses={buddy.equippedGlasses}
                equippedBackground={null}
                size="xs"
              />
              {buddy.isFocusing && (
                <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-[#2B8A9E] text-white flex items-center justify-center shadow">
                  <Timer className="w-2.5 h-2.5" />
                </span>
              )}
            </div>
            <span className="mt-0.5 px-1.5 py-0.5 rounded-md bg-white/95 dark:bg-[#172a45]/95 border border-[#c5d6ec] dark:border-[#233554] text-[10px] font-semibold text-[#0a192f] dark:text-[#e6f1ff] whitespace-nowrap shadow-xs">
              {buddy.name.split(' ')[0]}
              {buddy.cheerCount > 0 && (
                <span className="ml-1 text-[#FF4081] inline-flex items-center gap-0.5">
                  <Heart className="w-2.5 h-2.5 inline fill-current" />
                  {buddy.cheerCount}
                </span>
              )}
            </span>
          </motion.button>
        );
      })}

      {/* Current User's Interactive Avatar (Smoothly Walks Between Seats) */}
      <motion.div
        layout
        transition={{ type: 'spring', stiffness: 220, damping: 24 }}
        style={{
          left: `${Math.max(10, Math.min(90, myCoord.x))}%`,
          top: `${Math.max(18, Math.min(89, myCoord.y))}%`,
        }}
        className="absolute -translate-x-1/2 -translate-y-1/2 z-30 flex flex-col items-center pointer-events-none"
      >
        {(myStatusText || myFocusing) && (
          <div
            className={`mb-1 max-w-[132px] sm:max-w-[170px] px-2 py-0.5 rounded-lg bg-white/96 dark:bg-[#172a45]/96 border border-[#FF4081]/50 text-[10px] font-medium text-[#0a192f] dark:text-[#e6f1ff] truncate shadow-sm ${
              myCoord.x < 26 ? 'self-start -ml-2' : myCoord.x > 74 ? 'self-end -mr-2' : ''
            }`}
          >
            {myFocusing ? (language === 'en' ? 'Focusing' : 'Sedang Fokus') : myStatusText}
          </div>
        )}
        <div className="relative scale-90 sm:scale-100">
          <FrogyMascot
            mood={myFocusing ? 'studying' : myMood}
            equippedMascot={myMascot}
            equippedHat={myHat}
            equippedGlasses={myGlasses}
            equippedBackground={null}
            size="sm"
          />
          {myInTown && myInTown.cheerCount > 0 && (
            <span className="absolute -top-1 -right-1 px-1.5 py-0.5 rounded-full bg-[#FF4081] text-white font-mono text-[9px] font-bold shadow">
              +{myInTown.cheerCount}
            </span>
          )}
        </div>
        <span className="mt-0.5 px-2 py-0.5 rounded-full bg-[#FF4081] text-white text-[9px] sm:text-[10px] font-bold whitespace-nowrap shadow-sm">
          {myName.split(' ')[0]} {language === 'en' ? '(You)' : '(Kamu)'}
        </span>
      </motion.div>
    </div>
  );
}
