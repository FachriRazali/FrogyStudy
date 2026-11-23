import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { requireUser } from '../_lib/auth.js';
import { enforceRateLimit } from '../_lib/rateLimit.js';
import { applyApiSecurityHeaders, logSecurityEvent, sendSafeError } from '../_lib/security.js';
import {
  AttendanceCourseUpsertSchema,
  AttendanceRecordCreateSchema,
  AttendanceRecordUpdateSchema,
  AttendanceScheduleUpsertSchema,
  CourseModuleCompletionSchema,
  NotificationReadSchema,
  parseWithSchema,
  ScheduleGatedCheckInSchema,
} from '../_lib/validate.js';
import { decryptEnvelopeObject, encryptEnvelopeObject, EncryptedEnvelope } from '../../lib/crypto.js';
import {
  assertSafeMoodleUrl,
  autoCheckInMoodleAttendance,
  callMoodleRest,
  createMoodleForumDiscussion,
  discoverMoodleSite,
  fetchStandardMoodleToken,
  getMoodleAnnouncements,
  getMoodleAssignments,
  getMoodleAssignmentSubmission,
  getMoodleAttendanceOverview,
  getMoodleCalendarEvents,
  getMoodleCourseContents,
  getMoodleCourseGroupsWithMembers,
  getMoodleForumPosts,
  getMoodleGradesOverview,
  getMoodleNotifications,
  getMoodleQuizzesOverview,
  getMoodleUserCourses,
  markMoodleNotificationRead,
  MoodleApiError,
  MoodleTokenExpiredError,
  normalizeMoodleBaseUrl,
  replyMoodleForumPost,
  submitMoodleAssignment,
  submitMoodleAttendance,
  toggleMoodleActivityCompletion,
  validateMoodleToken,
} from '../../lib/moodle.js';
import { classifyMoodleStatusAcronym } from '../../src/lib/attendanceMath.js';
import { evaluateSessionWindow } from '../../src/lib/attendanceSchedule.js';

const LMS_COOKIE_NAME = 'frogy_lms_session';
const MAX_PROXY_FILE_BYTES = 20 * 1024 * 1024; // 20 MB
const TRACKER_PERSIST_FILE = path.join('/tmp', 'animalstudy-attendance-v1.json');

