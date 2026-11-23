import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  CloudRain,
  Coffee,
  TreePine,
  VolumeX,
  Play,
  Pause,
  RotateCcw,
  BookOpen,
  Heart,
  Sparkles,
  Users,
  Cloud,
  CheckCircle2,
  MapPin,
  LogOut,
  Volume2,
  SkipForward,
  SlidersHorizontal,
  ArrowRight,
  X,
  Sun,
  Sunset,
  Moon,
  Coins,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { AtmospherePresetId, useLofiAudio } from '../context/AudioContext';
import { useReward } from '../context/RewardContext';
import { useReducedMotionPref } from '../context/MotionPreferencesContext';
import { useMascot } from '../context/MascotContext';
import { sfx } from '../lib/sfx';
import { AmbientFocusCanvas } from '../components/AmbientFocusCanvas';
import { FocusTownCanvas, TOWN_ZONES, localizeTownZone } from '../components/FocusTownCanvas';
import { LofiMixerContent } from '../components/LofiPlayerDock';
import { FrogyMascot } from '../components/FrogyMascot';
import { FeatureHelpButton, FeatureOnboarding } from '../components/FeatureOnboarding';
import { Button, Card, PageHeader, SegmentedControl, Badge, Skeleton } from '../components/ui';
import { TownPresenceEntry, TownWeather, TownZoneId } from '../types';
import { APP_COPY } from '../lib/i18n';

const ATMOSPHERE_CARDS: Array<{
  id: AtmospherePresetId;
  labelId: string;
  labelEn: string;
  descId: string;
  descEn: string;
  icon: React.ComponentType<{ className?: string }>;
  iconBg: string;
  iconColor: string;
}> = [
  {
    id: 'rain',
    labelId: 'Hujan',
    labelEn: 'Rain',
    descId: 'Rintik tenang',
    descEn: 'Soft rainfall',
    icon: CloudRain,
    iconBg: 'bg-[var(--blue-light)]',
    iconColor: 'text-[var(--blue)]',
  },
  {
    id: 'cafe',
    labelId: 'Kafe',
    labelEn: 'Café',
    descId: 'Suasana kedai',
    descEn: 'Warm café',
    icon: Coffee,
    iconBg: 'bg-[var(--yellow-light)]',
    iconColor: 'text-[var(--yellow)]',
  },
  {
    id: 'park',
    labelId: 'Taman',
    labelEn: 'Garden',
    descId: 'Alam & sejuk',
    descEn: 'Calm nature',
    icon: TreePine,
    iconBg: 'bg-[var(--green-light)]',
    iconColor: 'text-[var(--green)]',
  },
  {
    id: 'silent',
    labelId: 'Hening',
    labelEn: 'Silent',
    descId: 'Tanpa suara',
    descEn: 'Quiet mode',
    icon: VolumeX,
    iconBg: 'bg-[var(--soft)]',
    iconColor: 'text-[var(--muted)]',
  },
];

const WEATHER_ICONS: Array<{
  id: TownWeather;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'morning', icon: Sun },
  { id: 'sunset', icon: Sunset },
  { id: 'night', icon: Moon },
  { id: 'rain', icon: CloudRain },
];

