import express, { NextFunction, Request, Response } from 'express';
import fs from 'fs';
import multer from 'multer';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import { ApiAuthError, requireUser, VerifiedUser } from './api/_lib/auth';
import { getDemoBundle } from './api/_lib/demoData';
import {
  computeServerArenaReward,
  computeServerFocusReward,
  FILE_COMPLETE_REWARD,
  FOCUS_SESSION_TOLERANCE_MS,
  MAX_DAILY_ARENA_COINS,
  MAX_DAILY_ARENA_XP,
  MAX_DAILY_FOCUS_REWARDS,
} from './api/_lib/economy';
import { enforceRateLimit, extractClientIp } from './api/_lib/rateLimit';
import {
  applyApiSecurityHeaders,
  logSecurityEvent,
  sendSafeError,
} from './api/_lib/security';
import { MAX_UPLOAD_BYTES, validateUploadedFile } from './api/_lib/uploadSecurity';
import {
  ArenaGenerateSchema,
  ArenaRewardSchema,
  AttendanceCourseUpsertSchema,
  AttendanceRecordCreateSchema,
  AttendanceRecordUpdateSchema,
  AttendanceScheduleUpsertSchema,
  CourseModuleCompletionSchema,
  FileMoveFolderSchema,
  FileNotesUpdateSchema,
  FileStatusUpdateSchema,
  FocusCompleteSchema,
  FocusStartSchema,
  FolderCreateSchema,
  FrogyChatSchema,
  FrogyTipSchema,
  LobbyPresenceSchema,
  NoteCreateSchema,
  NotificationReadSchema,
  OnboardingFeatureUpdateSchema,
  parseWithSchema,
  QuestTriggerSchema,
  ScheduleGatedCheckInSchema,
  ShopBuySchema,
  ShopEquipSchema,
  WorkspaceSaveSchema,
} from './api/_lib/validate';
import { decryptSensitiveData, encryptSensitiveData } from './lib/crypto';
import {
  autoCheckInLmsAttendanceForUser,
  createLmsForumDiscussionForUser,
  disconnectLmsForUser,
  getLmsAcademicOverviewForUser,
  getLmsAssignmentSubmissionForUser,
  getLmsAttendanceForUser,
  getLmsCalendarEventsForUser,
  getLmsCourseContentsForUser,
  getLmsCourseGroupsForUser,
  getLmsForumPostsForUser,
  getLmsNotificationsForUser,
  getLmsStateForUser,
  markLmsNotificationReadForUser,
  performScheduleGatedCheckIn,
  replyLmsForumPostForUser,
  resolveAuthorizedLmsFileUrl,
  saveAndSyncLmsConnection,
  submitLmsAssignmentForUser,
  submitLmsAttendanceForUser,
  syncLmsAttendanceToTracker,
  syncLmsForUser,
  toggleCourseModuleCompletionForUser,
  toggleLmsAssignmentCompletion,
  toggleLmsCourseVisibility,
} from './lib/lms-sync';
import {
  assertSafeMoodleUrl,
  discoverMoodleSite,
  fetchStandardMoodleToken,
  MoodleApiError,
  MoodleTokenExpiredError,
} from './lib/moodle';
import {
  ArenaGenerateMode,
  ArenaQuizFormat,
  generateArenaContent,
} from './server/arenaAi';
import {
  advanceDailyQuest,
  calculateLevel,
  createAttendanceRecord,
  createId,
  db,
  deleteAttendanceCourse,
  deleteAttendanceRecord,
  deleteAttendanceSchedule,
  ensureFirebaseUserInDb,
  ensureTodayQuests,
  getTodayDateStr,
  getUserOnboardingCompleted,
  getUserProfile,
  initDatabase,
  listAttendanceSchedules,
  listAttendanceTracker,
  PRIVATE_UPLOADS_DIR,
  recordTransaction,
  touchUserStreak,
  updateAttendanceRecord,
  updateUserOnboarding,
  UPLOADS_DIR,
  upsertAttendanceCourse,
  upsertAttendanceSchedule,
} from './server/db';
import {
  FrogyChatTurn,
  FrogyContextPayload,
  generateFrogyTip,
  runFrogyChat,
} from './server/frogyAi';

initDatabase();

const SAMPLE_PDF_FILENAMES = new Set([
  'modul-04-graf-dijkstra.pdf',
  'catatan-dynamic-programming.pdf',
  'kalkulus-integral-lipat-dua.pdf',
  'panduan-hierarchy-tipografi.pdf',
  'template-essay-argumentatif.pdf',
  'cheatsheet-avl-redblack-tree.pdf',
]);

const MAX_LMS_PROXY_BYTES = 20 * 1024 * 1024;

interface AuthedRequest extends Request {
  userId?: string;
  authUser?: VerifiedUser;
  requestId?: string;
}

const sseClients = new Set<Response>();
function broadcastUpdate(type: string) {
  const data = JSON.stringify({ type, timestamp: Date.now() });
  for (const res of sseClients) {
    res.write(`event: sync\ndata: ${data}\n\n`);
  }
}

async function requireAuthMiddleware(req: AuthedRequest, res: Response, next: NextFunction) {
  try {
    const verified = await requireUser({
      headers: req.headers as Record<string, string | string[] | undefined>,
    });
    ensureFirebaseUserInDb(verified.uid, verified.email, verified.name);
    req.userId = verified.uid;
    req.authUser = verified;
    next();
  } catch (err) {
    logSecurityEvent('auth_fail', {
      requestId: req.requestId,
      route: req.path,
    });
    if (err instanceof ApiAuthError) {
      return res.status(err.statusCode).json({ error: err.message, requestId: req.requestId });
    }
    return res
      .status(401)
      .json({ error: 'Silakan masuk terlebih dahulu.', requestId: req.requestId });
  }
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_UPLOAD_BYTES },
});

