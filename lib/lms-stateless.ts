import { decryptToken, encryptToken } from './crypto';
import {
  getMoodleAnnouncements,
  getMoodleAssignments,
  getMoodleCourseContents,
  getMoodleUserCourses,
  MoodleApiError,
  MoodleTokenExpiredError,
  NormalizedCourseSection,
  normalizeMoodleBaseUrl,
  validateMoodleToken,
} from './moodle';

export interface StatelessConnectionView {
  id: string;
  universityName: string;
  baseUrl: string;
  authType: 'standard' | 'sso';
  moodleUserId: number;
  moodleFullName: string;
  status: 'active' | 'expired';
  lastSyncedAt: string;
}

export interface StatelessCourseView {
  id: string;
  moodleCourseId: number;
  shortname: string;
  fullname: string;
  isHidden: boolean;
}

export interface StatelessAssignmentView {
  id: string;
  courseId: string;
  courseShortname: string;
  courseFullname: string;
  moodleAssignId: number;
  title: string;
  description: string;
  dueDate: string | null;
  courseUrl: string;
  isCompleted: boolean;
}

export interface StatelessAnnouncementView {
  id: string;
  courseId: string;
  courseShortname: string;
  courseFullname: string;
  moodleDiscussionId: number;
  title: string;
  message: string;
  author: string;
  postedAt: string;
}

export interface StatelessLmsState {
  connected: boolean;
  stateless: true;
  sessionToken?: string;
  connection: StatelessConnectionView | null;
  courses: StatelessCourseView[];
  assignments: StatelessAssignmentView[];
  announcements: StatelessAnnouncementView[];
}

interface EncryptedSessionPayload {
  v: 1;
  baseUrl: string;
  universityName: string;
  authType: 'standard' | 'sso';
  moodleUserId: number;
  moodleFullName: string;
  token: string;
}

export function encodeStatelessSession(payload: EncryptedSessionPayload): string {
  return encryptToken(JSON.stringify(payload));
}

export function decodeStatelessSession(sessionToken: string): EncryptedSessionPayload {
  if (!sessionToken || typeof sessionToken !== 'string') {
    throw new MoodleTokenExpiredError('Sesi LMS tidak ditemukan. Silakan hubungkan ulang LMS.');
  }

  let raw: string;
  try {
    raw = decryptToken(sessionToken.trim());
  } catch {
    throw new MoodleTokenExpiredError('Sesi LMS kedaluwarsa atau tidak valid. Silakan hubungkan ulang.');
  }

  let parsed: any;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new MoodleTokenExpiredError('Format sesi LMS tidak valid. Silakan hubungkan ulang.');
  }

  if (
    !parsed ||
    parsed.v !== 1 ||
    typeof parsed.baseUrl !== 'string' ||
    typeof parsed.token !== 'string' ||
    typeof parsed.moodleUserId !== 'number'
  ) {
    throw new MoodleTokenExpiredError('Data sesi LMS tidak lengkap. Silakan hubungkan ulang.');
  }

  return parsed as EncryptedSessionPayload;
}

async function fetchAndBuildStatelessState(
  session: EncryptedSessionPayload,
  sessionToken: string,
  options?: { completedAssignIds?: number[]; hiddenCourseIds?: number[] }
): Promise<StatelessLmsState> {
  const coursesRaw = await getMoodleUserCourses(
    session.baseUrl,
    session.token,
    session.moodleUserId
  );
  const courseIds = coursesRaw.map((c) => c.moodleCourseId);

  const [assignmentsRaw, announcementsRaw] = await Promise.all([
    getMoodleAssignments(session.baseUrl, session.token, courseIds),
    getMoodleAnnouncements(session.baseUrl, session.token, courseIds),
  ]);

  const hiddenSet = new Set(
    Array.isArray(options?.hiddenCourseIds) ? options!.hiddenCourseIds.map(Number) : []
  );
  const completedSet = new Set(
    Array.isArray(options?.completedAssignIds) ? options!.completedAssignIds.map(Number) : []
  );

  const courseByMoodleId = new Map<
    number,
    { id: string; shortname: string; fullname: string }
  >();

  const courses: StatelessCourseView[] = coursesRaw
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

  const assignments: StatelessAssignmentView[] = assignmentsRaw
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
        isCompleted: completedSet.has(a.moodleAssignId),
      };
    })
    .filter((item): item is StatelessAssignmentView => item !== null)
    .sort((a, b) => {
      if (!a.dueDate && !b.dueDate) return a.title.localeCompare(b.title);
      if (!a.dueDate) return 1;
      if (!b.dueDate) return -1;
      return a.dueDate.localeCompare(b.dueDate) || a.title.localeCompare(b.title);
    });

  const announcements: StatelessAnnouncementView[] = announcementsRaw
    .map((n) => {
      const c = courseByMoodleId.get(n.moodleCourseId);
      if (!c) return null;
      return {
        id: `sann_${n.moodleDiscussionId}`,
        courseId: c.id,
        courseShortname: c.shortname,
        courseFullname: c.fullname,
        moodleDiscussionId: n.moodleDiscussionId,
        title: n.title,
        message: n.message || '',
        author: n.author || 'Dosen',
        postedAt: n.postedAt,
      };
    })
    .filter((item): item is StatelessAnnouncementView => item !== null)
    .sort((a, b) => b.postedAt.localeCompare(a.postedAt));

  return {
    connected: true,
    stateless: true,
    sessionToken,
    connection: {
      id: `lms_stateless_${session.moodleUserId}`,
      universityName: session.universityName,
      baseUrl: session.baseUrl,
      authType: session.authType,
      moodleUserId: session.moodleUserId,
      moodleFullName: session.moodleFullName,
      status: 'active',
      lastSyncedAt: new Date().toISOString(),
    },
    courses,
    assignments,
    announcements,
  };
}

