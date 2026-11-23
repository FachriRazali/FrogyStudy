import {
  awardLmsActionReward,
  createAttendanceRecord,
  createId,
  db,
  listAttendanceSchedules,
  listAttendanceTracker,
  upsertAttendanceCourse,
} from '../server/db';
import { classifyMoodleStatusAcronym } from '../src/lib/attendanceMath';
import { evaluateSessionWindow } from '../src/lib/attendanceSchedule';
import { encryptToken, decryptToken } from './crypto';
import {
  assertSafeMoodleUrl,
  autoCheckInMoodleAttendance,
  createMoodleForumDiscussion,
  getMoodleAnnouncements,
  getMoodleAssignments,
  getMoodleAssignmentSubmission,
  getMoodleAttendanceOverview,
  getMoodleCalendarEvents,
  getMoodleCourseContents,
  getMoodleCourseForums,
  getMoodleCourseGroupsWithMembers,
  getMoodleForumPosts,
  getMoodleGradesOverview,
  getMoodleNotifications,
  getMoodleQuizzesOverview,
  getMoodleUserCourses,
  markMoodleNotificationRead,
  MoodleApiError,
  MoodleTokenExpiredError,
  NormalizedAssignmentSubmission,
  NormalizedCourseSection,
  normalizeMoodleBaseUrl,
  replyMoodleForumPost,
  submitMoodleAssignment,
  submitMoodleAttendance,
  toggleMoodleActivityCompletion,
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
  pinned?: boolean;
  isUnread?: boolean;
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

function packEncryptedToken(token: string): string {
  // Never store campus passwords; encrypt only the Moodle web service token.
  return encryptToken(token, 'lms-token');
}

function unpackEncryptedToken(ciphertext: string): string {
  const plain = decryptToken(ciphertext, 'lms-token');
  if (plain.startsWith('{')) {
    try {
      const parsed = JSON.parse(plain) as { token?: string };
      if (typeof parsed?.token === 'string' && parsed.token) {
        return parsed.token;
      }
    } catch {
      // treat as raw token string
    }
  }
  return plain;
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
  let activeToken: string;
  try {
    activeToken = unpackEncryptedToken(conn.encrypted_token);
  } catch {
    markConnectionExpired(conn.id);
    throw new MoodleTokenExpiredError(
      'Token tersimpan tidak dapat didekripsi. Silakan hubungkan ulang LMS.'
    );
  }

  try {
    return await fn(activeToken);
  } catch (err) {
    if (err instanceof MoodleTokenExpiredError) {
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
              n.moodle_discussion_id as moodleDiscussionId, n.title, n.message, n.author, n.posted_at as postedAt,
              n.pinned, n.is_unread as isUnread
       FROM lms_announcements n
       INNER JOIN lms_courses c ON c.id = n.course_id
       WHERE c.connection_id = ?
       ORDER BY n.pinned DESC, n.posted_at DESC`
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
      pinned: Boolean(n.pinned),
      isUnread: Boolean(n.isUnread),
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
  await assertSafeMoodleUrl(normalizedUrl);

  const rawToken = input.token.trim();
  if (!rawToken) {
    throw new Error('Token Moodle tidak boleh kosong.');
  }

  const { siteInfo, cleanToken } = await validateMoodleToken(normalizedUrl, rawToken);
  const encryptedToken = packEncryptedToken(cleanToken);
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
      const existingCourses = db
        .prepare('SELECT id, moodle_course_id, is_hidden FROM lms_courses WHERE connection_id = ?')
        .all(conn.id) as Array<{ id: string; moodle_course_id: number; is_hidden: number }>;
      const courseMap = new Map<number, { id: string; isHidden: number }>(
        existingCourses.map((c) => [c.moodle_course_id, { id: c.id, isHidden: c.is_hidden }])
      );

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

      for (const old of existingCourses) {
        if (!syncedMoodleCourseIds.has(old.moodle_course_id)) {
          db.prepare('DELETE FROM lms_courses WHERE id = ?').run(old.id);
        }
      }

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

      db.prepare(
        `DELETE FROM lms_announcements WHERE course_id IN (SELECT id FROM lms_courses WHERE connection_id = ?)`
      ).run(conn.id);

      const insertAnnouncement = db.prepare(
        `INSERT OR REPLACE INTO lms_announcements (id, course_id, moodle_discussion_id, title, message, author, posted_at, pinned, is_unread)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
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
          n.postedAt,
          n.pinned ? 1 : 0,
          n.isUnread ? 1 : 0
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

export async function resolveAuthorizedLmsFileUrl(
  userId: string,
  rawFileUrl: string
): Promise<{ authenticatedUrl: string; filenameHint: string }> {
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

  await assertSafeMoodleUrl(parsedFile.toString());

  const token = unpackEncryptedToken(conn.encrypted_token);
  parsedFile.searchParams.set('token', token);

  const pathParts = parsedFile.pathname.split('/').filter(Boolean);
  const rawName = decodeURIComponent(pathParts[pathParts.length - 1] || 'materi-lms');
  const filenameHint = rawName.replace(/[^a-zA-Z0-9._ -]/g, '_').slice(0, 120) || 'materi-lms';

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
    token = unpackEncryptedToken(conn.encrypted_token);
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

export async function syncLmsAttendanceToTracker(userId: string) {
  // First ensure course list is fresh from SPeCTRUM
  try {
    await syncLmsForUser(userId);
  } catch (err) {
    // Re-throw token expired; other sync warnings continue with stored connection courses
    if (err instanceof MoodleTokenExpiredError) throw err;
  }

  const overview = await getLmsAttendanceForUser(userId);
  const nowIso = new Date().toISOString();

  for (const summary of overview.courseSummaries) {
    const courseSessions = overview.sessions.filter(
      (s) => s.courseId === summary.moodleCourseId && (s.statusAcronym || s.statusLabel)
    );
    const lectureSessions = courseSessions.filter((s) => s.sessionType === 'lecture');
    const tutorialSessions = courseSessions.filter((s) => s.sessionType === 'tutorial');

    // Always upsert primary lecture/course tracker card
    const upsertedLecture = upsertAttendanceCourse(userId, {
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
      createAttendanceRecord(userId, {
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

    if (tutorialSessions.length > 0 || overview.activities.some((a) => a.courseId === summary.moodleCourseId && a.sessionType === 'tutorial')) {
      const firstTutOcc =
        tutorialSessions.find((s) => s.groupName)?.groupName ||
        overview.activities.find((a) => a.courseId === summary.moodleCourseId && a.sessionType === 'tutorial')?.groupName ||
        null;
      const upsertedTutorial = upsertAttendanceCourse(userId, {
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
        createAttendanceRecord(userId, {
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

  return {
    ...overview,
    tracker: listAttendanceTracker(userId),
    syncedAt: nowIso,
  };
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
    occByCourse?: Record<number, string>;
    onlyMyGroup?: boolean;
    sessionType?: 'all' | 'lecture' | 'tutorial';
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
      occByCourse: input.occByCourse,
      onlyMyGroup: input.onlyMyGroup,
      sessionType: input.sessionType,
      courseIds: input.courseIds,
    })
  );
}

export async function getLmsAcademicOverviewForUser(userId: string) {
  const { conn, courses } = getActiveDecryptedConnection(userId);
  return await runWithConnectionToken(conn, async (token) => {
    const [grades, quizzes, forums] = await Promise.all([
      getMoodleGradesOverview(conn.base_url, token, conn.moodle_user_id, courses),
      getMoodleQuizzesOverview(conn.base_url, token, courses, conn.moodle_user_id),
      getMoodleCourseForums(
        conn.base_url,
        token,
        courses.map((c) => c.moodleCourseId)
      ),
    ]);

    try {
      db.transaction(() => {
        const upsertGrade = db.prepare(
          `INSERT OR REPLACE INTO lms_grades (
             id, connection_id, moodle_course_id, moodle_item_id, item_name, item_module,
             category_name, grade_raw, grade_min, grade_max, grade_formatted,
             percentage_formatted, weight_formatted, range_formatted, feedback
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        );
        for (const g of grades) {
          upsertGrade.run(
            createId('lmsgrd'),
            conn.id,
            g.courseId,
            g.id,
            g.itemName,
            g.itemModule,
            g.categoryName || '',
            g.gradeRaw ?? null,
            g.gradeMin ?? null,
            g.gradeMax ?? null,
            g.gradeFormatted,
            g.percentageFormatted,
            g.weightFormatted || '',
            g.rangeFormatted || '',
            g.feedback
          );
        }

        const upsertQuiz = db.prepare(
          `INSERT OR REPLACE INTO lms_quizzes (
             id, connection_id, moodle_course_id, moodle_quiz_id, cmid, name, intro,
             time_open, time_close, time_limit_minutes, attempts_allowed, attempts_count,
             best_grade, grade_max, url
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        );
        for (const q of quizzes) {
          upsertQuiz.run(
            createId('lmsqz'),
            conn.id,
            q.courseId,
            q.id,
            q.cmid,
            q.name,
            q.intro,
            q.timeOpen,
            q.timeClose,
            q.timeLimitMinutes,
            q.attemptsAllowed,
            q.attemptsCount ?? 0,
            q.bestGrade ?? null,
            q.gradeMax ?? null,
            q.url
          );
        }
      })();
    } catch {
      // Cache persistence is best-effort
    }

    return { grades, quizzes, forums };
  });
}

export async function toggleCourseModuleCompletionForUser(
  userId: string,
  input: {
    cmid: number;
    moodleCourseId?: number;
    moduleName?: string;
    completed: boolean;
  }
) {
  const { conn } = getActiveDecryptedConnection(userId);
  const result = await runWithConnectionToken(conn, (token) =>
    toggleMoodleActivityCompletion(conn.base_url, token, input.cmid, input.completed)
  );

  try {
    db.prepare(
      `INSERT OR REPLACE INTO lms_module_completions (
         id, connection_id, moodle_course_id, cmid, completed, time_completed
       ) VALUES (?, ?, ?, ?, ?, ?)`
    ).run(
      createId('lmsmc'),
      conn.id,
      input.moodleCourseId ?? 0,
      input.cmid,
      input.completed ? 1 : 0,
      input.completed ? new Date().toISOString() : null
    );
  } catch {
    // ignore cache failure
  }

  const reward = input.completed
    ? awardLmsActionReward(userId, {
        actionKey: `lms_mod_${input.cmid}`,
        type: 'lms_completion',
        xpDelta: 15,
        coinsDelta: 5,
        reason: `Menyelesaikan materi SPeCTRUM: ${input.moduleName || `#${input.cmid}`}`,
      })
    : null;

  return { ...result, reward };
}

export async function getLmsCalendarEventsForUser(userId: string) {
  const { conn, courses } = getActiveDecryptedConnection(userId);
  const events = await runWithConnectionToken(conn, (token) =>
    getMoodleCalendarEvents(conn.base_url, token, courses)
  );

  try {
    db.transaction(() => {
      const upsertCal = db.prepare(
        `INSERT OR REPLACE INTO lms_calendar_events (
           id, connection_id, moodle_event_id, moodle_course_id, course_shortname,
           title, description, event_type, module_name, start_at, end_at, url
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );
      for (const ev of events) {
        upsertCal.run(
          createId('lmscal'),
          conn.id,
          ev.id,
          ev.courseId || null,
          ev.courseShortname,
          ev.title,
          ev.description,
          ev.eventType,
          ev.moduleName,
          ev.startAt,
          ev.endAt,
          ev.url
        );
      }
    })();
  } catch {
    // best-effort cache
  }

  return events;
}

export async function getLmsCourseGroupsForUser(userId: string) {
  const { conn, courses } = getActiveDecryptedConnection(userId);
  const groups = await runWithConnectionToken(conn, (token) =>
    getMoodleCourseGroupsWithMembers(conn.base_url, token, conn.moodle_user_id, courses)
  );

  try {
    db.transaction(() => {
      const upsertGrp = db.prepare(
        `INSERT OR REPLACE INTO lms_groups (
           id, connection_id, moodle_course_id, moodle_group_id, name, description, members_json
         ) VALUES (?, ?, ?, ?, ?, ?, ?)`
      );
      for (const g of groups) {
        upsertGrp.run(
          createId('lmsgrp'),
          conn.id,
          g.courseId,
          g.groupId,
          g.name,
          g.description,
          JSON.stringify(g.members || [])
        );
      }
    })();
  } catch {
    // best-effort cache
  }

  return groups;
}

export async function getLmsNotificationsForUser(userId: string) {
  const { conn } = getActiveDecryptedConnection(userId);
  const notifications = await runWithConnectionToken(conn, (token) =>
    getMoodleNotifications(conn.base_url, token, conn.moodle_user_id)
  );

  try {
    db.transaction(() => {
      const upsertNotif = db.prepare(
        `INSERT OR REPLACE INTO lms_notifications (
           id, connection_id, moodle_notification_id, subject, short_message, full_message,
           component, event_type, is_read, context_url, created_at_moodle
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );
      for (const n of notifications) {
        upsertNotif.run(
          createId('lmsnt'),
          conn.id,
          n.id,
          n.subject,
          n.shortMessage,
          n.fullMessage,
          n.component,
          n.eventType,
          n.isRead ? 1 : 0,
          n.contextUrl,
          n.createdAt
        );
      }
    })();
  } catch {
    // best-effort cache
  }

  return {
    notifications,
    unreadCount: notifications.filter((n) => !n.isRead).length,
  };
}

export async function markLmsNotificationReadForUser(userId: string, notificationId: number) {
  const { conn } = getActiveDecryptedConnection(userId);
  const result = await runWithConnectionToken(conn, (token) =>
    markMoodleNotificationRead(conn.base_url, token, notificationId)
  );
  try {
    db.prepare(
      `UPDATE lms_notifications SET is_read = 1 WHERE connection_id = ? AND moodle_notification_id = ?`
    ).run(conn.id, notificationId);
  } catch {
    // ignore
  }
  return result;
}

export async function performScheduleGatedCheckIn(
  userId: string,
  input: {
    scheduleId?: string;
    attendanceCourseId?: string;
    moodleCourseId?: number | null;
    moodleSessionId?: number | null;
    moodleStatusId?: number;
    courseCode?: string;
    courseName?: string;
    sessionType: 'lecture' | 'tutorial';
    occ?: string | null;
    sessionDate: string;
    startTime?: string | null;
    endTime?: string | null;
    durationMinutes?: number;
    allowEarlyMinutes?: number;
    lateAfterMinutes?: number | null;
    timezone?: string;
    status: 'present' | 'late' | 'excused' | 'absent';
    password?: string;
    note?: string;
    allowManualOverride?: boolean;
  }
) {
  const schedules = listAttendanceSchedules(userId);
  const matchedSchedule = input.scheduleId
    ? schedules.find((s) => s.id === input.scheduleId)
    : undefined;

  const tracker = listAttendanceTracker(userId);
  const targetCourse = input.attendanceCourseId
    ? tracker.courses.find((c) => c.id === input.attendanceCourseId)
    : matchedSchedule?.attendanceCourseId
      ? tracker.courses.find((c) => c.id === matchedSchedule.attendanceCourseId)
      : undefined;

  const startTime = input.startTime ?? matchedSchedule?.startTime ?? null;
  const endTime = input.endTime ?? matchedSchedule?.endTime ?? null;
  const timezone = input.timezone ?? matchedSchedule?.timezone ?? 'Asia/Kuala_Lumpur';
  const allowEarlyMinutes = input.allowEarlyMinutes ?? matchedSchedule?.allowEarlyMinutes ?? 0;
  const lateAfterMinutes =
    input.lateAfterMinutes !== undefined
      ? input.lateAfterMinutes
      : (matchedSchedule?.lateAfterMinutes ?? 15);

  const windowEval = evaluateSessionWindow({
    sessionDate: input.sessionDate,
    startTime,
    endTime,
    durationMinutes: input.durationMinutes,
    allowEarlyMinutes,
    lateAfterMinutes,
    timezone,
  });

  const manualAllowed =
    Boolean(input.allowManualOverride) ||
    Boolean(matchedSchedule?.manualOverrideAllowed) ||
    targetCourse?.syncSource === 'manual';

  if (windowEval.state === 'upcoming') {
    throw new MoodleApiError(
      `Jendela presensi belum dibuka. Akan dibuka pada ${windowEval.opensAtLabel} (${windowEval.timezone}).`,
      { statusCode: 400 }
    );
  }

  if (windowEval.state === 'closed' && !manualAllowed) {
    throw new MoodleApiError(
      `Jendela presensi sudah ditutup pada ${windowEval.closesAtLabel}.`,
      { statusCode: 400 }
    );
  }

  let effectiveStatus = input.status;
  if (effectiveStatus === 'present' && windowEval.isLateWindow) {
    effectiveStatus = 'late';
  }

  let moodleSynced = false;
  let apiRestrictedNotice: string | null = null;
  if (input.moodleSessionId && input.moodleStatusId) {
    try {
      await submitLmsAttendanceForUser(userId, {
        sessionId: input.moodleSessionId,
        statusId: input.moodleStatusId,
        password: input.password,
      });
      moodleSynced = true;
    } catch (err: any) {
      if (err instanceof MoodleTokenExpiredError) throw err;
      const msg = String(err?.message || '');
      const code = String(err?.errorcode || '').toLowerCase();
      if (code === 'accessexception' || code === 'nopermission') {
        apiRestrictedNotice = msg;
      } else {
        throw err;
      }
    }
  }

  const courseCode =
    input.courseCode?.trim() ||
    matchedSchedule?.courseCode ||
    targetCourse?.courseCode ||
    'COURSE';
  const courseName =
    input.courseName?.trim() ||
    matchedSchedule?.courseName ||
    targetCourse?.courseName ||
    courseCode;
  const sessionType = input.sessionType || matchedSchedule?.sessionType || 'lecture';
  const occ = input.occ !== undefined ? input.occ : (matchedSchedule?.occ ?? targetCourse?.occ ?? null);

  const ensuredCourse =
    targetCourse ||
    upsertAttendanceCourse(userId, {
      moodleCourseId: input.moodleCourseId ?? matchedSchedule?.moodleCourseId ?? null,
      courseCode,
      courseName,
      sessionType,
      occ,
      syncSource: moodleSynced ? 'spectrum' : 'manual',
      apiRestricted: Boolean(apiRestrictedNotice),
      restrictionReason: apiRestrictedNotice,
    });

  const ymd = input.sessionDate.slice(0, 10);
  const existingScheduleRec = input.scheduleId
    ? tracker.records.find(
        (r) => r.scheduleId === input.scheduleId && r.sessionDate.slice(0, 10) === ymd
      )
    : undefined;

  const saved = existingScheduleRec
    ? createAttendanceRecord(userId, {
        attendanceCourseId: ensuredCourse.id,
        courseCode: ensuredCourse.courseCode,
        sessionType,
        occ,
        sessionDate: ymd,
        startTime,
        endTime,
        timezone,
        scheduleId: input.scheduleId ?? null,
        status: effectiveStatus,
        note: input.note?.trim() || 'Check-in terjadwal',
        source: moodleSynced ? 'spectrum' : 'manual',
        moodleSessionId: input.moodleSessionId ?? null,
      })
    : createAttendanceRecord(userId, {
        attendanceCourseId: ensuredCourse.id,
        courseCode: ensuredCourse.courseCode,
        sessionType,
        occ,
        sessionDate: ymd,
        startTime,
        endTime,
        timezone,
        scheduleId: input.scheduleId ?? null,
        status: effectiveStatus,
        note: input.note?.trim() || 'Check-in terjadwal',
        source: moodleSynced ? 'spectrum' : 'manual',
        moodleSessionId: input.moodleSessionId ?? null,
      });

  const actionSlot = input.moodleSessionId || input.scheduleId || `${courseCode}_${sessionType}`;
  const reward =
    effectiveStatus === 'present' || effectiveStatus === 'late'
      ? awardLmsActionReward(userId, {
          actionKey: `att_checkin_${ensuredCourse.id}_${ymd}_${actionSlot}`,
          type: 'attendance_checkin',
          xpDelta: effectiveStatus === 'present' ? 20 : 12,
          coinsDelta: effectiveStatus === 'present' ? 10 : 5,
          reason: `Check-in presensi ${ensuredCourse.courseCode} (${sessionType})`,
        })
      : null;

  return {
    record: saved.record,
    course: saved.course,
    window: windowEval,
    reward,
    moodleSynced,
    apiRestrictedNotice,
  };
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
