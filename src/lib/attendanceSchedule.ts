import type {
  AttendanceCourseItem,
  AttendanceRecordItem,
  AttendanceScheduleItem,
  AttendanceSessionType,
  AttendanceWindowState,
  EvaluatedSessionWindow,
} from '../types';

export const DEFAULT_ATTENDANCE_TIMEZONE = 'Asia/Kuala_Lumpur';

export function normalizeOccToken(raw: string | undefined | null): string {
  return String(raw || '')
    .toLowerCase()
    .replace(/\boccurrence\b/g, 'occ')
    .replace(/\b20\d{2}\s*\/\s*20\d{2}(?:[_-]\d+)?\b/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function extractOccNumberToken(raw: string | undefined | null): string | null {
  const cleaned = normalizeOccToken(raw);
  if (!cleaned) return null;
  const m = /\b(?:occ(?:urrence)?|oc|group|grp|kumpulan|tut|tutorial|g)\s*0*([0-9]+[a-z]?)\b/i.exec(cleaned);
  if (m) return m[1].toLowerCase();
  const solo = /^0*([0-9]+[a-z]?)$/.exec(cleaned);
  return solo ? solo[1].toLowerCase() : null;
}

export function doesOccMatch(
  candidateOcc: string | undefined | null,
  targetOcc: string | undefined | null
): boolean {
  const cleanTarget = normalizeOccToken(targetOcc);
  if (!cleanTarget || cleanTarget === 'all' || cleanTarget === 'semua') return true;
  const cleanCand = normalizeOccToken(candidateOcc);
  if (!cleanCand || cleanCand === 'all' || cleanCand === 'semua') return true;

  const targetNum = extractOccNumberToken(cleanTarget);
  const candNum = extractOccNumberToken(cleanCand);
  if (targetNum && candNum) return targetNum === candNum;

  const compactTarget = cleanTarget.replace(/\s+/g, '');
  const compactCand = cleanCand.replace(/\s+/g, '');
  return (
    cleanCand.includes(cleanTarget) ||
    cleanTarget.includes(cleanCand) ||
    compactCand.includes(compactTarget) ||
    compactTarget.includes(compactCand)
  );
}

export interface ZonedDateParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
  dayOfWeek: number; // 0 = Sunday .. 6 = Saturday
  ymd: string; // YYYY-MM-DD
  hhmm: string; // HH:MM
}

export function normalizeTimezone(tz?: string | null): string {
  const candidate = (tz || '').trim() || DEFAULT_ATTENDANCE_TIMEZONE;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: candidate }).format(new Date());
    return candidate;
  } catch {
    return DEFAULT_ATTENDANCE_TIMEZONE;
  }
}

export function getZonedParts(dateInput: Date | number, timeZone?: string | null): ZonedDateParts {
  const d = typeof dateInput === 'number' ? new Date(dateInput) : dateInput;
  const tz = normalizeTimezone(timeZone);
  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
    weekday: 'short',
  });
  const parts = fmt.formatToParts(d);
  const map: Record<string, string> = {};
  for (const p of parts) {
    if (p.type !== 'literal') map[p.type] = p.value;
  }
  const year = Number(map.year || d.getUTCFullYear());
  const month = Number(map.month || d.getUTCMonth() + 1);
  const day = Number(map.day || d.getUTCDate());
  let hour = Number(map.hour || 0);
  if (hour === 24) hour = 0;
  const minute = Number(map.minute || 0);
  const second = Number(map.second || 0);
  const weekdayMap: Record<string, number> = {
    Sun: 0,
    Mon: 1,
    Tue: 2,
    Wed: 3,
    Thu: 4,
    Fri: 5,
    Sat: 6,
  };
  const dayOfWeek =
    weekdayMap[map.weekday || ''] ?? new Date(Date.UTC(year, month - 1, day)).getUTCDay();

  const ymd = `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  const hhmm = `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
  return { year, month, day, hour, minute, second, dayOfWeek, ymd, hhmm };
}

/**
 * Converts a wall-clock YYYY-MM-DD + HH:MM in an explicit IANA timezone into UTC epoch ms.
 */
