-- Migration: Schedule-Gated Attendance System + Complete SPeCTRUM LMS Parity
-- Safe idempotent PostgreSQL/Supabase migration

ALTER TABLE "SyncedAssignment"
  ADD COLUMN IF NOT EXISTS "submissionStatus" TEXT NOT NULL DEFAULT 'new',
  ADD COLUMN IF NOT EXISTS "gradingStatus" TEXT NOT NULL DEFAULT 'notgraded';

ALTER TABLE "SyncedAnnouncement"
  ADD COLUMN IF NOT EXISTS "pinned" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "isUnread" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "AttendanceRecord"
  ADD COLUMN IF NOT EXISTS "startTime" TEXT,
  ADD COLUMN IF NOT EXISTS "endTime" TEXT,
  ADD COLUMN IF NOT EXISTS "timezone" TEXT DEFAULT 'Asia/Kuala_Lumpur',
  ADD COLUMN IF NOT EXISTS "scheduleId" TEXT;

CREATE TABLE IF NOT EXISTS "AttendanceSchedule" (
  "id" TEXT PRIMARY KEY,
  "userId" TEXT NOT NULL REFERENCES "User"("id") ON DELETE CASCADE,
  "attendanceCourseId" TEXT REFERENCES "AttendanceCourse"("id") ON DELETE SET NULL,
  "moodleCourseId" INTEGER,
  "courseCode" TEXT NOT NULL,
  "courseName" TEXT NOT NULL,
  "sessionType" TEXT NOT NULL DEFAULT 'lecture',
  "occ" TEXT,
  "dayOfWeek" INTEGER NOT NULL,
  "startTime" TEXT NOT NULL,
  "endTime" TEXT NOT NULL,
  "allowEarlyMinutes" INTEGER NOT NULL DEFAULT 0,
  "lateAfterMinutes" INTEGER NOT NULL DEFAULT 15,
  "timezone" TEXT NOT NULL DEFAULT 'Asia/Kuala_Lumpur',
  "manualOverrideAllowed" BOOLEAN NOT NULL DEFAULT true,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS "AttendanceSchedule_userId_dayOfWeek_idx"
  ON "AttendanceSchedule"("userId", "dayOfWeek");
CREATE INDEX IF NOT EXISTS "AttendanceSchedule_attendanceCourseId_idx"
  ON "AttendanceSchedule"("attendanceCourseId");

CREATE TABLE IF NOT EXISTS "SyncedGradeItem" (
  "id" TEXT PRIMARY KEY,
  "courseId" TEXT NOT NULL REFERENCES "SyncedCourse"("id") ON DELETE CASCADE,
  "moodleItemId" INTEGER NOT NULL,
  "itemName" TEXT NOT NULL,
  "itemModule" TEXT NOT NULL DEFAULT 'grade',
  "categoryName" TEXT NOT NULL DEFAULT '',
  "gradeRaw" DOUBLE PRECISION,
  "gradeMin" DOUBLE PRECISION,
  "gradeMax" DOUBLE PRECISION,
  "gradeFormatted" TEXT NOT NULL DEFAULT '-',
  "percentageFormatted" TEXT NOT NULL DEFAULT '-',
  "weightFormatted" TEXT NOT NULL DEFAULT '',
  "rangeFormatted" TEXT NOT NULL DEFAULT '',
  "feedback" TEXT NOT NULL DEFAULT '',
  UNIQUE ("courseId", "moodleItemId")
);

CREATE INDEX IF NOT EXISTS "SyncedGradeItem_courseId_idx" ON "SyncedGradeItem"("courseId");

CREATE TABLE IF NOT EXISTS "SyncedQuiz" (
  "id" TEXT PRIMARY KEY,
  "courseId" TEXT NOT NULL REFERENCES "SyncedCourse"("id") ON DELETE CASCADE,
  "moodleQuizId" INTEGER NOT NULL,
  "cmid" INTEGER NOT NULL,
  "name" TEXT NOT NULL,
  "intro" TEXT NOT NULL DEFAULT '',
  "timeOpen" TIMESTAMP(3),
  "timeClose" TIMESTAMP(3),
  "timeLimitMinutes" INTEGER NOT NULL DEFAULT 0,
  "attemptsAllowed" INTEGER NOT NULL DEFAULT 0,
  "attemptsCount" INTEGER NOT NULL DEFAULT 0,
  "bestGrade" DOUBLE PRECISION,
  "gradeMax" DOUBLE PRECISION,
  "url" TEXT NOT NULL,
  UNIQUE ("courseId", "moodleQuizId")
);

CREATE INDEX IF NOT EXISTS "SyncedQuiz_courseId_idx" ON "SyncedQuiz"("courseId");
CREATE INDEX IF NOT EXISTS "SyncedQuiz_timeClose_idx" ON "SyncedQuiz"("timeClose");

CREATE TABLE IF NOT EXISTS "SyncedCourseGroup" (
  "id" TEXT PRIMARY KEY,
  "courseId" TEXT NOT NULL REFERENCES "SyncedCourse"("id") ON DELETE CASCADE,
  "moodleGroupId" INTEGER NOT NULL,
  "name" TEXT NOT NULL,
  "description" TEXT NOT NULL DEFAULT '',
  "membersJson" JSONB NOT NULL DEFAULT '[]'::jsonb,
  UNIQUE ("courseId", "moodleGroupId")
);

CREATE INDEX IF NOT EXISTS "SyncedCourseGroup_courseId_idx" ON "SyncedCourseGroup"("courseId");

CREATE TABLE IF NOT EXISTS "SyncedModuleCompletion" (
  "id" TEXT PRIMARY KEY,
  "courseId" TEXT NOT NULL REFERENCES "SyncedCourse"("id") ON DELETE CASCADE,
  "cmid" INTEGER NOT NULL,
  "moduleName" TEXT NOT NULL,
  "modname" TEXT NOT NULL,
  "completed" BOOLEAN NOT NULL DEFAULT false,
  "timeCompleted" TIMESTAMP(3),
  UNIQUE ("courseId", "cmid")
);

CREATE INDEX IF NOT EXISTS "SyncedModuleCompletion_courseId_idx" ON "SyncedModuleCompletion"("courseId");

CREATE TABLE IF NOT EXISTS "SyncedCalendarEvent" (
  "id" TEXT PRIMARY KEY,
  "connectionId" TEXT NOT NULL REFERENCES "LmsConnection"("id") ON DELETE CASCADE,
  "moodleEventId" INTEGER NOT NULL,
  "moodleCourseId" INTEGER,
  "title" TEXT NOT NULL,
  "description" TEXT NOT NULL DEFAULT '',
  "eventType" TEXT NOT NULL DEFAULT 'course',
  "moduleName" TEXT,
  "startAt" TIMESTAMP(3) NOT NULL,
  "endAt" TIMESTAMP(3),
  "url" TEXT,
  UNIQUE ("connectionId", "moodleEventId")
);

CREATE INDEX IF NOT EXISTS "SyncedCalendarEvent_connectionId_startAt_idx"
  ON "SyncedCalendarEvent"("connectionId", "startAt");

CREATE TABLE IF NOT EXISTS "SyncedNotification" (
  "id" TEXT PRIMARY KEY,
  "connectionId" TEXT NOT NULL REFERENCES "LmsConnection"("id") ON DELETE CASCADE,
  "moodleNotificationId" INTEGER NOT NULL,
  "subject" TEXT NOT NULL,
  "shortMessage" TEXT NOT NULL DEFAULT '',
  "fullMessage" TEXT NOT NULL DEFAULT '',
  "component" TEXT NOT NULL DEFAULT 'mod_assign',
  "eventType" TEXT NOT NULL DEFAULT '',
  "isRead" BOOLEAN NOT NULL DEFAULT false,
  "contextUrl" TEXT,
  "createdAtMoodle" TIMESTAMP(3) NOT NULL,
  UNIQUE ("connectionId", "moodleNotificationId")
);

CREATE INDEX IF NOT EXISTS "SyncedNotification_connectionId_createdAtMoodle_idx"
  ON "SyncedNotification"("connectionId", "createdAtMoodle");
