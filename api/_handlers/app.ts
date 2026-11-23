import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { SHOP_CATALOG } from '../../src/lib/shopCatalog.js';
import { requireUser, VerifiedUser } from '../_lib/auth.js';
import { getDemoBundle } from '../_lib/demoData.js';
import {
  calcLevel,
  computeServerArenaReward,
  computeServerFocusReward,
  FILE_COMPLETE_REWARD,
  FOCUS_SESSION_TOLERANCE_MS,
  MAX_DAILY_ARENA_COINS,
  MAX_DAILY_ARENA_XP,
  MAX_DAILY_FOCUS_REWARDS,
  QUEST_REWARD_CONFIG,
} from '../_lib/economy.js';
import { enforceRateLimit, extractClientIp } from '../_lib/rateLimit.js';
import {
  applyApiSecurityHeaders,
  logSecurityEvent,
  sendSafeError,
} from '../_lib/security.js';
import { MAX_UPLOAD_BYTES, validateUploadedFile } from '../_lib/uploadSecurity.js';
import {
  ArenaRewardSchema,
  FileMoveFolderSchema,
  FileNotesUpdateSchema,
  FileStatusUpdateSchema,
  FocusCompleteSchema,
  FocusStartSchema,
  FolderCreateSchema,
  LobbyPresenceSchema,
  NoteCreateSchema,
  OnboardingFeatureUpdateSchema,
  parseWithSchema,
  QuestTriggerSchema,
  ShopBuySchema,
  ShopEquipSchema,
  ValidationError,
  WorkspaceSaveSchema,
} from '../_lib/validate.js';

const PERSIST_FILE = path.join('/tmp', 'animalstudy-serverless-v2.json');
const PRIVATE_UPLOAD_ROOT = path.join('/tmp', 'animalstudy-private-uploads');
const PUBLIC_SAMPLE_PDFS = new Set([
  'modul-04-graf-dijkstra.pdf',
  'catatan-dynamic-programming.pdf',
  'kalkulus-integral-lipat-dua.pdf',
  'panduan-hierarchy-tipografi.pdf',
  'template-essay-argumentatif.pdf',
  'cheatsheet-avl-redblack-tree.pdf',
]);

interface StoredUser {
  id: string;
  name: string;
  email: string;
  xp: number;
  coins: number;
  streakCount: number;
  streakFreezes: number;
  lastActiveDate: string;
  equippedItem: string | null;
  equippedHat: string | null;
  equippedGlasses: string | null;
  equippedBackground: string | null;
  equippedMascot: string;
  onboardingCompleted?: Record<string, boolean>;
  createdAt: string;
}

interface StoredFolder {
  id: string;
  name: string;
  color: string;
  userId: string;
  createdAt: string;
}

interface StoredFile {
  id: string;
  title: string;
  fileUrl: string;
  storageKey?: string;
  mimeType?: string;
  fileType: string;
  fileSize: number;
  status: 'UNREAD' | 'IN_PROGRESS' | 'COMPLETED';
  notes: string;
  contentText: string;
  folderId: string | null;
  userId: string;
  createdAt: string;
  updatedAt: string;
}

interface StoredQuest {
  id: string;
  title: string;
  questKey: string;
  targetCount: number;
  currentCount: number;
  xpReward: number;
  coinReward: number;
  isCompleted: boolean;
  date: string;
  userId: string;
}

interface StoredTransaction {
  id: string;
  userId: string;
  type: string;
  xpDelta: number;
  coinsDelta: number;
  reason: string;
  createdAt: string;
}

interface StoredFocusSession {
  id: string;
  userId: string;
  durationMinutes: number;
  subjectName: string;
  startedAt: string;
  completedAt: string | null;
  rewardClaimed: boolean;
}

interface AppState {
  users: StoredUser[];
  folders: StoredFolder[];
  files: StoredFile[];
  quests: StoredQuest[];
  inventory: Array<{ id: string; userId: string; shopItemId: string; purchasedAt: string }>;
  workspaces: Record<string, { pages: unknown[]; materialEdit: unknown; updatedAt: string }>;
  townPresence: Record<string, Record<string, unknown>>;
  transactions: StoredTransaction[];
  focusSessions: StoredFocusSession[];
}

function getTodayStr(): string {
  return new Date().toISOString().slice(0, 10);
}

function getYesterdayStr(): string {
  return new Date(Date.now() - 86400000).toISOString().slice(0, 10);
}