export function zonedWallClockToUtcMs(
  ymd: string,
  hhmm: string,
  timeZone?: string | null
): number {
  const [yStr, mStr, dStr] = ymd.slice(0, 10).split('-');
  const [hStr, minStr] = hhmm.slice(0, 5).split(':');
  const year = Number(yStr);
  const month = Number(mStr);
  const day = Number(dStr);
  const hour = Number(hStr || 0);
  const minute = Number(minStr || 0);

  if (!Number.isFinite(year) || !Number.isFinite(month) || !Number.isFinite(day)) {
    return Date.now();
  }

  const guessUtc = Date.UTC(year, month - 1, day, hour, minute, 0, 0);
  const tz = normalizeTimezone(timeZone);
  const rendered = getZonedParts(guessUtc, tz);
  const renderedAsUtc = Date.UTC(
    rendered.year,
    rendered.month - 1,
    rendered.day,
    rendered.hour,
    rendered.minute,
    0,
    0
  );
  const offsetMs = renderedAsUtc - guessUtc;
  const corrected = guessUtc - offsetMs;

  // Second pass handles DST boundaries cleanly if any timezone switches
  const check = getZonedParts(corrected, tz);
  const checkAsUtc = Date.UTC(check.year, check.month - 1, check.day, check.hour, check.minute, 0, 0);
  const diff2 = checkAsUtc - Date.UTC(year, month - 1, day, hour, minute, 0, 0);
  return corrected - diff2;
}

export interface SessionWindowInput {
  sessionDate: string; // YYYY-MM-DD or ISO timestamp
  startTime?: string | null; // HH:MM
  endTime?: string | null; // HH:MM
  durationMinutes?: number; // used if start/end come from ISO sessionDate + duration
  allowEarlyMinutes?: number;
  lateAfterMinutes?: number | null;
  timezone?: string | null;
}

export function evaluateSessionWindow(
  input: SessionWindowInput,
  nowMs: number = Date.now()
): EvaluatedSessionWindow {
  const tz = normalizeTimezone(input.timezone);
  const allowEarly = Math.max(0, Math.min(120, Math.round(input.allowEarlyMinutes ?? 0)));
  const lateAfter =
    typeof input.lateAfterMinutes === 'number' && input.lateAfterMinutes >= 0
      ? Math.round(input.lateAfterMinutes)
      : null;

  let startMs: number;
  let endMs: number;
  let opensAtLabel: string;
  let closesAtLabel: string;

  const hasExplicitTimes =
    typeof input.startTime === 'string' &&
    /^\d{1,2}:\d{2}/.test(input.startTime.trim()) &&
    typeof input.endTime === 'string' &&
    /^\d{1,2}:\d{2}/.test(input.endTime.trim());

  if (hasExplicitTimes) {
    const ymd = input.sessionDate.includes('T')
      ? getZonedParts(Date.parse(input.sessionDate), tz).ymd
      : input.sessionDate.slice(0, 10);
    const startClock = input.startTime!.trim().slice(0, 5);
    const endClock = input.endTime!.trim().slice(0, 5);
    startMs = zonedWallClockToUtcMs(ymd, startClock, tz);
    endMs = zonedWallClockToUtcMs(ymd, endClock, tz);
    if (endMs <= startMs) {
      endMs = startMs + 60 * 60_000;
    }
    const effectiveStartPreview = new Date(startMs - allowEarly * 60_000);
    opensAtLabel = allowEarly > 0 ? getZonedParts(effectiveStartPreview, tz).hhmm : startClock;
    closesAtLabel = endClock;
  } else {
    const parsedStart = Date.parse(input.sessionDate);
    startMs = Number.isFinite(parsedStart) ? parsedStart : nowMs;
    const durationMin = Math.max(5, Math.min(480, Math.round(input.durationMinutes ?? 60)));
    endMs = startMs + durationMin * 60_000;
    opensAtLabel = getZonedParts(startMs - allowEarly * 60_000, tz).hhmm;
    closesAtLabel = getZonedParts(endMs, tz).hhmm;
  }

  const effectiveStartMs = startMs - allowEarly * 60_000;
  let state: AttendanceWindowState;
  if (nowMs < effectiveStartMs) {
    state = 'upcoming';
  } else if (nowMs <= endMs) {
    state = 'active';
  } else {
    state = 'closed';
  }

  const isLateWindow =
    state === 'active' && lateAfter !== null && nowMs > startMs + lateAfter * 60_000;

  return {
    state,
    effectiveStartMs,
    startMs,
    endMs,
    remainingToOpenMs: Math.max(0, effectiveStartMs - nowMs),
    remainingToCloseMs: Math.max(0, endMs - nowMs),
    isLateWindow,
    opensAtLabel,
    closesAtLabel,
    timezone: tz,
  };
}

export function formatCountdownMs(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (days > 0) {
    return `${days}d ${String(hours).padStart(2, '0')}h ${String(mins).padStart(2, '0')}m`;
  }
  if (hours > 0) {
    return `${String(hours).padStart(2, '0')}h ${String(mins).padStart(2, '0')}m ${String(secs).padStart(2, '0')}s`;
  }
  return `${String(mins).padStart(2, '0')}m ${String(secs).padStart(2, '0')}s`;
}

