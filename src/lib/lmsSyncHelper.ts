import type { AttendanceScheduleItem, LmsCalendarEventItem } from '../types';
import { decryptJsonFromStorage, readEncryptedStorage, writeEncryptedStorage } from './clientCrypto';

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
  calendarEvents?: LmsCalendarEventItem[];
  schedules?: AttendanceScheduleItem[];
}

const STATELESS_STORAGE_PREFIX = 'frogystudy_lms_stateless_v1_';
const SNAPSHOT_STORAGE_PREFIX = 'frogystudy_lms_calendar_cache_v1_';

export async function saveLmsCalendarSnapshot(
  uid: string,
  snapshot: LmsCachedSnapshot
): Promise<void> {
  if (typeof window === 'undefined' || !window.localStorage) return;
  await writeEncryptedStorage(
    window.localStorage,
    `${SNAPSHOT_STORAGE_PREFIX}${uid}`,
    snapshot,
    'lms_calendar_snapshot',
    uid
  );
}

export function clearLmsCalendarSnapshot(uid: string) {
  try {
    localStorage.removeItem(`${SNAPSHOT_STORAGE_PREFIX}${uid}`);
  } catch {
    // ignore
  }
}

export async function readCachedLmsSnapshot(uid: string): Promise<LmsCachedSnapshot | null> {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;

    const parsedSnap = await readEncryptedStorage<LmsCachedSnapshot>(
      window.localStorage,
      `${SNAPSHOT_STORAGE_PREFIX}${uid}`,
      'lms_calendar_snapshot',
      uid
    );

    const rawStateless = window.localStorage.getItem(`${STATELESS_STORAGE_PREFIX}${uid}`);
    if (rawStateless) {
      const { data: parsed, wasLegacyPlaintext } = await decryptJsonFromStorage<{
        connected?: boolean;
        connection?: { universityName?: string; baseUrl?: string; lastSyncedAt?: string };
        courses?: LmsCachedCourse[];
        assignments?: any[];
      }>(rawStateless, 'lms_stateless_state', uid);

      if (parsed && wasLegacyPlaintext) {
        await writeEncryptedStorage(
          window.localStorage,
          `${STATELESS_STORAGE_PREFIX}${uid}`,
          parsed,
          'lms_stateless_state',
          uid
        );
      }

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
          calendarEvents: parsedSnap?.calendarEvents || [],
          schedules: parsedSnap?.schedules || [],
        };
      }
    }

    if (parsedSnap && Array.isArray(parsedSnap.assignments)) {
      return parsedSnap;
    }
  } catch {
    // ignore
  }
  return null;
}