interface ServerlessAttCourse {
  id: string;
  userId: string;
  moodleCourseId: number | null;
  courseCode: string;
  courseName: string;
  sessionType: 'lecture' | 'tutorial';
  occ: string | null;
  totalRequiredClasses: number;
  minThresholdPercent: number;
  syncSource: 'spectrum' | 'manual';
  apiRestricted: boolean;
  restrictionReason: string | null;
  presentCount: number;
  lateCount: number;
  excusedCount: number;
  absentCount: number;
  lastSyncedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

interface ServerlessAttRecord {
  id: string;
  userId: string;
  attendanceCourseId: string;
  courseCode: string;
  sessionType: 'lecture' | 'tutorial';
  occ: string | null;
  sessionDate: string;
  startTime?: string | null;
  endTime?: string | null;
  timezone?: string | null;
  scheduleId?: string | null;
  status: 'present' | 'late' | 'excused' | 'absent';
  note: string;
  source: 'spectrum' | 'manual';
  moodleSessionId: number | null;
  createdAt: string;
  updatedAt: string;
}

interface ServerlessAttSchedule {
  id: string;
  userId: string;
  attendanceCourseId: string | null;
  moodleCourseId: number | null;
  courseCode: string;
  courseName: string;
  sessionType: 'lecture' | 'tutorial';
  occ: string | null;
  dayOfWeek: number;
  startTime: string;
  endTime: string;
  allowEarlyMinutes: number;
  lateAfterMinutes: number;
  timezone: string;
  manualOverrideAllowed: boolean;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

interface TrackerState {
  courses: ServerlessAttCourse[];
  records: ServerlessAttRecord[];
  schedules: ServerlessAttSchedule[];
  completedCmids: number[];
  readNotificationIds: number[];
}

function loadTrackerState(): TrackerState {
  try {
    if (fs.existsSync(TRACKER_PERSIST_FILE)) {
      const raw = JSON.parse(fs.readFileSync(TRACKER_PERSIST_FILE, 'utf8'));
      return {
        courses: Array.isArray(raw?.courses) ? raw.courses : [],
        records: Array.isArray(raw?.records) ? raw.records : [],
        schedules: Array.isArray(raw?.schedules) ? raw.schedules : [],
        completedCmids: Array.isArray(raw?.completedCmids) ? raw.completedCmids.map(Number) : [],
        readNotificationIds: Array.isArray(raw?.readNotificationIds) ? raw.readNotificationIds.map(Number) : [],
      };
    }
  } catch {
    // ignore corrupt tmp
  }
  return { courses: [], records: [], schedules: [], completedCmids: [], readNotificationIds: [] };
}

function saveTrackerState(state: TrackerState) {
  try {
    fs.writeFileSync(TRACKER_PERSIST_FILE, JSON.stringify(state), 'utf8');
  } catch {
    // ignore readonly tmp
  }
}

function makeTrackerId(prefix: string) {
  return `${prefix}_${Date.now().toString(36)}_${crypto.randomBytes(4).toString('hex')}`;
}

function recalcCourse(state: TrackerState, courseId: string): ServerlessAttCourse | null {
  const course = state.courses.find((c) => c.id === courseId);
  if (!course) return null;
  const recs = state.records.filter((r) => r.attendanceCourseId === courseId);
  if (recs.length > 0) {
    course.presentCount = recs.filter((r) => r.status === 'present').length;
    course.lateCount = recs.filter((r) => r.status === 'late').length;
    course.excusedCount = recs.filter((r) => r.status === 'excused').length;
    course.absentCount = recs.filter((r) => r.status === 'absent').length;
    course.updatedAt = new Date().toISOString();
  }
  return course;
}

function upsertTrackerCourse(
  state: TrackerState,
  userId: string,
  input: Record<string, any>
): ServerlessAttCourse {
  const now = new Date().toISOString();
  const sessionType = input.sessionType === 'tutorial' ? 'tutorial' : 'lecture';
  const moodleCourseId = input.moodleCourseId ?? null;
  let existing = input.id
    ? state.courses.find((c) => c.id === input.id && c.userId === userId)
    : moodleCourseId != null
      ? state.courses.find(
          (c) =>
            c.userId === userId &&
            c.moodleCourseId === moodleCourseId &&
            c.sessionType === sessionType
        )
      : state.courses.find(
          (c) =>
            c.userId === userId &&
            c.courseCode.toLowerCase() === String(input.courseCode).trim().toLowerCase() &&
            c.sessionType === sessionType
        );

  if (existing) {
    existing.moodleCourseId = moodleCourseId ?? existing.moodleCourseId;
    existing.courseCode = String(input.courseCode).trim().slice(0, 40);
    existing.courseName = String(input.courseName).trim().slice(0, 180);
    existing.sessionType = sessionType;
    existing.occ = input.occ !== undefined ? input.occ : existing.occ;
    existing.totalRequiredClasses = input.totalRequiredClasses ?? existing.totalRequiredClasses;
    existing.minThresholdPercent = input.minThresholdPercent ?? existing.minThresholdPercent;
    existing.syncSource = input.syncSource ?? existing.syncSource;
    existing.apiRestricted = input.apiRestricted ?? existing.apiRestricted;
    existing.restrictionReason =
      input.restrictionReason !== undefined ? input.restrictionReason : existing.restrictionReason;
    if (input.presentCount !== undefined) existing.presentCount = input.presentCount;
    if (input.lateCount !== undefined) existing.lateCount = input.lateCount;
    if (input.excusedCount !== undefined) existing.excusedCount = input.excusedCount;
    if (input.absentCount !== undefined) existing.absentCount = input.absentCount;
    if (input.lastSyncedAt !== undefined) existing.lastSyncedAt = input.lastSyncedAt;
    existing.updatedAt = now;
    return existing;
  }

  const created: ServerlessAttCourse = {
    id:
      input.id && /^[a-zA-Z0-9_-]{3,80}$/.test(String(input.id))
        ? String(input.id)
        : makeTrackerId('attc'),
    userId,
    moodleCourseId,
    courseCode: String(input.courseCode).trim().slice(0, 40),
    courseName: String(input.courseName).trim().slice(0, 180),
    sessionType,
    occ: input.occ ? String(input.occ).slice(0, 40) : null,
    totalRequiredClasses: Number(input.totalRequiredClasses ?? 14),
    minThresholdPercent: Number(input.minThresholdPercent ?? 80),
    syncSource: input.syncSource === 'spectrum' ? 'spectrum' : 'manual',
    apiRestricted: Boolean(input.apiRestricted),
    restrictionReason: input.restrictionReason ? String(input.restrictionReason).slice(0, 240) : null,
    presentCount: Number(input.presentCount ?? 0),
    lateCount: Number(input.lateCount ?? 0),
    excusedCount: Number(input.excusedCount ?? 0),
    absentCount: Number(input.absentCount ?? 0),
    lastSyncedAt: input.lastSyncedAt ?? null,
    createdAt: now,
    updatedAt: now,
  };
  state.courses.unshift(created);
  return created;
}

function upsertTrackerRecord(
  state: TrackerState,
  userId: string,
  input: Record<string, any>
): { record: ServerlessAttRecord; course: ServerlessAttCourse } {
  const course = state.courses.find(
    (c) => c.id === input.attendanceCourseId && c.userId === userId
  );
  if (!course) {
    throw new Error('Attendance course not found');
  }
  const now = new Date().toISOString();
  if (input.moodleSessionId != null) {
    const synced = state.records.find(
      (r) =>
        r.userId === userId &&
        r.attendanceCourseId === course.id &&
        r.moodleSessionId === input.moodleSessionId
    );
    if (synced) {
      synced.status = input.status;
      synced.sessionDate = String(input.sessionDate).slice(0, 32);
      synced.note = String(input.note ?? '').slice(0, 240);
      synced.occ = input.occ !== undefined ? input.occ : synced.occ;
      synced.updatedAt = now;
      recalcCourse(state, course.id);
      return { record: synced, course };
    }
  }
  const created: ServerlessAttRecord = {
    id:
      input.id && /^[a-zA-Z0-9_-]{3,80}$/.test(String(input.id))
        ? String(input.id)
        : makeTrackerId('attr'),
    userId,
    attendanceCourseId: course.id,
    courseCode: (input.courseCode || course.courseCode).slice(0, 40),
    sessionType:
      input.sessionType === 'tutorial' || course.sessionType === 'tutorial' ? 'tutorial' : 'lecture',
    occ: input.occ !== undefined ? input.occ : course.occ,
    sessionDate: String(input.sessionDate).slice(0, 32),
    startTime: input.startTime ? String(input.startTime).slice(0, 10) : null,
    endTime: input.endTime ? String(input.endTime).slice(0, 10) : null,
    timezone: input.timezone ? String(input.timezone).slice(0, 64) : 'Asia/Kuala_Lumpur',
    scheduleId: input.scheduleId ? String(input.scheduleId).slice(0, 128) : null,
    status: input.status,
    note: String(input.note ?? '').slice(0, 240),
    source: input.source === 'spectrum' ? 'spectrum' : 'manual',
    moodleSessionId: input.moodleSessionId ?? null,
    createdAt: now,
    updatedAt: now,
  };
  state.records.unshift(created);
  recalcCourse(state, course.id);
  return { record: created, course };
}

function upsertTrackerSchedule(
  state: TrackerState,
  userId: string,
  input: Record<string, any>
): ServerlessAttSchedule {
  const now = new Date().toISOString();
  const id =
    input.id && /^[a-zA-Z0-9_-]{3,80}$/.test(String(input.id))
      ? String(input.id)
      : makeTrackerId('attsch');
  const existing = state.schedules.find((s) => s.id === id && s.userId === userId);
  const sessionType = input.sessionType === 'tutorial' ? 'tutorial' : 'lecture';
  const occ = input.occ ? String(input.occ).trim().slice(0, 40) : null;
  const tz = String(input.timezone || 'Asia/Kuala_Lumpur').trim().slice(0, 64);

  if (existing) {
    existing.attendanceCourseId =
      input.attendanceCourseId !== undefined ? input.attendanceCourseId : existing.attendanceCourseId;
    existing.moodleCourseId =
      input.moodleCourseId !== undefined ? input.moodleCourseId : existing.moodleCourseId;
    existing.courseCode = String(input.courseCode).trim().slice(0, 40);
    existing.courseName = String(input.courseName).trim().slice(0, 180);
    existing.sessionType = sessionType;
    existing.occ = occ;
    existing.dayOfWeek = Math.max(0, Math.min(6, Math.round(Number(input.dayOfWeek))));
    existing.startTime = String(input.startTime).trim().slice(0, 10);
    existing.endTime = String(input.endTime).trim().slice(0, 10);
    existing.allowEarlyMinutes = Math.max(0, Math.min(120, Math.round(Number(input.allowEarlyMinutes ?? 0))));
    existing.lateAfterMinutes = Math.max(0, Math.min(180, Math.round(Number(input.lateAfterMinutes ?? 15))));
    existing.timezone = tz;
    existing.manualOverrideAllowed =
      input.manualOverrideAllowed !== undefined
        ? Boolean(input.manualOverrideAllowed)
        : existing.manualOverrideAllowed;
    existing.isActive = input.isActive !== undefined ? Boolean(input.isActive) : existing.isActive;
    existing.updatedAt = now;
    return existing;
  }

  const created: ServerlessAttSchedule = {
    id,
    userId,
    attendanceCourseId: input.attendanceCourseId ?? null,
    moodleCourseId: input.moodleCourseId ?? null,
    courseCode: String(input.courseCode).trim().slice(0, 40),
    courseName: String(input.courseName).trim().slice(0, 180),
    sessionType,
    occ,
    dayOfWeek: Math.max(0, Math.min(6, Math.round(Number(input.dayOfWeek)))),
    startTime: String(input.startTime).trim().slice(0, 10),
    endTime: String(input.endTime).trim().slice(0, 10),
    allowEarlyMinutes: Math.max(0, Math.min(120, Math.round(Number(input.allowEarlyMinutes ?? 0)))),
    lateAfterMinutes: Math.max(0, Math.min(180, Math.round(Number(input.lateAfterMinutes ?? 15)))),
    timezone: tz,
    manualOverrideAllowed: input.manualOverrideAllowed !== false,
    isActive: input.isActive !== false,
    createdAt: now,
    updatedAt: now,
  };
  state.schedules.push(created);
  return created;
}

interface EncryptedCookiePayload {
  v: 2;
  uid: string;
  baseUrl: string;
  universityName: string;
  authType: 'standard' | 'sso';
  moodleUserId: number;
  moodleFullName: string;
  token: string;
}

function sendJson(res: any, status: number, payload: unknown) {
  if (typeof res?.setHeader === 'function') {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
  }
  if (typeof res?.status === 'function' && typeof res?.json === 'function') {
    res.status(status).json(payload);
    return;
  }
  res.statusCode = status;
  res.end(JSON.stringify(payload));
}

async function readJsonBody(req: any): Promise<Record<string, any>> {
  if (req.body !== undefined && req.body !== null) {
    if (typeof req.body === 'string') {
      try {
        return req.body.trim() ? JSON.parse(req.body) : {};
      } catch {
        return {};
      }
    }
    if (typeof req.body === 'object') {
      return req.body;
    }
  }

  if (req.readableEnded) {
    return {};
  }

  return await new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk: any) => {
      raw += typeof chunk === 'string' ? chunk : Buffer.from(chunk).toString('utf8');
      if (raw.length > 12 * 1024 * 1024) {
        reject(new Error('Ukuran permintaan terlalu besar.'));
      }
    });
    req.on('end', () => {
      try {
        resolve(raw.trim() ? JSON.parse(raw) : {});
      } catch {
        resolve({});
      }
    });
    req.on('error', reject);
  });
}

