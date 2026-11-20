import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  AmbientLayerKey,
  LOFI_TRACKS,
  lofiAudioEngine,
  LofiTrackId,
  LofiTrackMeta,
} from '../lib/lofiAudioEngine';
import { SFX_PREF_EVENT } from './MotionPreferencesContext';
import { TownWeather, TownZoneId } from '../types';

export type AtmospherePresetId = 'rain' | 'cafe' | 'park' | 'silent';

interface AudioContextValue {
  isPlaying: boolean;
  currentTrackId: LofiTrackId;
  currentTrack: LofiTrackMeta;
  beatEnabled: boolean;
  masterVolume: number;
  muted: boolean;
  sfxMuted: boolean;
  ambientVolumes: Record<AmbientLayerKey, number>;
  activeAtmosphere: AtmospherePresetId | null;
  dockExpanded: boolean;
  setDockExpanded: React.Dispatch<React.SetStateAction<boolean>>;
  togglePlay: () => void;
  selectTrack: (trackId: LofiTrackId, autoStart?: boolean) => void;
  nextTrack: () => void;
  toggleBeat: () => void;
  setMasterVolume: (vol: number) => void;
  toggleMute: () => void;
  toggleSfxMuted: () => void;
  setAmbientVolume: (key: AmbientLayerKey, vol: number) => void;
  applyWeatherPreset: (weather: TownWeather) => void;
  applyZonePreset: (zoneId: TownZoneId) => void;
  applyAtmospherePreset: (preset: AtmospherePresetId) => void;
}

const AudioCtx = createContext<AudioContextValue | null>(null);

