import React, { useMemo, useState } from 'react';
import {
  CloudRain,
  Coffee,
  Music,
  Pause,
  Play,
  RotateCcw,
  Volume2,
  VolumeX,
  Check,
  ChevronDown,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useLofiAudio } from '../context/AudioContext';
import { useFocusTimer } from '../context/FocusTimerContext';
import { useLitWorkspace } from '../hooks/useLitWorkspace';
import { LitMascot } from '../components/mascot/LitMascot';
import { MASCOT_PROFILES, getMascotDisplayName } from '../lib/mascotCopy';
import { Button, Card } from '../components/ui';

type AudioOptionId = 'lofi' | 'rain' | 'cafe' | 'silent';

const DURATION_CHIPS = [15, 25, 45];

const AUDIO_OPTIONS: Array<{
  id: AudioOptionId;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'lofi', label: 'Lofi', icon: Music },
  { id: 'rain', label: 'Hujan', icon: CloudRain },
  { id: 'cafe', label: 'Kafe', icon: Coffee },
  { id: 'silent', label: 'Hening', icon: VolumeX },
];

/**
 * Fokus (/lobby) — PRD LIT v0.2 §5.5
 * Calm full-screen focus timer synced with global FocusTimerContext & Focus Pill.
 * Big JetBrains Mono timer, Coral progress ring, active task name, Sala/Lumi focus pose,
 * duration chips (15 · 25 · 45), audio selector (Lofi · Hujan · Kafe · Hening).
 */