function getHeaderString(req: any, key: string): string {
  const lower = key.toLowerCase();
  const val = req.headers?.[lower] ?? req.headers?.[key];
  if (Array.isArray(val)) return String(val[0] || '').trim();
  return typeof val === 'string' ? val.trim() : '';
}

function getQueryString(req: any, key: string): string {
  const direct = req.query?.[key];
  if (Array.isArray(direct)) return String(direct[0] || '');
  if (typeof direct === 'string') return direct;

  const rawUrl = String(req.url || '');
  const qIdx = rawUrl.indexOf('?');
  if (qIdx >= 0) {
    const sp = new URLSearchParams(rawUrl.slice(qIdx + 1));
    return sp.get(key) || '';
  }
  return '';
}

function resolveSubRoute(req: any): string {
  const slugParam = req.query?.slug;
  if (Array.isArray(slugParam) && slugParam.length > 0) {
    const joined = slugParam.map(String).join('/').replace(/^\/+|\/+$/g, '');
    if (joined && joined !== 'handler') return joined;
  }
  if (typeof slugParam === 'string' && slugParam.trim() && slugParam.trim() !== 'handler') {
    return slugParam.trim().replace(/^\/+|\/+$/g, '');
  }

  const querySlug = getQueryString(req, 'slug').trim().replace(/^\/+|\/+$/g, '');
  if (querySlug && querySlug !== 'handler') {
    return querySlug;
  }

  const candidateUris = [
    String(req.url || ''),
    getHeaderString(req, 'x-vercel-original-uri'),
    getHeaderString(req, 'x-invoke-path'),
    getHeaderString(req, 'x-forwarded-uri'),
  ];

  for (const uri of candidateUris) {
    if (!uri) continue;
    const pathname = uri.split('?')[0] || '';
    const match = /^\/api\/lms\/(.+)$/i.exec(pathname);
    if (match?.[1]) {
      const cleaned = match[1].replace(/^\/+|\/+$/g, '');
      if (cleaned && cleaned !== 'handler') return cleaned;
    }
  }

  return 'status';
}

function parseCookies(req: any): Record<string, string> {
  const raw = getHeaderString(req, 'cookie');
  if (!raw) return {};
  const result: Record<string, string> = {};
  for (const part of raw.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) {
      try {
        result[key] = decodeURIComponent(val);
      } catch {
        result[key] = val;
      }
    }
  }
  return result;
}

function isHttpsRequest(req: any): boolean {
  const proto = getHeaderString(req, 'x-forwarded-proto').toLowerCase();
  return proto === 'https' || process.env.VERCEL === '1' || process.env.NODE_ENV === 'production';
}

function setEncryptedLmsCookie(req: any, res: any, payload: EncryptedCookiePayload) {
  const envelope = encryptEnvelopeObject(JSON.stringify(payload), 'lms-cookie');
  const encoded = Buffer.from(JSON.stringify(envelope), 'utf8').toString('base64url');
  const attrs = [
    `${LMS_COOKIE_NAME}=${encodeURIComponent(encoded)}`,
    'HttpOnly',
    'SameSite=Lax',
    'Path=/api/lms',
    'Max-Age=1209600',
  ];
  if (isHttpsRequest(req)) {
    attrs.push('Secure');
  }
  res.setHeader('Set-Cookie', attrs.join('; '));
}

function clearLmsCookie(req: any, res: any) {
  const attrs = [
    `${LMS_COOKIE_NAME}=`,
    'HttpOnly',
    'SameSite=Lax',
    'Path=/api/lms',
    'Max-Age=0',
  ];
  if (isHttpsRequest(req)) {
    attrs.push('Secure');
  }
  res.setHeader('Set-Cookie', attrs.join('; '));
}

function readLmsSessionFromCookie(req: any, expectedUid: string): EncryptedCookiePayload {
  const cookies = parseCookies(req);
  const rawVal = cookies[LMS_COOKIE_NAME];
  if (!rawVal) {
    throw new MoodleTokenExpiredError('Sesi LMS tidak ditemukan. Silakan hubungkan akun LMS kampus.');
  }

  let envelope: EncryptedEnvelope;
  try {
    const jsonStr = Buffer.from(rawVal, 'base64url').toString('utf8');
    envelope = JSON.parse(jsonStr) as EncryptedEnvelope;
  } catch {
    throw new MoodleTokenExpiredError('Sesi LMS tidak valid. Silakan hubungkan ulang LMS.');
  }

  let decrypted: string;
  try {
    decrypted = decryptEnvelopeObject(envelope, 'lms-cookie');
  } catch {
    throw new MoodleTokenExpiredError('Sesi LMS kedaluwarsa atau rusak. Silakan hubungkan ulang LMS.');
  }

  let parsed: any;
  try {
    parsed = JSON.parse(decrypted);
  } catch {
    throw new MoodleTokenExpiredError('Format sesi LMS tidak valid. Silakan hubungkan ulang LMS.');
  }

  if (
    !parsed ||
    parsed.v !== 2 ||
    parsed.uid !== expectedUid ||
    typeof parsed.baseUrl !== 'string' ||
    typeof parsed.token !== 'string' ||
    typeof parsed.moodleUserId !== 'number'
  ) {
    throw new MoodleTokenExpiredError('Sesi LMS tidak cocok dengan akun yang masuk.');
  }

  return parsed as EncryptedCookiePayload;
}

async function fetchAndBuildState(
  session: EncryptedCookiePayload,
  options?: { completedAssignIds?: number[]; hiddenCourseIds?: number[] }
) {
  const coursesRaw = await getMoodleUserCourses(
    session.baseUrl,
    session.token,
    session.moodleUserId
  );
  const courseIds = coursesRaw.map((c) => c.moodleCourseId);

  const [assignmentsRaw, announcementsRaw] = await Promise.all([
    getMoodleAssignments(session.baseUrl, session.token, courseIds, session.moodleUserId),
    getMoodleAnnouncements(session.baseUrl, session.token, courseIds),
  ]);

  const hiddenSet = new Set(
    Array.isArray(options?.hiddenCourseIds) ? options!.hiddenCourseIds.map(Number) : []
  );
  const completedSet = new Set(
    Array.isArray(options?.completedAssignIds) ? options!.completedAssignIds.map(Number) : []
  );

  const courseByMoodleId = new Map<number, { id: string; shortname: string; fullname: string }>();

  const courses = coursesRaw
    .map((c) => {
      const id = `scourse_${c.moodleCourseId}`;
      courseByMoodleId.set(c.moodleCourseId, {
        id,
        shortname: c.shortname,
        fullname: c.fullname,
      });
      return {
        id,
        moodleCourseId: c.moodleCourseId,
        shortname: c.shortname,
        fullname: c.fullname,
        isHidden: hiddenSet.has(c.moodleCourseId),
      };
    })
    .sort((a, b) => a.shortname.localeCompare(b.shortname) || a.fullname.localeCompare(b.fullname));

  const assignments = assignmentsRaw
    .map((a) => {
      const c = courseByMoodleId.get(a.moodleCourseId);
      if (!c) return null;
      return {
        id: `sassign_${a.moodleAssignId}`,
        courseId: c.id,
        courseShortname: c.shortname,
        courseFullname: c.fullname,
        moodleAssignId: a.moodleAssignId,
        title: a.title,
        description: a.description || '',
        dueDate: a.dueDate || null,
        courseUrl: a.courseUrl,
        isCompleted: Boolean(completedSet.has(a.moodleAssignId) || a.isSubmitted),
        submissionStatus: a.submissionStatus || 'new',
        gradingStatus: a.gradingStatus || 'notgraded',
      };
    })
    .filter((item): item is NonNullable<typeof item> => item !== null)
    .sort((a, b) => {
      if (!a.dueDate && !b.dueDate) return a.title.localeCompare(b.title);
      if (!a.dueDate) return 1;
      if (!b.dueDate) return -1;
      return a.dueDate.localeCompare(b.dueDate) || a.title.localeCompare(b.title);
    });

  const announcements = announcementsRaw
    .map((n) => {
      const c = courseByMoodleId.get(n.moodleCourseId);
      if (!c) return null;
      return {
        id: `sann_${n.moodleDiscussionId}`,
        courseId: c.id,
        courseShortname: c.shortname,
        courseFullname: c.fullname,
        moodleDiscussionId: n.moodleDiscussionId,
        forumId: n.forumId,
        title: n.title,
        message: n.message || '',
        author: n.author || 'Dosen',
        postedAt: n.postedAt,
        pinned: Boolean(n.pinned),
        isUnread: Boolean(n.isUnread),
      };
    })
    .filter((item): item is NonNullable<typeof item> => item !== null)
    .sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)) || b.postedAt.localeCompare(a.postedAt));

  return {
    connected: true,
    stateless: true,
    connection: {
      id: `lms_stateless_${session.moodleUserId}`,
      universityName: session.universityName,
      baseUrl: session.baseUrl,
      authType: session.authType,
      moodleUserId: session.moodleUserId,
      moodleFullName: session.moodleFullName,
      status: 'active' as const,
      lastSyncedAt: new Date().toISOString(),
    },
    courses,
    assignments,
    announcements,
  };
}

