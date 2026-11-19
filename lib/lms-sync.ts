import { db, createId } from '../server/db';
import { encryptToken, decryptToken } from './crypto';
import {
  getMoodleAnnouncements,
  getMoodleAssignments,
  getMoodleCourseContents,
  getMoodleUserCourses,
  MoodleTokenExpiredError,
  NormalizedCourseSection,
  normalizeMoodleBaseUrl,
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
  connection: LmsConnectionView | null;
  courses: SyncedCourseView[];
  assignments: SyncedAssignmentView[];
  announcements: SyncedAnnouncementView[];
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
              a.due_date as dueDate, a.course_url as courseUrl, a.is_completed as isCompleted
       FROM lms_assignments a
       INNER JOIN lms_courses c ON c.id = a.course_id
       WHERE c.connection_id = ?
       ORDER BY CASE WHEN a.due_date IS NULL THEN 1 ELSE 0 END ASC, a.due_date ASC, a.title ASC`
    )
    .all(conn.id)
    .map((a: any) => ({
      id: a.id,
      courseId: a.courseId,
      courseShortname: a.courseShortname,
      courseFullname: a.courseFullname,
      moodleAssignId: Number(a.moodleAssignId),
      title: a.title,
      description: a.description || '',
      dueDate: a.dueDate || null,
      courseUrl: a.courseUrl,
      isCompleted: Boolean(a.isCompleted),
    }));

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
}): Promise<LmsDashboardState> {
  const normalizedUrl = normalizeMoodleBaseUrl(input.baseUrl);
  const rawToken = input.token.trim();
  if (!rawToken) {
    throw new Error('Token Moodle tidak boleh kosong.');
  }

  // Validate token via core_webservice_get_site_info before storing (also decodes moodlemobile://token=...)
  const { siteInfo, cleanToken } = await validateMoodleToken(normalizedUrl, rawToken);
  const encryptedToken = encryptToken(cleanToken);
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

export async function syncLmsForUser(userId: string): Promise<LmsDashboardState> {
  const conn = getRawConnection(userId);
  if (!conn) {
    throw new Error('Belum ada koneksi LMS kampus yang aktif.');
  }

  let token: string;
  try {
    token = decryptToken(conn.encrypted_token);
  } catch {
    markConnectionExpired(conn.id);
    throw new MoodleTokenExpiredError('Token tersimpan tidak dapat didekripsi. Silakan hubungkan ulang LMS.');
  }

  try {
    const courses = await getMoodleUserCourses(conn.base_url, token, conn.moodle_user_id);
    const courseIds = courses.map((c) => c.moodleCourseId);

    const [assignments, announcements] = await Promise.all([
      getMoodleAssignments(conn.base_url, token, courseIds),
      getMoodleAnnouncements(conn.base_url, token, courseIds),
    ]);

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
        `INSERT OR REPLACE INTO lms_assignments (id, course_id, moodle_assign_id, title, description, due_date, course_url, is_completed)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      );
      for (const a of assignments) {
        const localCourseId = localCourseIdByMoodleId.get(a.moodleCourseId);
        if (!localCourseId) continue;
        const wasDone = completionMap.get(a.moodleAssignId) ?? 0;
        insertAssign.run(
          createId('lmsassign'),
          localCourseId,
          a.moodleAssignId,
          a.title,
          a.description,
          a.dueDate,
          a.courseUrl,
          wasDone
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

  let token: string;
  try {
    token = decryptToken(conn.encrypted_token);
  } catch {
    markConnectionExpired(conn.id);
    throw new MoodleTokenExpiredError('Sesi LMS kedaluwarsa, silakan hubungkan ulang.');
  }

  try {
    return await getMoodleCourseContents(conn.base_url, token, course.moodle_course_id);
  } catch (err) {
    if (err instanceof MoodleTokenExpiredError) {
      markConnectionExpired(conn.id);
    }
    throw err;
  }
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

  const token = decryptToken(conn.encrypted_token);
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
