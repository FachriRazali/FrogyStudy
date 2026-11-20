export interface LmsCachedCourse {
  id: string;
  moodleCourseId?: number;
  shortname: string;
  fullname: string;
  isHidden?: boolean;
}

export interface LmsCachedDeadline {
  id: string;
  courseId?: string;
  courseShortname: string;
  courseFullname?: string;
  title: string;
  description?: string;
  dueDate: string | null;
  courseUrl?: string;
  isCompleted: boolean;
  submissionStatus?: string;
  gradingStatus?: string;
  source: 'lms' | 'custom';
}

export interface LmsCachedSnapshot {
  connected: boolean;
  universityName?: string;
  baseUrl?: string;
  lastSyncedAt?: string;
  courses: LmsCachedCourse[];
  assignments: LmsCachedDeadline[];
}

const STATELESS_STORAGE_PREFIX = 'frogystudy_lms_stateless_v1_';
const SNAPSHOT_STORAGE_PREFIX = 'frogystudy_lms_calendar_cache_v1_';

export function saveLmsCalendarSnapshot(uid: string, snapshot: LmsCachedSnapshot) {
  try {
    localStorage.setItem(`${SNAPSHOT_STORAGE_PREFIX}${uid}`, JSON.stringify(snapshot));
  } catch {
    // ignore storage quota errors
  }
}

export function clearLmsCalendarSnapshot(uid: string) {
  try {
    localStorage.removeItem(`${SNAPSHOT_STORAGE_PREFIX}${uid}`);
  } catch {
    // ignore
  }
}

export function readCachedLmsSnapshot(uid: string): LmsCachedSnapshot | null {
  try {
    const rawStateless = localStorage.getItem(`${STATELESS_STORAGE_PREFIX}${uid}`);
    if (rawStateless) {
      const parsed = JSON.parse(rawStateless);
      if (parsed?.connected && Array.isArray(parsed.assignments)) {
        return {
          connected: true,
          universityName: parsed.connection?.universityName,
          baseUrl: parsed.connection?.baseUrl,
          lastSyncedAt: parsed.connection?.lastSyncedAt,
          courses: parsed.courses || [],
          assignments: (parsed.assignments || []).map((a: any) => ({
            ...a,
            source: 'lms' as const,
          })),
        };
      }
    }
    const rawSnap = localStorage.getItem(`${SNAPSHOT_STORAGE_PREFIX}${uid}`);
    if (rawSnap) {
      const parsed = JSON.parse(rawSnap) as LmsCachedSnapshot;
      if (parsed && Array.isArray(parsed.assignments)) {
        return parsed;
      }
    }
  } catch {
    // ignore
  }
  return null;
}
