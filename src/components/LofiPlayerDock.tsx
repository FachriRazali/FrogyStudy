import React from 'react';
import { useLocation } from 'react-router-dom';
import {
  Play,
  Pause,
  SkipForward,
  Volume2,
  VolumeX,
  Headphones,
  CloudRain,
  Wind,
  Coffee,
  Disc3,
  ChevronUp,
  ChevronDown,
  Drum,
  Bell,
  BellOff,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useApp } from '../context/AppContext';
import { useLofiAudio } from '../context/AudioContext';
import { APP_COPY } from '../lib/i18n';
import { AmbientLayerKey, LOFI_TRACKS } from '../lib/lofiAudioEngine';

const AMBIENT_META: Array<{
  key: AmbientLayerKey;
  icon: React.ComponentType<{ className?: string }>;
  accent: string;
}> = [
  { key: 'rain', icon: CloudRain, accent: '#3B6FD6' },
  { key: 'pond', icon: Wind, accent: '#2F9E6B' },
  { key: 'cafe', icon: Coffee, accent: '#B7791F' },
  { key: 'vinyl', icon: Disc3, accent: '#EC5F8C' },
];

export function LofiMixerContent({ compact = false }: { compact?: boolean }) {
  const { language } = useApp();
  const copyNav = APP_COPY[language].nav;
  const t = APP_COPY[language].lofi;
  const {
    isPlaying,
    currentTrackId,
    currentTrack,
    beatEnabled,
    masterVolume,
    muted,
    sfxMuted,
    ambientVolumes,
    togglePlay,
    selectTrack,
    nextTrack,
    toggleBeat,
    setMasterVolume,
    toggleMute,
    toggleSfxMuted,
    setAmbientVolume,
  } = useLofiAudio();

  return (
    <div className={compact ? 'space-y-3' : 'space-y-4'}>
      {/* Track Transport */}
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-2.5">
          <div className="min-w-0">
            <p className="text-[12px] font-semibold text-[var(--green-dark)] dark:text-[var(--green)]">
              {t.radioLabel(currentTrack.bpm)}
            </p>
            <p className="font-display text-[15px] font-semibold text-[var(--ink)] truncate">
              {currentTrack.title}
            </p>
            <p className="text-[12px] text-[var(--muted)] truncate">{currentTrack.subtitle}</p>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={togglePlay}
              className="w-10 h-10 rounded-[12px] bg-[var(--green)] hover:bg-[var(--green-dark)] text-white flex items-center justify-center transition-colors cursor-pointer shrink-0"
              aria-label={isPlaying ? t.pauseAria : t.playAria}
            >
              {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
            </button>
            <button
              type="button"
              onClick={nextTrack}
              className="w-9 h-9 rounded-[12px] border border-[var(--line)] bg-[var(--surface)] text-[var(--ink)] hover:bg-[var(--soft)] flex items-center justify-center transition-colors cursor-pointer shrink-0"
              aria-label={t.nextAria}
              title={t.nextTitle}
            >
              <SkipForward className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Track selector grid */}
        <div className="grid grid-cols-2 gap-2">
          {LOFI_TRACKS.map((track) => {
            const active = track.id === currentTrackId;
            return (
              <button
                key={track.id}
                type="button"
                onClick={() => selectTrack(track.id, true)}
                className={`text-left px-3 py-2.5 rounded-[14px] border text-[13px] transition-colors cursor-pointer ${
                  active
                    ? 'border-[var(--green)] bg-[var(--green-light)] text-[var(--green-dark)] dark:text-[var(--ink)] font-semibold'
                    : 'border-[var(--line)] bg-[var(--surface)] text-[var(--ink)] hover:bg-[var(--soft)]'
                }`}
              >
                <span className="block truncate">{track.title}</span>
                <span className="block text-[11px] text-[var(--muted)] mt-0.5 tabular-nums">
                  {track.bpm} BPM
                </span>
              </button>
            );
          })}
        </div>

        {/* Beat, Celebration SFX Mute & Master Volume */}
        <div className="pt-3 border-t border-[var(--line)] flex items-center justify-between gap-2 flex-wrap">
          <div className="inline-flex items-center gap-1.5">
            <button
              type="button"
              onClick={toggleBeat}
              className={`inline-flex items-center gap-1.5 min-h-[34px] px-2.5 py-1 rounded-[10px] text-[12px] font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer border ${
                beatEnabled
                  ? 'border-[var(--green)]/30 bg-[var(--green-light)] text-[var(--green-dark)] dark:text-[var(--ink)]'
                  : 'border-[var(--line)] bg-[var(--surface)] text-[var(--muted)] hover:text-[var(--ink)]'
              }`}
            >
              <Drum className="w-3.5 h-3.5" />
              <span>{beatEnabled ? t.beatOn : t.pianoOnly}</span>
            </button>

            <button
              type="button"
              onClick={toggleSfxMuted}
              className={`inline-flex items-center gap-1 min-h-[34px] px-2.5 py-1 rounded-[10px] text-[12px] font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer border ${
                !sfxMuted
                  ? 'border-[var(--green)]/30 bg-[var(--green-light)] text-[var(--green-dark)] dark:text-[var(--ink)]'
                  : 'border-[var(--line)] bg-[var(--surface)] text-[var(--muted)] hover:text-[var(--ink)]'
              }`}
              title={sfxMuted ? copyNav.sfxOff : copyNav.sfxOn}
            >
              {sfxMuted ? <BellOff className="w-3.5 h-3.5" /> : <Bell className="w-3.5 h-3.5" />}
              <span>{sfxMuted ? copyNav.sfxOff : copyNav.sfxOn}</span>
            </button>
          </div>

          <div className="flex items-center gap-2 flex-1 max-w-[155px]">
            <button
              type="button"
              onClick={toggleMute}
              className="text-[var(--muted)] hover:text-[var(--ink)] cursor-pointer shrink-0 p-1"
              aria-label={muted ? t.unmuteAria : t.muteAria}
            >
              {muted || masterVolume === 0 ? (
                <VolumeX className="w-4 h-4 text-[#DC2626]" />
              ) : (
                <Volume2 className="w-4 h-4" />
              )}
            </button>
            <input
              type="range"
              min={0}
              max={100}
              value={muted ? 0 : Math.round(masterVolume * 100)}
              onChange={(e) => setMasterVolume(Number(e.target.value) / 100)}
              aria-label={t.masterVolAria}
              className="w-full accent-[var(--green)] cursor-pointer h-1.5"
            />
          </div>
        </div>
      </div>

      {/* Soundscape Ambient Mixer */}
      <div className="pt-3 border-t border-[var(--line)] space-y-2.5">
        <p className="text-[12px] font-semibold text-[var(--muted)]">{t.ambientHeader}</p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2.5">
          {AMBIENT_META.map(({ key, icon: Icon, accent }) => {
            const pct = Math.round((ambientVolumes[key] ?? 0) * 100);
            const label = t.ambient[key];
            return (
              <div key={key} className="space-y-1">
                <div className="flex items-center justify-between gap-2 text-[13px]">
                  <span className="inline-flex items-center gap-1.5 font-medium text-[var(--ink)]">
                    <span style={{ color: accent }} className="inline-flex">
                      <Icon className="w-3.5 h-3.5" />
                    </span>
                    <span>{label}</span>
                  </span>
                  <span className="text-[12px] tabular-nums text-[var(--muted)]">{pct}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={pct}
                  onChange={(e) => setAmbientVolume(key, Number(e.target.value) / 100)}
                  aria-label={`Volume ${label}`}
                  className="w-full cursor-pointer h-1.5"
                  style={{ accentColor: accent }}
                />
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export function LofiPlayerDock() {
  const { language } = useApp();
  const location = useLocation();
  const t = APP_COPY[language].lofi;
  const {
    isPlaying,
    currentTrack,
    muted,
    ambientVolumes,
    dockExpanded,
    setDockExpanded,
    togglePlay,
  } = useLofiAudio();

  // Lobby already embeds its dedicated atmosphere & music player; hide floating dock there.
  if (location.pathname === '/lobby') {
    return null;
  }

  const isViewer = location.pathname.startsWith('/viewer');
  const anyAmbient = Object.values(ambientVolumes).some((v) => v > 0.05);
  const audioActive = (isPlaying || anyAmbient) && !muted;

  // On Viewer, shift dock to bottom-left so bottom-right stays free for "Tanya Frogy / Rangkum"
  const positionClasses = isViewer
    ? 'bottom-24 lg:bottom-5 left-4 lg:left-[252px] items-start'
    : 'bottom-24 lg:bottom-5 right-4 sm:right-5 items-end';

  return (
    <div data-mascot-avoid="true" className={`fixed z-30 flex flex-col gap-2 ${positionClasses}`}>
      <AnimatePresence>
        {dockExpanded && (
          <motion.div
            initial={{ opacity: 0, y: 12, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.97 }}
            transition={{ duration: 0.16 }}
            className="w-[calc(100vw-2rem)] sm:w-[360px] max-h-[70dvh] overflow-y-auto rounded-[20px] border border-[var(--line)] bg-[var(--surface)] p-4 shadow-[var(--shadow-soft)]"
          >
            <div className="flex items-center justify-between gap-2 pb-2.5 mb-3 border-b border-[var(--line)]">
              <div className="flex items-center gap-2">
                <Headphones className="w-4 h-4 text-[var(--green)]" />
                <span className="font-display text-[15px] font-semibold text-[var(--ink)]">
                  {t.dockTitle}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setDockExpanded(false)}
                className="w-8 h-8 flex items-center justify-center rounded-[10px] text-[var(--muted)] hover:text-[var(--ink)] hover:bg-[var(--soft)] cursor-pointer"
                aria-label={t.minimizeAria}
              >
                <ChevronDown className="w-4 h-4" />
              </button>
            </div>

            <LofiMixerContent compact />
          </motion.div>
        )}
      </AnimatePresence>

      {/* Compact Warm Pill Dock */}
      <div className="h-10 rounded-full border border-[var(--line)] bg-[var(--surface)]/95 backdrop-blur-md shadow-[var(--shadow-card)] px-1.5 flex items-center gap-1">
        <button
          type="button"
          onClick={togglePlay}
          className={`w-7 h-7 rounded-full flex items-center justify-center transition-colors cursor-pointer shrink-0 ${
            isPlaying
              ? 'bg-[var(--green)] text-white'
              : 'text-[var(--ink)] hover:bg-[var(--soft)]'
          }`}
          aria-label={isPlaying ? t.pauseAria : t.playAria}
        >
          {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5 ml-0.5" />}
        </button>

        <button
          type="button"
          onClick={() => setDockExpanded((v) => !v)}
          className="inline-flex items-center gap-1.5 px-2 py-1 text-[13px] font-medium text-[var(--ink)] cursor-pointer whitespace-nowrap"
          aria-label={t.openMixerAria}
        >
          {audioActive ? (
            <span className="inline-flex items-end gap-0.5 h-3" aria-hidden="true">
              <motion.span
                animate={{ height: ['35%', '100%', '45%'] }}
                transition={{ duration: 0.7, repeat: Infinity }}
                className="w-0.5 rounded-full bg-[var(--green)]"
              />
              <motion.span
                animate={{ height: ['90%', '40%', '100%'] }}
                transition={{ duration: 0.85, repeat: Infinity }}
                className="w-0.5 rounded-full bg-[var(--green-dark)]"
              />
              <motion.span
                animate={{ height: ['50%', '85%', '35%'] }}
                transition={{ duration: 0.65, repeat: Infinity }}
                className="w-0.5 rounded-full bg-[var(--blue)]"
              />
            </span>
          ) : (
            <Headphones className="w-3.5 h-3.5 text-[var(--green)]" />
          )}

          <span className="hidden sm:inline max-w-[155px] truncate">
            {isPlaying ? currentTrack.title : t.dockTitle}
          </span>
          <ChevronUp
            className={`w-3.5 h-3.5 text-[var(--muted)] transition-transform ${
              dockExpanded ? 'rotate-180' : ''
            }`}
          />
        </button>
      </div>
    </div>
  );
}