function createId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${crypto.randomBytes(4).toString('hex')}`;
}

function buildDailyQuestsForUser(userId: string, date: string): StoredQuest[] {
  return Object.entries(QUEST_REWARD_CONFIG).map(([questKey, cfg]) => ({
    id: createId('quest'),
    questKey,
    title: cfg.title,
    targetCount: cfg.targetCount,
    currentCount: 0,
    xpReward: cfg.xpReward,
    coinReward: cfg.coinReward,
    isCompleted: false,
    date,
    userId,
  }));
}

function createEmptyState(): AppState {
  return {
    users: [],
    folders: [],
    files: [],
    quests: [],
    inventory: [],
    workspaces: {},
    townPresence: {},
    transactions: [],
    focusSessions: [],
  };
}

declare global {
  var __animalStudyServerlessStateV2: AppState | undefined;
}

function loadState(): AppState {
  if (globalThis.__animalStudyServerlessStateV2) {
    return globalThis.__animalStudyServerlessStateV2;
  }
  try {
    if (fs.existsSync(PERSIST_FILE)) {
      const raw = fs.readFileSync(PERSIST_FILE, 'utf8');
      const parsed = JSON.parse(raw) as Partial<AppState>;
      if (parsed && Array.isArray(parsed.users) && Array.isArray(parsed.files)) {
        const hydrated: AppState = {
          users: parsed.users,
          folders: Array.isArray(parsed.folders) ? parsed.folders : [],
          files: parsed.files,
          quests: Array.isArray(parsed.quests) ? parsed.quests : [],
          inventory: Array.isArray(parsed.inventory) ? parsed.inventory : [],
          workspaces: parsed.workspaces || {},
          townPresence: parsed.townPresence || {},
          transactions: Array.isArray(parsed.transactions) ? parsed.transactions : [],
          focusSessions: Array.isArray(parsed.focusSessions) ? parsed.focusSessions : [],
        };
        globalThis.__animalStudyServerlessStateV2 = hydrated;
        return hydrated;
      }
    }
  } catch {
    // Ignore corrupt tmp file and reinitialize cleanly
  }
  const fresh = createEmptyState();
  globalThis.__animalStudyServerlessStateV2 = fresh;
  saveState(fresh);
  return fresh;
}

function saveState(state: AppState) {
  globalThis.__animalStudyServerlessStateV2 = state;
  try {
    fs.writeFileSync(PERSIST_FILE, JSON.stringify(state), 'utf8');
  } catch {
    // Ignore read-only tmp environments
  }
}

function recordTx(
  state: AppState,
  userId: string,
  type: string,
  xpDelta: number,
  coinsDelta: number,
  reason: string
) {
  state.transactions.push({
    id: createId('tx'),
    userId,
    type,
    xpDelta: Math.trunc(xpDelta),
    coinsDelta: Math.trunc(coinsDelta),
    reason: reason.slice(0, 180),
    createdAt: new Date().toISOString(),
  });
  if (state.transactions.length > 5000) {
    state.transactions = state.transactions.slice(-3000);
  }
}

function ensureUserInState(state: AppState, authUser: VerifiedUser): StoredUser {
  let found = state.users.find((u) => u.id === authUser.uid);
  if (found) {
    ensureTodayQuests(state, found.id);
    return found;
  }

  const now = new Date().toISOString();
  const today = getTodayStr();
  found = {
    id: authUser.uid,
    name: authUser.name || 'Pelajar AnimalStudy',
    email: authUser.email || '',
    xp: 120,
    coins: 150,
    streakCount: 1,
    streakFreezes: 0,
    lastActiveDate: today,
    equippedItem: 'pita-pink',
    equippedHat: 'pita-pink',
    equippedGlasses: null,
    equippedBackground: 'bg-teratai',
    equippedMascot: 'frogy',
    onboardingCompleted: {},
    createdAt: now,
  };
  state.users.push(found);

  const fAlgo = createId('folder');
  const fUmum = createId('folder');
  state.folders.push(
    { id: fAlgo, name: 'Algoritma & Struktur Data', color: '#3E7B58', userId: found.id, createdAt: now },
    { id: fUmum, name: 'Materi Kuliah Umum', color: '#FF4081', userId: found.id, createdAt: now }
  );

  state.files.push({
    id: createId('file'),
    title: 'Modul 04: Graf & Algoritma Dijkstra',
    fileUrl: '/uploads/modul-04-graf-dijkstra.pdf',
    fileType: 'PDF',
    fileSize: 4200,
    status: 'IN_PROGRESS',
    notes: '## Ringkasan Kunci\n- Dijkstra valid untuk bobot non-negatif (`w >= 0`).',
    contentText: '# Modul 04: Graf & Algoritma Dijkstra\n\nGraf berbobot G = (V, E) dengan w(u, v) >= 0.',
    folderId: fAlgo,
    userId: found.id,
    createdAt: now,
    updatedAt: now,
  });

  state.inventory.push(
    { id: createId('inv'), userId: found.id, shopItemId: 'shop_pita_pink', purchasedAt: now },
    { id: createId('inv'), userId: found.id, shopItemId: 'shop_bg_teratai', purchasedAt: now },
    { id: createId('inv'), userId: found.id, shopItemId: 'shop_mascot_frogy', purchasedAt: now }
  );

  ensureTodayQuests(state, found.id);
  saveState(state);
  return found;
}

function toPublicUser(u: StoredUser) {
  const lvl = calcLevel(u.xp);
  return {
    id: u.id,
    name: u.name,
    email: u.email,
    xp: u.xp,
    coins: u.coins,
    streakCount: u.streakCount,
    streakFreezes: u.streakFreezes ?? 0,
    lastActiveDate: u.lastActiveDate,
    equippedItem: u.equippedItem,
    equippedHat: u.equippedHat,
    equippedGlasses: u.equippedGlasses,
    equippedBackground: u.equippedBackground,
    equippedMascot: u.equippedMascot || 'frogy',
    onboardingCompleted: u.onboardingCompleted || {},
    level: lvl.level,
    xpInCurrentLevel: lvl.xpInCurrentLevel,
    xpForNextLevel: lvl.xpForNextLevel,
  };
}

function ensureTodayQuests(state: AppState, userId: string): StoredQuest[] {
  const today = getTodayStr();
  let list = state.quests.filter((q) => q.userId === userId && q.date === today);
  if (list.length === 0) {
    const fresh = buildDailyQuestsForUser(userId, today);
    state.quests.push(...fresh);
    list = fresh;
  }
  return list;
}

function advanceDailyQuest(
  state: AppState,
  userId: string,
  questKey: string,
  delta = 1
): StoredQuest | null {
  ensureTodayQuests(state, userId);
  const today = getTodayStr();
  const quest = state.quests.find(
    (q) => q.userId === userId && q.date === today && q.questKey === questKey
  );
  if (!quest || quest.isCompleted) return null;

  quest.currentCount = Math.min(quest.targetCount, quest.currentCount + delta);
  if (quest.currentCount >= quest.targetCount) {
    quest.isCompleted = true;
    const user = state.users.find((u) => u.id === userId);
    if (user) {
      user.xp += quest.xpReward;
      user.coins += quest.coinReward;
      recordTx(state, userId, 'quest_reward', quest.xpReward, quest.coinReward, `Misi: ${quest.questKey}`);
    }
    return quest;
  }
  return null;
}

function touchUserStreak(state: AppState, userId: string) {
  const user = state.users.find((u) => u.id === userId);
  if (!user) return { streakUpdated: false, newStreak: 0, streakFreezeUsed: false };
  const today = getTodayStr();
  const yesterday = getYesterdayStr();
  const twoDaysAgo = new Date(Date.now() - 2 * 86400000).toISOString().slice(0, 10);
  if (user.lastActiveDate === today) {
    return { streakUpdated: false, newStreak: user.streakCount, streakFreezeUsed: false };
  }
  let nextStreak = 1;
  let streakFreezeUsed = false;
  if (user.lastActiveDate === yesterday) {
    nextStreak = user.streakCount + 1;
  } else if (user.lastActiveDate === twoDaysAgo && user.streakCount > 0 && (user.streakFreezes ?? 0) > 0) {
    nextStreak = user.streakCount + 1;
    user.streakFreezes = Math.max(0, (user.streakFreezes ?? 0) - 1);
    streakFreezeUsed = true;
  }
  user.streakCount = nextStreak;
  user.lastActiveDate = today;
  return { streakUpdated: true, newStreak: nextStreak, streakFreezeUsed };
}

function hydrateFolder(state: AppState, folder: StoredFolder) {
  const matching = state.files.filter((f) => f.userId === folder.userId && f.folderId === folder.id);
  return {
    ...folder,
    fileCount: matching.length,
    completedCount: matching.filter((f) => f.status === 'COMPLETED').length,
  };
}

function hydrateFile(state: AppState, file: StoredFile) {
  const folder = file.folderId ? state.folders.find((f) => f.id === file.folderId) : null;
  const { storageKey: _hiddenStorageKey, ...safeFile } = file;
  return {
    ...safeFile,
    folderName: folder?.name || null,
    folderColor: folder?.color || null,
  };
}

function sendJson(res: any, status: number, payload: unknown) {
  if (typeof res?.setHeader === 'function') {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
  }
  if (typeof res?.status === 'function' && typeof res?.json === 'function') {
    res.status(status).json(payload);
    return;
  }
  res.statusCode = status;
  res.end(JSON.stringify(payload));
}

function getHeader(req: any, name: string): string {
  const v = req.headers?.[name.toLowerCase()] ?? req.headers?.[name];
  if (Array.isArray(v)) return String(v[0] || '');
  return typeof v === 'string' ? v : '';
}

async function readRawBuffer(req: any, maxBytes = MAX_UPLOAD_BYTES + 1024 * 1024): Promise<Buffer> {
  if (Buffer.isBuffer(req.body)) return req.body;
  if (typeof req.body === 'string') return Buffer.from(req.body, 'utf8');
  if (req.readableEnded) return Buffer.alloc(0);
  return await new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;
    req.on('data', (chunk: any) => {
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      total += buf.length;
      if (total > maxBytes) {
        reject(new ValidationError('Ukuran permintaan melebihi batas maksimal 20 MB.', 413));
        return;
      }
      chunks.push(buf);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

async function readJsonBody(req: any): Promise<Record<string, unknown>> {
  if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) {
    return req.body as Record<string, unknown>;
  }
  const buf = await readRawBuffer(req, 1_500_000);
  const raw = buf.toString('utf8').trim();
  if (!raw) return {};
  try {
    return JSON.parse(raw) as Record<string, unknown>;
  } catch {
    throw new ValidationError('Format JSON permintaan tidak valid.');
  }
}

function parseSimpleMultipart(rawBuf: Buffer, contentType: string) {
  const bMatch = contentType.match(/boundary=(?:"([^"]+)"|([^;]+))/i);
  const boundary = bMatch ? (bMatch[1] || bMatch[2]).trim() : '';
  if (!boundary) return null;

  const boundaryBuf = Buffer.from(`--${boundary}`);
  const parts: Array<{ name: string; filename?: string; contentType?: string; data: Buffer }> = [];
  let start = rawBuf.indexOf(boundaryBuf);

  while (start !== -1) {
    const next = rawBuf.indexOf(boundaryBuf, start + boundaryBuf.length);
    if (next === -1) break;
    const partBuf = rawBuf.subarray(start + boundaryBuf.length + 2, next - 2);
    const headerEnd = partBuf.indexOf(Buffer.from('\r\n\r\n'));
    if (headerEnd !== -1) {
      const headersText = partBuf.subarray(0, headerEnd).toString('utf8');
      const data = partBuf.subarray(headerEnd + 4);
      const nameMatch = headersText.match(/name="([^"]+)"/i);
      const fileMatch = headersText.match(/filename="([^"]*)"/i);
      const typeMatch = headersText.match(/Content-Type:\s*([^\r\n]+)/i);
      if (nameMatch) {
        parts.push({
          name: nameMatch[1],
          filename: fileMatch?.[1],
          contentType: typeMatch?.[1]?.trim(),
          data,
        });
      }
    }
    start = next;
  }
  return parts;
}

function parseRoute(req: any) {
  const rawUrl = String(req.url || '/');
  const qIdx = rawUrl.indexOf('?');
  const query = new URLSearchParams(qIdx >= 0 ? rawUrl.slice(qIdx + 1) : '');

  if (req.query && typeof req.query === 'object') {
    for (const [k, v] of Object.entries(req.query)) {
      if (k === '__route') continue;
      if (!query.has(k)) {
        query.set(k, Array.isArray(v) ? String(v[0] ?? '') : String(v ?? ''));
      }
    }
  }

  const routeParam = req.query?.__route ?? query.get('__route');
  const explicitRoute = Array.isArray(routeParam)
    ? routeParam.map(String).join('/')
    : typeof routeParam === 'string'
      ? routeParam
      : '';
  const normalizedExplicit = explicitRoute
    .replace(/^\/+|\/+$/g, '')
    .replace(/^api\/?/i, '')
    .replace(/^\/+|\/+$/g, '');
  if (normalizedExplicit && normalizedExplicit !== 'app/handler' && normalizedExplicit !== 'handler') {
    return { clean: normalizedExplicit, query };
  }

  const candidateUris = [
    getHeader(req, 'x-vercel-original-uri'),
    getHeader(req, 'x-forwarded-uri'),
    getHeader(req, 'x-invoke-path'),
    getHeader(req, 'x-matched-path'),
    rawUrl,
  ];

  for (const uri of candidateUris) {
    if (!uri) continue;
    const pathOnly = String(uri).split('?')[0] || '';
    const cleaned = pathOnly.replace(/^\/api\/?/i, '').replace(/^\/+|\/+$/g, '');
    if (cleaned && cleaned !== 'app/handler' && cleaned !== 'handler') {
      return { clean: cleaned, query };
    }
  }

  const pathOnly = qIdx >= 0 ? rawUrl.slice(0, qIdx) : rawUrl;
  const clean = pathOnly.replace(/^\/api\/?/i, '').replace(/^\/+|\/+$/g, '');
  return { clean, query };
}

function getPrivateUserDir(uid: string): string {
  const safeUid = uid.replace(/[^a-zA-Z0-9_-]/g, '_');
  const dir = path.join(PRIVATE_UPLOAD_ROOT, safeUid);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

export default async function handler(req: any, res: any) {
  let requestId = 'unknown';

  try {
    requestId = applyApiSecurityHeaders(req, res);

    if (req.method === 'OPTIONS') {
      res.statusCode = 204;
      res.end();
      return;
    }
    const { clean, query } = parseRoute(req);
    const method = String(req.method || 'GET').toUpperCase();

    // 1. Explicit public health check
    if (clean === 'health' && method === 'GET') {
      return sendJson(res, 200, { ok: true, serverless: true, timestamp: new Date().toISOString() });
    }

    // 2. Explicit isolated read-only public demo endpoints (never touches real database)
    if (clean.startsWith('demo/') || clean === 'demo') {
      if (method !== 'GET') {
        return sendJson(res, 403, { error: 'Mode demo bersifat baca-saja. Silakan masuk untuk menyimpan perubahan.' });
      }
      const allowedDemo = await enforceRateLimit('demo', extractClientIp(req), res);
      if (!allowedDemo) return;

      const demo = getDemoBundle();
      if (clean === 'demo/dashboard') {
        return sendJson(res, 200, {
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
      if (clean === 'demo/files') return sendJson(res, 200, { isDemo: true, files: demo.files });
      if (clean === 'demo/folders') return sendJson(res, 200, { isDemo: true, folders: demo.folders });
      if (clean === 'demo/shop') return sendJson(res, 200, { isDemo: true, user: demo.user, items: demo.shopItems });
      if (clean === 'demo/quests') return sendJson(res, 200, { isDemo: true, quests: demo.quests, user: demo.user });
      if (clean === 'demo/leaderboard') return sendJson(res, 200, { isDemo: true, entries: demo.leaderboard });
      if (clean === 'demo/lobby/presence') return sendJson(res, 200, { isDemo: true, entries: demo.lobbyPresence });
      return sendJson(res, 200, demo);
    }

    // 3. Every other endpoint REQUIRES a verified Firebase ID token
    const authUser = await requireUser(req);
    const state = loadState();
    const user = ensureUserInState(state, authUser);
    const userId = user.id;

    // Auth /me & User Onboarding
    if (clean === 'auth/me' && method === 'GET') {
      return sendJson(res, 200, { user: toPublicUser(user), serverless: true });
    }

    if (clean === 'user/onboarding') {
      if (method === 'GET') {
        return sendJson(res, 200, { onboardingCompleted: user.onboardingCompleted || {} });
      }
      if (method === 'PATCH') {
        const parsed = parseWithSchema(OnboardingFeatureUpdateSchema, await readJsonBody(req));
        const nextMap = { ...(user.onboardingCompleted || {}) };
        if (parsed.completed) {
          nextMap[parsed.featureKey] = true;
        } else {
          delete nextMap[parsed.featureKey];
        }
        user.onboardingCompleted = nextMap;
        saveState(state);
        return sendJson(res, 200, { onboardingCompleted: nextMap });
      }
    }

    // Account Export & Delete (Data Sovereignty)
    if (clean === 'account/export' && method === 'GET') {
      logSecurityEvent('account_exported', { requestId, uid: userId });
      return sendJson(res, 200, {
        exportedAt: new Date().toISOString(),
        user: toPublicUser(user),
        folders: state.folders.filter((f) => f.userId === userId),
        files: state.files.filter((f) => f.userId === userId).map((f) => hydrateFile(state, f)),
        transactions: state.transactions.filter((t) => t.userId === userId),
      });
    }

    if (clean === 'account' && method === 'DELETE') {
      state.files = state.files.filter((f) => f.userId !== userId);
      state.folders = state.folders.filter((f) => f.userId !== userId);
      state.quests = state.quests.filter((q) => q.userId !== userId);
      state.inventory = state.inventory.filter((i) => i.userId !== userId);
      state.transactions = state.transactions.filter((t) => t.userId !== userId);
      state.focusSessions = state.focusSessions.filter((s) => s.userId !== userId);
      delete state.townPresence[userId];
      for (const k of Object.keys(state.workspaces)) {
        if (k.startsWith(`${userId}:`)) delete state.workspaces[k];
      }
      state.users = state.users.filter((u) => u.id !== userId);
      try {
        fs.rmSync(getPrivateUserDir(userId), { recursive: true, force: true });
      } catch {
        // Ignore cleanup failure
      }
      saveState(state);
      logSecurityEvent('account_deleted', { requestId, uid: userId });
      return sendJson(res, 200, { deleted: true });
    }

    // Dashboard
    if (clean === 'dashboard' && method === 'GET') {
      const quests = ensureTodayQuests(state, userId);
      const userFolders = state.folders
        .filter((f) => f.userId === userId)
        .map((f) => hydrateFolder(state, f));
      const userFiles = state.files
        .filter((f) => f.userId === userId)
        .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())
        .map((f) => hydrateFile(state, f));
      const completeQuest = quests.find((q) => q.questKey === 'complete_file');
      const completedToday = completeQuest?.currentCount ?? 0;
      const targetToday = completeQuest?.targetCount ?? 2;
      return sendJson(res, 200, {
        user: toPublicUser(user),
        frogyMood: completedToday >= targetToday ? 'celebrating' : 'happy',
        frogyMessage: 'Yuk lanjutkan belajarmu hari ini bersama Frogy!',
        dailyGoal: {
          completedToday,
          targetToday,
          percent: Math.min(100, Math.round((completedToday / Math.max(1, targetToday)) * 100)),
        },
        stats: {
          totalFiles: userFiles.length,
          completedFiles: userFiles.filter((f) => f.status === 'COMPLETED').length,
          inProgressFiles: userFiles.filter((f) => f.status === 'IN_PROGRESS').length,
          totalFolders: userFolders.length,
        },
        dailyQuests: quests,
        recentFiles: userFiles.slice(0, 5),
        folders: userFolders,
      });
    }

    // Folders
    if (clean === 'folders' && method === 'GET') {
      const folders = state.folders
        .filter((f) => f.userId === userId)
        .map((f) => hydrateFolder(state, f));
      return sendJson(res, 200, { folders });
    }

    if (clean === 'folders' && method === 'POST') {
      const parsed = parseWithSchema(FolderCreateSchema, await readJsonBody(req));
      const beforeXp = user.xp;
      const beforeCoins = user.coins;
      const beforeLevel = calcLevel(beforeXp).level;

      const folder: StoredFolder = {
        id: createId('folder'),
        name: parsed.name,
        color: parsed.color || '#839174',
        userId,
        createdAt: new Date().toISOString(),
      };
      state.folders.push(folder);
      const qBonus = advanceDailyQuest(state, userId, 'create_folder', 1);
      saveState(state);
      const afterUser = toPublicUser(user);
      return sendJson(res, 201, {
        folder: { ...folder, fileCount: 0, completedCount: 0 },
        user: afterUser,
        reward: qBonus
          ? {
              xpGained: afterUser.xp - beforeXp,
              coinsGained: afterUser.coins - beforeCoins,
              streakUpdated: false,
              newStreak: afterUser.streakCount,
              leveledUp: afterUser.level > beforeLevel,
              newLevel: afterUser.level,
              completedQuests: [qBonus],
            }
          : null,
      });
    }

    const folderDelMatch = clean.match(/^folders\/([^/]+)$/);
    if (folderDelMatch && method === 'DELETE') {
      const fid = folderDelMatch[1];
      const idx = state.folders.findIndex((f) => f.id === fid && f.userId === userId);
      if (idx === -1) return sendJson(res, 404, { error: 'Folder tidak ditemukan.' });
      state.folders.splice(idx, 1);
      state.files.forEach((f) => {
        if (f.folderId === fid && f.userId === userId) f.folderId = null;
      });
      saveState(state);
      return sendJson(res, 200, { deleted: true });
    }

    // Files list
    if (clean === 'files' && method === 'GET') {
      const folderId = query.get('folderId');
      const status = query.get('status');
      const q = (query.get('q') || '').trim().toLowerCase();

      let list = state.files.filter((f) => f.userId === userId);
      if (folderId && folderId !== 'all') list = list.filter((f) => f.folderId === folderId);
      if (status && ['UNREAD', 'IN_PROGRESS', 'COMPLETED'].includes(status)) {
        list = list.filter((f) => f.status === status);
      }
      list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
      let hydrated = list.map((f) => hydrateFile(state, f));
      if (q) {
        hydrated = hydrated.filter(
          (f) =>
            f.title.toLowerCase().includes(q) ||
            (f.folderName && f.folderName.toLowerCase().includes(q)) ||
            f.fileType.toLowerCase().includes(q)
        );
      }
      return sendJson(res, 200, { files: hydrated });
    }

    if (clean === 'files/note' && method === 'POST') {
      const parsed = parseWithSchema(NoteCreateSchema, await readJsonBody(req));
      if (
        parsed.folderId &&
        !state.folders.some((f) => f.id === parsed.folderId && f.userId === userId)
      ) {
        return sendJson(res, 404, { error: 'Folder tujuan tidak ditemukan.' });
      }
      const beforeXp = user.xp;
      const beforeCoins = user.coins;
      const beforeLevel = calcLevel(beforeXp).level;
      const now = new Date().toISOString();
      const bodyText =
        parsed.content?.trim() ||
        `# ${parsed.title}\n\n## Poin Penting\n- Tulis ringkasan materi di sini...`;
      const created: StoredFile = {
        id: createId('file'),
        title: parsed.title,
        fileUrl: '#local-study-note',
        fileType: 'MD',
        mimeType: 'text/markdown; charset=utf-8',
        fileSize: Buffer.byteLength(bodyText, 'utf8'),
        status: 'IN_PROGRESS',
        notes: bodyText,
        contentText: bodyText,
        folderId: parsed.folderId || null,
        userId,
        createdAt: now,
        updatedAt: now,
      };
      state.files.push(created);
      const qBonus = advanceDailyQuest(state, userId, 'upload_file', 1);
      saveState(state);
      const afterUser = toPublicUser(user);
      return sendJson(res, 201, {
        file: hydrateFile(state, created),
        user: afterUser,
        reward: qBonus
          ? {
              xpGained: afterUser.xp - beforeXp,
              coinsGained: afterUser.coins - beforeCoins,
              streakUpdated: false,
              newStreak: afterUser.streakCount,
              leveledUp: afterUser.level > beforeLevel,
              newLevel: afterUser.level,
              completedQuests: [qBonus],
            }
          : null,
      });
    }

    if ((clean === 'files/upload' || clean === 'files/upload-binary') && method === 'POST') {
      const allowed = await enforceRateLimit('upload', userId, res);
      if (!allowed) {
        logSecurityEvent('rate_limited', { requestId, uid: userId, route: clean });
        return;
      }

      const contentType = getHeader(req, 'content-type');
      if (!contentType.includes('multipart/form-data')) {
        return sendJson(res, 400, { error: 'Unggahan harus menggunakan multipart/form-data.' });
      }

      const rawBuf = await readRawBuffer(req);
      const parts = parseSimpleMultipart(rawBuf, contentType) || [];
      const filePart = parts.find((p) => p.filename !== undefined);
      if (!filePart) {
        return sendJson(res, 400, { error: 'Silakan pilih file untuk diunggah.' });
      }

      let verified;
      try {
        verified = await validateUploadedFile(
          filePart.data,
          filePart.filename || 'materi.pdf',
          filePart.contentType
        );
      } catch (err: any) {
        logSecurityEvent('upload_rejected', {
          requestId,
          uid: userId,
          reason: err?.message || 'invalid_file',
        });
        return sendJson(res, 400, {
          error: err?.message || 'Jenis atau konten file tidak diizinkan.',
        });
      }

      const titlePart = parts.find((p) => p.name === 'title');
      const folderPart = parts.find((p) => p.name === 'folderId');
      const rawTitle = titlePart ? titlePart.data.toString('utf8').trim() : '';
      const folderId = folderPart ? folderPart.data.toString('utf8').trim() || null : null;

      if (folderId && !state.folders.some((f) => f.id === folderId && f.userId === userId)) {
        return sendJson(res, 404, { error: 'Folder tujuan tidak ditemukan.' });
      }

      const cleanName = (
        rawTitle ||
        path.basename(filePart.filename || 'Materi Baru', path.extname(filePart.filename || '')) ||
        'Materi Baru'
      ).slice(0, 160);

      let contentText = '';
      if (verified.fileType === 'MD' || verified.fileType === 'TXT') {
        contentText = filePart.data.toString('utf8').slice(0, 20000);
      }

      // Store binary in private owner-scoped path (never public /uploads)
      const privateDir = getPrivateUserDir(userId);
      fs.writeFileSync(path.join(privateDir, verified.storageKey), filePart.data);

      const newFileId = createId('file');
      const privateUrl = `/api/files/${newFileId}/download`;

      if (clean === 'files/upload-binary') {
        return sendJson(res, 201, {
          fileUrl: '#local-indexeddb-blob',
          fileType: verified.fileType,
          fileSize: filePart.data.length,
          contentText,
          originalName: cleanName,
        });
      }

      const beforeXp = user.xp;
      const beforeCoins = user.coins;
      const beforeLevel = calcLevel(beforeXp).level;
      const now = new Date().toISOString();
      const created: StoredFile = {
        id: newFileId,
        title: cleanName,
        fileUrl: privateUrl,
        storageKey: verified.storageKey,
        mimeType: verified.mimeType,
        fileType: verified.fileType,
        fileSize: filePart.data.length,
        status: 'UNREAD',
        notes: '',
        contentText,
        folderId,
        userId,
        createdAt: now,
        updatedAt: now,
      };
      state.files.push(created);
      const qBonus = advanceDailyQuest(state, userId, 'upload_file', 1);
      saveState(state);
      const afterUser = toPublicUser(user);
      return sendJson(res, 201, {
        file: hydrateFile(state, created),
        user: afterUser,
        reward: qBonus
          ? {
              xpGained: afterUser.xp - beforeXp,
              coinsGained: afterUser.coins - beforeCoins,
              streakUpdated: false,
              newStreak: afterUser.streakCount,
              leveledUp: afterUser.level > beforeLevel,
              newLevel: afterUser.level,
              completedQuests: [qBonus],
            }
          : null,
      });
    }

    // Authenticated file download / stream with ownership verification
    const fileDownloadMatch = clean.match(/^files\/([^/]+)\/download$/);
    if (fileDownloadMatch && method === 'GET') {
      const fileId = fileDownloadMatch[1];
      const file = state.files.find((f) => f.id === fileId && f.userId === userId);
      if (!file) return sendJson(res, 404, { error: 'File materi tidak ditemukan.' });

      if (file.fileUrl.startsWith('/uploads/')) {
        const sampleName = path.basename(file.fileUrl);
        if (!PUBLIC_SAMPLE_PDFS.has(sampleName)) {
          return sendJson(res, 404, { error: 'Berkas tidak tersedia.' });
        }
        const samplePath = path.resolve(process.cwd(), 'public', 'uploads', sampleName);
        if (!fs.existsSync(samplePath)) return sendJson(res, 404, { error: 'Berkas tidak ditemukan.' });
        const buf = fs.readFileSync(samplePath);
        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Disposition', `inline; filename="${sampleName}"`);
        res.statusCode = 200;
        res.end(buf);
        return;
      }

      if (!file.storageKey) {
        return sendJson(res, 404, { error: 'Berkas fisik tidak ditemukan.' });
      }
      const targetPath = path.join(getPrivateUserDir(userId), path.basename(file.storageKey));
      if (!fs.existsSync(targetPath)) {
        return sendJson(res, 404, { error: 'Berkas tidak ditemukan di penyimpanan.' });
      }
      const buf = fs.readFileSync(targetPath);
      const mime = file.mimeType || 'application/octet-stream';
      const safeInline =
        mime === 'application/pdf' || mime.startsWith('image/');
      const forceAttach = query.get('download') === '1' || !safeInline;
      const safeDownloadName =
        file.title.replace(/[^a-zA-Z0-9._ -]/g, '_').slice(0, 100) || 'materi';
      res.setHeader('Content-Type', mime);
      res.setHeader(
        'Content-Disposition',
        `${forceAttach ? 'attachment' : 'inline'}; filename="${safeDownloadName}"`
      );
      res.statusCode = 200;
      res.end(buf);
      return;
    }

    // Complete file endpoint (idempotent server-authoritative action)
    const fileCompleteMatch = clean.match(/^files\/([^/]+)\/complete$/);
    if (fileCompleteMatch && method === 'POST') {
      const allowed = await enforceRateLimit('economy', userId, res);
      if (!allowed) return;

      const fileId = fileCompleteMatch[1];
      const file = state.files.find((f) => f.id === fileId && f.userId === userId);
      if (!file) return sendJson(res, 404, { error: 'File tidak ditemukan.' });

      if (file.status === 'COMPLETED') {
        return sendJson(res, 200, {
          file: hydrateFile(state, file),
          user: toPublicUser(user),
          reward: null,
        });
      }

      const beforeXp = user.xp;
      const beforeCoins = user.coins;
      const beforeLevel = calcLevel(beforeXp).level;
      file.status = 'COMPLETED';
      file.updatedAt = new Date().toISOString();
      user.xp += FILE_COMPLETE_REWARD.xp;
      user.coins += FILE_COMPLETE_REWARD.coins;
      recordTx(
        state,
        userId,
        'file_complete',
        FILE_COMPLETE_REWARD.xp,
        FILE_COMPLETE_REWARD.coins,
        `Menyelesaikan materi: ${file.title}`
      );
      const streakRes = touchUserStreak(state, userId);
      const completedQuests = [];
      const q = advanceDailyQuest(state, userId, 'complete_file', 1);
      if (q) completedQuests.push(q);
      saveState(state);
      const afterUser = toPublicUser(user);
      return sendJson(res, 200, {
        file: hydrateFile(state, file),
        user: afterUser,
        reward: {
          xpGained: afterUser.xp - beforeXp,
          coinsGained: afterUser.coins - beforeCoins,
          streakUpdated: streakRes.streakUpdated,
          newStreak: streakRes.newStreak,
          streakFreezeUsed: streakRes.streakFreezeUsed,
          leveledUp: afterUser.level > beforeLevel,
          newLevel: afterUser.level,
          completedQuests,
        },
      });
    }

    const fileSubMatch = clean.match(/^files\/([^/]+)\/(folder|status|notes|workspace)$/);
    if (fileSubMatch) {
      const fileId = fileSubMatch[1];
      const sub = fileSubMatch[2];
      const file = state.files.find((f) => f.id === fileId && f.userId === userId);

      if (!file) {
        logSecurityEvent('ownership_denied', { requestId, uid: userId, resource: `file:${fileId}` });
        return sendJson(res, 404, { error: 'File tidak ditemukan.' });
      }

      if (sub === 'workspace') {
        const wsKey = `${userId}:${fileId}`;
        if (method === 'GET') {
          const ws = state.workspaces[wsKey];
          return sendJson(res, 200, {
            pages: Array.isArray(ws?.pages) ? ws.pages : [],
            materialEdit: ws?.materialEdit ?? null,
          });
        }
        if (method === 'PUT') {
          const raw = await readJsonBody(req);
          const parsed = parseWithSchema(WorkspaceSaveSchema, { pages: raw.pages ?? [] });
          const prev = state.workspaces[wsKey] || { pages: [], materialEdit: null, updatedAt: '' };
          const now = new Date().toISOString();
          state.workspaces[wsKey] = {
            pages: parsed.pages,
            materialEdit: raw.materialEdit !== undefined ? raw.materialEdit : prev.materialEdit,
            updatedAt: now,
          };
          saveState(state);
          return sendJson(res, 200, { saved: true, updatedAt: now });
        }
      }

      if (sub === 'folder' && method === 'PATCH') {
        const parsed = parseWithSchema(FileMoveFolderSchema, await readJsonBody(req));
        if (
          parsed.folderId &&
          !state.folders.some((f) => f.id === parsed.folderId && f.userId === userId)
        ) {
          return sendJson(res, 404, { error: 'Folder tujuan tidak ditemukan.' });
        }
        file.folderId = parsed.folderId || null;
        file.updatedAt = new Date().toISOString();
        saveState(state);
        return sendJson(res, 200, { updated: true });
      }

      if (sub === 'status' && method === 'PATCH') {
        const allowed = await enforceRateLimit('economy', userId, res);
        if (!allowed) return;

        const parsed = parseWithSchema(FileStatusUpdateSchema, await readJsonBody(req));
        const prevStatus = file.status;
        file.status = parsed.status;
        file.updatedAt = new Date().toISOString();
        let reward = null;

        if (parsed.status === 'COMPLETED' && prevStatus !== 'COMPLETED') {
          const beforeXp = user.xp;
          const beforeCoins = user.coins;
          const beforeLevel = calcLevel(beforeXp).level;
          user.xp += FILE_COMPLETE_REWARD.xp;
          user.coins += FILE_COMPLETE_REWARD.coins;
          recordTx(
            state,
            userId,
            'file_complete',
            FILE_COMPLETE_REWARD.xp,
            FILE_COMPLETE_REWARD.coins,
            `Menyelesaikan materi: ${file.title}`
          );
          const streakRes = touchUserStreak(state, userId);
          const completedQuests = [];
          const q = advanceDailyQuest(state, userId, 'complete_file', 1);
          if (q) completedQuests.push(q);
          const afterUser = toPublicUser(user);
          reward = {
            xpGained: afterUser.xp - beforeXp,
            coinsGained: afterUser.coins - beforeCoins,
            streakUpdated: streakRes.streakUpdated,
            newStreak: streakRes.newStreak,
            streakFreezeUsed: streakRes.streakFreezeUsed,
            leveledUp: afterUser.level > beforeLevel,
            newLevel: afterUser.level,
            completedQuests,
          };
        }
        saveState(state);
        return sendJson(res, 200, {
          file: hydrateFile(state, file),
          user: toPublicUser(user),
          reward,
        });
      }

      if (sub === 'notes' && method === 'PATCH') {
        const parsed = parseWithSchema(FileNotesUpdateSchema, await readJsonBody(req));
        const beforeXp = user.xp;
        const beforeCoins = user.coins;
        const beforeLevel = calcLevel(beforeXp).level;
        const nextStatus =
          file.status === 'UNREAD' && parsed.notes.trim().length > 0 ? 'IN_PROGRESS' : file.status;
        file.notes = parsed.notes;
        if (file.fileType === 'MD') file.contentText = parsed.notes;
        file.status = nextStatus;
        file.updatedAt = new Date().toISOString();
        const completedQuests = [];
        if (parsed.notes.trim().length >= 5) {
          const q = advanceDailyQuest(state, userId, 'save_notes', 1);
          if (q) completedQuests.push(q);
        }
        saveState(state);
        const afterUser = toPublicUser(user);
        return sendJson(res, 200, {
          savedAt: file.updatedAt,
          status: nextStatus,
          user: afterUser,
          reward:
            completedQuests.length > 0
              ? {
                  xpGained: afterUser.xp - beforeXp,
                  coinsGained: afterUser.coins - beforeCoins,
                  streakUpdated: false,
                  newStreak: afterUser.streakCount,
                  leveledUp: afterUser.level > beforeLevel,
                  newLevel: afterUser.level,
                  completedQuests,
                }
              : null,
        });
      }
    }

    const fileSingleMatch = clean.match(/^files\/([^/]+)$/);
    if (fileSingleMatch) {
      const fileId = fileSingleMatch[1];
      const idx = state.files.findIndex((f) => f.id === fileId && f.userId === userId);
      if (idx === -1) return sendJson(res, 404, { error: 'File materi tidak ditemukan.' });
      if (method === 'GET') {
        return sendJson(res, 200, { file: hydrateFile(state, state.files[idx]) });
      }
      if (method === 'DELETE') {
        const removed = state.files[idx];
        if (removed.storageKey) {
          try {
            fs.unlinkSync(path.join(getPrivateUserDir(userId), path.basename(removed.storageKey)));
          } catch {
            // Ignore unlink miss
          }
        }
        state.files.splice(idx, 1);
        saveState(state);
        return sendJson(res, 200, { deleted: true });
      }
    }

    // Shop
    if (clean === 'shop' && method === 'GET') {
      const ownedSet = new Set(
        state.inventory.filter((i) => i.userId === userId).map((i) => i.shopItemId)
      );
      const activeMascot = user.equippedMascot || 'frogy';
      const items = SHOP_CATALOG.map((item) => {
        const isUtility = item.category === 'Utility';
        return {
          ...item,
          owned: isUtility ? false : ownedSet.has(item.id) || item.slug === 'frogy',
          equipped:
            !isUtility &&
            ((item.category === 'Hat' && user.equippedHat === item.slug) ||
              (item.category === 'Glasses' && user.equippedGlasses === item.slug) ||
              (item.category === 'Background' && user.equippedBackground === item.slug) ||
              (item.category === 'Mascot' && activeMascot === item.slug)),
        };
      });
      return sendJson(res, 200, { user: toPublicUser(user), items });
    }

    if (clean === 'shop/buy' && method === 'POST') {
      const allowed = await enforceRateLimit('economy', userId, res);
      if (!allowed) return;

      const parsed = parseWithSchema(ShopBuySchema, await readJsonBody(req));
      const item = SHOP_CATALOG.find((i) => i.id === parsed.itemId);
      if (!item) return sendJson(res, 404, { error: 'Item toko tidak ditemukan.' });

      const isUtility = item.category === 'Utility';
      if (!isUtility) {
        const alreadyOwned =
          item.slug === 'frogy' ||
          state.inventory.some((i) => i.userId === userId && i.shopItemId === item.id);
        if (alreadyOwned) {
          return sendJson(res, 400, { error: 'Kamu sudah memiliki aksesoris ini.' });
        }
      } else if ((user.streakFreezes ?? 0) >= 5) {
        return sendJson(res, 400, { error: 'Stok Streak Freeze sudah penuh (maksimal 5).' });
      }
      if (user.coins < item.price) {
        return sendJson(res, 400, {
          error: `Koin belum cukup. Butuh ${item.price - user.coins} koin lagi.`,
        });
      }

      const beforeXp = user.xp;
      const beforeCoinsAfterBuy = user.coins - item.price;
      const beforeLevel = calcLevel(beforeXp).level;

      user.coins -= item.price;
      recordTx(state, userId, 'shop_buy', 0, -item.price, `Membeli: ${item.name}`);

      if (isUtility) {
        user.streakFreezes = Math.min(5, (user.streakFreezes ?? 0) + 1);
      } else {
        user.equippedItem = item.slug;
        if (item.category === 'Hat') user.equippedHat = item.slug;
        else if (item.category === 'Glasses') user.equippedGlasses = item.slug;
        else if (item.category === 'Mascot') user.equippedMascot = item.slug;
        else user.equippedBackground = item.slug;

        state.inventory.push({
          id: createId('inv'),
          userId,
          shopItemId: item.id,
          purchasedAt: new Date().toISOString(),
        });
      }
      const q = advanceDailyQuest(state, userId, 'customize_frogy', 1);
      saveState(state);
      const afterUser = toPublicUser(user);
      return sendJson(res, 200, {
        purchased: item,
        user: afterUser,
        reward: q
          ? {
              xpGained: afterUser.xp - beforeXp,
              coinsGained: Math.max(0, afterUser.coins - beforeCoinsAfterBuy),
              streakUpdated: false,
              newStreak: afterUser.streakCount,
              leveledUp: afterUser.level > beforeLevel,
              newLevel: afterUser.level,
              completedQuests: [q],
            }
          : null,
      });
    }

    if (clean === 'shop/equip' && method === 'POST') {
      const parsed = parseWithSchema(ShopEquipSchema, await readJsonBody(req));

      if (parsed.unequipCategory) {
        if (parsed.unequipCategory === 'Hat') user.equippedHat = null;
        else if (parsed.unequipCategory === 'Glasses') user.equippedGlasses = null;
        else if (parsed.unequipCategory === 'Background') user.equippedBackground = null;
        else if (parsed.unequipCategory === 'Mascot') user.equippedMascot = 'frogy';
        saveState(state);
        return sendJson(res, 200, { user: toPublicUser(user) });
      }

      const item = SHOP_CATALOG.find((i) => i.id === parsed.itemId);
      if (!item) return sendJson(res, 404, { error: 'Item tidak ditemukan.' });
      const owned =
        item.slug === 'frogy' ||
        state.inventory.some((i) => i.userId === userId && i.shopItemId === item.id);
      if (!owned) {
        return sendJson(res, 403, { error: 'Beli aksesoris ini terlebih dahulu sebelum dipasang.' });
      }

      const beforeXp = user.xp;
      const beforeCoins = user.coins;
      const beforeLevel = calcLevel(beforeXp).level;
      user.equippedItem = item.slug;
      if (item.category === 'Hat') user.equippedHat = item.slug;
      else if (item.category === 'Glasses') user.equippedGlasses = item.slug;
      else if (item.category === 'Mascot') user.equippedMascot = item.slug;
      else user.equippedBackground = item.slug;

      const q = advanceDailyQuest(state, userId, 'customize_frogy', 1);
      saveState(state);
      const afterUser = toPublicUser(user);
      return sendJson(res, 200, {
        user: afterUser,
        reward: q
          ? {
              xpGained: afterUser.xp - beforeXp,
              coinsGained: afterUser.coins - beforeCoins,
              streakUpdated: false,
              newStreak: afterUser.streakCount,
              leveledUp: afterUser.level > beforeLevel,
              newLevel: afterUser.level,
              completedQuests: [q],
            }
          : null,
      });
    }

    // Quests
    if (clean === 'quests' && method === 'GET') {
      const quests = ensureTodayQuests(state, userId);
      return sendJson(res, 200, { quests, user: toPublicUser(user) });
    }

    if (clean === 'quests/trigger' && method === 'POST') {
      const allowed = await enforceRateLimit('economy', userId, res);
      if (!allowed) return;

      const parsed = parseWithSchema(QuestTriggerSchema, await readJsonBody(req));
      const beforeXp = user.xp;
      const beforeCoins = user.coins;
      const beforeLevel = calcLevel(beforeXp).level;

      const completed = advanceDailyQuest(state, userId, parsed.questKey, 1);
      if (!completed) {
        return sendJson(res, 400, { error: 'Misi ini sudah dituntaskan hari ini.' });
      }
      const streakResult = touchUserStreak(state, userId);
      saveState(state);
      const afterUser = toPublicUser(user);
      return sendJson(res, 200, {
        user: afterUser,
        reward: {
          xpGained: afterUser.xp - beforeXp,
          coinsGained: afterUser.coins - beforeCoins,
          streakUpdated: streakResult.streakUpdated,
          newStreak: streakResult.newStreak,
          streakFreezeUsed: streakResult.streakFreezeUsed,
          leveledUp: afterUser.level > beforeLevel,
          newLevel: afterUser.level,
          completedQuests: [completed],
        },
      });
    }

    const questClaimMatch = clean.match(/^quests\/([^/]+)\/claim$/);
    if (questClaimMatch && method === 'POST') {
      const allowed = await enforceRateLimit('economy', userId, res);
      if (!allowed) return;

      const questId = questClaimMatch[1];
      const quest = state.quests.find((q) => q.id === questId && q.userId === userId);
      if (!quest) return sendJson(res, 404, { error: 'Misi tidak ditemukan.' });
      if (quest.isCompleted) {
        return sendJson(res, 200, { quest, user: toPublicUser(user), reward: null });
      }

      const beforeXp = user.xp;
      const beforeCoins = user.coins;
      const beforeLevel = calcLevel(beforeXp).level;
      const completed = advanceDailyQuest(state, userId, quest.questKey, quest.targetCount);
      const streakResult = touchUserStreak(state, userId);
      saveState(state);
      const afterUser = toPublicUser(user);
      return sendJson(res, 200, {
        quest,
        user: afterUser,
        reward: completed
          ? {
              xpGained: afterUser.xp - beforeXp,
              coinsGained: afterUser.coins - beforeCoins,
              streakUpdated: streakResult.streakUpdated,
              newStreak: streakResult.newStreak,
              streakFreezeUsed: streakResult.streakFreezeUsed,
              leveledUp: afterUser.level > beforeLevel,
              newLevel: afterUser.level,
              completedQuests: [completed],
            }
          : null,
      });
    }

    // Server-authoritative Focus Sessions
    if (clean === 'focus/start' && method === 'POST') {
      const parsed = parseWithSchema(FocusStartSchema, await readJsonBody(req));
      const session: StoredFocusSession = {
        id: createId('focus'),
        userId,
        durationMinutes: parsed.durationMinutes,
        subjectName: parsed.subjectName || 'Umum',
        startedAt: new Date().toISOString(),
        completedAt: null,
        rewardClaimed: false,
      };
      state.focusSessions.push(session);
      saveState(state);
      return sendJson(res, 201, { sessionId: session.id, startedAt: session.startedAt });
    }

    if (clean === 'focus/complete' && method === 'POST') {
      const allowed = await enforceRateLimit('economy', userId, res);
      if (!allowed) return;

      const parsed = parseWithSchema(FocusCompleteSchema, await readJsonBody(req));
      const session = state.focusSessions.find(
        (s) => s.id === parsed.sessionId && s.userId === userId
      );
      if (!session) return sendJson(res, 404, { error: 'Sesi fokus tidak ditemukan.' });
      if (session.rewardClaimed) {
        return sendJson(res, 200, { user: toPublicUser(user), reward: null });
      }

      const elapsedMs = Date.now() - new Date(session.startedAt).getTime();
      const requiredMs = session.durationMinutes * 60_000 - FOCUS_SESSION_TOLERANCE_MS;
      if (elapsedMs < requiredMs) {
        return sendJson(res, 400, {
          error: 'Sesi fokus belum mencapai durasi minimal yang dipilih.',
        });
      }

      const today = getTodayStr();
      const todayCount = state.transactions.filter(
        (t) => t.userId === userId && t.type === 'focus_complete' && t.createdAt.startsWith(today)
      ).length;
      if (todayCount >= MAX_DAILY_FOCUS_REWARDS) {
        return sendJson(res, 429, {
          error: 'Batas hadiah sesi fokus harian tercapai. Istirahat dulu ya!',
        });
      }

      const grant = computeServerFocusReward(session.durationMinutes);
      const beforeXp = user.xp;
      const beforeCoins = user.coins;
      const beforeLevel = calcLevel(beforeXp).level;
      session.completedAt = new Date().toISOString();
      session.rewardClaimed = true;
      user.xp += grant.xp;
      user.coins += grant.coins;
      recordTx(
        state,
        userId,
        'focus_complete',
        grant.xp,
        grant.coins,
        `Sesi fokus ${session.durationMinutes}m (${session.subjectName})`
      );
      const streakRes = touchUserStreak(state, userId);
      const completedQuests = [];
      const q = advanceDailyQuest(state, userId, 'focus_sprint', 1);
      if (q) completedQuests.push(q);
      saveState(state);
      const afterUser = toPublicUser(user);
      return sendJson(res, 200, {
        user: afterUser,
        reward: {
          xpGained: afterUser.xp - beforeXp,
          coinsGained: afterUser.coins - beforeCoins,
          streakUpdated: streakRes.streakUpdated,
          newStreak: streakRes.newStreak,
          streakFreezeUsed: streakRes.streakFreezeUsed,
          leveledUp: afterUser.level > beforeLevel,
          newLevel: afterUser.level,
          completedQuests,
        },
      });
    }

    // Leaderboard (strictly public display fields; zero emails or peer internal UIDs)
    if (clean === 'leaderboard' && method === 'GET') {
      const sorted = [...state.users].sort((a, b) =>
        b.xp !== a.xp ? b.xp - a.xp : b.streakCount - a.streakCount
      );
      const entries = sorted.map((u, idx) => ({
        rank: idx + 1,
        id: u.id === userId ? u.id : `scholar_${idx + 1}`,
        name: u.name,
        xp: u.xp,
        level: calcLevel(u.xp).level,
        streakCount: u.streakCount,
        completedFiles: state.files.filter((f) => f.userId === u.id && f.status === 'COMPLETED').length,
        equippedHat: u.equippedHat,
        equippedGlasses: u.equippedGlasses,
        equippedBackground: u.equippedBackground,
        equippedMascot: u.equippedMascot ?? 'frogy',
        isCurrentUser: u.id === userId,
      }));
      return sendJson(res, 200, { entries });
    }

    // Arena reward (server-computed from validated score & capped daily)
    if (clean === 'arena/reward' && method === 'POST') {
      const allowed = await enforceRateLimit('economy', userId, res);
      if (!allowed) return;

      const parsed = parseWithSchema(ArenaRewardSchema, await readJsonBody(req));
      const grant = computeServerArenaReward(parsed);

      const today = getTodayStr();
      const todayArenaTxs = state.transactions.filter(
        (t) => t.userId === userId && t.type === 'arena_reward' && t.createdAt.startsWith(today)
      );
      const usedXp = todayArenaTxs.reduce((acc, t) => acc + t.xpDelta, 0);
      const usedCoins = todayArenaTxs.reduce((acc, t) => acc + t.coinsDelta, 0);

      const xpDelta = Math.max(0, Math.min(grant.xp, MAX_DAILY_ARENA_XP - usedXp));
      const coinsDelta = Math.max(0, Math.min(grant.coins, MAX_DAILY_ARENA_COINS - usedCoins));

      const beforeXp = user.xp;
      const beforeCoins = user.coins;
      const beforeLevel = calcLevel(beforeXp).level;
      user.xp += xpDelta;
      user.coins += coinsDelta;
      recordTx(
        state,
        userId,
        'arena_reward',
        xpDelta,
        coinsDelta,
        `Arena ${parsed.mode} (${parsed.correctCount}/${parsed.totalItems})`
      );
      const streakRes = touchUserStreak(state, userId);
      saveState(state);
      const afterUser = toPublicUser(user);
      return sendJson(res, 200, {
        user: afterUser,
        reward: {
          xpGained: afterUser.xp - beforeXp,
          coinsGained: afterUser.coins - beforeCoins,
          streakUpdated: streakRes.streakUpdated,
          newStreak: streakRes.newStreak,
          streakFreezeUsed: streakRes.streakFreezeUsed,
          leveledUp: afterUser.level > beforeLevel,
          newLevel: afterUser.level,
          completedQuests: [],
        },
      });
    }

    // FocusTown Lobby Presence
    if (clean === 'lobby/presence') {
      if (method === 'GET') {
        const entries = Object.values(state.townPresence)
          .map((entry: any) => ({ ...entry, isCurrentUser: entry.id === userId }))
          .sort(
            (a: any, b: any) =>
              new Date(String(b.updatedAt || 0)).getTime() -
              new Date(String(a.updatedAt || 0)).getTime()
          );
        return sendJson(res, 200, { entries });
      }
      if (method === 'POST') {
        const parsed = parseWithSchema(LobbyPresenceSchema, await readJsonBody(req));
        const existing = state.townPresence[userId] as { cheerCount?: number } | undefined;
        const entry = {
          id: userId,
          name: user.name,
          zoneId: parsed.zoneId || 'library',
          seatIndex: parsed.seatIndex ?? 0,
          statusText: parsed.statusText || '',
          activeFileId: parsed.activeFileId ?? null,
          activeFileTitle: parsed.activeFileTitle ?? null,
          focusMinutes: parsed.focusMinutes ?? 25,
          focusEndsAt: parsed.focusEndsAt ?? null,
          isFocusing: Boolean(parsed.isFocusing),
          mood: parsed.mood || 'happy',
          equippedHat: user.equippedHat ?? null,
          equippedGlasses: user.equippedGlasses ?? null,
          equippedBackground: user.equippedBackground ?? null,
          equippedMascot: user.equippedMascot ?? 'frogy',
          cheerCount: existing?.cheerCount ?? 0,
          updatedAt: new Date().toISOString(),
        };
        state.townPresence[userId] = entry;
        saveState(state);
        return sendJson(res, 200, { entry: { ...entry, isCurrentUser: true } });
      }
      if (method === 'DELETE') {
        delete state.townPresence[userId];
        saveState(state);
        return sendJson(res, 200, { ok: true });
      }
    }

    const cheerMatch = clean.match(/^lobby\/presence\/([^/]+)\/cheer$/);
    if (cheerMatch && method === 'POST') {
      const targetId = cheerMatch[1];
      const existing = state.townPresence[targetId] as
        | { cheerCount?: number; updatedAt?: string }
        | undefined;
      if (!existing) return sendJson(res, 404, { error: 'Pelajar tidak lagi di FocusTown.' });
      existing.cheerCount = (existing.cheerCount || 0) + 1;
      existing.updatedAt = new Date().toISOString();
      saveState(state);
      return sendJson(res, 200, { entry: existing });
    }

    return sendJson(res, 404, { error: `Endpoint /api/${clean} tidak ditemukan.` });
  } catch (err: unknown) {
    return sendSafeError(res, err, requestId);
  }
}
