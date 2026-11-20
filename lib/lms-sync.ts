import { db, createId } from '../server/db';
import { encryptToken, decryptToken } from './crypto';
import {
  autoCheckInMoodleAttendance,
  createMoodleForumDiscussion,
  fetchStandardMoodleToken,
  getMoodleAnnouncements,
  getMoodleAssignments,
  getMoodleAssignmentSubmission,
  getMoodleAttendanceOverview,
  getMoodleCourseContents,
  getMoodleCourseForums,
  getMoodleForumPosts,
  getMoodleGradesOverview,
  getMoodleQuizzesOverview,
  getMoodleUserCourses,
  MoodleTokenExpiredError,
  NormalizedAssignmentSubmission,
  NormalizedCourseSection,
  normalizeMoodleBaseUrl,
  replyMoodleForumPost,
  submitMoodleAssignment,
  submitMoodleAttendance,
  validateMoodleToken,
} from './moodle';

export interface LmsConnectionView {
  id: string;
  universityName: string;
  baseUrl: string;
  authType: 'standard' | 'sso';
  moodleUserId: number;
  moodleFullName: string;
  status: 'active' | 'expired';
  lastSyncedAt: string;
}

export interface SyncedCourseView {
  id: string;
  moodleCourseId: number;
  shortname: string;
  fullname: string;
  isHidden: boolean;
}

export interface SyncedAssignmentView {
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
  submissionStatus?: string;
  gradingStatus?: string;
}