export async function connectAndSyncStatelessMoodle(input: {
  baseUrl: string;
  universityName?: string;
  authType: 'standard' | 'sso';
  token: string;
}): Promise<StatelessLmsState> {
  const normalizedUrl = normalizeMoodleBaseUrl(input.baseUrl);
  const rawToken = input.token.trim();
  if (!rawToken) {
    throw new MoodleApiError('Token Moodle tidak boleh kosong.', { statusCode: 400 });
  }

  const { siteInfo, cleanToken } = await validateMoodleToken(normalizedUrl, rawToken);
  const universityName =
    input.universityName?.trim() || siteInfo.sitename || new URL(normalizedUrl).hostname;
  const moodleFullName = siteInfo.fullname || siteInfo.username || 'Mahasiswa';

  const payload: EncryptedSessionPayload = {
    v: 1,
    baseUrl: normalizedUrl,
    universityName,
    authType: input.authType,
    moodleUserId: siteInfo.userid,
    moodleFullName,
    token: cleanToken,
  };

  const sessionToken = encodeStatelessSession(payload);
  return await fetchAndBuildStatelessState(payload, sessionToken);
}

export async function syncStatelessMoodleSession(
  sessionToken: string,
  options?: { completedAssignIds?: number[]; hiddenCourseIds?: number[] }
): Promise<StatelessLmsState> {
  const session = decodeStatelessSession(sessionToken);
  return await fetchAndBuildStatelessState(session, sessionToken, options);
}

export async function getStatelessCourseContents(
  sessionToken: string,
  courseIdParam: string
): Promise<NormalizedCourseSection[]> {
  const session = decodeStatelessSession(sessionToken);
  const numericStr = String(courseIdParam || '').replace(/^scourse_/, '').trim();
  const moodleCourseId = Number(numericStr);
  if (!Number.isFinite(moodleCourseId) || moodleCourseId <= 0) {
    throw new MoodleApiError('ID mata kuliah LMS tidak valid.', { statusCode: 400 });
  }
  return await getMoodleCourseContents(session.baseUrl, session.token, moodleCourseId);
}

export function resolveStatelessFileUrl(
  sessionToken: string,
  rawFileUrl: string
): { authenticatedUrl: string; filenameHint: string } {
  const session = decodeStatelessSession(sessionToken);

  let parsedFile: URL;
  let parsedBase: URL;
  try {
    parsedFile = new URL(rawFileUrl);
    parsedBase = new URL(session.baseUrl);
  } catch {
    throw new MoodleApiError('URL berkas LMS tidak valid.', { statusCode: 400 });
  }

  if (parsedFile.origin !== parsedBase.origin) {
    throw new MoodleApiError('URL berkas tidak berasal dari domain LMS yang terhubung.', {
      statusCode: 403,
    });
  }

  parsedFile.searchParams.set('token', session.token);
  const pathParts = parsedFile.pathname.split('/').filter(Boolean);
  const filenameHint = decodeURIComponent(pathParts[pathParts.length - 1] || 'materi-lms');

  return {
    authenticatedUrl: parsedFile.toString(),
    filenameHint,
  };
}
