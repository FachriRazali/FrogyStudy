import express, { Request, Response, NextFunction } from 'express';
import path from 'path';
import fs from 'fs';
import multer from 'multer';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { createServer as createViteServer } from 'vite';
import {
  db,
  initDatabase,
  UPLOADS_DIR,
  createId,
  getUserProfile,
  ensureTodayQuests,
  advanceDailyQuest,
  touchUserStreak,
  getTodayDateStr,
  calculateLevel,
} from './server/db';
import { Readable } from 'stream';
import { encryptSensitiveData, decryptSensitiveData } from './lib/crypto';
import {
  FrogyChatTurn,
  FrogyContextPayload,
  generateFrogyTip,
  runFrogyChat,
} from './server/frogyAi';
import {
  ArenaGenerateMode,
  ArenaQuizFormat,
  generateArenaContent,
} from './server/arenaAi';
import {
  discoverMoodleSite,
  fetchStandardMoodleToken,
  MoodleApiError,
  MoodleTokenExpiredError,
} from './lib/moodle';
import {
  autoCheckInLmsAttendanceForUser,
  createLmsForumDiscussionForUser,
  disconnectLmsForUser,
  getLmsAcademicOverviewForUser,
  getLmsAssignmentSubmissionForUser,
  getLmsAttendanceForUser,
  getLmsCourseContentsForUser,
  getLmsForumPostsForUser,
  getLmsStateForUser,
  replyLmsForumPostForUser,
  resolveAuthorizedLmsFileUrl,
  restoreLmsConnectionFromToken,
  saveAndSyncLmsConnection,
  submitLmsAssignmentForUser,
  submitLmsAttendanceForUser,
  syncLmsForUser,
  toggleLmsAssignmentCompletion,
  toggleLmsCourseVisibility,
} from './lib/lms-sync';

initDatabase();

const JWT_SECRET = process.env.JWT_SECRET || 'frogystudy-local-dev-secret-2026';
const DEFAULT_USER_ID = 'user_nadia_01';

// Real-time Server-Sent Events clients registry
const sseClients = new Set<Response>();
function broadcastUpdate(type: string, payload: Record<string, unknown> = {}) {
  const data = JSON.stringify({ type, timestamp: Date.now(), ...payload });
  for (const res of sseClients) {
    res.write(`event: sync\ndata: ${data}\n\n`);
  }
}

interface AuthedRequest extends Request {
  userId?: string;
}

function attachUser(req: AuthedRequest, _res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7);
    try {
      const decoded = jwt.verify(token, JWT_SECRET) as { userId: string };
      const exists = db.prepare('SELECT id FROM users WHERE id = ?').get(decoded.userId);
      if (exists) {
        req.userId = decoded.userId;
        return next();
      }
    } catch {
      // Fallback to default seeded student if token expired/invalid
    }
  }
  req.userId = DEFAULT_USER_ID;
  next();
}

