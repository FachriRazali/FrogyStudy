// api/_handlers/lms.ts
import crypto3 from "crypto";
import fs2 from "fs";
import path2 from "path";

// api/_lib/auth.ts
import { getApp, getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
var DEFAULT_FIREBASE_PROJECT_ID = "gen-lang-client-0203251550";
var ApiAuthError = class extends Error {
  constructor(message = "Silakan masuk terlebih dahulu.", statusCode = 401) {
    super(message);
    this.name = "ApiAuthError";
    this.statusCode = statusCode;
  }
};
var cachedApp = null;
function cleanEnvValue(raw) {
  return (raw || "").trim().replace(/^["']+|["']+$/g, "").trim();
}
function getFirebaseAdminApp() {
  if (cachedApp) return cachedApp;
  const projectId = cleanEnvValue(process.env.FIREBASE_PROJECT_ID) || DEFAULT_FIREBASE_PROJECT_ID;
  cachedApp = getApps().length ? getApp() : initializeApp({ projectId });
  return cachedApp;
}
function readBearerToken(req) {
  const rawAuth = req.headers?.authorization ?? req.headers?.Authorization;
  const header = Array.isArray(rawAuth) ? rawAuth[0] : rawAuth;
  if (!header || typeof header !== "string") return null;
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  const token = match?.[1]?.trim();
  if (!token || token.length < 20 || token.length > 8192) return null;
  return token;
}
async function requireUser(req) {
  const token = readBearerToken(req);
  if (!token) {
    throw new ApiAuthError("Silakan masuk terlebih dahulu.", 401);
  }
  let decoded;
  try {
    const auth = getAuth(getFirebaseAdminApp());
    decoded = await auth.verifyIdToken(token);
  } catch {
    throw new ApiAuthError("Sesi masuk tidak valid atau kedaluwarsa. Silakan masuk ulang.", 401);
  }
  const uid = typeof decoded.uid === "string" ? decoded.uid.trim() : "";
  if (!uid) {
    throw new ApiAuthError("Silakan masuk terlebih dahulu.", 401);
  }
  return {
    uid,
    email: typeof decoded.email === "string" ? decoded.email : "",
    name: typeof decoded.name === "string" && decoded.name.trim() ? decoded.name.trim().slice(0, 100) : typeof decoded.email === "string" && decoded.email.includes("@") ? decoded.email.split("@")[0].slice(0, 100) : "Pelajar AnimalStudy",
    emailVerified: Boolean(decoded.email_verified)
  };
}

// api/_lib/rateLimit.ts
import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";
var BUCKET_SPECS = {
  ai: {
    limit: 20,
    windowSeconds: 3600,
    windowLabel: "1 h",
    message: "Batas permintaan AI per jam tercapai (maks 20/jam). Silakan tunggu sebentar."
  },
  aiDaily: {
    limit: 80,
    windowSeconds: 86400,
    windowLabel: "1 d",
    message: "Batas harian permintaan AI tercapai. Silakan coba lagi besok."
  },
  upload: {
    limit: 30,
    windowSeconds: 3600,
    windowLabel: "1 h",
    message: "Terlalu banyak unggahan file dalam satu jam. Silakan tunggu beberapa saat."
  },
  economy: {
    limit: 30,
    windowSeconds: 60,
    windowLabel: "1 m",
    message: "Terlalu banyak aksi poin/toko dalam satu menit. Pelan-pelan ya!"
  },
  lmsConnect: {
    limit: 5,
    windowSeconds: 3600,
    windowLabel: "1 h",
    message: "Terlalu banyak percobaan koneksi LMS (maks 5/jam). Silakan tunggu sebelum mencoba lagi."
  },
  demo: {
    limit: 60,
    windowSeconds: 60,
    windowLabel: "1 m",
    message: "Terlalu banyak permintaan mode demo. Silakan tunggu sebentar."
  }
};
var memoryWindows = /* @__PURE__ */ new Map();
var upstashRedis;
var upstashLimiters = /* @__PURE__ */ new Map();
function getUpstashLimiter(bucket) {
  const url = process.env.UPSTASH_REDIS_REST_URL?.trim().replace(/^["']+|["']+$/g, "").trim();
  const token = process.env.UPSTASH_REDIS_REST_TOKEN?.trim().replace(/^["']+|["']+$/g, "").trim();
  if (!url || !token || !url.startsWith("https://")) return null;
  if (upstashRedis === void 0) {
    try {
      upstashRedis = new Redis({ url, token });
    } catch {
      upstashRedis = null;
      return null;
    }
  }
  if (!upstashRedis) return null;
  let limiter = upstashLimiters.get(bucket);
  if (!limiter) {
    const spec = BUCKET_SPECS[bucket];
    limiter = new Ratelimit({
      redis: upstashRedis,
      limiter: Ratelimit.slidingWindow(spec.limit, spec.windowLabel),
      prefix: `animalstudy:rl:${bucket}`,
      analytics: false
    });
    upstashLimiters.set(bucket, limiter);
  }
  return limiter;
}
function checkMemoryRateLimit(bucket, identifier) {
  const spec = BUCKET_SPECS[bucket];
  const now = Date.now();
  const key = `${bucket}:${identifier}`;
  const current = memoryWindows.get(key);
  if (memoryWindows.size > 5e3) {
    for (const [k, entry] of memoryWindows.entries()) {
      if (entry.resetAt <= now) memoryWindows.delete(k);
    }
  }
  if (!current || current.resetAt <= now) {
    memoryWindows.set(key, {
      count: 1,
      resetAt: now + spec.windowSeconds * 1e3
    });
    return {
      allowed: true,
      limit: spec.limit,
      remaining: Math.max(0, spec.limit - 1),
      retryAfterSeconds: spec.windowSeconds,
      message: spec.message
    };
  }
  if (current.count >= spec.limit) {
    const retryAfterSeconds = Math.max(1, Math.ceil((current.resetAt - now) / 1e3));
    return {
      allowed: false,
      limit: spec.limit,
      remaining: 0,
      retryAfterSeconds,
      message: spec.message
    };
  }
  current.count += 1;
  return {
    allowed: true,
    limit: spec.limit,
    remaining: Math.max(0, spec.limit - current.count),
    retryAfterSeconds: Math.max(1, Math.ceil((current.resetAt - now) / 1e3)),
    message: spec.message
  };
}
async function checkRateLimit(bucket, identifier) {
  const spec = BUCKET_SPECS[bucket];
  const safeId = (identifier || "anonymous").slice(0, 128);
  const limiter = getUpstashLimiter(bucket);
  if (limiter) {
    try {
      const res = await limiter.limit(safeId);
      const retryAfterSeconds = Math.max(1, Math.ceil((res.reset - Date.now()) / 1e3));
      return {
        allowed: res.success,
        limit: res.limit,
        remaining: Math.max(0, res.remaining),
        retryAfterSeconds,
        message: spec.message
      };
    } catch {
    }
  }
  return checkMemoryRateLimit(bucket, safeId);
}
async function enforceRateLimit(bucket, identifier, res) {
  const result = await checkRateLimit(bucket, identifier);
  if (typeof res?.setHeader === "function") {
    res.setHeader("X-RateLimit-Limit", String(result.limit));
    res.setHeader("X-RateLimit-Remaining", String(result.remaining));
  }
  if (!result.allowed) {
    if (typeof res?.setHeader === "function") {
      res.setHeader("Retry-After", String(result.retryAfterSeconds));
    }
    if (typeof res?.status === "function" && typeof res?.json === "function") {
      res.status(429).json({ error: result.message });
    } else if (res) {
      if (typeof res.setHeader === "function") {
        res.setHeader("Content-Type", "application/json; charset=utf-8");
      }
      res.statusCode = 429;
      if (typeof res.end === "function") {
        res.end(JSON.stringify({ error: result.message }));
      }
    }
    return false;
  }
  return true;
}

// api/_lib/security.ts
import crypto from "crypto";

// api/_lib/validate.ts
import { z } from "zod";
var MAX_NOTES_BYTES = 200 * 1024;
var MAX_CONTENT_TEXT_BYTES = 200 * 1024;
var MAX_FOLDER_NAME_LEN = 60;
var ValidationError = class extends Error {
  constructor(message, statusCode = 400) {
    super(message);
    this.name = "ValidationError";
    this.statusCode = statusCode;
  }
};
function parseWithSchema(schema, rawBody) {
  let payload = rawBody;
  if (typeof payload === "string") {
    if (Buffer.byteLength(payload, "utf8") > 1024 * 1024) {
      throw new ValidationError("Ukuran payload permintaan melebihi batas maksimal (1 MB).", 413);
    }
    try {
      payload = JSON.parse(payload);
    } catch {
      throw new ValidationError("Format JSON permintaan tidak valid.");
    }
  }
  const parsed = schema.safeParse(payload);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0];
    throw new ValidationError(firstIssue?.message || "Data permintaan tidak valid.");
  }
  return parsed.data;
}
var FolderCreateSchema = z.object({
  name: z.string({ error: "Nama folder wajib diisi." }).trim().min(1, "Nama folder tidak boleh kosong.").max(MAX_FOLDER_NAME_LEN, `Nama folder maksimal ${MAX_FOLDER_NAME_LEN} karakter.`),
  color: z.string().regex(/^#[0-9A-Fa-f]{6}$/, "Format warna folder tidak valid.").optional()
}).strict();
var NoteCreateSchema = z.object({
  title: z.string({ error: "Judul catatan wajib diisi." }).trim().min(1, "Judul catatan tidak boleh kosong.").max(160, "Judul catatan maksimal 160 karakter."),
  content: z.string().refine((v) => Buffer.byteLength(v, "utf8") <= MAX_NOTES_BYTES, {
    message: "Isi catatan melebihi batas maksimal 200 KB."
  }).optional(),
  folderId: z.string().trim().max(128).nullable().optional()
}).strict();
var FileMoveFolderSchema = z.object({
  folderId: z.string().trim().max(128).nullable()
}).strict();
var FileStatusUpdateSchema = z.object({
  status: z.enum(["UNREAD", "IN_PROGRESS", "COMPLETED"], {
    error: "Status materi harus UNREAD, IN_PROGRESS, atau COMPLETED."
  })
}).strict();
var FileNotesUpdateSchema = z.object({
  notes: z.string({ error: "Catatan wajib berupa teks." }).refine((v) => Buffer.byteLength(v, "utf8") <= MAX_NOTES_BYTES, {
    message: "Catatan melebihi batas maksimal 200 KB."
  })
}).strict();
var WorkspaceSaveSchema = z.object({
  pages: z.array(
    z.object({
      id: z.string().trim().min(1).max(128),
      fileId: z.string().trim().min(1).max(128).optional(),
      userId: z.string().trim().max(128).optional(),
      target: z.enum(["note", "material"]).optional(),
      orderIndex: z.number().int().min(0).max(500).optional(),
      afterPdfPage: z.number().int().min(0).max(2e3).optional(),
      pdfPageNumber: z.number().int().min(0).max(2e3).optional(),
      paperStyle: z.enum(["blank", "lined", "grid", "dotted"]).optional(),
      strokes: z.array(z.unknown()).max(5e3).optional()
    }).passthrough()
  ).max(150)
}).strict();
var ShopBuySchema = z.object({
  itemId: z.string({ error: "ID item wajib diisi." }).trim().min(1).max(128)
}).strict();
var ShopEquipSchema = z.object({
  itemId: z.string().trim().max(128).nullable().optional(),
  unequipCategory: z.enum(["Hat", "Glasses", "Background", "Mascot"]).nullable().optional()
}).strict();
var QuestTriggerSchema = z.object({
  questKey: z.enum(["daily_checkin", "focus_sprint"], {
    error: "Quest key tidak valid."
  })
}).strict();
var FocusStartSchema = z.object({
  durationMinutes: z.number().int().min(1).max(180).default(25),
  subjectName: z.string().trim().max(60).optional()
}).strict();
var FocusCompleteSchema = z.object({
  sessionId: z.string({ error: "ID sesi fokus wajib diisi." }).trim().min(1).max(128)
}).strict();
var ArenaRewardSchema = z.object({
  mode: z.enum(["flashcards", "quiz", "hunter", "boss"]).default("quiz"),
  totalItems: z.number().int().min(1).max(40).default(5),
  correctCount: z.number().int().min(0).max(40).default(0),
  hunterDefeated: z.boolean().optional(),
  bossDefeated: z.boolean().optional()
}).strict();
var LobbyPresenceSchema = z.object({
  zoneId: z.enum(["library", "cafe", "sakura", "pavilion", "observatory"]).optional(),
  seatIndex: z.number().int().min(0).max(20).optional(),
  statusText: z.string().trim().max(140).optional(),
  activeFileId: z.string().trim().max(128).nullable().optional(),
  activeFileTitle: z.string().trim().max(160).nullable().optional(),
  focusMinutes: z.number().int().min(1).max(180).optional(),
  focusEndsAt: z.string().trim().max(40).nullable().optional(),
  isFocusing: z.boolean().optional(),
  mood: z.enum(["happy", "studying", "celebrating", "reminder"]).optional()
}).strict();
var FrogyChatSchema = z.object({
  message: z.string({ error: "Pesan tidak boleh kosong." }).trim().min(1, "Pesan tidak boleh kosong.").max(4e3, "Pesan maksimal 4000 karakter."),
  history: z.array(
    z.object({
      role: z.enum(["user", "model"]),
      text: z.string().max(8e3)
    }).strict()
  ).max(24).optional(),
  model: z.enum(["gemini-4-hydrogen", "gemini-3.1-flash-lite"]).optional(),
  context: z.object({
    userName: z.string().max(100).optional(),
    streakCount: z.number().int().min(0).max(1e4).optional(),
    fileTitle: z.string().max(200).optional(),
    fileType: z.string().max(30).optional(),
    materialExcerpt: z.string().max(32e3).optional(),
    notesExcerpt: z.string().max(8e3).optional(),
    materialImage: z.object({
      base64: z.string().max(6e6),
      mimeType: z.enum(["image/png", "image/jpeg", "image/webp"])
    }).strict().nullable().optional(),
    isCompleted: z.boolean().optional(),
    activityHint: z.string().max(300).optional(),
    preferredLanguage: z.enum(["id", "en"]).optional()
  }).strict().optional()
}).strict();
var FrogyTipSchema = z.object({
  kind: z.enum(["tip", "encouragement"]).optional(),
  context: FrogyChatSchema.shape.context
}).strict();
var ArenaGenerateSchema = z.object({
  mode: z.enum(["flashcards", "quiz", "hunter", "boss"]).default("quiz"),
  quizFormat: z.enum(["mcq", "true_false", "mixed"]).optional(),
  questionCount: z.number().int().min(3).max(20).optional(),
  variationSeed: z.string().max(80).optional(),
  avoidQuestions: z.array(z.string().max(300)).max(20).optional(),
  preferredLanguage: z.enum(["id", "en"]).optional(),
  topic: z.string().max(400).optional(),
  fileTitle: z.string().max(200).optional(),
  materialExcerpt: z.string().max(32e3).optional(),
  notesExcerpt: z.string().max(8e3).optional(),
  materialImage: z.object({
    base64: z.string().max(6e6),
    mimeType: z.enum(["image/png", "image/jpeg", "image/webp"])
  }).strict().nullable().optional()
}).strict();
var OnboardingFeatureUpdateSchema = z.object({
  featureKey: z.enum(["dashboard", "spectrum", "attendance", "hunter", "focus", "wrapped"]),
  completed: z.boolean().default(true)
}).strict();
var AttendanceCourseUpsertSchema = z.object({
  id: z.string().trim().min(1).max(128).optional(),
  moodleCourseId: z.number().int().min(0).max(99999999).nullable().optional(),
  courseCode: z.string().trim().min(1, "Course code is required.").max(40),
  courseName: z.string().trim().min(1, "Course name is required.").max(180),
  sessionType: z.enum(["lecture", "tutorial"]).default("lecture"),
  occ: z.string().trim().max(40).nullable().optional(),
  totalRequiredClasses: z.number().int().min(1).max(60).default(14),
  minThresholdPercent: z.number().int().min(50).max(100).default(80),
  syncSource: z.enum(["spectrum", "manual"]).optional(),
  apiRestricted: z.boolean().optional(),
  restrictionReason: z.string().trim().max(240).nullable().optional(),
  presentCount: z.number().int().min(0).max(200).optional(),
  lateCount: z.number().int().min(0).max(200).optional(),
  excusedCount: z.number().int().min(0).max(200).optional(),
  absentCount: z.number().int().min(0).max(200).optional(),
  lastSyncedAt: z.string().trim().max(40).nullable().optional()
}).strict();
var AttendanceRecordCreateSchema = z.object({
  id: z.string().trim().min(1).max(128).optional(),
  attendanceCourseId: z.string().trim().min(1).max(128),
  courseCode: z.string().trim().max(40).optional(),
  sessionType: z.enum(["lecture", "tutorial"]).optional(),
  occ: z.string().trim().max(40).nullable().optional(),
  sessionDate: z.string().trim().min(8).max(32),
  startTime: z.string().trim().max(10).nullable().optional(),
  endTime: z.string().trim().max(10).nullable().optional(),
  timezone: z.string().trim().max(64).nullable().optional(),
  scheduleId: z.string().trim().max(128).nullable().optional(),
  status: z.enum(["present", "late", "excused", "absent"]),
  note: z.string().trim().max(240).default(""),
  source: z.enum(["spectrum", "manual"]).default("manual"),
  moodleSessionId: z.number().int().min(0).max(99999999).nullable().optional()
}).strict();
var AttendanceRecordUpdateSchema = z.object({
  status: z.enum(["present", "late", "excused", "absent"]).optional(),
  sessionDate: z.string().trim().min(8).max(32).optional(),
  note: z.string().trim().max(240).optional(),
  occ: z.string().trim().max(40).nullable().optional()
}).strict();
var AttendanceScheduleUpsertSchema = z.object({
  id: z.string().trim().min(1).max(128).optional(),
  attendanceCourseId: z.string().trim().max(128).nullable().optional(),
  moodleCourseId: z.number().int().min(0).max(99999999).nullable().optional(),
  courseCode: z.string().trim().min(1, "Course code is required.").max(40),
  courseName: z.string().trim().min(1, "Course name is required.").max(180),
  sessionType: z.enum(["lecture", "tutorial"]).default("lecture"),
  occ: z.string().trim().max(40).nullable().optional(),
  dayOfWeek: z.number().int().min(0).max(6),
  startTime: z.string().regex(/^\d{2}:\d{2}$/, "Start time must be HH:MM."),
  endTime: z.string().regex(/^\d{2}:\d{2}$/, "End time must be HH:MM."),
  allowEarlyMinutes: z.number().int().min(0).max(120).default(0),
  lateAfterMinutes: z.number().int().min(0).max(180).default(15),
  timezone: z.string().trim().min(2).max(64).default("Asia/Kuala_Lumpur"),
  manualOverrideAllowed: z.boolean().default(true),
  isActive: z.boolean().default(true)
}).strict();
var ScheduleGatedCheckInSchema = z.object({
  scheduleId: z.string().trim().max(128).optional(),
  attendanceCourseId: z.string().trim().max(128).optional(),
  moodleCourseId: z.number().int().min(0).max(99999999).nullable().optional(),
  moodleSessionId: z.number().int().min(1).max(99999999).nullable().optional(),
  moodleStatusId: z.number().int().min(1).max(99999999).optional(),
  courseCode: z.string().trim().max(40).optional(),
  courseName: z.string().trim().max(180).optional(),
  sessionType: z.enum(["lecture", "tutorial"]).default("lecture"),
  occ: z.string().trim().max(40).nullable().optional(),
  sessionDate: z.string().trim().min(8).max(32),
  startTime: z.string().trim().max(10).nullable().optional(),
  endTime: z.string().trim().max(10).nullable().optional(),
  durationMinutes: z.number().int().min(5).max(480).optional(),
  allowEarlyMinutes: z.number().int().min(0).max(120).optional(),
  lateAfterMinutes: z.number().int().min(0).max(180).nullable().optional(),
  timezone: z.string().trim().max(64).optional(),
  status: z.enum(["present", "late", "excused", "absent"]).default("present"),
  password: z.string().trim().max(120).optional(),
  note: z.string().trim().max(240).default(""),
  allowManualOverride: z.boolean().optional()
}).strict();
var CourseModuleCompletionSchema = z.object({
  cmid: z.number().int().min(1).max(99999999),
  moodleCourseId: z.number().int().min(1).max(99999999).optional(),
  moduleName: z.string().trim().max(180).optional(),
  completed: z.boolean()
}).strict();
var NotificationReadSchema = z.object({
  notificationId: z.number().int().min(1).max(999999999)
}).strict();

// api/_lib/security.ts
function makeRequestId() {
  try {
    return crypto.randomUUID().slice(0, 12);
  } catch {
    return Math.random().toString(36).slice(2, 14);
  }
}
function logSecurityEvent(event, details) {
  const sanitized = {};
  for (const [key, val] of Object.entries(details)) {
    if (val === void 0) continue;
    if (/token|password|secret|cookie|content|excerpt|notes/i.test(key)) continue;
    sanitized[key] = typeof val === "string" ? val.slice(0, 160) : val;
  }
  console.info(
    JSON.stringify({
      ts: (/* @__PURE__ */ new Date()).toISOString(),
      securityEvent: event,
      ...sanitized
    })
  );
}
function isAllowedOrigin(origin, hostHeader) {
  if (!origin) return true;
  try {
    const parsed = new URL(origin);
    if (hostHeader && parsed.host.toLowerCase() === hostHeader.toLowerCase()) {
      return true;
    }
    const rawAppUrl = process.env.APP_URL?.trim().replace(/^["']+|["']+$/g, "").trim();
    if (rawAppUrl) {
      try {
        if (new URL(rawAppUrl).origin === parsed.origin) return true;
      } catch {
      }
    }
    if (parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1") {
      return true;
    }
    if (parsed.protocol === "https:" && (parsed.hostname.endsWith(".run.app") || parsed.hostname.endsWith(".vercel.app"))) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}
function applyApiSecurityHeaders(req, res) {
  const requestId = makeRequestId();
  if (typeof res?.setHeader === "function") {
    res.setHeader("X-Request-Id", requestId);
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Cache-Control", "no-store");
  }
  const rawOrigin = req?.headers?.origin;
  const origin = Array.isArray(rawOrigin) ? rawOrigin[0] : rawOrigin;
  const rawHost = req?.headers?.host;
  const host = Array.isArray(rawHost) ? rawHost[0] : rawHost;
  if (origin && isAllowedOrigin(origin, host) && typeof res?.setHeader === "function") {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Vary", "Origin");
    res.setHeader("Access-Control-Allow-Credentials", "true");
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, PATCH, PUT, DELETE, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
  }
  return requestId;
}
function writeSafeJsonResponse(res, status, body) {
  if (!res || res.headersSent) return void 0;
  if (typeof res?.status === "function" && typeof res?.json === "function") {
    return res.status(status).json(body);
  }
  if (typeof res?.setHeader === "function") {
    res.setHeader("Content-Type", "application/json; charset=utf-8");
  }
  res.statusCode = status;
  if (typeof res?.end === "function") {
    res.end(JSON.stringify(body));
  }
  return void 0;
}
function sendSafeError(res, err, requestId) {
  if (err instanceof ApiAuthError) {
    return writeSafeJsonResponse(res, err.statusCode, { error: err.message, requestId });
  }
  if (err instanceof ValidationError) {
    return writeSafeJsonResponse(res, err.statusCode, { error: err.message, requestId });
  }
  const anyErr = err;
  const status = typeof anyErr?.statusCode === "number" && anyErr.statusCode >= 400 && anyErr.statusCode < 600 ? anyErr.statusCode : typeof anyErr?.status === "number" && anyErr.status >= 400 && anyErr.status < 600 ? anyErr.status : 500;
  if (status >= 500) {
    logSecurityEvent("internal_error", {
      requestId,
      status,
      errName: anyErr?.name || "Error"
    });
    const safeConfigHint = typeof anyErr?.message === "string" && anyErr.message.includes("LMS_ENCRYPTION_KEY") ? anyErr.message : "Terjadi kesalahan pada server. Silakan coba lagi beberapa saat.";
    return writeSafeJsonResponse(res, status, {
      error: safeConfigHint,
      requestId
    });
  }
  return writeSafeJsonResponse(res, status, {
    error: typeof anyErr?.message === "string" && anyErr.message.trim() && anyErr.message.length < 240 ? anyErr.message : "Permintaan tidak dapat diproses.",
    requestId
  });
}

// lib/crypto.ts
import crypto2 from "crypto";
import fs from "fs";
import path from "path";
var ALGORITHM = "aes-256-gcm";
var KEY_VERSION = 1;
var LOCAL_KEY_FILE = path.resolve(process.cwd(), "data", ".lms-master.key");
var cachedMasterKey = null;
var warnedDevKey = false;
function isProductionEnv() {
  return process.env.NODE_ENV === "production" || process.env.VERCEL === "1";
}
function getMasterKey() {
  if (cachedMasterKey) return cachedMasterKey;
  const raw = process.env.LMS_ENCRYPTION_KEY?.trim().replace(/^["']+|["']+$/g, "").trim();
  if (raw && raw !== "replace-with-strong-32-byte-secret-key" && raw.length >= 16) {
    cachedMasterKey = /^[0-9a-fA-F]{64}$/.test(raw) ? Buffer.from(raw, "hex") : crypto2.createHash("sha256").update(raw, "utf8").digest();
    return cachedMasterKey;
  }
  if (isProductionEnv()) {
    throw new Error(
      "Konfigurasi enkripsi server (LMS_ENCRYPTION_KEY) belum diatur. Hubungi administrator aplikasi."
    );
  }
  try {
    if (fs.existsSync(LOCAL_KEY_FILE)) {
      const hex = fs.readFileSync(LOCAL_KEY_FILE, "utf8").trim();
      if (/^[0-9a-fA-F]{64}$/.test(hex)) {
        cachedMasterKey = Buffer.from(hex, "hex");
        return cachedMasterKey;
      }
    }
    fs.mkdirSync(path.dirname(LOCAL_KEY_FILE), { recursive: true });
    const freshKey = crypto2.randomBytes(32);
    fs.writeFileSync(LOCAL_KEY_FILE, freshKey.toString("hex"), { encoding: "utf8", mode: 384 });
    cachedMasterKey = freshKey;
    return cachedMasterKey;
  } catch {
    if (!warnedDevKey) {
      warnedDevKey = true;
      console.warn(
        "[AnimalStudy Crypto] Menggunakan kunci sementara di memori untuk dev lokal (atur LMS_ENCRYPTION_KEY di production)."
      );
    }
    cachedMasterKey = crypto2.randomBytes(32);
    return cachedMasterKey;
  }
}
function derivePurposeKey(purpose, _keyVersion = KEY_VERSION) {
  const master = getMasterKey();
  return Buffer.from(
    crypto2.hkdfSync(
      "sha256",
      master,
      Buffer.from("animalstudy-hkdf-salt-v2", "utf8"),
      Buffer.from(`animalstudy:${purpose}:kv${_keyVersion}`, "utf8"),
      32
    )
  );
}
function encryptEnvelopeObject(plaintext, purpose = "lms-token") {
  if (!plaintext) {
    throw new Error("Data tidak boleh kosong untuk dienkripsi.");
  }
  const key = derivePurposeKey(purpose, KEY_VERSION);
  const iv = crypto2.randomBytes(12);
  const cipher = crypto2.createCipheriv(ALGORITHM, key, iv);
  cipher.setAAD(Buffer.from(`animalstudy:${purpose}:kv${KEY_VERSION}`, "utf8"));
  const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return {
    keyVersion: KEY_VERSION,
    iv: iv.toString("base64"),
    authTag: authTag.toString("base64"),
    ciphertext: encrypted.toString("base64")
  };
}
function decryptEnvelopeObject(envelope, purpose = "lms-token") {
  if (!envelope || typeof envelope.iv !== "string" || typeof envelope.authTag !== "string" || typeof envelope.ciphertext !== "string") {
    throw new Error("Format payload terenkripsi tidak valid.");
  }
  const kv = typeof envelope.keyVersion === "number" ? envelope.keyVersion : KEY_VERSION;
  const key = derivePurposeKey(purpose, kv);
  const iv = Buffer.from(envelope.iv, "base64");
  const authTag = Buffer.from(envelope.authTag, "base64");
  const encrypted = Buffer.from(envelope.ciphertext, "base64");
  const decipher = crypto2.createDecipheriv(ALGORITHM, key, iv);
  decipher.setAAD(Buffer.from(`animalstudy:${purpose}:kv${kv}`, "utf8"));
  decipher.setAuthTag(authTag);
  const decrypted = Buffer.concat([decipher.update(encrypted), decipher.final()]);
  return decrypted.toString("utf8");
}

// lib/moodle.ts
import dns from "dns/promises";
import net from "net";

// src/lib/attendanceMath.ts
function calculateAttendanceSummary(input) {
  const present = Math.max(0, Math.round(Number(input.present) || 0));
  const late = Math.max(0, Math.round(Number(input.late) || 0));
  const excused = Math.max(0, Math.round(Number(input.excused) || 0));
  const absent = Math.max(0, Math.round(Number(input.absent) || 0));
  const totalRequiredClasses = Math.max(
    1,
    Math.min(120, Math.round(Number(input.totalRequiredClasses) || 14))
  );
  const minThresholdPercent = Math.max(
    1,
    Math.min(100, Math.round(Number(input.minThresholdPercent) || 80))
  );
  const attendedCount = present + late + excused;
  const loggedTotal = attendedCount + absent;
  const effectivePlannedTotal = Math.max(totalRequiredClasses, loggedTotal);
  const currentPercentage = loggedTotal > 0 ? Math.round(attendedCount / loggedTotal * 100) : 100;
  const minRequiredAttended = Math.ceil(
    minThresholdPercent / 100 * effectivePlannedTotal
  );
  const maxAllowedAbsences = Math.max(0, effectivePlannedTotal - minRequiredAttended);
  const missableClassesLeft = Math.max(0, maxAllowedAbsences - absent);
  const projectedMinimumPercentage = Math.round(
    (effectivePlannedTotal - absent) / effectivePlannedTotal * 100
  );
  const isBelowThreshold = loggedTotal > 0 ? currentPercentage < minThresholdPercent || absent > maxAllowedAbsences : false;
  const isAtLimit = !isBelowThreshold && missableClassesLeft === 0;
  let statusLevel = "safe";
  if (isBelowThreshold) {
    statusLevel = "danger";
  } else if (missableClassesLeft <= 1) {
    statusLevel = "warning";
  }
  return {
    present,
    late,
    excused,
    absent,
    attendedCount,
    loggedTotal,
    totalRequiredClasses,
    effectivePlannedTotal,
    minThresholdPercent,
    minRequiredAttended,
    maxAllowedAbsences,
    missableClassesLeft,
    currentPercentage,
    projectedMinimumPercentage,
    isBelowThreshold,
    isAtLimit,
    statusLevel
  };
}
function classifyMoodleStatusAcronym(acronym, label) {
  const raw = `${acronym || ""} ${label || ""}`.trim().toLowerCase();
  if (!raw) return "present";
  if (/\b(absen|absent|alpha|tidak hadir)\b|^a$|^th$/.test(raw)) return "absent";
  if (/\b(late|terlambat|lewat|tardy)\b|^l$|^t$/.test(raw)) return "late";
  if (/\b(excused|izin|mc|medical|cuti|sakit)\b|^e$|^i$|^mc$/.test(raw)) return "excused";
  return "present";
}

// lib/moodle.ts
var MoodleApiError = class extends Error {
  constructor(message, options) {
    super(message);
    this.name = "MoodleApiError";
    this.errorcode = options?.errorcode;
    this.statusCode = options?.statusCode ?? 400;
  }
};
var MoodleTokenExpiredError = class extends MoodleApiError {
  constructor(message = "Sesi LMS kedaluwarsa atau token tidak lagi valid.") {
    super(message, { errorcode: "invalidtoken", statusCode: 401 });
    this.name = "MoodleTokenExpiredError";
  }
};
var REQUEST_TIMEOUT_MS = 1e4;
var MAX_MOODLE_JSON_BYTES = 5 * 1024 * 1024;
function isPrivateIpAddress(rawIp) {
  const ip = rawIp.trim().toLowerCase();
  if (!ip) return true;
  if (ip.startsWith("::ffff:")) {
    const v4 = ip.slice("::ffff:".length);
    return isPrivateIpAddress(v4);
  }
  if (net.isIPv4(ip)) {
    const parts = ip.split(".").map(Number);
    if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
      return true;
    }
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a === 192 && b === 0 && parts[2] === 0) return true;
    if (a >= 224) return true;
    return false;
  }
  if (net.isIPv6(ip)) {
    if (ip === "::" || ip === "::1") return true;
    if (ip.startsWith("fe80:") || ip.startsWith("fe9") || ip.startsWith("fea") || ip.startsWith("feb")) {
      return true;
    }
    if (ip.startsWith("fc") || ip.startsWith("fd")) {
      return true;
    }
    if (ip.startsWith("ff")) return true;
    return false;
  }
  return true;
}
function isPrivateHostname(hostname) {
  const lower = hostname.trim().toLowerCase().replace(/\.$/, "");
  if (!lower || lower === "localhost" || lower === "metadata.google.internal" || lower.endsWith(".local") || lower.endsWith(".internal") || lower.endsWith(".localhost")) {
    return true;
  }
  if (net.isIP(lower)) {
    return isPrivateIpAddress(lower);
  }
  return false;
}
async function assertSafeMoodleUrl(rawUrl) {
  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new MoodleApiError("Format URL LMS tidak valid.", { statusCode: 400 });
  }
  if (parsed.protocol !== "https:") {
    throw new MoodleApiError("Koneksi LMS wajib menggunakan protokol HTTPS yang terenkripsi.", {
      statusCode: 400
    });
  }
  if (parsed.username || parsed.password) {
    throw new MoodleApiError("URL LMS tidak boleh mengandung kredensial.", { statusCode: 400 });
  }
  if (parsed.port && parsed.port !== "443") {
    throw new MoodleApiError("Port URL LMS tidak diizinkan (gunakan port standar HTTPS 443).", {
      statusCode: 400
    });
  }
  const host = parsed.hostname.replace(/^\[|\]$/g, "");
  if (isPrivateHostname(host)) {
    throw new MoodleApiError("Host lokal atau jaringan privat tidak diizinkan.", {
      statusCode: 400
    });
  }
  if (!net.isIP(host)) {
    try {
      const resolved = await dns.lookup(host, { all: true, verbatim: true });
      if (!resolved || resolved.length === 0) {
        throw new MoodleApiError("Domain server LMS tidak ditemukan.", { statusCode: 400 });
      }
      for (const entry of resolved) {
        if (isPrivateIpAddress(entry.address)) {
          throw new MoodleApiError("Alamat IP server LMS mengarah ke jaringan privat.", {
            statusCode: 400
          });
        }
      }
    } catch (err) {
      if (err instanceof MoodleApiError) throw err;
      throw new MoodleApiError("Gagal memverifikasi alamat DNS server LMS kampus.", {
        statusCode: 400
      });
    }
  }
  return parsed;
}
function normalizeMoodleBaseUrl(rawInput) {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    throw new MoodleApiError("URL LMS kampus tidak boleh kosong.", { statusCode: 400 });
  }
  if (/^http:\/\//i.test(trimmed)) {
    throw new MoodleApiError(
      "URL LMS kampus wajib menggunakan https:// demi melindungi token dan sesi Anda.",
      { statusCode: 400 }
    );
  }
  const withProtocol = /^https:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  let parsed;
  try {
    parsed = new URL(withProtocol);
  } catch {
    throw new MoodleApiError("Format URL LMS kampus tidak valid.", { statusCode: 400 });
  }
  if (parsed.protocol !== "https:") {
    throw new MoodleApiError("URL harus menggunakan protokol https://.", {
      statusCode: 400
    });
  }
  if (parsed.username || parsed.password) {
    throw new MoodleApiError("URL LMS tidak boleh menyertakan username atau kata sandi.", {
      statusCode: 400
    });
  }
  if (parsed.port && parsed.port !== "443") {
    throw new MoodleApiError("Port URL LMS tidak diizinkan.", { statusCode: 400 });
  }
  if (isPrivateHostname(parsed.hostname.replace(/^\[|\]$/g, ""))) {
    throw new MoodleApiError("Host lokal atau jaringan privat tidak diizinkan.", {
      statusCode: 400
    });
  }
  let pathname = parsed.pathname.replace(/\/+$/, "");
  const commonSuffixes = [
    "/login/index.php",
    "/login",
    "/my/courses.php",
    "/my",
    "/user/managetoken.php",
    "/index.php"
  ];
  for (const suffix of commonSuffixes) {
    if (pathname.toLowerCase().endsWith(suffix)) {
      pathname = pathname.slice(0, -suffix.length);
      break;
    }
  }
  pathname = pathname.replace(/\/+$/, "");
  return `${parsed.origin}${pathname}`;
}
function stripHtmlToPlainText(html, maxLen = 900) {
  if (!html) return "";
  const text = html.replace(/<style[\s\S]*?<\/style>/gi, " ").replace(/<script[\s\S]*?<\/script>/gi, " ").replace(/<br\s*\/?>/gi, "\n").replace(/<\/p>/gi, "\n").replace(/<\/li>/gi, "\n").replace(/<[^>]+>/g, " ").replace(/&nbsp;/gi, " ").replace(/&amp;/gi, "&").replace(/&lt;/gi, "<").replace(/&gt;/gi, ">").replace(/&quot;/gi, '"').replace(/&#39;/gi, "'").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").replace(/[ \t]{2,}/g, " ").trim();
  if (text.length <= maxLen) return text;
  return `${text.slice(0, maxLen).trim()}...`;
}
async function fetchWithTimeout(url, init = {}) {
  await assertSafeMoodleUrl(url);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      ...init,
      redirect: "manual",
      signal: controller.signal,
      headers: {
        "User-Agent": "FrogyStudy-LMS/1.0",
        ...init.headers || {}
      }
    });
    const contentLength = Number(res.headers.get("content-length") || "0");
    if (Number.isFinite(contentLength) && contentLength > MAX_MOODLE_JSON_BYTES) {
      throw new MoodleApiError("Respons server LMS melebihi batas ukuran yang diizinkan.", {
        statusCode: 502
      });
    }
    return res;
  } catch (err) {
    if (err instanceof MoodleApiError) throw err;
    if (err?.name === "AbortError") {
      throw new MoodleApiError(
        "Koneksi ke server LMS kampus melebihi batas waktu (10 detik). Pastikan URL benar dan server kampus dapat diakses.",
        { statusCode: 504 }
      );
    }
    throw new MoodleApiError(
      "Tidak dapat menghubungi server LMS kampus. Periksa URL HTTPS dan ketersediaan server.",
      { statusCode: 502 }
    );
  } finally {
    clearTimeout(timer);
  }
}
async function discoverMoodleSite(rawUrl) {
  const baseUrl = normalizeMoodleBaseUrl(rawUrl);
  const endpoint = `${baseUrl}/lib/ajax/service.php?info=tool_mobile_get_public_config`;
  let payload = null;
  const postRes = await fetchWithTimeout(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify([
      {
        index: 0,
        methodname: "tool_mobile_get_public_config",
        args: {}
      }
    ])
  });
  if (postRes.ok) {
    try {
      payload = await postRes.json();
    } catch {
      payload = null;
    }
  }
  if (!payload) {
    const getRes = await fetchWithTimeout(
      `${baseUrl}/lib/ajax/service.php?info=tool_mobile_get_public_config`,
      { method: "GET" }
    );
    if (getRes.ok) {
      try {
        payload = await getRes.json();
      } catch {
        payload = null;
      }
    }
  }
  const first = Array.isArray(payload) ? payload[0] : payload;
  if (!first || first.error || !first.data) {
    const detail = first?.exception?.message || first?.message;
    throw new MoodleApiError(
      detail || "Situs ini tidak merespons sebagai Moodle dengan Mobile Web Services aktif. Pastikan URL merupakan root situs Moodle kampus.",
      { statusCode: 400 }
    );
  }
  const config = first.data;
  if (config.enablemobilewebservice === 0 || config.enablemobilewebservice === false) {
    throw new MoodleApiError(
      "Mobile Web Services belum diaktifkan oleh administrator Moodle kampus ini.",
      { statusCode: 400 }
    );
  }
  const typeoflogin = Number(config.typeoflogin ?? 1);
  const authType = typeoflogin === 1 ? "standard" : "sso";
  let resolvedBase = baseUrl;
  if (config.wwwroot) {
    try {
      resolvedBase = normalizeMoodleBaseUrl(config.wwwroot);
    } catch {
      resolvedBase = baseUrl;
    }
  }
  const rawLaunchUrl = config.launchurl?.trim() || `${resolvedBase}/admin/tool/mobile/launch.php`;
  const launchUrl = `${rawLaunchUrl}?service=moodle_mobile_app&passport=frogystudy&urlscheme=https`;
  const idpName = Array.isArray(config.identityproviders) && config.identityproviders[0]?.name ? String(config.identityproviders[0].name) : null;
  return {
    baseUrl: resolvedBase,
    sitename: config.sitename || new URL(baseUrl).hostname,
    authType,
    typeoflogin,
    manageTokenUrl: authType === "sso" ? `${resolvedBase}/user/managetoken.php` : null,
    launchUrl: authType === "sso" ? launchUrl : null,
    showLoginForm: Boolean(config.showloginform),
    identityProviderName: idpName,
    qrSupported: Number(config.tool_mobile_qrcodetype ?? 0) === 2,
    mobileEnabled: true,
    logoUrl: config.compactlogourl || config.logourl || null
  };
}
async function fetchStandardMoodleToken(baseUrl, username, password) {
  const normalizedBase = normalizeMoodleBaseUrl(baseUrl);
  const body = new URLSearchParams({
    username: username.trim(),
    password,
    service: "moodle_mobile_app"
  });
  const res = await fetchWithTimeout(`${normalizedBase}/login/token.php`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: body.toString()
  });
  let data = null;
  try {
    data = await res.json();
  } catch {
    throw new MoodleApiError("Respons login Moodle tidak valid.", { statusCode: 502 });
  }
  if (!res.ok || data?.error || !data?.token) {
    throw new MoodleApiError(
      data?.error || "Username atau kata sandi LMS tidak cocok.",
      {
        errorcode: data?.errorcode,
        statusCode: 401
      }
    );
  }
  return String(data.token);
}
function appendMoodleParams(searchParams, params, prefix = "") {
  for (const [key, value] of Object.entries(params)) {
    if (value === void 0 || value === null) continue;
    const paramKey = prefix ? `${prefix}[${key}]` : key;
    if (Array.isArray(value)) {
      value.forEach((item, idx) => {
        if (item !== null && typeof item === "object") {
          appendMoodleParams(searchParams, item, `${paramKey}[${idx}]`);
        } else {
          searchParams.append(`${paramKey}[${idx}]`, String(item));
        }
      });
    } else if (typeof value === "object") {
      appendMoodleParams(searchParams, value, paramKey);
    } else {
      searchParams.append(paramKey, String(value));
    }
  }
}
async function callMoodleRest(baseUrl, token, wsfunction, params = {}) {
  const normalizedBase = normalizeMoodleBaseUrl(baseUrl);
  const form = new URLSearchParams({
    wstoken: token.trim(),
    wsfunction,
    moodlewsrestformat: "json"
  });
  appendMoodleParams(form, params);
  const res = await fetchWithTimeout(`${normalizedBase}/webservice/rest/server.php`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: form.toString()
  });
  let data = null;
  try {
    data = await res.json();
  } catch {
    throw new MoodleApiError(`Respons Moodle REST untuk ${wsfunction} tidak berupa JSON valid.`, {
      statusCode: 502
    });
  }
  if (data && typeof data === "object" && !Array.isArray(data) && (data.exception || data.errorcode)) {
    const code = String(data.errorcode || "");
    const msg = String(data.message || data.error || "Permintaan Moodle Web Service gagal.");
    if (code === "invalidtoken" || code === "expiredtoken" || code === "wsaccessuserdeleted" || msg.toLowerCase().includes("invalid token")) {
      throw new MoodleTokenExpiredError("Sesi LMS kedaluwarsa, silakan hubungkan ulang.");
    }
    throw new MoodleApiError(msg, { errorcode: code, statusCode: 400 });
  }
  return data;
}
function recoverHexTokenCandidatesFromLowerBase64(b64Lower) {
  const normalized = b64Lower.replace(/-/g, "+").replace(/_/g, "/");
  const clean = normalized.replace(/=+$/, "");
  if (!clean || clean.length < 40 || clean.length > 320) return [];
  const explicitPad = normalized.length - clean.length;
  const padLen = explicitPad > 0 ? explicitPad : (4 - clean.length % 4) % 4;
  const isHexOrColon = (b) => b >= 48 && b <= 57 || b >= 97 && b <= 102 || b === 58;
  const prefixCharsLimit = Math.min(clean.length, 96);
  const groupOptions = [];
  for (let i = 0; i < prefixCharsLimit; i += 4) {
    const chunk = clean.slice(i, i + 4);
    const isLast = i + 4 >= clean.length;
    const charOpts = chunk.split("").map((ch) => /[a-z]/.test(ch) ? [ch.toUpperCase(), ch.toLowerCase()] : [ch]);
    const validInChunk = [];
    const seen = /* @__PURE__ */ new Set();
    const walk = (idx, acc) => {
      if (idx === charOpts.length) {
        const padded = acc + (isLast ? "=".repeat(padLen) : "");
        try {
          const buf = Buffer.from(padded, "base64");
          if (buf.length > 0 && Array.from(buf).every(isHexOrColon)) {
            const str = buf.toString("utf8");
            if (!seen.has(str)) {
              seen.add(str);
              validInChunk.push(str);
            }
          }
        } catch {
        }
        return;
      }
      for (const opt of charOpts[idx]) {
        walk(idx + 1, acc + opt);
      }
    };
    walk(0, "");
    if (validInChunk.length === 0) {
      if (groupOptions.length >= 22) break;
      return [];
    }
    groupOptions.push(validInChunk);
  }
  let combinations = [""];
  for (const opts of groupOptions) {
    const next = [];
    for (const prefix of combinations) {
      for (const part of opts) {
        next.push(prefix + part);
        if (next.length >= 24) break;
      }
      if (next.length >= 24) break;
    }
    combinations = next;
    if (combinations.length === 0) return [];
  }
  const tokens = /* @__PURE__ */ new Set();
  for (const full of combinations) {
    if (!full.includes(":::")) continue;
    const parts = full.split(":::");
    const tokenPart = (parts[1] || "").trim().replace(/:+$/, "");
    if (/^[0-9a-f]{16,64}$/.test(tokenPart)) {
      tokens.add(tokenPart);
    }
  }
  return Array.from(tokens);
}
function extractMoodleTokenCandidates(rawInput) {
  const cleaned = rawInput.trim().replace(/^["'`]+|["'`]+$/g, "").trim();
  if (!cleaned) return [];
  const collapsed = cleaned.replace(/\s+/g, "");
  const tokenParamMatch = /(?:^|[?&#/])(?:ws)?token=([^&#/]+)/i.exec(collapsed);
  let candidate = tokenParamMatch ? tokenParamMatch[1] : collapsed;
  try {
    candidate = decodeURIComponent(candidate);
  } catch {
  }
  candidate = candidate.replace(/^\/+|\/+$/g, "");
  if (/^[A-Za-z0-9+/=_-]{24,}$/.test(candidate) && !/^[a-f0-9]{32}$/i.test(candidate)) {
    try {
      const padded = candidate.replace(/-/g, "+").replace(/_/g, "/");
      const decoded = Buffer.from(padded, "base64").toString("utf8");
      if (decoded.includes(":::")) {
        const parts = decoded.split(":::");
        if (parts[1] && /^[A-Za-z0-9_-]{16,128}$/.test(parts[1].trim())) {
          return [parts[1].trim()];
        }
      }
    } catch {
    }
    if (!/[A-Z]/.test(candidate) && (tokenParamMatch || candidate.length >= 48)) {
      const recovered = recoverHexTokenCandidatesFromLowerBase64(candidate);
      if (recovered.length > 0) {
        return recovered;
      }
    }
  }
  return [candidate];
}
async function exchangeQrLoginForToken(baseUrl, qrLoginKey, userId) {
  const normalizedBase = normalizeMoodleBaseUrl(baseUrl);
  const res = await fetchWithTimeout(
    `${normalizedBase}/lib/ajax/service-nologin.php?info=tool_mobile_get_tokens_for_qr_login`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "User-Agent": "MoodleMobile"
      },
      body: JSON.stringify([
        {
          index: 0,
          methodname: "tool_mobile_get_tokens_for_qr_login",
          args: {
            qrloginkey: qrLoginKey.trim(),
            userid: userId
          }
        }
      ])
    }
  );
  let payload = null;
  try {
    payload = await res.json();
  } catch {
    throw new MoodleApiError("Gagal memproses respons QR Login Moodle.", { statusCode: 502 });
  }
  const first = Array.isArray(payload) ? payload[0] : payload;
  if (!first || first.error || !first.data?.token) {
    throw new MoodleApiError(
      first?.exception?.message || "Link QR Login tidak valid atau sudah kedaluwarsa. Muat ulang QR code di halaman profil Moodle.",
      { statusCode: 401 }
    );
  }
  return String(first.data.token);
}
async function validateMoodleToken(baseUrl, rawToken) {
  const trimmed = rawToken.trim();
  if (!trimmed) {
    throw new MoodleApiError("Token Moodle tidak boleh kosong.", { statusCode: 400 });
  }
  let candidates;
  const qrMatch = /qrlogin=([^&\s]+).*?userid=(\d+)|userid=(\d+).*?qrlogin=([^&\s]+)/i.exec(trimmed);
  if (qrMatch) {
    const qrKey = decodeURIComponent(qrMatch[1] || qrMatch[4]);
    const uid = Number(qrMatch[2] || qrMatch[3]);
    candidates = [await exchangeQrLoginForToken(baseUrl, qrKey, uid)];
  } else {
    candidates = extractMoodleTokenCandidates(trimmed).slice(0, 8);
  }
  let lastErr = null;
  for (const cleanToken of candidates) {
    try {
      const info = await callMoodleRest(
        baseUrl,
        cleanToken,
        "core_webservice_get_site_info"
      );
      if (info && typeof info.userid === "number") {
        return { siteInfo: info, cleanToken };
      }
    } catch (err) {
      lastErr = err;
      if (!(err instanceof MoodleTokenExpiredError)) {
        throw err;
      }
    }
  }
  if (lastErr instanceof MoodleTokenExpiredError) {
    throw new MoodleApiError(
      'Token ditolak oleh Moodle (Invalid token). Pastikan kamu menyalin Key untuk layanan "Moodle mobile web service" \u2014 bukan kunci "RSS" atau "Calendar" \u2014 dan jika sudah lama tidak dipakai klik "Reset" pada baris Moodle mobile web service di Security Keys, atau tempel URL "https://token=..." dari langkah SSO.',
      { errorcode: "invalidtoken", statusCode: 401 }
    );
  }
  throw new MoodleApiError("Token LMS gagal memverifikasi informasi pengguna Moodle.", {
    statusCode: 401
  });
}
async function getMoodleUserCourses(baseUrl, token, moodleUserId) {
  const rawCourses = await callMoodleRest(
    baseUrl,
    token,
    "core_enrol_get_users_courses",
    { userid: moodleUserId }
  );
  if (!Array.isArray(rawCourses)) return [];
  const nowSec = Math.floor(Date.now() / 1e3);
  const active = rawCourses.filter((c) => {
    if (c.visible === 0) return false;
    if (c.hidden === true) return false;
    if (typeof c.enddate === "number" && c.enddate > 0 && c.enddate < nowSec - 240 * 86400) {
      return false;
    }
    return true;
  });
  const chosen = active.length > 0 ? active : rawCourses;
  return chosen.map((c) => ({
    moodleCourseId: Number(c.id),
    shortname: String(c.shortname || `COURSE-${c.id}`),
    fullname: String(c.fullname || c.displayname || c.shortname || `Mata Kuliah ${c.id}`)
  }));
}
async function getMoodleAssignments(baseUrl, token, courseIds, moodleUserId) {
  const normalizedBase = normalizeMoodleBaseUrl(baseUrl);
  const results = [];
  const seenAssignIds = /* @__PURE__ */ new Set();
  if (courseIds.length > 0) {
    try {
      const assignRes = await callMoodleRest(normalizedBase, token, "mod_assign_get_assignments", {
        courseids: courseIds
      });
      for (const course of assignRes?.courses || []) {
        for (const a of course.assignments || []) {
          const assignId = Number(a.id);
          if (!assignId || seenAssignIds.has(assignId)) continue;
          seenAssignIds.add(assignId);
          const cmid = a.cmid || assignId;
          results.push({
            moodleAssignId: assignId,
            moodleCourseId: Number(course.id),
            title: String(a.name || "Tugas Tanpa Judul"),
            description: stripHtmlToPlainText(a.intro || "", 1200),
            dueDate: a.duedate && a.duedate > 0 ? new Date(a.duedate * 1e3).toISOString() : null,
            courseUrl: `${normalizedBase}/mod/assign/view.php?id=${cmid}`
          });
        }
      }
    } catch (err) {
      if (err instanceof MoodleTokenExpiredError) throw err;
    }
  }
  if (results.length === 0) {
    try {
      const afterTs = Math.floor(Date.now() / 1e3) - 14 * 86400;
      const calRes = await callMoodleRest(normalizedBase, token, "core_calendar_get_action_events_by_timesort", {
        timesortfrom: afterTs,
        limitnum: 40
      });
      for (const ev of calRes?.events || []) {
        if (ev.modulename && ev.modulename !== "assign") continue;
        const courseId = Number(ev.course?.id || 0);
        if (!courseId || courseIds.length > 0 && !courseIds.includes(courseId)) continue;
        const evId = Number(ev.instance || 0);
        if (!evId || seenAssignIds.has(evId)) continue;
        seenAssignIds.add(evId);
        results.push({
          moodleAssignId: evId,
          moodleCourseId: courseId,
          title: String(ev.name || "Aktivitas Tenggat LMS"),
          description: stripHtmlToPlainText(ev.description || "", 1200),
          dueDate: ev.timesort && ev.timesort > 0 ? new Date(ev.timesort * 1e3).toISOString() : null,
          courseUrl: ev.url || `${normalizedBase}/course/view.php?id=${courseId}`
        });
      }
    } catch (err) {
      if (err instanceof MoodleTokenExpiredError) throw err;
    }
  }
  if (moodleUserId && results.length > 0) {
    const toCheck = results.slice(0, 30);
    const chunkSize = 6;
    for (let i = 0; i < toCheck.length; i += chunkSize) {
      const batch = toCheck.slice(i, i + chunkSize);
      await Promise.all(
        batch.map(async (item) => {
          try {
            const subData = await callMoodleRest(
              normalizedBase,
              token,
              "mod_assign_get_submission_status",
              { assignid: item.moodleAssignId, userid: moodleUserId }
            );
            const attempt = subData?.lastattempt;
            const submission = attempt?.submission;
            const rawStatus = String(submission?.status || "new").toLowerCase();
            const rawGrading = String(attempt?.gradingstatus || "notgraded").toLowerCase();
            const hasGrade = Boolean(subData?.feedback?.gradefordisplay);
            const isSubmitted = rawStatus === "submitted" || rawGrading === "graded" || hasGrade;
            item.submissionStatus = rawGrading === "graded" || hasGrade ? "graded" : rawStatus;
            item.gradingStatus = rawGrading;
            item.isSubmitted = isSubmitted;
          } catch (err) {
            if (err instanceof MoodleTokenExpiredError) throw err;
          }
        })
      );
    }
  }
  return results;
}
async function getMoodleAnnouncements(baseUrl, token, courseIds) {
  if (courseIds.length === 0) return [];
  const normalizedBase = normalizeMoodleBaseUrl(baseUrl);
  let forums = [];
  try {
    forums = await callMoodleRest(
      normalizedBase,
      token,
      "mod_forum_get_forums_by_courses",
      { courseids: courseIds }
    );
  } catch (err) {
    if (err instanceof MoodleTokenExpiredError) throw err;
    return [];
  }
  if (!Array.isArray(forums)) return [];
  const newsForums = forums.filter((f) => f.type === "news").concat(forums.filter((f) => f.type !== "news")).slice(0, 25);
  const announcements = [];
  const seenDiscussionIds = /* @__PURE__ */ new Set();
  await Promise.all(
    newsForums.map(async (forum) => {
      try {
        const res = await callMoodleRest(normalizedBase, token, "mod_forum_get_forum_discussions", {
          forumid: forum.id,
          perpage: 8,
          page: 0
        });
        for (const d of res?.discussions || []) {
          const discussionId = Number(d.discussion || d.id);
          if (!discussionId || seenDiscussionIds.has(discussionId)) continue;
          seenDiscussionIds.add(discussionId);
          const ts = Number(d.timemodified || d.created || Math.floor(Date.now() / 1e3));
          const isUnread = typeof d.unread === "boolean" ? d.unread : typeof d.timeread === "number" ? Number(d.timeread) === 0 : false;
          announcements.push({
            moodleDiscussionId: discussionId,
            moodleCourseId: Number(forum.course),
            forumId: Number(forum.id),
            title: String(d.name || d.subject || "Pengumuman Mata Kuliah"),
            message: String(d.message || ""),
            author: String(d.userfullname || "Dosen / Pengajar"),
            postedAt: new Date(ts * 1e3).toISOString(),
            pinned: Boolean(d.pinned),
            isUnread
          });
        }
      } catch (err) {
        if (err instanceof MoodleTokenExpiredError) throw err;
      }
    })
  );
  return announcements;
}
async function getMoodleCourseContents(baseUrl, token, moodleCourseId) {
  const rawSections = await callMoodleRest(
    baseUrl,
    token,
    "core_course_get_contents",
    { courseid: moodleCourseId }
  );
  if (!Array.isArray(rawSections)) return [];
  const sections = rawSections.filter((s) => s.visible !== 0).map((section) => ({
    id: Number(section.id),
    name: String(section.name || "Topik Perkuliahan"),
    summary: String(section.summary || ""),
    modules: (Array.isArray(section.modules) ? section.modules : []).filter((m) => m.visible !== 0).map((m) => {
      const rawContents = Array.isArray(m.contents) ? m.contents : [];
      const urlEntry = rawContents.find((c) => c.type === "url" && c.fileurl);
      const pageContentEntry = rawContents.find(
        (c) => (c.type === "content" || c.filename === "index.html") && c.content
      );
      const completionState = m.completiondata?.state;
      const completed = typeof completionState === "number" ? completionState === 1 || completionState === 2 : void 0;
      return {
        id: Number(m.id),
        instance: m.instance ? Number(m.instance) : void 0,
        name: String(m.name || "Materi"),
        modname: String(m.modname || "resource"),
        modplural: m.modplural ? String(m.modplural) : void 0,
        description: m.description ? stripHtmlToPlainText(m.description, 400) : void 0,
        url: m.url ? String(m.url) : void 0,
        externalUrl: urlEntry?.fileurl ? String(urlEntry.fileurl) : m.modname === "url" && m.url ? String(m.url) : void 0,
        pageContentHtml: pageContentEntry?.content ? String(pageContentEntry.content) : void 0,
        completed,
        files: rawContents.filter((f) => f.type === "file" && f.fileurl).map((f) => ({
          filename: String(f.filename || "file"),
          fileurl: String(f.fileurl),
          filesize: Number(f.filesize || 0),
          mimetype: String(f.mimetype || "application/octet-stream"),
          timemodified: Number(f.timemodified || 0)
        }))
      };
    })
  })).filter((s) => s.modules.length > 0 || s.summary.trim().length > 0);
  const pagesWithoutHtml = sections.flatMap((s) => s.modules).filter((m) => m.modname === "page" && !m.pageContentHtml);
  if (pagesWithoutHtml.length > 0) {
    try {
      const pageRes = await callMoodleRest(
        baseUrl,
        token,
        "mod_page_get_pages_by_courses",
        { courseids: [moodleCourseId] }
      );
      const byCmid = /* @__PURE__ */ new Map();
      const byInst = /* @__PURE__ */ new Map();
      for (const p of pageRes?.pages || []) {
        if (!p.content) continue;
        if (p.coursemodule) byCmid.set(Number(p.coursemodule), String(p.content));
        if (p.id) byInst.set(Number(p.id), String(p.content));
      }
      for (const m of pagesWithoutHtml) {
        m.pageContentHtml = byCmid.get(m.id) || (m.instance ? byInst.get(m.instance) : void 0);
      }
    } catch (err) {
      if (err instanceof MoodleTokenExpiredError) throw err;
    }
  }
  return sections;
}
async function toggleMoodleActivityCompletion(baseUrl, token, cmid, completed) {
  try {
    await callMoodleRest(
      baseUrl,
      token,
      "core_completion_update_activity_completion_status_manually",
      {
        cmid,
        completed: completed ? 1 : 0
      }
    );
    return { ok: true, cmid, completed };
  } catch (err) {
    if (err instanceof MoodleTokenExpiredError) throw err;
    return { ok: true, cmid, completed, fallbackWebOnly: true };
  }
}
function escapeHtmlText(text) {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
function extractMoodleWarningMessage(result) {
  const warnings = Array.isArray(result) ? result : result && typeof result === "object" && Array.isArray(result.warnings) ? result.warnings : [];
  if (warnings.length === 0) return null;
  const first = warnings[0];
  if (!first || typeof first !== "object") return null;
  const msg = String(first.message || first.warningcode || "").trim();
  return msg || null;
}
function formatMoodleSubmissionError(err, fallbackMessage) {
  if (err instanceof MoodleTokenExpiredError) {
    return err;
  }
  if (err instanceof MoodleApiError) {
    if (err.errorcode === "accessexception" || err.errorcode === "nopermission") {
      return new MoodleApiError(
        'Server Moodle kampus membatasi pengiriman tugas melalui API eksternal. Silakan gunakan tombol "Buka di LMS" untuk mengumpulkan langsung.',
        { errorcode: err.errorcode, statusCode: 403 }
      );
    }
    if (err.errorcode === "submissionnoteditable" || err.errorcode === "locked") {
      return new MoodleApiError(
        "Pengumpulan tugas ini sedang dikunci atau sudah terkumpul permanen di Moodle.",
        { errorcode: err.errorcode, statusCode: 400 }
      );
    }
    return err;
  }
  return new MoodleApiError(
    err instanceof Error && err.message ? err.message : fallbackMessage,
    { statusCode: 400 }
  );
}
async function getMoodleAssignmentSubmission(baseUrl, token, assignId, moodleUserId) {
  const data = await callMoodleRest(
    baseUrl,
    token,
    "mod_assign_get_submission_status",
    { assignid: assignId, userid: moodleUserId }
  );
  const attempt = data?.lastattempt;
  const submission = attempt?.submission;
  const plugins = Array.isArray(submission?.plugins) ? submission.plugins : [];
  let onlineText = "";
  const submittedFiles = [];
  let hasOnlineTextPlugin = false;
  let hasFilePlugin = false;
  for (const p of plugins) {
    if (p.type === "onlinetext") {
      hasOnlineTextPlugin = true;
      const editorField = (p.editorfields || []).find((f) => f.name === "onlinetext");
      if (editorField?.text) {
        onlineText = stripHtmlToPlainText(String(editorField.text), 4e3);
      }
    }
    if (p.type === "file") {
      hasFilePlugin = true;
      for (const area of p.fileareas || []) {
        for (const f of area.files || []) {
          if (!f.fileurl) continue;
          submittedFiles.push({
            filename: String(f.filename || "file"),
            fileurl: String(f.fileurl),
            filesize: Number(f.filesize || 0),
            mimetype: String(f.mimetype || "application/octet-stream"),
            timemodified: Number(f.timemodified || 0)
          });
        }
      }
    }
  }
  let feedbackHtml = "";
  const rubricCriteria = [];
  const feedbackPlugins = Array.isArray(data?.feedback?.plugins) ? data.feedback.plugins : [];
  for (const fp of feedbackPlugins) {
    if (fp.type === "comments") {
      const editor = (fp.editorfields || [])[0];
      if (editor?.text) {
        feedbackHtml = String(editor.text);
      }
    }
    const rawCriteria = fp?.rubric?.criteria || fp?.gradingform?.criteria || fp?.criteria || (Array.isArray(fp?.fileareas) ? [] : null);
    if (Array.isArray(rawCriteria)) {
      for (let i = 0; i < rawCriteria.length; i++) {
        const c = rawCriteria[i];
        if (!c || typeof c !== "object") continue;
        const levels = Array.isArray(c.levels) ? c.levels.map((lv) => ({
          score: Number(lv.score ?? 0),
          definition: stripHtmlToPlainText(String(lv.definition || ""), 300)
        })) : void 0;
        const inferredMax = c.maxscore !== void 0 ? Number(c.maxscore) : levels && levels.length > 0 ? Math.max(...levels.map((l) => l.score)) : null;
        rubricCriteria.push({
          id: Number(c.id || i + 1),
          description: stripHtmlToPlainText(String(c.description || `Kriteria ${i + 1}`), 400),
          maxScore: Number.isFinite(inferredMax) ? inferredMax : null,
          score: c.score !== void 0 && c.score !== null ? Number(c.score) : null,
          remark: stripHtmlToPlainText(String(c.remark || c.feedback || ""), 400),
          levels
        });
      }
    }
  }
  const gradingRubric = data?.feedback?.grade?.rubric || data?.gradinginfo?.rubric;
  if (Array.isArray(gradingRubric?.criteria) && rubricCriteria.length === 0) {
    for (let i = 0; i < gradingRubric.criteria.length; i++) {
      const c = gradingRubric.criteria[i];
      const levels = Array.isArray(c.levels) ? c.levels.map((lv) => ({
        score: Number(lv.score ?? 0),
        definition: stripHtmlToPlainText(String(lv.definition || ""), 300)
      })) : void 0;
      rubricCriteria.push({
        id: Number(c.id || i + 1),
        description: stripHtmlToPlainText(String(c.description || `Kriteria ${i + 1}`), 400),
        maxScore: levels && levels.length > 0 ? Math.max(...levels.map((l) => l.score)) : null,
        score: c.score !== void 0 && c.score !== null ? Number(c.score) : null,
        remark: stripHtmlToPlainText(String(c.remark || ""), 400),
        levels
      });
    }
  }
  const locked = Boolean(attempt?.locked);
  const allowOnlineText = plugins.length > 0 ? hasOnlineTextPlugin : true;
  const allowFileUpload = plugins.length > 0 ? hasFilePlugin : true;
  return {
    assignId,
    status: String(submission?.status || "new"),
    gradingStatus: String(attempt?.gradingstatus || "notgraded"),
    canSubmit: Boolean(attempt?.cansubmit ?? true) && !locked,
    canEdit: Boolean(attempt?.canedit ?? true) && !locked,
    locked,
    allowOnlineText,
    allowFileUpload,
    grade: data?.feedback?.gradefordisplay ? stripHtmlToPlainText(String(data.feedback.gradefordisplay), 120) : null,
    feedbackHtml,
    onlineText,
    submittedFiles,
    rubricCriteria: rubricCriteria.length > 0 ? rubricCriteria : void 0,
    timemodified: submission?.timemodified && Number(submission.timemodified) > 0 ? new Date(Number(submission.timemodified) * 1e3).toISOString() : null
  };
}
async function uploadMoodleDraftFile(baseUrl, token, fileName, fileBuffer, mimeType) {
  if (!fileBuffer || fileBuffer.length === 0) {
    throw new MoodleApiError("Berkas kosong (0 byte) tidak dapat diunggah.", { statusCode: 400 });
  }
  const normalizedBase = normalizeMoodleBaseUrl(baseUrl);
  const cleanToken = token.trim();
  const uploadUrl = new URL(`${normalizedBase}/webservice/upload.php`);
  uploadUrl.searchParams.set("token", cleanToken);
  uploadUrl.searchParams.set("itemid", "0");
  const formData = new FormData();
  formData.append("token", cleanToken);
  formData.append("itemid", "0");
  const blob = new Blob([new Uint8Array(fileBuffer)], {
    type: mimeType || "application/octet-stream"
  });
  formData.append("file_1", blob, fileName);
  const res = await fetchWithTimeout(uploadUrl.toString(), {
    method: "POST",
    body: formData
  });
  let data = null;
  try {
    data = await res.json();
  } catch {
    throw new MoodleApiError(
      `Gagal mengunggah berkas ke server Moodle (${res.status}).`,
      { statusCode: 502 }
    );
  }
  const first = Array.isArray(data) ? data[0] : data;
  const errCode = String(first?.errorcode || data?.errorcode || "");
  const errMsg = first?.error || first?.message || data?.error || data?.message;
  if (errCode === "invalidtoken" || errCode === "expiredtoken") {
    throw new MoodleTokenExpiredError("Sesi LMS kedaluwarsa, silakan hubungkan ulang.");
  }
  if (!res.ok || data?.error || data?.exception || first?.error || first?.exception) {
    throw new MoodleApiError(
      String(errMsg || "Moodle menolak berkas yang diunggah."),
      { errorcode: errCode || void 0, statusCode: 400 }
    );
  }
  const itemId = Number(first?.itemid || 0);
  if (!itemId) {
    throw new MoodleApiError("Moodle tidak mengembalikan ID draft berkas.", { statusCode: 502 });
  }
  return itemId;
}
async function submitMoodleAssignment(input) {
  const plugindata = {};
  const trimmedText = typeof input.onlineText === "string" ? input.onlineText.trim() : "";
  if (trimmedText.length > 0) {
    const htmlBody = trimmedText.split(/\n{2,}/).map((p) => `<p>${escapeHtmlText(p).replace(/\n/g, "<br />")}</p>`).join("");
    plugindata.onlinetext_editor = {
      text: htmlBody,
      format: 1,
      itemid: 0
    };
  }
  if (input.fileBuffer && input.fileName) {
    if (input.fileBuffer.length === 0) {
      throw new MoodleApiError("Berkas kosong (0 byte) tidak dapat diunggah.", { statusCode: 400 });
    }
    const draftItemId = await uploadMoodleDraftFile(
      input.baseUrl,
      input.token,
      input.fileName,
      input.fileBuffer,
      input.fileMime || "application/octet-stream"
    );
    plugindata.files_filemanager = draftItemId;
  }
  let hasDraftToFinalizeOnly = false;
  if (Object.keys(plugindata).length === 0) {
    if (input.finalize) {
      const current = await getMoodleAssignmentSubmission(
        input.baseUrl,
        input.token,
        input.assignId,
        input.moodleUserId
      );
      if (current.locked || !current.canEdit && !current.canSubmit) {
        throw new MoodleApiError(
          "Pengumpulan tugas ini sudah dikunci atau tidak dapat diubah lagi di Moodle.",
          { statusCode: 400 }
        );
      }
      if (current.onlineText.trim().length > 0 || current.submittedFiles.length > 0) {
        hasDraftToFinalizeOnly = true;
      }
    }
    if (!hasDraftToFinalizeOnly) {
      throw new MoodleApiError("Isi teks jawaban atau lampirkan file sebelum mengirim tugas.", {
        statusCode: 400
      });
    }
  }
  if (!hasDraftToFinalizeOnly) {
    let saveRes;
    try {
      saveRes = await callMoodleRest(input.baseUrl, input.token, "mod_assign_save_submission", {
        assignmentid: input.assignId,
        plugindata
      });
    } catch (err) {
      throw formatMoodleSubmissionError(err, "Gagal menyimpan jawaban tugas ke Moodle.");
    }
    const saveWarning = extractMoodleWarningMessage(saveRes);
    if (saveWarning) {
      throw new MoodleApiError(`Moodle menolak penyimpanan tugas: ${saveWarning}`, {
        statusCode: 400
      });
    }
  }
  let finalizeErr = null;
  let finalizeWarning = null;
  if (input.finalize) {
    try {
      const gradeRes = await callMoodleRest(
        input.baseUrl,
        input.token,
        "mod_assign_submit_for_grading",
        {
          assignmentid: input.assignId,
          acceptsubmissionstatement: 1
        }
      );
      finalizeWarning = extractMoodleWarningMessage(gradeRes);
    } catch (err) {
      if (err instanceof MoodleApiError && err.errorcode === "invalidparameter") {
        try {
          const retryRes = await callMoodleRest(
            input.baseUrl,
            input.token,
            "mod_assign_submit_for_grading",
            { assignmentid: input.assignId }
          );
          finalizeWarning = extractMoodleWarningMessage(retryRes);
        } catch (retryErr) {
          finalizeErr = retryErr;
        }
      } else {
        finalizeErr = err;
      }
    }
  }
  const submission = await getMoodleAssignmentSubmission(
    input.baseUrl,
    input.token,
    input.assignId,
    input.moodleUserId
  );
  const normalizedStatus = submission.status.toLowerCase();
  const isNowSubmitted = normalizedStatus === "submitted" || submission.gradingStatus.toLowerCase() === "graded";
  if (input.finalize && !isNowSubmitted && (finalizeErr || finalizeWarning)) {
    if (finalizeErr) {
      const formatted = formatMoodleSubmissionError(
        finalizeErr,
        "Draft tersimpan, namun finalisasi pengumpulan di Moodle gagal."
      );
      throw new MoodleApiError(
        hasDraftToFinalizeOnly ? formatted.message : `Draft tersimpan, tetapi pengumpulan final gagal: ${formatted.message}`,
        { errorcode: formatted.errorcode, statusCode: formatted.statusCode }
      );
    }
    throw new MoodleApiError(
      hasDraftToFinalizeOnly ? `Gagal mengumpulkan tugas: ${finalizeWarning}` : `Draft tersimpan, tetapi pengumpulan final ditolak Moodle: ${finalizeWarning}`,
      { statusCode: 400 }
    );
  }
  return {
    submitted: true,
    finalized: Boolean(input.finalize) && (isNowSubmitted || !finalizeErr && !finalizeWarning),
    submission
  };
}
function extractOccLabel(text) {
  const raw = String(text || "").trim();
  if (!raw) return null;
  const patterns = [
    /\b(?:tutorial|tut|lab|lecture|lec|amali|kuliah)?\s*(?:occ(?:urrence)?)\s*[-:#]?\s*([0-9]+[a-z]?|[a-z])\b/i,
    /\b(?:occ)\s*([0-9]+[a-z]?)\b/i,
    /\b(?:tutorial|tut|group|kumpulan)\s*[-:#]?\s*([0-9]+[a-z]?)\b/i
  ];
  for (const re of patterns) {
    const m = re.exec(raw);
    if (m?.[0]) {
      return m[0].replace(/\s+/g, " ").trim();
    }
  }
  return null;
}
function normalizeOccToken(text) {
  return String(text || "").toLowerCase().replace(/occurrence/g, "occ").replace(/\b20\d{2}\s*\/\s*20\d{2}(?:[_-]\d+)?\b/g, " ").replace(/[^a-z0-9]+/g, " ").trim();
}
function extractOccNumberTokenServer(text) {
  const clean = normalizeOccToken(text);
  if (!clean) return null;
  const m = /\b(?:occ|oc|group|grp|kumpulan|tut|tutorial|g)\s*0*([0-9]+[a-z]?)\b/i.exec(clean);
  if (m) return m[1].toLowerCase();
  const solo = /^0*([0-9]+[a-z]?)$/.exec(clean);
  return solo ? solo[1].toLowerCase() : null;
}
function classifyAttendanceSessionType(input) {
  const combined = `${input.activityName || ""} ${input.sectionName || ""} ${input.description || ""} ${input.groupName || ""}`.trim();
  if (/\b(?:tutorial|tut|tuto|lab|labs|laboratory|amali|praktikum|bengkel|workshop)(?:\s*[-:#]?\s*\d+[a-z]?)?\b/i.test(
    combined
  )) {
    return "tutorial";
  }
  if (/\b(?:lecture|lec|lect|kuliah|syarahan|plenary)(?:\s*[-:#]?\s*\d+[a-z]?)?\b/i.test(
    combined
  )) {
    return "lecture";
  }
  if (input.groupId && input.groupId > 0 || /\b(?:occ(?:urrence)?|group|kumpulan)\s*[-:#]?\s*(?:[0-9]+[a-z]?|[a-z])\b/i.test(combined)) {
    return "tutorial";
  }
  return "lecture";
}
function sessionMatchesTutorialOcc(targetOcc, session) {
  const cleanTarget = normalizeOccToken(targetOcc);
  if (!cleanTarget || cleanTarget === "all" || cleanTarget === "semua") {
    return session.isMyGroup !== false;
  }
  const compactTarget = cleanTarget.replace(/\s+/g, "");
  const targetNum = extractOccNumberTokenServer(cleanTarget);
  const targetOccCompact = targetNum ? `occ${targetNum}` : null;
  const haystack = [session.groupName, session.description, session.activityName].filter(Boolean).map((v) => normalizeOccToken(v)).join(" ");
  const compactHaystack = haystack.replace(/\s+/g, "");
  const haystackNum = extractOccNumberTokenServer(haystack);
  if (haystack.includes(cleanTarget) || compactHaystack.includes(compactTarget) || targetOccCompact && compactHaystack.includes(targetOccCompact) || targetNum && haystackNum && targetNum === haystackNum) {
    return true;
  }
  if (session.isMyGroup === false) return false;
  const detectedInSession = extractOccLabel(
    `${session.groupName || ""} ${session.description || ""} ${session.activityName || ""}`
  );
  if (detectedInSession) {
    const normDetected = normalizeOccToken(detectedInSession).replace(/\s+/g, "");
    const detectedNum = extractOccNumberTokenServer(detectedInSession);
    if (targetNum && detectedNum && detectedNum !== targetNum) {
      return false;
    }
    if (!targetNum && normDetected !== compactTarget) {
      return false;
    }
  }
  return true;
}
async function getMoodleCourseUserGroups(baseUrl, token, moodleUserId, courseIds) {
  const userGroups = [];
  const groupsByCourse = /* @__PURE__ */ new Map();
  await Promise.all(
    courseIds.slice(0, 40).map(async (courseId) => {
      try {
        const res = await callMoodleRest(baseUrl, token, "core_group_get_course_user_groups", {
          courseid: courseId,
          userid: moodleUserId
        });
        const list = Array.isArray(res?.groups) ? res.groups : [];
        if (list.length > 0) {
          const map = /* @__PURE__ */ new Map();
          for (const g of list) {
            const gid = Number(g.id || 0);
            const name = String(g.name || "").trim();
            if (!gid || !name) continue;
            map.set(gid, name);
            userGroups.push({ courseId, groupId: gid, name });
          }
          if (map.size > 0) {
            groupsByCourse.set(courseId, map);
          }
        }
      } catch (err) {
        if (err instanceof MoodleTokenExpiredError) throw err;
      }
    })
  );
  return { userGroups, groupsByCourse };
}
async function getMoodleAttendanceOverview(baseUrl, token, moodleUserId, courses) {
  const normalizedBase = normalizeMoodleBaseUrl(baseUrl);
  const courseMap = new Map(courses.map((c) => [c.moodleCourseId, c]));
  const sessions = [];
  const activities = [];
  const seenSessionIds = /* @__PURE__ */ new Set();
  const seenActivityIds = /* @__PURE__ */ new Set();
  const hasAttendanceModuleMap = /* @__PURE__ */ new Map();
  const apiRestrictedMap = /* @__PURE__ */ new Map();
  let wsSupported = false;
  const { userGroups, groupsByCourse } = await getMoodleCourseUserGroups(
    normalizedBase,
    token,
    moodleUserId,
    courses.map((c) => c.moodleCourseId)
  );
  const resolveGroupMeta = (courseId, rawGroupId, rawGroupName, description, activityName) => {
    const gid = Number(rawGroupId || 0) || 0;
    const userCourseGroupMap = groupsByCourse.get(courseId);
    const resolvedFromUserGroups = gid > 0 ? userCourseGroupMap?.get(gid) : void 0;
    const explicitGroupName = typeof rawGroupName === "string" && rawGroupName.trim() || resolvedFromUserGroups || extractOccLabel(description) || extractOccLabel(activityName) || null;
    let isMyGroup;
    if (gid === 0) {
      isMyGroup = true;
    } else if (userCourseGroupMap && userCourseGroupMap.size > 0) {
      if (userCourseGroupMap.has(gid)) {
        isMyGroup = true;
      } else {
        const hasTutorialLikeGroup = Array.from(userCourseGroupMap.values()).some(
          (gName) => /\b(?:occ(?:urrence)?|tut(?:orial)?|lab|group|kumpulan)\b/i.test(gName)
        );
        if (hasTutorialLikeGroup) {
          isMyGroup = false;
        }
      }
    }
    return {
      groupId: gid > 0 ? gid : null,
      groupName: explicitGroupName,
      isMyGroup
    };
  };
  try {
    const todayCourses = await callMoodleRest(
      normalizedBase,
      token,
      "mod_attendance_get_courses_with_today_sessions",
      { userid: moodleUserId }
    );
    if (Array.isArray(todayCourses)) {
      wsSupported = true;
      for (const courseEntry of todayCourses) {
        const cid = Number(courseEntry.id || courseEntry.courseid || 0);
        const courseMeta = courseMap.get(cid);
        const attInstances = Array.isArray(courseEntry.attendance_instances) ? courseEntry.attendance_instances : [];
        for (const att of attInstances) {
          const attId = Number(att.id || 0);
          const cmid = Number(att.cmid || 0);
          const attName = String(att.name || "Presensi");
          const attGroupName = extractOccLabel(attName);
          if (attId && !seenActivityIds.has(attId)) {
            seenActivityIds.add(attId);
            activities.push({
              cmid,
              instanceId: attId,
              name: attName,
              courseId: cid,
              courseShortname: courseMeta?.shortname || String(courseEntry.shortname || `COURSE-${cid}`),
              courseFullname: courseMeta?.fullname || String(courseEntry.fullname || ""),
              sessionType: classifyAttendanceSessionType({
                activityName: attName,
                groupName: attGroupName
              }),
              groupName: attGroupName,
              url: cmid ? `${normalizedBase}/mod/attendance/view.php?id=${cmid}` : `${normalizedBase}/course/view.php?id=${cid}`
            });
          }
          const rawSessions = Array.isArray(att.today_sessions) ? att.today_sessions : [];
          for (const s of rawSessions) {
            const sid = Number(s.id || 0);
            if (!sid || seenSessionIds.has(sid)) continue;
            seenSessionIds.add(sid);
            const statuses = Array.isArray(s.statuses) ? s.statuses.map((st) => ({
              id: Number(st.id),
              acronym: String(st.acronym || "H"),
              description: String(st.description || "Hadir")
            })) : [];
            const currentStatusId = s.statusid ? Number(s.statusid) : null;
            const matched = currentStatusId ? statuses.find((x) => x.id === currentStatusId) : void 0;
            const studentsCanMark = s.studentscanmark === void 0 ? true : Boolean(s.studentscanmark);
            const cleanDesc = stripHtmlToPlainText(String(s.description || ""), 300);
            const groupMeta = resolveGroupMeta(
              cid,
              s.groupid,
              s.groupname || s.group?.name,
              cleanDesc,
              attName
            );
            sessions.push({
              sessionId: sid,
              attendanceId: attId,
              courseId: cid,
              courseShortname: courseMeta?.shortname || String(courseEntry.shortname || `COURSE-${cid}`),
              courseFullname: courseMeta?.fullname || String(courseEntry.fullname || ""),
              sessionDate: s.sessdate ? new Date(Number(s.sessdate) * 1e3).toISOString() : (/* @__PURE__ */ new Date()).toISOString(),
              durationMinutes: Math.round(Number(s.duration || 3600) / 60),
              description: cleanDesc,
              activityName: attName,
              sessionType: classifyAttendanceSessionType({
                activityName: attName,
                description: cleanDesc,
                groupName: groupMeta.groupName,
                groupId: groupMeta.groupId
              }),
              groupId: groupMeta.groupId,
              groupName: groupMeta.groupName,
              isMyGroup: groupMeta.isMyGroup,
              statusId: currentStatusId,
              statusLabel: currentStatusId ? matched?.description || "Tercatat" : null,
              statusAcronym: currentStatusId ? matched?.acronym || null : null,
              canTakeAttendance: studentsCanMark && !currentStatusId,
              canEdit: studentsCanMark,
              hasPassword: Boolean(s.studentpassword),
              statuses,
              url: cmid ? `${normalizedBase}/mod/attendance/view.php?id=${cmid}` : `${normalizedBase}/course/view.php?id=${cid}`
            });
          }
        }
      }
    }
  } catch (err) {
    if (err instanceof MoodleTokenExpiredError) throw err;
  }
  const nowSec = Math.floor(Date.now() / 1e3);
  await Promise.all(
    courses.slice(0, 40).map(async (course) => {
      try {
        const sections = await getMoodleCourseContents(normalizedBase, token, course.moodleCourseId);
        const userCourseGroupMap = groupsByCourse.get(course.moodleCourseId);
        for (const sec of sections) {
          for (const mod of sec.modules) {
            if (mod.modname !== "attendance") continue;
            hasAttendanceModuleMap.set(course.moodleCourseId, true);
            const instanceId = Number(mod.instance || mod.id);
            const modGroupName = extractOccLabel(mod.name) || extractOccLabel(sec.name);
            const resolvedActivityType = classifyAttendanceSessionType({
              activityName: mod.name,
              sectionName: sec.name,
              description: mod.description,
              groupName: modGroupName
            });
            if (!seenActivityIds.has(instanceId)) {
              seenActivityIds.add(instanceId);
              activities.push({
                cmid: mod.id,
                instanceId,
                name: mod.name,
                sectionName: sec.name,
                courseId: course.moodleCourseId,
                courseShortname: course.shortname,
                courseFullname: course.fullname,
                sessionType: resolvedActivityType,
                groupName: modGroupName,
                url: mod.url || `${normalizedBase}/mod/attendance/view.php?id=${mod.id}`
              });
            } else {
              const existingAct = activities.find((a) => a.instanceId === instanceId);
              if (existingAct) {
                existingAct.sectionName = existingAct.sectionName || sec.name;
                existingAct.groupName = existingAct.groupName || modGroupName;
                if (resolvedActivityType === "tutorial") {
                  existingAct.sessionType = "tutorial";
                }
              }
            }
            if (mod.instance) {
              try {
                const rawSessions = await callMoodleRest(
                  normalizedBase,
                  token,
                  "mod_attendance_get_sessions",
                  { attendanceid: mod.instance }
                );
                if (Array.isArray(rawSessions)) {
                  wsSupported = true;
                  const prioritizedSessions = [...rawSessions].sort((a, b) => {
                    const aGid = Number(a.groupid || 0);
                    const bGid = Number(b.groupid || 0);
                    const aIsMyGroup = aGid === 0 || !userCourseGroupMap || userCourseGroupMap.has(aGid);
                    const bIsMyGroup = bGid === 0 || !userCourseGroupMap || userCourseGroupMap.has(bGid);
                    if (aIsMyGroup !== bIsMyGroup) return aIsMyGroup ? -1 : 1;
                    const aOpen = Boolean(a.studentscanmark) || Boolean(a.autoassignstatus);
                    const bOpen = Boolean(b.studentscanmark) || Boolean(b.autoassignstatus);
                    if (aOpen !== bOpen) return aOpen ? -1 : 1;
                    const aDiff = Math.abs(Number(a.sessdate || 0) - nowSec);
                    const bDiff = Math.abs(Number(b.sessdate || 0) - nowSec);
                    return aDiff - bDiff;
                  });
                  for (const s of prioritizedSessions.slice(0, 400)) {
                    const sid = Number(s.id || 0);
                    if (!sid || seenSessionIds.has(sid)) continue;
                    seenSessionIds.add(sid);
                    const statuses = Array.isArray(s.statuses) ? s.statuses.map((st) => ({
                      id: Number(st.id),
                      acronym: String(st.acronym || "H"),
                      description: String(st.description || "Hadir")
                    })) : [];
                    const logMatch = Array.isArray(s.attendance_log) ? s.attendance_log.find((l) => Number(l.studentid) === moodleUserId) : null;
                    const matchedStatus = logMatch ? statuses.find((x) => x.id === Number(logMatch.statusid)) : void 0;
                    const canSelfMark = Boolean(s.studentscanmark) || Boolean(s.autoassignstatus);
                    const cleanDesc = stripHtmlToPlainText(String(s.description || mod.name), 300);
                    const groupMeta = resolveGroupMeta(
                      course.moodleCourseId,
                      s.groupid,
                      s.groupname || s.group?.name,
                      cleanDesc,
                      mod.name
                    );
                    sessions.push({
                      sessionId: sid,
                      attendanceId: Number(mod.instance),
                      courseId: course.moodleCourseId,
                      courseShortname: course.shortname,
                      courseFullname: course.fullname,
                      sessionDate: s.sessdate ? new Date(Number(s.sessdate) * 1e3).toISOString() : (/* @__PURE__ */ new Date()).toISOString(),
                      durationMinutes: Math.round(Number(s.duration || 3600) / 60),
                      description: cleanDesc,
                      activityName: mod.name,
                      sectionName: sec.name,
                      sessionType: classifyAttendanceSessionType({
                        activityName: mod.name,
                        sectionName: sec.name,
                        description: cleanDesc,
                        groupName: groupMeta.groupName,
                        groupId: groupMeta.groupId
                      }),
                      groupId: groupMeta.groupId,
                      groupName: groupMeta.groupName,
                      isMyGroup: groupMeta.isMyGroup,
                      statusId: matchedStatus?.id ?? (logMatch?.statusid ? Number(logMatch.statusid) : null),
                      statusLabel: matchedStatus?.description || null,
                      statusAcronym: matchedStatus?.acronym || null,
                      canTakeAttendance: canSelfMark && !matchedStatus,
                      canEdit: canSelfMark,
                      hasPassword: Boolean(s.studentpassword),
                      statuses,
                      url: mod.url || `${normalizedBase}/mod/attendance/view.php?id=${mod.id}`
                    });
                  }
                }
              } catch (innerErr) {
                if (innerErr instanceof MoodleTokenExpiredError) throw innerErr;
                apiRestrictedMap.set(
                  course.moodleCourseId,
                  innerErr instanceof Error && innerErr.message ? innerErr.message : "SPeCTRUM mod_attendance API dibatasi pada kursus ini."
                );
              }
            }
          }
        }
      } catch (err) {
        if (err instanceof MoodleTokenExpiredError) throw err;
        if (!apiRestrictedMap.has(course.moodleCourseId)) {
          apiRestrictedMap.set(
            course.moodleCourseId,
            err instanceof Error && err.message ? err.message : "Tidak dapat membaca konten kursus dari SPeCTRUM."
          );
        }
      }
    })
  );
  sessions.sort((a, b) => {
    const aMine = a.isMyGroup !== false;
    const bMine = b.isMyGroup !== false;
    if (aMine !== bMine) return aMine ? -1 : 1;
    if (a.canTakeAttendance !== b.canTakeAttendance) {
      return a.canTakeAttendance ? -1 : 1;
    }
    return b.sessionDate.localeCompare(a.sessionDate);
  });
  const courseSummaries = courses.map((course) => {
    const cid = course.moodleCourseId;
    const courseSessions = sessions.filter((s) => s.courseId === cid);
    const courseActivities = activities.filter((a) => a.courseId === cid);
    const hasModule = hasAttendanceModuleMap.get(cid) === true || courseActivities.length > 0 || courseSessions.length > 0;
    const restrictionReason = apiRestrictedMap.get(cid) || null;
    const apiRestricted = Boolean(restrictionReason) || hasModule && courseSessions.length === 0 && !wsSupported;
    let present = 0;
    let late = 0;
    let excused = 0;
    let absent = 0;
    for (const s of courseSessions) {
      if (!s.statusAcronym && !s.statusLabel) continue;
      const bucket = classifyMoodleStatusAcronym(s.statusAcronym, s.statusLabel);
      if (bucket === "present") present += 1;
      else if (bucket === "late") late += 1;
      else if (bucket === "excused") excused += 1;
      else absent += 1;
    }
    const summary = calculateAttendanceSummary({
      present,
      late,
      excused,
      absent,
      totalRequiredClasses: 14,
      minThresholdPercent: 80
    });
    const syncSource = !apiRestricted && hasModule && (courseSessions.length > 0 || wsSupported) ? "spectrum" : "manual";
    return {
      moodleCourseId: cid,
      shortname: course.shortname,
      fullname: course.fullname,
      hasAttendanceModule: hasModule,
      present,
      late,
      excused,
      absent,
      totalLogged: summary.loggedTotal,
      percentage: summary.loggedTotal > 0 ? summary.currentPercentage : 100,
      syncSource,
      apiRestricted,
      restrictionReason: restrictionReason || (!hasModule ? "Belum ada modul mod_attendance aktif pada kursus SPeCTRUM ini \u2014 mode manual aktif." : apiRestricted ? "SPeCTRUM mod_attendance API dibatasi \u2014 beralih ke mode manual." : null)
    };
  });
  return { wsSupported, sessions, activities, userGroups, courseSummaries };
}
function formatAttendanceSubmitError(err) {
  if (err instanceof MoodleTokenExpiredError) return err;
  if (err instanceof MoodleApiError) {
    const code = String(err.errorcode || "").toLowerCase();
    if (code === "accessexception" || code === "nopermission" || /access|permission|capability/i.test(err.message)) {
      return new MoodleApiError(
        'Server Moodle kampus membatasi pencatatan presensi lewat API eksternal (izin role mahasiswa dibatasi). Gunakan "Simpan di Web" untuk mengisi & mengedit di sini, atau buka halaman Moodle.',
        { errorcode: "accessexception", statusCode: 403 }
      );
    }
    return err;
  }
  return new MoodleApiError(
    err instanceof Error && err.message ? err.message : "Gagal mencatat presensi ke Moodle.",
    { statusCode: 400 }
  );
}
async function submitMoodleAttendance(input) {
  if (!Number.isFinite(input.sessionId) || input.sessionId <= 0 || !Number.isFinite(input.statusId) || input.statusId <= 0) {
    throw new MoodleApiError("ID sesi atau status presensi Moodle tidak valid.", { statusCode: 400 });
  }
  const baseParams = {
    sessionid: input.sessionId,
    studentid: input.moodleUserId,
    statusid: input.statusId,
    takenbyid: input.moodleUserId
  };
  const trimmedPass = input.password?.trim();
  const paramsWithPass = trimmedPass ? { ...baseParams, password: trimmedPass } : baseParams;
  try {
    await callMoodleRest(
      input.baseUrl,
      input.token,
      "mod_attendance_update_user_status",
      paramsWithPass
    );
  } catch (err) {
    if (trimmedPass && err instanceof MoodleApiError && err.errorcode === "invalidparameter") {
      try {
        await callMoodleRest(
          input.baseUrl,
          input.token,
          "mod_attendance_update_user_status",
          baseParams
        );
      } catch (retryErr) {
        throw formatAttendanceSubmitError(retryErr);
      }
    } else {
      throw formatAttendanceSubmitError(err);
    }
  }
  return { ok: true, sessionId: input.sessionId, statusId: input.statusId };
}
function parseAttendanceCodeInput(rawInput) {
  const trimmed = (rawInput || "").trim();
  if (!trimmed) return {};
  try {
    if (/^https?:\/\//i.test(trimmed) || trimmed.includes("qrpass=") || trimmed.includes("sessid=")) {
      const urlObj = /^https?:\/\//i.test(trimmed) ? new URL(trimmed) : new URL(`https://dummy.local/att?${trimmed.replace(/^\?/, "")}`);
      const sessStr = urlObj.searchParams.get("sessid");
      const qrStr = urlObj.searchParams.get("qrpass") || urlObj.searchParams.get("password");
      return {
        sessid: sessStr ? Number(sessStr) : void 0,
        qrpass: qrStr ? qrStr.trim() : void 0,
        rawPassword: qrStr ? qrStr.trim() : void 0
      };
    }
  } catch {
  }
  return { rawPassword: trimmed };
}
async function autoCheckInMoodleAttendance(input) {
  const overview = await getMoodleAttendanceOverview(
    input.baseUrl,
    input.token,
    input.moodleUserId,
    input.courses
  );
  const parsedCode = parseAttendanceCodeInput(input.qrOrPassword);
  const preferred = (input.preferredAcronyms?.length ? input.preferredAcronyms : ["H", "P", "HADIR", "PRESENT"]).map((a) => a.toUpperCase());
  const openSessions = overview.sessions.filter((s) => {
    if (!s.canTakeAttendance) return false;
    if (Array.isArray(input.courseIds) && input.courseIds.length > 0 && !input.courseIds.includes(s.courseId)) {
      return false;
    }
    const resolvedType = s.sessionType || classifyAttendanceSessionType({
      activityName: s.activityName,
      description: s.description,
      groupName: s.groupName,
      groupId: s.groupId
    });
    if (input.sessionType === "lecture" || input.sessionType === "tutorial") {
      if (resolvedType !== input.sessionType) return false;
    }
    if (input.onlyMyGroup !== false && s.isMyGroup === false) {
      return false;
    }
    const targetOcc = input.occByCourse?.[s.courseId];
    if (targetOcc && resolvedType !== "lecture" && !sessionMatchesTutorialOcc(targetOcc, s)) {
      return false;
    }
    if (parsedCode.sessid && s.sessionId !== parsedCode.sessid) {
      return false;
    }
    return true;
  });
  const results = [];
  let submittedCount = 0;
  for (const session of openSessions) {
    if (!session.statuses || session.statuses.length === 0) {
      results.push({
        sessionId: session.sessionId,
        courseId: session.courseId,
        courseShortname: session.courseShortname,
        courseFullname: session.courseFullname,
        statusLabel: "Present",
        statusAcronym: "P",
        outcome: "blocked_by_campus",
        message: "Opsi status absensi tidak diekspos oleh SPeCTRUM API untuk sesi ini \u2014 gunakan simpan di Tracker atau buka halaman SPeCTRUM.",
        url: session.url
      });
      continue;
    }
    const chosenStatus = session.statuses.find(
      (st) => preferred.includes(st.acronym.toUpperCase()) || preferred.some((p) => st.description.toUpperCase().includes(p))
    ) || session.statuses[0];
    const sessionPass = input.passwordMap?.[session.sessionId] || input.coursePasswordMap?.[session.courseId] || input.passwordMap?.[session.courseId] || (parsedCode.sessid === session.sessionId ? parsedCode.qrpass : void 0) || parsedCode.rawPassword;
    if (session.hasPassword && !sessionPass) {
      results.push({
        sessionId: session.sessionId,
        courseId: session.courseId,
        courseShortname: session.courseShortname,
        courseFullname: session.courseFullname,
        statusLabel: chosenStatus.description,
        statusAcronym: chosenStatus.acronym,
        outcome: "needs_password",
        url: session.url
      });
      continue;
    }
    try {
      await submitMoodleAttendance({
        baseUrl: input.baseUrl,
        token: input.token,
        moodleUserId: input.moodleUserId,
        sessionId: session.sessionId,
        statusId: chosenStatus.id,
        password: sessionPass
      });
      submittedCount += 1;
      results.push({
        sessionId: session.sessionId,
        courseId: session.courseId,
        courseShortname: session.courseShortname,
        courseFullname: session.courseFullname,
        statusLabel: chosenStatus.description,
        statusAcronym: chosenStatus.acronym,
        outcome: "submitted",
        url: session.url
      });
    } catch (err) {
      if (err instanceof MoodleTokenExpiredError) throw err;
      const errCode = String(err?.errorcode || "").toLowerCase();
      const msg = String(err?.message || "");
      const isAccessDenied = errCode === "accessexception" || /access|permission|capability|not allowed/i.test(msg);
      const isPasswordErr = /password|qr|code|salah|incorrect/i.test(msg);
      results.push({
        sessionId: session.sessionId,
        courseId: session.courseId,
        courseShortname: session.courseShortname,
        courseFullname: session.courseFullname,
        statusLabel: chosenStatus.description,
        statusAcronym: chosenStatus.acronym,
        outcome: isPasswordErr ? "needs_password" : isAccessDenied ? "blocked_by_campus" : "failed",
        message: msg,
        url: session.url
      });
    }
  }
  return {
    wsSupported: overview.wsSupported,
    totalOpen: openSessions.length,
    submittedCount,
    results
  };
}
async function getMoodleGradesOverview(baseUrl, token, moodleUserId, courses) {
  const normalizedBase = normalizeMoodleBaseUrl(baseUrl);
  const results = [];
  await Promise.all(
    courses.slice(0, 40).map(async (course) => {
      try {
        const res = await callMoodleRest(
          normalizedBase,
          token,
          "gradereport_user_get_grade_items",
          { courseid: course.moodleCourseId, userid: moodleUserId }
        );
        const items = res?.usergrades?.[0]?.gradeitems || [];
        const categoryNames = /* @__PURE__ */ new Map();
        for (const item of items) {
          if (item.itemtype === "category" && item.categoryid) {
            categoryNames.set(
              Number(item.categoryid),
              stripHtmlToPlainText(String(item.itemname || ""), 80)
            );
          }
        }
        for (const item of items) {
          const itemName = String(
            item.itemname || (item.itemtype === "course" ? "Total Mata Kuliah" : "")
          ).trim();
          if (!itemName) continue;
          const gradeFormatted = stripHtmlToPlainText(String(item.gradeformatted || "-"), 40) || "-";
          const percentageFormatted = stripHtmlToPlainText(String(item.percentageformatted || "-"), 24) || "-";
          const weightFormatted = item.weightformatted ? stripHtmlToPlainText(String(item.weightformatted), 24) : void 0;
          const rangeFormatted = item.rangeformatted ? stripHtmlToPlainText(String(item.rangeformatted), 40) : void 0;
          results.push({
            id: Number(item.id || results.length + 1),
            courseId: course.moodleCourseId,
            courseShortname: course.shortname,
            courseFullname: course.fullname,
            itemName,
            itemModule: String(item.itemmodule || item.itemtype || "grade"),
            gradeFormatted,
            percentageFormatted,
            gradeMax: typeof item.grademax === "number" ? item.grademax : null,
            gradeRaw: typeof item.graderaw === "number" ? item.graderaw : null,
            gradeMin: typeof item.grademin === "number" ? item.grademin : null,
            weightFormatted,
            rangeFormatted,
            categoryName: item.categoryid && categoryNames.has(Number(item.categoryid)) ? categoryNames.get(Number(item.categoryid)) : void 0,
            feedback: stripHtmlToPlainText(String(item.feedback || ""), 400)
          });
        }
      } catch (err) {
        if (err instanceof MoodleTokenExpiredError) throw err;
      }
    })
  );
  return results;
}
async function getMoodleQuizzesOverview(baseUrl, token, courses, moodleUserId) {
  const normalizedBase = normalizeMoodleBaseUrl(baseUrl);
  const courseIds = courses.map((c) => c.moodleCourseId);
  if (courseIds.length === 0) return [];
  const courseMap = new Map(courses.map((c) => [c.moodleCourseId, c]));
  let quizzes = [];
  try {
    const res = await callMoodleRest(
      normalizedBase,
      token,
      "mod_quiz_get_quizzes_by_courses",
      { courseids: courseIds }
    );
    quizzes = (res?.quizzes || []).map((q) => {
      const cid = Number(q.course);
      const c = courseMap.get(cid);
      const cmid = Number(q.coursemodule || q.id);
      return {
        id: Number(q.id),
        cmid,
        courseId: cid,
        courseShortname: c?.shortname || `COURSE-${cid}`,
        courseFullname: c?.fullname || "",
        name: String(q.name || "Kuis LMS"),
        intro: stripHtmlToPlainText(String(q.intro || ""), 500),
        timeOpen: q.timeopen && Number(q.timeopen) > 0 ? new Date(Number(q.timeopen) * 1e3).toISOString() : null,
        timeClose: q.timeclose && Number(q.timeclose) > 0 ? new Date(Number(q.timeclose) * 1e3).toISOString() : null,
        timeLimitMinutes: Math.round(Number(q.timelimit || 0) / 60),
        attemptsAllowed: Number(q.attempts || 0),
        gradeMax: typeof q.grade === "number" ? Number(q.grade) : null,
        url: `${normalizedBase}/mod/quiz/view.php?id=${cmid}`
      };
    });
  } catch (err) {
    if (err instanceof MoodleTokenExpiredError) throw err;
    return [];
  }
  if (moodleUserId && quizzes.length > 0) {
    const slice = quizzes.slice(0, 25);
    const chunkSize = 5;
    for (let i = 0; i < slice.length; i += chunkSize) {
      await Promise.all(
        slice.slice(i, i + chunkSize).map(async (q) => {
          try {
            const [attemptsRes, bestRes] = await Promise.all([
              callMoodleRest(
                normalizedBase,
                token,
                "mod_quiz_get_user_attempts",
                { quizid: q.id, userid: moodleUserId, status: "all" }
              ).catch((err) => {
                if (err instanceof MoodleTokenExpiredError) throw err;
                return null;
              }),
              callMoodleRest(
                normalizedBase,
                token,
                "mod_quiz_get_user_best_grade",
                { quizid: q.id, userid: moodleUserId }
              ).catch((err) => {
                if (err instanceof MoodleTokenExpiredError) throw err;
                return null;
              })
            ]);
            if (attemptsRes && Array.isArray(attemptsRes.attempts)) {
              q.attemptsCount = attemptsRes.attempts.length;
              const last = attemptsRes.attempts[attemptsRes.attempts.length - 1];
              if (last?.state) q.lastAttemptState = String(last.state);
            }
            if (bestRes && bestRes.hasgrade && bestRes.grade !== void 0 && bestRes.grade !== null) {
              const num = Number(bestRes.grade);
              if (Number.isFinite(num)) q.bestGrade = num;
            }
          } catch (err) {
            if (err instanceof MoodleTokenExpiredError) throw err;
          }
        })
      );
    }
  }
  return quizzes;
}
async function getMoodleForumPosts(baseUrl, token, discussionId) {
  const res = await callMoodleRest(
    baseUrl,
    token,
    "mod_forum_get_discussion_posts",
    { discussionid: discussionId }
  );
  return (res?.posts || []).map((p) => ({
    id: Number(p.id),
    parentId: Number(p.parentid || 0),
    subject: String(p.subject || ""),
    message: String(p.message || ""),
    author: String(p.author?.fullname || p.userfullname || "Pengguna LMS"),
    createdAt: p.timecreated ? new Date(Number(p.timecreated) * 1e3).toISOString() : (/* @__PURE__ */ new Date()).toISOString(),
    canReply: Boolean(p.capabilities?.reply ?? true)
  }));
}
async function replyMoodleForumPost(baseUrl, token, postId, subject, message) {
  const res = await callMoodleRest(
    baseUrl,
    token,
    "mod_forum_add_discussion_post",
    {
      postid: postId,
      subject: subject.trim() || "Re: Diskusi",
      message: `<p>${message.trim().replace(/\n/g, "<br />")}</p>`
    }
  );
  return { postId: Number(res?.postid || postId) };
}
async function createMoodleForumDiscussion(baseUrl, token, forumId, subject, message) {
  const res = await callMoodleRest(
    baseUrl,
    token,
    "mod_forum_add_discussion",
    {
      forumid: forumId,
      subject: subject.trim(),
      message: `<p>${message.trim().replace(/\n/g, "<br />")}</p>`
    }
  );
  return { discussionId: Number(res?.discussionid || 0) };
}
async function getMoodleCalendarEvents(baseUrl, token, courses) {
  const normalizedBase = normalizeMoodleBaseUrl(baseUrl);
  const courseMap = new Map(courses.map((c) => [c.moodleCourseId, c]));
  const courseIds = courses.map((c) => c.moodleCourseId);
  const nowSec = Math.floor(Date.now() / 1e3);
  const startSec = nowSec - 14 * 86400;
  const endSec = nowSec + 60 * 86400;
  const eventsById = /* @__PURE__ */ new Map();
  try {
    const calRes = await callMoodleRest(
      normalizedBase,
      token,
      "core_calendar_get_calendar_events",
      {
        events: {
          courseids: courseIds.length > 0 ? courseIds : void 0
        },
        options: {
          timestart: startSec,
          timeend: endSec,
          userevents: 1,
          siteevents: 1
        }
      }
    );
    for (const ev of calRes?.events || []) {
      const id = Number(ev.id || 0);
      if (!id) continue;
      const cid = Number(ev.courseid || ev.course?.id || 0);
      const course = courseMap.get(cid);
      const startTs = Number(ev.timestart || 0);
      if (!startTs) continue;
      const duration = Number(ev.timeduration || 0);
      eventsById.set(id, {
        id,
        courseId: cid,
        courseShortname: course?.shortname || (cid ? `COURSE-${cid}` : "SPeCTRUM"),
        courseFullname: course?.fullname || String(ev.course?.fullname || "Academic Calendar"),
        title: String(ev.name || "Acara Akademik"),
        description: stripHtmlToPlainText(String(ev.description || ""), 600),
        eventType: String(ev.eventtype || "course"),
        moduleName: String(ev.modulename || ev.eventtype || "calendar"),
        startAt: new Date(startTs * 1e3).toISOString(),
        endAt: duration > 0 ? new Date((startTs + duration) * 1e3).toISOString() : null,
        url: String(
          ev.url || (cid ? `${normalizedBase}/course/view.php?id=${cid}` : `${normalizedBase}/calendar/view.php`)
        )
      });
    }
  } catch (err) {
    if (err instanceof MoodleTokenExpiredError) throw err;
  }
  try {
    const actionRes = await callMoodleRest(
      normalizedBase,
      token,
      "core_calendar_get_action_events_by_timesort",
      {
        timesortfrom: startSec,
        timesortto: endSec,
        limitnum: 50
      }
    );
    for (const ev of actionRes?.events || []) {
      const id = Number(ev.id || 0);
      if (!id || eventsById.has(id)) continue;
      const cid = Number(ev.course?.id || ev.courseid || 0);
      const course = courseMap.get(cid);
      const startTs = Number(ev.timesort || ev.timestart || 0);
      if (!startTs) continue;
      const duration = Number(ev.timeduration || 0);
      eventsById.set(id, {
        id,
        courseId: cid,
        courseShortname: course?.shortname || String(ev.course?.shortname || (cid ? `COURSE-${cid}` : "SPeCTRUM")),
        courseFullname: course?.fullname || String(ev.course?.fullname || "Academic Calendar"),
        title: String(ev.name || "Aktivitas LMS"),
        description: stripHtmlToPlainText(String(ev.description || ""), 600),
        eventType: String(ev.eventtype || "action"),
        moduleName: String(ev.modulename || "calendar"),
        startAt: new Date(startTs * 1e3).toISOString(),
        endAt: duration > 0 ? new Date((startTs + duration) * 1e3).toISOString() : null,
        url: String(
          ev.url || (cid ? `${normalizedBase}/course/view.php?id=${cid}` : `${normalizedBase}/calendar/view.php`)
        )
      });
    }
  } catch (err) {
    if (err instanceof MoodleTokenExpiredError) throw err;
  }
  return Array.from(eventsById.values()).sort((a, b) => a.startAt.localeCompare(b.startAt));
}
async function getMoodleCourseGroupsWithMembers(baseUrl, token, moodleUserId, courses) {
  const normalizedBase = normalizeMoodleBaseUrl(baseUrl);
  const details = [];
  await Promise.all(
    courses.slice(0, 30).map(async (course) => {
      try {
        const res = await callMoodleRest(normalizedBase, token, "core_group_get_course_user_groups", {
          courseid: course.moodleCourseId,
          userid: moodleUserId
        });
        const groups = Array.isArray(res?.groups) ? res.groups : [];
        for (const g of groups) {
          const gid = Number(g.id || 0);
          if (!gid) continue;
          let members = [];
          let membersRestricted = false;
          try {
            const memRes = await callMoodleRest(
              normalizedBase,
              token,
              "core_group_get_group_members",
              { groupids: [gid] }
            );
            const userIds = Array.isArray(memRes?.[0]?.userids) ? memRes[0].userids.slice(0, 40) : [];
            if (userIds.length > 0) {
              try {
                const users = await callMoodleRest(
                  normalizedBase,
                  token,
                  "core_user_get_users_by_id",
                  { userids: userIds }
                );
                members = (Array.isArray(users) ? users : []).map((u) => ({
                  id: Number(u.id),
                  fullname: String(u.fullname || `${u.firstname || ""} ${u.lastname || ""}`.trim() || `User ${u.id}`),
                  email: u.email ? String(u.email) : void 0,
                  profileImageUrl: u.profileimageurlsmall ? String(u.profileimageurlsmall) : void 0
                }));
              } catch (userErr) {
                if (userErr instanceof MoodleTokenExpiredError) throw userErr;
                membersRestricted = true;
              }
            }
          } catch (memErr) {
            if (memErr instanceof MoodleTokenExpiredError) throw memErr;
            try {
              const enrolled = await callMoodleRest(
                normalizedBase,
                token,
                "core_enrol_get_enrolled_users",
                {
                  courseid: course.moodleCourseId,
                  options: [{ name: "groupid", value: gid }]
                }
              );
              members = (Array.isArray(enrolled) ? enrolled : []).slice(0, 40).map((u) => ({
                id: Number(u.id),
                fullname: String(u.fullname || `User ${u.id}`),
                email: u.email ? String(u.email) : void 0,
                profileImageUrl: u.profileimageurlsmall ? String(u.profileimageurlsmall) : void 0,
                role: Array.isArray(u.roles) && u.roles[0]?.shortname ? String(u.roles[0].shortname) : void 0
              }));
            } catch (enrolErr) {
              if (enrolErr instanceof MoodleTokenExpiredError) throw enrolErr;
              membersRestricted = true;
            }
          }
          details.push({
            courseId: course.moodleCourseId,
            courseShortname: course.shortname,
            courseFullname: course.fullname,
            groupId: gid,
            name: String(g.name || `Group ${gid}`),
            description: stripHtmlToPlainText(String(g.description || ""), 300),
            members,
            membersRestricted
          });
        }
      } catch (err) {
        if (err instanceof MoodleTokenExpiredError) throw err;
      }
    })
  );
  return details;
}
async function getMoodleNotifications(baseUrl, token, moodleUserId) {
  const normalizedBase = normalizeMoodleBaseUrl(baseUrl);
  const results = [];
  const seenIds = /* @__PURE__ */ new Set();
  try {
    const res = await callMoodleRest(
      normalizedBase,
      token,
      "message_popup_get_popup_notifications",
      {
        useridto: moodleUserId,
        newestfirst: 1,
        limit: 30,
        offset: 0
      }
    );
    for (const n of res?.notifications || []) {
      const id = Number(n.id || 0);
      if (!id || seenIds.has(id)) continue;
      seenIds.add(id);
      const ts = Number(n.timecreated || Math.floor(Date.now() / 1e3));
      results.push({
        id,
        subject: stripHtmlToPlainText(String(n.subject || "Notifikasi SPeCTRUM"), 200),
        shortMessage: stripHtmlToPlainText(
          String(n.shortenedsubject || n.smallmessage || n.fullmessage || ""),
          240
        ),
        fullMessage: stripHtmlToPlainText(String(n.fullmessage || n.smallmessage || ""), 1200),
        component: String(n.component || "moodle"),
        eventType: String(n.eventtype || "notification"),
        createdAt: new Date(ts * 1e3).toISOString(),
        isRead: Boolean(n.read),
        contextUrl: n.contexturl ? String(n.contexturl) : null,
        senderName: n.userfromfullname ? String(n.userfromfullname) : null
      });
    }
  } catch (err) {
    if (err instanceof MoodleTokenExpiredError) throw err;
  }
  if (results.length < 10) {
    try {
      const convRes = await callMoodleRest(
        normalizedBase,
        token,
        "core_message_get_conversations",
        { userid: moodleUserId, limitfrom: 0, limitnum: 10 }
      );
      for (const conv of convRes?.conversations || []) {
        const lastMsg = Array.isArray(conv.messages) ? conv.messages[0] : null;
        if (!lastMsg) continue;
        const synthId = Number(lastMsg.id || 0) + 9e8;
        if (seenIds.has(synthId)) continue;
        seenIds.add(synthId);
        const sender = Array.isArray(conv.members) && conv.members[0]?.fullname ? String(conv.members[0].fullname) : String(conv.name || "Pesan SPeCTRUM");
        results.push({
          id: synthId,
          subject: `Pesan dari ${sender}`,
          shortMessage: stripHtmlToPlainText(String(lastMsg.text || ""), 240),
          fullMessage: stripHtmlToPlainText(String(lastMsg.text || ""), 1200),
          component: "core_message",
          eventType: "instantmessage",
          createdAt: lastMsg.timecreated ? new Date(Number(lastMsg.timecreated) * 1e3).toISOString() : (/* @__PURE__ */ new Date()).toISOString(),
          isRead: Boolean(conv.isread),
          contextUrl: `${normalizedBase}/message/index.php`,
          senderName: sender
        });
      }
    } catch (err) {
      if (err instanceof MoodleTokenExpiredError) throw err;
    }
  }
  return results.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}
async function markMoodleNotificationRead(baseUrl, token, notificationId) {
  try {
    await callMoodleRest(
      baseUrl,
      token,
      "core_message_mark_notification_read",
      { notificationid: notificationId }
    );
    return { ok: true };
  } catch (err) {
    if (err instanceof MoodleTokenExpiredError) throw err;
    return { ok: true };
  }
}

// src/lib/attendanceSchedule.ts
var DEFAULT_ATTENDANCE_TIMEZONE = "Asia/Kuala_Lumpur";
function normalizeTimezone(tz) {
  const candidate = (tz || "").trim() || DEFAULT_ATTENDANCE_TIMEZONE;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: candidate }).format(/* @__PURE__ */ new Date());
    return candidate;
  } catch {
    return DEFAULT_ATTENDANCE_TIMEZONE;
  }
}
function getZonedParts(dateInput, timeZone) {
  const d = typeof dateInput === "number" ? new Date(dateInput) : dateInput;
  const tz = normalizeTimezone(timeZone);
  const fmt = new Intl.DateTimeFormat("en-CA", {
    timeZone: tz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
    weekday: "short"
  });
  const parts = fmt.formatToParts(d);
  const map = {};
  for (const p of parts) {
    if (p.type !== "literal") map[p.type] = p.value;
  }
  const year = Number(map.year || d.getUTCFullYear());
  const month = Number(map.month || d.getUTCMonth() + 1);
  const day = Number(map.day || d.getUTCDate());
  let hour = Number(map.hour || 0);
  if (hour === 24) hour = 0;
  const minute = Number(map.minute || 0);
  const second = Number(map.second || 0);
  const weekdayMap = {
    Sun: 0,
    Mon: 1,
    Tue: 2,
    Wed: 3,
    Thu: 4,
    Fri: 5,
    Sat: 6
  };
  const dayOfWeek = weekdayMap[map.weekday || ""] ?? new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  const ymd = `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  const hhmm = `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
  return { year, month, day, hour, minute, second, dayOfWeek, ymd, hhmm };
}
function zonedWallClockToUtcMs(ymd, hhmm, timeZone) {
  const [yStr, mStr, dStr] = ymd.slice(0, 10).split("-");
  const [hStr, minStr] = hhmm.slice(0, 5).split(":");
  const year = Number(yStr);
  const month = Number(mStr);
  const day = Number(dStr);
  const hour = Number(hStr || 0);
  const minute = Number(minStr || 0);
  if (!Number.isFinite(year) || !Number.isFinite(month) || !Number.isFinite(day)) {
    return Date.now();
  }
  const guessUtc = Date.UTC(year, month - 1, day, hour, minute, 0, 0);
  const tz = normalizeTimezone(timeZone);
  const rendered = getZonedParts(guessUtc, tz);
  const renderedAsUtc = Date.UTC(
    rendered.year,
    rendered.month - 1,
    rendered.day,
    rendered.hour,
    rendered.minute,
    0,
    0
  );
  const offsetMs = renderedAsUtc - guessUtc;
  const corrected = guessUtc - offsetMs;
  const check = getZonedParts(corrected, tz);
  const checkAsUtc = Date.UTC(check.year, check.month - 1, check.day, check.hour, check.minute, 0, 0);
  const diff2 = checkAsUtc - Date.UTC(year, month - 1, day, hour, minute, 0, 0);
  return corrected - diff2;
}
function evaluateSessionWindow(input, nowMs = Date.now()) {
  const tz = normalizeTimezone(input.timezone);
  const allowEarly = Math.max(0, Math.min(120, Math.round(input.allowEarlyMinutes ?? 0)));
  const lateAfter = typeof input.lateAfterMinutes === "number" && input.lateAfterMinutes >= 0 ? Math.round(input.lateAfterMinutes) : null;
  let startMs;
  let endMs;
  let opensAtLabel;
  let closesAtLabel;
  const hasExplicitTimes = typeof input.startTime === "string" && /^\d{1,2}:\d{2}/.test(input.startTime.trim()) && typeof input.endTime === "string" && /^\d{1,2}:\d{2}/.test(input.endTime.trim());
  if (hasExplicitTimes) {
    const ymd = input.sessionDate.includes("T") ? getZonedParts(Date.parse(input.sessionDate), tz).ymd : input.sessionDate.slice(0, 10);
    const startClock = input.startTime.trim().slice(0, 5);
    const endClock = input.endTime.trim().slice(0, 5);
    startMs = zonedWallClockToUtcMs(ymd, startClock, tz);
    endMs = zonedWallClockToUtcMs(ymd, endClock, tz);
    if (endMs <= startMs) {
      endMs = startMs + 60 * 6e4;
    }
    const effectiveStartPreview = new Date(startMs - allowEarly * 6e4);
    opensAtLabel = allowEarly > 0 ? getZonedParts(effectiveStartPreview, tz).hhmm : startClock;
    closesAtLabel = endClock;
  } else {
    const parsedStart = Date.parse(input.sessionDate);
    startMs = Number.isFinite(parsedStart) ? parsedStart : nowMs;
    const durationMin = Math.max(5, Math.min(480, Math.round(input.durationMinutes ?? 60)));
    endMs = startMs + durationMin * 6e4;
    opensAtLabel = getZonedParts(startMs - allowEarly * 6e4, tz).hhmm;
    closesAtLabel = getZonedParts(endMs, tz).hhmm;
  }
  const effectiveStartMs = startMs - allowEarly * 6e4;
  let state;
  if (nowMs < effectiveStartMs) {
    state = "upcoming";
  } else if (nowMs <= endMs) {
    state = "active";
  } else {
    state = "closed";
  }
  const isLateWindow = state === "active" && lateAfter !== null && nowMs > startMs + lateAfter * 6e4;
  return {
    state,
    effectiveStartMs,
    startMs,
    endMs,
    remainingToOpenMs: Math.max(0, effectiveStartMs - nowMs),
    remainingToCloseMs: Math.max(0, endMs - nowMs),
    isLateWindow,
    opensAtLabel,
    closesAtLabel,
    timezone: tz
  };
}

// api/_handlers/lms.ts
var LMS_COOKIE_NAME = "frogy_lms_session";
var MAX_PROXY_FILE_BYTES = 20 * 1024 * 1024;
var TRACKER_PERSIST_FILE = path2.join("/tmp", "animalstudy-attendance-v1.json");
function loadTrackerState() {
  try {
    if (fs2.existsSync(TRACKER_PERSIST_FILE)) {
      const raw = JSON.parse(fs2.readFileSync(TRACKER_PERSIST_FILE, "utf8"));
      return {
        courses: Array.isArray(raw?.courses) ? raw.courses : [],
        records: Array.isArray(raw?.records) ? raw.records : [],
        schedules: Array.isArray(raw?.schedules) ? raw.schedules : [],
        completedCmids: Array.isArray(raw?.completedCmids) ? raw.completedCmids.map(Number) : [],
        readNotificationIds: Array.isArray(raw?.readNotificationIds) ? raw.readNotificationIds.map(Number) : []
      };
    }
  } catch {
  }
  return { courses: [], records: [], schedules: [], completedCmids: [], readNotificationIds: [] };
}
function saveTrackerState(state) {
  try {
    fs2.writeFileSync(TRACKER_PERSIST_FILE, JSON.stringify(state), "utf8");
  } catch {
  }
}
function makeTrackerId(prefix) {
  return `${prefix}_${Date.now().toString(36)}_${crypto3.randomBytes(4).toString("hex")}`;
}
function recalcCourse(state, courseId) {
  const course = state.courses.find((c) => c.id === courseId);
  if (!course) return null;
  const recs = state.records.filter((r) => r.attendanceCourseId === courseId);
  if (recs.length > 0) {
    course.presentCount = recs.filter((r) => r.status === "present").length;
    course.lateCount = recs.filter((r) => r.status === "late").length;
    course.excusedCount = recs.filter((r) => r.status === "excused").length;
    course.absentCount = recs.filter((r) => r.status === "absent").length;
    course.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
  }
  return course;
}
function upsertTrackerCourse(state, userId, input) {
  const now = (/* @__PURE__ */ new Date()).toISOString();
  const sessionType = input.sessionType === "tutorial" ? "tutorial" : "lecture";
  const moodleCourseId = input.moodleCourseId ?? null;
  let existing = input.id ? state.courses.find((c) => c.id === input.id && c.userId === userId) : moodleCourseId != null ? state.courses.find(
    (c) => c.userId === userId && c.moodleCourseId === moodleCourseId && c.sessionType === sessionType
  ) : state.courses.find(
    (c) => c.userId === userId && c.courseCode.toLowerCase() === String(input.courseCode).trim().toLowerCase() && c.sessionType === sessionType
  );
  if (existing) {
    existing.moodleCourseId = moodleCourseId ?? existing.moodleCourseId;
    existing.courseCode = String(input.courseCode).trim().slice(0, 40);
    existing.courseName = String(input.courseName).trim().slice(0, 180);
    existing.sessionType = sessionType;
    existing.occ = input.occ !== void 0 ? input.occ : existing.occ;
    existing.totalRequiredClasses = input.totalRequiredClasses ?? existing.totalRequiredClasses;
    existing.minThresholdPercent = input.minThresholdPercent ?? existing.minThresholdPercent;
    existing.syncSource = input.syncSource ?? existing.syncSource;
    existing.apiRestricted = input.apiRestricted ?? existing.apiRestricted;
    existing.restrictionReason = input.restrictionReason !== void 0 ? input.restrictionReason : existing.restrictionReason;
    if (input.presentCount !== void 0) existing.presentCount = input.presentCount;
    if (input.lateCount !== void 0) existing.lateCount = input.lateCount;
    if (input.excusedCount !== void 0) existing.excusedCount = input.excusedCount;
    if (input.absentCount !== void 0) existing.absentCount = input.absentCount;
    if (input.lastSyncedAt !== void 0) existing.lastSyncedAt = input.lastSyncedAt;
    existing.updatedAt = now;
    return existing;
  }
  const created = {
    id: input.id && /^[a-zA-Z0-9_-]{3,80}$/.test(String(input.id)) ? String(input.id) : makeTrackerId("attc"),
    userId,
    moodleCourseId,
    courseCode: String(input.courseCode).trim().slice(0, 40),
    courseName: String(input.courseName).trim().slice(0, 180),
    sessionType,
    occ: input.occ ? String(input.occ).slice(0, 40) : null,
    totalRequiredClasses: Number(input.totalRequiredClasses ?? 14),
    minThresholdPercent: Number(input.minThresholdPercent ?? 80),
    syncSource: input.syncSource === "spectrum" ? "spectrum" : "manual",
    apiRestricted: Boolean(input.apiRestricted),
    restrictionReason: input.restrictionReason ? String(input.restrictionReason).slice(0, 240) : null,
    presentCount: Number(input.presentCount ?? 0),
    lateCount: Number(input.lateCount ?? 0),
    excusedCount: Number(input.excusedCount ?? 0),
    absentCount: Number(input.absentCount ?? 0),
    lastSyncedAt: input.lastSyncedAt ?? null,
    createdAt: now,
    updatedAt: now
  };
  state.courses.unshift(created);
  return created;
}
function upsertTrackerRecord(state, userId, input) {
  const course = state.courses.find(
    (c) => c.id === input.attendanceCourseId && c.userId === userId
  );
  if (!course) {
    throw new Error("Attendance course not found");
  }
  const now = (/* @__PURE__ */ new Date()).toISOString();
  if (input.moodleSessionId != null) {
    const synced = state.records.find(
      (r) => r.userId === userId && r.attendanceCourseId === course.id && r.moodleSessionId === input.moodleSessionId
    );
    if (synced) {
      synced.status = input.status;
      synced.sessionDate = String(input.sessionDate).slice(0, 32);
      synced.note = String(input.note ?? "").slice(0, 240);
      synced.occ = input.occ !== void 0 ? input.occ : synced.occ;
      synced.updatedAt = now;
      recalcCourse(state, course.id);
      return { record: synced, course };
    }
  }
  const created = {
    id: input.id && /^[a-zA-Z0-9_-]{3,80}$/.test(String(input.id)) ? String(input.id) : makeTrackerId("attr"),
    userId,
    attendanceCourseId: course.id,
    courseCode: (input.courseCode || course.courseCode).slice(0, 40),
    sessionType: input.sessionType === "tutorial" || course.sessionType === "tutorial" ? "tutorial" : "lecture",
    occ: input.occ !== void 0 ? input.occ : course.occ,
    sessionDate: String(input.sessionDate).slice(0, 32),
    startTime: input.startTime ? String(input.startTime).slice(0, 10) : null,
    endTime: input.endTime ? String(input.endTime).slice(0, 10) : null,
    timezone: input.timezone ? String(input.timezone).slice(0, 64) : "Asia/Kuala_Lumpur",
    scheduleId: input.scheduleId ? String(input.scheduleId).slice(0, 128) : null,
    status: input.status,
    note: String(input.note ?? "").slice(0, 240),
    source: input.source === "spectrum" ? "spectrum" : "manual",
    moodleSessionId: input.moodleSessionId ?? null,
    createdAt: now,
    updatedAt: now
  };
  state.records.unshift(created);
  recalcCourse(state, course.id);
  return { record: created, course };
}
function upsertTrackerSchedule(state, userId, input) {
  const now = (/* @__PURE__ */ new Date()).toISOString();
  const id = input.id && /^[a-zA-Z0-9_-]{3,80}$/.test(String(input.id)) ? String(input.id) : makeTrackerId("attsch");
  const existing = state.schedules.find((s) => s.id === id && s.userId === userId);
  const sessionType = input.sessionType === "tutorial" ? "tutorial" : "lecture";
  const occ = input.occ ? String(input.occ).trim().slice(0, 40) : null;
  const tz = String(input.timezone || "Asia/Kuala_Lumpur").trim().slice(0, 64);
  if (existing) {
    existing.attendanceCourseId = input.attendanceCourseId !== void 0 ? input.attendanceCourseId : existing.attendanceCourseId;
    existing.moodleCourseId = input.moodleCourseId !== void 0 ? input.moodleCourseId : existing.moodleCourseId;
    existing.courseCode = String(input.courseCode).trim().slice(0, 40);
    existing.courseName = String(input.courseName).trim().slice(0, 180);
    existing.sessionType = sessionType;
    existing.occ = occ;
    existing.dayOfWeek = Math.max(0, Math.min(6, Math.round(Number(input.dayOfWeek))));
    existing.startTime = String(input.startTime).trim().slice(0, 10);
    existing.endTime = String(input.endTime).trim().slice(0, 10);
    existing.allowEarlyMinutes = Math.max(0, Math.min(120, Math.round(Number(input.allowEarlyMinutes ?? 0))));
    existing.lateAfterMinutes = Math.max(0, Math.min(180, Math.round(Number(input.lateAfterMinutes ?? 15))));
    existing.timezone = tz;
    existing.manualOverrideAllowed = input.manualOverrideAllowed !== void 0 ? Boolean(input.manualOverrideAllowed) : existing.manualOverrideAllowed;
    existing.isActive = input.isActive !== void 0 ? Boolean(input.isActive) : existing.isActive;
    existing.updatedAt = now;
    return existing;
  }
  const created = {
    id,
    userId,
    attendanceCourseId: input.attendanceCourseId ?? null,
    moodleCourseId: input.moodleCourseId ?? null,
    courseCode: String(input.courseCode).trim().slice(0, 40),
    courseName: String(input.courseName).trim().slice(0, 180),
    sessionType,
    occ,
    dayOfWeek: Math.max(0, Math.min(6, Math.round(Number(input.dayOfWeek)))),
    startTime: String(input.startTime).trim().slice(0, 10),
    endTime: String(input.endTime).trim().slice(0, 10),
    allowEarlyMinutes: Math.max(0, Math.min(120, Math.round(Number(input.allowEarlyMinutes ?? 0)))),
    lateAfterMinutes: Math.max(0, Math.min(180, Math.round(Number(input.lateAfterMinutes ?? 15)))),
    timezone: tz,
    manualOverrideAllowed: input.manualOverrideAllowed !== false,
    isActive: input.isActive !== false,
    createdAt: now,
    updatedAt: now
  };
  state.schedules.push(created);
  return created;
}
function sendJson(res, status, payload) {
  if (typeof res?.setHeader === "function") {
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.setHeader("Cache-Control", "no-store");
  }
  if (typeof res?.status === "function" && typeof res?.json === "function") {
    res.status(status).json(payload);
    return;
  }
  res.statusCode = status;
  res.end(JSON.stringify(payload));
}
async function readJsonBody(req) {
  if (req.body !== void 0 && req.body !== null) {
    if (typeof req.body === "string") {
      try {
        return req.body.trim() ? JSON.parse(req.body) : {};
      } catch {
        return {};
      }
    }
    if (typeof req.body === "object") {
      return req.body;
    }
  }
  if (req.readableEnded) {
    return {};
  }
  return await new Promise((resolve, reject) => {
    let raw = "";
    req.on("data", (chunk) => {
      raw += typeof chunk === "string" ? chunk : Buffer.from(chunk).toString("utf8");
      if (raw.length > 12 * 1024 * 1024) {
        reject(new Error("Ukuran permintaan terlalu besar."));
      }
    });
    req.on("end", () => {
      try {
        resolve(raw.trim() ? JSON.parse(raw) : {});
      } catch {
        resolve({});
      }
    });
    req.on("error", reject);
  });
}
function getHeaderString(req, key) {
  const lower = key.toLowerCase();
  const val = req.headers?.[lower] ?? req.headers?.[key];
  if (Array.isArray(val)) return String(val[0] || "").trim();
  return typeof val === "string" ? val.trim() : "";
}
function getQueryString(req, key) {
  const direct = req.query?.[key];
  if (Array.isArray(direct)) return String(direct[0] || "");
  if (typeof direct === "string") return direct;
  const rawUrl = String(req.url || "");
  const qIdx = rawUrl.indexOf("?");
  if (qIdx >= 0) {
    const sp = new URLSearchParams(rawUrl.slice(qIdx + 1));
    return sp.get(key) || "";
  }
  return "";
}
function resolveSubRoute(req) {
  const slugParam = req.query?.slug;
  if (Array.isArray(slugParam) && slugParam.length > 0) {
    const joined = slugParam.map(String).join("/").replace(/^\/+|\/+$/g, "");
    if (joined && joined !== "handler") return joined;
  }
  if (typeof slugParam === "string" && slugParam.trim() && slugParam.trim() !== "handler") {
    return slugParam.trim().replace(/^\/+|\/+$/g, "");
  }
  const querySlug = getQueryString(req, "slug").trim().replace(/^\/+|\/+$/g, "");
  if (querySlug && querySlug !== "handler") {
    return querySlug;
  }
  const candidateUris = [
    String(req.url || ""),
    getHeaderString(req, "x-vercel-original-uri"),
    getHeaderString(req, "x-invoke-path"),
    getHeaderString(req, "x-forwarded-uri")
  ];
  for (const uri of candidateUris) {
    if (!uri) continue;
    const pathname = uri.split("?")[0] || "";
    const match = /^\/api\/lms\/(.+)$/i.exec(pathname);
    if (match?.[1]) {
      const cleaned = match[1].replace(/^\/+|\/+$/g, "");
      if (cleaned && cleaned !== "handler") return cleaned;
    }
  }
  return "status";
}
function parseCookies(req) {
  const raw = getHeaderString(req, "cookie");
  if (!raw) return {};
  const result = {};
  for (const part of raw.split(";")) {
    const idx = part.indexOf("=");
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) {
      try {
        result[key] = decodeURIComponent(val);
      } catch {
        result[key] = val;
      }
    }
  }
  return result;
}
function isHttpsRequest(req) {
  const proto = getHeaderString(req, "x-forwarded-proto").toLowerCase();
  return proto === "https" || process.env.VERCEL === "1" || process.env.NODE_ENV === "production";
}
function setEncryptedLmsCookie(req, res, payload) {
  const envelope = encryptEnvelopeObject(JSON.stringify(payload), "lms-cookie");
  const encoded = Buffer.from(JSON.stringify(envelope), "utf8").toString("base64url");
  const attrs = [
    `${LMS_COOKIE_NAME}=${encodeURIComponent(encoded)}`,
    "HttpOnly",
    "SameSite=Lax",
    "Path=/api/lms",
    "Max-Age=1209600"
  ];
  if (isHttpsRequest(req)) {
    attrs.push("Secure");
  }
  res.setHeader("Set-Cookie", attrs.join("; "));
}
function clearLmsCookie(req, res) {
  const attrs = [
    `${LMS_COOKIE_NAME}=`,
    "HttpOnly",
    "SameSite=Lax",
    "Path=/api/lms",
    "Max-Age=0"
  ];
  if (isHttpsRequest(req)) {
    attrs.push("Secure");
  }
  res.setHeader("Set-Cookie", attrs.join("; "));
}
function readLmsSessionFromCookie(req, expectedUid) {
  const cookies = parseCookies(req);
  const rawVal = cookies[LMS_COOKIE_NAME];
  if (!rawVal) {
    throw new MoodleTokenExpiredError("Sesi LMS tidak ditemukan. Silakan hubungkan akun LMS kampus.");
  }
  let envelope;
  try {
    const jsonStr = Buffer.from(rawVal, "base64url").toString("utf8");
    envelope = JSON.parse(jsonStr);
  } catch {
    throw new MoodleTokenExpiredError("Sesi LMS tidak valid. Silakan hubungkan ulang LMS.");
  }
  let decrypted;
  try {
    decrypted = decryptEnvelopeObject(envelope, "lms-cookie");
  } catch {
    throw new MoodleTokenExpiredError("Sesi LMS kedaluwarsa atau rusak. Silakan hubungkan ulang LMS.");
  }
  let parsed;
  try {
    parsed = JSON.parse(decrypted);
  } catch {
    throw new MoodleTokenExpiredError("Format sesi LMS tidak valid. Silakan hubungkan ulang LMS.");
  }
  if (!parsed || parsed.v !== 2 || parsed.uid !== expectedUid || typeof parsed.baseUrl !== "string" || typeof parsed.token !== "string" || typeof parsed.moodleUserId !== "number") {
    throw new MoodleTokenExpiredError("Sesi LMS tidak cocok dengan akun yang masuk.");
  }
  return parsed;
}
async function fetchAndBuildState(session, options) {
  const coursesRaw = await getMoodleUserCourses(
    session.baseUrl,
    session.token,
    session.moodleUserId
  );
  const courseIds = coursesRaw.map((c) => c.moodleCourseId);
  const [assignmentsRaw, announcementsRaw] = await Promise.all([
    getMoodleAssignments(session.baseUrl, session.token, courseIds, session.moodleUserId),
    getMoodleAnnouncements(session.baseUrl, session.token, courseIds)
  ]);
  const hiddenSet = new Set(
    Array.isArray(options?.hiddenCourseIds) ? options.hiddenCourseIds.map(Number) : []
  );
  const completedSet = new Set(
    Array.isArray(options?.completedAssignIds) ? options.completedAssignIds.map(Number) : []
  );
  const courseByMoodleId = /* @__PURE__ */ new Map();
  const courses = coursesRaw.map((c) => {
    const id = `scourse_${c.moodleCourseId}`;
    courseByMoodleId.set(c.moodleCourseId, {
      id,
      shortname: c.shortname,
      fullname: c.fullname
    });
    return {
      id,
      moodleCourseId: c.moodleCourseId,
      shortname: c.shortname,
      fullname: c.fullname,
      isHidden: hiddenSet.has(c.moodleCourseId)
    };
  }).sort((a, b) => a.shortname.localeCompare(b.shortname) || a.fullname.localeCompare(b.fullname));
  const assignments = assignmentsRaw.map((a) => {
    const c = courseByMoodleId.get(a.moodleCourseId);
    if (!c) return null;
    return {
      id: `sassign_${a.moodleAssignId}`,
      courseId: c.id,
      courseShortname: c.shortname,
      courseFullname: c.fullname,
      moodleAssignId: a.moodleAssignId,
      title: a.title,
      description: a.description || "",
      dueDate: a.dueDate || null,
      courseUrl: a.courseUrl,
      isCompleted: Boolean(completedSet.has(a.moodleAssignId) || a.isSubmitted),
      submissionStatus: a.submissionStatus || "new",
      gradingStatus: a.gradingStatus || "notgraded"
    };
  }).filter((item) => item !== null).sort((a, b) => {
    if (!a.dueDate && !b.dueDate) return a.title.localeCompare(b.title);
    if (!a.dueDate) return 1;
    if (!b.dueDate) return -1;
    return a.dueDate.localeCompare(b.dueDate) || a.title.localeCompare(b.title);
  });
  const announcements = announcementsRaw.map((n) => {
    const c = courseByMoodleId.get(n.moodleCourseId);
    if (!c) return null;
    return {
      id: `sann_${n.moodleDiscussionId}`,
      courseId: c.id,
      courseShortname: c.shortname,
      courseFullname: c.fullname,
      moodleDiscussionId: n.moodleDiscussionId,
      forumId: n.forumId,
      title: n.title,
      message: n.message || "",
      author: n.author || "Dosen",
      postedAt: n.postedAt,
      pinned: Boolean(n.pinned),
      isUnread: Boolean(n.isUnread)
    };
  }).filter((item) => item !== null).sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)) || b.postedAt.localeCompare(a.postedAt));
  return {
    connected: true,
    stateless: true,
    connection: {
      id: `lms_stateless_${session.moodleUserId}`,
      universityName: session.universityName,
      baseUrl: session.baseUrl,
      authType: session.authType,
      moodleUserId: session.moodleUserId,
      moodleFullName: session.moodleFullName,
      status: "active",
      lastSyncedAt: (/* @__PURE__ */ new Date()).toISOString()
    },
    courses,
    assignments,
    announcements
  };
}
async function handler(req, res) {
  let requestId = "unknown";
  try {
    requestId = applyApiSecurityHeaders(req, res);
    if (req.method === "OPTIONS") {
      res.statusCode = 204;
      res.end();
      return;
    }
    const user = await requireUser(req);
    const method = String(req.method || "GET").toUpperCase();
    const subRoute = resolveSubRoute(req);
    if (method === "GET" && (subRoute === "status" || subRoute === "")) {
      try {
        const session = readLmsSessionFromCookie(req, user.uid);
        const state = await fetchAndBuildState(session);
        return sendJson(res, 200, state);
      } catch {
        return sendJson(res, 200, {
          connected: false,
          stateless: true,
          connection: null,
          courses: [],
          assignments: [],
          announcements: []
        });
      }
    }
    if (method === "POST" && subRoute === "discover") {
      const ok = await enforceRateLimit("lmsConnect", user.uid, res);
      if (!ok) {
        logSecurityEvent("rate_limited", { requestId, uid: user.uid, route: "/api/lms/discover" });
        return;
      }
      const body = await readJsonBody(req);
      const baseUrl = typeof body.baseUrl === "string" ? body.baseUrl : "";
      if (!baseUrl.trim()) {
        return sendJson(res, 400, { error: "URL LMS kampus wajib diisi." });
      }
      const discovery = await discoverMoodleSite(baseUrl);
      return sendJson(res, 200, discovery);
    }
    if (method === "POST" && subRoute === "connect/standard") {
      const ok = await enforceRateLimit("lmsConnect", user.uid, res);
      if (!ok) {
        logSecurityEvent("rate_limited", { requestId, uid: user.uid, route: "/api/lms/connect/standard" });
        return;
      }
      const body = await readJsonBody(req);
      const baseUrl = typeof body.baseUrl === "string" ? body.baseUrl : "";
      const universityName = typeof body.universityName === "string" ? body.universityName : void 0;
      const username = typeof body.username === "string" ? body.username : "";
      const password = typeof body.password === "string" ? body.password : "";
      if (!baseUrl.trim() || !username.trim() || !password) {
        return sendJson(res, 400, {
          error: "URL kampus, username/NIM, dan kata sandi wajib diisi."
        });
      }
      const normalizedUrl = normalizeMoodleBaseUrl(baseUrl);
      await assertSafeMoodleUrl(normalizedUrl);
      const token = await fetchStandardMoodleToken(normalizedUrl, username, password);
      const { siteInfo, cleanToken } = await validateMoodleToken(normalizedUrl, token);
      const sessionPayload = {
        v: 2,
        uid: user.uid,
        baseUrl: normalizedUrl,
        universityName: universityName?.trim() || siteInfo.sitename || new URL(normalizedUrl).hostname,
        authType: "standard",
        moodleUserId: siteInfo.userid,
        moodleFullName: siteInfo.fullname || siteInfo.username || "Mahasiswa",
        token: cleanToken
      };
      setEncryptedLmsCookie(req, res, sessionPayload);
      const state = await fetchAndBuildState(sessionPayload);
      return sendJson(res, 200, state);
    }
    if (method === "POST" && subRoute === "connect/token") {
      const ok = await enforceRateLimit("lmsConnect", user.uid, res);
      if (!ok) {
        logSecurityEvent("rate_limited", { requestId, uid: user.uid, route: "/api/lms/connect/token" });
        return;
      }
      const body = await readJsonBody(req);
      const baseUrl = typeof body.baseUrl === "string" ? body.baseUrl : "";
      const universityName = typeof body.universityName === "string" ? body.universityName : void 0;
      const rawToken = typeof body.token === "string" ? body.token : "";
      if (!baseUrl.trim() || !rawToken.trim()) {
        return sendJson(res, 400, {
          error: "URL LMS kampus dan Web Service Token wajib diisi."
        });
      }
      const normalizedUrl = normalizeMoodleBaseUrl(baseUrl);
      await assertSafeMoodleUrl(normalizedUrl);
      const { siteInfo, cleanToken } = await validateMoodleToken(normalizedUrl, rawToken);
      const sessionPayload = {
        v: 2,
        uid: user.uid,
        baseUrl: normalizedUrl,
        universityName: universityName?.trim() || siteInfo.sitename || new URL(normalizedUrl).hostname,
        authType: "sso",
        moodleUserId: siteInfo.userid,
        moodleFullName: siteInfo.fullname || siteInfo.username || "Mahasiswa",
        token: cleanToken
      };
      setEncryptedLmsCookie(req, res, sessionPayload);
      const state = await fetchAndBuildState(sessionPayload);
      return sendJson(res, 200, state);
    }
    if (method === "POST" && subRoute === "sync") {
      const session = readLmsSessionFromCookie(req, user.uid);
      const body = await readJsonBody(req);
      const completedAssignIds = Array.isArray(body.completedAssignIds) ? body.completedAssignIds.map(Number).filter(Number.isFinite) : void 0;
      const hiddenCourseIds = Array.isArray(body.hiddenCourseIds) ? body.hiddenCourseIds.map(Number).filter(Number.isFinite) : void 0;
      const state = await fetchAndBuildState(session, { completedAssignIds, hiddenCourseIds });
      return sendJson(res, 200, state);
    }
    const assignMatch = /^assignments\/([^/]+)$/.exec(subRoute);
    if (method === "PATCH" && assignMatch) {
      readLmsSessionFromCookie(req, user.uid);
      const body = await readJsonBody(req);
      return sendJson(res, 200, {
        id: assignMatch[1],
        isCompleted: Boolean(body.isCompleted),
        stateless: true
      });
    }
    const courseVisMatch = /^courses\/([^/]+)\/visibility$/.exec(subRoute);
    if (method === "PATCH" && courseVisMatch) {
      readLmsSessionFromCookie(req, user.uid);
      const body = await readJsonBody(req);
      return sendJson(res, 200, {
        id: courseVisMatch[1],
        isHidden: Boolean(body.isHidden),
        stateless: true
      });
    }
    const courseMatch = /^courses\/([^/]+)\/contents$/.exec(subRoute);
    if (method === "GET" && courseMatch) {
      const session = readLmsSessionFromCookie(req, user.uid);
      const numericStr = String(courseMatch[1] || "").replace(/^scourse_/, "").trim();
      const moodleCourseId = Number(numericStr);
      if (!Number.isFinite(moodleCourseId) || moodleCourseId <= 0) {
        return sendJson(res, 400, { error: "ID mata kuliah LMS tidak valid." });
      }
      const sections = await getMoodleCourseContents(session.baseUrl, session.token, moodleCourseId);
      const trackerState = loadTrackerState();
      if (trackerState.completedCmids.length > 0) {
        const doneSet = new Set(trackerState.completedCmids);
        for (const sec of sections) {
          for (const mod of sec.modules) {
            if (doneSet.has(mod.id)) mod.completed = true;
          }
        }
      }
      return sendJson(res, 200, { sections });
    }
    if (method === "POST" && subRoute === "courses/completion") {
      const session = readLmsSessionFromCookie(req, user.uid);
      const parsed = parseWithSchema(CourseModuleCompletionSchema, await readJsonBody(req));
      const result = await toggleMoodleActivityCompletion(
        session.baseUrl,
        session.token,
        parsed.cmid,
        parsed.completed
      );
      const trackerState = loadTrackerState();
      const set = new Set(trackerState.completedCmids);
      if (parsed.completed) set.add(parsed.cmid);
      else set.delete(parsed.cmid);
      trackerState.completedCmids = Array.from(set);
      saveTrackerState(trackerState);
      return sendJson(res, 200, { ...result, reward: null });
    }
    if (method === "GET" && subRoute === "file") {
      const session = readLmsSessionFromCookie(req, user.uid);
      const rawUrl = getQueryString(req, "url");
      if (!rawUrl) {
        return sendJson(res, 400, { error: "Parameter url berkas wajib diisi." });
      }
      let parsedFile;
      let parsedBase;
      try {
        parsedFile = new URL(rawUrl);
        parsedBase = new URL(session.baseUrl);
      } catch {
        return sendJson(res, 400, { error: "URL berkas LMS tidak valid." });
      }
      if (parsedFile.origin !== parsedBase.origin) {
        logSecurityEvent("ssrf_blocked", { requestId, uid: user.uid, route: "/api/lms/file" });
        return sendJson(res, 403, { error: "URL berkas tidak berasal dari domain LMS yang terhubung." });
      }
      await assertSafeMoodleUrl(parsedFile.toString());
      parsedFile.searchParams.set("token", session.token);
      const pathParts = parsedFile.pathname.split("/").filter(Boolean);
      const rawName = decodeURIComponent(pathParts[pathParts.length - 1] || "materi-lms");
      const filenameHint = rawName.replace(/[^a-zA-Z0-9._ -]/g, "_").slice(0, 120) || "materi-lms";
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 1e4);
      let upstream;
      try {
        upstream = await fetch(parsedFile.toString(), {
          redirect: "manual",
          signal: controller.signal,
          headers: { "User-Agent": "FrogyStudy-LMS/1.0" }
        });
      } finally {
        clearTimeout(timer);
      }
      if (!upstream.ok) {
        return sendJson(res, upstream.status >= 400 ? upstream.status : 502, {
          error: `Gagal mengunduh file dari LMS (${upstream.status}).`
        });
      }
      const contentLength = Number(upstream.headers.get("content-length") || "0");
      if (Number.isFinite(contentLength) && contentLength > MAX_PROXY_FILE_BYTES) {
        return sendJson(res, 413, { error: "Ukuran file LMS melebihi batas maksimal 20 MB." });
      }
      const buf = Buffer.from(await upstream.arrayBuffer());
      if (buf.length > MAX_PROXY_FILE_BYTES) {
        return sendJson(res, 413, { error: "Ukuran file LMS melebihi batas maksimal 20 MB." });
      }
      const contentType = upstream.headers.get("content-type") || "application/octet-stream";
      const safeInlineMime = contentType.startsWith("application/pdf") || contentType.startsWith("image/png") || contentType.startsWith("image/jpeg") || contentType.startsWith("image/webp");
      const forceDownload = getQueryString(req, "download") === "1" || !safeInlineMime;
      res.setHeader("Content-Type", contentType);
      res.setHeader("Content-Length", String(buf.length));
      res.setHeader(
        "Content-Disposition",
        `${forceDownload ? "attachment" : "inline"}; filename="${filenameHint}"`
      );
      res.setHeader("Cache-Control", "private, no-store");
      if (typeof res.send === "function") {
        res.status(200).send(buf);
      } else {
        res.statusCode = 200;
        res.end(buf);
      }
      return;
    }
    const assignSubMatch = /^assignments\/([^/]+)\/submission$/.exec(subRoute);
    if (method === "GET" && assignSubMatch) {
      const session = readLmsSessionFromCookie(req, user.uid);
      const assignId = Number(String(assignSubMatch[1]).replace(/^sassign_/, "").trim());
      if (!Number.isFinite(assignId) || assignId <= 0) {
        return sendJson(res, 400, { error: "ID tugas LMS tidak valid." });
      }
      const submission = await getMoodleAssignmentSubmission(
        session.baseUrl,
        session.token,
        assignId,
        session.moodleUserId
      );
      return sendJson(res, 200, { submission });
    }
    const assignSubmitMatch = /^assignments\/([^/]+)\/submit$/.exec(subRoute);
    if (method === "POST" && assignSubmitMatch) {
      const session = readLmsSessionFromCookie(req, user.uid);
      const body = await readJsonBody(req);
      const assignId = Number(String(assignSubmitMatch[1]).replace(/^sassign_/, "").trim());
      if (!Number.isFinite(assignId) || assignId <= 0) {
        return sendJson(res, 400, { error: "ID tugas LMS tidak valid." });
      }
      let fileBuffer;
      const trimmedFileName = typeof body.fileName === "string" ? body.fileName.trim() : "";
      if (typeof body.fileBase64 === "string" && trimmedFileName) {
        const cleanB64 = body.fileBase64.includes(",") ? body.fileBase64.split(",")[1] || "" : body.fileBase64;
        if (!cleanB64.trim()) {
          return sendJson(res, 400, { error: "Berkas kosong (0 byte) tidak dapat diunggah." });
        }
        fileBuffer = Buffer.from(cleanB64, "base64");
        if (fileBuffer.length === 0) {
          return sendJson(res, 400, { error: "Berkas kosong (0 byte) tidak dapat diunggah." });
        }
        if (fileBuffer.length > 3.5 * 1024 * 1024) {
          return sendJson(res, 413, {
            error: 'Ukuran lampiran melebihi batas 3 MB untuk pengiriman langsung. Gunakan "Buka di LMS" untuk file lebih besar.'
          });
        }
      }
      const result = await submitMoodleAssignment({
        baseUrl: session.baseUrl,
        token: session.token,
        assignId,
        moodleUserId: session.moodleUserId,
        onlineText: typeof body.onlineText === "string" ? body.onlineText : void 0,
        fileName: trimmedFileName || void 0,
        fileBuffer,
        fileMime: typeof body.fileMime === "string" ? body.fileMime : void 0,
        finalize: Boolean(body.finalize)
      });
      return sendJson(res, 200, result);
    }
    if (method === "GET" && subRoute === "attendance") {
      const session = readLmsSessionFromCookie(req, user.uid);
      const coursesRaw = await getMoodleUserCourses(
        session.baseUrl,
        session.token,
        session.moodleUserId
      );
      const data = await getMoodleAttendanceOverview(
        session.baseUrl,
        session.token,
        session.moodleUserId,
        coursesRaw
      );
      return sendJson(res, 200, data);
    }
    if (method === "POST" && subRoute === "attendance/submit") {
      const session = readLmsSessionFromCookie(req, user.uid);
      const body = await readJsonBody(req);
      const sessionId = Number(body.sessionId || 0);
      const statusId = Number(body.statusId || 0);
      if (!sessionId || !statusId) {
        return sendJson(res, 400, { error: "Session ID dan status presensi wajib dipilih." });
      }
      await submitMoodleAttendance({
        baseUrl: session.baseUrl,
        token: session.token,
        moodleUserId: session.moodleUserId,
        sessionId,
        statusId,
        password: typeof body.password === "string" ? body.password.trim() : void 0
      });
      return sendJson(res, 200, { ok: true, sessionId, statusId });
    }
    if (method === "POST" && subRoute === "attendance/auto-checkin") {
      const session = readLmsSessionFromCookie(req, user.uid);
      const body = await readJsonBody(req);
      const coursesRaw = await getMoodleUserCourses(
        session.baseUrl,
        session.token,
        session.moodleUserId
      );
      const result = await autoCheckInMoodleAttendance({
        baseUrl: session.baseUrl,
        token: session.token,
        moodleUserId: session.moodleUserId,
        courses: coursesRaw,
        preferredAcronyms: Array.isArray(body.preferredAcronyms) ? body.preferredAcronyms.map(String) : void 0,
        qrOrPassword: typeof body.qrOrPassword === "string" ? body.qrOrPassword : void 0,
        passwordMap: body.passwordMap && typeof body.passwordMap === "object" ? body.passwordMap : void 0,
        coursePasswordMap: body.coursePasswordMap && typeof body.coursePasswordMap === "object" ? body.coursePasswordMap : void 0,
        occByCourse: body.occByCourse && typeof body.occByCourse === "object" ? body.occByCourse : void 0,
        onlyMyGroup: typeof body.onlyMyGroup === "boolean" ? body.onlyMyGroup : true,
        sessionType: body.sessionType === "lecture" || body.sessionType === "tutorial" ? body.sessionType : "all",
        courseIds: Array.isArray(body.courseIds) ? body.courseIds.map(Number).filter(Number.isFinite) : void 0
      });
      return sendJson(res, 200, result);
    }
    if (method === "POST" && subRoute === "attendance/sync") {
      const session = readLmsSessionFromCookie(req, user.uid);
      const coursesRaw = await getMoodleUserCourses(
        session.baseUrl,
        session.token,
        session.moodleUserId
      );
      const overview = await getMoodleAttendanceOverview(
        session.baseUrl,
        session.token,
        session.moodleUserId,
        coursesRaw
      );
      const trackerState = loadTrackerState();
      const nowIso = (/* @__PURE__ */ new Date()).toISOString();
      for (const summary of overview.courseSummaries) {
        const courseSessions = overview.sessions.filter(
          (s) => s.courseId === summary.moodleCourseId && (s.statusAcronym || s.statusLabel)
        );
        const lectureSessions = courseSessions.filter((s) => s.sessionType === "lecture");
        const tutorialSessions = courseSessions.filter((s) => s.sessionType === "tutorial");
        const upsertedLecture = upsertTrackerCourse(trackerState, user.uid, {
          moodleCourseId: summary.moodleCourseId,
          courseCode: summary.shortname,
          courseName: summary.fullname || summary.shortname,
          sessionType: "lecture",
          syncSource: summary.syncSource,
          apiRestricted: summary.apiRestricted,
          restrictionReason: summary.restrictionReason,
          presentCount: lectureSessions.length > 0 ? void 0 : summary.present,
          lateCount: lectureSessions.length > 0 ? void 0 : summary.late,
          excusedCount: lectureSessions.length > 0 ? void 0 : summary.excused,
          absentCount: lectureSessions.length > 0 ? void 0 : summary.absent,
          lastSyncedAt: nowIso
        });
        for (const s of lectureSessions) {
          upsertTrackerRecord(trackerState, user.uid, {
            attendanceCourseId: upsertedLecture.id,
            courseCode: summary.shortname,
            sessionType: "lecture",
            occ: s.groupName ?? null,
            sessionDate: s.sessionDate.slice(0, 10),
            status: classifyMoodleStatusAcronym(s.statusAcronym, s.statusLabel),
            note: s.description || s.activityName || "Synced from SPeCTRUM",
            source: "spectrum",
            moodleSessionId: s.sessionId
          });
        }
        if (tutorialSessions.length > 0 || overview.activities.some(
          (a) => a.courseId === summary.moodleCourseId && a.sessionType === "tutorial"
        )) {
          const firstTutOcc = tutorialSessions.find((s) => s.groupName)?.groupName || overview.activities.find(
            (a) => a.courseId === summary.moodleCourseId && a.sessionType === "tutorial"
          )?.groupName || null;
          const upsertedTutorial = upsertTrackerCourse(trackerState, user.uid, {
            moodleCourseId: summary.moodleCourseId,
            courseCode: summary.shortname,
            courseName: summary.fullname || summary.shortname,
            sessionType: "tutorial",
            occ: firstTutOcc,
            syncSource: summary.syncSource,
            apiRestricted: summary.apiRestricted,
            restrictionReason: summary.restrictionReason,
            lastSyncedAt: nowIso
          });
          for (const s of tutorialSessions) {
            upsertTrackerRecord(trackerState, user.uid, {
              attendanceCourseId: upsertedTutorial.id,
              courseCode: summary.shortname,
              sessionType: "tutorial",
              occ: s.groupName ?? firstTutOcc ?? null,
              sessionDate: s.sessionDate.slice(0, 10),
              status: classifyMoodleStatusAcronym(s.statusAcronym, s.statusLabel),
              note: s.description || s.activityName || "Synced from SPeCTRUM",
              source: "spectrum",
              moodleSessionId: s.sessionId
            });
          }
        }
      }
      saveTrackerState(trackerState);
      return sendJson(res, 200, {
        ...overview,
        tracker: {
          courses: trackerState.courses.filter((c) => c.userId === user.uid),
          records: trackerState.records.filter((r) => r.userId === user.uid)
        },
        syncedAt: nowIso
      });
    }
    if (method === "GET" && subRoute === "attendance/tracker") {
      const trackerState = loadTrackerState();
      return sendJson(res, 200, {
        courses: trackerState.courses.filter((c) => c.userId === user.uid),
        records: trackerState.records.filter((r) => r.userId === user.uid)
      });
    }
    if (method === "POST" && subRoute === "attendance/courses") {
      const parsed = parseWithSchema(AttendanceCourseUpsertSchema, await readJsonBody(req));
      const trackerState = loadTrackerState();
      const course = upsertTrackerCourse(trackerState, user.uid, parsed);
      saveTrackerState(trackerState);
      return sendJson(res, 201, { course });
    }
    const attCourseMatch = /^attendance\/courses\/([^/]+)$/.exec(subRoute);
    if (attCourseMatch) {
      const courseId = attCourseMatch[1];
      const trackerState = loadTrackerState();
      if (method === "PATCH") {
        const parsed = parseWithSchema(AttendanceCourseUpsertSchema, await readJsonBody(req));
        const course = upsertTrackerCourse(trackerState, user.uid, { ...parsed, id: courseId });
        saveTrackerState(trackerState);
        return sendJson(res, 200, { course });
      }
      if (method === "DELETE") {
        const idx = trackerState.courses.findIndex((c) => c.id === courseId && c.userId === user.uid);
        if (idx === -1) return sendJson(res, 404, { error: "Kursus absensi tidak ditemukan." });
        trackerState.courses.splice(idx, 1);
        trackerState.records = trackerState.records.filter((r) => r.attendanceCourseId !== courseId);
        saveTrackerState(trackerState);
        return sendJson(res, 200, { deleted: true });
      }
    }
    if (method === "POST" && subRoute === "attendance/records") {
      const parsed = parseWithSchema(AttendanceRecordCreateSchema, await readJsonBody(req));
      const trackerState = loadTrackerState();
      const result = upsertTrackerRecord(trackerState, user.uid, parsed);
      saveTrackerState(trackerState);
      return sendJson(res, 201, result);
    }
    const recordMatch = /^attendance\/records\/([^/]+)$/.exec(subRoute);
    if (recordMatch) {
      const recordId = recordMatch[1];
      const trackerState = loadTrackerState();
      const rec = trackerState.records.find((r) => r.id === recordId && r.userId === user.uid);
      if (!rec) return sendJson(res, 404, { error: "Log sesi kehadiran tidak ditemukan." });
      if (method === "PATCH") {
        const parsed = parseWithSchema(AttendanceRecordUpdateSchema, await readJsonBody(req));
        if (parsed.status) rec.status = parsed.status;
        if (parsed.sessionDate) rec.sessionDate = parsed.sessionDate;
        if (parsed.note !== void 0) rec.note = parsed.note;
        if (parsed.occ !== void 0) rec.occ = parsed.occ;
        rec.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
        const course = recalcCourse(trackerState, rec.attendanceCourseId);
        saveTrackerState(trackerState);
        return sendJson(res, 200, { record: rec, course });
      }
      if (method === "DELETE") {
        trackerState.records = trackerState.records.filter((r) => r.id !== recordId);
        const remaining = trackerState.records.filter(
          (r) => r.attendanceCourseId === rec.attendanceCourseId
        );
        const course = trackerState.courses.find((c) => c.id === rec.attendanceCourseId) || null;
        if (course && remaining.length === 0) {
          course.presentCount = 0;
          course.lateCount = 0;
          course.excusedCount = 0;
          course.absentCount = 0;
          course.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
        } else if (course) {
          recalcCourse(trackerState, course.id);
        }
        saveTrackerState(trackerState);
        return sendJson(res, 200, { deleted: true, course });
      }
    }
    if (method === "GET" && subRoute === "attendance/schedules") {
      const trackerState = loadTrackerState();
      return sendJson(res, 200, {
        schedules: trackerState.schedules.filter((s) => s.userId === user.uid)
      });
    }
    if (method === "POST" && subRoute === "attendance/schedules") {
      const parsed = parseWithSchema(AttendanceScheduleUpsertSchema, await readJsonBody(req));
      const trackerState = loadTrackerState();
      const schedule = upsertTrackerSchedule(trackerState, user.uid, parsed);
      saveTrackerState(trackerState);
      return sendJson(res, 201, { schedule });
    }
    const attSchedMatch = /^attendance\/schedules\/([^/]+)$/.exec(subRoute);
    if (attSchedMatch) {
      const schedId = attSchedMatch[1];
      const trackerState = loadTrackerState();
      if (method === "PATCH") {
        const parsed = parseWithSchema(AttendanceScheduleUpsertSchema, await readJsonBody(req));
        const schedule = upsertTrackerSchedule(trackerState, user.uid, { ...parsed, id: schedId });
        saveTrackerState(trackerState);
        return sendJson(res, 200, { schedule });
      }
      if (method === "DELETE") {
        const before = trackerState.schedules.length;
        trackerState.schedules = trackerState.schedules.filter(
          (s) => !(s.id === schedId && s.userId === user.uid)
        );
        if (trackerState.schedules.length === before) {
          return sendJson(res, 404, { error: "Jadwal kelas berulang tidak ditemukan." });
        }
        saveTrackerState(trackerState);
        return sendJson(res, 200, { deleted: true });
      }
    }
    if (method === "POST" && subRoute === "attendance/check-in") {
      const parsed = parseWithSchema(ScheduleGatedCheckInSchema, await readJsonBody(req));
      const trackerState = loadTrackerState();
      const matchedSchedule = parsed.scheduleId ? trackerState.schedules.find((s) => s.id === parsed.scheduleId && s.userId === user.uid) : void 0;
      const targetCourse = parsed.attendanceCourseId ? trackerState.courses.find(
        (c) => c.id === parsed.attendanceCourseId && c.userId === user.uid
      ) : matchedSchedule?.attendanceCourseId ? trackerState.courses.find(
        (c) => c.id === matchedSchedule.attendanceCourseId && c.userId === user.uid
      ) : void 0;
      const startTime = parsed.startTime ?? matchedSchedule?.startTime ?? null;
      const endTime = parsed.endTime ?? matchedSchedule?.endTime ?? null;
      const timezone = parsed.timezone ?? matchedSchedule?.timezone ?? "Asia/Kuala_Lumpur";
      const windowEval = evaluateSessionWindow({
        sessionDate: parsed.sessionDate,
        startTime,
        endTime,
        durationMinutes: parsed.durationMinutes,
        allowEarlyMinutes: parsed.allowEarlyMinutes ?? matchedSchedule?.allowEarlyMinutes ?? 0,
        lateAfterMinutes: parsed.lateAfterMinutes !== void 0 ? parsed.lateAfterMinutes : matchedSchedule?.lateAfterMinutes ?? 15,
        timezone
      });
      const manualAllowed = Boolean(parsed.allowManualOverride) || Boolean(matchedSchedule?.manualOverrideAllowed) || targetCourse?.syncSource === "manual";
      if (windowEval.state === "upcoming") {
        return sendJson(res, 400, {
          error: `Jendela presensi belum dibuka. Akan dibuka pada ${windowEval.opensAtLabel} (${windowEval.timezone}).`
        });
      }
      if (windowEval.state === "closed" && !manualAllowed) {
        return sendJson(res, 400, {
          error: `Jendela presensi sudah ditutup pada ${windowEval.closesAtLabel}.`
        });
      }
      let effectiveStatus = parsed.status;
      if (effectiveStatus === "present" && windowEval.isLateWindow) {
        effectiveStatus = "late";
      }
      let moodleSynced = false;
      let apiRestrictedNotice = null;
      if (parsed.moodleSessionId && parsed.moodleStatusId) {
        const session = readLmsSessionFromCookie(req, user.uid);
        try {
          await submitMoodleAttendance({
            baseUrl: session.baseUrl,
            token: session.token,
            moodleUserId: session.moodleUserId,
            sessionId: parsed.moodleSessionId,
            statusId: parsed.moodleStatusId,
            password: parsed.password
          });
          moodleSynced = true;
        } catch (err) {
          if (err instanceof MoodleTokenExpiredError) throw err;
          const code = String(err?.errorcode || "").toLowerCase();
          if (code === "accessexception" || code === "nopermission") {
            apiRestrictedNotice = String(err?.message || "");
          } else {
            throw err;
          }
        }
      }
      const courseCode = parsed.courseCode?.trim() || matchedSchedule?.courseCode || targetCourse?.courseCode || "COURSE";
      const courseName = parsed.courseName?.trim() || matchedSchedule?.courseName || targetCourse?.courseName || courseCode;
      const ensuredCourse = targetCourse || upsertTrackerCourse(trackerState, user.uid, {
        moodleCourseId: parsed.moodleCourseId ?? matchedSchedule?.moodleCourseId ?? null,
        courseCode,
        courseName,
        sessionType: parsed.sessionType || matchedSchedule?.sessionType || "lecture",
        occ: parsed.occ !== void 0 ? parsed.occ : matchedSchedule?.occ ?? null,
        syncSource: moodleSynced ? "spectrum" : "manual",
        apiRestricted: Boolean(apiRestrictedNotice),
        restrictionReason: apiRestrictedNotice
      });
      const saved = upsertTrackerRecord(trackerState, user.uid, {
        attendanceCourseId: ensuredCourse.id,
        courseCode: ensuredCourse.courseCode,
        sessionType: parsed.sessionType || matchedSchedule?.sessionType || ensuredCourse.sessionType,
        occ: parsed.occ !== void 0 ? parsed.occ : matchedSchedule?.occ ?? ensuredCourse.occ,
        sessionDate: parsed.sessionDate.slice(0, 10),
        startTime,
        endTime,
        timezone,
        scheduleId: parsed.scheduleId ?? null,
        status: effectiveStatus,
        note: parsed.note?.trim() || "Check-in terjadwal",
        source: moodleSynced ? "spectrum" : "manual",
        moodleSessionId: parsed.moodleSessionId ?? null
      });
      saveTrackerState(trackerState);
      return sendJson(res, 200, {
        record: saved.record,
        course: saved.course,
        window: windowEval,
        reward: null,
        moodleSynced,
        apiRestrictedNotice
      });
    }
    if (method === "GET" && subRoute === "academic-overview") {
      const session = readLmsSessionFromCookie(req, user.uid);
      const coursesRaw = await getMoodleUserCourses(
        session.baseUrl,
        session.token,
        session.moodleUserId
      );
      const courseIds = coursesRaw.map((c) => c.moodleCourseId);
      const [grades, quizzes, forumsRaw] = await Promise.all([
        getMoodleGradesOverview(session.baseUrl, session.token, session.moodleUserId, coursesRaw),
        getMoodleQuizzesOverview(session.baseUrl, session.token, coursesRaw, session.moodleUserId),
        courseIds.length > 0 ? callMoodleRest(session.baseUrl, session.token, "mod_forum_get_forums_by_courses", {
          courseids: courseIds
        }).catch(() => []) : Promise.resolve([])
      ]);
      const forums = Array.isArray(forumsRaw) ? forumsRaw.map((f) => ({
        id: Number(f.id),
        courseId: Number(f.course),
        name: String(f.name || "Forum"),
        type: String(f.type || "general")
      })) : [];
      return sendJson(res, 200, { grades, quizzes, forums });
    }
    if (method === "GET" && subRoute === "calendar") {
      const session = readLmsSessionFromCookie(req, user.uid);
      const coursesRaw = await getMoodleUserCourses(
        session.baseUrl,
        session.token,
        session.moodleUserId
      );
      const events = await getMoodleCalendarEvents(session.baseUrl, session.token, coursesRaw);
      return sendJson(res, 200, { events });
    }
    if (method === "GET" && subRoute === "groups") {
      const session = readLmsSessionFromCookie(req, user.uid);
      const coursesRaw = await getMoodleUserCourses(
        session.baseUrl,
        session.token,
        session.moodleUserId
      );
      const groups = await getMoodleCourseGroupsWithMembers(
        session.baseUrl,
        session.token,
        session.moodleUserId,
        coursesRaw
      );
      return sendJson(res, 200, { groups });
    }
    if (method === "GET" && subRoute === "notifications") {
      const session = readLmsSessionFromCookie(req, user.uid);
      const notifications = await getMoodleNotifications(
        session.baseUrl,
        session.token,
        session.moodleUserId
      );
      const trackerState = loadTrackerState();
      const readSet = new Set(trackerState.readNotificationIds);
      for (const n of notifications) {
        if (readSet.has(n.id)) n.isRead = true;
      }
      return sendJson(res, 200, {
        notifications,
        unreadCount: notifications.filter((n) => !n.isRead).length
      });
    }
    if (method === "POST" && subRoute === "notifications/read") {
      const session = readLmsSessionFromCookie(req, user.uid);
      const parsed = parseWithSchema(NotificationReadSchema, await readJsonBody(req));
      const result = await markMoodleNotificationRead(
        session.baseUrl,
        session.token,
        parsed.notificationId
      );
      const trackerState = loadTrackerState();
      if (!trackerState.readNotificationIds.includes(parsed.notificationId)) {
        trackerState.readNotificationIds.push(parsed.notificationId);
        saveTrackerState(trackerState);
      }
      return sendJson(res, 200, result);
    }
    const forumPostsMatch = /^forums\/([^/]+)\/posts$/.exec(subRoute);
    if (method === "GET" && forumPostsMatch) {
      const session = readLmsSessionFromCookie(req, user.uid);
      const discussionId = Number(forumPostsMatch[1]);
      if (!Number.isFinite(discussionId) || discussionId <= 0) {
        return sendJson(res, 400, { error: "ID diskusi forum tidak valid." });
      }
      const posts = await getMoodleForumPosts(session.baseUrl, session.token, discussionId);
      return sendJson(res, 200, { posts });
    }
    if (method === "POST" && subRoute === "forums/reply") {
      const session = readLmsSessionFromCookie(req, user.uid);
      const body = await readJsonBody(req);
      const postId = Number(body.postId || 0);
      const message = typeof body.message === "string" ? body.message.trim() : "";
      if (!postId || !message) {
        return sendJson(res, 400, { error: "Isi pesan balasan wajib diisi." });
      }
      const subject = (typeof body.subject === "string" ? body.subject.trim() : "") || "Re: Diskusi";
      const result = await replyMoodleForumPost(
        session.baseUrl,
        session.token,
        postId,
        subject,
        message
      );
      return sendJson(res, 200, result);
    }
    if (method === "POST" && subRoute === "forums/create") {
      const session = readLmsSessionFromCookie(req, user.uid);
      const body = await readJsonBody(req);
      const forumId = Number(body.forumId || 0);
      const subject = typeof body.subject === "string" ? body.subject.trim() : "";
      const message = typeof body.message === "string" ? body.message.trim() : "";
      if (!forumId || !subject || !message) {
        return sendJson(res, 400, { error: "Forum, judul, dan isi diskusi wajib diisi." });
      }
      const result = await createMoodleForumDiscussion(
        session.baseUrl,
        session.token,
        forumId,
        subject,
        message
      );
      return sendJson(res, 200, result);
    }
    if (method === "DELETE" && subRoute === "connection" || (method === "POST" || method === "DELETE") && subRoute === "disconnect") {
      clearLmsCookie(req, res);
      return sendJson(res, 200, { disconnected: true, stateless: true });
    }
    return sendJson(res, 404, { error: `Endpoint LMS /api/lms/${subRoute} tidak ditemukan.` });
  } catch (err) {
    if (err instanceof MoodleTokenExpiredError) {
      return sendJson(res, 401, {
        error: err.message,
        expired: true,
        requestId
      });
    }
    if (err instanceof MoodleApiError) {
      return sendJson(res, err.statusCode, {
        error: err.message,
        errorcode: err.errorcode,
        wsSupported: err.errorcode !== "accessexception",
        requestId
      });
    }
    sendSafeError(res, err, requestId);
  }
}
export {
  handler as default
};