export interface SyncedAnnouncementView {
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

export interface LmsDashboardState {
  connected: boolean;
  sessionToken?: string;
  connection: LmsConnectionView | null;
  courses: SyncedCourseView[];
  assignments: SyncedAssignmentView[];
  announcements: SyncedAnnouncementView[];
}

interface StoredAutoCreds {
  username: string;
  password: string;
}

interface StoredTokenEnvelope {
  v: 2;
  token: string;
  autoCreds?: StoredAutoCreds;
}

interface EncryptedRestorePayload {
  v: 1;
  baseUrl: string;
  universityName: string;
  authType: 'standard' | 'sso';
  moodleUserId: number;
  moodleFullName: string;
  token: string;
  autoCreds?: StoredAutoCreds;
}

interface RawConnectionRow {
  id: string;
  user_id: string;
  university_name: string;
  base_url: string;
  auth_type: 'standard' | 'sso';
  encrypted_token: string;
  moodle_user_id: number;
  moodle_full_name: string;
  status: 'active' | 'expired';
  last_synced_at: string;
  created_at: string;
  updated_at: string;
}

function packEncryptedSecret(token: string, autoCreds?: StoredAutoCreds): string {
  if (autoCreds && autoCreds.username && autoCreds.password) {
    const envelope: StoredTokenEnvelope = { v: 2, token, autoCreds };
    return encryptToken(JSON.stringify(envelope));
  }
  return encryptToken(token);
}

function unpackEncryptedSecret(ciphertext: string): { token: string; autoCreds?: StoredAutoCreds } {
  const plain = decryptToken(ciphertext);
  if (plain.startsWith('{')) {
    try {
      const parsed = JSON.parse(plain) as Partial<StoredTokenEnvelope>;
      if (parsed?.v === 2 && typeof parsed.token === 'string' && parsed.token) {
        return {
          token: parsed.token,
          autoCreds:
            parsed.autoCreds?.username && parsed.autoCreds?.password
              ? parsed.autoCreds
              : undefined,
        };
      }
    } catch {
      // treat as raw token string
    }
  }
  return { token: plain };
}

function buildPortableSessionToken(conn: RawConnectionRow): string | undefined {
  try {
    const { token, autoCreds } = unpackEncryptedSecret(conn.encrypted_token);
    const payload: EncryptedRestorePayload = {
      v: 1,
      baseUrl: conn.base_url,
      universityName: conn.university_name,
      authType: conn.auth_type,
      moodleUserId: Number(conn.moodle_user_id),
      moodleFullName: conn.moodle_full_name || 'Mahasiswa',
      token,
      ...(autoCreds ? { autoCreds } : {}),
    };
    return encryptToken(JSON.stringify(payload));
  } catch {
    return undefined;
  }
}

function getRawConnection(userId: string): RawConnectionRow | undefined {
  return db
    .prepare('SELECT * FROM lms_connections WHERE user_id = ? LIMIT 1')
    .get(userId) as RawConnectionRow | undefined;
}

function markConnectionExpired(connectionId: string) {
  db.prepare(`UPDATE lms_connections SET status = 'expired', updated_at = ? WHERE id = ?`).run(
    new Date().toISOString(),
    connectionId
  );
}

async function runWithConnectionToken<T>(
  conn: RawConnectionRow,
  fn: (token: string) => Promise<T>
): Promise<T> {
  let secret: { token: string; autoCreds?: StoredAutoCreds };
  try {
    secret = unpackEncryptedSecret(conn.encrypted_token);
  } catch {
    markConnectionExpired(conn.id);
    throw new MoodleTokenExpiredError(
      'Token tersimpan tidak dapat didekripsi. Silakan hubungkan ulang LMS.'
    );
  }

  try {
    return await fn(secret.token);
  } catch (err) {
    if (err instanceof MoodleTokenExpiredError) {
      if (secret.autoCreds?.username && secret.autoCreds?.password) {
        try {
          const freshToken = await fetchStandardMoodleToken(
            conn.base_url,
            secret.autoCreds.username,
            secret.autoCreds.password
          );
          const { cleanToken } = await validateMoodleToken(conn.base_url, freshToken);
          const nextEncrypted = packEncryptedSecret(cleanToken, secret.autoCreds);
          db.prepare(
            `UPDATE lms_connections SET encrypted_token = ?, status = 'active', updated_at = ? WHERE id = ?`
          ).run(nextEncrypted, new Date().toISOString(), conn.id);
          conn.encrypted_token = nextEncrypted;
          conn.status = 'active';
          return await fn(cleanToken);
        } catch {
          // Fall through and mark expired
        }
      }
      markConnectionExpired(conn.id);
    }
    throw err;
  }
}

export function getLmsStateForUser(userId: string): LmsDashboardState {
  const conn = getRawConnection(userId);
  if (!conn) {
    return {
      connected: false,
      connection: null,
      courses: [],
      assignments: [],
      announcements: [],
    };
  }

  const courses = db
    .prepare(
      `SELECT id, moodle_course_id as moodleCourseId, shortname, fullname, is_hidden as isHidden
       FROM lms_courses
       WHERE connection_id = ?
       ORDER BY shortname ASC, fullname ASC`
    )
    .all(conn.id)
    .map((c: any) => ({
      id: c.id,
      moodleCourseId: Number(c.moodleCourseId),
      shortname: c.shortname,
      fullname: c.fullname,
      isHidden: Boolean(c.isHidden),
    }));

  const assignments = db
    .prepare(
      `SELECT a.id, a.course_id as courseId, c.shortname as courseShortname, c.fullname as courseFullname,
              a.moodle_assign_id as moodleAssignId, a.title, a.description,
              a.due_date as dueDate, a.course_url as courseUrl, a.is_completed as isCompleted,
              a.submission_status as submissionStatus, a.grading_status as gradingStatus
       FROM lms_assignments a
       INNER JOIN lms_courses c ON c.id = a.course_id
       WHERE c.connection_id = ?
       ORDER BY CASE WHEN a.due_date IS NULL THEN 1 ELSE 0 END ASC, a.due_date ASC, a.title ASC`
    )
    .all(conn.id)
    .map((a: any) => {
      const subStatus = String(a.submissionStatus || 'new');
      const gradStatus = String(a.gradingStatus || 'notgraded');
      const moodleDone = subStatus === 'submitted' || subStatus === 'graded' || gradStatus === 'graded';
      return {
        id: a.id,
        courseId: a.courseId,
        courseShortname: a.courseShortname,
        courseFullname: a.courseFullname,
        moodleAssignId: Number(a.moodleAssignId),
        title: a.title,
        description: a.description || '',
        dueDate: a.dueDate || null,
        courseUrl: a.courseUrl,
        isCompleted: Boolean(a.isCompleted || moodleDone),
        submissionStatus: subStatus,
        gradingStatus: gradStatus,
      };
    });

  const announcements = db
    .prepare(
      `SELECT n.id, n.course_id as courseId, c.shortname as courseShortname, c.fullname as courseFullname,
              n.moodle_discussion_id as moodleDiscussionId, n.title, n.message, n.author, n.posted_at as postedAt
       FROM lms_announcements n
       INNER JOIN lms_courses c ON c.id = n.course_id
       WHERE c.connection_id = ?
       ORDER BY n.posted_at DESC`
    )
    .all(conn.id)
    .map((n: any) => ({
      id: n.id,
      courseId: n.courseId,
      courseShortname: n.courseShortname,
      courseFullname: n.courseFullname,
      moodleDiscussionId: Number(n.moodleDiscussionId),
      title: n.title,
      message: n.message || '',
      author: n.author || 'Dosen',
      postedAt: n.postedAt,
    }));

  return {
    connected: true,
    sessionToken: buildPortableSessionToken(conn),
    connection: {
      id: conn.id,
      universityName: conn.university_name,
      baseUrl: conn.base_url,
      authType: conn.auth_type,
      moodleUserId: Number(conn.moodle_user_id),
      moodleFullName: conn.moodle_full_name || 'Mahasiswa',
      status: conn.status,
      lastSyncedAt: conn.last_synced_at,
    },
    courses,
    assignments,
    announcements,
  };
}

export async function saveAndSyncLmsConnection(input: {
  userId: string;
  baseUrl: string;
  universityName?: string;
  authType: 'standard' | 'sso';
  token: string;
  autoCreds?: StoredAutoCreds;
}): Promise<LmsDashboardState> {
  const normalizedUrl = normalizeMoodleBaseUrl(input.baseUrl);
  const rawToken = input.token.trim();
  if (!rawToken) {
    throw new Error('Token Moodle tidak boleh kosong.');
  }

  // Validate token via core_webservice_get_site_info before storing (also decodes moodlemobile://token=...)
  const { siteInfo, cleanToken } = await validateMoodleToken(normalizedUrl, rawToken);
  const encryptedToken = packEncryptedSecret(cleanToken, input.autoCreds);
  const universityName =
    input.universityName?.trim() || siteInfo.sitename || new URL(normalizedUrl).hostname;
  const moodleFullName = siteInfo.fullname || siteInfo.username || 'Mahasiswa';
  const now = new Date().toISOString();

  const existing = getRawConnection(input.userId);
  if (existing) {
    const baseChanged = existing.base_url !== normalizedUrl;
    if (baseChanged) {
      db.prepare('DELETE FROM lms_courses WHERE connection_id = ?').run(existing.id);
    }
    db.prepare(
      `UPDATE lms_connections
       SET university_name = ?, base_url = ?, auth_type = ?, encrypted_token = ?,
           moodle_user_id = ?, moodle_full_name = ?, status = 'active', updated_at = ?
       WHERE id = ?`
    ).run(
      universityName,
      normalizedUrl,
      input.authType,
      encryptedToken,
      siteInfo.userid,
      moodleFullName,
      now,
      existing.id
    );
  } else {
    db.prepare(
      `INSERT INTO lms_connections (
        id, user_id, university_name, base_url, auth_type, encrypted_token,
        moodle_user_id, moodle_full_name, status, last_synced_at, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?, ?)`
    ).run(
      createId('lms'),
      input.userId,
      universityName,
      normalizedUrl,
      input.authType,
      encryptedToken,
      siteInfo.userid,
      moodleFullName,
      now,
      now,
      now
    );
  }

  return await syncLmsForUser(input.userId);
}

export async function restoreLmsConnectionFromToken(
  userId: string,
  sessionToken: string
): Promise<LmsDashboardState> {
  if (!sessionToken || typeof sessionToken !== 'string') {
    throw new MoodleTokenExpiredError('Token sesi LMS tidak ditemukan.');
  }
  let parsed: EncryptedRestorePayload;
  try {
    parsed = JSON.parse(decryptToken(sessionToken.trim())) as EncryptedRestorePayload;
  } catch {
    throw new MoodleTokenExpiredError('Token sesi LMS tidak valid atau kedaluwarsa.');
  }
  if (
    !parsed ||
    parsed.v !== 1 ||
    typeof parsed.baseUrl !== 'string' ||
    typeof parsed.token !== 'string' ||
    typeof parsed.moodleUserId !== 'number'
  ) {
    throw new MoodleTokenExpiredError('Data sesi LMS tidak lengkap.');
  }

  const normalizedUrl = normalizeMoodleBaseUrl(parsed.baseUrl);
  const now = new Date().toISOString();
  const encryptedSecret = packEncryptedSecret(parsed.token, parsed.autoCreds);
  const existing = getRawConnection(userId);

  if (existing) {
    db.prepare(
      `UPDATE lms_connections
       SET university_name = ?, base_url = ?, auth_type = ?, encrypted_token = ?,
           moodle_user_id = ?, moodle_full_name = ?, status = 'active', updated_at = ?
       WHERE id = ?`
    ).run(
      parsed.universityName || existing.university_name,
      normalizedUrl,
      parsed.authType || 'sso',
      encryptedSecret,
      parsed.moodleUserId,
      parsed.moodleFullName || existing.moodle_full_name,
      now,
      existing.id
    );
  } else {
    db.prepare(
      `INSERT INTO lms_connections (
        id, user_id, university_name, base_url, auth_type, encrypted_token,
        moodle_user_id, moodle_full_name, status, last_synced_at, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?, ?)`
    ).run(
      createId('lms'),
      userId,
      parsed.universityName || new URL(normalizedUrl).hostname,
      normalizedUrl,
      parsed.authType || 'sso',
      encryptedSecret,
      parsed.moodleUserId,
      parsed.moodleFullName || 'Mahasiswa',
      now,
      now,
      now
    );
  }

  try {
    return await syncLmsForUser(userId);
  } catch (err) {
    if (err instanceof MoodleTokenExpiredError) throw err;
    return getLmsStateForUser(userId);
  }
}

export async function syncLmsForUser(userId: string): Promise<LmsDashboardState> {
  const conn = getRawConnection(userId);
  if (!conn) {
    throw new Error('Belum ada koneksi LMS kampus yang aktif.');
  }

  const { courses, assignments, announcements } = await runWithConnectionToken(
    conn,
    async (activeToken) => {
      const nextCourses = await getMoodleUserCourses(
        conn.base_url,
        activeToken,
        conn.moodle_user_id
      );
      const courseIds = nextCourses.map((c) => c.moodleCourseId);

      const [nextAssignments, nextAnnouncements] = await Promise.all([
        getMoodleAssignments(conn.base_url, activeToken, courseIds, conn.moodle_user_id),
        getMoodleAnnouncements(conn.base_url, activeToken, courseIds),
      ]);
      return {
        courses: nextCourses,
        assignments: nextAssignments,
        announcements: nextAnnouncements,
      };
    }
  );

  try {

    const now = new Date().toISOString();

    const tx = db.transaction(() => {
      // Preserve local course hidden state
      const existingCourses = db
        .prepare('SELECT id, moodle_course_id, is_hidden FROM lms_courses WHERE connection_id = ?')
        .all(conn.id) as Array<{ id: string; moodle_course_id: number; is_hidden: number }>;
      const courseMap = new Map<number, { id: string; isHidden: number }>(
        existingCourses.map((c) => [c.moodle_course_id, { id: c.id, isHidden: c.is_hidden }])
      );

      // Preserve local assignment completion state
      const existingAssignments = db
        .prepare(
          `SELECT a.moodle_assign_id, a.is_completed
           FROM lms_assignments a
           INNER JOIN lms_courses c ON c.id = a.course_id
           WHERE c.connection_id = ?`
        )
        .all(conn.id) as Array<{ moodle_assign_id: number; is_completed: number }>;
      const completionMap = new Map<number, number>(
        existingAssignments.map((a) => [a.moodle_assign_id, a.is_completed])
      );

      const syncedMoodleCourseIds = new Set<number>();
      const localCourseIdByMoodleId = new Map<number, string>();

      const insertCourse = db.prepare(
        `INSERT INTO lms_courses (id, connection_id, moodle_course_id, shortname, fullname, is_hidden)
         VALUES (?, ?, ?, ?, ?, ?)`
      );
      const updateCourse = db.prepare(
        `UPDATE lms_courses SET shortname = ?, fullname = ? WHERE id = ?`
      );

      for (const c of courses) {
        syncedMoodleCourseIds.add(c.moodleCourseId);
        const existingCourse = courseMap.get(c.moodleCourseId);
        if (existingCourse) {
          updateCourse.run(c.shortname, c.fullname, existingCourse.id);
          localCourseIdByMoodleId.set(c.moodleCourseId, existingCourse.id);
        } else {
          const newId = createId('lmscourse');
          insertCourse.run(newId, conn.id, c.moodleCourseId, c.shortname, c.fullname, 0);
          localCourseIdByMoodleId.set(c.moodleCourseId, newId);
        }
      }

      // Remove stale courses no longer returned
      for (const old of existingCourses) {
        if (!syncedMoodleCourseIds.has(old.moodle_course_id)) {
          db.prepare('DELETE FROM lms_courses WHERE id = ?').run(old.id);
        }
      }

      // Refresh assignments for active courses while keeping local isCompleted state
      db.prepare(
        `DELETE FROM lms_assignments WHERE course_id IN (SELECT id FROM lms_courses WHERE connection_id = ?)`
      ).run(conn.id);

      const insertAssign = db.prepare(
        `INSERT OR REPLACE INTO lms_assignments (id, course_id, moodle_assign_id, title, description, due_date, course_url, is_completed, submission_status, grading_status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );
      for (const a of assignments) {
        const localCourseId = localCourseIdByMoodleId.get(a.moodleCourseId);
        if (!localCourseId) continue;
        const wasDone = completionMap.get(a.moodleAssignId) ?? 0;
        const nextCompleted = wasDone || a.isSubmitted ? 1 : 0;
        insertAssign.run(
          createId('lmsassign'),
          localCourseId,
          a.moodleAssignId,
          a.title,
          a.description,
          a.dueDate,
          a.courseUrl,
          nextCompleted,
          a.submissionStatus || 'new',
          a.gradingStatus || 'notgraded'
        );
      }

      // Refresh announcements
      db.prepare(
        `DELETE FROM lms_announcements WHERE course_id IN (SELECT id FROM lms_courses WHERE connection_id = ?)`
      ).run(conn.id);

      const insertAnnouncement = db.prepare(
        `INSERT OR REPLACE INTO lms_announcements (id, course_id, moodle_discussion_id, title, message, author, posted_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      );
      for (const n of announcements) {
        const localCourseId = localCourseIdByMoodleId.get(n.moodleCourseId);
        if (!localCourseId) continue;
        insertAnnouncement.run(
          createId('lmsann'),
          localCourseId,
          n.moodleDiscussionId,
          n.title,
          n.message,
          n.author,
          n.postedAt
        );
      }

      db.prepare(
        `UPDATE lms_connections SET status = 'active', last_synced_at = ?, updated_at = ? WHERE id = ?`
      ).run(now, now, conn.id);
    });

    tx();
    return getLmsStateForUser(userId);
  } catch (err) {
    if (err instanceof MoodleTokenExpiredError) {
      markConnectionExpired(conn.id);
    }
    throw err;
  }
}

export function toggleLmsAssignmentCompletion(
  userId: string,
  assignmentId: string,
  isCompleted: boolean
) {
  const conn = getRawConnection(userId);
  if (!conn) {
    throw new Error('Koneksi LMS tidak ditemukan.');
  }
  const owned = db
    .prepare(
      `SELECT a.id FROM lms_assignments a
       INNER JOIN lms_courses c ON c.id = a.course_id
       WHERE a.id = ? AND c.connection_id = ?`
    )
    .get(assignmentId, conn.id) as { id: string } | undefined;

  if (!owned) {
    throw new Error('Tugas LMS tidak ditemukan.');
  }

  db.prepare('UPDATE lms_assignments SET is_completed = ? WHERE id = ?').run(
    isCompleted ? 1 : 0,
    assignmentId
  );
  return { id: assignmentId, isCompleted };
}

export function toggleLmsCourseVisibility(userId: string, courseId: string, isHidden: boolean) {
  const conn = getRawConnection(userId);
  if (!conn) {
    throw new Error('Koneksi LMS tidak ditemukan.');
  }
  const owned = db
    .prepare('SELECT id FROM lms_courses WHERE id = ? AND connection_id = ?')
    .get(courseId, conn.id) as { id: string } | undefined;
  if (!owned) {
    throw new Error('Mata kuliah LMS tidak ditemukan.');
  }
  db.prepare('UPDATE lms_courses SET is_hidden = ? WHERE id = ?').run(isHidden ? 1 : 0, courseId);
  return { id: courseId, isHidden };
}

export async function getLmsCourseContentsForUser(
  userId: string,
  localCourseId: string
): Promise<NormalizedCourseSection[]> {
  const conn = getRawConnection(userId);
  if (!conn) {
    throw new Error('Belum ada koneksi LMS aktif.');
  }

  const course = db
    .prepare('SELECT id, moodle_course_id FROM lms_courses WHERE id = ? AND connection_id = ?')
    .get(localCourseId, conn.id) as { id: string; moodle_course_id: number } | undefined;

  if (!course) {
    throw new Error('Mata kuliah tidak ditemukan.');
  }

  return await runWithConnectionToken(conn, (token) =>
    getMoodleCourseContents(conn.base_url, token, course.moodle_course_id)
  );
}

export function resolveAuthorizedLmsFileUrl(
  userId: string,
  rawFileUrl: string
): { authenticatedUrl: string; filenameHint: string } {
  const conn = getRawConnection(userId);
  if (!conn) {
    throw new Error('Belum ada koneksi LMS aktif.');
  }

  let parsedFile: URL;
  let parsedBase: URL;
  try {
    parsedFile = new URL(rawFileUrl);
    parsedBase = new URL(conn.base_url);
  } catch {
    throw new Error('URL berkas LMS tidak valid.');
  }

  if (parsedFile.origin !== parsedBase.origin) {
    throw new Error('URL berkas tidak berasal dari domain LMS yang terhubung.');
  }

  const { token } = unpackEncryptedSecret(conn.encrypted_token);
  parsedFile.searchParams.set('token', token);

  const pathParts = parsedFile.pathname.split('/').filter(Boolean);
  const filenameHint = decodeURIComponent(pathParts[pathParts.length - 1] || 'materi-lms');

  return {
    authenticatedUrl: parsedFile.toString(),
    filenameHint,
  };
}

export function disconnectLmsForUser(userId: string) {
  db.prepare('DELETE FROM lms_connections WHERE user_id = ?').run(userId);
  return { disconnected: true };
}

function getActiveDecryptedConnection(userId: string) {
  const conn = getRawConnection(userId);
  if (!conn) {
    throw new Error('Belum ada koneksi LMS kampus yang aktif.');
  }
  let token: string;
  try {
    token = unpackEncryptedSecret(conn.encrypted_token).token;
  } catch {
    markConnectionExpired(conn.id);
    throw new MoodleTokenExpiredError('Sesi LMS kedaluwarsa, silakan hubungkan ulang.');
  }
  const courses = db
    .prepare(
      `SELECT moodle_course_id as moodleCourseId, shortname, fullname
       FROM lms_courses
       WHERE connection_id = ?`
    )
    .all(conn.id)
    .map((c: any) => ({
      moodleCourseId: Number(c.moodleCourseId),
      shortname: String(c.shortname),
      fullname: String(c.fullname),
    }));
  return { conn, token, courses };
}

export async function getLmsAssignmentSubmissionForUser(
  userId: string,
  moodleAssignId: number
): Promise<NormalizedAssignmentSubmission> {
  const { conn } = getActiveDecryptedConnection(userId);
  return await runWithConnectionToken(conn, (token) =>
    getMoodleAssignmentSubmission(conn.base_url, token, moodleAssignId, conn.moodle_user_id)
  );
}

export async function submitLmsAssignmentForUser(
  userId: string,
  input: {
    moodleAssignId: number;
    onlineText?: string;
    fileName?: string;
    fileBuffer?: Buffer;
    fileMime?: string;
    finalize?: boolean;
  }
) {
  const { conn } = getActiveDecryptedConnection(userId);
  const result = await runWithConnectionToken(conn, (token) =>
    submitMoodleAssignment({
      baseUrl: conn.base_url,
      token,
      assignId: input.moodleAssignId,
      moodleUserId: conn.moodle_user_id,
      onlineText: input.onlineText,
      fileName: input.fileName,
      fileBuffer: input.fileBuffer,
      fileMime: input.fileMime,
      finalize: input.finalize,
    })
  );
  if (result.submitted) {
    const subStatus = result.submission?.status || (input.finalize ? 'submitted' : 'draft');
    const gradStatus = result.submission?.gradingStatus || 'notgraded';
    const isFinalDone =
      Boolean(input.finalize) || subStatus === 'submitted' || gradStatus === 'graded';
    db.prepare(
      `UPDATE lms_assignments
       SET submission_status = ?, grading_status = ?, is_completed = CASE WHEN ? = 1 THEN 1 ELSE is_completed END
       WHERE moodle_assign_id = ? AND course_id IN (SELECT id FROM lms_courses WHERE connection_id = ?)`
    ).run(subStatus, gradStatus, isFinalDone ? 1 : 0, input.moodleAssignId, conn.id);
  }
  return result;
}

export async function getLmsAttendanceForUser(userId: string) {
  const { conn, courses } = getActiveDecryptedConnection(userId);
  return await runWithConnectionToken(conn, (token) =>
    getMoodleAttendanceOverview(conn.base_url, token, conn.moodle_user_id, courses)
  );
}

export async function submitLmsAttendanceForUser(
  userId: string,
  input: { sessionId: number; statusId: number; password?: string }
) {
  const { conn } = getActiveDecryptedConnection(userId);
  return await runWithConnectionToken(conn, (token) =>
    submitMoodleAttendance({
      baseUrl: conn.base_url,
      token,
      moodleUserId: conn.moodle_user_id,
      sessionId: input.sessionId,
      statusId: input.statusId,
      password: input.password,
    })
  );
}

export async function autoCheckInLmsAttendanceForUser(
  userId: string,
  input: {
    preferredAcronyms?: string[];
    qrOrPassword?: string;
    passwordMap?: Record<number, string>;
    coursePasswordMap?: Record<number, string>;
    courseIds?: number[];
  }
) {
  const { conn, courses } = getActiveDecryptedConnection(userId);
  return await runWithConnectionToken(conn, (token) =>
    autoCheckInMoodleAttendance({
      baseUrl: conn.base_url,
      token,
      moodleUserId: conn.moodle_user_id,
      courses,
      preferredAcronyms: input.preferredAcronyms,
      qrOrPassword: input.qrOrPassword,
      passwordMap: input.passwordMap,
      coursePasswordMap: input.coursePasswordMap,
      courseIds: input.courseIds,
    })
  );
}

export async function getLmsAcademicOverviewForUser(userId: string) {
  const { conn, courses } = getActiveDecryptedConnection(userId);
  return await runWithConnectionToken(conn, async (token) => {
    const [grades, quizzes, forums] = await Promise.all([
      getMoodleGradesOverview(conn.base_url, token, conn.moodle_user_id, courses),
      getMoodleQuizzesOverview(conn.base_url, token, courses),
      getMoodleCourseForums(
        conn.base_url,
        token,
        courses.map((c) => c.moodleCourseId)
      ),
    ]);
    return { grades, quizzes, forums };
  });
}

export async function getLmsForumPostsForUser(userId: string, discussionId: number) {
  const { conn } = getActiveDecryptedConnection(userId);
  return await runWithConnectionToken(conn, (token) =>
    getMoodleForumPosts(conn.base_url, token, discussionId)
  );
}

export async function replyLmsForumPostForUser(
  userId: string,
  postId: number,
  subject: string,
  message: string
) {
  const { conn } = getActiveDecryptedConnection(userId);
  return await runWithConnectionToken(conn, (token) =>
    replyMoodleForumPost(conn.base_url, token, postId, subject, message)
  );
}

export async function createLmsForumDiscussionForUser(
  userId: string,
  forumId: number,
  subject: string,
  message: string
) {
  const { conn } = getActiveDecryptedConnection(userId);
  return await runWithConnectionToken(conn, (token) =>
    createMoodleForumDiscussion(conn.base_url, token, forumId, subject, message)
  );
}