function attachLmsUser(req: AuthedRequest, _res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7);
    try {
      const decoded = jwt.verify(token, JWT_SECRET) as { userId: string };
      if (decoded?.userId) {
        req.userId = decoded.userId;
        return next();
      }
    } catch {
      // Ignore invalid JWT
    }
  }
  const headerUid = req.headers['x-frogy-user-id'];
  const queryUid = typeof req.query.uid === 'string' ? req.query.uid : undefined;
  const candidate =
    typeof headerUid === 'string' ? headerUid.trim() : queryUid?.trim() || '';
  if (candidate && /^[a-zA-Z0-9_-]{4,128}$/.test(candidate)) {
    req.userId = candidate;
    return next();
  }
  req.userId = DEFAULT_USER_ID;
  next();
}

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    cb(null, UPLOADS_DIR);
  },
  filename: (_req, file, cb) => {
    const safeExt = path.extname(file.originalname).toLowerCase() || '.bin';
    const baseName = path
      .basename(file.originalname, safeExt)
      .replace(/[^a-zA-Z0-9-_]/g, '-')
      .slice(0, 48);
    cb(null, `${Date.now()}-${baseName}${safeExt}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 20 * 1024 * 1024 },
});

function inferFileType(filename: string, mimetype: string): string {
  const ext = path.extname(filename).toLowerCase();
  if (ext === '.pdf' || mimetype === 'application/pdf') return 'PDF';
  if (ext === '.docx' || ext === '.doc') return 'DOCX';
  if (ext === '.pptx' || ext === '.ppt') return 'PPTX';
  if (['.png', '.jpg', '.jpeg', '.webp', '.gif'].includes(ext) || mimetype.startsWith('image/')) {
    return 'IMAGE';
  }
  if (ext === '.md') return 'MD';
  if (ext === '.txt') return 'TXT';
  return ext.replace('.', '').toUpperCase() || 'FILE';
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

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '12mb' }));

  // Serve uploaded files directly from /public/uploads
  app.use('/uploads', express.static(UPLOADS_DIR));

  // Real-time sync endpoint (SSE)
  app.get('/api/events', (req, res) => {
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

  // --- AUTH ROUTES ---
  app.post('/api/auth/register', (req, res) => {
    const { name, email, password } = req.body as {
      name?: string;
      email?: string;
      password?: string;
    };

    if (!name?.trim() || !email?.trim() || !password || password.length < 6) {
      return res.status(400).json({ error: 'Nama, email valid, dan kata sandi (min. 6 karakter) wajib diisi.' });
    }

    const normalizedEmail = email.trim().toLowerCase();
    const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(normalizedEmail);
    if (existing) {
      return res.status(409).json({ error: 'Email sudah terdaftar. Silakan masuk dengan akun tersebut.' });
    }

    const userId = createId('user');
    const now = new Date().toISOString();
    const today = getTodayDateStr();
    const hashed = bcrypt.hashSync(password, 8);

    db.prepare(`
      INSERT INTO users (id, name, email, password, xp, coins, streak_count, last_active_date, created_at)
      VALUES (?, ?, ?, ?, 0, 100, 0, ?, ?)
    `).run(userId, name.trim(), normalizedEmail, hashed, today, now);

    // Seed starter folders for new user
    const insertFolder = db.prepare(
      'INSERT INTO folders (id, name, color, user_id, created_at) VALUES (?, ?, ?, ?, ?)'
    );
    insertFolder.run(createId('folder'), 'Materi Kuliah Umum', '#839174', userId, now);
    insertFolder.run(createId('folder'), 'Tugas & Latihan', '#FF4081', userId, now);
    ensureTodayQuests(userId);

    const token = jwt.sign({ userId }, JWT_SECRET, { expiresIn: '14d' });
    const user = getUserProfile(userId);
    broadcastUpdate('leaderboard_updated');
    res.status(201).json({ token, user });
  });

  app.post('/api/auth/login', (req, res) => {
    const { email, password } = req.body as { email?: string; password?: string };
    if (!email?.trim() || !password) {
      return res.status(400).json({ error: 'Email dan kata sandi wajib diisi.' });
    }

    const row = db
      .prepare('SELECT id, password FROM users WHERE email = ?')
      .get(email.trim().toLowerCase()) as { id: string; password: string } | undefined;

    if (!row || !bcrypt.compareSync(password, row.password)) {
      return res.status(401).json({ error: 'Email atau kata sandi tidak cocok.' });
    }

    ensureTodayQuests(row.id);
    const token = jwt.sign({ userId: row.id }, JWT_SECRET, { expiresIn: '14d' });
    const user = getUserProfile(row.id);
    res.json({ token, user });
  });

  app.get('/api/auth/me', attachUser, (req: AuthedRequest, res) => {
    const user = getUserProfile(req.userId!);
    if (!user) return res.status(404).json({ error: 'Pengguna tidak ditemukan.' });
    res.json({ user });
  });

  // --- DASHBOARD ---
  app.get('/api/dashboard', attachUser, (req: AuthedRequest, res) => {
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
  app.get('/api/folders', attachUser, (req: AuthedRequest, res) => {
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

  app.post('/api/folders', attachUser, (req: AuthedRequest, res) => {
    const userId = req.userId!;
    const { name, color } = req.body as { name?: string; color?: string };
    if (!name?.trim()) {
      return res.status(400).json({ error: 'Nama folder tidak boleh kosong.' });
    }
    const id = createId('folder');
    const now = new Date().toISOString();
    const safeColor = /^#[0-9A-Fa-f]{6}$/.test(color || '') ? color! : '#839174';
    const beforeUser = getUserProfile(userId)!;

    db.prepare(
      'INSERT INTO folders (id, name, color, user_id, created_at) VALUES (?, ?, ?, ?, ?)'
    ).run(id, name.trim(), safeColor, userId, now);

    const completedQuests = [];
    const qBonus = advanceDailyQuest(userId, 'create_folder', 1);
    if (qBonus) completedQuests.push(qBonus);
    const afterUser = getUserProfile(userId)!;

    broadcastUpdate('folders_updated', { userId });
    res.status(201).json({
      folder: {
        id,
        name: name.trim(),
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
  });

  app.delete('/api/folders/:id', attachUser, (req: AuthedRequest, res) => {
    const info = db
      .prepare('DELETE FROM folders WHERE id = ? AND user_id = ?')
      .run(req.params.id, req.userId!);
    if (info.changes === 0) {
      return res.status(404).json({ error: 'Folder tidak ditemukan.' });
    }
    broadcastUpdate('folders_updated', { userId: req.userId });
    res.json({ deleted: true });
  });

  // --- FILES ---
  app.get('/api/files', attachUser, (req: AuthedRequest, res) => {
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
    const params: any[] = [req.userId!];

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

  app.get('/api/files/:id', attachUser, (req: AuthedRequest, res) => {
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

  app.post('/api/files/upload', attachUser, upload.single('file'), (req: AuthedRequest, res) => {
    const userId = req.userId!;
    const uploaded = req.file;
    if (!uploaded) {
      return res.status(400).json({ error: 'Silakan pilih file untuk diunggah.' });
    }

    const title =
      (req.body.title as string | undefined)?.trim() ||
      path.basename(uploaded.originalname, path.extname(uploaded.originalname));
    const folderId = (req.body.folderId as string | undefined) || null;
    const fileType = inferFileType(uploaded.originalname, uploaded.mimetype);

    let contentText = '';
    if (fileType === 'TXT' || fileType === 'MD') {
      try {
        contentText = fs.readFileSync(uploaded.path, 'utf8').slice(0, 20000);
      } catch {
        contentText = '';
      }
    }

    const id = createId('file');
    const now = new Date().toISOString();
    const fileUrl = `/uploads/${uploaded.filename}`;

    const beforeUser = getUserProfile(userId)!;

    db.prepare(`
      INSERT INTO file_items (id, title, file_url, file_type, file_size, status, notes, content_text, folder_id, user_id, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, 'UNREAD', '', ?, ?, ?, ?, ?)
    `).run(id, title, fileUrl, fileType, uploaded.size, contentText, folderId, userId, now, now);

    // Advance upload daily quest
    const completedQuests = [];
    const questBonus = advanceDailyQuest(userId, 'upload_file', 1);
    if (questBonus) completedQuests.push(questBonus);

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

    broadcastUpdate('files_updated', { userId });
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
  });

  // Binary-only upload endpoint for Firebase Firestore mode (stores binary in /public/uploads)
  app.post('/api/files/upload-binary', upload.single('file'), (req, res) => {
    const uploaded = req.file;
    if (!uploaded) {
      return res.status(400).json({ error: 'Silakan pilih file untuk diunggah.' });
    }
    const fileType = inferFileType(uploaded.originalname, uploaded.mimetype);
    let contentText = '';
    if (fileType === 'TXT' || fileType === 'MD') {
      try {
        contentText = fs.readFileSync(uploaded.path, 'utf8').slice(0, 20000);
      } catch {
        contentText = '';
      }
    }
    res.status(201).json({
      fileUrl: `/uploads/${uploaded.filename}`,
      fileType,
      fileSize: uploaded.size,
      contentText,
      originalName: path.basename(uploaded.originalname, path.extname(uploaded.originalname)),
    });
  });

  // Quick-create Markdown study note directly in Study Drive
  app.post('/api/files/note', attachUser, (req: AuthedRequest, res) => {
    const userId = req.userId!;
    const { title, content, folderId } = req.body as {
      title?: string;
      content?: string;
      folderId?: string | null;
    };

    if (!title?.trim()) {
      return res.status(400).json({ error: 'Judul catatan wajib diisi.' });
    }

    const id = createId('file');
    const now = new Date().toISOString();
    const safeSlug = title
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .slice(0, 40);
    const filename = `${Date.now()}-${safeSlug || 'catatan'}.md`;
    const bodyText =
      content?.trim() || `# ${title.trim()}\n\n## Poin Penting\n- Tulis ringkasan materi di sini...`;
    fs.writeFileSync(path.join(UPLOADS_DIR, filename), bodyText, 'utf8');

    const beforeUser = getUserProfile(userId)!;
    db.prepare(`
      INSERT INTO file_items (id, title, file_url, file_type, file_size, status, notes, content_text, folder_id, user_id, created_at, updated_at)
      VALUES (?, ?, ?, 'MD', ?, 'IN_PROGRESS', ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      title.trim(),
      `/uploads/${filename}`,
      Buffer.byteLength(bodyText, 'utf8'),
      encryptSensitiveData(bodyText, 'file-notes'),
      bodyText,
      folderId || null,
      userId,
      now,
      now
    );

    const completedQuests = [];
    const questBonus = advanceDailyQuest(userId, 'upload_file', 1);
    if (questBonus) completedQuests.push(questBonus);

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

    broadcastUpdate('files_updated', { userId });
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
  });

  // Move file between folders directly in Study Drive
  app.patch('/api/files/:id/folder', attachUser, (req: AuthedRequest, res) => {
    const userId = req.userId!;
    const { folderId } = req.body as { folderId?: string | null };
    const existing = db
      .prepare('SELECT id FROM file_items WHERE id = ? AND user_id = ?')
      .get(req.params.id, userId);
    if (!existing) return res.status(404).json({ error: 'File tidak ditemukan.' });

    db.prepare('UPDATE file_items SET folder_id = ?, updated_at = ? WHERE id = ?').run(
      folderId || null,
      new Date().toISOString(),
      req.params.id
    );
    broadcastUpdate('files_updated', { userId });
    res.json({ updated: true });
  });

  app.patch('/api/files/:id/status', attachUser, (req: AuthedRequest, res) => {
    const userId = req.userId!;
    const { status } = req.body as { status?: string };
    if (!status || !['UNREAD', 'IN_PROGRESS', 'COMPLETED'].includes(status)) {
      return res.status(400).json({ error: 'Status tidak valid.' });
    }

    const existing = db
      .prepare('SELECT id, status FROM file_items WHERE id = ? AND user_id = ?')
      .get(req.params.id, userId) as { id: string; status: string } | undefined;

    if (!existing) {
      return res.status(404).json({ error: 'File tidak ditemukan.' });
    }

    const now = new Date().toISOString();
    const beforeUser = getUserProfile(userId)!;

    db.prepare('UPDATE file_items SET status = ?, updated_at = ? WHERE id = ?').run(
      status,
      now,
      existing.id
    );

    let reward = null;
    if (status === 'COMPLETED' && existing.status !== 'COMPLETED') {
      const BASE_XP = 50;
      const BASE_COINS = 20;

      db.prepare('UPDATE users SET xp = xp + ?, coins = coins + ? WHERE id = ?').run(
        BASE_XP,
        BASE_COINS,
        userId
      );

      const streakResult = touchUserStreak(userId);
      const completedQuests = [];
      const qResult = advanceDailyQuest(userId, 'complete_file', 1);
      if (qResult) completedQuests.push(qResult);

      const afterUser = getUserProfile(userId)!;
      reward = {
        xpGained: afterUser.xp - beforeUser.xp,
        coinsGained: afterUser.coins - beforeUser.coins,
        streakUpdated: streakResult.streakUpdated,
        newStreak: streakResult.newStreak,
        streakFreezeUsed: streakResult.streakFreezeUsed,
        leveledUp: afterUser.level > beforeUser.level,
        newLevel: afterUser.level,
        completedQuests,
      };
    }

    const updatedFileRaw = db
      .prepare(
        `SELECT fi.id, fi.title, fi.file_url as fileUrl, fi.file_type as fileType,
                fi.file_size as fileSize, fi.status, fi.notes, fi.content_text as contentText,
                fi.folder_id as folderId, f.name as folderName, f.color as folderColor,
                fi.user_id as userId, fi.created_at as createdAt, fi.updated_at as updatedAt
         FROM file_items fi
         LEFT JOIN folders f ON fi.folder_id = f.id
         WHERE fi.id = ?`
      )
      .get(existing.id) as any;
    const updatedFile = updatedFileRaw
      ? { ...updatedFileRaw, notes: decryptSensitiveData(updatedFileRaw.notes, 'file-notes') }
      : updatedFileRaw;

    const user = getUserProfile(userId)!;
    broadcastUpdate('files_updated', { userId });
    res.json({ file: updatedFile, user, reward });
  });

  app.patch('/api/files/:id/notes', attachUser, (req: AuthedRequest, res) => {
    const userId = req.userId!;
    const { notes } = req.body as { notes?: string };
    const existing = db
      .prepare('SELECT id, status, file_type as fileType, content_text as contentText FROM file_items WHERE id = ? AND user_id = ?')
      .get(req.params.id, userId) as { id: string; status: string; fileType: string; contentText: string } | undefined;

    if (!existing) {
      return res.status(404).json({ error: 'File tidak ditemukan.' });
    }

    const now = new Date().toISOString();
    const beforeUser = getUserProfile(userId)!;
    const nextStatus = existing.status === 'UNREAD' && (notes || '').trim().length > 0
      ? 'IN_PROGRESS'
      : existing.status;
    const nextContentText = existing.fileType === 'MD' ? (notes ?? '') : existing.contentText;
    const encryptedNotes = encryptSensitiveData(notes ?? '', 'file-notes');

    db.prepare('UPDATE file_items SET notes = ?, content_text = ?, status = ?, updated_at = ? WHERE id = ?').run(
      encryptedNotes,
      nextContentText,
      nextStatus,
      now,
      existing.id
    );

    const completedQuests = [];
    if ((notes || '').trim().length >= 5) {
      const questBonus = advanceDailyQuest(userId, 'save_notes', 1);
      if (questBonus) completedQuests.push(questBonus);
    }

    const afterUser = getUserProfile(userId)!;
    broadcastUpdate('notes_updated', { userId, fileId: existing.id });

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
  });

  app.delete('/api/files/:id', attachUser, (req: AuthedRequest, res) => {
    const row = db
      .prepare('SELECT id, file_url FROM file_items WHERE id = ? AND user_id = ?')
      .get(req.params.id, req.userId!) as { id: string; file_url: string } | undefined;

    if (!row) {
      return res.status(404).json({ error: 'File tidak ditemukan.' });
    }

    db.prepare('DELETE FROM file_items WHERE id = ?').run(row.id);

    // Avoid deleting shared seeded files used by peer entries
    const filename = path.basename(row.file_url);
    if (filename && /^\d+-/.test(filename)) {
      const target = path.join(UPLOADS_DIR, filename);
      if (fs.existsSync(target)) {
        try {
          fs.unlinkSync(target);
        } catch {
          // Ignore file unlink failure
        }
      }
    }

    broadcastUpdate('files_updated', { userId: req.userId });
    res.json({ deleted: true });
  });

  app.get('/api/files/:id/workspace', attachUser, (req: AuthedRequest, res) => {
    const userId = req.userId!;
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

  app.put('/api/files/:id/workspace', attachUser, (req: AuthedRequest, res) => {
    const userId = req.userId!;
    const { pages, materialEdit } = req.body as { pages?: unknown[]; materialEdit?: unknown };
    const existing = db
      .prepare('SELECT id FROM file_items WHERE id = ? AND user_id = ?')
      .get(req.params.id, userId);

    if (!existing) {
      return res.status(404).json({ error: 'File tidak ditemukan.' });
    }

    const existingRow = db
      .prepare('SELECT pages_json, material_edit_json FROM file_workspaces WHERE file_id = ? AND user_id = ?')
      .get(req.params.id, userId) as { pages_json: string; material_edit_json?: string } | undefined;

    const now = new Date().toISOString();
    const pagesJson =
      pages !== undefined
        ? encryptSensitiveData(JSON.stringify(Array.isArray(pages) ? pages : []), 'workspace-pages')
        : existingRow?.pages_json || encryptSensitiveData('[]', 'workspace-pages');
    const editJson =
      materialEdit !== undefined
        ? encryptSensitiveData(JSON.stringify(materialEdit || {}), 'workspace-edits')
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
  });

  // --- SHOP & WARDROBE ---
  app.get('/api/shop', attachUser, (req: AuthedRequest, res) => {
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

  app.post('/api/shop/buy', attachUser, (req: AuthedRequest, res) => {
    const userId = req.userId!;
    const { itemId } = req.body as { itemId?: string };
    const item = db.prepare('SELECT * FROM shop_items WHERE id = ?').get(itemId) as
      | { id: string; slug: string; name: string; category: string; price: number }
      | undefined;

    if (!item) return res.status(404).json({ error: 'Item toko tidak ditemukan.' });

    const isUtility = item.category === 'Utility';
    if (!isUtility) {
      const alreadyOwned = db
        .prepare('SELECT id FROM user_inventory WHERE user_id = ? AND shop_item_id = ?')
        .get(userId, item.id);
      if (alreadyOwned) {
        return res.status(400).json({ error: 'Kamu sudah memiliki aksesoris ini.' });
      }
    }

    const userRow = db.prepare('SELECT coins, streak_freezes FROM users WHERE id = ?').get(userId) as {
      coins: number;
      streak_freezes?: number | null;
    };
    if (isUtility && (userRow.streak_freezes ?? 0) >= 5) {
      return res.status(400).json({ error: 'Stok Streak Freeze sudah penuh (maksimal 5).' });
    }
    if (userRow.coins < item.price) {
      return res
        .status(400)
        .json({ error: `Koin belum cukup. Butuh ${item.price - userRow.coins} koin lagi.` });
    }

    const beforeUser = getUserProfile(userId)!;
    const tx = db.transaction(() => {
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
    });
    tx();

    const completedQuests = [];
    const qBonus = advanceDailyQuest(userId, 'customize_frogy', 1);
    if (qBonus) completedQuests.push(qBonus);

    const user = getUserProfile(userId)!;
    broadcastUpdate('shop_updated', { userId });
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
  });

  app.post('/api/shop/equip', attachUser, (req: AuthedRequest, res) => {
    const userId = req.userId!;
    const { itemId, unequipCategory } = req.body as {
      itemId?: string;
      unequipCategory?: 'Hat' | 'Glasses' | 'Background' | 'Mascot';
    };

    if (unequipCategory) {
      const col =
        unequipCategory === 'Hat'
          ? 'equipped_hat'
          : unequipCategory === 'Glasses'
            ? 'equipped_glasses'
            : unequipCategory === 'Mascot'
              ? 'equipped_mascot'
              : 'equipped_background';
      db.prepare(`UPDATE users SET ${col} = ? WHERE id = ?`).run(
        unequipCategory === 'Mascot' ? 'frogy' : null,
        userId
      );
      const user = getUserProfile(userId)!;
      broadcastUpdate('shop_updated', { userId });
      return res.json({ user });
    }

    const item = db.prepare('SELECT * FROM shop_items WHERE id = ?').get(itemId) as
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

    db.prepare(`UPDATE users SET equipped_item = ?, ${col} = ? WHERE id = ?`).run(
      item.slug,
      item.slug,
      userId
    );

    const completedQuests = [];
    const qBonus = advanceDailyQuest(userId, 'customize_frogy', 1);
    if (qBonus) completedQuests.push(qBonus);

    const user = getUserProfile(userId)!;
    broadcastUpdate('shop_updated', { userId });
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
  });

  // --- QUESTS / MISSIONS ---
  app.get('/api/quests', attachUser, (req: AuthedRequest, res) => {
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

  app.post('/api/quests/trigger', attachUser, (req: AuthedRequest, res) => {
    const userId = req.userId!;
    const { questKey } = req.body as { questKey?: string };
    if (!questKey || !['daily_checkin', 'focus_sprint'].includes(questKey)) {
      return res.status(400).json({ error: 'Aksi misi tidak valid.' });
    }

    const beforeUser = getUserProfile(userId)!;
    const completed = advanceDailyQuest(userId, questKey, 1);
    if (!completed) {
      return res.status(400).json({ error: 'Misi ini sudah dituntaskan hari ini.' });
    }

    const streakResult = touchUserStreak(userId);
    const afterUser = getUserProfile(userId)!;
    broadcastUpdate('quests_updated', { userId });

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
  });

  // --- LEADERBOARD ---
  app.get('/api/leaderboard', attachUser, (req: AuthedRequest, res) => {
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
      id: row.id,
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
  app.post('/api/frogy/chat', attachUser, async (req: AuthedRequest, res) => {
    try {
      const { message, history, model, context } = req.body as {
        message?: string;
        history?: FrogyChatTurn[];
        model?: string;
        context?: FrogyContextPayload;
      };

      const profile = req.userId ? getUserProfile(req.userId) : null;
      const mergedContext: FrogyContextPayload = {
        userName: context?.userName || profile?.name,
        streakCount:
          typeof context?.streakCount === 'number'
            ? context.streakCount
            : profile?.streakCount,
        fileTitle: context?.fileTitle,
        fileType: context?.fileType,
        materialExcerpt: context?.materialExcerpt,
        notesExcerpt: context?.notesExcerpt,
        materialImage: context?.materialImage,
        isCompleted: context?.isCompleted,
        activityHint: context?.activityHint,
        preferredLanguage: context?.preferredLanguage,
      };

      const result = await runFrogyChat({
        message: message || '',
        history,
        model,
        context: mergedContext,
      });

      res.json(result);
    } catch (error: any) {
      const status =
        typeof error?.statusCode === 'number'
          ? error.statusCode
          : typeof error?.status === 'number'
            ? error.status
            : 500;
      res.status(status).json({
        error: error?.message || 'Gagal menghubungi Frogy AI. Coba lagi sebentar lagi.',
      });
    }
  });

  app.post('/api/frogy/tip', attachUser, async (req: AuthedRequest, res) => {
    try {
      const { kind, context } = req.body as {
        kind?: 'tip' | 'encouragement';
        context?: FrogyContextPayload;
      };

      const profile = req.userId ? getUserProfile(req.userId) : null;
      const mergedContext: FrogyContextPayload = {
        userName: context?.userName || profile?.name,
        streakCount:
          typeof context?.streakCount === 'number'
            ? context.streakCount
            : profile?.streakCount,
        fileTitle: context?.fileTitle,
        fileType: context?.fileType,
        materialExcerpt: context?.materialExcerpt,
        notesExcerpt: context?.notesExcerpt,
        materialImage: context?.materialImage,
        isCompleted: context?.isCompleted,
        activityHint: context?.activityHint,
        preferredLanguage: context?.preferredLanguage,
      };

      const result = await generateFrogyTip({
        kind,
        context: mergedContext,
      });

      res.json(result);
    } catch (error: any) {
      const status =
        typeof error?.statusCode === 'number'
          ? error.statusCode
          : typeof error?.status === 'number'
            ? error.status
            : 500;
      res.status(status).json({
        error: error?.message || 'Gagal memuat tips Frogy dari Gemini.',
      });
    }
  });

  // --- STUDY ARENA (FLASHCARDS, DYNAMIC RANDOM QUIZ, BOSS BATTLE RPG) ---
  app.post('/api/arena/generate', attachUser, async (req: AuthedRequest, res) => {
    try {
      const {
        mode,
        quizFormat,
        questionCount,
        variationSeed,
        avoidQuestions,
        preferredLanguage,
        topic,
        fileTitle,
        materialExcerpt,
        notesExcerpt,
        materialImage,
      } = req.body as {
        mode?: ArenaGenerateMode;
        quizFormat?: ArenaQuizFormat;
        questionCount?: number;
        variationSeed?: string;
        avoidQuestions?: string[];
        preferredLanguage?: 'id' | 'en';
        topic?: string;
        fileTitle?: string;
        materialExcerpt?: string;
        notesExcerpt?: string;
        materialImage?: { base64: string; mimeType: string } | null;
      };

      const safeMode: ArenaGenerateMode =
        mode === 'flashcards' || mode === 'boss' ? mode : 'quiz';

      const result = await generateArenaContent({
        mode: safeMode,
        quizFormat,
        questionCount,
        variationSeed,
        avoidQuestions,
        preferredLanguage,
        topic,
        fileTitle,
        materialExcerpt,
        notesExcerpt,
        materialImage,
      });

      res.json(result);
    } catch (error: any) {
      const status =
        typeof error?.statusCode === 'number'
          ? error.statusCode
          : typeof error?.status === 'number'
            ? error.status
            : 500;
      res.status(status).json({
        error: error?.message || 'Gagal membuat soal Arena dengan Gemini AI.',
      });
    }
  });

  app.post('/api/arena/reward', attachUser, (req: AuthedRequest, res) => {
    const userId = req.userId!;
    const { xpGained, coinsGained } = req.body as {
      xpGained?: number;
      coinsGained?: number;
    };

    const safeXp = Math.max(0, Math.min(250, Math.round(Number(xpGained) || 0)));
    const safeCoins = Math.max(0, Math.min(150, Math.round(Number(coinsGained) || 0)));

    const beforeUser = getUserProfile(userId);
    if (!beforeUser) {
      return res.status(404).json({ error: 'Pengguna tidak ditemukan.' });
    }

    db.prepare('UPDATE users SET xp = xp + ?, coins = coins + ? WHERE id = ?').run(
      safeXp,
      safeCoins,
      userId
    );

    const streakResult = touchUserStreak(userId);
    const afterUser = getUserProfile(userId)!;
    broadcastUpdate('arena_reward', { userId });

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
  });

  // --- FOCUSTOWN LOBBY PRESENCE (Local Server-Authoritative State) ---
  const localTownPresence = new Map<
    string,
    { id: string; cheerCount: number; updatedAt: string; [key: string]: any }
  >();

  app.get('/api/lobby/presence', attachUser, (req: AuthedRequest, res) => {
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

  app.post('/api/lobby/presence', attachUser, (req: AuthedRequest, res) => {
    const uid = req.userId || DEFAULT_USER_ID;
    const profile = getUserProfile(uid);
    if (!profile) {
      return res.status(404).json({ error: 'Profil pengguna tidak ditemukan.' });
    }
    const existing = localTownPresence.get(uid);
    const {
      zoneId = 'library',
      seatIndex = 0,
      statusText = '',
      activeFileId = null,
      activeFileTitle = null,
      focusMinutes = 25,
      focusEndsAt = null,
      isFocusing = false,
      mood = 'happy',
    } = req.body || {};

    const entry = {
      id: uid,
      name: profile.name,
      zoneId,
      seatIndex: Math.max(0, Math.min(20, Number(seatIndex) || 0)),
      statusText: String(statusText || '').slice(0, 140),
      activeFileId: activeFileId ? String(activeFileId).slice(0, 128) : null,
      activeFileTitle: activeFileTitle ? String(activeFileTitle).slice(0, 160) : null,
      focusMinutes: Math.max(1, Math.min(180, Number(focusMinutes) || 25)),
      focusEndsAt: focusEndsAt ? String(focusEndsAt).slice(0, 40) : null,
      isFocusing: Boolean(isFocusing),
      mood,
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
  });

  app.delete('/api/lobby/presence', attachUser, (req: AuthedRequest, res) => {
    const uid = req.userId || DEFAULT_USER_ID;
    localTownPresence.delete(uid);
    broadcastUpdate('lobby_presence');
    res.json({ ok: true });
  });

  app.post('/api/lobby/presence/:targetId/cheer', attachUser, (req: AuthedRequest, res) => {
    const targetId = req.params.targetId;
    const existing = localTownPresence.get(targetId);
    if (!existing) {
      return res.status(404).json({ error: 'Pelajar tidak lagi di FocusTown.' });
    }
    const updated = {
      ...existing,
      cheerCount: (existing.cheerCount || 0) + 1,
      updatedAt: new Date().toISOString(),
    };
    localTownPresence.set(targetId, updated);
    broadcastUpdate('lobby_presence');
    res.json({ entry: updated });
  });

  // --- UNIVERSAL MOODLE LMS INTEGRATION ---
  app.post('/api/lms/discover', attachLmsUser, async (req: AuthedRequest, res) => {
    try {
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

  app.post('/api/lms/connect/standard', attachLmsUser, async (req: AuthedRequest, res) => {
    try {
      const { baseUrl, universityName, username, password, rememberCredentials } = req.body as {
        baseUrl?: string;
        universityName?: string;
        username?: string;
        password?: string;
        rememberCredentials?: boolean;
      };

      if (!baseUrl?.trim() || !username?.trim() || !password) {
        return res.status(400).json({
          error: 'URL kampus, username/NIM, dan kata sandi wajib diisi.',
        });
      }

      const token = await fetchStandardMoodleToken(baseUrl, username, password);
      const state = await saveAndSyncLmsConnection({
        userId: req.userId!,
        baseUrl,
        universityName,
        authType: 'standard',
        token,
        autoCreds:
          rememberCredentials !== false
            ? { username: username.trim(), password }
            : undefined,
      });

      res.json(state);
    } catch (err: any) {
      const status = err instanceof MoodleApiError ? err.statusCode : 400;
      res.status(status).json({
        error: err?.message || 'Gagal menghubungkan akun LMS kampus.',
      });
    }
  });

  app.post('/api/lms/connect/token', attachLmsUser, async (req: AuthedRequest, res) => {
    try {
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

  app.post('/api/lms/restore', attachLmsUser, async (req: AuthedRequest, res) => {
    try {
      const headerSess = typeof req.headers['x-lms-session'] === 'string' ? req.headers['x-lms-session'] : '';
      const bodySess = typeof req.body?.sessionToken === 'string' ? req.body.sessionToken : '';
      const sessionToken = bodySess.trim() || headerSess.trim();
      if (!sessionToken) {
        return res.status(401).json({ error: 'Token sesi LMS tidak ditemukan.', expired: true });
      }
      const state = await restoreLmsConnectionFromToken(req.userId!, sessionToken);
      res.json(state);
    } catch (err: any) {
      if (err instanceof MoodleTokenExpiredError) {
        return res.status(401).json({ error: err.message, expired: true });
      }
      const status = err instanceof MoodleApiError ? err.statusCode : 400;
      res.status(status).json({ error: err?.message || 'Gagal memulihkan sesi LMS.' });
    }
  });

  app.get('/api/lms/status', attachLmsUser, async (req: AuthedRequest, res) => {
    try {
      let state = getLmsStateForUser(req.userId!);
      const headerSess =
        typeof req.headers['x-lms-session'] === 'string' ? req.headers['x-lms-session'].trim() : '';
      if (!state.connected && headerSess) {
        try {
          state = await restoreLmsConnectionFromToken(req.userId!, headerSess);
        } catch {
          // Return unconnected state if restore token is unusable
        }
      }
      res.json(state);
    } catch (err: any) {
      res.status(500).json({
        error: err?.message || 'Gagal memuat status integrasi LMS.',
      });
    }
  });

  app.post('/api/lms/sync', attachLmsUser, async (req: AuthedRequest, res) => {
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

  app.patch('/api/lms/assignments/:id', attachLmsUser, (req: AuthedRequest, res) => {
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

  app.patch('/api/lms/courses/:id/visibility', attachLmsUser, (req: AuthedRequest, res) => {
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

  app.get('/api/lms/courses/:courseId/contents', attachLmsUser, async (req: AuthedRequest, res) => {
    try {
      const sections = await getLmsCourseContentsForUser(req.userId!, req.params.courseId);
      res.json({ sections });
    } catch (err: any) {
      if (err instanceof MoodleTokenExpiredError) {
        return res.status(401).json({
          error: err.message,
          expired: true,
        });
      }
      const status = err instanceof MoodleApiError ? err.statusCode : 400;
      res.status(status).json({
        error: err?.message || 'Gagal memuat materi mata kuliah dari LMS.',
      });
    }
  });

  app.get('/api/lms/file', attachLmsUser, async (req: AuthedRequest, res) => {
    try {
      const rawUrl = typeof req.query.url === 'string' ? req.query.url : '';
      if (!rawUrl) {
        return res.status(400).json({ error: 'Parameter url berkas wajib diisi.' });
      }

      const { authenticatedUrl, filenameHint } = resolveAuthorizedLmsFileUrl(
        req.userId!,
        rawUrl
      );

      const upstream = await fetch(authenticatedUrl, {
        headers: { 'User-Agent': 'FrogyStudy-LMS/1.0' },
      });

      if (!upstream.ok) {
        return res.status(upstream.status).json({
          error: `Gagal mengunduh file dari LMS (${upstream.status}).`,
        });
      }

      const contentType = upstream.headers.get('content-type') || 'application/octet-stream';
      const contentLength = upstream.headers.get('content-length');
      const isDownload = req.query.download === '1';

      res.setHeader('Content-Type', contentType);
      if (contentLength) {
        res.setHeader('Content-Length', contentLength);
      }
      res.setHeader(
        'Content-Disposition',
        `${isDownload ? 'attachment' : 'inline'}; filename="${filenameHint.replace(/"/g, '')}"`
      );
      res.setHeader('Cache-Control', 'private, max-age=300');

      if (upstream.body) {
        const nodeStream = Readable.fromWeb(upstream.body as any);
        nodeStream.pipe(res);
      } else {
        const buf = Buffer.from(await upstream.arrayBuffer());
        res.send(buf);
      }
    } catch (err: any) {
      res.status(400).json({
        error: err?.message || 'Gagal mengakses berkas LMS secara aman.',
      });
    }
  });

  app.get('/api/lms/assignments/:assignId/submission', attachLmsUser, async (req: AuthedRequest, res) => {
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

  app.post('/api/lms/assignments/:assignId/submit', attachLmsUser, async (req: AuthedRequest, res) => {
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
      if (typeof fileBase64 === 'string' && fileBase64.trim() && fileName?.trim()) {
        const cleanB64 = fileBase64.includes(',') ? fileBase64.split(',')[1] : fileBase64;
        fileBuffer = Buffer.from(cleanB64, 'base64');
      }
      const result = await submitLmsAssignmentForUser(req.userId!, {
        moodleAssignId: assignId,
        onlineText,
        fileName: fileName?.trim(),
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

  app.get('/api/lms/attendance', attachLmsUser, async (req: AuthedRequest, res) => {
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

  app.post('/api/lms/attendance/submit', attachLmsUser, async (req: AuthedRequest, res) => {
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
        wsSupported: false,
      });
    }
  });

  app.post('/api/lms/attendance/auto-checkin', attachLmsUser, async (req: AuthedRequest, res) => {
    try {
      const { preferredAcronyms, qrOrPassword, passwordMap, coursePasswordMap, courseIds } =
        req.body as {
          preferredAcronyms?: string[];
          qrOrPassword?: string;
          passwordMap?: Record<number, string>;
          coursePasswordMap?: Record<number, string>;
          courseIds?: number[];
        };
      const result = await autoCheckInLmsAttendanceForUser(req.userId!, {
        preferredAcronyms,
        qrOrPassword,
        passwordMap,
        coursePasswordMap,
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

  app.get('/api/lms/academic-overview', attachLmsUser, async (req: AuthedRequest, res) => {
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

  app.get('/api/lms/forums/:discussionId/posts', attachLmsUser, async (req: AuthedRequest, res) => {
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

  app.post('/api/lms/forums/reply', attachLmsUser, async (req: AuthedRequest, res) => {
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

  app.post('/api/lms/forums/create', attachLmsUser, async (req: AuthedRequest, res) => {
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

  app.post('/api/lms/disconnect', attachLmsUser, (req: AuthedRequest, res) => {
    const result = disconnectLmsForUser(req.userId!);
    res.json(result);
  });

  app.delete('/api/lms/disconnect', attachLmsUser, (req: AuthedRequest, res) => {
    const result = disconnectLmsForUser(req.userId!);
    res.json(result);
  });

  app.all('/api/*', (_req, res) => {
    res.status(404).json({ error: 'Endpoint API tidak ditemukan.' });
  });

  app.use('/api', (err: any, _req: Request, res: Response, _next: NextFunction) => {
    console.error('[FrogyStudy API Error]', err);
    if (res.headersSent) return;
    const status =
      typeof err?.statusCode === 'number'
        ? err.statusCode
        : typeof err?.status === 'number'
          ? err.status
          : 500;
    res.status(status).json({
      error: err?.message || 'Terjadi kesalahan pada server API.',
    });
  });

  // --- FRONTEND SERVING (Vite dev middleware or built dist) ---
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
    console.log(`FrogyStudy server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
