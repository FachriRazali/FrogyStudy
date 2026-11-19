import React from 'react';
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
  { key: 'rain', icon: CloudRain, accent: '#38bdf8' },
  { key: 'pond', icon: Wind, accent: '#64ffda' },
  { key: 'cafe', icon: Coffee, accent: '#fbbf24' },
  { key: 'vinyl', icon: Disc3, accent: '#FF4081' },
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
    <div className={compact ? 'space-y-3.5' : 'space-y-4'}>
      {/* Track Transport */}
      <div className="rounded-2xl border border-[#c5d6ec] dark:border-[#233554] bg-[#edf4fc] dark:bg-[#0a192f] p-3.5">
        <div className="flex items-center justify-between gap-2.5">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold text-[#0f766e] dark:text-[#64ffda]">
              {t.radioLabel(currentTrack.bpm)}
            </p>
            <p className="font-display text-sm font-bold text-[#0a192f] dark:text-[#e6f1ff] truncate">
              {currentTrack.title}
            </p>
            <p className="text-[11px] text-[#4a6285] dark:text-[#a8b2d1] truncate">
              {currentTrack.subtitle}
            </p>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={togglePlay}
              className="w-9 h-9 rounded-xl bg-[#FF4081] hover:bg-[#E73370] text-white flex items-center justify-center transition-colors cursor-pointer shrink-0"
              aria-label={isPlaying ? t.pauseAria : t.playAria}
            >
              {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
            </button>
            <button
              type="button"
              onClick={nextTrack}
              className="w-8 h-8 rounded-xl border border-[#c5d6ec] dark:border-[#233554] bg-white dark:bg-[#172a45] text-[#172a45] dark:text-[#e6f1ff] hover:border-[#64ffda] flex items-center justify-center transition-colors cursor-pointer shrink-0"
              aria-label={t.nextAria}
              title={t.nextTitle}
            >
              <SkipForward className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Track selector grid */}
        <div className="mt-3 grid grid-cols-2 gap-1.5">
          {LOFI_TRACKS.map((track) => {
            const active = track.id === currentTrackId;
            return (
              <button
                key={track.id}
                type="button"
                onClick={() => selectTrack(track.id, true)}
                className={`text-left px-2.5 py-2 rounded-xl border text-xs transition-colors cursor-pointer ${
                  active
                    ? 'border-[#FF4081] bg-[#fff0f6] dark:bg-[#1f3454] text-[#0a192f] dark:text-[#e6f1ff] font-semibold'
                    : 'border-[#c5d6ec] dark:border-[#233554] bg-white dark:bg-[#172a45] text-[#324a6d] dark:text-[#a8b2d1] hover:border-[#64ffda]'
                }`}
              >
                <span className="block truncate">{track.title}</span>
                <span className="block font-mono text-[10px] text-[#4a6285] dark:text-[#a8b2d1] mt-0.5">
                  {track.bpm} BPM
                </span>
              </button>
            );
          })}
        </div>

        {/* Beat, Celebration SFX Mute & Master Volume */}
        <div className="mt-3 pt-2.5 border-t border-[#dbe7f7] dark:border-[#233554] flex items-center justify-between gap-2 flex-wrap">
          <div className="inline-flex items-center gap-1.5">
            <button
              type="button"
              onClick={toggleBeat}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                beatEnabled
                  ? 'bg-[#0f766e]/15 dark:bg-[#64ffda]/15 text-[#0f766e] dark:text-[#64ffda]'
                  : 'bg-[#dbe7f7] dark:bg-[#172a45] text-[#4a6285] dark:text-[#a8b2d1]'
              }`}
            >
              <Drum className="w-3.5 h-3.5" />
              <span>{beatEnabled ? t.beatOn : t.pianoOnly}</span>
            </button>

            <button
              type="button"
              onClick={toggleSfxMuted}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                !sfxMuted
                  ? 'bg-[#FF4081]/12 text-[#D81B60] dark:text-[#FF8AB3]'
                  : 'bg-[#dbe7f7] dark:bg-[#172a45] text-[#4a6285] dark:text-[#a8b2d1]'
              }`}
              title={sfxMuted ? copyNav.sfxOff : copyNav.sfxOn}
            >
              {sfxMuted ? <BellOff className="w-3.5 h-3.5" /> : <Bell className="w-3.5 h-3.5" />}
              <span>{sfxMuted ? copyNav.sfxOff : copyNav.sfxOn}</span>
            </button>
          </div>

          <div className="flex items-center gap-2 flex-1 max-w-[160px]">
            <button
              type="button"
              onClick={toggleMute}
              className="text-[#324a6d] dark:text-[#a8b2d1] hover:text-[#0a192f] dark:hover:text-[#e6f1ff] cursor-pointer shrink-0"
              aria-label={muted ? t.unmuteAria : t.muteAria}
            >
              {muted || masterVolume === 0 ? (
                <VolumeX className="w-4 h-4 text-[#ef4444]" />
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
              className="w-full accent-[#FF4081] cursor-pointer h-1.5"
            />
          </div>
        </div>
      </div>

      {/* Soundscape Ambient Mixer */}
      <div className="space-y-2">
        <p className="text-[11px] font-semibold text-[#4a6285] dark:text-[#a8b2d1]">
          {t.ambientHeader}
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {AMBIENT_META.map(({ key, icon: Icon, accent }) => {
            const pct = Math.round((ambientVolumes[key] ?? 0) * 100);
            const label = t.ambient[key];
            return (
              <div
                key={key}
                className="px-3 py-2 rounded-xl border border-[#c5d6ec] dark:border-[#233554] bg-white dark:bg-[#0a192f]"
              >
                <div className="flex items-center justify-between gap-2 text-xs mb-1">
                  <span className="inline-flex items-center gap-1.5 font-medium text-[#0a192f] dark:text-[#e6f1ff]">
                    <span style={{ color: accent }} className="inline-flex">
                      <Icon className="w-3.5 h-3.5" />
                    </span>
                    <span>{label}</span>
                  </span>
                  <span className="font-mono text-[11px] tabular-nums text-[#4a6285] dark:text-[#a8b2d1]">
                    {pct}%
                  </span>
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

  const anyAmbient = Object.values(ambientVolumes).some((v) => v > 0.05);
  const audioActive = (isPlaying || anyAmbient) && !muted;

  return (
    <div className="fixed bottom-3 right-3 sm:bottom-4 sm:right-4 z-30 flex flex-col items-end gap-2">
      <AnimatePresence>
        {dockExpanded && (
          <motion.div
            initial={{ opacity: 0, y: 12, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.97 }}
            transition={{ duration: 0.18 }}
            className="w-[calc(100vw-1.5rem)] sm:w-[370px] max-h-[70dvh] overflow-y-auto rounded-3xl border border-[#c5d6ec] dark:border-[#2e4a72] bg-white dark:bg-[#172a45] p-3.5 sm:p-4 shadow-2xl"
          >
            <div className="flex items-center justify-between gap-2 mb-3">
              <div className="flex items-center gap-2">
                <span className="w-7 h-7 rounded-xl bg-[#FF4081]/15 text-[#FF4081] flex items-center justify-center">
                  <Headphones className="w-4 h-4" />
                </span>
                <span className="font-display text-sm font-bold text-[#0a192f] dark:text-[#e6f1ff]">
                  {t.dockTitle}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setDockExpanded(false)}
                className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-[#4a6285] dark:text-[#a8b2d1] hover:bg-[#e6f1ff] dark:hover:bg-[#0a192f] cursor-pointer"
                aria-label={t.minimizeAria}
              >
                <ChevronDown className="w-4 h-4" />
              </button>
            </div>

            <LofiMixerContent compact />
          </motion.div>
        )}
      </AnimatePresence>

      {/* Compact Mini Pill Dock (compact icon pill on <sm mobile so it never crowds bottom edge) */}
      <div className="h-10 sm:h-10 rounded-full border border-[#c5d6ec] dark:border-[#2e4a72] bg-white/95 dark:bg-[#172a45]/95 backdrop-blur-md shadow-lg px-1.5 sm:px-2 flex items-center gap-1 sm:gap-1.5">
        <button
          type="button"
          onClick={togglePlay}
          className={`w-8 h-8 sm:w-7 sm:h-7 rounded-full flex items-center justify-center transition-colors cursor-pointer shrink-0 ${
            isPlaying
              ? 'bg-[#FF4081] text-white'
              : 'bg-[#0a192f]/10 dark:bg-[#0a192f] text-[#0a192f] dark:text-[#64ffda] hover:bg-[#FF4081] hover:text-white'
          }`}
          aria-label={isPlaying ? t.pauseAria : t.playAria}
        >
          {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5 ml-0.5" />}
        </button>

        <button
          type="button"
          onClick={() => setDockExpanded((v) => !v)}
          className="inline-flex items-center gap-1.5 sm:gap-2 px-1.5 py-1.5 text-xs font-semibold text-[#0a192f] dark:text-[#e6f1ff] cursor-pointer whitespace-nowrap"
          aria-label={t.openMixerAria}
        >
          {audioActive ? (
            <span className="inline-flex items-end gap-0.5 h-3" aria-hidden="true">
              <motion.span
                animate={{ height: ['35%', '100%', '45%'] }}
                transition={{ duration: 0.7, repeat: Infinity }}
                className="w-0.5 rounded-full bg-[#FF4081]"
              />
              <motion.span
                animate={{ height: ['90%', '40%', '100%'] }}
                transition={{ duration: 0.85, repeat: Infinity }}
                className="w-0.5 rounded-full bg-[#64ffda]"
              />
              <motion.span
                animate={{ height: ['50%', '85%', '35%'] }}
                transition={{ duration: 0.65, repeat: Infinity }}
                className="w-0.5 rounded-full bg-[#38bdf8]"
              />
            </span>
          ) : (
            <Headphones className="w-3.5 h-3.5 text-[#0f766e] dark:text-[#64ffda]" />
          )}

          <span className="hidden sm:inline max-w-[165px] truncate">
            {isPlaying ? currentTrack.title : t.dockTitle}
          </span>
          <ChevronUp
            className={`w-3.5 h-3.5 text-[#4a6285] dark:text-[#a8b2d1] transition-transform ${
              dockExpanded ? 'rotate-180' : ''
            }`}
          />
        </button>
      </div>
    </div>
  );
}
