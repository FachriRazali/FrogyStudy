import { useCallback, useEffect, useMemo, useState } from 'react';
import { useApp } from '../context/AppContext';
import { readCachedLmsSnapshot, LmsCachedSnapshot } from '../lib/lmsSyncHelper';
import {
  aggregateDeadlines,
  ExamPlanItem,
  LastOpenedMaterial,
  LIT_PREFS_EVENT,
  LitUserPreferences,
  loadExamPlans,
  loadLastOpenedMaterial,
  loadLitPrefs,
  saveExamPlans,
  saveLitPrefs,
  setLmsTaskCompleted,
  snoozeTaskOneDay,
  UnifiedDeadline,
} from '../lib/litStore';

export function useLitWorkspace() {
  const { user, firebaseUser, reminders, toggleReminder, deleteReminder, syncTick } = useApp();
  const uid = firebaseUser?.uid || user?.id || 'guest';

  const [prefs, setPrefs] = useState<LitUserPreferences>(() => loadLitPrefs(uid));
  const [exams, setExams] = useState<ExamPlanItem[]>(() => loadExamPlans(uid));
  const [lastMaterial, setLastMaterial] = useState<LastOpenedMaterial | null>(() =>
    loadLastOpenedMaterial(uid)
  );
  const [lmsSnapshot, setLmsSnapshot] = useState<LmsCachedSnapshot | null>(null);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    setPrefs(loadLitPrefs(uid));
    setExams(loadExamPlans(uid));
    setLastMaterial(loadLastOpenedMaterial(uid));
  }, [uid]);

  useEffect(() => {
    let active = true;
    void readCachedLmsSnapshot(uid).then((snap) => {
      if (active) setLmsSnapshot(snap);
    });
    return () => {
      active = false;
    };
  }, [uid, syncTick, tick]);

  useEffect(() => {
    const onUpdated = () => {
      setPrefs(loadLitPrefs(uid));
      setExams(loadExamPlans(uid));
      setLastMaterial(loadLastOpenedMaterial(uid));
      setTick((t) => t + 1);
    };
    window.addEventListener(LIT_PREFS_EVENT, onUpdated);
    return () => window.removeEventListener(LIT_PREFS_EVENT, onUpdated);
  }, [uid]);

  const updatePrefs = useCallback(
    (patch: Partial<LitUserPreferences>) => {
      const next = saveLitPrefs(uid, patch);
      setPrefs(next);
      return next;
    },
    [uid]
  );

  const updateExams = useCallback(
    (nextExams: ExamPlanItem[]) => {
      saveExamPlans(uid, nextExams);
      setExams(nextExams);
    },
    [uid]
  );

  const deadlines = useMemo<UnifiedDeadline[]>(
    () => aggregateDeadlines(uid, lmsSnapshot, reminders),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [uid, lmsSnapshot, reminders, tick]
  );

  const upcomingDeadlines = useMemo(
    () => deadlines.filter((d) => !d.isCompleted),
    [deadlines]
  );

  const weekDeadlines = useMemo(() => {
    const now = Date.now();
    const weekAhead = now + 7 * 24 * 60 * 60 * 1000;
    return upcomingDeadlines.filter((d) => new Date(d.dueDate).getTime() <= weekAhead);
  }, [upcomingDeadlines]);

  const courses = useMemo(() => {
    const list: Array<{ id: string; code: string; name: string }> = [];
    const seen = new Set<string>();
    (lmsSnapshot?.courses || []).forEach((c) => {
      if (c.isHidden) return;
      const key = (c.shortname || c.fullname).trim();
      if (!key || seen.has(key.toLowerCase())) return;
      seen.add(key.toLowerCase());
      list.push({ id: c.id, code: c.shortname || key, name: c.fullname || key });
    });
    deadlines.forEach((d) => {
      const key = d.courseShortname.trim();
      if (!key || key === 'Umum' || key === 'Kalender' || seen.has(key.toLowerCase())) return;
      seen.add(key.toLowerCase());
      list.push({ id: `course_${key}`, code: key, name: key });
    });
    return list;
  }, [lmsSnapshot, deadlines]);

  const toggleDeadlineDone = useCallback(
    async (item: UnifiedDeadline) => {
      const nextDone = !item.isCompleted;
      if (item.source === 'manual') {
        await toggleReminder(item.id, nextDone);
      } else if (item.source === 'lms') {
        setLmsTaskCompleted(uid, item.id, nextDone);
      } else {
        // iCal event toggle
        const { loadIcalEvents, saveIcalEvents } = await import('../lib/litStore');
        const list = loadIcalEvents(uid).map((e) =>
          e.id === item.id ? { ...e, isCompleted: nextDone } : e
        );
        saveIcalEvents(uid, list);
      }
      setTick((t) => t + 1);
    },
    [uid, toggleReminder]
  );

  const snoozeDeadline = useCallback(
    (item: UnifiedDeadline) => {
      snoozeTaskOneDay(uid, item.id, item.dueDate);
      setTick((t) => t + 1);
    },
    [uid]
  );

  const removeDeadline = useCallback(
    async (item: UnifiedDeadline) => {
      if (item.source === 'manual') {
        await deleteReminder(item.id);
      } else if (item.source === 'ical') {
        const { loadIcalEvents, saveIcalEvents } = await import('../lib/litStore');
        saveIcalEvents(
          uid,
          loadIcalEvents(uid).filter((e) => e.id !== item.id)
        );
      }
      setTick((t) => t + 1);
    },
    [uid, deleteReminder]
  );

  return {
    uid,
    prefs,
    updatePrefs,
    exams,
    updateExams,
    lastMaterial,
    lmsSnapshot,
    lmsConnected: Boolean(lmsSnapshot?.connected),
    deadlines,
    upcomingDeadlines,
    weekDeadlines,
    courses,
    toggleDeadlineDone,
    snoozeDeadline,
    removeDeadline,
    refreshLitState: () => setTick((t) => t + 1),
  };
}
