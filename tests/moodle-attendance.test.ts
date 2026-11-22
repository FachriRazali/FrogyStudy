import dns from 'dns/promises';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  getMoodleAttendanceOverview,
  MoodleApiError,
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
    expect(overview.sessions.length).toBe(30);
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
});
