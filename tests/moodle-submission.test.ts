import dns from 'dns/promises';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  getMoodleAssignmentSubmission,
  MoodleApiError,
  submitMoodleAssignment,
  uploadMoodleDraftFile,
} from '../lib/moodle';

describe('Moodle Assignment Submission Reliability', () => {
  beforeEach(() => {
    vi.spyOn(dns, 'lookup').mockResolvedValue([{ address: '93.184.216.34', family: 4 }] as any);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('extracts allowOnlineText, allowFileUpload, and locked from submission status', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          lastattempt: {
            cansubmit: true,
            canedit: true,
            locked: false,
            gradingstatus: 'notgraded',
            submission: {
              status: 'draft',
              timemodified: 1700000000,
              plugins: [
                {
                  type: 'file',
                  fileareas: [
                    {
                      files: [
                        {
                          filename: 'laporan.pdf',
                          fileurl: 'https://lms.example.ac.id/webservice/pluginfile.php/1/laporan.pdf',
                          filesize: 12345,
                          mimetype: 'application/pdf',
                          timemodified: 1700000000,
                        },
                      ],
                    },
                  ],
                },
              ],
            },
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );

    const status = await getMoodleAssignmentSubmission('https://lms.example.ac.id', 'tok123', 42, 7);
    expect(status.status).toBe('draft');
    expect(status.allowOnlineText).toBe(false);
    expect(status.allowFileUpload).toBe(true);
    expect(status.locked).toBe(false);
    expect(status.submittedFiles).toHaveLength(1);
    expect(status.submittedFiles[0].filename).toBe('laporan.pdf');
  });

  it('rejects 0-byte file uploads cleanly', async () => {
    await expect(
      uploadMoodleDraftFile('https://lms.example.ac.id', 'tok123', 'empty.pdf', Buffer.alloc(0), 'application/pdf')
    ).rejects.toThrow(/kosong/i);
  });

  it('surfaces error messages from Moodle array upload responses', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify([{ error: 'File type not accepted' }]), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    );

    await expect(
      uploadMoodleDraftFile('https://lms.example.ac.id', 'tok123', 'bad.exe', Buffer.from('abc'), 'application/octet-stream')
    ).rejects.toThrow('File type not accepted');
  });

  it('throws MoodleApiError when mod_assign_save_submission returns a warning', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (_url, init) => {
      const bodyStr = String(init?.body || '');
      if (bodyStr.includes('mod_assign_save_submission')) {
        return new Response(
          JSON.stringify([{ warningcode: 'couldnotsave', message: 'Submission deadline has passed' }]),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response(JSON.stringify({}), { status: 200 });
    });

    await expect(
      submitMoodleAssignment({
        baseUrl: 'https://lms.example.ac.id',
        token: 'tok123',
        assignId: 42,
        moodleUserId: 7,
        onlineText: 'Jawaban saya',
        finalize: false,
      })
    ).rejects.toThrow(/Submission deadline has passed/);
  });

  it('allows finalizing an existing Moodle draft without re-uploading a new file', async () => {
    let statusCalls = 0;
    let submitForGradingCalled = false;

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (_url, init) => {
      const bodyStr = String(init?.body || '');
      if (bodyStr.includes('mod_assign_get_submission_status')) {
        statusCalls += 1;
        return new Response(
          JSON.stringify({
            lastattempt: {
              cansubmit: true,
              canedit: true,
              locked: false,
              gradingstatus: 'notgraded',
              submission: {
                status: statusCalls === 1 ? 'draft' : 'submitted',
                plugins: [
                  {
                    type: 'file',
                    fileareas: [
                      {
                        files: [
                          {
                            filename: 'draft.pdf',
                            fileurl: 'https://lms.example.ac.id/draft.pdf',
                            filesize: 2048,
                            mimetype: 'application/pdf',
                          },
                        ],
                      },
                    ],
                  },
                ],
              },
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (bodyStr.includes('mod_assign_submit_for_grading')) {
        submitForGradingCalled = true;
        return new Response(JSON.stringify([]), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      throw new Error(`Unexpected call: ${bodyStr}`);
    });

    const result = await submitMoodleAssignment({
      baseUrl: 'https://lms.example.ac.id',
      token: 'tok123',
      assignId: 42,
      moodleUserId: 7,
      onlineText: '',
      finalize: true,
    });

    expect(submitForGradingCalled).toBe(true);
    expect(result.submitted).toBe(true);
    expect(result.finalized).toBe(true);
    expect(result.submission.status).toBe('submitted');
  });

  it('reports error when mod_assign_submit_for_grading fails and status stays draft', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (_url, init) => {
      const bodyStr = String(init?.body || '');
      if (bodyStr.includes('mod_assign_save_submission')) {
        return new Response(JSON.stringify([]), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (bodyStr.includes('mod_assign_submit_for_grading')) {
        return new Response(
          JSON.stringify({
            exception: 'moodle_exception',
            errorcode: 'accessexception',
            message: 'Access control exception',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (bodyStr.includes('mod_assign_get_submission_status')) {
        return new Response(
          JSON.stringify({
            lastattempt: {
              cansubmit: true,
              canedit: true,
              locked: false,
              gradingstatus: 'notgraded',
              submission: { status: 'draft', plugins: [] },
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response(JSON.stringify({}), { status: 200 });
    });

    await expect(
      submitMoodleAssignment({
        baseUrl: 'https://lms.example.ac.id',
        token: 'tok123',
        assignId: 42,
        moodleUserId: 7,
        onlineText: 'Jawaban final',
        finalize: true,
      })
    ).rejects.toBeInstanceOf(MoodleApiError);
  });
});