export function LobbyPage() {
  const { files } = useApp();
  const {
    isPlaying,
    muted,
    activeAtmosphere,
    togglePlay,
    toggleMute,
    applyAtmospherePreset,
  } = useLofiAudio();
  const { prefs, upcomingDeadlines } = useLitWorkspace();
  const {
    durationMinutes,
    isRunning,
    activeTask,
    progressPercent,
    formattedTime,
    setDurationMinutes,
    setActiveTask,
    toggleRunning,
    resetFocus,
  } = useFocusTimer();

  const [audioMode, setAudioMode] = useState<AudioOptionId>(() => {
    if (isPlaying) return 'lofi';
    if (activeAtmosphere === 'rain') return 'rain';
    if (activeAtmosphere === 'cafe') return 'cafe';
    return 'silent';
  });
  const [taskMenuOpen, setTaskMenuOpen] = useState(false);

  const mascotMeta = MASCOT_PROFILES[prefs.mascotKind];
  const mascotName = getMascotDisplayName(prefs.mascotKind, prefs.mascotNickname);

  const taskChoices = useMemo(() => {
    const list: Array<{ id: string; title: string; courseName?: string; fileId?: string | null }> = [];
    upcomingDeadlines.slice(0, 6).forEach((d) => {
      list.push({
        id: d.id,
        title: d.title,
        courseName: d.courseShortname,
        fileId: d.linkedFileId || null,
      });
    });
    files.slice(0, 4).forEach((f) => {
      list.push({
        id: `file_${f.id}`,
        title: f.title,
        courseName: f.folderName || 'Materi',
        fileId: f.id,
      });
    });
    return list;
  }, [upcomingDeadlines, files]);

  const currentTaskTitle =
    activeTask?.title || upcomingDeadlines[0]?.title || files[0]?.title || 'Sesi belajar fokus';

  const handleSelectAudio = (id: AudioOptionId) => {
    setAudioMode(id);
    if (id === 'lofi') {
      applyAtmospherePreset('silent');
      if (!isPlaying) togglePlay();
    } else if (id === 'rain') {
      if (isPlaying) togglePlay();
      applyAtmospherePreset('rain');
    } else if (id === 'cafe') {
      if (isPlaying) togglePlay();
      applyAtmospherePreset('cafe');
    } else {
      if (isPlaying) togglePlay();
      applyAtmospherePreset('silent');
    }
  };

  // SVG Ring math
  const radius = 114;
  const circumference = 2 * Math.PI * radius;
  const strokeOffset = circumference * (1 - progressPercent / 100);

  return (
    <div className="min-h-[calc(100vh-180px)] flex flex-col items-center justify-center py-4 space-y-7 max-w-[540px] mx-auto">
      {/* Active task selector */}
      <div className="w-full flex flex-col items-center gap-2 relative">
        <p className="text-[12px] font-semibold uppercase tracking-[0.06em] text-[var(--muted)]">
          Mengerjakan
        </p>
        <button
          type="button"
          onClick={() => setTaskMenuOpen((v) => !v)}
          className="inline-flex items-center gap-2 max-w-full min-h-[44px] px-4 py-2 rounded-full bg-[var(--surface)] border border-[var(--line)] hover:border-[var(--brand)]/40 text-[14.5px] font-semibold text-[var(--ink)] transition-colors cursor-pointer"
        >
          <span className="truncate max-w-[260px] sm:max-w-[360px]">{currentTaskTitle}</span>
          <ChevronDown className="w-4 h-4 text-[var(--muted)] shrink-0" />
        </button>

        {taskMenuOpen && (
          <div className="absolute top-[78px] z-30 w-full max-w-md rounded-[14px] border border-[var(--line)] bg-[var(--surface)] shadow-[var(--shadow-soft)] p-2 space-y-1 max-h-[260px] overflow-y-auto">
            {taskChoices.length === 0 ? (
              <p className="px-3 py-2 text-[13px] text-[var(--muted)]">
                Belum ada tugas atau materi. Langsung fokus saja!
              </p>
            ) : (
              taskChoices.map((choice) => {
                const selected = activeTask?.title === choice.title;
                return (
                  <button
                    key={choice.id}
                    type="button"
                    onClick={() => {
                      setActiveTask(choice);
                      setTaskMenuOpen(false);
                    }}
                    className="w-full text-left flex items-center justify-between gap-2 min-h-[42px] px-3 py-2 rounded-[10px] hover:bg-[var(--soft)] cursor-pointer"
                  >
                    <div className="min-w-0">
                      <p className="text-[13.5px] font-semibold text-[var(--ink)] truncate">
                        {choice.title}
                      </p>
                      {choice.courseName && (
                        <p className="text-[11.5px] text-[var(--muted)] truncate">
                          {choice.courseName}
                        </p>
                      )}
                    </div>
                    {selected && <Check className="w-4 h-4 text-[var(--brand)] shrink-0" />}
                  </button>
                );
              })
            )}
          </div>
        )}
      </div>

      {/* Big Mono Timer + Coral SVG Progress Ring */}
      <div className="relative flex items-center justify-center w-[264px] h-[264px]">
        <svg className="w-full h-full -rotate-90" viewBox="0 0 264 264" aria-hidden="true">
          <circle
            cx="132"
            cy="132"
            r={radius}
            fill="none"
            stroke="var(--line)"
            strokeWidth="8"
          />
          <circle
            cx="132"
            cy="132"
            r={radius}
            fill="none"
            stroke="var(--action)"
            strokeWidth="8"
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={strokeOffset}
            className="transition-[stroke-dashoffset] duration-700 ease-linear"
          />
        </svg>

        <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-6">
          <span className="font-mono text-[52px] font-semibold tracking-tight tabular-nums text-[var(--ink)] leading-none">
            {formattedTime}
          </span>
          <span className="text-[12.5px] font-medium text-[var(--muted)] mt-2.5">
            {isRunning ? mascotMeta.focusPoseLabel : `Siap fokus ${durationMinutes} menit`}
          </span>
        </div>
      </div>

      {/* Mascot in focus pose */}
      {!prefs.minimalMode && (
        <div className="flex items-center gap-3 px-4 py-2.5 rounded-full bg-[var(--surface)] border border-[var(--line)]">
          <LitMascot
            kind={prefs.mascotKind}
            mood={isRunning ? 'focus' : 'happy'}
            size={42}
          />
          <p className="text-[13px] text-[var(--muted)] pr-1">
            <span className="font-semibold text-[var(--ink)]">{mascotName}:</span>{' '}
            {isRunning ? mascotMeta.sampleLines.focus : mascotMeta.sampleLines.happy}
          </p>
        </div>
      )}

      {/* Primary Action Controls (1 Coral CTA) */}
      <div className="flex items-center gap-3">
        <Button
          variant="primary"
          size="xl"
          onClick={() => {
            if (!activeTask) {
              setActiveTask({ title: currentTaskTitle });
            }
            toggleRunning();
          }}
          leftIcon={
            isRunning ? <Pause className="w-5 h-5" /> : <Play className="w-5 h-5 fill-current" />
          }
          className="min-w-[168px]"
        >
          {isRunning ? 'Jeda' : 'Mulai fokus'}
        </Button>

        <Button
          variant="secondary"
          size="lg"
          onClick={resetFocus}
          aria-label="Ulang timer"
          className="!px-4"
        >
          <RotateCcw className="w-4 h-4" />
        </Button>
      </div>

      {/* Duration Chips (15 · 25 · 45) & Audio Selector (Lofi · Hujan · Kafe) */}
      <Card padding="md" className="w-full space-y-4">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <span className="text-[13px] font-semibold text-[var(--ink)]">Durasi</span>
          <div className="flex items-center gap-2">
            {DURATION_CHIPS.map((mins) => {
              const active = durationMinutes === mins;
              return (
                <button
                  key={mins}
                  type="button"
                  onClick={() => setDurationMinutes(mins)}
                  className={`min-h-[40px] min-w-[60px] px-3.5 rounded-full font-mono text-[13.5px] font-semibold tabular-nums transition-colors cursor-pointer ${
                    active
                      ? 'bg-[var(--brand)] text-white dark:text-[#13122B]'
                      : 'bg-[var(--bg)] border border-[var(--line)] text-[var(--muted)] hover:text-[var(--ink)]'
                  }`}
                >
                  {mins}m
                </button>
              );
            })}
          </div>
        </div>

        <div className="border-t border-[var(--line)] pt-4 flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-2">
            <span className="text-[13px] font-semibold text-[var(--ink)]">Suara latar</span>
            {audioMode !== 'silent' && (
              <button
                type="button"
                onClick={toggleMute}
                aria-label={muted ? 'Nyalakan suara' : 'Bisukan suara'}
                className="inline-flex items-center justify-center w-8 h-8 rounded-full text-[var(--muted)] hover:text-[var(--ink)] hover:bg-[var(--soft)] cursor-pointer"
              >
                {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
              </button>
            )}
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            {AUDIO_OPTIONS.map(({ id, label, icon: Icon }) => {
              const active = audioMode === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => handleSelectAudio(id)}
                  className={`inline-flex items-center gap-1.5 min-h-[40px] px-3.5 rounded-full text-[13px] font-semibold transition-colors cursor-pointer ${
                    active
                      ? 'bg-[var(--brand-50)] text-[var(--brand)] border border-[var(--brand)]/30'
                      : 'bg-[var(--bg)] border border-[var(--line)] text-[var(--muted)] hover:text-[var(--ink)]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </Card>
    </div>
  );
}
