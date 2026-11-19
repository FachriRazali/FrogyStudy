import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Sun,
  Sunset,
  Moon,
  CloudRain,
  Play,
  Pause,
  RotateCcw,
  Timer,
  BookOpen,
  Heart,
  Sparkles,
  Users,
  Cloud,
  CheckCircle2,
  MapPin,
  LogOut,
  Volume2,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useLofiAudio } from '../context/AudioContext';
import { FocusTownCanvas, TOWN_ZONES, localizeTownZone } from '../components/FocusTownCanvas';
import { LofiMixerContent } from '../components/LofiPlayerDock';
import { FrogyMascot } from '../components/FrogyMascot';
import { TownPresenceEntry, TownWeather, TownZoneId } from '../types';
import { APP_COPY } from '../lib/i18n';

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

  const { applyWeatherPreset, applyZonePreset } = useLofiAudio();
  const navigate = useNavigate();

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
  const [mobileLobbyTab, setMobileLobbyTab] = useState<'town' | 'desk'>('town');

  const hydratedInitialRef = useRef(false);

  // Pick first unfinished file by default once files load
  useEffect(() => {
    if (!activeFileId && files.length > 0) {
      const next = files.find((f) => f.status !== 'COMPLETED') || files[0];
      setActiveFileId(next.id);
    }
  }, [files, activeFileId]);

  // Hydrate own existing FocusTown seat if already checked in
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

  // Auto check-in on first Lobby entry once user is ready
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

  // Countdown tick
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

  const minsDisplay = String(Math.floor(secondsLeft / 60)).padStart(2, '0');
  const secsDisplay = String(secondsLeft % 60).padStart(2, '0');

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
      void logFocusMinutes(focusMinutes, selectedFile?.folderName || 'Focus Town');
    }
  }, [timerRunning, secondsLeft, focusMinutes, selectedFile?.folderName, logFocusMinutes]);

  const handleCompleteFocusSprint = async () => {
    setClaimingFocus(true);
    try {
      await logFocusMinutes(focusMinutes, selectedFile?.folderName || 'Focus Town');
      await triggerMission('focus_sprint');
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
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 animate-pulse">
        <div className="lg:col-span-8 h-[460px] rounded-3xl bg-[#d6e4f7] dark:bg-[#172a45]" />
        <div className="lg:col-span-4 h-[460px] rounded-3xl bg-[#d6e4f7] dark:bg-[#172a45]" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold text-[#0f766e] dark:text-[#64ffda]">
            <MapPin className="w-3.5 h-3.5" />
            <span>
              {t.eyebrow(Math.max(1, townPresence.length))}
            </span>
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#0a192f] dark:text-[#e6f1ff] mt-1">
            {t.heading}
          </h1>
          <p className="text-sm text-[#324a6d] dark:text-[#a8b2d1] mt-0.5">
            {t.subheading}
          </p>
        </div>

        {/* Atmosphere Switcher + Audio Sync */}
        <div className="flex flex-col sm:flex-row sm:items-center gap-2">
          <div className="grid grid-cols-4 sm:inline-flex items-center p-1 rounded-xl bg-[#d6e4f7] dark:bg-[#112240] border border-[#c5d6ec] dark:border-[#233554]">
            {WEATHER_ICONS.map(({ id, icon: Icon }) => {
              const active = weather === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => handleSelectWeather(id)}
                  className={`min-h-[36px] inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'bg-white dark:bg-[#172a45] text-[#0a192f] dark:text-[#64ffda] shadow-xs'
                      : 'text-[#324a6d] dark:text-[#a8b2d1] hover:text-[#0a192f] dark:hover:text-[#e6f1ff]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span>{t.weathers[id]}</span>
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => setSyncAudioWithScene((v) => !v)}
            className={`min-h-[38px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              syncAudioWithScene
                ? 'border-[#0f766e]/40 dark:border-[#64ffda]/40 bg-white dark:bg-[#172a45] text-[#0f766e] dark:text-[#64ffda]'
                : 'border-[#c5d6ec] dark:border-[#233554] bg-white dark:bg-[#172a45] text-[#4a6285] dark:text-[#a8b2d1]'
            }`}
            title={t.autoAudioTitle}
          >
            <Volume2 className="w-3.5 h-3.5" />
            <span>{t.autoAudio}</span>
          </button>

          <Link
            to="/rooms"
            className="min-h-[38px] inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#FF4081] hover:bg-[#E73370] text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
          >
            <Users className="w-3.5 h-3.5" />
            <span>{navT.rooms}</span>
          </Link>
        </div>
      </div>

      {/* Mobile & Tablet (<lg) Quick Tab Switcher */}
      <div className="lg:hidden grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#d6e4f7] dark:bg-[#112240] border border-[#c5d6ec] dark:border-[#233554]">
        <button
          type="button"
          onClick={() => setMobileLobbyTab('town')}
          className={`min-h-[42px] inline-flex items-center justify-center gap-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
            mobileLobbyTab === 'town'
              ? 'bg-white dark:bg-[#172a45] text-[#0a192f] dark:text-[#64ffda] shadow-xs'
              : 'text-[#324a6d] dark:text-[#a8b2d1]'
          }`}
        >
          <MapPin className="w-3.5 h-3.5" />
          <span>{t.tabTown(townPresence.length)}</span>
        </button>
        <button
          type="button"
          onClick={() => setMobileLobbyTab('desk')}
          className={`min-h-[42px] inline-flex items-center justify-center gap-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
            mobileLobbyTab === 'desk'
              ? 'bg-white dark:bg-[#172a45] text-[#0a192f] dark:text-[#64ffda] shadow-xs'
              : 'text-[#324a6d] dark:text-[#a8b2d1]'
          }`}
        >
          <Timer className="w-3.5 h-3.5" />
          <span>{t.tabDesk}</span>
        </button>
      </div>

      {/* Main 12-Col Bento Lobby Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left 8 Cols: Interactive Town Map + Zone Selector + Active Residents */}
        <div className={`${mobileLobbyTab === 'town' ? 'block' : 'hidden lg:block'} lg:col-span-8 space-y-5`}>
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

          {/* Quick Zone & Seat Selector Row */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
            {localizedZones.map((zone) => {
              const Icon = zone.icon;
              const active = zone.id === selectedZone;
              const count = townPresence.filter((p) => p.zoneId === zone.id).length;
              return (
                <button
                  key={zone.id}
                  type="button"
                  onClick={() => handleSelectSeat(zone.id, 0)}
                  className={`text-left rounded-2xl border p-3 transition-all cursor-pointer ${
                    active
                      ? 'border-[#64ffda] bg-white dark:bg-[#1d3456] shadow-sm'
                      : 'border-[#c5d6ec] dark:border-[#233554] bg-white dark:bg-[#172a45] hover:border-[#38bdf8]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className="w-7 h-7 rounded-lg flex items-center justify-center text-white shrink-0"
                      style={{ backgroundColor: zone.accent }}
                    >
                      <Icon className="w-3.5 h-3.5" />
                    </span>
                    <span className="font-mono text-[11px] font-semibold tabular-nums text-[#4a6285] dark:text-[#a8b2d1]">
                      {t.seated(count)}
                    </span>
                  </div>
                  <p className="mt-2 font-display text-xs font-bold text-[#0a192f] dark:text-[#e6f1ff] truncate">
                    {zone.shortName}
                  </p>
                </button>
              );
            })}
          </div>

          {/* Active Buddy Inspection Popover Card */}
          {selectedBuddy && (
            <div className="rounded-2xl border border-[#FF4081]/45 bg-[#fff0f6] dark:bg-[#1d2e4d] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-center gap-3.5 min-w-0">
                <FrogyMascot
                  mood={selectedBuddy.isFocusing ? 'studying' : selectedBuddy.mood}
                  equippedMascot={selectedBuddy.equippedMascot}
                  equippedHat={selectedBuddy.equippedHat}
                  equippedGlasses={selectedBuddy.equippedGlasses}
                  equippedBackground={selectedBuddy.equippedBackground}
                  size="sm"
                />
                <div className="min-w-0">
                  <p className="font-display text-sm font-bold text-[#0a192f] dark:text-[#e6f1ff]">
                    {selectedBuddy.name}
                  </p>
                  <p className="text-xs text-[#324a6d] dark:text-[#a8b2d1] truncate">
                    {localizedZones.find((z) => z.id === selectedBuddy.zoneId)?.name} ·{' '}
                    {selectedBuddy.statusText || t.statusQuiet}
                  </p>
                  {selectedBuddy.activeFileTitle && (
                    <p className="text-[11px] font-medium text-[#0284c7] dark:text-[#38bdf8] mt-0.5 truncate">
                      {t.materialLabel} {selectedBuddy.activeFileTitle}
                    </p>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => cheerTownBuddy(selectedBuddy.id)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#FF4081] hover:bg-[#E73370] text-white text-xs font-semibold whitespace-nowrap cursor-pointer"
                >
                  <Heart className="w-3.5 h-3.5 fill-current" />
                  <span>{t.sendCheer(selectedBuddy.cheerCount)}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedBuddy(null)}
                  className="px-3 py-2 rounded-xl border border-[#c5d6ec] dark:border-[#2e4a72] text-xs font-semibold text-[#324a6d] dark:text-[#a8b2d1] cursor-pointer"
                >
                  {t.close}
                </button>
              </div>
            </div>
          )}

          {/* Active Study Buddies Directory */}
          <section className="rounded-3xl border border-[#c5d6ec] dark:border-[#233554] bg-white dark:bg-[#172a45] p-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
              <div className="flex items-center gap-2">
                <Users className="w-4 h-4 text-[#0f766e] dark:text-[#64ffda]" />
                <h2 className="font-display text-base font-bold text-[#0a192f] dark:text-[#e6f1ff]">
                  {t.residentsTitle(townPresence.length)}
                </h2>
              </div>

              {!isFirebaseMode && (
                <button
                  type="button"
                  onClick={() => setAuthModalOpen(true)}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0f766e] dark:text-[#64ffda] hover:underline cursor-pointer self-start sm:self-center"
                >
                  <Cloud className="w-3.5 h-3.5" />
                  <span>{t.signInRealtime}</span>
                </button>
              )}
            </div>

            {townPresence.length === 0 ? (
              <p className="text-xs text-[#4a6285] dark:text-[#a8b2d1]">
                {t.emptyTown}
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {townPresence.map((entry) => {
                  const zone = localizedZones.find((z) => z.id === entry.zoneId) || localizedZones[0];
                  return (
                    <div
                      key={entry.id}
                      className={`rounded-2xl border p-3.5 flex items-center justify-between gap-3 ${
                        entry.isCurrentUser
                          ? 'border-[#64ffda]/45 bg-[#edf4fc] dark:bg-[#0a192f]'
                          : 'border-[#dbe7f7] dark:border-[#233554] bg-[#f7fbff] dark:bg-[#0f213a]'
                      }`}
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
                          <p className="text-xs font-bold text-[#0a192f] dark:text-[#e6f1ff] truncate">
                            {entry.name} {entry.isCurrentUser ? t.youSuffix : ''}
                          </p>
                          <p className="text-[11px] text-[#4a6285] dark:text-[#a8b2d1] truncate">
                            {zone.shortName} · {entry.statusText || t.modeFocus}
                          </p>
                          {entry.activeFileTitle && (
                            <p className="text-[11px] text-[#0284c7] dark:text-[#38bdf8] truncate">
                              {entry.activeFileTitle}
                            </p>
                          )}
                        </div>
                      </div>

                      {!entry.isCurrentUser ? (
                        <button
                          type="button"
                          onClick={() => cheerTownBuddy(entry.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-[#FF4081]/14 hover:bg-[#FF4081] text-[#D81B60] hover:text-white dark:text-[#FF8AB3] text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          <Heart className="w-3 h-3 fill-current" />
                          <span>{entry.cheerCount}</span>
                        </button>
                      ) : (
                        <span className="font-mono text-[11px] font-semibold text-[#FF4081] whitespace-nowrap shrink-0">
                          {entry.cheerCount > 0 ? t.cheersCount(entry.cheerCount) : t.atSeat}
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {peers.length === 0 && (
              <p className="mt-3 text-[11px] text-[#4a6285] dark:text-[#a8b2d1]">
                {isFirebaseMode ? t.soloHintAuth : t.soloHintGuest}
              </p>
            )}
          </section>
        </div>

        {/* Right 4 Cols: Desk Check-in & Focus Timer + Lofi Mixer */}
        <aside className={`${mobileLobbyTab === 'desk' ? 'block' : 'hidden lg:block'} lg:col-span-4 space-y-5`}>
          {/* Focus Desk Card */}
          <section className="rounded-3xl border border-[#c5d6ec] dark:border-[#233554] bg-white dark:bg-[#172a45] p-4 sm:p-5 space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-xs font-semibold text-[#0f766e] dark:text-[#64ffda]">
                  {activeZoneDef.name}
                </p>
                <h2 className="font-display text-lg font-bold text-[#0a192f] dark:text-[#e6f1ff]">
                  {t.focusDeskTitle}
                </h2>
                <p className="text-xs text-[#4a6285] dark:text-[#a8b2d1] mt-0.5">
                  {activeZoneDef.description}
                </p>
              </div>
              {myPresence && (
                <button
                  type="button"
                  onClick={handleLeaveSeat}
                  className="p-2 rounded-xl border border-[#c5d6ec] dark:border-[#233554] text-[#4a6285] dark:text-[#a8b2d1] hover:text-[#ef4444] transition-colors cursor-pointer shrink-0"
                  title={t.leaveSeat}
                  aria-label={t.leaveSeatAria}
                >
                  <LogOut className="w-4 h-4" />
                </button>
              )}
            </div>

            {/* Seat selector */}
            <div>
              <span className="block text-[11px] font-semibold text-[#4a6285] dark:text-[#a8b2d1] mb-1.5">
                {t.chooseSeat(activeZoneDef.shortName)}
              </span>
              <div className="grid grid-cols-2 gap-1.5">
                {activeZoneDef.seats.map((seat, idx) => (
                  <button
                    key={seat.label}
                    type="button"
                    onClick={() => handleSelectSeat(activeZoneDef.id, idx)}
                    className={`px-2.5 py-1.5 rounded-xl text-xs font-semibold border transition-colors truncate cursor-pointer ${
                      selectedSeat === idx
                        ? 'border-[#FF4081] bg-[#fff0f6] dark:bg-[#0a192f] text-[#D81B60] dark:text-[#FF8AB3]'
                        : 'border-[#c5d6ec] dark:border-[#233554] bg-[#edf4fc] dark:bg-[#0a192f] text-[#324a6d] dark:text-[#a8b2d1]'
                    }`}
                  >
                    {seat.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Intention & Study Material Link */}
            <form onSubmit={handleSaveStatus} className="space-y-3">
              <div>
                <label className="block text-[11px] font-semibold text-[#4a6285] dark:text-[#a8b2d1] mb-1">
                  {t.statusLabel}
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    maxLength={120}
                    value={statusText}
                    onChange={(e) => setStatusText(e.target.value)}
                    placeholder={t.statusPlaceholder}
                    className="flex-1 min-w-0 px-3 py-2 rounded-xl border border-[#c5d6ec] dark:border-[#233554] bg-[#edf4fc] dark:bg-[#0a192f] text-xs text-[#0a192f] dark:text-[#e6f1ff] placeholder:text-[#64748b] focus:outline-none focus:border-[#64ffda]"
                  />
                  <button
                    type="submit"
                    className="px-3 py-2 rounded-xl bg-[#0f766e] dark:bg-[#64ffda] text-white dark:text-[#0a192f] text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {t.applyBtn}
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-[#4a6285] dark:text-[#a8b2d1] mb-1">
                  {t.activeMaterialLabel}
                </label>
                <div className="flex gap-2">
                  <select
                    value={activeFileId}
                    onChange={(e) => setActiveFileId(e.target.value)}
                    className="flex-1 min-w-0 px-3 py-2 rounded-xl border border-[#c5d6ec] dark:border-[#233554] bg-[#edf4fc] dark:bg-[#0a192f] text-xs text-[#0a192f] dark:text-[#e6f1ff] focus:outline-none focus:border-[#64ffda] truncate cursor-pointer"
                  >
                    <option value="">{t.noMaterialSelected}</option>
                    {files.map((f) => (
                      <option key={f.id} value={f.id}>
                        [{f.fileType}] {f.title}
                      </option>
                    ))}
                  </select>
                  {selectedFile && (
                    <button
                      type="button"
                      onClick={() => navigate(`/viewer/${selectedFile.id}`)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#0284c7] dark:bg-[#38bdf8] text-white dark:text-[#0a192f] text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <BookOpen className="w-3.5 h-3.5" />
                      <span>{t.openBtn}</span>
                    </button>
                  )}
                </div>
              </div>
            </form>

            {/* Pomodoro Timer */}
            <div className="pt-3 border-t border-[#dbe7f7] dark:border-[#233554]">
              <div className="flex items-center justify-between gap-2 mb-2.5">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0284c7] dark:text-[#38bdf8]">
                  <Timer className="w-4 h-4" />
                  <span>{t.pomodoroTitle}</span>
                </span>
                <div className="inline-flex items-center gap-1">
                  {[15, 25, 45, 60].map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => handleSelectPreset(m)}
                      className={`px-2 py-0.5 rounded-md font-mono text-[11px] font-semibold transition-colors cursor-pointer ${
                        focusMinutes === m
                          ? 'bg-[#0284c7] dark:bg-[#64ffda] text-white dark:text-[#0a192f]'
                          : 'text-[#4a6285] dark:text-[#a8b2d1] hover:bg-[#e6f1ff] dark:hover:bg-[#0a192f]'
                      }`}
                    >
                      {m}m
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-between gap-3 p-3.5 rounded-2xl bg-[#edf4fc] dark:bg-[#0a192f] border border-[#c5d6ec] dark:border-[#233554]">
                <span className="font-mono text-3xl font-bold tabular-nums text-[#0a192f] dark:text-[#e6f1ff]">
                  {minsDisplay}:{secsDisplay}
                </span>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setTimerRunning((r) => !r)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0284c7] dark:bg-[#38bdf8] text-white dark:text-[#0a192f] text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
                  >
                    {timerRunning ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                    <span>{timerRunning ? t.pauseBtn : t.startBtn}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSelectPreset(focusMinutes)}
                    className="p-2 rounded-xl border border-[#c5d6ec] dark:border-[#233554] bg-white dark:bg-[#172a45] text-[#0a192f] dark:text-[#e6f1ff] hover:border-[#64ffda] transition-colors cursor-pointer"
                    aria-label={t.resetTimerAria}
                  >
                    <RotateCcw className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <button
                type="button"
                disabled={claimingFocus || focusQuestDone}
                onClick={handleCompleteFocusSprint}
                className={`mt-2.5 w-full py-2.5 px-3 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                  focusQuestDone
                    ? 'bg-[#e6f7f2] dark:bg-[#0a192f] text-[#0f766e] dark:text-[#64ffda] border border-[#64ffda]/30 cursor-default'
                    : 'bg-[#FF4081] hover:bg-[#E73370] text-white'
                }`}
              >
                {focusQuestDone ? (
                  <>
                    <CheckCircle2 className="w-4 h-4" />
                    <span>{t.focusDone}</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4" />
                    <span>
                      {claimingFocus ? t.claiming : t.finishFocusBtn}
                    </span>
                  </>
                )}
              </button>
            </div>
          </section>

          {/* Embedded Lofi Radio & Soundscapes Card */}
          <section className="rounded-3xl border border-[#c5d6ec] dark:border-[#233554] bg-white dark:bg-[#172a45] p-5">
            <div className="mb-3">
              <h2 className="font-display text-base font-bold text-[#0a192f] dark:text-[#e6f1ff]">
                {t.lofiTitle}
              </h2>
              <p className="text-xs text-[#4a6285] dark:text-[#a8b2d1]">
                {t.lofiSub}
              </p>
            </div>
            <LofiMixerContent />
          </section>
        </aside>
      </div>
    </div>
  );
}
