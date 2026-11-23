import dns from 'dns/promises';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  autoCheckInMoodleAttendance,
  classifyAttendanceSessionType,
  extractOccLabel,
  getMoodleAttendanceOverview,
  MoodleApiError,
  sessionMatchesTutorialOcc,
  submitMoodleAttendance,
} from '../lib/moodle';

describe('Moodle Attendance Overview & Submit Fixes', () => {
  beforeEach(() => {
    vi.spyOn(dns, 'lookup').mockResolvedValue([{ address: '93.184.216.34', family: 4 }] as any);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('does not mark open self-mark sessions without studentpassword as password-protected and sets canEdit/statusId', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (_url, init) => {
      const bodyStr = String(init?.body || '');
      if (bodyStr.includes('core_group_get_course_user_groups')) {
        return new Response(JSON.stringify({ groups: [] }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (bodyStr.includes('mod_attendance_get_courses_with_today_sessions')) {
        return new Response(
          JSON.stringify([
            {
              id: 101,
              shortname: 'CS101',
              fullname: 'Algoritma',
              attendance_instances: [
                {
                  id: 10,
                  cmid: 55,
                  name: 'Presensi Kuliah',
                  today_sessions: [
                    {
                      id: 901,
                      sessdate: Math.floor(Date.now() / 1000),
                      duration: 3600,
                      studentscanmark: true,
                      studentpassword: '',
                      statusid: 2,
                      statuses: [
                        { id: 1, acronym: 'H', description: 'Hadir' },
                        { id: 2, acronym: 'I', description: 'Izin' },
                      ],
                    },
                    {
                      id: 902,
                      sessdate: Math.floor(Date.now() / 1000) + 3600,
                      duration: 3600,
                      studentscanmark: true,
                      studentpassword: null,
                      statusid: 0,
                      statuses: [
                        { id: 1, acronym: 'H', description: 'Hadir' },
                        { id: 2, acronym: 'I', description: 'Izin' },
                      ],
                    },
                  ],
                },
              ],
            },
          ]),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (bodyStr.includes('core_course_get_contents')) {
        return new Response(JSON.stringify([]), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      throw new Error(`Unexpected call: ${bodyStr}`);
    });

    const overview = await getMoodleAttendanceOverview('https://lms.example.ac.id', 'tok123', 7, [
      { moodleCourseId: 101, shortname: 'CS101', fullname: 'Algoritma' },
    ]);

    expect(overview.wsSupported).toBe(true);
    expect(overview.sessions).toHaveLength(2);

    const openSession = overview.sessions.find((s) => s.sessionId === 902)!;
    expect(openSession.hasPassword).toBe(false);
    expect(openSession.canTakeAttendance).toBe(true);
    expect(openSession.canEdit).toBe(true);
    expect(openSession.statusId).toBeNull();

    const markedSession = overview.sessions.find((s) => s.sessionId === 901)!;
    expect(markedSession.hasPassword).toBe(false);
    expect(markedSession.canTakeAttendance).toBe(false);
    expect(markedSession.canEdit).toBe(true);
    expect(markedSession.statusId).toBe(2);
    expect(markedSession.statusLabel).toBe('Izin');
  });

  it('prioritizes open and current sessions instead of cutting off after oldest 15 week-1 sessions', async () => {
    const nowSec = Math.floor(Date.now() / 1000);
    // Generate 35 old sessions in ascending order, plus 1 open session at the end
    const oldSessions = Array.from({ length: 35 }, (_, i) => ({
      id: 100 + i,
      sessdate: nowSec - (60 - i) * 86400,
      duration: 3600,
      studentscanmark: false,
      statuses: [{ id: 1, acronym: 'H', description: 'Hadir' }],
      attendance_log: [],
    }));
    const todayOpenSession = {
      id: 999,
      sessdate: nowSec,
      duration: 3600,
      studentscanmark: true,
      statuses: [{ id: 1, acronym: 'H', description: 'Hadir' }],
      attendance_log: [],
    };

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (_url, init) => {
      const bodyStr = String(init?.body || '');
      if (bodyStr.includes('core_group_get_course_user_groups')) {
        return new Response(JSON.stringify({ groups: [] }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (bodyStr.includes('mod_attendance_get_courses_with_today_sessions')) {
        return new Response(JSON.stringify([]), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (bodyStr.includes('core_course_get_contents')) {
        return new Response(
          JSON.stringify([
            {
              id: 1,
              name: 'Topik 1',
              visible: 1,
              modules: [
                {
                  id: 500,
                  instance: 88,
                  name: 'Presensi Semester',
                  modname: 'attendance',
                  visible: 1,
                },
              ],
            },
          ]),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (bodyStr.includes('mod_attendance_get_sessions')) {
        return new Response(JSON.stringify([...oldSessions, todayOpenSession]), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      throw new Error(`Unexpected call: ${bodyStr}`);
    });

    const overview = await getMoodleAttendanceOverview('https://lms.example.ac.id', 'tok123', 7, [
      { moodleCourseId: 101, shortname: 'CS101', fullname: 'Algoritma' },
    ]);

    expect(overview.sessions[0].sessionId).toBe(999);
    expect(overview.sessions[0].canTakeAttendance).toBe(true);
    expect(overview.sessions.length).toBe(36);
  });

  it('retries mod_attendance_update_user_status without password when password triggers invalidparameter', async () => {
    const calls: string[] = [];

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (_url, init) => {
      const bodyStr = String(init?.body || '');
      calls.push(bodyStr);
      if (calls.length === 1) {
        expect(bodyStr).toContain('password=rahasia');
        return new Response(
          JSON.stringify({
            exception: 'invalid_parameter_exception',
            errorcode: 'invalidparameter',
            message: 'Invalid parameter value detected',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      expect(bodyStr).not.toContain('password=');
      return new Response(JSON.stringify(null), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });

    const res = await submitMoodleAttendance({
      baseUrl: 'https://lms.example.ac.id',
      token: 'tok123',
      moodleUserId: 7,
      sessionId: 901,
      statusId: 1,
      password: 'rahasia',
    });

    expect(calls).toHaveLength(2);
    expect(res).toEqual({ ok: true, sessionId: 901, statusId: 1 });
  });

  it('formats Moodle accessexception into 403 MoodleApiError guiding user to Simpan di Web', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          exception: 'webservice_access_exception',
          errorcode: 'accessexception',
          message: 'Access control exception',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );

    await expect(
      submitMoodleAttendance({
        baseUrl: 'https://lms.example.ac.id',
        token: 'tok123',
        moodleUserId: 7,
        sessionId: 901,
        statusId: 1,
      })
    ).rejects.toMatchObject({
      name: 'MoodleApiError',
      errorcode: 'accessexception',
      statusCode: 403,
    });
  });

  it('rejects invalid sessionId or statusId cleanly', async () => {
    await expect(
      submitMoodleAttendance({
        baseUrl: 'https://lms.example.ac.id',
        token: 'tok123',
        moodleUserId: 7,
        sessionId: 0,
        statusId: 1,
      })
    ).rejects.toBeInstanceOf(MoodleApiError);
  });

  it('extracts and matches Tutorial Occ labels flexibly while excluding other Occs/groups', () => {
    expect(extractOccLabel('WIA1005 Tutorial Occ 2 - Week 4')).toBe('Tutorial Occ 2');
    expect(extractOccLabel('Attendance (Occurrence 3)')).toBe('Occurrence 3');
    expect(extractOccLabel('Occ1 Lab Session')).toBe('Occ1');

    expect(
      sessionMatchesTutorialOcc('Occ 2', {
        groupId: 22,
        groupName: 'Tutorial Occurrence 2',
        isMyGroup: true,
      })
    ).toBe(true);

    expect(
      sessionMatchesTutorialOcc('Occ 2', {
        groupId: 21,
        groupName: 'Occ 1',
        isMyGroup: false,
      })
    ).toBe(false);

    // Common all-students lecture session without competing Occ tag stays visible
    expect(
      sessionMatchesTutorialOcc('Occ 2', {
        groupId: 0,
        groupName: null,
        description: 'Lecture Week 5',
        isMyGroup: true,
      })
    ).toBe(true);

    // Session with groupId > 0 but unknown groupName/isMyGroup (and no conflicting Occ tag) stays visible
    expect(
      sessionMatchesTutorialOcc('Occ 2', {
        groupId: 45,
        groupName: null,
        description: 'Tutorial Week 6',
      })
    ).toBe(true);
  });

  it('tags userGroups and prioritizes user Tutorial Occ sessions in getMoodleAttendanceOverview', async () => {
    const nowSec = Math.floor(Date.now() / 1000);
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (_url, init) => {
      const bodyStr = String(init?.body || '');
      if (bodyStr.includes('core_group_get_course_user_groups')) {
        return new Response(
          JSON.stringify({ groups: [{ id: 12, name: 'Tutorial Occ 2' }] }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (bodyStr.includes('mod_attendance_get_courses_with_today_sessions')) {
        return new Response(JSON.stringify([]), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (bodyStr.includes('core_course_get_contents')) {
        return new Response(
          JSON.stringify([
            {
              id: 1,
              name: 'Attendance',
              visible: 1,
              modules: [
                {
                  id: 700,
                  instance: 99,
                  name: 'Tutorial Attendance',
                  modname: 'attendance',
                  visible: 1,
                },
              ],
            },
          ]),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (bodyStr.includes('mod_attendance_get_sessions')) {
        return new Response(
          JSON.stringify([
            {
              id: 501,
              groupid: 11,
              groupname: 'Tutorial Occ 1',
              sessdate: nowSec,
              duration: 3600,
              studentscanmark: true,
              description: 'Tutorial Occ 1',
              statuses: [{ id: 1, acronym: 'P', description: 'Present' }],
            },
            {
              id: 502,
              groupid: 12,
              sessdate: nowSec - 300,
              duration: 3600,
              studentscanmark: true,
              description: 'Week 3 session',
              statuses: [{ id: 1, acronym: 'P', description: 'Present' }],
            },
          ]),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      throw new Error(`Unexpected call: ${bodyStr}`);
    });

    const overview = await getMoodleAttendanceOverview('https://lms.example.ac.id', 'tok123', 7, [
      { moodleCourseId: 202, shortname: 'WIA1005', fullname: 'Algorithms' },
    ]);

    expect(overview.userGroups).toEqual([
      { courseId: 202, groupId: 12, name: 'Tutorial Occ 2' },
    ]);
    expect(overview.sessions[0].sessionId).toBe(502);
    expect(overview.sessions[0].isMyGroup).toBe(true);
    expect(overview.sessions[0].groupName).toBe('Tutorial Occ 2');
    expect(overview.sessions[1].sessionId).toBe(501);
    expect(overview.sessions[1].isMyGroup).toBe(false);
  });

  it('autoCheckInMoodleAttendance submits only sessions matching Tutorial Occ and student group', async () => {
    const nowSec = Math.floor(Date.now() / 1000);
    const submittedSessionIds: number[] = [];

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (_url, init) => {
      const bodyStr = String(init?.body || '');
      if (bodyStr.includes('core_group_get_course_user_groups')) {
        return new Response(JSON.stringify({ groups: [] }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (bodyStr.includes('mod_attendance_get_courses_with_today_sessions')) {
        return new Response(
          JSON.stringify([
            {
              id: 202,
              shortname: 'WIA1005',
              fullname: 'Algorithms',
              attendance_instances: [
                {
                  id: 99,
                  cmid: 700,
                  name: 'Tutorial Attendance',
                  today_sessions: [
                    {
                      id: 601,
                      groupid: 0,
                      description: 'Tutorial Occ 1',
                      sessdate: nowSec,
                      duration: 3600,
                      studentscanmark: true,
                      statuses: [{ id: 1, acronym: 'P', description: 'Present' }],
                    },
                    {
                      id: 602,
                      groupid: 0,
                      description: 'Tutorial Occ 2',
                      sessdate: nowSec,
                      duration: 3600,
                      studentscanmark: true,
                      statuses: [{ id: 1, acronym: 'P', description: 'Present' }],
                    },
                  ],
                },
              ],
            },
          ]),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (bodyStr.includes('core_course_get_contents')) {
        return new Response(JSON.stringify([]), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (bodyStr.includes('mod_attendance_update_user_status')) {
        const params = new URLSearchParams(bodyStr);
        submittedSessionIds.push(Number(params.get('sessionid')));
        return new Response(JSON.stringify(null), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      throw new Error(`Unexpected call: ${bodyStr}`);
    });

    const autoRes = await autoCheckInMoodleAttendance({
      baseUrl: 'https://lms.example.ac.id',
      token: 'tok123',
      moodleUserId: 7,
      courses: [{ moodleCourseId: 202, shortname: 'WIA1005', fullname: 'Algorithms' }],
      occByCourse: { 202: 'Occ 2' },
      onlyMyGroup: true,
    });

    expect(autoRes.totalOpen).toBe(1);
    expect(autoRes.submittedCount).toBe(1);
    expect(submittedSessionIds).toEqual([602]);
  });

  it('classifies Lecture vs Tutorial sessions cleanly and separates autoCheckIn by sessionType', async () => {
    expect(
      classifyAttendanceSessionType({ activityName: 'Lecture Attendance', description: 'Week 4' })
    ).toBe('lecture');
    expect(
      classifyAttendanceSessionType({ activityName: 'Presensi Kuliah', description: 'Minggu 5' })
    ).toBe('lecture');
    expect(
      classifyAttendanceSessionType({ activityName: 'Tutorial Attendance', description: 'Occ 2' })
    ).toBe('tutorial');
    expect(
      classifyAttendanceSessionType({ activityName: 'Lab Amali', description: 'Week 2' })
    ).toBe('tutorial');
    expect(
      classifyAttendanceSessionType({ activityName: 'Attendance', groupName: 'Occ 3', groupId: 14 })
    ).toBe('tutorial');
    expect(
      classifyAttendanceSessionType({ activityName: 'Attendance', description: 'Regular session' })
    ).toBe('lecture');
    expect(
      classifyAttendanceSessionType({ activityName: 'Attendance', sectionName: 'Tutorial' })
    ).toBe('tutorial');
    expect(
      classifyAttendanceSessionType({ activityName: 'Tut1', description: 'Week 3' })
    ).toBe('tutorial');
    expect(
      classifyAttendanceSessionType({ activityName: 'Lab2', description: 'Week 3' })
    ).toBe('tutorial');
    expect(
      classifyAttendanceSessionType({ activityName: 'Lect1', description: 'Week 3' })
    ).toBe('lecture');

    const nowSec = Math.floor(Date.now() / 1000);
    const submittedByMode: number[] = [];

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (_url, init) => {
      const bodyStr = String(init?.body || '');
      if (bodyStr.includes('core_group_get_course_user_groups')) {
        return new Response(JSON.stringify({ groups: [] }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (bodyStr.includes('mod_attendance_get_courses_with_today_sessions')) {
        return new Response(
          JSON.stringify([
            {
              id: 303,
              shortname: 'WIA1006',
              fullname: 'Machine Learning',
              attendance_instances: [
                {
                  id: 11,
                  cmid: 711,
                  name: 'Lecture Attendance',
                  today_sessions: [
                    {
                      id: 701,
                      groupid: 0,
                      description: 'Lecture Week 6',
                      sessdate: nowSec,
                      duration: 3600,
                      studentscanmark: true,
                      statuses: [{ id: 1, acronym: 'P', description: 'Present' }],
                    },
                  ],
                },
                {
                  id: 12,
                  cmid: 712,
                  name: 'Tutorial Attendance',
                  today_sessions: [
                    {
                      id: 702,
                      groupid: 0,
                      description: 'Tutorial Occ 1',
                      sessdate: nowSec,
                      duration: 3600,
                      studentscanmark: true,
                      statuses: [{ id: 1, acronym: 'P', description: 'Present' }],
                    },
                    {
                      id: 703,
                      groupid: 0,
                      description: 'Tutorial Occ 2',
                      sessdate: nowSec,
                      duration: 3600,
                      studentscanmark: true,
                      statuses: [{ id: 1, acronym: 'P', description: 'Present' }],
                    },
                  ],
                },
              ],
            },
          ]),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (bodyStr.includes('core_course_get_contents')) {
        return new Response(JSON.stringify([]), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (bodyStr.includes('mod_attendance_update_user_status')) {
        const params = new URLSearchParams(bodyStr);
        submittedByMode.push(Number(params.get('sessionid')));
        return new Response(JSON.stringify(null), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      throw new Error(`Unexpected call: ${bodyStr}`);
    });

    const lecRes = await autoCheckInMoodleAttendance({
      baseUrl: 'https://lms.example.ac.id',
      token: 'tok123',
      moodleUserId: 7,
      courses: [{ moodleCourseId: 303, shortname: 'WIA1006', fullname: 'Machine Learning' }],
      occByCourse: { 303: 'Occ 2' },
      sessionType: 'lecture',
    });

    expect(lecRes.totalOpen).toBe(1);
    expect(lecRes.submittedCount).toBe(1);
    expect(submittedByMode).toEqual([701]);

    submittedByMode.length = 0;

    const tutRes = await autoCheckInMoodleAttendance({
      baseUrl: 'https://lms.example.ac.id',
      token: 'tok123',
      moodleUserId: 7,
      courses: [{ moodleCourseId: 303, shortname: 'WIA1006', fullname: 'Machine Learning' }],
      occByCourse: { 303: 'Occ 2' },
      sessionType: 'tutorial',
    });

    expect(tutRes.totalOpen).toBe(1);
    expect(tutRes.submittedCount).toBe(1);
    expect(submittedByMode).toEqual([703]);
  });

  it('does not mark Tutorial Occ sessions as isMyGroup=false when user only belongs to a non-tutorial group like Lecture Section A', async () => {
    const nowSec = Math.floor(Date.now() / 1000);
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (_url, init) => {
      const bodyStr = String(init?.body || '');
      if (bodyStr.includes('core_group_get_course_user_groups')) {
        return new Response(
          JSON.stringify({ groups: [{ id: 88, name: 'Lecture Section A' }] }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (bodyStr.includes('mod_attendance_get_courses_with_today_sessions')) {
        return new Response(JSON.stringify([]), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (bodyStr.includes('core_course_get_contents')) {
        return new Response(
          JSON.stringify([
            {
              id: 1,
              name: 'Attendance',
              visible: 1,
              modules: [
                {
                  id: 705,
                  instance: 105,
                  name: 'Tutorial Attendance',
                  modname: 'attendance',
                  visible: 1,
                },
              ],
            },
          ]),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (bodyStr.includes('mod_attendance_get_sessions')) {
        return new Response(
          JSON.stringify([
            {
              id: 801,
              groupid: 11,
              groupname: 'Tutorial Occ 1',
              sessdate: nowSec,
              duration: 3600,
              studentscanmark: true,
              description: 'Tutorial Occ 1',
              statuses: [{ id: 1, acronym: 'P', description: 'Present' }],
            },
            {
              id: 802,
              groupid: 12,
              groupname: 'Tutorial Occ 2',
              sessdate: nowSec,
              duration: 3600,
              studentscanmark: true,
              description: 'Tutorial Occ 2',
              statuses: [{ id: 1, acronym: 'P', description: 'Present' }],
            },
          ]),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      throw new Error(`Unexpected call: ${bodyStr}`);
    });

    const overview = await getMoodleAttendanceOverview('https://lms.example.ac.id', 'tok123', 7, [
      { moodleCourseId: 404, shortname: 'WIA2001', fullname: 'Database' },
    ]);

    expect(overview.sessions).toHaveLength(2);
    expect(overview.sessions.every((s) => s.isMyGroup === undefined)).toBe(true);
  });
});