function getUserPrivateDir(uid: string): string {
  const safeUid = uid.replace(/[^a-zA-Z0-9_-]/g, '_');
  const dir = path.join(PRIVATE_UPLOADS_DIR, 'users', safeUid, 'files');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function computeFrogyStatus(
  completedToday: number,
  targetToday: number,
  inProgressCount: number,
  streakCount: number
) {
  if (completedToday >= targetToday) {
    return {
      mood: 'celebrating' as const,
      message: `Luar biasa! Target belajarmu hari ini tuntas (${completedToday}/${targetToday} materi). Streak ${streakCount} hari aman terkendali!`,
    };
  }
  if (completedToday > 0) {
    return {
      mood: 'happy' as const,
      message: `Mantap! Kamu sudah menuntaskan ${completedToday} dari ${targetToday} target harian. Satu langkah lagi menuju bonus misi harian!`,
    };
  }
  if (inProgressCount > 0) {
    return {
      mood: 'studying' as const,
      message: `Ada ${inProgressCount} materi yang sedang kamu pelajari. Yuk lanjutkan baca di Mode Viewer dan klaim +50 XP hari ini!`,
    };
  }
  return {
    mood: 'reminder' as const,
    message: `Frogy merindukanmu! Selesaikan minimal 1 materi hari ini agar streak ${streakCount} harimu tidak terputus.`,
  };
}

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '12mb' }));

  // Apply API security headers & request ID to all /api requests
  app.use('/api', (req: AuthedRequest, res: Response, next: NextFunction) => {
    req.requestId = applyApiSecurityHeaders(
      { headers: req.headers as Record<string, string | string[] | undefined> },
      res
    );
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  // Restrict /uploads strictly to the 6 read-only built-in sample PDFs (never user uploads)
  app.get('/uploads/:filename', (req: Request, res: Response) => {
    const base = path.basename(req.params.filename || '');
    if (!SAMPLE_PDF_FILENAMES.has(base)) {
      return res.status(404).json({ error: 'Berkas tidak ditemukan.' });
    }
    const targetPath = path.join(UPLOADS_DIR, base);
    if (!fs.existsSync(targetPath)) {
      return res.status(404).json({ error: 'Berkas contoh tidak tersedia.' });
    }
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="${base}"`);
    return res.sendFile(targetPath);
  });

  // Explicit public health endpoint
  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true, timestamp: new Date().toISOString() });
  });

  // Isolated read-only Demo endpoints (never touches real user database)
  app.all('/api/demo*', async (req: Request, res: Response) => {
    if (req.method !== 'GET') {
      return res.status(403).json({
        error: 'Mode demo bersifat baca-saja. Silakan masuk untuk menyimpan perubahan.',
      });
    }
    const ok = await enforceRateLimit(
      'demo',
      extractClientIp({
        headers: req.headers as Record<string, string | string[] | undefined>,
        socket: req.socket,
      }),
      res
    );
    if (!ok) return;

    const demo = getDemoBundle();
    const sub = req.path.replace(/^\/api\/demo\/?/, '').replace(/\/+$/, '');
    if (sub === 'dashboard') {
      return res.json({
        isDemo: true,
        user: demo.user,
        frogyMood: 'happy',
        frogyMessage: 'Mode Pratinjau Demo aktif. Masuk dengan Google untuk menyimpan progresmu!',
        dailyGoal: { completedToday: 1, targetToday: 2, percent: 50 },
        stats: {
          totalFiles: demo.files.length,
          completedFiles: demo.stats.completedFiles,
          inProgressFiles: demo.stats.inProgressFiles,
          totalFolders: demo.folders.length,
        },
        dailyQuests: demo.quests,
        recentFiles: demo.files,
        folders: demo.folders,
      });
    }
    if (sub === 'files') return res.json({ isDemo: true, files: demo.files });
    if (sub === 'folders') return res.json({ isDemo: true, folders: demo.folders });
    if (sub === 'shop') return res.json({ isDemo: true, user: demo.user, items: demo.shopItems });
    if (sub === 'quests') return res.json({ isDemo: true, quests: demo.quests, user: demo.user });
    if (sub === 'leaderboard') return res.json({ isDemo: true, entries: demo.leaderboard });
    if (sub === 'lobby/presence') return res.json({ isDemo: true, entries: demo.lobbyPresence });
    return res.json(demo);
  });

  // Real-time sync endpoint (SSE, requires verified Firebase ID token)
  app.get('/api/events', async (req: AuthedRequest, res: Response) => {
    const queryToken = typeof req.query.token === 'string' ? req.query.token.trim() : '';
    const rawHeader = req.headers.authorization;
    const authHeader =
      typeof rawHeader === 'string' && rawHeader.startsWith('Bearer ')
        ? rawHeader
        : queryToken
          ? `Bearer ${queryToken}`
          : '';
    try {
      await requireUser({ headers: { authorization: authHeader } });
    } catch {
      return res.status(401).json({ error: 'Silakan masuk terlebih dahulu.' });
    }

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders();
    res.write(`event: connected\ndata: {"ok":true}\n\n`);
    sseClients.add(res);
    req.on('close', () => {
      sseClients.delete(res);
    });
  });

  // --- AUTH PROFILE & ONBOARDING ---
  app.get('/api/auth/me', requireAuthMiddleware, (req: AuthedRequest, res: Response) => {
    const user = getUserProfile(req.userId!);
    if (!user) return res.status(404).json({ error: 'Pengguna tidak ditemukan.' });
    res.json({ user });
  });

  app.get('/api/user/onboarding', requireAuthMiddleware, (req: AuthedRequest, res: Response) => {
    res.json({ onboardingCompleted: getUserOnboardingCompleted(req.userId!) });
  });

  app.patch('/api/user/onboarding', requireAuthMiddleware, (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const parsed = parseWithSchema(OnboardingFeatureUpdateSchema, req.body);
      const onboardingCompleted = updateUserOnboarding(
        req.userId!,
        parsed.featureKey,
        parsed.completed
      );
      res.json({ onboardingCompleted });
    } catch (err) {
      next(err);
    }
  });

  // --- DATA SOVEREIGNTY (EXPORT & ACCOUNT DELETE) ---
  app.get('/api/account/export', requireAuthMiddleware, (req: AuthedRequest, res: Response) => {
    const userId = req.userId!;
    const user = getUserProfile(userId);
    const folders = db
      .prepare('SELECT id, name, color, user_id as userId, created_at as createdAt FROM folders WHERE user_id = ?')
      .all(userId);
    const files = (
      db
        .prepare(
          `SELECT id, title, file_url as fileUrl, file_type as fileType, file_size as fileSize,
                  status, notes, content_text as contentText, folder_id as folderId,
                  created_at as createdAt, updated_at as updatedAt
           FROM file_items WHERE user_id = ?`
        )
        .all(userId) as any[]
    ).map((f) => ({
      ...f,
      notes: decryptSensitiveData(f.notes, 'file-notes'),
    }));
    const transactions = db
      .prepare(
        `SELECT id, type, xp_delta as xpDelta, coins_delta as coinsDelta, reason, created_at as createdAt
         FROM transactions WHERE user_id = ? ORDER BY created_at DESC LIMIT 500`
      )
      .all(userId);

    logSecurityEvent('account_exported', { requestId: req.requestId, uid: userId });
    res.json({
      exportedAt: new Date().toISOString(),
      user,
      folders,
      files,
      transactions,
    });
  });

  app.delete('/api/account', requireAuthMiddleware, (req: AuthedRequest, res: Response) => {
    const userId = req.userId!;
    db.transaction(() => {
      db.prepare('DELETE FROM lms_connections WHERE user_id = ?').run(userId);
      db.prepare('DELETE FROM users WHERE id = ?').run(userId);
    })();

    try {
      fs.rmSync(getUserPrivateDir(userId), { recursive: true, force: true });
    } catch {
      // Ignore cleanup errors
    }

    logSecurityEvent('account_deleted', { requestId: req.requestId, uid: userId });
    res.json({ deleted: true });
  });

  // --- DASHBOARD ---
  app.get('/api/dashboard', requireAuthMiddleware, (req: AuthedRequest, res: Response) => {
    const userId = req.userId!;
    ensureTodayQuests(userId);
    const today = getTodayDateStr();
    const user = getUserProfile(userId);
    if (!user) return res.status(404).json({ error: 'Pengguna tidak ditemukan.' });

    const quests = db
      .prepare(
        `SELECT id, title, quest_key as questKey, target_count as targetCount,
                current_count as currentCount, xp_reward as xpReward,
                coin_reward as coinReward, is_completed as isCompleted, date, user_id as userId
         FROM daily_quests WHERE user_id = ? AND date = ? ORDER BY rowid ASC`
      )
      .all(userId, today)
      .map((q: any) => ({ ...q, isCompleted: Boolean(q.isCompleted) }));

    const completeQuest = quests.find((q) => q.questKey === 'complete_file');
    const completedToday = completeQuest ? completeQuest.currentCount : 0;
    const targetToday = completeQuest ? completeQuest.targetCount : 2;

    const folders = db
      .prepare(
        `SELECT f.id, f.name, f.color, f.user_id as userId, f.created_at as createdAt,
                COUNT(fi.id) as fileCount,
                SUM(CASE WHEN fi.status = 'COMPLETED' THEN 1 ELSE 0 END) as completedCount
         FROM folders f
         LEFT JOIN file_items fi ON fi.folder_id = f.id
         WHERE f.user_id = ?
         GROUP BY f.id
         ORDER BY f.created_at ASC`
      )
      .all(userId)
      .map((f: any) => ({ ...f, completedCount: f.completedCount || 0 }));

    const recentFiles = (
      db
        .prepare(
          `SELECT fi.id, fi.title, fi.file_url as fileUrl, fi.file_type as fileType,
                  fi.file_size as fileSize, fi.status, fi.notes, fi.content_text as contentText,
                  fi.folder_id as folderId, f.name as folderName, f.color as folderColor,
                  fi.user_id as userId, fi.created_at as createdAt, fi.updated_at as updatedAt
           FROM file_items fi
           LEFT JOIN folders f ON fi.folder_id = f.id
           WHERE fi.user_id = ?
           ORDER BY fi.updated_at DESC
           LIMIT 5`
        )
        .all(userId) as any[]
    ).map((f) => ({
      ...f,
      notes: decryptSensitiveData(f.notes, 'file-notes'),
    }));

    const fileStats = db
      .prepare(
        `SELECT COUNT(*) as totalFiles,
                SUM(CASE WHEN status = 'COMPLETED' THEN 1 ELSE 0 END) as completedFiles,
                SUM(CASE WHEN status = 'IN_PROGRESS' THEN 1 ELSE 0 END) as inProgressFiles
         FROM file_items WHERE user_id = ?`
      )
      .get(userId) as { totalFiles: number; completedFiles: number; inProgressFiles: number };

    const frogy = computeFrogyStatus(
      completedToday,
      targetToday,
      fileStats.inProgressFiles || 0,
      user.streakCount
    );

    res.json({
      user,
      frogyMood: frogy.mood,
      frogyMessage: frogy.message,
      dailyGoal: {
        completedToday,
        targetToday,
        percent: Math.min(100, Math.round((completedToday / Math.max(1, targetToday)) * 100)),
      },
      stats: {
        totalFiles: fileStats.totalFiles || 0,
        completedFiles: fileStats.completedFiles || 0,
        inProgressFiles: fileStats.inProgressFiles || 0,
        totalFolders: folders.length,
      },
      dailyQuests: quests,
      recentFiles,
      folders,
    });
  });

  // --- FOLDERS ---
  app.get('/api/folders', requireAuthMiddleware, (req: AuthedRequest, res: Response) => {
    const folders = db
      .prepare(
        `SELECT f.id, f.name, f.color, f.user_id as userId, f.created_at as createdAt,
                COUNT(fi.id) as fileCount,
                SUM(CASE WHEN fi.status = 'COMPLETED' THEN 1 ELSE 0 END) as completedCount
         FROM folders f
         LEFT JOIN file_items fi ON fi.folder_id = f.id
         WHERE f.user_id = ?
         GROUP BY f.id
         ORDER BY f.created_at ASC`
      )
      .all(req.userId!)
      .map((f: any) => ({ ...f, completedCount: f.completedCount || 0 }));

    res.json({ folders });
  });

  app.post('/api/folders', requireAuthMiddleware, (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const userId = req.userId!;
      const parsed = parseWithSchema(FolderCreateSchema, req.body);
      const id = createId('folder');
      const now = new Date().toISOString();
      const safeColor = parsed.color || '#839174';
      const beforeUser = getUserProfile(userId)!;

      const completedQuests: any[] = [];
      db.transaction(() => {
        db.prepare(
          'INSERT INTO folders (id, name, color, user_id, created_at) VALUES (?, ?, ?, ?, ?)'
        ).run(id, parsed.name, safeColor, userId, now);
        const qBonus = advanceDailyQuest(userId, 'create_folder', 1);
        if (qBonus) {
          completedQuests.push(qBonus);
          recordTransaction(userId, 'quest_reward', qBonus.xpReward, qBonus.coinReward, 'Misi: create_folder');
        }
      })();

      const afterUser = getUserProfile(userId)!;
      broadcastUpdate('folders_updated');
      res.status(201).json({
        folder: {
          id,
          name: parsed.name,
          color: safeColor,
          userId,
          createdAt: now,
          fileCount: 0,
          completedCount: 0,
        },
        user: afterUser,
        reward:
          completedQuests.length > 0
            ? {
                xpGained: afterUser.xp - beforeUser.xp,
                coinsGained: afterUser.coins - beforeUser.coins,
                streakUpdated: false,
                newStreak: afterUser.streakCount,
                leveledUp: afterUser.level > beforeUser.level,
                newLevel: afterUser.level,
                completedQuests,
              }
            : null,
      });
    } catch (err) {
      next(err);
    }
  });

  app.delete('/api/folders/:id', requireAuthMiddleware, (req: AuthedRequest, res: Response) => {
    const info = db
      .prepare('DELETE FROM folders WHERE id = ? AND user_id = ?')
      .run(req.params.id, req.userId!);
    if (info.changes === 0) {
      return res.status(404).json({ error: 'Folder tidak ditemukan.' });
    }
    broadcastUpdate('folders_updated');
    res.json({ deleted: true });
  });

  // --- FILES ---
  app.get('/api/files', requireAuthMiddleware, (req: AuthedRequest, res: Response) => {
    const folderId = req.query.folderId as string | undefined;
    const status = req.query.status as string | undefined;
    const q = (req.query.q as string | undefined)?.trim().toLowerCase();

    let sql = `
      SELECT fi.id, fi.title, fi.file_url as fileUrl, fi.file_type as fileType,
             fi.file_size as fileSize, fi.status, fi.notes, fi.content_text as contentText,
             fi.folder_id as folderId, f.name as folderName, f.color as folderColor,
             fi.user_id as userId, fi.created_at as createdAt, fi.updated_at as updatedAt
      FROM file_items fi
      LEFT JOIN folders f ON fi.folder_id = f.id
      WHERE fi.user_id = ?
    `;
    const params: unknown[] = [req.userId!];

    if (folderId && folderId !== 'all') {
      sql += ' AND fi.folder_id = ?';
      params.push(folderId);
    }
    if (status && ['UNREAD', 'IN_PROGRESS', 'COMPLETED'].includes(status)) {
      sql += ' AND fi.status = ?';
      params.push(status);
    }
    sql += ' ORDER BY fi.created_at DESC';

    let files = (db.prepare(sql).all(...params) as any[]).map((f) => ({
      ...f,
      notes: decryptSensitiveData(f.notes, 'file-notes'),
    }));
    if (q) {
      files = files.filter(
        (f) =>
          f.title.toLowerCase().includes(q) ||
          (f.folderName && f.folderName.toLowerCase().includes(q)) ||
          f.fileType.toLowerCase().includes(q)
      );
    }

    res.json({ files });
  });

  app.get('/api/files/:id', requireAuthMiddleware, (req: AuthedRequest, res: Response) => {
    const file = db
      .prepare(
        `SELECT fi.id, fi.title, fi.file_url as fileUrl, fi.file_type as fileType,
                fi.file_size as fileSize, fi.status, fi.notes, fi.content_text as contentText,
                fi.folder_id as folderId, f.name as folderName, f.color as folderColor,
                fi.user_id as userId, fi.created_at as createdAt, fi.updated_at as updatedAt
         FROM file_items fi
         LEFT JOIN folders f ON fi.folder_id = f.id
         WHERE fi.id = ? AND fi.user_id = ?`
      )
      .get(req.params.id, req.userId!) as any;

    if (!file) {
      return res.status(404).json({ error: 'File materi tidak ditemukan.' });
    }
    res.json({
      file: {
        ...file,
        notes: decryptSensitiveData(file.notes, 'file-notes'),
      },
    });
  });

  app.get('/api/files/:id/download', requireAuthMiddleware, (req: AuthedRequest, res: Response) => {
    const userId = req.userId!;
    const row = db
      .prepare('SELECT id, title, file_url, storage_key, file_type FROM file_items WHERE id = ? AND user_id = ?')
      .get(req.params.id, userId) as
      | { id: string; title: string; file_url: string; storage_key: string | null; file_type: string }
      | undefined;

    if (!row) {
      return res.status(404).json({ error: 'File tidak ditemukan.' });
    }

    if (row.file_url.startsWith('/uploads/')) {
      const sampleName = path.basename(row.file_url);
      if (!SAMPLE_PDF_FILENAMES.has(sampleName)) {
        return res.status(404).json({ error: 'Berkas tidak tersedia.' });
      }
      const target = path.join(UPLOADS_DIR, sampleName);
      if (!fs.existsSync(target)) return res.status(404).json({ error: 'Berkas tidak ditemukan.' });
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `inline; filename="${sampleName}"`);
      return res.sendFile(target);
    }

    if (!row.storage_key) {
      return res.status(404).json({ error: 'Berkas fisik tidak ditemukan.' });
    }
    const targetPath = path.join(getUserPrivateDir(userId), path.basename(row.storage_key));
    if (!fs.existsSync(targetPath)) {
      return res.status(404).json({ error: 'Berkas tidak ditemukan di penyimpanan.' });
    }

    const ext = path.extname(row.storage_key).toLowerCase();
    const mime =
      ext === '.pdf'
        ? 'application/pdf'
        : ext === '.png'
          ? 'image/png'
          : ext === '.jpg' || ext === '.jpeg'
            ? 'image/jpeg'
            : ext === '.webp'
              ? 'image/webp'
              : ext === '.md'
                ? 'text/markdown; charset=utf-8'
                : ext === '.txt'
                  ? 'text/plain; charset=utf-8'
                  : 'application/octet-stream';
    const safeInline = mime === 'application/pdf' || mime.startsWith('image/');
    const forceAttach = req.query.download === '1' || !safeInline;
    const safeName = row.title.replace(/[^a-zA-Z0-9._ -]/g, '_').slice(0, 100) || 'materi';

    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Type', mime);
    res.setHeader(
      'Content-Disposition',
      `${forceAttach ? 'attachment' : 'inline'}; filename="${safeName}"`
    );
    return res.sendFile(targetPath);
  });

  app.post(
    '/api/files/upload',
    requireAuthMiddleware,
    upload.single('file'),
    async (req: AuthedRequest, res: Response, next: NextFunction) => {
      try {
        const userId = req.userId!;
        const allowed = await enforceRateLimit('upload', userId, res);
        if (!allowed) {
          logSecurityEvent('rate_limited', { requestId: req.requestId, uid: userId, route: '/api/files/upload' });
          return;
        }

        const uploaded = req.file;
        if (!uploaded) {
          return res.status(400).json({ error: 'Silakan pilih file untuk diunggah.' });
        }

        let verified;
        try {
          verified = await validateUploadedFile(
            uploaded.buffer,
            uploaded.originalname,
            uploaded.mimetype
          );
        } catch (err: any) {
          logSecurityEvent('upload_rejected', {
            requestId: req.requestId,
            uid: userId,
            reason: err?.message || 'invalid_upload',
          });
          return res.status(400).json({
            error: err?.message || 'Jenis atau isi file tidak diizinkan.',
          });
        }

        const rawFolderId = typeof req.body.folderId === 'string' ? req.body.folderId.trim() : '';
        const folderId = rawFolderId || null;
        if (folderId) {
          const folderOwned = db
            .prepare('SELECT id FROM folders WHERE id = ? AND user_id = ?')
            .get(folderId, userId);
          if (!folderOwned) {
            return res.status(404).json({ error: 'Folder tujuan tidak ditemukan.' });
          }
        }

        const title = (
          (typeof req.body.title === 'string' ? req.body.title.trim() : '') ||
          path.basename(uploaded.originalname, path.extname(uploaded.originalname)) ||
          'Materi Baru'
        ).slice(0, 160);

        let contentText = '';
        if (verified.fileType === 'TXT' || verified.fileType === 'MD') {
          contentText = uploaded.buffer.toString('utf8').slice(0, 20000);
        }

        const privatePath = path.join(getUserPrivateDir(userId), verified.storageKey);
        fs.writeFileSync(privatePath, uploaded.buffer);

        const id = createId('file');
        const now = new Date().toISOString();
        const fileUrl = `/api/files/${id}/download`;
        const beforeUser = getUserProfile(userId)!;

        const completedQuests: any[] = [];
        db.transaction(() => {
          db.prepare(`
            INSERT INTO file_items (id, title, file_url, storage_key, file_type, file_size, status, notes, content_text, folder_id, user_id, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, 'UNREAD', '', ?, ?, ?, ?, ?)
          `).run(
            id,
            title,
            fileUrl,
            verified.storageKey,
            verified.fileType,
            uploaded.size,
            contentText,
            folderId,
            userId,
            now,
            now
          );

          const questBonus = advanceDailyQuest(userId, 'upload_file', 1);
          if (questBonus) {
            completedQuests.push(questBonus);
            recordTransaction(userId, 'quest_reward', questBonus.xpReward, questBonus.coinReward, 'Misi: upload_file');
          }
        })();

        const afterUser = getUserProfile(userId)!;
        const createdFile = db
          .prepare(
            `SELECT fi.id, fi.title, fi.file_url as fileUrl, fi.file_type as fileType,
                    fi.file_size as fileSize, fi.status, fi.notes, fi.content_text as contentText,
                    fi.folder_id as folderId, f.name as folderName, f.color as folderColor,
                    fi.user_id as userId, fi.created_at as createdAt, fi.updated_at as updatedAt
             FROM file_items fi
             LEFT JOIN folders f ON fi.folder_id = f.id
             WHERE fi.id = ?`
          )
          .get(id);

        broadcastUpdate('files_updated');
        res.status(201).json({
          file: createdFile,
          user: afterUser,
          reward:
            completedQuests.length > 0
              ? {
                  xpGained: afterUser.xp - beforeUser.xp,
                  coinsGained: afterUser.coins - beforeUser.coins,
                  streakUpdated: false,
                  newStreak: afterUser.streakCount,
                  leveledUp: afterUser.level > beforeUser.level,
                  newLevel: afterUser.level,
                  completedQuests,
                }
              : null,
        });
      } catch (err) {
        next(err);
      }
    }
  );

  // Validated binary check endpoint for Firestore IndexedDB blob flow
  app.post(
    '/api/files/upload-binary',
    requireAuthMiddleware,
    upload.single('file'),
    async (req: AuthedRequest, res: Response, next: NextFunction) => {
      try {
        const userId = req.userId!;
        const allowed = await enforceRateLimit('upload', userId, res);
        if (!allowed) return;

        const uploaded = req.file;
        if (!uploaded) {
          return res.status(400).json({ error: 'Silakan pilih file untuk diunggah.' });
        }

        let verified;
        try {
          verified = await validateUploadedFile(
            uploaded.buffer,
            uploaded.originalname,
            uploaded.mimetype
          );
        } catch (err: any) {
          logSecurityEvent('upload_rejected', {
            requestId: req.requestId,
            uid: userId,
            reason: err?.message || 'invalid_binary_upload',
          });
          return res.status(400).json({
            error: err?.message || 'Jenis atau konten file tidak diizinkan.',
          });
        }

        let contentText = '';
        if (verified.fileType === 'TXT' || verified.fileType === 'MD') {
          contentText = uploaded.buffer.toString('utf8').slice(0, 20000);
        }
        res.status(201).json({
          fileUrl: '#local-indexeddb-blob',
          fileType: verified.fileType,
          fileSize: uploaded.size,
          contentText,
          originalName: path.basename(uploaded.originalname, path.extname(uploaded.originalname)),
        });
      } catch (err) {
        next(err);
      }
    }
  );

  app.post('/api/files/note', requireAuthMiddleware, (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const userId = req.userId!;
      const parsed = parseWithSchema(NoteCreateSchema, req.body);
      if (parsed.folderId) {
        const folderOwned = db
          .prepare('SELECT id FROM folders WHERE id = ? AND user_id = ?')
          .get(parsed.folderId, userId);
        if (!folderOwned) {
          return res.status(404).json({ error: 'Folder tujuan tidak ditemukan.' });
        }
      }

      const id = createId('file');
      const now = new Date().toISOString();
      const bodyText =
        parsed.content?.trim() || `# ${parsed.title}\n\n## Poin Penting\n- Tulis ringkasan materi di sini...`;
      const beforeUser = getUserProfile(userId)!;
      const completedQuests: any[] = [];

      db.transaction(() => {
        db.prepare(`
          INSERT INTO file_items (id, title, file_url, file_type, file_size, status, notes, content_text, folder_id, user_id, created_at, updated_at)
          VALUES (?, ?, ?, 'MD', ?, 'IN_PROGRESS', ?, ?, ?, ?, ?, ?)
        `).run(
          id,
          parsed.title,
          '#local-study-note',
          Buffer.byteLength(bodyText, 'utf8'),
          encryptSensitiveData(bodyText, 'file-notes'),
          bodyText,
          parsed.folderId || null,
          userId,
          now,
          now
        );

        const questBonus = advanceDailyQuest(userId, 'upload_file', 1);
        if (questBonus) {
          completedQuests.push(questBonus);
          recordTransaction(userId, 'quest_reward', questBonus.xpReward, questBonus.coinReward, 'Misi: upload_file');
        }
      })();

      const afterUser = getUserProfile(userId)!;
      const createdFileRaw = db
        .prepare(
          `SELECT fi.id, fi.title, fi.file_url as fileUrl, fi.file_type as fileType,
                  fi.file_size as fileSize, fi.status, fi.notes, fi.content_text as contentText,
                  fi.folder_id as folderId, f.name as folderName, f.color as folderColor,
                  fi.user_id as userId, fi.created_at as createdAt, fi.updated_at as updatedAt
           FROM file_items fi
           LEFT JOIN folders f ON fi.folder_id = f.id
           WHERE fi.id = ?`
        )
        .get(id) as any;
      const createdFile = createdFileRaw
        ? { ...createdFileRaw, notes: decryptSensitiveData(createdFileRaw.notes, 'file-notes') }
        : createdFileRaw;

      broadcastUpdate('files_updated');
      res.status(201).json({
        file: createdFile,
        user: afterUser,
        reward:
          completedQuests.length > 0
            ? {
                xpGained: afterUser.xp - beforeUser.xp,
                coinsGained: afterUser.coins - beforeUser.coins,
                streakUpdated: false,
                newStreak: afterUser.streakCount,
                leveledUp: afterUser.level > beforeUser.level,
                newLevel: afterUser.level,
                completedQuests,
              }
            : null,
      });
    } catch (err) {
      next(err);
    }
  });

  app.patch('/api/files/:id/folder', requireAuthMiddleware, (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const userId = req.userId!;
      const parsed = parseWithSchema(FileMoveFolderSchema, req.body);
      const existing = db
        .prepare('SELECT id FROM file_items WHERE id = ? AND user_id = ?')
        .get(req.params.id, userId);
      if (!existing) return res.status(404).json({ error: 'File tidak ditemukan.' });

      if (parsed.folderId) {
        const folderOwned = db
          .prepare('SELECT id FROM folders WHERE id = ? AND user_id = ?')
          .get(parsed.folderId, userId);
        if (!folderOwned) return res.status(404).json({ error: 'Folder tujuan tidak ditemukan.' });
      }

      db.prepare('UPDATE file_items SET folder_id = ?, updated_at = ? WHERE id = ?').run(
        parsed.folderId || null,
        new Date().toISOString(),
        req.params.id
      );
      broadcastUpdate('files_updated');
      res.json({ updated: true });
    } catch (err) {
      next(err);
    }
  });

  const handleCompleteFile = async (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const userId = req.userId!;
      const allowed = await enforceRateLimit('economy', userId, res);
      if (!allowed) return;

      const existing = db
        .prepare('SELECT id, title, status FROM file_items WHERE id = ? AND user_id = ?')
        .get(req.params.id, userId) as { id: string; title: string; status: string } | undefined;
      if (!existing) return res.status(404).json({ error: 'File tidak ditemukan.' });

      if (existing.status === 'COMPLETED') {
        const fileRaw = db
          .prepare(
            `SELECT fi.id, fi.title, fi.file_url as fileUrl, fi.file_type as fileType,
                    fi.file_size as fileSize, fi.status, fi.notes, fi.content_text as contentText,
                    fi.folder_id as folderId, f.name as folderName, f.color as folderColor,
                    fi.user_id as userId, fi.created_at as createdAt, fi.updated_at as updatedAt
             FROM file_items fi LEFT JOIN folders f ON fi.folder_id = f.id WHERE fi.id = ?`
          )
          .get(existing.id) as any;
        return res.json({
          file: fileRaw ? { ...fileRaw, notes: decryptSensitiveData(fileRaw.notes, 'file-notes') } : fileRaw,
          user: getUserProfile(userId),
          reward: null,
        });
      }

      const now = new Date().toISOString();
      const beforeUser = getUserProfile(userId)!;
      const completedQuests: any[] = [];
      let streakResult = { streakUpdated: false, newStreak: beforeUser.streakCount, streakFreezeUsed: false };

      db.transaction(() => {
        db.prepare('UPDATE file_items SET status = ?, updated_at = ? WHERE id = ?').run(
          'COMPLETED',
          now,
          existing.id
        );
        db.prepare('UPDATE users SET xp = xp + ?, coins = coins + ? WHERE id = ?').run(
          FILE_COMPLETE_REWARD.xp,
          FILE_COMPLETE_REWARD.coins,
          userId
        );
        recordTransaction(
          userId,
          'file_complete',
          FILE_COMPLETE_REWARD.xp,
          FILE_COMPLETE_REWARD.coins,
          `Menyelesaikan materi: ${existing.title}`
        );
        streakResult = touchUserStreak(userId);
        const qResult = advanceDailyQuest(userId, 'complete_file', 1);
        if (qResult) {
          completedQuests.push(qResult);
          recordTransaction(userId, 'quest_reward', qResult.xpReward, qResult.coinReward, 'Misi: complete_file');
        }
      })();

      const afterUser = getUserProfile(userId)!;
      const updatedFileRaw = db
        .prepare(
          `SELECT fi.id, fi.title, fi.file_url as fileUrl, fi.file_type as fileType,
                  fi.file_size as fileSize, fi.status, fi.notes, fi.content_text as contentText,
                  fi.folder_id as folderId, f.name as folderName, f.color as folderColor,
                  fi.user_id as userId, fi.created_at as createdAt, fi.updated_at as updatedAt
           FROM file_items fi LEFT JOIN folders f ON fi.folder_id = f.id WHERE fi.id = ?`
        )
        .get(existing.id) as any;

      broadcastUpdate('files_updated');
      res.json({
        file: updatedFileRaw
          ? { ...updatedFileRaw, notes: decryptSensitiveData(updatedFileRaw.notes, 'file-notes') }
          : updatedFileRaw,
        user: afterUser,
        reward: {
          xpGained: afterUser.xp - beforeUser.xp,
          coinsGained: afterUser.coins - beforeUser.coins,
          streakUpdated: streakResult.streakUpdated,
          newStreak: streakResult.newStreak,
          streakFreezeUsed: streakResult.streakFreezeUsed,
          leveledUp: afterUser.level > beforeUser.level,
          newLevel: afterUser.level,
          completedQuests,
        },
      });
    } catch (err) {
      next(err);
    }
  };

  app.post('/api/files/:id/complete', requireAuthMiddleware, handleCompleteFile);

  app.patch('/api/files/:id/status', requireAuthMiddleware, async (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const userId = req.userId!;
      const allowed = await enforceRateLimit('economy', userId, res);
      if (!allowed) return;

      const parsed = parseWithSchema(FileStatusUpdateSchema, req.body);
      if (parsed.status === 'COMPLETED') {
        return handleCompleteFile(req, res, next);
      }

      const existing = db
        .prepare('SELECT id FROM file_items WHERE id = ? AND user_id = ?')
        .get(req.params.id, userId) as { id: string } | undefined;
      if (!existing) return res.status(404).json({ error: 'File tidak ditemukan.' });

      db.prepare('UPDATE file_items SET status = ?, updated_at = ? WHERE id = ?').run(
        parsed.status,
        new Date().toISOString(),
        existing.id
      );

      const updatedFileRaw = db
        .prepare(
          `SELECT fi.id, fi.title, fi.file_url as fileUrl, fi.file_type as fileType,
                  fi.file_size as fileSize, fi.status, fi.notes, fi.content_text as contentText,
                  fi.folder_id as folderId, f.name as folderName, f.color as folderColor,
                  fi.user_id as userId, fi.created_at as createdAt, fi.updated_at as updatedAt
           FROM file_items fi LEFT JOIN folders f ON fi.folder_id = f.id WHERE fi.id = ?`
        )
        .get(existing.id) as any;

      broadcastUpdate('files_updated');
      res.json({
        file: updatedFileRaw
          ? { ...updatedFileRaw, notes: decryptSensitiveData(updatedFileRaw.notes, 'file-notes') }
          : updatedFileRaw,
        user: getUserProfile(userId),
        reward: null,
      });
    } catch (err) {
      next(err);
    }
  });

  app.patch('/api/files/:id/notes', requireAuthMiddleware, (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const userId = req.userId!;
      const parsed = parseWithSchema(FileNotesUpdateSchema, req.body);
      const existing = db
        .prepare('SELECT id, status, file_type as fileType, content_text as contentText FROM file_items WHERE id = ? AND user_id = ?')
        .get(req.params.id, userId) as { id: string; status: string; fileType: string; contentText: string } | undefined;

      if (!existing) {
        return res.status(404).json({ error: 'File tidak ditemukan.' });
      }

      const now = new Date().toISOString();
      const beforeUser = getUserProfile(userId)!;
      const nextStatus =
        existing.status === 'UNREAD' && parsed.notes.trim().length > 0 ? 'IN_PROGRESS' : existing.status;
      const nextContentText = existing.fileType === 'MD' ? parsed.notes : existing.contentText;
      const encryptedNotes = encryptSensitiveData(parsed.notes, 'file-notes');

      const completedQuests: any[] = [];
      db.transaction(() => {
        db.prepare('UPDATE file_items SET notes = ?, content_text = ?, status = ?, updated_at = ? WHERE id = ?').run(
          encryptedNotes,
          nextContentText,
          nextStatus,
          now,
          existing.id
        );
        if (parsed.notes.trim().length >= 5) {
          const questBonus = advanceDailyQuest(userId, 'save_notes', 1);
          if (questBonus) {
            completedQuests.push(questBonus);
            recordTransaction(userId, 'quest_reward', questBonus.xpReward, questBonus.coinReward, 'Misi: save_notes');
          }
        }
      })();

      const afterUser = getUserProfile(userId)!;
      broadcastUpdate('notes_updated');

      res.json({
        savedAt: now,
        status: nextStatus,
        user: afterUser,
        reward:
          completedQuests.length > 0
            ? {
                xpGained: afterUser.xp - beforeUser.xp,
                coinsGained: afterUser.coins - beforeUser.coins,
                streakUpdated: false,
                newStreak: afterUser.streakCount,
                leveledUp: afterUser.level > beforeUser.level,
                newLevel: afterUser.level,
                completedQuests,
              }
            : null,
      });
    } catch (err) {
      next(err);
    }
  });

  app.delete('/api/files/:id', requireAuthMiddleware, (req: AuthedRequest, res: Response) => {
    const userId = req.userId!;
    const row = db
      .prepare('SELECT id, storage_key FROM file_items WHERE id = ? AND user_id = ?')
      .get(req.params.id, userId) as { id: string; storage_key: string | null } | undefined;

    if (!row) {
      return res.status(404).json({ error: 'File tidak ditemukan.' });
    }

    db.prepare('DELETE FROM file_items WHERE id = ?').run(row.id);

    if (row.storage_key) {
      const target = path.join(getUserPrivateDir(userId), path.basename(row.storage_key));
      if (fs.existsSync(target)) {
        try {
          fs.unlinkSync(target);
        } catch {
          // Ignore file unlink failure
        }
      }
    }

    broadcastUpdate('files_updated');
    res.json({ deleted: true });
  });

  app.get('/api/files/:id/workspace', requireAuthMiddleware, (req: AuthedRequest, res: Response) => {
    const userId = req.userId!;
    const ownedFile = db
      .prepare('SELECT id FROM file_items WHERE id = ? AND user_id = ?')
      .get(req.params.id, userId);
    if (!ownedFile) return res.status(404).json({ error: 'File tidak ditemukan.' });

    const row = db
      .prepare('SELECT pages_json, material_edit_json FROM file_workspaces WHERE file_id = ? AND user_id = ?')
      .get(req.params.id, userId) as { pages_json: string; material_edit_json?: string } | undefined;

    if (!row) {
      return res.json({ pages: [], materialEdit: null });
    }
    let pages: unknown[] = [];
    let materialEdit: unknown = null;
    try {
      const decryptedPages = decryptSensitiveData(row.pages_json, 'workspace-pages');
      const parsed = JSON.parse(decryptedPages || '[]');
      if (Array.isArray(parsed)) pages = parsed;
    } catch {
      pages = [];
    }
    try {
      const decryptedEdit = decryptSensitiveData(row.material_edit_json, 'workspace-edits');
      if (decryptedEdit && decryptedEdit !== '{}') {
        const parsedEdit = JSON.parse(decryptedEdit);
        if (parsedEdit && typeof parsedEdit === 'object') materialEdit = parsedEdit;
      }
    } catch {
      materialEdit = null;
    }
    return res.json({ pages, materialEdit });
  });

  app.put('/api/files/:id/workspace', requireAuthMiddleware, (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const userId = req.userId!;
      const existing = db
        .prepare('SELECT id FROM file_items WHERE id = ? AND user_id = ?')
        .get(req.params.id, userId);
      if (!existing) {
        return res.status(404).json({ error: 'File tidak ditemukan.' });
      }

      const rawBody = (req.body || {}) as { pages?: unknown[]; materialEdit?: unknown };
      const validated = parseWithSchema(WorkspaceSaveSchema, { pages: rawBody.pages ?? [] });

      const existingRow = db
        .prepare('SELECT pages_json, material_edit_json FROM file_workspaces WHERE file_id = ? AND user_id = ?')
        .get(req.params.id, userId) as { pages_json: string; material_edit_json?: string } | undefined;

      const now = new Date().toISOString();
      const pagesJson =
        rawBody.pages !== undefined
          ? encryptSensitiveData(JSON.stringify(validated.pages), 'workspace-pages')
          : existingRow?.pages_json || encryptSensitiveData('[]', 'workspace-pages');
      const editJson =
        rawBody.materialEdit !== undefined
          ? encryptSensitiveData(JSON.stringify(rawBody.materialEdit || {}), 'workspace-edits')
          : existingRow?.material_edit_json || encryptSensitiveData('{}', 'workspace-edits');

      db.prepare(`
        INSERT INTO file_workspaces (file_id, user_id, pages_json, material_edit_json, updated_at)
        VALUES (?, ?, ?, ?, ?)
        ON CONFLICT(file_id) DO UPDATE SET
          pages_json = excluded.pages_json,
          material_edit_json = excluded.material_edit_json,
          updated_at = excluded.updated_at
      `).run(req.params.id, userId, pagesJson, editJson, now);

      res.json({ saved: true, updatedAt: now });
    } catch (err) {
      next(err);
    }
  });

  // --- SHOP & WARDROBE ---
  app.get('/api/shop', requireAuthMiddleware, (req: AuthedRequest, res: Response) => {
    const userId = req.userId!;
    const user = getUserProfile(userId);
    if (!user) return res.status(404).json({ error: 'Pengguna tidak ditemukan.' });

    const ownedRows = db
      .prepare('SELECT shop_item_id FROM user_inventory WHERE user_id = ?')
      .all(userId) as { shop_item_id: string }[];
    const ownedSet = new Set(ownedRows.map((r) => r.shop_item_id));

    const items = db
      .prepare('SELECT id, slug, name, description, category, price, image_url as imageUrl FROM shop_items ORDER BY category, price ASC')
      .all()
      .map((item: any) => {
        const activeMascot = user.equippedMascot || 'frogy';
        const isUtility = item.category === 'Utility';
        const equipped =
          !isUtility &&
          ((item.category === 'Hat' && user.equippedHat === item.slug) ||
            (item.category === 'Glasses' && user.equippedGlasses === item.slug) ||
            (item.category === 'Background' && user.equippedBackground === item.slug) ||
            (item.category === 'Mascot' && activeMascot === item.slug));
        return {
          ...item,
          owned: isUtility ? false : ownedSet.has(item.id) || item.slug === 'frogy',
          equipped,
        };
      });

    res.json({ user, items });
  });

  app.post('/api/shop/buy', requireAuthMiddleware, async (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const userId = req.userId!;
      const allowed = await enforceRateLimit('economy', userId, res);
      if (!allowed) return;

      const parsed = parseWithSchema(ShopBuySchema, req.body);
      const item = db.prepare('SELECT * FROM shop_items WHERE id = ?').get(parsed.itemId) as
        | { id: string; slug: string; name: string; category: string; price: number }
        | undefined;

      if (!item) return res.status(404).json({ error: 'Item toko tidak ditemukan.' });

      const beforeUser = getUserProfile(userId)!;
      const completedQuests: any[] = [];

      const outcome = db.transaction(() => {
        const isUtility = item.category === 'Utility';
        if (!isUtility) {
          const alreadyOwned =
            item.slug === 'frogy' ||
            db
              .prepare('SELECT id FROM user_inventory WHERE user_id = ? AND shop_item_id = ?')
              .get(userId, item.id);
          if (alreadyOwned) {
            return { errorStatus: 400, errorMsg: 'Kamu sudah memiliki aksesoris ini.' };
          }
        }

        const userRow = db
          .prepare('SELECT coins, streak_freezes FROM users WHERE id = ?')
          .get(userId) as { coins: number; streak_freezes?: number | null };
        if (isUtility && (userRow.streak_freezes ?? 0) >= 5) {
          return { errorStatus: 400, errorMsg: 'Stok Streak Freeze sudah penuh (maksimal 5).' };
        }
        if (userRow.coins < item.price) {
          return {
            errorStatus: 400,
            errorMsg: `Koin belum cukup. Butuh ${item.price - userRow.coins} koin lagi.`,
          };
        }

        if (isUtility) {
          db.prepare(
            'UPDATE users SET coins = coins - ?, streak_freezes = COALESCE(streak_freezes, 0) + 1 WHERE id = ?'
          ).run(item.price, userId);
          db.prepare(
            'INSERT OR IGNORE INTO user_inventory (id, user_id, shop_item_id, purchased_at) VALUES (?, ?, ?, ?)'
          ).run(createId('inv'), userId, item.id, new Date().toISOString());
        } else {
          const col =
            item.category === 'Hat'
              ? 'equipped_hat'
              : item.category === 'Glasses'
                ? 'equipped_glasses'
                : item.category === 'Mascot'
                  ? 'equipped_mascot'
                  : 'equipped_background';
          db.prepare(`UPDATE users SET coins = coins - ?, equipped_item = ?, ${col} = ? WHERE id = ?`).run(
            item.price,
            item.slug,
            item.slug,
            userId
          );
          db.prepare(
            'INSERT INTO user_inventory (id, user_id, shop_item_id, purchased_at) VALUES (?, ?, ?, ?)'
          ).run(createId('inv'), userId, item.id, new Date().toISOString());
        }

        recordTransaction(userId, 'shop_buy', 0, -item.price, `Membeli: ${item.name}`);
        const qBonus = advanceDailyQuest(userId, 'customize_frogy', 1);
        if (qBonus) {
          completedQuests.push(qBonus);
          recordTransaction(userId, 'quest_reward', qBonus.xpReward, qBonus.coinReward, 'Misi: customize_frogy');
        }
        return null;
      })();

      if (outcome) {
        return res.status(outcome.errorStatus).json({ error: outcome.errorMsg });
      }

      const user = getUserProfile(userId)!;
      broadcastUpdate('shop_updated');
      res.json({
        purchased: item,
        user,
        reward:
          completedQuests.length > 0
            ? {
                xpGained: user.xp - beforeUser.xp,
                coinsGained: Math.max(0, user.coins - (beforeUser.coins - item.price)),
                streakUpdated: false,
                newStreak: user.streakCount,
                leveledUp: user.level > beforeUser.level,
                newLevel: user.level,
                completedQuests,
              }
            : null,
      });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/shop/equip', requireAuthMiddleware, (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const userId = req.userId!;
      const parsed = parseWithSchema(ShopEquipSchema, req.body);

      if (parsed.unequipCategory) {
        const col =
          parsed.unequipCategory === 'Hat'
            ? 'equipped_hat'
            : parsed.unequipCategory === 'Glasses'
              ? 'equipped_glasses'
              : parsed.unequipCategory === 'Mascot'
                ? 'equipped_mascot'
                : 'equipped_background';
        db.prepare(`UPDATE users SET ${col} = ? WHERE id = ?`).run(
          parsed.unequipCategory === 'Mascot' ? 'frogy' : null,
          userId
        );
        const user = getUserProfile(userId)!;
        broadcastUpdate('shop_updated');
        return res.json({ user });
      }

      const item = db.prepare('SELECT * FROM shop_items WHERE id = ?').get(parsed.itemId) as
        | { id: string; slug: string; category: string }
        | undefined;
      if (!item) return res.status(404).json({ error: 'Item tidak ditemukan.' });

      const owned =
        item.slug === 'frogy' ||
        db
          .prepare('SELECT id FROM user_inventory WHERE user_id = ? AND shop_item_id = ?')
          .get(userId, item.id);
      if (!owned) {
        return res.status(403).json({ error: 'Beli aksesoris ini terlebih dahulu sebelum dipasang.' });
      }

      const beforeUser = getUserProfile(userId)!;
      const col =
        item.category === 'Hat'
          ? 'equipped_hat'
          : item.category === 'Glasses'
            ? 'equipped_glasses'
            : item.category === 'Mascot'
              ? 'equipped_mascot'
              : 'equipped_background';

      const completedQuests: any[] = [];
      db.transaction(() => {
        db.prepare(`UPDATE users SET equipped_item = ?, ${col} = ? WHERE id = ?`).run(
          item.slug,
          item.slug,
          userId
        );
        const qBonus = advanceDailyQuest(userId, 'customize_frogy', 1);
        if (qBonus) {
          completedQuests.push(qBonus);
          recordTransaction(userId, 'quest_reward', qBonus.xpReward, qBonus.coinReward, 'Misi: customize_frogy');
        }
      })();

      const user = getUserProfile(userId)!;
      broadcastUpdate('shop_updated');
      res.json({
        user,
        reward:
          completedQuests.length > 0
            ? {
                xpGained: user.xp - beforeUser.xp,
                coinsGained: user.coins - beforeUser.coins,
                streakUpdated: false,
                newStreak: user.streakCount,
                leveledUp: user.level > beforeUser.level,
                newLevel: user.level,
                completedQuests,
              }
            : null,
      });
    } catch (err) {
      next(err);
    }
  });

  // --- QUESTS / MISSIONS ---
  app.get('/api/quests', requireAuthMiddleware, (req: AuthedRequest, res: Response) => {
    const userId = req.userId!;
    ensureTodayQuests(userId);
    const today = getTodayDateStr();
    const quests = db
      .prepare(
        `SELECT id, title, quest_key as questKey, target_count as targetCount,
                current_count as currentCount, xp_reward as xpReward,
                coin_reward as coinReward, is_completed as isCompleted, date, user_id as userId
         FROM daily_quests WHERE user_id = ? AND date = ? ORDER BY rowid ASC`
      )
      .all(userId, today)
      .map((q: any) => ({ ...q, isCompleted: Boolean(q.isCompleted) }));

    res.json({ quests, user: getUserProfile(userId) });
  });

  app.post('/api/quests/trigger', requireAuthMiddleware, async (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const userId = req.userId!;
      const allowed = await enforceRateLimit('economy', userId, res);
      if (!allowed) return;

      const parsed = parseWithSchema(QuestTriggerSchema, req.body);
      const beforeUser = getUserProfile(userId)!;

      let completed: any = null;
      let streakResult = { streakUpdated: false, newStreak: beforeUser.streakCount, streakFreezeUsed: false };

      db.transaction(() => {
        completed = advanceDailyQuest(userId, parsed.questKey, 1);
        if (!completed) return;
        recordTransaction(userId, 'quest_reward', completed.xpReward, completed.coinReward, `Misi: ${parsed.questKey}`);
        streakResult = touchUserStreak(userId);
      })();

      if (!completed) {
        return res.status(400).json({ error: 'Misi ini sudah dituntaskan hari ini.' });
      }

      const afterUser = getUserProfile(userId)!;
      broadcastUpdate('quests_updated');
      res.json({
        user: afterUser,
        reward: {
          xpGained: afterUser.xp - beforeUser.xp,
          coinsGained: afterUser.coins - beforeUser.coins,
          streakUpdated: streakResult.streakUpdated,
          newStreak: streakResult.newStreak,
          streakFreezeUsed: streakResult.streakFreezeUsed,
          leveledUp: afterUser.level > beforeUser.level,
          newLevel: afterUser.level,
          completedQuests: [completed],
        },
      });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/quests/:id/claim', requireAuthMiddleware, async (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const userId = req.userId!;
      const allowed = await enforceRateLimit('economy', userId, res);
      if (!allowed) return;

      const row = db
        .prepare('SELECT id, quest_key, target_count, is_completed FROM daily_quests WHERE id = ? AND user_id = ?')
        .get(req.params.id, userId) as
        | { id: string; quest_key: string; target_count: number; is_completed: number }
        | undefined;
      if (!row) return res.status(404).json({ error: 'Misi tidak ditemukan.' });
      if (row.is_completed === 1) {
        return res.json({ user: getUserProfile(userId), reward: null });
      }

      const beforeUser = getUserProfile(userId)!;
      let completed: any = null;
      let streakResult = { streakUpdated: false, newStreak: beforeUser.streakCount, streakFreezeUsed: false };

      db.transaction(() => {
        completed = advanceDailyQuest(userId, row.quest_key, row.target_count);
        if (completed) {
          recordTransaction(userId, 'quest_reward', completed.xpReward, completed.coinReward, `Misi: ${row.quest_key}`);
          streakResult = touchUserStreak(userId);
        }
      })();

      const afterUser = getUserProfile(userId)!;
      res.json({
        user: afterUser,
        reward: completed
          ? {
              xpGained: afterUser.xp - beforeUser.xp,
              coinsGained: afterUser.coins - beforeUser.coins,
              streakUpdated: streakResult.streakUpdated,
              newStreak: streakResult.newStreak,
              streakFreezeUsed: streakResult.streakFreezeUsed,
              leveledUp: afterUser.level > beforeUser.level,
              newLevel: afterUser.level,
              completedQuests: [completed],
            }
          : null,
      });
    } catch (err) {
      next(err);
    }
  });

  // --- FOCUS SESSIONS ---
  app.post('/api/focus/start', requireAuthMiddleware, (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const userId = req.userId!;
      const parsed = parseWithSchema(FocusStartSchema, req.body);
      const id = createId('focus');
      const startedAt = new Date().toISOString();
      db.prepare(
        `INSERT INTO focus_sessions (id, user_id, duration_minutes, subject_name, started_at, reward_claimed)
         VALUES (?, ?, ?, ?, ?, 0)`
      ).run(id, userId, parsed.durationMinutes, parsed.subjectName || 'Umum', startedAt);
      res.status(201).json({ sessionId: id, startedAt });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/focus/complete', requireAuthMiddleware, async (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const userId = req.userId!;
      const allowed = await enforceRateLimit('economy', userId, res);
      if (!allowed) return;

      const parsed = parseWithSchema(FocusCompleteSchema, req.body);
      const session = db
        .prepare('SELECT * FROM focus_sessions WHERE id = ? AND user_id = ?')
        .get(parsed.sessionId, userId) as
        | {
            id: string;
            duration_minutes: number;
            subject_name: string;
            started_at: string;
            reward_claimed: number;
          }
        | undefined;
      if (!session) return res.status(404).json({ error: 'Sesi fokus tidak ditemukan.' });
      if (session.reward_claimed === 1) {
        return res.json({ user: getUserProfile(userId), reward: null });
      }

      const elapsedMs = Date.now() - new Date(session.started_at).getTime();
      const requiredMs = session.duration_minutes * 60_000 - FOCUS_SESSION_TOLERANCE_MS;
      if (elapsedMs < requiredMs) {
        return res.status(400).json({
          error: 'Sesi fokus belum mencapai durasi minimal yang dipilih.',
        });
      }

      const today = getTodayDateStr();
      const countRow = db
        .prepare(
          `SELECT COUNT(*) as cnt FROM transactions WHERE user_id = ? AND type = 'focus_complete' AND created_at LIKE ?`
        )
        .get(userId, `${today}%`) as { cnt: number };
      if ((countRow?.cnt || 0) >= MAX_DAILY_FOCUS_REWARDS) {
        return res.status(429).json({
          error: 'Batas hadiah sesi fokus harian tercapai. Istirahat dulu ya!',
        });
      }

      const grant = computeServerFocusReward(session.duration_minutes);
      const beforeUser = getUserProfile(userId)!;
      const completedQuests: any[] = [];
      let streakResult = { streakUpdated: false, newStreak: beforeUser.streakCount, streakFreezeUsed: false };

      db.transaction(() => {
        db.prepare('UPDATE focus_sessions SET completed_at = ?, reward_claimed = 1 WHERE id = ?').run(
          new Date().toISOString(),
          session.id
        );
        db.prepare('UPDATE users SET xp = xp + ?, coins = coins + ? WHERE id = ?').run(
          grant.xp,
          grant.coins,
          userId
        );
        recordTransaction(
          userId,
          'focus_complete',
          grant.xp,
          grant.coins,
          `Sesi fokus ${session.duration_minutes}m (${session.subject_name})`
        );
        streakResult = touchUserStreak(userId);
        const q = advanceDailyQuest(userId, 'focus_sprint', 1);
        if (q) {
          completedQuests.push(q);
          recordTransaction(userId, 'quest_reward', q.xpReward, q.coinReward, 'Misi: focus_sprint');
        }
      })();

      const afterUser = getUserProfile(userId)!;
      res.json({
        user: afterUser,
        reward: {
          xpGained: afterUser.xp - beforeUser.xp,
          coinsGained: afterUser.coins - beforeUser.coins,
          streakUpdated: streakResult.streakUpdated,
          newStreak: streakResult.newStreak,
          streakFreezeUsed: streakResult.streakFreezeUsed,
          leveledUp: afterUser.level > beforeUser.level,
          newLevel: afterUser.level,
          completedQuests,
        },
      });
    } catch (err) {
      next(err);
    }
  });

  // --- LEADERBOARD (public display fields only; zero emails or peer internal UIDs) ---
  app.get('/api/leaderboard', requireAuthMiddleware, (req: AuthedRequest, res: Response) => {
    const currentUserId = req.userId!;
    const rows = db
      .prepare(
        `SELECT u.id, u.name, u.xp, u.streak_count as streakCount,
                u.equipped_hat as equippedHat, u.equipped_glasses as equippedGlasses,
                u.equipped_background as equippedBackground, u.equipped_mascot as equippedMascot,
                (SELECT COUNT(*) FROM file_items fi WHERE fi.user_id = u.id AND fi.status = 'COMPLETED') as completedFiles
         FROM users u
         ORDER BY u.xp DESC, u.streak_count DESC`
      )
      .all() as any[];

    const entries = rows.map((row, index) => ({
      rank: index + 1,
      id: row.id === currentUserId ? row.id : `scholar_${index + 1}`,
      name: row.name,
      xp: row.xp,
      level: calculateLevel(row.xp).level,
      streakCount: row.streakCount,
      completedFiles: row.completedFiles || 0,
      equippedHat: row.equippedHat,
      equippedGlasses: row.equippedGlasses,
      equippedBackground: row.equippedBackground,
      equippedMascot: row.equippedMascot ?? 'frogy',
      isCurrentUser: row.id === currentUserId,
    }));

    res.json({ entries });
  });

  // --- FROGY STUDY BUDDY (GEMINI AI CHAT & ENCOURAGEMENTS) ---
  app.post('/api/frogy/chat', requireAuthMiddleware, async (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const userId = req.userId!;
      const okHour = await enforceRateLimit('ai', userId, res);
      if (!okHour) {
        logSecurityEvent('rate_limited', { requestId: req.requestId, uid: userId, route: '/api/frogy/chat' });
        return;
      }
      const okDay = await enforceRateLimit('aiDaily', userId, res);
      if (!okDay) {
        logSecurityEvent('rate_limited', { requestId: req.requestId, uid: userId, route: '/api/frogy/chat:daily' });
        return;
      }

      const parsed = parseWithSchema(FrogyChatSchema, req.body);
      const profile = getUserProfile(userId);
      const mergedContext: FrogyContextPayload = {
        userName: parsed.context?.userName || profile?.name,
        streakCount:
          typeof parsed.context?.streakCount === 'number'
            ? parsed.context.streakCount
            : profile?.streakCount,
        fileTitle: parsed.context?.fileTitle,
        fileType: parsed.context?.fileType,
        materialExcerpt: parsed.context?.materialExcerpt,
        notesExcerpt: parsed.context?.notesExcerpt,
        materialImage: parsed.context?.materialImage,
        isCompleted: parsed.context?.isCompleted,
        activityHint: parsed.context?.activityHint,
        preferredLanguage: parsed.context?.preferredLanguage,
      };

      const result = await runFrogyChat({
        message: parsed.message,
        history: parsed.history as FrogyChatTurn[] | undefined,
        model: parsed.model,
        context: mergedContext,
      });

      logSecurityEvent('ai_usage', {
        requestId: req.requestId,
        uid: userId,
        endpoint: 'frogy/chat',
        model: parsed.model || 'default',
        inputChars: parsed.message.length,
        excerptChars: parsed.context?.materialExcerpt?.length || 0,
      });

      res.json(result);
    } catch (error) {
      next(error);
    }
  });

  app.post('/api/frogy/tip', requireAuthMiddleware, async (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const userId = req.userId!;
      const okHour = await enforceRateLimit('ai', userId, res);
      if (!okHour) return;
      const okDay = await enforceRateLimit('aiDaily', userId, res);
      if (!okDay) return;

      const parsed = parseWithSchema(FrogyTipSchema, req.body);
      const profile = getUserProfile(userId);
      const mergedContext: FrogyContextPayload = {
        userName: parsed.context?.userName || profile?.name,
        streakCount:
          typeof parsed.context?.streakCount === 'number'
            ? parsed.context.streakCount
            : profile?.streakCount,
        fileTitle: parsed.context?.fileTitle,
        fileType: parsed.context?.fileType,
        materialExcerpt: parsed.context?.materialExcerpt,
        notesExcerpt: parsed.context?.notesExcerpt,
        materialImage: parsed.context?.materialImage,
        isCompleted: parsed.context?.isCompleted,
        activityHint: parsed.context?.activityHint,
        preferredLanguage: parsed.context?.preferredLanguage,
      };

      const result = await generateFrogyTip({
        kind: parsed.kind,
        context: mergedContext,
      });

      logSecurityEvent('ai_usage', {
        requestId: req.requestId,
        uid: userId,
        endpoint: 'frogy/tip',
      });

      res.json(result);
    } catch (error) {
      next(error);
    }
  });

  // --- STUDY ARENA (FLASHCARDS, DYNAMIC RANDOM QUIZ, BOSS BATTLE RPG) ---
  app.post('/api/arena/generate', requireAuthMiddleware, async (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const userId = req.userId!;
      const okHour = await enforceRateLimit('ai', userId, res);
      if (!okHour) return;
      const okDay = await enforceRateLimit('aiDaily', userId, res);
      if (!okDay) return;

      const parsed = parseWithSchema(ArenaGenerateSchema, req.body);
      const result = await generateArenaContent({
        mode: parsed.mode as ArenaGenerateMode,
        quizFormat: parsed.quizFormat as ArenaQuizFormat | undefined,
        questionCount: parsed.questionCount,
        variationSeed: parsed.variationSeed,
        avoidQuestions: parsed.avoidQuestions,
        preferredLanguage: parsed.preferredLanguage,
        topic: parsed.topic,
        fileTitle: parsed.fileTitle,
        materialExcerpt: parsed.materialExcerpt,
        notesExcerpt: parsed.notesExcerpt,
        materialImage: parsed.materialImage,
      });

      logSecurityEvent('ai_usage', {
        requestId: req.requestId,
        uid: userId,
        endpoint: 'arena/generate',
        mode: parsed.mode,
      });

      res.json(result);
    } catch (error) {
      next(error);
    }
  });

  app.post('/api/arena/reward', requireAuthMiddleware, async (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const userId = req.userId!;
      const allowed = await enforceRateLimit('economy', userId, res);
      if (!allowed) return;

      const parsed = parseWithSchema(ArenaRewardSchema, req.body);
      const grant = computeServerArenaReward(parsed);

      const beforeUser = getUserProfile(userId);
      if (!beforeUser) {
        return res.status(404).json({ error: 'Pengguna tidak ditemukan.' });
      }

      const today = getTodayDateStr();
      const sums = db
        .prepare(
          `SELECT COALESCE(SUM(xp_delta), 0) as usedXp, COALESCE(SUM(coins_delta), 0) as usedCoins
           FROM transactions WHERE user_id = ? AND type = 'arena_reward' AND created_at LIKE ?`
        )
        .get(userId, `${today}%`) as { usedXp: number; usedCoins: number };

      const xpDelta = Math.max(0, Math.min(grant.xp, MAX_DAILY_ARENA_XP - (sums?.usedXp || 0)));
      const coinsDelta = Math.max(0, Math.min(grant.coins, MAX_DAILY_ARENA_COINS - (sums?.usedCoins || 0)));

      let streakResult = { streakUpdated: false, newStreak: beforeUser.streakCount, streakFreezeUsed: false };
      db.transaction(() => {
        db.prepare('UPDATE users SET xp = xp + ?, coins = coins + ? WHERE id = ?').run(
          xpDelta,
          coinsDelta,
          userId
        );
        recordTransaction(
          userId,
          'arena_reward',
          xpDelta,
          coinsDelta,
          `Arena ${parsed.mode} (${parsed.correctCount}/${parsed.totalItems})`
        );
        streakResult = touchUserStreak(userId);
      })();

      const afterUser = getUserProfile(userId)!;
      broadcastUpdate('arena_reward');

      res.json({
        user: afterUser,
        reward: {
          xpGained: afterUser.xp - beforeUser.xp,
          coinsGained: afterUser.coins - beforeUser.coins,
          streakUpdated: streakResult.streakUpdated,
          newStreak: streakResult.newStreak,
          streakFreezeUsed: streakResult.streakFreezeUsed,
          leveledUp: afterUser.level > beforeUser.level,
          newLevel: afterUser.level,
          completedQuests: [],
        },
      });
    } catch (err) {
      next(err);
    }
  });

  // --- FOCUSTOWN LOBBY PRESENCE ---
  const localTownPresence = new Map<
    string,
    { id: string; cheerCount: number; updatedAt: string; [key: string]: unknown }
  >();

  app.get('/api/lobby/presence', requireAuthMiddleware, (req: AuthedRequest, res: Response) => {
    const entries = Array.from(localTownPresence.values())
      .map((entry) => ({
        ...entry,
        isCurrentUser: entry.id === req.userId,
      }))
      .sort(
        (a, b) =>
          new Date(String(b.updatedAt || 0)).getTime() -
          new Date(String(a.updatedAt || 0)).getTime()
      );
    res.json({ entries });
  });

  app.post('/api/lobby/presence', requireAuthMiddleware, (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const uid = req.userId!;
      const profile = getUserProfile(uid);
      if (!profile) {
        return res.status(404).json({ error: 'Profil pengguna tidak ditemukan.' });
      }
      const parsed = parseWithSchema(LobbyPresenceSchema, req.body);
      const existing = localTownPresence.get(uid);

      const entry = {
        id: uid,
        name: profile.name,
        zoneId: parsed.zoneId || 'library',
        seatIndex: parsed.seatIndex ?? 0,
        statusText: parsed.statusText || '',
        activeFileId: parsed.activeFileId ?? null,
        activeFileTitle: parsed.activeFileTitle ?? null,
        focusMinutes: parsed.focusMinutes ?? 25,
        focusEndsAt: parsed.focusEndsAt ?? null,
        isFocusing: Boolean(parsed.isFocusing),
        mood: parsed.mood || 'happy',
        equippedHat: profile.equippedHat ?? null,
        equippedGlasses: profile.equippedGlasses ?? null,
        equippedBackground: profile.equippedBackground ?? null,
        equippedMascot: profile.equippedMascot ?? 'frogy',
        cheerCount: existing?.cheerCount ?? 0,
        updatedAt: new Date().toISOString(),
      };
      localTownPresence.set(uid, entry);
      broadcastUpdate('lobby_presence');
      res.json({ entry: { ...entry, isCurrentUser: true } });
    } catch (err) {
      next(err);
    }
  });

  app.delete('/api/lobby/presence', requireAuthMiddleware, (req: AuthedRequest, res: Response) => {
    localTownPresence.delete(req.userId!);
    broadcastUpdate('lobby_presence');
    res.json({ ok: true });
  });

  app.post('/api/lobby/presence/:targetId/cheer', requireAuthMiddleware, (req: AuthedRequest, res: Response) => {
    const existing = localTownPresence.get(req.params.targetId);
    if (!existing) {
      return res.status(404).json({ error: 'Pelajar tidak lagi di FocusTown.' });
    }
    const updated = {
      ...existing,
      cheerCount: (existing.cheerCount || 0) + 1,
      updatedAt: new Date().toISOString(),
    };
    localTownPresence.set(req.params.targetId, updated);
    broadcastUpdate('lobby_presence');
    res.json({ entry: updated });
  });

  // --- UNIVERSAL MOODLE LMS INTEGRATION ---
  app.post('/api/lms/discover', requireAuthMiddleware, async (req: AuthedRequest, res: Response) => {
    try {
      const ok = await enforceRateLimit('lmsConnect', req.userId!, res);
      if (!ok) {
        logSecurityEvent('rate_limited', { requestId: req.requestId, uid: req.userId, route: '/api/lms/discover' });
        return;
      }
      const { baseUrl } = req.body as { baseUrl?: string };
      if (!baseUrl?.trim()) {
        return res.status(400).json({ error: 'URL LMS kampus wajib diisi.' });
      }
      const discovery = await discoverMoodleSite(baseUrl);
      res.json(discovery);
    } catch (err: any) {
      const status = err instanceof MoodleApiError ? err.statusCode : 400;
      res.status(status).json({
        error: err?.message || 'Gagal mendeteksi situs Moodle kampus.',
      });
    }
  });

  app.post('/api/lms/connect/standard', requireAuthMiddleware, async (req: AuthedRequest, res: Response) => {
    try {
      const ok = await enforceRateLimit('lmsConnect', req.userId!, res);
      if (!ok) {
        logSecurityEvent('rate_limited', { requestId: req.requestId, uid: req.userId, route: '/api/lms/connect/standard' });
        return;
      }
      const { baseUrl, universityName, username, password } = req.body as {
        baseUrl?: string;
        universityName?: string;
        username?: string;
        password?: string;
      };

      if (!baseUrl?.trim() || !username?.trim() || !password) {
        return res.status(400).json({
          error: 'URL kampus, username/NIM, dan kata sandi wajib diisi.',
        });
      }

      // Exchange credentials in memory and discard password immediately
      const token = await fetchStandardMoodleToken(baseUrl, username, password);
      const state = await saveAndSyncLmsConnection({
        userId: req.userId!,
        baseUrl,
        universityName,
        authType: 'standard',
        token,
      });

      res.json(state);
    } catch (err: any) {
      const status = err instanceof MoodleApiError ? err.statusCode : 400;
      res.status(status).json({
        error: err?.message || 'Gagal menghubungkan akun LMS kampus.',
      });
    }
  });

  app.post('/api/lms/connect/token', requireAuthMiddleware, async (req: AuthedRequest, res: Response) => {
    try {
      const ok = await enforceRateLimit('lmsConnect', req.userId!, res);
      if (!ok) {
        logSecurityEvent('rate_limited', { requestId: req.requestId, uid: req.userId, route: '/api/lms/connect/token' });
        return;
      }
      const { baseUrl, universityName, token } = req.body as {
        baseUrl?: string;
        universityName?: string;
        token?: string;
      };

      if (!baseUrl?.trim() || !token?.trim()) {
        return res.status(400).json({
          error: 'URL LMS kampus dan Web Service Token wajib diisi.',
        });
      }

      const state = await saveAndSyncLmsConnection({
        userId: req.userId!,
        baseUrl,
        universityName,
        authType: 'sso',
        token,
      });

      res.json(state);
    } catch (err: any) {
      const status = err instanceof MoodleApiError ? err.statusCode : 400;
      res.status(status).json({
        error: err?.message || 'Token LMS tidak valid atau gagal dihubungkan.',
      });
    }
  });

  app.get('/api/lms/status', requireAuthMiddleware, (_req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const state = getLmsStateForUser(_req.userId!);
      res.json(state);
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/lms/sync', requireAuthMiddleware, async (req: AuthedRequest, res: Response) => {
    try {
      const state = await syncLmsForUser(req.userId!);
      res.json(state);
    } catch (err: any) {
      if (err instanceof MoodleTokenExpiredError) {
        const state = getLmsStateForUser(req.userId!);
        return res.status(401).json({
          error: err.message,
          expired: true,
          state,
        });
      }
      const status = err instanceof MoodleApiError ? err.statusCode : 400;
      res.status(status).json({
        error: err?.message || 'Gagal melakukan sinkronisasi dengan LMS kampus.',
      });
    }
  });

  app.patch('/api/lms/assignments/:id', requireAuthMiddleware, (req: AuthedRequest, res: Response) => {
    try {
      const { isCompleted } = req.body as { isCompleted?: boolean };
      const updated = toggleLmsAssignmentCompletion(
        req.userId!,
        req.params.id,
        Boolean(isCompleted)
      );
      res.json(updated);
    } catch (err: any) {
      res.status(404).json({
        error: err?.message || 'Gagal memperbarui status tugas.',
      });
    }
  });

  app.patch('/api/lms/courses/:id/visibility', requireAuthMiddleware, (req: AuthedRequest, res: Response) => {
    try {
      const { isHidden } = req.body as { isHidden?: boolean };
      const updated = toggleLmsCourseVisibility(req.userId!, req.params.id, Boolean(isHidden));
      res.json(updated);
    } catch (err: any) {
      res.status(404).json({
        error: err?.message || 'Gagal memperbarui visibilitas mata kuliah.',
      });
    }
  });

  app.get('/api/lms/courses/:courseId/contents', requireAuthMiddleware, async (req: AuthedRequest, res: Response) => {
    try {
      const sections = await getLmsCourseContentsForUser(req.userId!, req.params.courseId);
      res.json({ sections });
    } catch (err: any) {
      if (err instanceof MoodleTokenExpiredError) {
        return res.status(401).json({ error: err.message, expired: true });
      }
      const status = err instanceof MoodleApiError ? err.statusCode : 400;
      res.status(status).json({
        error: err?.message || 'Gagal memuat materi mata kuliah dari LMS.',
      });
    }
  });

  app.get('/api/lms/file', requireAuthMiddleware, async (req: AuthedRequest, res: Response) => {
    try {
      const rawUrl = typeof req.query.url === 'string' ? req.query.url : '';
      if (!rawUrl) {
        return res.status(400).json({ error: 'Parameter url berkas wajib diisi.' });
      }

      const { authenticatedUrl, filenameHint } = await resolveAuthorizedLmsFileUrl(
        req.userId!,
        rawUrl
      );
      await assertSafeMoodleUrl(authenticatedUrl);

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 10_000);
      let upstream: globalThis.Response;
      try {
        upstream = await fetch(authenticatedUrl, {
          redirect: 'manual',
          signal: controller.signal,
          headers: { 'User-Agent': 'FrogyStudy-LMS/1.0' },
        });
      } finally {
        clearTimeout(timer);
      }

      if (!upstream.ok) {
        return res.status(upstream.status).json({
          error: `Gagal mengunduh file dari LMS (${upstream.status}).`,
        });
      }

      const contentLength = Number(upstream.headers.get('content-length') || '0');
      if (Number.isFinite(contentLength) && contentLength > MAX_LMS_PROXY_BYTES) {
        return res.status(413).json({ error: 'Ukuran berkas LMS melebihi batas maksimal 20 MB.' });
      }

      const buf = Buffer.from(await upstream.arrayBuffer());
      if (buf.length > MAX_LMS_PROXY_BYTES) {
        return res.status(413).json({ error: 'Ukuran berkas LMS melebihi batas maksimal 20 MB.' });
      }

      const contentType = upstream.headers.get('content-type') || 'application/octet-stream';
      const safeInlineMime =
        contentType.startsWith('application/pdf') ||
        contentType.startsWith('image/png') ||
        contentType.startsWith('image/jpeg') ||
        contentType.startsWith('image/webp');
      const isDownload = req.query.download === '1' || !safeInlineMime;

      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Content-Type', contentType);
      res.setHeader('Content-Length', String(buf.length));
      res.setHeader(
        'Content-Disposition',
        `${isDownload ? 'attachment' : 'inline'}; filename="${filenameHint.replace(/"/g, '')}"`
      );
      res.setHeader('Cache-Control', 'private, no-store');
      res.status(200).send(buf);
    } catch (err: any) {
      logSecurityEvent('ssrf_blocked', { requestId: req.requestId, uid: req.userId, route: '/api/lms/file' });
      res.status(400).json({
        error: err?.message || 'Gagal mengakses berkas LMS secara aman.',
      });
    }
  });

  app.get('/api/lms/assignments/:assignId/submission', requireAuthMiddleware, async (req: AuthedRequest, res: Response) => {
    try {
      const assignId = Number(String(req.params.assignId).replace(/^sassign_/, '').trim());
      if (!Number.isFinite(assignId) || assignId <= 0) {
        return res.status(400).json({ error: 'ID tugas LMS tidak valid.' });
      }
      const submission = await getLmsAssignmentSubmissionForUser(req.userId!, assignId);
      res.json({ submission });
    } catch (err: any) {
      if (err instanceof MoodleTokenExpiredError) {
        return res.status(401).json({ error: err.message, expired: true });
      }
      const status = err instanceof MoodleApiError ? err.statusCode : 400;
      res.status(status).json({ error: err?.message || 'Gagal memuat status pengumpulan tugas.' });
    }
  });

  app.post('/api/lms/assignments/:assignId/submit', requireAuthMiddleware, async (req: AuthedRequest, res: Response) => {
    try {
      const assignId = Number(String(req.params.assignId).replace(/^sassign_/, '').trim());
      if (!Number.isFinite(assignId) || assignId <= 0) {
        return res.status(400).json({ error: 'ID tugas LMS tidak valid.' });
      }
      const { onlineText, fileBase64, fileName, fileMime, finalize } = req.body as {
        onlineText?: string;
        fileBase64?: string;
        fileName?: string;
        fileMime?: string;
        finalize?: boolean;
      };
      let fileBuffer: Buffer | undefined;
      const trimmedFileName = fileName?.trim() || '';
      if (typeof fileBase64 === 'string' && trimmedFileName) {
        const cleanB64 = fileBase64.includes(',') ? fileBase64.split(',')[1] || '' : fileBase64;
        if (!cleanB64.trim()) {
          return res.status(400).json({ error: 'Berkas kosong (0 byte) tidak dapat diunggah.' });
        }
        fileBuffer = Buffer.from(cleanB64, 'base64');
        if (fileBuffer.length === 0) {
          return res.status(400).json({ error: 'Berkas kosong (0 byte) tidak dapat diunggah.' });
        }
        if (fileBuffer.length > MAX_UPLOAD_BYTES) {
          return res.status(413).json({ error: 'Lampiran melebihi batas maksimal 20 MB.' });
        }
      }
      const result = await submitLmsAssignmentForUser(req.userId!, {
        moodleAssignId: assignId,
        onlineText,
        fileName: trimmedFileName || undefined,
        fileBuffer,
        fileMime,
        finalize: Boolean(finalize),
      });
      res.json(result);
    } catch (err: any) {
      if (err instanceof MoodleTokenExpiredError) {
        return res.status(401).json({ error: err.message, expired: true });
      }
      const status = err instanceof MoodleApiError ? err.statusCode : 400;
      res.status(status).json({
        error: err?.message || 'Gagal mengirim tugas ke LMS.',
        wsSupported: err?.errorcode !== 'accessexception',
      });
    }
  });

  app.get('/api/lms/attendance', requireAuthMiddleware, async (req: AuthedRequest, res: Response) => {
    try {
      const data = await getLmsAttendanceForUser(req.userId!);
      res.json(data);
    } catch (err: any) {
      if (err instanceof MoodleTokenExpiredError) {
        return res.status(401).json({ error: err.message, expired: true });
      }
      const status = err instanceof MoodleApiError ? err.statusCode : 400;
      res.status(status).json({ error: err?.message || 'Gagal memuat jadwal presensi LMS.' });
    }
  });

  app.post('/api/lms/attendance/submit', requireAuthMiddleware, async (req: AuthedRequest, res: Response) => {
    try {
      const { sessionId, statusId, password } = req.body as {
        sessionId?: number;
        statusId?: number;
        password?: string;
      };
      if (!sessionId || !statusId) {
        return res.status(400).json({ error: 'Session ID dan status presensi wajib dipilih.' });
      }
      const result = await submitLmsAttendanceForUser(req.userId!, {
        sessionId: Number(sessionId),
        statusId: Number(statusId),
        password,
      });
      res.json(result);
    } catch (err: any) {
      if (err instanceof MoodleTokenExpiredError) {
        return res.status(401).json({ error: err.message, expired: true });
      }
      const status = err instanceof MoodleApiError ? err.statusCode : 400;
      res.status(status).json({
        error: err?.message || 'Gagal mencatat presensi ke Moodle.',
        errorcode: err?.errorcode,
        wsSupported: err?.errorcode !== 'accessexception',
      });
    }
  });

  app.post('/api/lms/attendance/auto-checkin', requireAuthMiddleware, async (req: AuthedRequest, res: Response) => {
    try {
      const {
        preferredAcronyms,
        qrOrPassword,
        passwordMap,
        coursePasswordMap,
        occByCourse,
        onlyMyGroup,
        sessionType,
        courseIds,
      } = req.body as {
        preferredAcronyms?: string[];
        qrOrPassword?: string;
        passwordMap?: Record<number, string>;
        coursePasswordMap?: Record<number, string>;
        occByCourse?: Record<number, string>;
        onlyMyGroup?: boolean;
        sessionType?: 'all' | 'lecture' | 'tutorial';
        courseIds?: number[];
      };
      const result = await autoCheckInLmsAttendanceForUser(req.userId!, {
        preferredAcronyms,
        qrOrPassword,
        passwordMap,
        coursePasswordMap,
        occByCourse,
        onlyMyGroup,
        sessionType,
        courseIds,
      });
      res.json(result);
    } catch (err: any) {
      if (err instanceof MoodleTokenExpiredError) {
        return res.status(401).json({ error: err.message, expired: true });
      }
      const status = err instanceof MoodleApiError ? err.statusCode : 400;
      res.status(status).json({
        error: err?.message || 'Gagal menjalankan auto-input presensi.',
      });
    }
  });

  // --- ATTENDANCE TRACKER (DIRECT SPECTRUM SYNC + MANUAL CRUD) ---
  app.post('/api/lms/attendance/sync', requireAuthMiddleware, async (req: AuthedRequest, res: Response) => {
    try {
      const result = await syncLmsAttendanceToTracker(req.userId!);
      broadcastUpdate('lms_attendance_synced');
      res.json(result);
    } catch (err: any) {
      if (err instanceof MoodleTokenExpiredError) {
        return res.status(401).json({ error: err.message, expired: true });
      }
      const status = err instanceof MoodleApiError ? err.statusCode : 400;
      res.status(status).json({
        error: err?.message || 'Gagal menyinkronkan presensi dari SPeCTRUM.',
      });
    }
  });

  app.get('/api/lms/attendance/tracker', requireAuthMiddleware, (req: AuthedRequest, res: Response) => {
    const tracker = listAttendanceTracker(req.userId!);
    res.json(tracker);
  });

  app.post('/api/lms/attendance/courses', requireAuthMiddleware, (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const parsed = parseWithSchema(AttendanceCourseUpsertSchema, req.body);
      const course = upsertAttendanceCourse(req.userId!, parsed);
      res.status(201).json({ course });
    } catch (err) {
      next(err);
    }
  });

  app.patch('/api/lms/attendance/courses/:id', requireAuthMiddleware, (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const parsed = parseWithSchema(AttendanceCourseUpsertSchema, req.body);
      const course = upsertAttendanceCourse(req.userId!, {
        ...parsed,
        id: req.params.id,
      });
      res.json({ course });
    } catch (err) {
      next(err);
    }
  });

  app.delete('/api/lms/attendance/courses/:id', requireAuthMiddleware, (req: AuthedRequest, res: Response) => {
    const deleted = deleteAttendanceCourse(req.userId!, req.params.id);
    if (!deleted) {
      return res.status(404).json({ error: 'Kursus absensi tidak ditemukan.' });
    }
    res.json({ deleted: true });
  });

  app.post('/api/lms/attendance/records', requireAuthMiddleware, (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const parsed = parseWithSchema(AttendanceRecordCreateSchema, req.body);
      const result = createAttendanceRecord(req.userId!, parsed);
      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  });

  app.patch('/api/lms/attendance/records/:id', requireAuthMiddleware, (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const parsed = parseWithSchema(AttendanceRecordUpdateSchema, req.body);
      const result = updateAttendanceRecord(req.userId!, req.params.id, parsed);
      if (!result) {
        return res.status(404).json({ error: 'Log sesi kehadiran tidak ditemukan.' });
      }
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  app.delete('/api/lms/attendance/records/:id', requireAuthMiddleware, (req: AuthedRequest, res: Response) => {
    const result = deleteAttendanceRecord(req.userId!, req.params.id);
    if (!result.deleted) {
      return res.status(404).json({ error: 'Log sesi kehadiran tidak ditemukan.' });
    }
    res.json(result);
  });

  app.get('/api/lms/attendance/schedules', requireAuthMiddleware, (req: AuthedRequest, res: Response) => {
    const schedules = listAttendanceSchedules(req.userId!);
    res.json({ schedules });
  });

  app.post('/api/lms/attendance/schedules', requireAuthMiddleware, (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const parsed = parseWithSchema(AttendanceScheduleUpsertSchema, req.body);
      const schedule = upsertAttendanceSchedule(req.userId!, parsed);
      res.status(201).json({ schedule });
    } catch (err) {
      next(err);
    }
  });

  app.patch('/api/lms/attendance/schedules/:id', requireAuthMiddleware, (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const parsed = parseWithSchema(AttendanceScheduleUpsertSchema, req.body);
      const schedule = upsertAttendanceSchedule(req.userId!, {
        ...parsed,
        id: req.params.id,
      });
      res.json({ schedule });
    } catch (err) {
      next(err);
    }
  });

  app.delete('/api/lms/attendance/schedules/:id', requireAuthMiddleware, (req: AuthedRequest, res: Response) => {
    const deleted = deleteAttendanceSchedule(req.userId!, req.params.id);
    if (!deleted) {
      return res.status(404).json({ error: 'Jadwal kelas berulang tidak ditemukan.' });
    }
    res.json({ deleted: true });
  });

  app.post('/api/lms/attendance/check-in', requireAuthMiddleware, async (req: AuthedRequest, res: Response) => {
    try {
      const parsed = parseWithSchema(ScheduleGatedCheckInSchema, req.body);
      const result = await performScheduleGatedCheckIn(req.userId!, parsed);
      broadcastUpdate('lms_attendance_checked_in');
      res.json(result);
    } catch (err: any) {
      if (err instanceof MoodleTokenExpiredError) {
        return res.status(401).json({ error: err.message, expired: true });
      }
      const status =
        err instanceof MoodleApiError
          ? err.statusCode
          : err?.statusCode && Number.isFinite(err.statusCode)
            ? Number(err.statusCode)
            : 400;
      res.status(status).json({
        error: err?.message || 'Gagal memproses check-in presensi terjadwal.',
        errorcode: err?.errorcode,
      });
    }
  });

  app.post('/api/lms/courses/completion', requireAuthMiddleware, async (req: AuthedRequest, res: Response) => {
    try {
      const parsed = parseWithSchema(CourseModuleCompletionSchema, req.body);
      const result = await toggleCourseModuleCompletionForUser(req.userId!, parsed);
      res.json(result);
    } catch (err: any) {
      if (err instanceof MoodleTokenExpiredError) {
        return res.status(401).json({ error: err.message, expired: true });
      }
      const status = err instanceof MoodleApiError ? err.statusCode : 400;
      res.status(status).json({ error: err?.message || 'Gagal memperbarui status selesai modul.' });
    }
  });

  app.get('/api/lms/calendar', requireAuthMiddleware, async (req: AuthedRequest, res: Response) => {
    try {
      const events = await getLmsCalendarEventsForUser(req.userId!);
      res.json({ events });
    } catch (err: any) {
      if (err instanceof MoodleTokenExpiredError) {
        return res.status(401).json({ error: err.message, expired: true });
      }
      const status = err instanceof MoodleApiError ? err.statusCode : 400;
      res.status(status).json({ error: err?.message || 'Gagal memuat kalender akademik SPeCTRUM.' });
    }
  });

  app.get('/api/lms/groups', requireAuthMiddleware, async (req: AuthedRequest, res: Response) => {
    try {
      const groups = await getLmsCourseGroupsForUser(req.userId!);
      res.json({ groups });
    } catch (err: any) {
      if (err instanceof MoodleTokenExpiredError) {
        return res.status(401).json({ error: err.message, expired: true });
      }
      const status = err instanceof MoodleApiError ? err.statusCode : 400;
      res.status(status).json({ error: err?.message || 'Gagal memuat info grup dan Occ SPeCTRUM.' });
    }
  });

  app.get('/api/lms/notifications', requireAuthMiddleware, async (req: AuthedRequest, res: Response) => {
    try {
      const data = await getLmsNotificationsForUser(req.userId!);
      res.json(data);
    } catch (err: any) {
      if (err instanceof MoodleTokenExpiredError) {
        return res.status(401).json({ error: err.message, expired: true });
      }
      const status = err instanceof MoodleApiError ? err.statusCode : 400;
      res.status(status).json({ error: err?.message || 'Gagal memuat notifikasi SPeCTRUM.' });
    }
  });

  app.post('/api/lms/notifications/read', requireAuthMiddleware, async (req: AuthedRequest, res: Response) => {
    try {
      const parsed = parseWithSchema(NotificationReadSchema, req.body);
      const result = await markLmsNotificationReadForUser(req.userId!, parsed.notificationId);
      res.json(result);
    } catch (err: any) {
      if (err instanceof MoodleTokenExpiredError) {
        return res.status(401).json({ error: err.message, expired: true });
      }
      const status = err instanceof MoodleApiError ? err.statusCode : 400;
      res.status(status).json({ error: err?.message || 'Gagal menandai notifikasi telah dibaca.' });
    }
  });

  app.get('/api/lms/academic-overview', requireAuthMiddleware, async (req: AuthedRequest, res: Response) => {
    try {
      const overview = await getLmsAcademicOverviewForUser(req.userId!);
      res.json(overview);
    } catch (err: any) {
      if (err instanceof MoodleTokenExpiredError) {
        return res.status(401).json({ error: err.message, expired: true });
      }
      const status = err instanceof MoodleApiError ? err.statusCode : 400;
      res.status(status).json({ error: err?.message || 'Gagal memuat nilai dan kuis LMS.' });
    }
  });

  app.get('/api/lms/forums/:discussionId/posts', requireAuthMiddleware, async (req: AuthedRequest, res: Response) => {
    try {
      const discussionId = Number(req.params.discussionId);
      if (!Number.isFinite(discussionId) || discussionId <= 0) {
        return res.status(400).json({ error: 'ID diskusi forum tidak valid.' });
      }
      const posts = await getLmsForumPostsForUser(req.userId!, discussionId);
      res.json({ posts });
    } catch (err: any) {
      if (err instanceof MoodleTokenExpiredError) {
        return res.status(401).json({ error: err.message, expired: true });
      }
      const status = err instanceof MoodleApiError ? err.statusCode : 400;
      res.status(status).json({ error: err?.message || 'Gagal memuat balasan diskusi.' });
    }
  });

  app.post('/api/lms/forums/reply', requireAuthMiddleware, async (req: AuthedRequest, res: Response) => {
    try {
      const { postId, subject, message } = req.body as {
        postId?: number;
        subject?: string;
        message?: string;
      };
      if (!postId || !message?.trim()) {
        return res.status(400).json({ error: 'Isi pesan balasan wajib diisi.' });
      }
      const result = await replyLmsForumPostForUser(req.userId!, Number(postId), subject || '', message);
      res.json(result);
    } catch (err: any) {
      if (err instanceof MoodleTokenExpiredError) {
        return res.status(401).json({ error: err.message, expired: true });
      }
      const status = err instanceof MoodleApiError ? err.statusCode : 400;
      res.status(status).json({ error: err?.message || 'Gagal mengirim balasan forum.' });
    }
  });

  app.post('/api/lms/forums/create', requireAuthMiddleware, async (req: AuthedRequest, res: Response) => {
    try {
      const { forumId, subject, message } = req.body as {
        forumId?: number;
        subject?: string;
        message?: string;
      };
      if (!forumId || !subject?.trim() || !message?.trim()) {
        return res.status(400).json({ error: 'Forum, judul, dan isi diskusi wajib diisi.' });
      }
      const result = await createLmsForumDiscussionForUser(req.userId!, Number(forumId), subject, message);
      res.json(result);
    } catch (err: any) {
      if (err instanceof MoodleTokenExpiredError) {
        return res.status(401).json({ error: err.message, expired: true });
      }
      const status = err instanceof MoodleApiError ? err.statusCode : 400;
      res.status(status).json({ error: err?.message || 'Gagal membuat topik forum baru.' });
    }
  });

  app.delete('/api/lms/connection', requireAuthMiddleware, (req: AuthedRequest, res: Response) => {
    const result = disconnectLmsForUser(req.userId!);
    res.json(result);
  });

  app.post('/api/lms/disconnect', requireAuthMiddleware, (req: AuthedRequest, res: Response) => {
    const result = disconnectLmsForUser(req.userId!);
    res.json(result);
  });

  app.delete('/api/lms/disconnect', requireAuthMiddleware, (req: AuthedRequest, res: Response) => {
    const result = disconnectLmsForUser(req.userId!);
    res.json(result);
  });

  app.all('/api/*', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'Endpoint API tidak ditemukan.' });
  });

  app.use('/api', (err: any, req: AuthedRequest, res: Response, _next: NextFunction) => {
    if (res.headersSent) return;
    sendSafeError(res, err, req.requestId || 'unknown');
  });

  return app;
}

async function startServer() {
  const app = createApp();

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const PORT = Number(process.env.PORT) || 3000;
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`AnimalStudy server running on http://0.0.0.0:${PORT}`);
  });
}

if (!process.env.VITEST) {
  startServer();
}
