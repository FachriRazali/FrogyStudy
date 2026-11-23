import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import {
  createAttendanceRecord,
  db,
  deleteAttendanceCourse,
  deleteAttendanceRecord,
  ensureFirebaseUserInDb,
  getUserOnboardingCompleted,
  initDatabase,
  listAttendanceTracker,
  updateAttendanceRecord,
  updateUserOnboarding,
  upsertAttendanceCourse,
} from '../server/db';
import { computeServerArenaReward } from '../api/_lib/economy';
import {
  calculateAttendanceSummary,
  classifyMoodleStatusAcronym,
  formatAttendanceWarning,
} from '../src/lib/attendanceMath';
import { FEATURE_ONBOARDING_GUIDES } from '../src/lib/onboardingGuides';

describe('Attendance Tracker Math, DB CRUD, Onboarding & Hunter Rewards', () => {
  const createdTestUsers: string[] = [];

  beforeAll(() => {
    initDatabase();
  });

  afterEach(() => {
    for (const uid of createdTestUsers.splice(0)) {
      db.prepare('DELETE FROM attendance_records WHERE user_id = ?').run(uid);
      db.prepare('DELETE FROM attendance_courses WHERE user_id = ?').run(uid);
      db.prepare('DELETE FROM daily_quests WHERE user_id = ?').run(uid);
      db.prepare('DELETE FROM users WHERE id = ?').run(uid);
    }
  });

  it('calculates UM 80% attendance thresholds and warning messages accurately', () => {
    // 14 classes, 80% threshold => min 12 attended => max 2 absences allowed
    const safe = calculateAttendanceSummary({
      present: 6,
      late: 0,
      excused: 0,
      absent: 0,
      totalRequiredClasses: 14,
      minThresholdPercent: 80,
    });
    expect(safe.currentPercentage).toBe(100);
    expect(safe.maxAllowedAbsences).toBe(2);
    expect(safe.missableClassesLeft).toBe(2);
    expect(safe.statusLevel).toBe('safe');
    expect(formatAttendanceWarning(safe, 'en')).toContain('miss 2 more classes');

    const atLimit = calculateAttendanceSummary({
      present: 8,
      late: 1,
      excused: 1,
      absent: 2,
      totalRequiredClasses: 14,
      minThresholdPercent: 80,
    });
    expect(atLimit.attendedCount).toBe(10);
    expect(atLimit.loggedTotal).toBe(12);
    expect(atLimit.missableClassesLeft).toBe(0);
    expect(atLimit.isAtLimit).toBe(true);
    expect(atLimit.statusLevel).toBe('warning');
    expect(formatAttendanceWarning(atLimit, 'en')).toContain('cannot miss any more classes');

    const below = calculateAttendanceSummary({
      present: 6,
      late: 0,
      excused: 0,
      absent: 3,
      totalRequiredClasses: 14,
      minThresholdPercent: 80,
    });
    expect(below.isBelowThreshold).toBe(true);
    expect(below.statusLevel).toBe('danger');
    expect(below.currentPercentage).toBe(67);
    expect(formatAttendanceWarning(below, 'en')).toContain('below 80% minimum');
  });

  it('classifies Moodle status acronyms and descriptions into unified attendance keys', () => {
    expect(classifyMoodleStatusAcronym('P', 'Present')).toBe('present');
    expect(classifyMoodleStatusAcronym('H', 'Hadir')).toBe('present');
    expect(classifyMoodleStatusAcronym('L', 'Late')).toBe('late');
    expect(classifyMoodleStatusAcronym('T', 'Terlambat')).toBe('late');
    expect(classifyMoodleStatusAcronym('E', 'Excused')).toBe('excused');
    expect(classifyMoodleStatusAcronym('MC', 'Medical Leave')).toBe('excused');
    expect(classifyMoodleStatusAcronym('A', 'Absent')).toBe('absent');
    expect(classifyMoodleStatusAcronym('TH', 'Tidak Hadir')).toBe('absent');
  });

  it('performs full CRUD for manual courses & session logs and recalculates counts automatically', () => {
    const uid = `test_att_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    createdTestUsers.push(uid);
    ensureFirebaseUserInDb(uid, `${uid}@example.com`, 'Tester');

    const course = upsertAttendanceCourse(uid, {
      courseCode: 'WIX2002',
      courseName: 'Project Management',
      sessionType: 'tutorial',
      occ: 'Occ 2',
      totalRequiredClasses: 14,
      minThresholdPercent: 80,
      syncSource: 'manual',
    });
    expect(course.courseCode).toBe('WIX2002');
    expect(course.sessionType).toBe('tutorial');
    expect(course.occ).toBe('Occ 2');

    const r1 = createAttendanceRecord(uid, {
      attendanceCourseId: course.id,
      sessionDate: '2026-11-20',
      status: 'present',
      note: 'Week 6',
      source: 'manual',
    });
    expect(r1.course.presentCount).toBe(1);

    const r2 = createAttendanceRecord(uid, {
      attendanceCourseId: course.id,
      sessionDate: '2026-11-21',
      status: 'absent',
      note: 'Missed tutorial',
      source: 'manual',
    });
    expect(r2.course.presentCount).toBe(1);
    expect(r2.course.absentCount).toBe(1);

    // Edit absent -> excused (MC)
    const edited = updateAttendanceRecord(uid, r2.record.id, {
      status: 'excused',
      note: 'Uploaded MC',
    });
    expect(edited?.course.absentCount).toBe(0);
    expect(edited?.course.excusedCount).toBe(1);

    // Delete first record
    const delRec = deleteAttendanceRecord(uid, r1.record.id);
    expect(delRec.deleted).toBe(true);
    expect(delRec.course?.presentCount).toBe(0);
    expect(delRec.course?.excusedCount).toBe(1);

    const listed = listAttendanceTracker(uid);
    expect(listed.courses).toHaveLength(1);
    expect(listed.records).toHaveLength(1);

    // Delete course cascades cleanly
    expect(deleteAttendanceCourse(uid, course.id)).toBe(true);
    expect(listAttendanceTracker(uid).courses).toHaveLength(0);
  });

  it('persists per-feature onboarding completion states in user profile and covers all 6 features', () => {
    const uid = `test_onb_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    createdTestUsers.push(uid);
    ensureFirebaseUserInDb(uid, `${uid}@example.com`, 'Guide User');

    expect(getUserOnboardingCompleted(uid)).toEqual({});
    updateUserOnboarding(uid, 'attendance', true);
    updateUserOnboarding(uid, 'hunter', true);
    expect(getUserOnboardingCompleted(uid)).toEqual({ attendance: true, hunter: true });

    updateUserOnboarding(uid, 'attendance', false);
    expect(getUserOnboardingCompleted(uid)).toEqual({ hunter: true });

    const expectedKeys = [
      'dashboard',
      'spectrum',
      'attendance',
      'hunter',
      'focus',
      'wrapped',
    ] as const;
    for (const key of expectedKeys) {
      expect(FEATURE_ONBOARDING_GUIDES[key].id.steps.length).toBeGreaterThanOrEqual(2);
      expect(FEATURE_ONBOARDING_GUIDES[key].en.steps.length).toBeGreaterThanOrEqual(2);
    }
  });

  it('awards Hunter Mode victory and challenge rewards via server economy formula', () => {
    const victory = computeServerArenaReward({
      mode: 'hunter',
      totalItems: 8,
      correctCount: 8,
      hunterDefeated: true,
    });
    const partial = computeServerArenaReward({
      mode: 'hunter',
      totalItems: 8,
      correctCount: 3,
      hunterDefeated: false,
    });
    expect(victory.xp).toBeGreaterThan(partial.xp);
    expect(victory.coins).toBeGreaterThan(partial.coins);
    expect(victory.xp).toBe(118); // 70 + 8 * 6
    expect(victory.coins).toBe(59); // 35 + 8 * 3
  });
});