export default async function handler(req: any, res: any) {
  let requestId = 'unknown';

  try {
    requestId = applyApiSecurityHeaders(req, res);

    if (req.method === 'OPTIONS') {
      res.statusCode = 204;
      res.end();
      return;
    }

    const user = await requireUser(req);
    const method = String(req.method || 'GET').toUpperCase();
    const subRoute = resolveSubRoute(req);

    // 1. GET /api/lms/status
    if (method === 'GET' && (subRoute === 'status' || subRoute === '')) {
      try {
        const session = readLmsSessionFromCookie(req, user.uid);
        const state = await fetchAndBuildState(session);
        return sendJson(res, 200, state);
      } catch {
        return sendJson(res, 200, {
          connected: false,
          stateless: true,
          connection: null,
          courses: [],
          assignments: [],
          announcements: [],
        });
      }
    }

    // 2. POST /api/lms/discover
    if (method === 'POST' && subRoute === 'discover') {
      const ok = await enforceRateLimit('lmsConnect', user.uid, res);
      if (!ok) {
        logSecurityEvent('rate_limited', { requestId, uid: user.uid, route: '/api/lms/discover' });
        return;
      }
      const body = await readJsonBody(req);
      const baseUrl = typeof body.baseUrl === 'string' ? body.baseUrl : '';
      if (!baseUrl.trim()) {
        return sendJson(res, 400, { error: 'URL LMS kampus wajib diisi.' });
      }
      const discovery = await discoverMoodleSite(baseUrl);
      return sendJson(res, 200, discovery);
    }

    // 3. POST /api/lms/connect/standard (discards campus password immediately after token exchange)
    if (method === 'POST' && subRoute === 'connect/standard') {
      const ok = await enforceRateLimit('lmsConnect', user.uid, res);
      if (!ok) {
        logSecurityEvent('rate_limited', { requestId, uid: user.uid, route: '/api/lms/connect/standard' });
        return;
      }
      const body = await readJsonBody(req);
      const baseUrl = typeof body.baseUrl === 'string' ? body.baseUrl : '';
      const universityName =
        typeof body.universityName === 'string' ? body.universityName : undefined;
      const username = typeof body.username === 'string' ? body.username : '';
      const password = typeof body.password === 'string' ? body.password : '';

      if (!baseUrl.trim() || !username.trim() || !password) {
        return sendJson(res, 400, {
          error: 'URL kampus, username/NIM, dan kata sandi wajib diisi.',
        });
      }

      const normalizedUrl = normalizeMoodleBaseUrl(baseUrl);
      await assertSafeMoodleUrl(normalizedUrl);
      const token = await fetchStandardMoodleToken(normalizedUrl, username, password);
      const { siteInfo, cleanToken } = await validateMoodleToken(normalizedUrl, token);

      const sessionPayload: EncryptedCookiePayload = {
        v: 2,
        uid: user.uid,
        baseUrl: normalizedUrl,
        universityName: universityName?.trim() || siteInfo.sitename || new URL(normalizedUrl).hostname,
        authType: 'standard',
        moodleUserId: siteInfo.userid,
        moodleFullName: siteInfo.fullname || siteInfo.username || 'Mahasiswa',
        token: cleanToken,
      };
      setEncryptedLmsCookie(req, res, sessionPayload);
      const state = await fetchAndBuildState(sessionPayload);
      return sendJson(res, 200, state);
    }

    // 4. POST /api/lms/connect/token
    if (method === 'POST' && subRoute === 'connect/token') {
      const ok = await enforceRateLimit('lmsConnect', user.uid, res);
      if (!ok) {
        logSecurityEvent('rate_limited', { requestId, uid: user.uid, route: '/api/lms/connect/token' });
        return;
      }
      const body = await readJsonBody(req);
      const baseUrl = typeof body.baseUrl === 'string' ? body.baseUrl : '';
      const universityName =
        typeof body.universityName === 'string' ? body.universityName : undefined;
      const rawToken = typeof body.token === 'string' ? body.token : '';

      if (!baseUrl.trim() || !rawToken.trim()) {
        return sendJson(res, 400, {
          error: 'URL LMS kampus dan Web Service Token wajib diisi.',
        });
      }

      const normalizedUrl = normalizeMoodleBaseUrl(baseUrl);
      await assertSafeMoodleUrl(normalizedUrl);
      const { siteInfo, cleanToken } = await validateMoodleToken(normalizedUrl, rawToken);

      const sessionPayload: EncryptedCookiePayload = {
        v: 2,
        uid: user.uid,
        baseUrl: normalizedUrl,
        universityName: universityName?.trim() || siteInfo.sitename || new URL(normalizedUrl).hostname,
        authType: 'sso',
        moodleUserId: siteInfo.userid,
        moodleFullName: siteInfo.fullname || siteInfo.username || 'Mahasiswa',
        token: cleanToken,
      };
      setEncryptedLmsCookie(req, res, sessionPayload);
      const state = await fetchAndBuildState(sessionPayload);
      return sendJson(res, 200, state);
    }

    // 5. POST /api/lms/sync
    if (method === 'POST' && subRoute === 'sync') {
      const session = readLmsSessionFromCookie(req, user.uid);
      const body = await readJsonBody(req);
      const completedAssignIds = Array.isArray(body.completedAssignIds)
        ? body.completedAssignIds.map(Number).filter(Number.isFinite)
        : undefined;
      const hiddenCourseIds = Array.isArray(body.hiddenCourseIds)
        ? body.hiddenCourseIds.map(Number).filter(Number.isFinite)
        : undefined;

      const state = await fetchAndBuildState(session, { completedAssignIds, hiddenCourseIds });
      return sendJson(res, 200, state);
    }

    // 6. PATCH /api/lms/assignments/:id
    const assignMatch = /^assignments\/([^/]+)$/.exec(subRoute);
    if (method === 'PATCH' && assignMatch) {
      readLmsSessionFromCookie(req, user.uid);
      const body = await readJsonBody(req);
      return sendJson(res, 200, {
        id: assignMatch[1],
        isCompleted: Boolean(body.isCompleted),
        stateless: true,
      });
    }

    // 6b. PATCH /api/lms/courses/:id/visibility
    const courseVisMatch = /^courses\/([^/]+)\/visibility$/.exec(subRoute);
    if (method === 'PATCH' && courseVisMatch) {
      readLmsSessionFromCookie(req, user.uid);
      const body = await readJsonBody(req);
      return sendJson(res, 200, {
        id: courseVisMatch[1],
        isHidden: Boolean(body.isHidden),
        stateless: true,
      });
    }

    // 7. GET /api/lms/courses/:courseId/contents
    const courseMatch = /^courses\/([^/]+)\/contents$/.exec(subRoute);
    if (method === 'GET' && courseMatch) {
      const session = readLmsSessionFromCookie(req, user.uid);
      const numericStr = String(courseMatch[1] || '').replace(/^scourse_/, '').trim();
      const moodleCourseId = Number(numericStr);
      if (!Number.isFinite(moodleCourseId) || moodleCourseId <= 0) {
        return sendJson(res, 400, { error: 'ID mata kuliah LMS tidak valid.' });
      }
      const sections = await getMoodleCourseContents(session.baseUrl, session.token, moodleCourseId);
      const trackerState = loadTrackerState();
      if (trackerState.completedCmids.length > 0) {
        const doneSet = new Set(trackerState.completedCmids);
        for (const sec of sections) {
          for (const mod of sec.modules) {
            if (doneSet.has(mod.id)) mod.completed = true;
          }
        }
      }
      return sendJson(res, 200, { sections });
    }

    // 7b. POST /api/lms/courses/completion
    if (method === 'POST' && subRoute === 'courses/completion') {
      const session = readLmsSessionFromCookie(req, user.uid);
      const parsed = parseWithSchema(CourseModuleCompletionSchema, await readJsonBody(req));
      const result = await toggleMoodleActivityCompletion(
        session.baseUrl,
        session.token,
        parsed.cmid,
        parsed.completed
      );
      const trackerState = loadTrackerState();
      const set = new Set(trackerState.completedCmids);
      if (parsed.completed) set.add(parsed.cmid);
      else set.delete(parsed.cmid);
      trackerState.completedCmids = Array.from(set);
      saveTrackerState(trackerState);
      return sendJson(res, 200, { ...result, reward: null });
    }

    // 8. GET /api/lms/file (authenticated + SSRF checked + size capped)
    if (method === 'GET' && subRoute === 'file') {
      const session = readLmsSessionFromCookie(req, user.uid);
      const rawUrl = getQueryString(req, 'url');
      if (!rawUrl) {
        return sendJson(res, 400, { error: 'Parameter url berkas wajib diisi.' });
      }

      let parsedFile: URL;
      let parsedBase: URL;
      try {
        parsedFile = new URL(rawUrl);
        parsedBase = new URL(session.baseUrl);
      } catch {
        return sendJson(res, 400, { error: 'URL berkas LMS tidak valid.' });
      }

      if (parsedFile.origin !== parsedBase.origin) {
        logSecurityEvent('ssrf_blocked', { requestId, uid: user.uid, route: '/api/lms/file' });
        return sendJson(res, 403, { error: 'URL berkas tidak berasal dari domain LMS yang terhubung.' });
      }

      await assertSafeMoodleUrl(parsedFile.toString());
      parsedFile.searchParams.set('token', session.token);

      const pathParts = parsedFile.pathname.split('/').filter(Boolean);
      const rawName = decodeURIComponent(pathParts[pathParts.length - 1] || 'materi-lms');
      const filenameHint = rawName.replace(/[^a-zA-Z0-9._ -]/g, '_').slice(0, 120) || 'materi-lms';

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 10_000);
      let upstream: globalThis.Response;
      try {
        upstream = await fetch(parsedFile.toString(), {
          redirect: 'manual',
          signal: controller.signal,
          headers: { 'User-Agent': 'FrogyStudy-LMS/1.0' },
        });
      } finally {
        clearTimeout(timer);
      }

      if (!upstream.ok) {
        return sendJson(res, upstream.status >= 400 ? upstream.status : 502, {
          error: `Gagal mengunduh file dari LMS (${upstream.status}).`,
        });
      }

      const contentLength = Number(upstream.headers.get('content-length') || '0');
      if (Number.isFinite(contentLength) && contentLength > MAX_PROXY_FILE_BYTES) {
        return sendJson(res, 413, { error: 'Ukuran file LMS melebihi batas maksimal 20 MB.' });
      }

      const buf = Buffer.from(await upstream.arrayBuffer());
      if (buf.length > MAX_PROXY_FILE_BYTES) {
        return sendJson(res, 413, { error: 'Ukuran file LMS melebihi batas maksimal 20 MB.' });
      }

      const contentType = upstream.headers.get('content-type') || 'application/octet-stream';
      const safeInlineMime =
        contentType.startsWith('application/pdf') ||
        contentType.startsWith('image/png') ||
        contentType.startsWith('image/jpeg') ||
        contentType.startsWith('image/webp');
      const forceDownload = getQueryString(req, 'download') === '1' || !safeInlineMime;

      res.setHeader('Content-Type', contentType);
      res.setHeader('Content-Length', String(buf.length));
      res.setHeader(
        'Content-Disposition',
        `${forceDownload ? 'attachment' : 'inline'}; filename="${filenameHint}"`
      );
      res.setHeader('Cache-Control', 'private, no-store');

      if (typeof res.send === 'function') {
        res.status(200).send(buf);
      } else {
        res.statusCode = 200;
        res.end(buf);
      }
      return;
    }

    // 9. GET /api/lms/assignments/:assignId/submission
    const assignSubMatch = /^assignments\/([^/]+)\/submission$/.exec(subRoute);
    if (method === 'GET' && assignSubMatch) {
      const session = readLmsSessionFromCookie(req, user.uid);
      const assignId = Number(String(assignSubMatch[1]).replace(/^sassign_/, '').trim());
      if (!Number.isFinite(assignId) || assignId <= 0) {
        return sendJson(res, 400, { error: 'ID tugas LMS tidak valid.' });
      }
      const submission = await getMoodleAssignmentSubmission(
        session.baseUrl,
        session.token,
        assignId,
        session.moodleUserId
      );
      return sendJson(res, 200, { submission });
    }

    // 10. POST /api/lms/assignments/:assignId/submit
    const assignSubmitMatch = /^assignments\/([^/]+)\/submit$/.exec(subRoute);
    if (method === 'POST' && assignSubmitMatch) {
      const session = readLmsSessionFromCookie(req, user.uid);
      const body = await readJsonBody(req);
      const assignId = Number(String(assignSubmitMatch[1]).replace(/^sassign_/, '').trim());
      if (!Number.isFinite(assignId) || assignId <= 0) {
        return sendJson(res, 400, { error: 'ID tugas LMS tidak valid.' });
      }
      let fileBuffer: Buffer | undefined;
      const trimmedFileName = typeof body.fileName === 'string' ? body.fileName.trim() : '';
      if (typeof body.fileBase64 === 'string' && trimmedFileName) {
        const cleanB64 = body.fileBase64.includes(',')
          ? body.fileBase64.split(',')[1] || ''
          : body.fileBase64;
        if (!cleanB64.trim()) {
          return sendJson(res, 400, { error: 'Berkas kosong (0 byte) tidak dapat diunggah.' });
        }
        fileBuffer = Buffer.from(cleanB64, 'base64');
        if (fileBuffer.length === 0) {
          return sendJson(res, 400, { error: 'Berkas kosong (0 byte) tidak dapat diunggah.' });
        }
        if (fileBuffer.length > 3.5 * 1024 * 1024) {
          return sendJson(res, 413, {
            error: 'Ukuran lampiran melebihi batas 3 MB untuk pengiriman langsung. Gunakan "Buka di LMS" untuk file lebih besar.',
          });
        }
      }
      const result = await submitMoodleAssignment({
        baseUrl: session.baseUrl,
        token: session.token,
        assignId,
        moodleUserId: session.moodleUserId,
        onlineText: typeof body.onlineText === 'string' ? body.onlineText : undefined,
        fileName: trimmedFileName || undefined,
        fileBuffer,
        fileMime: typeof body.fileMime === 'string' ? body.fileMime : undefined,
        finalize: Boolean(body.finalize),
      });
      return sendJson(res, 200, result);
    }

    // 11. GET /api/lms/attendance
    if (method === 'GET' && subRoute === 'attendance') {
      const session = readLmsSessionFromCookie(req, user.uid);
      const coursesRaw = await getMoodleUserCourses(
        session.baseUrl,
        session.token,
        session.moodleUserId
      );
      const data = await getMoodleAttendanceOverview(
        session.baseUrl,
        session.token,
        session.moodleUserId,
        coursesRaw
      );
      return sendJson(res, 200, data);
    }

    // 12. POST /api/lms/attendance/submit
    if (method === 'POST' && subRoute === 'attendance/submit') {
      const session = readLmsSessionFromCookie(req, user.uid);
      const body = await readJsonBody(req);
      const sessionId = Number(body.sessionId || 0);
      const statusId = Number(body.statusId || 0);
      if (!sessionId || !statusId) {
        return sendJson(res, 400, { error: 'Session ID dan status presensi wajib dipilih.' });
      }
      await submitMoodleAttendance({
        baseUrl: session.baseUrl,
        token: session.token,
        moodleUserId: session.moodleUserId,
        sessionId,
        statusId,
        password: typeof body.password === 'string' ? body.password.trim() : undefined,
      });
      return sendJson(res, 200, { ok: true, sessionId, statusId });
    }

    // 12b. POST /api/lms/attendance/auto-checkin
    if (method === 'POST' && subRoute === 'attendance/auto-checkin') {
      const session = readLmsSessionFromCookie(req, user.uid);
      const body = await readJsonBody(req);
      const coursesRaw = await getMoodleUserCourses(
        session.baseUrl,
        session.token,
        session.moodleUserId
      );
      const result = await autoCheckInMoodleAttendance({
        baseUrl: session.baseUrl,
        token: session.token,
        moodleUserId: session.moodleUserId,
        courses: coursesRaw,
        preferredAcronyms: Array.isArray(body.preferredAcronyms)
          ? body.preferredAcronyms.map(String)
          : undefined,
        qrOrPassword: typeof body.qrOrPassword === 'string' ? body.qrOrPassword : undefined,
        passwordMap:
          body.passwordMap && typeof body.passwordMap === 'object' ? body.passwordMap : undefined,
        coursePasswordMap:
          body.coursePasswordMap && typeof body.coursePasswordMap === 'object'
            ? body.coursePasswordMap
            : undefined,
        occByCourse:
          body.occByCourse && typeof body.occByCourse === 'object' ? body.occByCourse : undefined,
        onlyMyGroup: typeof body.onlyMyGroup === 'boolean' ? body.onlyMyGroup : true,
        sessionType:
          body.sessionType === 'lecture' || body.sessionType === 'tutorial'
            ? body.sessionType
            : 'all',
        courseIds: Array.isArray(body.courseIds)
          ? body.courseIds.map(Number).filter(Number.isFinite)
          : undefined,
      });
      return sendJson(res, 200, result);
    }

    // 12c. POST /api/lms/attendance/sync
    if (method === 'POST' && subRoute === 'attendance/sync') {
      const session = readLmsSessionFromCookie(req, user.uid);
      const coursesRaw = await getMoodleUserCourses(
        session.baseUrl,
        session.token,
        session.moodleUserId
      );
      const overview = await getMoodleAttendanceOverview(
        session.baseUrl,
        session.token,
        session.moodleUserId,
        coursesRaw
      );
      const trackerState = loadTrackerState();
      const nowIso = new Date().toISOString();
      for (const summary of overview.courseSummaries) {
        const courseSessions = overview.sessions.filter(
          (s) => s.courseId === summary.moodleCourseId && (s.statusAcronym || s.statusLabel)
        );
        const lectureSessions = courseSessions.filter((s) => s.sessionType === 'lecture');
        const tutorialSessions = courseSessions.filter((s) => s.sessionType === 'tutorial');
        const upsertedLecture = upsertTrackerCourse(trackerState, user.uid, {
          moodleCourseId: summary.moodleCourseId,
          courseCode: summary.shortname,
          courseName: summary.fullname || summary.shortname,
          sessionType: 'lecture',
          syncSource: summary.syncSource,
          apiRestricted: summary.apiRestricted,
          restrictionReason: summary.restrictionReason,
          presentCount: lectureSessions.length > 0 ? undefined : summary.present,
          lateCount: lectureSessions.length > 0 ? undefined : summary.late,
          excusedCount: lectureSessions.length > 0 ? undefined : summary.excused,
          absentCount: lectureSessions.length > 0 ? undefined : summary.absent,
          lastSyncedAt: nowIso,
        });
        for (const s of lectureSessions) {
          upsertTrackerRecord(trackerState, user.uid, {
            attendanceCourseId: upsertedLecture.id,
            courseCode: summary.shortname,
            sessionType: 'lecture',
            occ: s.groupName ?? null,
            sessionDate: s.sessionDate.slice(0, 10),
            status: classifyMoodleStatusAcronym(s.statusAcronym, s.statusLabel),
            note: s.description || s.activityName || 'Synced from SPeCTRUM',
            source: 'spectrum',
            moodleSessionId: s.sessionId,
          });
        }
        if (
          tutorialSessions.length > 0 ||
          overview.activities.some(
            (a) => a.courseId === summary.moodleCourseId && a.sessionType === 'tutorial'
          )
        ) {
          const firstTutOcc =
            tutorialSessions.find((s) => s.groupName)?.groupName ||
            overview.activities.find(
              (a) => a.courseId === summary.moodleCourseId && a.sessionType === 'tutorial'
            )?.groupName ||
            null;
          const upsertedTutorial = upsertTrackerCourse(trackerState, user.uid, {
            moodleCourseId: summary.moodleCourseId,
            courseCode: summary.shortname,
            courseName: summary.fullname || summary.shortname,
            sessionType: 'tutorial',
            occ: firstTutOcc,
            syncSource: summary.syncSource,
            apiRestricted: summary.apiRestricted,
            restrictionReason: summary.restrictionReason,
            lastSyncedAt: nowIso,
          });
          for (const s of tutorialSessions) {
            upsertTrackerRecord(trackerState, user.uid, {
              attendanceCourseId: upsertedTutorial.id,
              courseCode: summary.shortname,
              sessionType: 'tutorial',
              occ: s.groupName ?? firstTutOcc ?? null,
              sessionDate: s.sessionDate.slice(0, 10),
              status: classifyMoodleStatusAcronym(s.statusAcronym, s.statusLabel),
              note: s.description || s.activityName || 'Synced from SPeCTRUM',
              source: 'spectrum',
              moodleSessionId: s.sessionId,
            });
          }
        }
      }
      saveTrackerState(trackerState);
      return sendJson(res, 200, {
        ...overview,
        tracker: {
          courses: trackerState.courses.filter((c) => c.userId === user.uid),
          records: trackerState.records.filter((r) => r.userId === user.uid),
        },
        syncedAt: nowIso,
      });
    }

    // 12d. Attendance Tracker Manual CRUD
    if (method === 'GET' && subRoute === 'attendance/tracker') {
      const trackerState = loadTrackerState();
      return sendJson(res, 200, {
        courses: trackerState.courses.filter((c) => c.userId === user.uid),
        records: trackerState.records.filter((r) => r.userId === user.uid),
      });
    }

    if (method === 'POST' && subRoute === 'attendance/courses') {
      const parsed = parseWithSchema(AttendanceCourseUpsertSchema, await readJsonBody(req));
      const trackerState = loadTrackerState();
      const course = upsertTrackerCourse(trackerState, user.uid, parsed);
      saveTrackerState(trackerState);
      return sendJson(res, 201, { course });
    }

    const attCourseMatch = /^attendance\/courses\/([^/]+)$/.exec(subRoute);
    if (attCourseMatch) {
      const courseId = attCourseMatch[1];
      const trackerState = loadTrackerState();
      if (method === 'PATCH') {
        const parsed = parseWithSchema(AttendanceCourseUpsertSchema, await readJsonBody(req));
        const course = upsertTrackerCourse(trackerState, user.uid, { ...parsed, id: courseId });
        saveTrackerState(trackerState);
        return sendJson(res, 200, { course });
      }
      if (method === 'DELETE') {
        const idx = trackerState.courses.findIndex((c) => c.id === courseId && c.userId === user.uid);
        if (idx === -1) return sendJson(res, 404, { error: 'Kursus absensi tidak ditemukan.' });
        trackerState.courses.splice(idx, 1);
        trackerState.records = trackerState.records.filter((r) => r.attendanceCourseId !== courseId);
        saveTrackerState(trackerState);
        return sendJson(res, 200, { deleted: true });
      }
    }

    if (method === 'POST' && subRoute === 'attendance/records') {
      const parsed = parseWithSchema(AttendanceRecordCreateSchema, await readJsonBody(req));
      const trackerState = loadTrackerState();
      const result = upsertTrackerRecord(trackerState, user.uid, parsed);
      saveTrackerState(trackerState);
      return sendJson(res, 201, result);
    }

    const recordMatch = /^attendance\/records\/([^/]+)$/.exec(subRoute);
    if (recordMatch) {
      const recordId = recordMatch[1];
      const trackerState = loadTrackerState();
      const rec = trackerState.records.find((r) => r.id === recordId && r.userId === user.uid);
      if (!rec) return sendJson(res, 404, { error: 'Log sesi kehadiran tidak ditemukan.' });
      if (method === 'PATCH') {
        const parsed = parseWithSchema(AttendanceRecordUpdateSchema, await readJsonBody(req));
        if (parsed.status) rec.status = parsed.status;
        if (parsed.sessionDate) rec.sessionDate = parsed.sessionDate;
        if (parsed.note !== undefined) rec.note = parsed.note;
        if (parsed.occ !== undefined) rec.occ = parsed.occ;
        rec.updatedAt = new Date().toISOString();
        const course = recalcCourse(trackerState, rec.attendanceCourseId);
        saveTrackerState(trackerState);
        return sendJson(res, 200, { record: rec, course });
      }
      if (method === 'DELETE') {
        trackerState.records = trackerState.records.filter((r) => r.id !== recordId);
        const remaining = trackerState.records.filter(
          (r) => r.attendanceCourseId === rec.attendanceCourseId
        );
        const course = trackerState.courses.find((c) => c.id === rec.attendanceCourseId) || null;
        if (course && remaining.length === 0) {
          course.presentCount = 0;
          course.lateCount = 0;
          course.excusedCount = 0;
          course.absentCount = 0;
          course.updatedAt = new Date().toISOString();
        } else if (course) {
          recalcCourse(trackerState, course.id);
        }
        saveTrackerState(trackerState);
        return sendJson(res, 200, { deleted: true, course });
      }
    }

    // 12e. Attendance Schedules + Schedule-Gated Check-In
    if (method === 'GET' && subRoute === 'attendance/schedules') {
      const trackerState = loadTrackerState();
      return sendJson(res, 200, {
        schedules: trackerState.schedules.filter((s) => s.userId === user.uid),
      });
    }

    if (method === 'POST' && subRoute === 'attendance/schedules') {
      const parsed = parseWithSchema(AttendanceScheduleUpsertSchema, await readJsonBody(req));
      const trackerState = loadTrackerState();
      const schedule = upsertTrackerSchedule(trackerState, user.uid, parsed);
      saveTrackerState(trackerState);
      return sendJson(res, 201, { schedule });
    }

    const attSchedMatch = /^attendance\/schedules\/([^/]+)$/.exec(subRoute);
    if (attSchedMatch) {
      const schedId = attSchedMatch[1];
      const trackerState = loadTrackerState();
      if (method === 'PATCH') {
        const parsed = parseWithSchema(AttendanceScheduleUpsertSchema, await readJsonBody(req));
        const schedule = upsertTrackerSchedule(trackerState, user.uid, { ...parsed, id: schedId });
        saveTrackerState(trackerState);
        return sendJson(res, 200, { schedule });
      }
      if (method === 'DELETE') {
        const before = trackerState.schedules.length;
        trackerState.schedules = trackerState.schedules.filter(
          (s) => !(s.id === schedId && s.userId === user.uid)
        );
        if (trackerState.schedules.length === before) {
          return sendJson(res, 404, { error: 'Jadwal kelas berulang tidak ditemukan.' });
        }
        saveTrackerState(trackerState);
        return sendJson(res, 200, { deleted: true });
      }
    }

    if (method === 'POST' && subRoute === 'attendance/check-in') {
      const parsed = parseWithSchema(ScheduleGatedCheckInSchema, await readJsonBody(req));
      const trackerState = loadTrackerState();
      const matchedSchedule = parsed.scheduleId
        ? trackerState.schedules.find((s) => s.id === parsed.scheduleId && s.userId === user.uid)
        : undefined;
      const targetCourse = parsed.attendanceCourseId
        ? trackerState.courses.find(
            (c) => c.id === parsed.attendanceCourseId && c.userId === user.uid
          )
        : matchedSchedule?.attendanceCourseId
          ? trackerState.courses.find(
              (c) => c.id === matchedSchedule.attendanceCourseId && c.userId === user.uid
            )
          : undefined;

      const startTime = parsed.startTime ?? matchedSchedule?.startTime ?? null;
      const endTime = parsed.endTime ?? matchedSchedule?.endTime ?? null;
      const timezone = parsed.timezone ?? matchedSchedule?.timezone ?? 'Asia/Kuala_Lumpur';
      const windowEval = evaluateSessionWindow({
        sessionDate: parsed.sessionDate,
        startTime,
        endTime,
        durationMinutes: parsed.durationMinutes,
        allowEarlyMinutes: parsed.allowEarlyMinutes ?? matchedSchedule?.allowEarlyMinutes ?? 0,
        lateAfterMinutes:
          parsed.lateAfterMinutes !== undefined
            ? parsed.lateAfterMinutes
            : (matchedSchedule?.lateAfterMinutes ?? 15),
        timezone,
      });

      const manualAllowed =
        Boolean(parsed.allowManualOverride) ||
        Boolean(matchedSchedule?.manualOverrideAllowed) ||
        targetCourse?.syncSource === 'manual';

      if (windowEval.state === 'upcoming') {
        return sendJson(res, 400, {
          error: `Jendela presensi belum dibuka. Akan dibuka pada ${windowEval.opensAtLabel} (${windowEval.timezone}).`,
        });
      }
      if (windowEval.state === 'closed' && !manualAllowed) {
        return sendJson(res, 400, {
          error: `Jendela presensi sudah ditutup pada ${windowEval.closesAtLabel}.`,
        });
      }

      let effectiveStatus = parsed.status;
      if (effectiveStatus === 'present' && windowEval.isLateWindow) {
        effectiveStatus = 'late';
      }

      let moodleSynced = false;
      let apiRestrictedNotice: string | null = null;
      if (parsed.moodleSessionId && parsed.moodleStatusId) {
        const session = readLmsSessionFromCookie(req, user.uid);
        try {
          await submitMoodleAttendance({
            baseUrl: session.baseUrl,
            token: session.token,
            moodleUserId: session.moodleUserId,
            sessionId: parsed.moodleSessionId,
            statusId: parsed.moodleStatusId,
            password: parsed.password,
          });
          moodleSynced = true;
        } catch (err: any) {
          if (err instanceof MoodleTokenExpiredError) throw err;
          const code = String(err?.errorcode || '').toLowerCase();
          if (code === 'accessexception' || code === 'nopermission') {
            apiRestrictedNotice = String(err?.message || '');
          } else {
            throw err;
          }
        }
      }

      const courseCode =
        parsed.courseCode?.trim() ||
        matchedSchedule?.courseCode ||
        targetCourse?.courseCode ||
        'COURSE';
      const courseName =
        parsed.courseName?.trim() ||
        matchedSchedule?.courseName ||
        targetCourse?.courseName ||
        courseCode;
      const ensuredCourse =
        targetCourse ||
        upsertTrackerCourse(trackerState, user.uid, {
          moodleCourseId: parsed.moodleCourseId ?? matchedSchedule?.moodleCourseId ?? null,
          courseCode,
          courseName,
          sessionType: parsed.sessionType || matchedSchedule?.sessionType || 'lecture',
          occ: parsed.occ !== undefined ? parsed.occ : (matchedSchedule?.occ ?? null),
          syncSource: moodleSynced ? 'spectrum' : 'manual',
          apiRestricted: Boolean(apiRestrictedNotice),
          restrictionReason: apiRestrictedNotice,
        });

      const saved = upsertTrackerRecord(trackerState, user.uid, {
        attendanceCourseId: ensuredCourse.id,
        courseCode: ensuredCourse.courseCode,
        sessionType: parsed.sessionType || matchedSchedule?.sessionType || ensuredCourse.sessionType,
        occ: parsed.occ !== undefined ? parsed.occ : (matchedSchedule?.occ ?? ensuredCourse.occ),
        sessionDate: parsed.sessionDate.slice(0, 10),
        startTime,
        endTime,
        timezone,
        scheduleId: parsed.scheduleId ?? null,
        status: effectiveStatus,
        note: parsed.note?.trim() || 'Check-in terjadwal',
        source: moodleSynced ? 'spectrum' : 'manual',
        moodleSessionId: parsed.moodleSessionId ?? null,
      });
      saveTrackerState(trackerState);
      return sendJson(res, 200, {
        record: saved.record,
        course: saved.course,
        window: windowEval,
        reward: null,
        moodleSynced,
        apiRestrictedNotice,
      });
    }

    // 13. GET /api/lms/academic-overview
    if (method === 'GET' && subRoute === 'academic-overview') {
      const session = readLmsSessionFromCookie(req, user.uid);
      const coursesRaw = await getMoodleUserCourses(
        session.baseUrl,
        session.token,
        session.moodleUserId
      );
      const courseIds = coursesRaw.map((c) => c.moodleCourseId);
      const [grades, quizzes, forumsRaw] = await Promise.all([
        getMoodleGradesOverview(session.baseUrl, session.token, session.moodleUserId, coursesRaw),
        getMoodleQuizzesOverview(session.baseUrl, session.token, coursesRaw, session.moodleUserId),
        courseIds.length > 0
          ? callMoodleRest<any[]>(session.baseUrl, session.token, 'mod_forum_get_forums_by_courses', {
              courseids: courseIds,
            }).catch(() => [])
          : Promise.resolve([]),
      ]);
      const forums = Array.isArray(forumsRaw)
        ? forumsRaw.map((f) => ({
            id: Number(f.id),
            courseId: Number(f.course),
            name: String(f.name || 'Forum'),
            type: String(f.type || 'general'),
          }))
        : [];
      return sendJson(res, 200, { grades, quizzes, forums });
    }

    // 13b. GET /api/lms/calendar
    if (method === 'GET' && subRoute === 'calendar') {
      const session = readLmsSessionFromCookie(req, user.uid);
      const coursesRaw = await getMoodleUserCourses(
        session.baseUrl,
        session.token,
        session.moodleUserId
      );
      const events = await getMoodleCalendarEvents(session.baseUrl, session.token, coursesRaw);
      return sendJson(res, 200, { events });
    }

    // 13c. GET /api/lms/groups
    if (method === 'GET' && subRoute === 'groups') {
      const session = readLmsSessionFromCookie(req, user.uid);
      const coursesRaw = await getMoodleUserCourses(
        session.baseUrl,
        session.token,
        session.moodleUserId
      );
      const groups = await getMoodleCourseGroupsWithMembers(
        session.baseUrl,
        session.token,
        session.moodleUserId,
        coursesRaw
      );
      return sendJson(res, 200, { groups });
    }

    // 13d. GET /api/lms/notifications & POST /api/lms/notifications/read
    if (method === 'GET' && subRoute === 'notifications') {
      const session = readLmsSessionFromCookie(req, user.uid);
      const notifications = await getMoodleNotifications(
        session.baseUrl,
        session.token,
        session.moodleUserId
      );
      const trackerState = loadTrackerState();
      const readSet = new Set(trackerState.readNotificationIds);
      for (const n of notifications) {
        if (readSet.has(n.id)) n.isRead = true;
      }
      return sendJson(res, 200, {
        notifications,
        unreadCount: notifications.filter((n) => !n.isRead).length,
      });
    }

    if (method === 'POST' && subRoute === 'notifications/read') {
      const session = readLmsSessionFromCookie(req, user.uid);
      const parsed = parseWithSchema(NotificationReadSchema, await readJsonBody(req));
      const result = await markMoodleNotificationRead(
        session.baseUrl,
        session.token,
        parsed.notificationId
      );
      const trackerState = loadTrackerState();
      if (!trackerState.readNotificationIds.includes(parsed.notificationId)) {
        trackerState.readNotificationIds.push(parsed.notificationId);
        saveTrackerState(trackerState);
      }
      return sendJson(res, 200, result);
    }

    // 14. GET /api/lms/forums/:discussionId/posts
    const forumPostsMatch = /^forums\/([^/]+)\/posts$/.exec(subRoute);
    if (method === 'GET' && forumPostsMatch) {
      const session = readLmsSessionFromCookie(req, user.uid);
      const discussionId = Number(forumPostsMatch[1]);
      if (!Number.isFinite(discussionId) || discussionId <= 0) {
        return sendJson(res, 400, { error: 'ID diskusi forum tidak valid.' });
      }
      const posts = await getMoodleForumPosts(session.baseUrl, session.token, discussionId);
      return sendJson(res, 200, { posts });
    }

    // 15. POST /api/lms/forums/reply
    if (method === 'POST' && subRoute === 'forums/reply') {
      const session = readLmsSessionFromCookie(req, user.uid);
      const body = await readJsonBody(req);
      const postId = Number(body.postId || 0);
      const message = typeof body.message === 'string' ? body.message.trim() : '';
      if (!postId || !message) {
        return sendJson(res, 400, { error: 'Isi pesan balasan wajib diisi.' });
      }
      const subject = (typeof body.subject === 'string' ? body.subject.trim() : '') || 'Re: Diskusi';
      const result = await replyMoodleForumPost(
        session.baseUrl,
        session.token,
        postId,
        subject,
        message
      );
      return sendJson(res, 200, result);
    }

    // 16. POST /api/lms/forums/create
    if (method === 'POST' && subRoute === 'forums/create') {
      const session = readLmsSessionFromCookie(req, user.uid);
      const body = await readJsonBody(req);
      const forumId = Number(body.forumId || 0);
      const subject = typeof body.subject === 'string' ? body.subject.trim() : '';
      const message = typeof body.message === 'string' ? body.message.trim() : '';
      if (!forumId || !subject || !message) {
        return sendJson(res, 400, { error: 'Forum, judul, dan isi diskusi wajib diisi.' });
      }
      const result = await createMoodleForumDiscussion(
        session.baseUrl,
        session.token,
        forumId,
        subject,
        message
      );
      return sendJson(res, 200, result);
    }

    // 17. DELETE /api/lms/connection (plus POST|DELETE /api/lms/disconnect alias)
    if (
      (method === 'DELETE' && subRoute === 'connection') ||
      ((method === 'POST' || method === 'DELETE') && subRoute === 'disconnect')
    ) {
      clearLmsCookie(req, res);
      return sendJson(res, 200, { disconnected: true, stateless: true });
    }

    return sendJson(res, 404, { error: `Endpoint LMS /api/lms/${subRoute} tidak ditemukan.` });
  } catch (err: any) {
    if (err instanceof MoodleTokenExpiredError) {
      return sendJson(res, 401, {
        error: err.message,
        expired: true,
        requestId,
      });
    }
    if (err instanceof MoodleApiError) {
      return sendJson(res, err.statusCode, {
        error: err.message,
        errorcode: err.errorcode,
        wsSupported: err.errorcode !== 'accessexception',
        requestId,
      });
    }
    sendSafeError(res, err, requestId);
  }
}