export function LobbyPage() {
  const {
    user,
    files,
    quests,
    townPresence,
    isFirebaseMode,
    language,
    setAuthModalOpen,
    triggerMission,
    logFocusMinutes,
    updateTownPresence,
    leaveTownPresence,
    cheerTownBuddy,
    showToast,
  } = useApp();

  const t = APP_COPY[language].lobby;
  const navT = APP_COPY[language].nav;
  const isEn = language === 'en';

  const {
    isPlaying,
    currentTrack,
    muted,
    activeAtmosphere,
    togglePlay,
    nextTrack,
    toggleMute,
    applyAtmospherePreset,
    applyWeatherPreset,
    applyZonePreset,
  } = useLofiAudio();

  const navigate = useNavigate();
  const { reward } = useReward();
  const reducedMotion = useReducedMotionPref();
  const { setActivityState, triggerReaction } = useMascot();

  const [weather, setWeather] = useState<TownWeather>('night');
  const [selectedZone, setSelectedZone] = useState<TownZoneId>('library');
  const [selectedSeat, setSelectedSeat] = useState<number>(0);
  const [statusText, setStatusText] = useState<string>(t.defaultStatus);
  const [activeFileId, setActiveFileId] = useState<string>('');
  const [focusMinutes, setFocusMinutes] = useState<number>(25);
  const [secondsLeft, setSecondsLeft] = useState<number>(25 * 60);
  const [timerRunning, setTimerRunning] = useState<boolean>(false);
  const [syncAudioWithScene, setSyncAudioWithScene] = useState<boolean>(true);
  const [selectedBuddy, setSelectedBuddy] = useState<TownPresenceEntry | null>(null);
  const [claimingFocus, setClaimingFocus] = useState<boolean>(false);
  const [mixerModalOpen, setMixerModalOpen] = useState<boolean>(false);
  const townSectionRef = useRef<HTMLElement | null>(null);
  const timerCardRef = useRef<HTMLDivElement | null>(null);

  const hydratedInitialRef = useRef(false);

  // Put Frogy into calm reading mode while focus timer is active
  useEffect(() => {
    setActivityState(timerRunning ? 'read' : null);
    return () => setActivityState(null);
  }, [timerRunning, setActivityState]);

  useEffect(() => {
    if (!activeFileId && files.length > 0) {
      const next = files.find((f) => f.status !== 'COMPLETED') || files[0];
      setActiveFileId(next.id);
    }
  }, [files, activeFileId]);

  useEffect(() => {
    if (hydratedInitialRef.current || !user) return;
    const mine = townPresence.find((p) => p.isCurrentUser || p.id === user.id);
    if (mine) {
      setSelectedZone(mine.zoneId);
      setSelectedSeat(mine.seatIndex);
      if (mine.statusText) setStatusText(mine.statusText);
      if (mine.activeFileId) setActiveFileId(mine.activeFileId);
      hydratedInitialRef.current = true;
    }
  }, [townPresence, user]);

  useEffect(() => {
    if (!user) return;
    const selectedFile = files.find((f) => f.id === activeFileId) || null;
    const timer = window.setTimeout(() => {
      void updateTownPresence({
        zoneId: selectedZone,
        seatIndex: selectedSeat,
        statusText: statusText || t.statusFallback,
        activeFileId: selectedFile?.id || null,
        activeFileTitle: selectedFile?.title || null,
        focusMinutes,
        focusEndsAt: timerRunning
          ? new Date(Date.now() + secondsLeft * 1000).toISOString()
          : null,
        isFocusing: timerRunning,
        mood: timerRunning ? 'studying' : 'happy',
      });
    }, 350);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, user?.equippedMascot, selectedZone, selectedSeat, timerRunning]);

  useEffect(() => {
    if (!timerRunning) return;
    const id = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          setTimerRunning(false);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [timerRunning]);

  const localizedZones = useMemo(
    () => TOWN_ZONES.map((z) => localizeTownZone(z, language)),
    [language]
  );

  const activeZoneDef = useMemo(
    () => localizedZones.find((z) => z.id === selectedZone) || localizedZones[0],
    [localizedZones, selectedZone]
  );

  const selectedFile = useMemo(
    () => files.find((f) => f.id === activeFileId) || null,
    [files, activeFileId]
  );

  const focusQuestDone = quests.find((q) => q.questKey === 'focus_sprint')?.isCompleted;
  const peers = townPresence.filter((p) => !p.isCurrentUser);
  const myPresence = townPresence.find((p) => p.isCurrentUser);

  const totalSeconds = focusMinutes * 60;
  const progressFraction = totalSeconds > 0 ? Math.max(0, Math.min(1, secondsLeft / totalSeconds)) : 0;
  const minsDisplay = String(Math.floor(secondsLeft / 60)).padStart(2, '0');
  const secsDisplay = String(secondsLeft % 60).padStart(2, '0');

  const ringRadius = 104;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringOffset = ringCircumference * (1 - progressFraction);

  const timerStatusLabel = useMemo(() => {
    if (secondsLeft === 0) return isEn ? 'Session complete!' : 'Sesi selesai!';
    if (timerRunning) return isEn ? 'Focusing now' : 'Sedang fokus';
    if (secondsLeft < totalSeconds) return isEn ? 'Paused' : 'Dijeda';
    return isEn ? 'Ready to focus' : 'Siap fokus';
  }, [secondsLeft, timerRunning, totalSeconds, isEn]);

  const handleSelectSeat = (zoneId: TownZoneId, seatIdx: number) => {
    setSelectedZone(zoneId);
    setSelectedSeat(seatIdx);
    if (syncAudioWithScene) {
      applyZonePreset(zoneId);
    }
  };

  const handleSelectWeather = (nextWeather: TownWeather) => {
    setWeather(nextWeather);
    if (syncAudioWithScene) {
      applyWeatherPreset(nextWeather);
    }
  };

  const handleSaveStatus = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    await updateTownPresence({
      zoneId: selectedZone,
      seatIndex: selectedSeat,
      statusText: statusText.trim() || t.statusFallback,
      activeFileId: selectedFile?.id || null,
      activeFileTitle: selectedFile?.title || null,
      focusMinutes,
      focusEndsAt: timerRunning
        ? new Date(Date.now() + secondsLeft * 1000).toISOString()
        : null,
      isFocusing: timerRunning,
      mood: timerRunning ? 'studying' : 'happy',
    });
    showToast(t.toastStatusUpdated, activeZoneDef.name, 'sage');
  };

  const handleSelectPreset = (mins: number) => {
    setTimerRunning(false);
    setFocusMinutes(mins);
    setSecondsLeft(mins * 60);
  };

  useEffect(() => {
    if (timerRunning && secondsLeft === 0) {
      setTimerRunning(false);
      sfx.play('success');
      triggerReaction('happy', 2200);
      reward({
        coins: 25,
        xp: 40,
        fromElement: timerCardRef.current,
        withSmallConfetti: true,
      });
      void logFocusMinutes(focusMinutes, selectedFile?.folderName || 'Ruang Fokus');
    }
  }, [timerRunning, secondsLeft, focusMinutes, selectedFile?.folderName, logFocusMinutes, reward, triggerReaction]);

  const handleCompleteFocusSprint = async (e?: React.MouseEvent<HTMLButtonElement>) => {
    const fromEl = e?.currentTarget ?? timerCardRef.current;
    setClaimingFocus(true);
    try {
      await logFocusMinutes(focusMinutes, selectedFile?.folderName || 'Ruang Fokus');
      await triggerMission('focus_sprint');
      sfx.play('success');
      triggerReaction('happy', 2200);
      reward({
        coins: 25,
        xp: 40,
        fromElement: fromEl,
        withSmallConfetti: true,
      });
      setTimerRunning(false);
      setSecondsLeft(focusMinutes * 60);
    } catch (err: any) {
      showToast(t.toastFocusClaimed, err.message, 'sage');
    } finally {
      setClaimingFocus(false);
    }
  };

  const handleLeaveSeat = async () => {
    setTimerRunning(false);
    await leaveTownPresence();
    showToast(t.toastLeftSeat, t.toastLeftSeatSub, 'sage');
  };

  if (!user) {
    return (
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <Skeleton className="lg:col-span-7 h-[460px] rounded-[20px]" />
        <Skeleton className="lg:col-span-5 h-[460px] rounded-[20px]" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <FeatureOnboarding featureKey="focus" />
      {/* Page Header + Active Material Bar */}
      <div>
        <PageHeader
          title={t.heading}
          subtitle={
            isEn
              ? 'Pick a calm atmosphere, set your timer, and focus without distractions.'
              : 'Pilih suasana yang nyaman, atur waktu, dan mulai belajar tanpa gangguan.'
          }
          action={
            <div className="flex items-center gap-2 shrink-0">
              <FeatureHelpButton featureKey="focus" />
              <Link to="/rooms">
                <Button variant="secondary" size="md" leftIcon={<Users className="w-4 h-4" />}>
                  {navT.rooms}
                </Button>
              </Link>
            </div>
          }
          className="!mb-4"
        />

        {/* Active Study Material Strip */}
        <div className="rounded-[16px] border border-[var(--line)] bg-[var(--surface)] px-4 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0 flex-1">
            <span className="w-8 h-8 rounded-[10px] bg-[var(--green-light)] text-[var(--green)] flex items-center justify-center shrink-0">
              <BookOpen className="w-4 h-4" />
            </span>
            <div className="min-w-0 flex-1 flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-2">
              <span className="text-[13px] font-medium text-[var(--muted)] shrink-0">
                {isEn ? 'Studying:' : 'Materi aktif:'}
              </span>
              <select
                value={activeFileId}
                onChange={(e) => setActiveFileId(e.target.value)}
                aria-label={t.activeMaterialLabel}
                className="min-w-0 flex-1 max-w-md bg-transparent text-[14px] font-semibold text-[var(--ink)] focus:outline-none truncate cursor-pointer"
              >
                <option value="">{t.noMaterialSelected}</option>
                {files.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.title} ({f.folderName || 'Umum'})
                  </option>
                ))}
              </select>
            </div>
          </div>

          {selectedFile ? (
            <Button
              variant="soft"
              size="sm"
              onClick={() => navigate(`/viewer/${selectedFile.id}`)}
              rightIcon={<ArrowRight className="w-3.5 h-3.5" />}
              className="!min-h-[36px] self-start sm:self-center"
            >
              {t.openBtn}
            </Button>
          ) : (
            <Link to="/drive" className="self-start sm:self-center">
              <Button variant="soft" size="sm" className="!min-h-[36px]">
                {isEn ? 'Browse Materials' : 'Pilih Materi'}
              </Button>
            </Link>
          )}
        </div>
      </div>

      {/* Main 12-Col Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left 7 Cols: Circular Focus Timer with Ambient Backdrop */}
        <Card
          padding="lg"
          className="lg:col-span-7 relative overflow-hidden flex flex-col items-center text-center"
        >
          <AmbientFocusCanvas mood={activeAtmosphere} />
          <div ref={timerCardRef} className="relative z-10 w-full flex flex-col items-center">
            {/* Circular Ring Timer */}
            <div className="relative w-[224px] h-[224px] sm:w-[248px] sm:h-[248px] flex items-center justify-center my-2">
              <svg
                viewBox="0 0 240 240"
                className="w-full h-full -rotate-90"
                aria-hidden="true"
              >
                <circle
                  cx="120"
                  cy="120"
                  r={ringRadius}
                  fill="none"
                  stroke="var(--soft)"
                  strokeWidth="12"
                />
                <circle
                  cx="120"
                  cy="120"
                  r={ringRadius}
                  fill="none"
                  stroke="var(--green)"
                  strokeWidth="12"
                  strokeLinecap="round"
                  strokeDasharray={ringCircumference}
                  strokeDashoffset={ringOffset}
                  className={
                    reducedMotion
                      ? ''
                      : timerRunning
                        ? 'transition-[stroke-dashoffset] duration-1000 linear'
                        : 'transition-[stroke-dashoffset] duration-300 ease-out'
                  }
                />
              </svg>

            <div className="absolute inset-0 flex flex-col items-center justify-center px-4">
              <span
                className="text-[46px] sm:text-[54px] leading-none font-display font-semibold tabular-nums tracking-tight text-[var(--ink)]"
                aria-live="off"
              >
                {minsDisplay}:{secsDisplay}
              </span>
              <span className="mt-2 inline-flex items-center gap-1.5 text-[14px] font-medium text-[var(--muted)]">
                <span
                  className={`w-2 h-2 rounded-full ${
                    timerRunning ? 'bg-[var(--green)] animate-pulse' : 'bg-[var(--line)]'
                  }`}
                />
                {timerStatusLabel}
              </span>
            </div>
          </div>

          {/* Duration Segmented Control (active = dark) */}
          <div className="mt-4">
            <SegmentedControl
              activeTone="dark"
              value={String(focusMinutes) as '15' | '25' | '45'}
              onChange={(val) => handleSelectPreset(Number(val))}
              ariaLabel={isEn ? 'Focus duration' : 'Durasi fokus'}
              options={[
                { value: '15', label: isEn ? '15 min' : '15 menit' },
                { value: '25', label: isEn ? '25 min' : '25 menit' },
                { value: '45', label: isEn ? '45 min' : '45 menit' },
              ]}
            />
          </div>

          {/* Primary Start CTA (58px tall) */}
          <div className="mt-6 w-full max-w-[360px] flex items-center gap-2.5">
            <Button
              variant="primary"
              size="xl"
              fullWidth
              onClick={() => setTimerRunning((r) => !r)}
              leftIcon={
                timerRunning ? <Pause className="w-5 h-5" /> : <Play className="w-5 h-5 fill-current" />
              }
            >
              {timerRunning ? t.pauseBtn : t.startBtn}
            </Button>

            {(timerRunning || secondsLeft !== totalSeconds) && (
              <Button
                variant="secondary"
                size="xl"
                onClick={() => handleSelectPreset(focusMinutes)}
                aria-label={t.resetTimerAria}
                title={t.resetTimerAria}
                className="!px-4 shrink-0"
              >
                <RotateCcw className="w-5 h-5" />
              </Button>
            )}
          </div>

          {/* Reward Caption & Optional Finish/Claim Action */}
          <div className="mt-3.5 flex flex-col items-center gap-2.5">
            <p className="inline-flex items-center gap-1.5 text-[13px] text-[var(--muted)]">
              <Coins className="w-4 h-4 text-[var(--pink)]" />
              <span>
                {focusQuestDone
                  ? isEn
                    ? 'Daily focus reward claimed ✓'
                    : 'Hadiah fokus hari ini sudah diklaim ✓'
                  : isEn
                    ? 'Complete a session to earn +25 coins'
                    : 'Selesaikan sesi untuk dapat +25 koin'}
              </span>
            </p>

            {!focusQuestDone && (secondsLeft === 0 || secondsLeft < totalSeconds) && (
              <Button
                variant="soft"
                size="sm"
                disabled={claimingFocus}
                onClick={(e) => void handleCompleteFocusSprint(e)}
                leftIcon={<Sparkles className="w-4 h-4 text-[var(--pink)]" />}
              >
                {claimingFocus ? t.claiming : t.finishFocusBtn}
              </Button>
            )}
          </div>
          </div>
        </Card>

        {/* Right 5 Cols: Atmosphere Selector + Mini Player + Explore Focus Town */}
        <div className="lg:col-span-5 space-y-5">
          {/* Atmosphere Selector + Mini Player Card */}
          <Card padding="md" className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-[18px] font-semibold text-[var(--ink)]">
                  {isEn ? 'Choose atmosphere' : 'Pilih suasana'}
                </h2>
                <p className="text-[13px] text-[var(--muted)]">
                  {isEn
                    ? 'One tap sets matching music & ambience.'
                    : 'Satu klik langsung atur musik & suara alam.'}
                </p>
              </div>
            </div>

            {/* 2x2 Desktop / 4-col Mobile Atmosphere Grid */}
            <div className="grid grid-cols-4 sm:grid-cols-2 gap-2.5">
              {ATMOSPHERE_CARDS.map((item) => {
                const Icon = item.icon;
                const active = activeAtmosphere === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => applyAtmospherePreset(item.id)}
                    className={`flex flex-col sm:flex-row items-center sm:items-center gap-2 sm:gap-3 p-2.5 sm:p-3 rounded-[16px] border text-center sm:text-left transition-all duration-150 cursor-pointer ${
                      active
                        ? 'border-[var(--green)] bg-[var(--green-light)]/60 ring-1 ring-[var(--green)]'
                        : 'border-[var(--line)] bg-[var(--surface)] hover:bg-[var(--soft)]'
                    }`}
                  >
                    <span
                      className={`w-10 h-10 rounded-[12px] flex items-center justify-center shrink-0 ${item.iconBg} ${item.iconColor}`}
                    >
                      <Icon className="w-5 h-5" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-[13px] sm:text-[14px] font-semibold text-[var(--ink)] truncate">
                        {isEn ? item.labelEn : item.labelId}
                      </p>
                      <p className="hidden sm:block text-[12px] text-[var(--muted)] truncate">
                        {isEn ? item.descEn : item.descId}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Compact Mini Music Player */}
            <div className="pt-3.5 border-t border-[var(--line)] flex items-center justify-between gap-2.5">
              <div className="flex items-center gap-2.5 min-w-0">
                <button
                  type="button"
                  onClick={togglePlay}
                  aria-label={
                    isPlaying
                      ? isEn
                        ? 'Pause music'
                        : 'Jeda musik'
                      : isEn
                        ? 'Play music'
                        : 'Putar musik'
                  }
                  className={`w-10 h-10 rounded-[12px] flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                    isPlaying
                      ? 'bg-[var(--green)] text-white'
                      : 'bg-[var(--soft)] text-[var(--ink)] hover:bg-[var(--line)]'
                  }`}
                >
                  {isPlaying ? (
                    <Pause className="w-4 h-4" />
                  ) : (
                    <Play className="w-4 h-4 ml-0.5" />
                  )}
                </button>
                <div className="min-w-0">
                  <p className="text-[14px] font-semibold text-[var(--ink)] truncate">
                    {currentTrack.title}
                  </p>
                  <p className="text-[12px] text-[var(--muted)] truncate">
                    {isPlaying
                      ? isEn
                        ? 'Playing now'
                        : 'Sedang diputar'
                      : isEn
                        ? 'Music paused'
                        : 'Musik dijeda'}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={nextTrack}
                  aria-label={isEn ? 'Next track' : 'Lagu berikutnya'}
                  className="w-9 h-9 rounded-[10px] border border-[var(--line)] text-[var(--muted)] hover:text-[var(--ink)] hover:bg-[var(--soft)] flex items-center justify-center cursor-pointer"
                >
                  <SkipForward className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={toggleMute}
                  aria-label={muted ? 'Nyalakan suara' : 'Bisukan suara'}
                  className="w-9 h-9 rounded-[10px] border border-[var(--line)] text-[var(--muted)] hover:text-[var(--ink)] hover:bg-[var(--soft)] flex items-center justify-center cursor-pointer"
                >
                  {muted ? (
                    <VolumeX className="w-4 h-4 text-[#DC2626]" />
                  ) : (
                    <Volume2 className="w-4 h-4" />
                  )}
                </button>
                <Button
                  variant="soft"
                  size="sm"
                  onClick={() => setMixerModalOpen(true)}
                  leftIcon={<SlidersHorizontal className="w-3.5 h-3.5" />}
                  className="!min-h-[36px] !px-3"
                >
                  {isEn ? 'Sound' : 'Atur suara'}
                </Button>
              </div>
            </div>
          </Card>

          {/* Quick Jump Card: Focus Town */}
          <Card
            padding="md"
            hoverable
            onClick={() =>
              townSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
            }
            className="flex items-center justify-between gap-4 cursor-pointer"
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                townSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
              }
            }}
          >
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="w-12 h-12 rounded-[14px] bg-[var(--green-light)] border border-[var(--line)] flex items-center justify-center shrink-0">
                <MapPin className="w-5 h-5 text-[var(--green)]" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="font-display text-[16px] font-semibold text-[var(--ink)]">
                    {isEn ? 'Explore Focus Town' : 'Jelajahi Kota Fokus'}
                  </h3>
                  <Badge variant="green">
                    {townPresence.length} {isEn ? 'online' : 'belajar'}
                  </Badge>
                </div>
                <p className="text-[13px] text-[var(--muted)] truncate mt-0.5">
                  {activeZoneDef.name} · {activeZoneDef.seats[selectedSeat]?.label || ''}
                </p>
              </div>
            </div>

            <span className="w-9 h-9 rounded-full bg-[var(--soft)] flex items-center justify-center text-[var(--ink)] shrink-0">
              <ArrowRight className="w-4 h-4" />
            </span>
          </Card>
        </div>
      </div>

      {/* Sound Mixer Modal ("Atur suara") */}
      {mixerModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/40 backdrop-blur-[2px] flex items-center justify-center p-4"
          onClick={() => setMixerModalOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-[20px] border border-[var(--line)] bg-[var(--surface)] p-5 shadow-[var(--shadow-soft)]"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-label={isEn ? 'Sound settings' : 'Atur suara'}
          >
            <div className="flex items-center justify-between gap-2 pb-3 mb-4 border-b border-[var(--line)]">
              <div>
                <h2 className="font-display text-[18px] font-semibold text-[var(--ink)]">
                  {isEn ? 'Sound Settings' : 'Atur Suara'}
                </h2>
                <p className="text-[13px] text-[var(--muted)]">{t.lofiSub}</p>
              </div>
              <button
                type="button"
                onClick={() => setMixerModalOpen(false)}
                aria-label={t.close}
                className="w-9 h-9 rounded-[12px] text-[var(--muted)] hover:text-[var(--ink)] hover:bg-[var(--soft)] flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <LofiMixerContent />
          </div>
        </div>
      )}

      {/* Interactive Focus Town Stage (Directly visible on Ruang Fokus) */}
      <section
        id="kota-fokus"
        ref={townSectionRef}
        className="scroll-mt-20 rounded-[20px] border border-[var(--line)] bg-[var(--surface)] p-4 sm:p-6 shadow-[var(--shadow-card)] space-y-5"
      >
        {/* Section Header + Weather & Auto-Audio */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[var(--line)]">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="font-display text-[20px] font-semibold text-[var(--ink)]">
                {isEn ? 'Focus Town' : 'Kota Fokus'}
              </h2>
              <Badge variant="green">
                {townPresence.length} {isEn ? 'online' : 'belajar'}
              </Badge>
            </div>
            <p className="text-[13px] text-[var(--muted)] mt-0.5">
              {t.eyebrow(Math.max(1, townPresence.length))} · {activeZoneDef.name}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center p-1 rounded-[12px] bg-[var(--soft)] border border-[var(--line)]">
              {WEATHER_ICONS.map(({ id, icon: Icon }) => {
                const active = weather === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => handleSelectWeather(id)}
                    className={`min-h-[32px] inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[8px] text-[12px] font-semibold transition-colors cursor-pointer ${
                      active
                        ? 'bg-[var(--surface)] text-[var(--green-dark)] dark:text-[var(--ink)] shadow-xs'
                        : 'text-[var(--muted)] hover:text-[var(--ink)]'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">{t.weathers[id]}</span>
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => setSyncAudioWithScene((v) => !v)}
              className={`min-h-[38px] inline-flex items-center gap-1.5 px-3 rounded-[12px] border text-[12px] font-semibold cursor-pointer transition-colors ${
                syncAudioWithScene
                  ? 'border-[var(--green)] bg-[var(--green-light)] text-[var(--green-dark)] dark:text-[var(--ink)]'
                  : 'border-[var(--line)] bg-[var(--soft)] text-[var(--muted)]'
              }`}
              title={t.autoAudioTitle}
            >
              <Volume2 className="w-4 h-4" />
              <span>{t.autoAudio}</span>
            </button>
          </div>
        </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
              {/* Left Map & Buddies */}
              <div className="lg:col-span-8 space-y-4">
                <FocusTownCanvas
                  weather={weather}
                  selectedZone={selectedZone}
                  selectedSeat={selectedSeat}
                  myName={user.name}
                  myHat={user.equippedHat}
                  myGlasses={user.equippedGlasses}
                  myMascot={user.equippedMascot}
                  myMood={timerRunning ? 'studying' : 'happy'}
                  myStatusText={statusText}
                  myFocusing={timerRunning}
                  presences={townPresence}
                  onSelectSeat={handleSelectSeat}
                  onSelectBuddy={(buddy) => setSelectedBuddy(buddy)}
                />

                {/* Zone Pills */}
                <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
                  {localizedZones.map((zone) => {
                    const Icon = zone.icon;
                    const active = zone.id === selectedZone;
                    const count = townPresence.filter((p) => p.zoneId === zone.id).length;
                    return (
                      <button
                        key={zone.id}
                        type="button"
                        onClick={() => handleSelectSeat(zone.id, 0)}
                        className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-[12px] border text-[13px] font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          active
                            ? 'border-[var(--green)] bg-[var(--green-light)] text-[var(--green-dark)] dark:text-[var(--ink)]'
                            : 'border-[var(--line)] bg-[var(--surface)] text-[var(--muted)] hover:text-[var(--ink)]'
                        }`}
                      >
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ backgroundColor: zone.accent }}
                        />
                        <Icon className="w-3.5 h-3.5 shrink-0" />
                        <span>{zone.shortName}</span>
                        <span className="text-[12px] opacity-75 tabular-nums">({count})</span>
                      </button>
                    );
                  })}
                </div>

                {/* Selected Buddy Cheer Card */}
                {selectedBuddy && (
                  <Card tone="pink" padding="sm" className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <FrogyMascot
                        mood={selectedBuddy.isFocusing ? 'studying' : selectedBuddy.mood}
                        equippedMascot={selectedBuddy.equippedMascot}
                        equippedHat={selectedBuddy.equippedHat}
                        equippedGlasses={selectedBuddy.equippedGlasses}
                        equippedBackground={selectedBuddy.equippedBackground}
                        size="sm"
                      />
                      <div className="min-w-0">
                        <p className="font-display text-[15px] font-semibold text-[var(--ink)]">
                          {selectedBuddy.name}
                        </p>
                        <p className="text-[13px] text-[var(--muted)] truncate">
                          {localizedZones.find((z) => z.id === selectedBuddy.zoneId)?.name} ·{' '}
                          {selectedBuddy.statusText || t.statusQuiet}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => cheerTownBuddy(selectedBuddy.id)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[12px] bg-[var(--pink)] text-white text-[13px] font-semibold cursor-pointer"
                      >
                        <Heart className="w-3.5 h-3.5 fill-current" />
                        <span>{t.sendCheer(selectedBuddy.cheerCount)}</span>
                      </button>
                      <Button variant="secondary" size="sm" onClick={() => setSelectedBuddy(null)}>
                        {t.close}
                      </Button>
                    </div>
                  </Card>
                )}

                {/* Active Study Buddies Directory */}
                <Card padding="md">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-3">
                    <div className="flex items-center gap-2">
                      <Users className="w-4 h-4 text-[var(--green)]" />
                      <h3 className="font-display text-[16px] font-semibold text-[var(--ink)]">
                        {t.residentsTitle(townPresence.length)}
                      </h3>
                    </div>

                    {!isFirebaseMode && (
                      <button
                        type="button"
                        onClick={() => setAuthModalOpen(true)}
                        className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[var(--green-dark)] hover:underline cursor-pointer self-start"
                      >
                        <Cloud className="w-3.5 h-3.5" />
                        <span>{t.signInRealtime}</span>
                      </button>
                    )}
                  </div>

                  {townPresence.length === 0 ? (
                    <p className="text-[13px] text-[var(--muted)]">{t.emptyTown}</p>
                  ) : (
                    <div className="divide-y divide-[var(--line)]">
                      {townPresence.map((entry) => {
                        const zone =
                          localizedZones.find((z) => z.id === entry.zoneId) || localizedZones[0];
                        return (
                          <div
                            key={entry.id}
                            className="py-2.5 first:pt-0 last:pb-0 flex items-center justify-between gap-3"
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <FrogyMascot
                                mood={entry.isFocusing ? 'studying' : entry.mood}
                                equippedMascot={entry.equippedMascot}
                                equippedHat={entry.equippedHat}
                                equippedGlasses={entry.equippedGlasses}
                                equippedBackground={null}
                                size="xs"
                              />
                              <div className="min-w-0">
                                <p className="text-[13px] font-semibold text-[var(--ink)] truncate">
                                  {entry.name} {entry.isCurrentUser ? t.youSuffix : ''}
                                </p>
                                <p className="text-[12px] text-[var(--muted)] truncate">
                                  {zone.shortName} · {entry.statusText || t.modeFocus}
                                </p>
                              </div>
                            </div>

                            {!entry.isCurrentUser ? (
                              <button
                                type="button"
                                onClick={() => cheerTownBuddy(entry.id)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-[10px] border border-[var(--line)] hover:border-[var(--pink)] text-[var(--pink)] text-[12px] font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer tabular-nums"
                              >
                                <Heart className="w-3 h-3 fill-current" />
                                <span>{entry.cheerCount}</span>
                              </button>
                            ) : (
                              <span className="text-[12px] font-semibold text-[var(--green-dark)] whitespace-nowrap shrink-0 tabular-nums">
                                {entry.cheerCount > 0 ? t.cheersCount(entry.cheerCount) : t.atSeat}
                              </span>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {peers.length === 0 && (
                    <p className="mt-3 text-[12px] text-[var(--muted)]">
                      {isFirebaseMode ? t.soloHintAuth : t.soloHintGuest}
                    </p>
                  )}
                </Card>
              </div>

              {/* Right Desk Seat & Status Form */}
              <Card padding="md" className="lg:col-span-4 space-y-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="font-display text-[16px] font-semibold text-[var(--ink)]">
                      {activeZoneDef.name}
                    </h3>
                    <p className="text-[12px] text-[var(--muted)] mt-0.5">
                      {activeZoneDef.description}
                    </p>
                  </div>
                  {myPresence && (
                    <button
                      type="button"
                      onClick={handleLeaveSeat}
                      className="p-2 rounded-[10px] border border-[var(--line)] text-[var(--muted)] hover:text-[#DC2626] cursor-pointer shrink-0"
                      title={t.leaveSeat}
                      aria-label={t.leaveSeatAria}
                    >
                      <LogOut className="w-4 h-4" />
                    </button>
                  )}
                </div>

                <div>
                  <span className="block text-[12px] font-semibold text-[var(--muted)] mb-1.5">
                    {t.chooseSeat(activeZoneDef.shortName)}
                  </span>
                  <div className="grid grid-cols-2 gap-1.5">
                    {activeZoneDef.seats.map((seat, idx) => (
                      <button
                        key={seat.label}
                        type="button"
                        onClick={() => handleSelectSeat(activeZoneDef.id, idx)}
                        className={`px-2.5 py-2 rounded-[12px] text-[12px] font-semibold border transition-colors truncate cursor-pointer ${
                          selectedSeat === idx
                            ? 'border-[var(--green)] bg-[var(--green-light)] text-[var(--green-dark)] dark:text-[var(--ink)]'
                            : 'border-[var(--line)] bg-[var(--soft)] text-[var(--ink)]'
                        }`}
                      >
                        {seat.label}
                      </button>
                    ))}
                  </div>
                </div>

                <form onSubmit={handleSaveStatus} className="space-y-3">
                  <div>
                    <label className="block text-[12px] font-semibold text-[var(--muted)] mb-1">
                      {t.statusLabel}
                    </label>
                    <input
                      type="text"
                      maxLength={120}
                      value={statusText}
                      onChange={(e) => setStatusText(e.target.value)}
                      placeholder={t.statusPlaceholder}
                      className="w-full px-3 py-2.5 rounded-[12px] border border-[var(--line)] bg-[var(--soft)] text-[13px] text-[var(--ink)] placeholder:text-[var(--muted)] focus:outline-none focus:border-[var(--green)]"
                    />
                  </div>
                  <Button type="submit" variant="primary" size="md" fullWidth>
                    {t.applyBtn}
                  </Button>
                </form>
              </Card>
            </div>
      </section>
    </div>
  );
}
