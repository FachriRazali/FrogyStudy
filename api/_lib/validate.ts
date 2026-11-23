import { z } from 'zod';

export const MAX_NOTES_BYTES = 200 * 1024;
export const MAX_CONTENT_TEXT_BYTES = 200 * 1024;
export const MAX_FOLDER_NAME_LEN = 60;

export class ValidationError extends Error {
  statusCode: number;
  constructor(message: string, statusCode = 400) {
    super(message);
    this.name = 'ValidationError';
    this.statusCode = statusCode;
  }
}

export function parseWithSchema<T>(schema: z.ZodType<T>, rawBody: unknown): T {
  let payload = rawBody;
  if (typeof payload === 'string') {
    if (Buffer.byteLength(payload, 'utf8') > 1_024 * 1024) {
      throw new ValidationError('Ukuran payload permintaan melebihi batas maksimal (1 MB).', 413);
    }
    try {
      payload = JSON.parse(payload);
    } catch {
      throw new ValidationError('Format JSON permintaan tidak valid.');
    }
  }

  const parsed = schema.safeParse(payload);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0];
    throw new ValidationError(firstIssue?.message || 'Data permintaan tidak valid.');
  }
  return parsed.data;
}

export const FolderCreateSchema = z
  .object({
    name: z
      .string({ error: 'Nama folder wajib diisi.' })
      .trim()
      .min(1, 'Nama folder tidak boleh kosong.')
      .max(MAX_FOLDER_NAME_LEN, `Nama folder maksimal ${MAX_FOLDER_NAME_LEN} karakter.`),
    color: z
      .string()
      .regex(/^#[0-9A-Fa-f]{6}$/, 'Format warna folder tidak valid.')
      .optional(),
  })
  .strict();

export const NoteCreateSchema = z
  .object({
    title: z
      .string({ error: 'Judul catatan wajib diisi.' })
      .trim()
      .min(1, 'Judul catatan tidak boleh kosong.')
      .max(160, 'Judul catatan maksimal 160 karakter.'),
    content: z
      .string()
      .refine((v) => Buffer.byteLength(v, 'utf8') <= MAX_NOTES_BYTES, {
        message: 'Isi catatan melebihi batas maksimal 200 KB.',
      })
      .optional(),
    folderId: z.string().trim().max(128).nullable().optional(),
  })
  .strict();

export const FileMoveFolderSchema = z
  .object({
    folderId: z.string().trim().max(128).nullable(),
  })
  .strict();

export const FileStatusUpdateSchema = z
  .object({
    status: z.enum(['UNREAD', 'IN_PROGRESS', 'COMPLETED'], {
      error: 'Status materi harus UNREAD, IN_PROGRESS, atau COMPLETED.',
    }),
  })
  .strict();

export const FileNotesUpdateSchema = z
  .object({
    notes: z
      .string({ error: 'Catatan wajib berupa teks.' })
      .refine((v) => Buffer.byteLength(v, 'utf8') <= MAX_NOTES_BYTES, {
        message: 'Catatan melebihi batas maksimal 200 KB.',
      }),
  })
  .strict();

export const WorkspaceSaveSchema = z
  .object({
    pages: z
      .array(
        z
          .object({
            id: z.string().trim().min(1).max(128),
            fileId: z.string().trim().min(1).max(128).optional(),
            userId: z.string().trim().max(128).optional(),
            target: z.enum(['note', 'material']).optional(),
            orderIndex: z.number().int().min(0).max(500).optional(),
            afterPdfPage: z.number().int().min(0).max(2000).optional(),
            pdfPageNumber: z.number().int().min(0).max(2000).optional(),
            paperStyle: z.enum(['blank', 'lined', 'grid', 'dotted']).optional(),
            strokes: z.array(z.unknown()).max(5000).optional(),
          })
          .passthrough()
      )
      .max(150),
  })
  .strict();

export const ShopBuySchema = z
  .object({
    itemId: z.string({ error: 'ID item wajib diisi.' }).trim().min(1).max(128),
  })
  .strict();

export const ShopEquipSchema = z
  .object({
    itemId: z.string().trim().max(128).nullable().optional(),
    unequipCategory: z.enum(['Hat', 'Glasses', 'Background', 'Mascot']).nullable().optional(),
  })
  .strict();

export const QuestTriggerSchema = z
  .object({
    questKey: z.enum(['daily_checkin', 'focus_sprint'], {
      error: 'Quest key tidak valid.',
    }),
  })
  .strict();

export const FocusStartSchema = z
  .object({
    durationMinutes: z.number().int().min(1).max(180).default(25),
    subjectName: z.string().trim().max(60).optional(),
  })
  .strict();

export const FocusCompleteSchema = z
  .object({
    sessionId: z.string({ error: 'ID sesi fokus wajib diisi.' }).trim().min(1).max(128),
  })
  .strict();

export const ArenaRewardSchema = z
  .object({
    mode: z.enum(['flashcards', 'quiz', 'hunter', 'boss']).default('quiz'),
    totalItems: z.number().int().min(1).max(40).default(5),
    correctCount: z.number().int().min(0).max(40).default(0),
    hunterDefeated: z.boolean().optional(),
    bossDefeated: z.boolean().optional(),
  })
  .strict();

export const LobbyPresenceSchema = z
  .object({
    zoneId: z.enum(['library', 'cafe', 'sakura', 'pavilion', 'observatory']).optional(),
    seatIndex: z.number().int().min(0).max(20).optional(),
    statusText: z.string().trim().max(140).optional(),
    activeFileId: z.string().trim().max(128).nullable().optional(),
    activeFileTitle: z.string().trim().max(160).nullable().optional(),
    focusMinutes: z.number().int().min(1).max(180).optional(),
    focusEndsAt: z.string().trim().max(40).nullable().optional(),
    isFocusing: z.boolean().optional(),
    mood: z.enum(['happy', 'studying', 'celebrating', 'reminder']).optional(),
  })
  .strict();

export const FrogyChatSchema = z
  .object({
    message: z
      .string({ error: 'Pesan tidak boleh kosong.' })
      .trim()
      .min(1, 'Pesan tidak boleh kosong.')
      .max(4000, 'Pesan maksimal 4000 karakter.'),
    history: z
      .array(
        z
          .object({
            role: z.enum(['user', 'model']),
            text: z.string().max(8000),
          })
          .strict()
      )
      .max(24)
      .optional(),
    model: z.enum(['gemini-4-hydrogen', 'gemini-3.1-flash-lite']).optional(),
    context: z
      .object({
        userName: z.string().max(100).optional(),
        streakCount: z.number().int().min(0).max(10000).optional(),
        fileTitle: z.string().max(200).optional(),
        fileType: z.string().max(30).optional(),
        materialExcerpt: z.string().max(32000).optional(),
        notesExcerpt: z.string().max(8000).optional(),
        materialImage: z
          .object({
            base64: z.string().max(6_000_000),
            mimeType: z.enum(['image/png', 'image/jpeg', 'image/webp']),
          })
          .strict()
          .nullable()
          .optional(),
        isCompleted: z.boolean().optional(),
        activityHint: z.string().max(300).optional(),
        preferredLanguage: z.enum(['id', 'en']).optional(),
      })
      .strict()
      .optional(),
  })
  .strict();

export const FrogyTipSchema = z
  .object({
    kind: z.enum(['tip', 'encouragement']).optional(),
    context: FrogyChatSchema.shape.context,
  })
  .strict();

export const ArenaGenerateSchema = z
  .object({
    mode: z.enum(['flashcards', 'quiz', 'hunter', 'boss']).default('quiz'),
    quizFormat: z.enum(['mcq', 'true_false', 'mixed']).optional(),
    questionCount: z.number().int().min(3).max(20).optional(),
    variationSeed: z.string().max(80).optional(),
    avoidQuestions: z.array(z.string().max(300)).max(20).optional(),
    preferredLanguage: z.enum(['id', 'en']).optional(),
    topic: z.string().max(400).optional(),
    fileTitle: z.string().max(200).optional(),
    materialExcerpt: z.string().max(32000).optional(),
    notesExcerpt: z.string().max(8000).optional(),
    materialImage: z
      .object({
        base64: z.string().max(6_000_000),
        mimeType: z.enum(['image/png', 'image/jpeg', 'image/webp']),
      })
      .strict()
      .nullable()
      .optional(),
  })
  .strict();

export const OnboardingFeatureUpdateSchema = z
  .object({
    featureKey: z.enum(['dashboard', 'spectrum', 'attendance', 'hunter', 'focus', 'wrapped']),
    completed: z.boolean().default(true),
  })
  .strict();

export const AttendanceCourseUpsertSchema = z
  .object({
    id: z.string().trim().min(1).max(128).optional(),
    moodleCourseId: z.number().int().min(0).max(99999999).nullable().optional(),
    courseCode: z.string().trim().min(1, 'Course code is required.').max(40),
    courseName: z.string().trim().min(1, 'Course name is required.').max(180),
    sessionType: z.enum(['lecture', 'tutorial']).default('lecture'),
    occ: z.string().trim().max(40).nullable().optional(),
    totalRequiredClasses: z.number().int().min(1).max(60).default(14),
    minThresholdPercent: z.number().int().min(50).max(100).default(80),
    syncSource: z.enum(['spectrum', 'manual']).optional(),
    apiRestricted: z.boolean().optional(),
    restrictionReason: z.string().trim().max(240).nullable().optional(),
    presentCount: z.number().int().min(0).max(200).optional(),
    lateCount: z.number().int().min(0).max(200).optional(),
    excusedCount: z.number().int().min(0).max(200).optional(),
    absentCount: z.number().int().min(0).max(200).optional(),
    lastSyncedAt: z.string().trim().max(40).nullable().optional(),
  })
  .strict();

export const AttendanceRecordCreateSchema = z
  .object({
    id: z.string().trim().min(1).max(128).optional(),
    attendanceCourseId: z.string().trim().min(1).max(128),
    courseCode: z.string().trim().max(40).optional(),
    sessionType: z.enum(['lecture', 'tutorial']).optional(),
    occ: z.string().trim().max(40).nullable().optional(),
    sessionDate: z.string().trim().min(8).max(32),
    startTime: z.string().trim().max(10).nullable().optional(),
    endTime: z.string().trim().max(10).nullable().optional(),
    timezone: z.string().trim().max(64).nullable().optional(),
    scheduleId: z.string().trim().max(128).nullable().optional(),
    status: z.enum(['present', 'late', 'excused', 'absent']),
    note: z.string().trim().max(240).default(''),
    source: z.enum(['spectrum', 'manual']).default('manual'),
    moodleSessionId: z.number().int().min(0).max(99999999).nullable().optional(),
  })
  .strict();

export const AttendanceRecordUpdateSchema = z
  .object({
    status: z.enum(['present', 'late', 'excused', 'absent']).optional(),
    sessionDate: z.string().trim().min(8).max(32).optional(),
    note: z.string().trim().max(240).optional(),
    occ: z.string().trim().max(40).nullable().optional(),
  })
  .strict();

export const AttendanceScheduleUpsertSchema = z
  .object({
    id: z.string().trim().min(1).max(128).optional(),
    attendanceCourseId: z.string().trim().max(128).nullable().optional(),
    moodleCourseId: z.number().int().min(0).max(99999999).nullable().optional(),
    courseCode: z.string().trim().min(1, 'Course code is required.').max(40),
    courseName: z.string().trim().min(1, 'Course name is required.').max(180),
    sessionType: z.enum(['lecture', 'tutorial']).default('lecture'),
    occ: z.string().trim().max(40).nullable().optional(),
    dayOfWeek: z.number().int().min(0).max(6),
    startTime: z.string().regex(/^\d{2}:\d{2}$/, 'Start time must be HH:MM.'),
    endTime: z.string().regex(/^\d{2}:\d{2}$/, 'End time must be HH:MM.'),
    allowEarlyMinutes: z.number().int().min(0).max(120).default(0),
    lateAfterMinutes: z.number().int().min(0).max(180).default(15),
    timezone: z.string().trim().min(2).max(64).default('Asia/Kuala_Lumpur'),
    manualOverrideAllowed: z.boolean().default(true),
    isActive: z.boolean().default(true),
  })
  .strict();

export const ScheduleGatedCheckInSchema = z
  .object({
    scheduleId: z.string().trim().max(128).optional(),
    attendanceCourseId: z.string().trim().max(128).optional(),
    moodleCourseId: z.number().int().min(0).max(99999999).nullable().optional(),
    moodleSessionId: z.number().int().min(1).max(99999999).nullable().optional(),
    moodleStatusId: z.number().int().min(1).max(99999999).optional(),
    courseCode: z.string().trim().max(40).optional(),
    courseName: z.string().trim().max(180).optional(),
    sessionType: z.enum(['lecture', 'tutorial']).default('lecture'),
    occ: z.string().trim().max(40).nullable().optional(),
    sessionDate: z.string().trim().min(8).max(32),
    startTime: z.string().trim().max(10).nullable().optional(),
    endTime: z.string().trim().max(10).nullable().optional(),
    durationMinutes: z.number().int().min(5).max(480).optional(),
    allowEarlyMinutes: z.number().int().min(0).max(120).optional(),
    lateAfterMinutes: z.number().int().min(0).max(180).nullable().optional(),
    timezone: z.string().trim().max(64).optional(),
    status: z.enum(['present', 'late', 'excused', 'absent']).default('present'),
    password: z.string().trim().max(120).optional(),
    note: z.string().trim().max(240).default(''),
    allowManualOverride: z.boolean().optional(),
  })
  .strict();

export const CourseModuleCompletionSchema = z
  .object({
    cmid: z.number().int().min(1).max(99999999),
    moodleCourseId: z.number().int().min(1).max(99999999).optional(),
    moduleName: z.string().trim().max(180).optional(),
    completed: z.boolean(),
  })
  .strict();

export const NotificationReadSchema = z
  .object({
    notificationId: z.number().int().min(1).max(999999999),
  })
  .strict();


