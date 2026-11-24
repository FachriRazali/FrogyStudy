import dns from 'dns/promises';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  awardLmsActionReward,
  db,
  deleteAttendanceSchedule,
  ensureFirebaseUserInDb,
  getUserProfile,
  initDatabase,
  listAttendanceSchedules,
  upsertAttendanceSchedule,
} from '../server/db';
import { performScheduleGatedCheckIn } from '../lib/lms-sync';
import {
  getMoodleAssignmentSubmission,
  getMoodleCourseContents,
  getMoodleCourseGroupsWithMembers,
  getMoodleGradesOverview,
  getMoodleNotifications,
  getMoodleQuizzesOverview,
} from '../lib/moodle';
import {
  doesOccMatch,
  evaluateSessionWindow,
  formatCountdownMs,
  generateScheduledSessions,
  getZonedParts,
  zonedWallClockToUtcMs,
} from '../src/lib/attendanceSchedule';

describe('Schedule-Gated Attendance & SPeCTRUM Full Parity', () => {
  const createdUsers: string[] = [];

  beforeAll(() => {
    initDatabase();
  });

  beforeEach(() => {
    vi.spyOn(dns, 'lookup').mockResolvedValue([{ address: '93.184.216.34', family: 4 }] as any);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    for (const uid of createdUsers.splice(0)) {
      db.prepare('DELETE FROM transactions WHERE user_id = ?').run(uid);
      db.prepare('DELETE FROM attendance_records WHERE user_id = ?').run(uid);
      db.prepare('DELETE FROM attendance_schedules WHERE user_id = ?').run(uid);
      db.prepare('DELETE FROM attendance_courses WHERE user_id = ?').run(uid);
      db.prepare('DELETE FROM daily_quests WHERE user_id = ?').run(uid);
      db.prepare('DELETE FROM users WHERE id = ?').run(uid);
    }
  });

  it('evaluates Asia/Kuala_Lumpur session windows accurately across upcoming, early, active, late, and closed transitions', () => {
    // 2026-11-24 10:00–12:00 MYT (UTC+8)
    const beforeOpenMs = zonedWallClockToUtcMs('2026-11-24', '09:40', 'Asia/Kuala_Lumpur');
    const earlyOpenMs = zonedWallClockToUtcMs('2026-11-24', '09:52', 'Asia/Kuala_Lumpur');
    const onTimeMs = zonedWallClockToUtcMs('2026-11-24', '10:05', 'Asia/Kuala_Lumpur');
    const lateWindowMs = zonedWallClockToUtcMs('2026-11-24', '10:20', 'Asia/Kuala_Lumpur');
    const closedMs = zonedWallClockToUtcMs('2026-11-24', '12:01', 'Asia/Kuala_Lumpur');

    const baseInput = {
      sessionDate: '2026-11-24',
      startTime: '10:00',
      endTime: '12:00',
      allowEarlyMinutes: 10,
      lateAfterMinutes: 15,
      timezone: 'Asia/Kuala_Lumpur',
    };

    const up = evaluateSessionWindow(baseInput, beforeOpenMs);
    expect(up.state).toBe('upcoming');
    expect(up.opensAtLabel).toBe('09:50');
    expect(up.remainingToOpenMs).toBe(10 * 60_000);
    expect(formatCountdownMs(up.remainingToOpenMs)).toBe('10m 00s');

    const early = evaluateSessionWindow(baseInput, earlyOpenMs);
    expect(early.state).toBe('active');
    expect(early.isLateWindow).toBe(false);

    const active = evaluateSessionWindow(baseInput, onTimeMs);
    expect(active.state).toBe('active');
    expect(active.isLateWindow).toBe(false);

    const late = evaluateSessionWindow(baseInput, lateWindowMs);
    expect(late.state).toBe('active');
    expect(late.isLateWindow).toBe(true);

    const closed = evaluateSessionWindow(baseInput, closedMs);
    expect(closed.state).toBe('closed');
    expect(closed.remainingToCloseMs).toBe(0);
  });

  it('matches UM group labels (GROUP 3 2026/2027_1 <-> Occ 3) accurately and links scheduled session records', () => {
    expect(doesOccMatch('GROUP 3 2026/2027_1', 'Occ 3')).toBe(true);
    expect(doesOccMatch('Occurrence 3', 'GROUP 3 2026/2027_1')).toBe(true);
    expect(doesOccMatch('G3', 'Occ 3')).toBe(true);
    expect(doesOccMatch('GROUP 5 2026/2027_1', 'Occ 3')).toBe(false);
    expect(doesOccMatch('GROUP 1 2026/2027_1', 'GROUP 3 2026/2027_1')).toBe(false);

    const nowMs = zonedWallClockToUtcMs('2026-11-24', '10:30', 'Asia/Kuala_Lumpur');
    const dow = getZonedParts(nowMs, 'Asia/Kuala_Lumpur').dayOfWeek;

    const sessions = generateScheduledSessions(
      [
        {
          id: 'sched_occ3',
          userId: 'u1',
          attendanceCourseId: 'attc_1',
          moodleCourseId: 2001,
          courseCode: 'WIA2001',
          courseName: 'Database Systems',
          sessionType: 'tutorial',
          occ: 'GROUP 3 2026/2027_1',
          dayOfWeek: dow,
          startTime: '10:00',
          endTime: '12:00',
          allowEarlyMinutes: 0,
          lateAfterMinutes: 15,
          timezone: 'Asia/Kuala_Lumpur',
          manualOverrideAllowed: true,
          isActive: true,
          createdAt: '',
          updatedAt: '',
        },
      ],
      [
        {
          id: 'attrec_1',
          userId: 'u1',
          attendanceCourseId: 'attc_1',
          courseCode: 'WIA2001',
          sessionType: 'tutorial',
          occ: 'Occ 3',
          sessionDate: '2026-11-24',
          status: 'present',
          note: '',
          source: 'manual',
          moodleSessionId: null,
          createdAt: '',
          updatedAt: '',
        },
      ],
      [],
      nowMs,
      0,
      1
    );

    expect(sessions).toHaveLength(1);
    expect(sessions[0].loggedRecord?.id).toBe('attrec_1');
  });

  it('materializes weekly recurring schedules into live sorted session windows', () => {
    const nowMs = zonedWallClockToUtcMs('2026-11-24', '10:30', 'Asia/Kuala_Lumpur');
    const dow = getZonedParts(nowMs, 'Asia/Kuala_Lumpur').dayOfWeek;

    const sessions = generateScheduledSessions(
      [
        {
          id: 'sched_1',
          userId: 'u1',
          attendanceCourseId: null,
          moodleCourseId: 2001,
          courseCode: 'WIA2001',
          courseName: 'Database Systems',
          sessionType: 'lecture',
          occ: null,
          dayOfWeek: dow,
          startTime: '10:00',
          endTime: '12:00',
          allowEarlyMinutes: 0,
          lateAfterMinutes: 15,
          timezone: 'Asia/Kuala_Lumpur',
          manualOverrideAllowed: true,
          isActive: true,
          createdAt: '',
          updatedAt: '',
        },
      ],
      [],
      [],
      nowMs,
      1,
      2
    );

    const todayItem = sessions.find((s) => s.sessionDate === '2026-11-24');
    expect(todayItem).toBeDefined();
    expect(todayItem!.window.state).toBe('active');
    expect(todayItem!.window.isLateWindow).toBe(true);
  });

  it('supports SQLite attendance_schedules CRUD and enforces strict server-side schedule check-in gating + idempotent XP rewards', async () => {
    const uid = `test_sched_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    createdUsers.push(uid);
    ensureFirebaseUserInDb(uid, `${uid}@example.com`, 'Schedule Tester');

    const now = Date.now();
    const partsNow = getZonedParts(now, 'Asia/Kuala_Lumpur');
    const pad = (n: number) => String(n).padStart(2, '0');
    const minutesOfDay = partsNow.hour * 60 + partsNow.minute;

    const toClock = (mins: number) => {
      const clamped = ((mins % 1440) + 1440) % 1440;
      return `${pad(Math.floor(clamped / 60))}:${pad(clamped % 60)}`;
    };

    const sched = upsertAttendanceSchedule(uid, {
      courseCode: 'WIA2003',
      courseName: 'Probability & Statistics',
      sessionType: 'tutorial',
      occ: 'Occ 2',
      dayOfWeek: partsNow.dayOfWeek,
      startTime: toClock(Math.max(0, minutesOfDay - 30)),
      endTime: toClock(Math.min(1439, minutesOfDay + 30)),
      allowEarlyMinutes: 5,
      lateAfterMinutes: 10,
      timezone: 'Asia/Kuala_Lumpur',
      manualOverrideAllowed: false,
      isActive: true,
    });

    expect(listAttendanceSchedules(uid)).toHaveLength(1);
    expect(sched.occ).toBe('Occ 2');

    // Reject upcoming check-in on future date/time
    await expect(
      performScheduleGatedCheckIn(uid, {
        courseCode: 'WIA2003',
        courseName: 'Probability & Statistics',
        sessionType: 'tutorial',
        sessionDate: '2099-12-30',
        startTime: '10:00',
        endTime: '12:00',
        allowEarlyMinutes: 0,
        lateAfterMinutes: 15,
        timezone: 'Asia/Kuala_Lumpur',
        status: 'present',
        allowManualOverride: false,
      })
    ).rejects.toThrow(/belum dibuka/i);

    // Reject closed check-in when manualOverrideAllowed = false
    await expect(
      performScheduleGatedCheckIn(uid, {
        courseCode: 'WIA2003',
        courseName: 'Probability & Statistics',
        sessionType: 'tutorial',
        sessionDate: '2020-01-05',
        startTime: '08:00',
        endTime: '09:00',
        allowEarlyMinutes: 0,
        lateAfterMinutes: 15,
        timezone: 'Asia/Kuala_Lumpur',
        status: 'present',
        allowManualOverride: false,
      })
    ).rejects.toThrow(/sudah ditutup/i);

    // Accept active check-in & auto-downgrade 'present' -> 'late' when >10 mins past start
    const activeRes = await performScheduleGatedCheckIn(uid, {
      scheduleId: sched.id,
      courseCode: 'WIA2003',
      courseName: 'Probability & Statistics',
      sessionType: 'tutorial',
      occ: 'Occ 2',
      sessionDate: partsNow.ymd,
      status: 'present',
      note: 'On tutorial',
    });

    expect(activeRes.window.state).toBe('active');
    expect(activeRes.record.status).toBe('late');
    expect(activeRes.reward?.awarded).toBe(true);

    // Idempotent reward test
    const dupReward = awardLmsActionReward(uid, {
      actionKey: 'mod_complete_777',
      type: 'module_completion',
      xpDelta: 15,
      coinsDelta: 5,
      reason: 'Completed mod 777',
    });
    expect(dupReward.awarded).toBe(true);

    const secondSameReward = awardLmsActionReward(uid, {
      actionKey: 'mod_complete_777',
      type: 'module_completion',
      xpDelta: 15,
      coinsDelta: 5,
      reason: 'Completed mod 777',
    });
    expect(secondSameReward.awarded).toBe(false);
    expect(getUserProfile(uid)!.xp).toBeGreaterThanOrEqual(27);

    expect(deleteAttendanceSchedule(uid, sched.id)).toBe(true);
    expect(listAttendanceSchedules(uid)).toHaveLength(0);
  });

  it('normalizes >8 courses in gradebook, rubrics in assignment submission, quizzes, mod_page HTML, restricted groups, and notifications', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (_url, init) => {
      const bodyStr = String(init?.body || '');

      if (bodyStr.includes('gradereport_user_get_grade_items')) {
        const courseMatch = /courseid=(\d+)/.exec(bodyStr);
        const cid = courseMatch ? Number(courseMatch[1]) : 1;
        return new Response(
          JSON.stringify({
            usergrades: [
              {
                gradeitems: [
                  { id: cid * 100, itemtype: 'category', categoryid: 9, itemname: 'Coursework' },
                  {
                    id: cid * 100 + 1,
                    itemtype: 'mod',
                    itemmodule: 'assign',
                    categoryid: 9,
                    itemname: `Lab ${cid}`,
                    gradeformatted: '18.00',
                    percentageformatted: '90.00 %',
                    weightformatted: '20.00 %',
                    rangeformatted: '0–20',
                    grademax: 20,
                    graderaw: 18,
                    grademin: 0,
                    feedback: 'Bagus',
                  },
                ],
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }

      if (bodyStr.includes('mod_assign_get_submission_status')) {
        return new Response(
          JSON.stringify({
            lastattempt: {
              submission: { status: 'submitted', plugins: [] },
              gradingstatus: 'graded',
              canedit: false,
              cansubmit: false,
            },
            feedback: {
              gradefordisplay: '19 / 20',
              plugins: [
                {
                  type: 'comments',
                  editorfields: [{ text: '<p>Great analysis</p>' }],
                  rubric: {
                    criteria: [
                      {
                        id: 1,
                        description: 'Code Quality',
                        score: 10,
                        maxscore: 10,
                        remark: 'Clean',
                        levels: [{ score: 10, definition: 'Excellent' }],
                      },
                    ],
                  },
                },
              ],
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }

      if (bodyStr.includes('mod_quiz_get_quizzes_by_courses')) {
        return new Response(
          JSON.stringify({
            quizzes: [
              {
                id: 501,
                coursemodule: 5501,
                course: 1,
                name: 'Midterm Quiz',
                intro: '<p>Chapters 1-4</p>',
                timeopen: 1700000000,
                timeclose: 1700500000,
                timelimit: 1800,
                attempts: 2,
                grade: 25,
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }

      if (bodyStr.includes('mod_quiz_get_user_attempts')) {
        return new Response(JSON.stringify({ exception: 'accessexception', errorcode: 'accessexception', message: 'Restricted' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }

      if (bodyStr.includes('mod_quiz_get_user_best_grade')) {
        return new Response(JSON.stringify({ hasgrade: true, grade: 22.5 }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }

      if (bodyStr.includes('core_course_get_contents')) {
        return new Response(
          JSON.stringify([
            {
              id: 10,
              name: 'Week 1',
              summary: '',
              modules: [
                {
                  id: 301,
                  name: 'Course Syllabus Page',
                  modname: 'page',
                  completiondata: { state: 1 },
                  contents: [
                    {
                      filename: 'index.html',
                      content: '<h1>Welcome</h1><p>Week 1 notes</p>',
                      fileurl: '',
                      filesize: 32,
                      mimetype: 'text/html',
                    },
                  ],
                },
                {
                  id: 302,
                  name: 'External Reference',
                  modname: 'url',
                  contents: [{ type: 'url', fileurl: 'https://um.edu.my/syllabus', filename: 'link' }],
                },
              ],
            },
          ]),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }

      if (bodyStr.includes('core_group_get_course_user_groups')) {
        return new Response(
          JSON.stringify({
            groups: [{ id: 88, name: 'OCC 2 Tutorial', description: 'Tuesday Tutorial' }],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }

      if (
        bodyStr.includes('core_group_get_group_members') ||
        bodyStr.includes('core_enrol_get_enrolled_users')
      ) {
        return new Response(
          JSON.stringify({
            exception: 'required_capability_exception',
            errorcode: 'nopermission',
            message: 'No permission to view members',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }

      if (bodyStr.includes('message_popup_get_popup_notifications')) {
        return new Response(
          JSON.stringify({
            notifications: [
              {
                id: 9001,
                subject: 'Assignment Graded',
                smallmessage: 'Lab 1 graded: 18/20',
                fullmessage: 'Your Lab 1 has been graded.',
                component: 'mod_assign',
                eventtype: 'assign_notification',
                timecreated: 1700000100,
                read: false,
                contexturl: 'https://spectrum.example.my/mod/assign/view.php?id=10',
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }

      if (bodyStr.includes('core_message_get_conversations')) {
        return new Response(JSON.stringify({ conversations: [] }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }

      return new Response(JSON.stringify({}), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });

    const twelveCourses = Array.from({ length: 12 }, (_, idx) => ({
      moodleCourseId: idx + 1,
      shortname: `WIA10${idx + 1}`,
      fullname: `Course ${idx + 1}`,
      courseUrl: `https://spectrum.example.my/course/view.php?id=${idx + 1}`,
    }));

    const grades = await getMoodleGradesOverview(
      'https://spectrum.example.my',
      'tok',
      42,
      twelveCourses
    );
    const assignGrades = grades.filter((g) => g.itemModule === 'assign');
    expect(assignGrades).toHaveLength(12);
    expect(assignGrades[0].weightFormatted).toBe('20.00 %');
    expect(assignGrades[0].categoryName).toBe('Coursework');

    const submission = await getMoodleAssignmentSubmission(
      'https://spectrum.example.my',
      'tok',
      99,
      42
    );
    expect(submission.rubricCriteria).toHaveLength(1);
    expect(submission.rubricCriteria![0].description).toBe('Code Quality');
    expect(submission.rubricCriteria![0].score).toBe(10);

    const quizzes = await getMoodleQuizzesOverview(
      'https://spectrum.example.my',
      'tok',
      [twelveCourses[0]],
      42
    );
    expect(quizzes).toHaveLength(1);
    expect(quizzes[0].bestGrade).toBe(22.5);
    expect(quizzes[0].gradeMax).toBe(25);
    expect(quizzes[0].attemptsCount).toBeUndefined(); // fell back gracefully on permission error

    const contents = await getMoodleCourseContents('https://spectrum.example.my', 'tok', 1);
    expect(contents[0].modules[0].completed).toBe(true);
    expect(contents[0].modules[0].pageContentHtml).toContain('<h1>Welcome</h1>');
    expect(contents[0].modules[1].externalUrl).toBe('https://um.edu.my/syllabus');

    const groups = await getMoodleCourseGroupsWithMembers(
      'https://spectrum.example.my',
      'tok',
      42,
      [twelveCourses[0]]
    );
    expect(groups).toHaveLength(1);
    expect(groups[0].name).toBe('OCC 2 Tutorial');
    expect(groups[0].membersRestricted).toBe(true);

    const notifications = await getMoodleNotifications('https://spectrum.example.my', 'tok', 42);
    expect(notifications).toHaveLength(1);
    expect(notifications[0].subject).toBe('Assignment Graded');
    expect(notifications[0].isRead).toBe(false);
  });
});