export function AudioProvider({ children }: { children: React.ReactNode }) {
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTrackId, setCurrentTrackId] = useState<LofiTrackId>('sakura-rhodes');
  const [beatEnabled, setBeatEnabled] = useState(true);
  const [masterVolume, setMasterVolumeState] = useState(0.7);
  const [muted, setMuted] = useState(false);
  const [sfxMuted, setSfxMuted] = useState<boolean>(() => {
    try {
      return (
        localStorage.getItem('animalstudy_sfx_muted_v1') === 'true' ||
        localStorage.getItem('frogystudy_sfx_muted_v1') === 'true'
      );
    } catch {
      return false;
    }
  });
  const [dockExpanded, setDockExpanded] = useState(false);
  const [activeAtmosphere, setActiveAtmosphere] = useState<AtmospherePresetId | null>('silent');
  const [ambientVolumes, setAmbientVolumes] = useState<Record<AmbientLayerKey, number>>({
    rain: 0,
    pond: 0,
    cafe: 0,
    vinyl: 0.2,
  });

  useEffect(() => {
    lofiAudioEngine.setMasterVolume(masterVolume);
  }, [masterVolume]);

  useEffect(() => {
    lofiAudioEngine.setMuted(muted);
  }, [muted]);

  useEffect(() => {
    lofiAudioEngine.setBeatEnabled(beatEnabled);
  }, [beatEnabled]);

  const togglePlay = useCallback(() => {
    setIsPlaying((prev) => {
      const next = !prev;
      if (next) {
        setMuted(false);
        lofiAudioEngine.setMuted(false);
        lofiAudioEngine.startMusic(currentTrackId);
      } else {
        lofiAudioEngine.stopMusic();
      }
      return next;
    });
  }, [currentTrackId]);

  const selectTrack = useCallback((trackId: LofiTrackId, autoStart = true) => {
    setCurrentTrackId(trackId);
    lofiAudioEngine.setTrack(trackId);
    if (autoStart) {
      setMuted(false);
      lofiAudioEngine.setMuted(false);
      setIsPlaying(true);
      lofiAudioEngine.startMusic(trackId);
    }
  }, []);

  const nextTrack = useCallback(() => {
    const idx = LOFI_TRACKS.findIndex((t) => t.id === currentTrackId);
    const next = LOFI_TRACKS[(idx + 1) % LOFI_TRACKS.length];
    selectTrack(next.id, true);
  }, [currentTrackId, selectTrack]);

  const toggleBeat = useCallback(() => {
    setBeatEnabled((prev) => {
      const next = !prev;
      lofiAudioEngine.setBeatEnabled(next);
      return next;
    });
  }, []);

  const setMasterVolume = useCallback((vol: number) => {
    const clamped = Math.max(0, Math.min(1, vol));
    setMasterVolumeState(clamped);
    lofiAudioEngine.setMasterVolume(clamped);
  }, []);

  const toggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      lofiAudioEngine.setMuted(next);
      return next;
    });
  }, []);

  useEffect(() => {
    const onSfxSync = (e: Event) => {
      const detail = (e as CustomEvent<{ enabled?: boolean }>).detail;
      if (typeof detail?.enabled === 'boolean') {
        setSfxMuted(!detail.enabled);
      }
    };
    window.addEventListener(SFX_PREF_EVENT, onSfxSync);
    return () => window.removeEventListener(SFX_PREF_EVENT, onSfxSync);
  }, []);

  const toggleSfxMuted = useCallback(() => {
    setSfxMuted((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('animalstudy_sfx_muted_v1', String(next));
        localStorage.setItem('frogystudy_sfx_muted_v1', String(next));
      } catch {
        // ignore
      }
      window.dispatchEvent(new CustomEvent(SFX_PREF_EVENT, { detail: { enabled: !next } }));
      return next;
    });
  }, []);

  const setAmbientVolume = useCallback((key: AmbientLayerKey, vol: number) => {
    const clamped = Math.max(0, Math.min(1, vol));
    setAmbientVolumes((prev) => ({ ...prev, [key]: clamped }));
    lofiAudioEngine.setAmbientVolume(key, clamped);
    if (clamped > 0) {
      setActiveAtmosphere((curr) => (curr === 'silent' ? null : curr));
    }
  }, []);

  const applyWeatherPreset = useCallback((weather: TownWeather) => {
    const next: Record<AmbientLayerKey, number> =
      weather === 'rain'
        ? { rain: 0.65, pond: 0.15, cafe: 0, vinyl: 0.25 }
        : weather === 'night'
          ? { rain: 0, pond: 0.45, cafe: 0, vinyl: 0.3 }
          : weather === 'sunset'
            ? { rain: 0, pond: 0.35, cafe: 0.2, vinyl: 0.25 }
            : { rain: 0, pond: 0.3, cafe: 0.1, vinyl: 0.15 };

    setAmbientVolumes(next);
    (Object.keys(next) as AmbientLayerKey[]).forEach((k) => {
      lofiAudioEngine.setAmbientVolume(k, next[k]);
    });
  }, []);

  const applyZonePreset = useCallback((zoneId: TownZoneId) => {
    const trackMap: Record<TownZoneId, LofiTrackId> = {
      library: 'rain-library',
      cafe: 'matcha-cafe',
      sakura: 'sakura-rhodes',
      pavilion: 'rain-library',
      observatory: 'morning-garden',
    };
    const track = trackMap[zoneId];
    setCurrentTrackId(track);
    lofiAudioEngine.setTrack(track);

    const nextAmb: Record<AmbientLayerKey, number> =
      zoneId === 'cafe'
        ? { rain: 0.1, pond: 0, cafe: 0.55, vinyl: 0.25 }
        : zoneId === 'pavilion'
          ? { rain: 0.55, pond: 0.4, cafe: 0, vinyl: 0.2 }
          : zoneId === 'sakura'
            ? { rain: 0, pond: 0.5, cafe: 0, vinyl: 0.2 }
            : zoneId === 'library'
              ? { rain: 0.25, pond: 0, cafe: 0.15, vinyl: 0.3 }
              : { rain: 0, pond: 0.35, cafe: 0, vinyl: 0.25 };

    setAmbientVolumes(nextAmb);
    (Object.keys(nextAmb) as AmbientLayerKey[]).forEach((k) => {
      lofiAudioEngine.setAmbientVolume(k, nextAmb[k]);
    });
  }, []);

  const applyAtmospherePreset = useCallback((preset: AtmospherePresetId) => {
    setActiveAtmosphere(preset);

    if (preset === 'silent') {
      const zero: Record<AmbientLayerKey, number> = {
        rain: 0,
        pond: 0,
        cafe: 0,
        vinyl: 0,
      };
      setAmbientVolumes(zero);
      (Object.keys(zero) as AmbientLayerKey[]).forEach((k) => {
        lofiAudioEngine.setAmbientVolume(k, 0);
      });
      lofiAudioEngine.stopMusic();
      setIsPlaying(false);
      return;
    }

    const trackMap: Record<Exclude<AtmospherePresetId, 'silent'>, LofiTrackId> = {
      rain: 'rain-library',
      cafe: 'matcha-cafe',
      park: 'morning-garden',
    };
    const ambMap: Record<Exclude<AtmospherePresetId, 'silent'>, Record<AmbientLayerKey, number>> = {
      rain: { rain: 0.65, pond: 0.15, cafe: 0, vinyl: 0.2 },
      cafe: { rain: 0.08, pond: 0, cafe: 0.55, vinyl: 0.25 },
      park: { rain: 0, pond: 0.5, cafe: 0, vinyl: 0.15 },
    };

    const nextTrackId = trackMap[preset];
    const nextAmb = ambMap[preset];

    setMuted(false);
    lofiAudioEngine.setMuted(false);
    setCurrentTrackId(nextTrackId);
    lofiAudioEngine.setTrack(nextTrackId);
    lofiAudioEngine.startMusic(nextTrackId);
    setIsPlaying(true);

    setAmbientVolumes(nextAmb);
    (Object.keys(nextAmb) as AmbientLayerKey[]).forEach((k) => {
      lofiAudioEngine.setAmbientVolume(k, nextAmb[k]);
    });
  }, []);

  const currentTrack =
    LOFI_TRACKS.find((t) => t.id === currentTrackId) || LOFI_TRACKS[0];

  return (
    <AudioCtx.Provider
      value={{
        isPlaying,
        currentTrackId,
        currentTrack,
        beatEnabled,
        masterVolume,
        muted,
        sfxMuted,
        ambientVolumes,
        activeAtmosphere,
        dockExpanded,
        setDockExpanded,
        togglePlay,
        selectTrack,
        nextTrack,
        toggleBeat,
        setMasterVolume,
        toggleMute,
        toggleSfxMuted,
        setAmbientVolume,
        applyWeatherPreset,
        applyZonePreset,
        applyAtmospherePreset,
      }}
    >
      {children}
    </AudioCtx.Provider>
  );
}

export function useLofiAudio() {
  const ctx = useContext(AudioCtx);
  if (!ctx) throw new Error('useLofiAudio must be used within AudioProvider');
  return ctx;
}
