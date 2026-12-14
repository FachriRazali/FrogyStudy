import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { useApp } from './AppContext';

export interface ActiveFocusTask {
  id?: string;
  title: string;
  courseName?: string;
  fileId?: string | null;
}

interface FocusTimerContextValue {
  durationMinutes: number;
  secondsLeft: number;
  isRunning: boolean;
  hasStarted: boolean;
  activeTask: ActiveFocusTask | null;
  progressPercent: number;
  formattedTime: string;
  setDurationMinutes: (minutes: number) => void;
  setActiveTask: (task: ActiveFocusTask | null) => void;
  startFocus: (task?: ActiveFocusTask | null, minutes?: number) => void;
  toggleRunning: () => void;
  pauseFocus: () => void;
  resetFocus: () => void;
  stopAndClearPill: () => void;
}

const FocusTimerContext = createContext<FocusTimerContextValue | null>(null);

export function FocusTimerProvider({ children }: { children: React.ReactNode }) {
  const { logFocusMinutes, showToast } = useApp();
  const [durationMinutes, setDurationState] = useState<number>(25);
  const [secondsLeft, setSecondsLeft] = useState<number>(25 * 60);
  const [isRunning, setIsRunning] = useState<boolean>(false);
  const [hasStarted, setHasStarted] = useState<boolean>(false);
  const [activeTask, setActiveTask] = useState<ActiveFocusTask | null>(null);

  const completedHandledRef = useRef(false);

  useEffect(() => {
    if (!isRunning) return;
    const id = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          setIsRunning(false);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [isRunning]);

  useEffect(() => {
    if (secondsLeft === 0 && hasStarted && !isRunning && !completedHandledRef.current) {
      completedHandledRef.current = true;
      void logFocusMinutes(durationMinutes, activeTask?.courseName || activeTask?.title || 'Fokus');
      showToast(
        `Sesi fokus ${durationMinutes} menit selesai!`,
        activeTask?.title ? `Tugas: ${activeTask.title}` : 'Progres harianmu sudah tercatat.',
        'sage'
      );
    }
  }, [secondsLeft, hasStarted, isRunning, durationMinutes, activeTask, logFocusMinutes, showToast]);

  const setDurationMinutes = useCallback((minutes: number) => {
    setDurationState(minutes);
    setSecondsLeft(minutes * 60);
    setIsRunning(false);
    setHasStarted(false);
    completedHandledRef.current = false;
  }, []);

  const startFocus = useCallback((task?: ActiveFocusTask | null, minutes?: number) => {
    if (task !== undefined) {
      setActiveTask(task);
    }
    if (typeof minutes === 'number') {
      setDurationState(minutes);
      setSecondsLeft(minutes * 60);
    } else if (secondsLeft <= 0) {
      setSecondsLeft(durationMinutes * 60);
    }
    completedHandledRef.current = false;
    setHasStarted(true);
    setIsRunning(true);
  }, [durationMinutes, secondsLeft]);

  const toggleRunning = useCallback(() => {
    setIsRunning((prev) => {
      const next = !prev;
      if (next) {
        completedHandledRef.current = false;
        setHasStarted(true);
      }
      return next;
    });
  }, []);

  const pauseFocus = useCallback(() => {
    setIsRunning(false);
  }, []);

  const resetFocus = useCallback(() => {
    setIsRunning(false);
    setHasStarted(false);
    setSecondsLeft(durationMinutes * 60);
    completedHandledRef.current = false;
  }, [durationMinutes]);

  const stopAndClearPill = useCallback(() => {
    setIsRunning(false);
    setHasStarted(false);
    setSecondsLeft(durationMinutes * 60);
    completedHandledRef.current = false;
  }, [durationMinutes]);

  const totalSec = Math.max(1, durationMinutes * 60);
  const progressPercent = Math.min(100, Math.max(0, ((totalSec - secondsLeft) / totalSec) * 100));
  const mins = Math.floor(secondsLeft / 60);
  const secs = secondsLeft % 60;
  const formattedTime = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;

  return (
    <FocusTimerContext.Provider
      value={{
        durationMinutes,
        secondsLeft,
        isRunning,
        hasStarted,
        activeTask,
        progressPercent,
        formattedTime,
        setDurationMinutes,
        setActiveTask,
        startFocus,
        toggleRunning,
        pauseFocus,
        resetFocus,
        stopAndClearPill,
      }}
    >
      {children}
    </FocusTimerContext.Provider>
  );
}

export function useFocusTimer() {
  const ctx = useContext(FocusTimerContext);
  if (!ctx) throw new Error('useFocusTimer must be used within FocusTimerProvider');
  return ctx;
}