export function addDaysToYmd(ymd: string, deltaDays: number): string {
  const [y, m, d] = ymd.slice(0, 10).split('-').map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, (d || 1) + deltaDays));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
}

export interface MaterializedScheduledSession {
  id: string;
  scheduleId: string;
  attendanceCourseId: string | null;
  moodleCourseId: number | null;
  courseCode: string;
  courseName: string;
  sessionType: AttendanceSessionType;
  occ: string | null;
  sessionDate: string; // YYYY-MM-DD
  startTime: string;
  endTime: string;
  allowEarlyMinutes: number;
  lateAfterMinutes: number;
  timezone: string;
  manualOverrideAllowed: boolean;
  syncSource: 'spectrum' | 'manual';
  window: EvaluatedSessionWindow;
  loggedRecord: AttendanceRecordItem | null;
}

export function generateScheduledSessions(
  schedules: AttendanceScheduleItem[],
  records: AttendanceRecordItem[],
  courses: AttendanceCourseItem[] = [],
  nowMs: number = Date.now(),
  pastDays = 2,
  futureDays = 6
): MaterializedScheduledSession[] {
  const courseById = new Map(courses.map((c) => [c.id, c]));
  const materialized: MaterializedScheduledSession[] = [];

  for (const sched of schedules) {
    if (!sched.isActive) continue;
    const tz = normalizeTimezone(sched.timezone);
    const todayYmd = getZonedParts(nowMs, tz).ymd;
    const linkedCourse = sched.attendanceCourseId
      ? courseById.get(sched.attendanceCourseId)
      : undefined;

    for (let offset = -pastDays; offset <= futureDays; offset++) {
      const candidateYmd = addDaysToYmd(todayYmd, offset);
      const middayMs = zonedWallClockToUtcMs(candidateYmd, '12:00', tz);
      const dayOfWeek = getZonedParts(middayMs, tz).dayOfWeek;
      if (dayOfWeek !== sched.dayOfWeek) continue;

      const win = evaluateSessionWindow(
        {
          sessionDate: candidateYmd,
          startTime: sched.startTime,
          endTime: sched.endTime,
          allowEarlyMinutes: sched.allowEarlyMinutes,
          lateAfterMinutes: sched.lateAfterMinutes,
          timezone: tz,
        },
        nowMs
      );

      const matchedRecord =
        records.find((r) => {
          if (r.scheduleId && r.scheduleId === sched.id && r.sessionDate.slice(0, 10) === candidateYmd) {
            return true;
          }
          const sameCourse =
            (sched.attendanceCourseId && r.attendanceCourseId === sched.attendanceCourseId) ||
            r.courseCode.toLowerCase() === sched.courseCode.toLowerCase();
          if (!sameCourse) return false;
          if (r.sessionType !== sched.sessionType) return false;
          if (r.sessionDate.slice(0, 10) !== candidateYmd) return false;
          if (sched.occ && r.occ && !doesOccMatch(r.occ, sched.occ)) {
            return false;
          }
          return true;
        }) || null;

      materialized.push({
        id: `${sched.id}_${candidateYmd}`,
        scheduleId: sched.id,
        attendanceCourseId: sched.attendanceCourseId || null,
        moodleCourseId: sched.moodleCourseId ?? linkedCourse?.moodleCourseId ?? null,
        courseCode: sched.courseCode,
        courseName: sched.courseName,
        sessionType: sched.sessionType,
        occ: sched.occ ?? null,
        sessionDate: candidateYmd,
        startTime: sched.startTime,
        endTime: sched.endTime,
        allowEarlyMinutes: sched.allowEarlyMinutes,
        lateAfterMinutes: sched.lateAfterMinutes,
        timezone: tz,
        manualOverrideAllowed: sched.manualOverrideAllowed || linkedCourse?.syncSource === 'manual',
        syncSource: linkedCourse?.syncSource || 'manual',
        window: win,
        loggedRecord: matchedRecord,
      });
    }
  }

  const orderWeight: Record<AttendanceWindowState, number> = {
    active: 0,
    upcoming: 1,
    closed: 2,
  };

  materialized.sort((a, b) => {
    if (orderWeight[a.window.state] !== orderWeight[b.window.state]) {
      return orderWeight[a.window.state] - orderWeight[b.window.state];
    }
    if (a.window.state === 'upcoming') {
      return a.window.startMs - b.window.startMs;
    }
    return b.window.startMs - a.window.startMs;
  });

  return materialized;
}
