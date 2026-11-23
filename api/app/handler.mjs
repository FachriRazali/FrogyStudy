// api/_handlers/app.ts
import crypto3 from "crypto";
import fs from "fs";
import path2 from "path";

// src/lib/shopCatalog.ts
var SHOP_CATALOG = [
  {
    id: "shop_pita_pink",
    slug: "pita-pink",
    name: "Pita Pink Klasik",
    description: "Pita satin pink khas Frogy agar semangat belajar selalu ceria.",
    category: "Hat",
    price: 40,
    imageUrl: "svg:pita-pink"
  },
  {
    id: "shop_topi_wisuda",
    slug: "topi-wisuda",
    name: "Topi Wisuda Sarjana",
    description: "Simbol tekad lulus tepat waktu dengan IPK gemilang.",
    category: "Hat",
    price: 120,
    imageUrl: "svg:topi-wisuda"
  },
  {
    id: "shop_mahkota_pink",
    slug: "mahkota-pink",
    name: "Mahkota Raja Belajar",
    description: "Mahkota emas bertahtakan permata pink untuk juara leaderboard.",
    category: "Hat",
    price: 220,
    imageUrl: "svg:mahkota-pink"
  },
  {
    id: "shop_headphone_lofi",
    slug: "headphone-lofi",
    name: "Headphone Lo-Fi Beats",
    description: "Teman setia sesi belajar malam dengan irama lo-fi menenangkan.",
    category: "Hat",
    price: 150,
    imageUrl: "svg:headphone-lofi"
  },
  {
    id: "shop_baret_seni",
    slug: "baret-seni",
    name: "Baret Seniman",
    description: "Gaya klasik untuk mahasiswa desain, arsitektur, dan sastra.",
    category: "Hat",
    price: 90,
    imageUrl: "svg:baret-seni"
  },
  {
    id: "shop_kacamata_bulat",
    slug: "kacamata-bulat",
    name: "Kacamata Bulat Akademis",
    description: "Bingkai tipis elegan untuk tampilan kutu buku yang fokus.",
    category: "Glasses",
    price: 75,
    imageUrl: "svg:kacamata-bulat"
  },
  {
    id: "shop_kacamata_bintang",
    slug: "kacamata-bintang",
    name: "Kacamata Bintang Pink",
    description: "Percaya diri penuh saat presentasi tugas besar di kelas.",
    category: "Glasses",
    price: 130,
    imageUrl: "svg:kacamata-bintang"
  },
  {
    id: "shop_kacamata_pixel",
    slug: "kacamata-pixel",
    name: "Kacamata Pixel Fokus",
    description: "Mode fokus anti-distraksi ala developer dan gamer produktif.",
    category: "Glasses",
    price: 160,
    imageUrl: "svg:kacamata-pixel"
  },
  {
    id: "shop_bg_teratai",
    slug: "bg-teratai",
    name: "Kolam Teratai Tenang",
    description: "Suasana pagi sejuk dengan daun teratai dan riak air tenang.",
    category: "Background",
    price: 80,
    imageUrl: "svg:bg-teratai"
  },
  {
    id: "shop_bg_sakura",
    slug: "bg-sakura",
    name: "Taman Sakura Pink",
    description: "Kelopak bunga sakura bermekaran menemani catatan harianmu.",
    category: "Background",
    price: 140,
    imageUrl: "svg:bg-sakura"
  },
  {
    id: "shop_bg_perpustakaan",
    slug: "bg-perpustakaan",
    name: "Perpustakaan Senja",
    description: "Lampu meja hangat di sudut perpustakaan favorit kampus.",
    category: "Background",
    price: 170,
    imageUrl: "svg:bg-perpustakaan"
  },
  {
    id: "shop_mascot_frogy",
    slug: "frogy",
    name: "Frogy Si Katak",
    description: "Maskot katak ikonik Animal Study yang ceria menemani belajarmu setiap hari.",
    category: "Mascot",
    price: 0,
    imageUrl: "svg:mascot-frogy"
  },
  {
    id: "shop_mascot_neko",
    slug: "neko",
    name: "Mochi Si Kucing",
    description: "Kucing jahe hangat dengan telinga runcing dan kumis manis pencinta catatan rapi.",
    category: "Mascot",
    price: 110,
    imageUrl: "svg:mascot-neko"
  },
  {
    id: "shop_mascot_shiba",
    slug: "shiba",
    name: "Koko Si Shiba Inu",
    description: "Shiba Inu setia berpipi krem yang selalu siap menjaga konsistensi streak harianmu.",
    category: "Mascot",
    price: 130,
    imageUrl: "svg:mascot-shiba"
  },
  {
    id: "shop_mascot_usagi",
    slug: "usagi",
    name: "Mimi Si Kelinci",
    description: "Kelinci putih lembut bertelinga panjang yang penuh energi saat menuntaskan tugas.",
    category: "Mascot",
    price: 140,
    imageUrl: "svg:mascot-usagi"
  },
  {
    id: "shop_mascot_kuma",
    slug: "kuma",
    name: "Berry Si Beruang",
    description: "Beruang cokelat kalem bertelinga bulat yang cocok untuk sesi membaca maraton.",
    category: "Mascot",
    price: 150,
    imageUrl: "svg:mascot-kuma"
  },
  {
    id: "shop_mascot_panda",
    slug: "panda",
    name: "Boba Si Panda",
    description: "Panda bulat menggemaskan yang gemar menemani fokus di malam hari dengan lofi beats.",
    category: "Mascot",
    price: 160,
    imageUrl: "svg:mascot-panda"
  },
  {
    id: "shop_mascot_fukurou",
    slug: "fukurou",
    name: "Hoot Si Burung Hantu",
    description: "Burung hantu bijak bernuansa malam untuk mahasiswa pencinta studi larut malam.",
    category: "Mascot",
    price: 175,
    imageUrl: "svg:mascot-fukurou"
  },
  {
    id: "shop_mascot_kitsune",
    slug: "kitsune",
    name: "Sora Si Rubah",
    description: "Rubah jingga cerdas bertelinga putih yang gesit menaklukkan kuis dan deadline.",
    category: "Mascot",
    price: 200,
    imageUrl: "svg:mascot-kitsune"
  },
  {
    id: "shop_streak_freeze",
    slug: "streak-freeze",
    name: "Streak Freeze",
    description: "Pelindung streak otomatis untuk 1 hari absen belajar agar streak harianmu tetap aman.",
    category: "Utility",
    price: 100,
    imageUrl: "svg:streak-freeze"
  }
];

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

// api/_lib/demoData.ts
var nowIso = () => (/* @__PURE__ */ new Date()).toISOString();
function getDemoBundle() {
  const ts = nowIso();
  const demoUser = {
    id: "demo_preview_user",
    name: "Tamu AnimalStudy (Demo)",
    email: "",
    xp: 420,
    coins: 280,
    streakCount: 5,
    streakFreezes: 1,
    longestStreak: 5,
    totalFocusMinutes: 145,
    campus: "Universitas Indonesia",
    classGroup: "Ilmu Komputer",
    referralCode: null,
    referredBy: null,
    referralCount: 0,
    lastActiveDate: ts.slice(0, 10),
    equippedItem: "pita-pink",
    equippedHat: "pita-pink",
    equippedGlasses: null,
    equippedBackground: "bg-teratai",
    equippedMascot: "frogy",
    level: 2,
    xpInCurrentLevel: 170,
    xpForNextLevel: 250
  };
  const folders = [
    {
      id: "demo_folder_algo",
      name: "Algoritma & Struktur Data",
      color: "#3E7B58",
      userId: demoUser.id,
      createdAt: ts,
      fileCount: 2,
      completedCount: 1
    },
    {
      id: "demo_folder_calc",
      name: "Kalkulus Lanjut",
      color: "#2B8A9E",
      userId: demoUser.id,
      createdAt: ts,
      fileCount: 1,
      completedCount: 0
    },
    {
      id: "demo_folder_uiux",
      name: "Desain UI/UX",
      color: "#FF4081",
      userId: demoUser.id,
      createdAt: ts,
      fileCount: 1,
      completedCount: 1
    }
  ];
  const files = [
    {
      id: "demo_file_dijkstra",
      title: "Modul 04: Graf & Algoritma Dijkstra",
      fileUrl: "/uploads/modul-04-graf-dijkstra.pdf",
      fileType: "PDF",
      fileSize: 4200,
      status: "IN_PROGRESS",
      notes: "## Ringkasan Kunci\n- Dijkstra valid untuk bobot sisi non-negatif (`w >= 0`).\n- Kompleksitas dengan Binary Heap: `O((V + E) log V)`.",
      contentText: "# Modul 04: Graf & Algoritma Dijkstra\n\n## 1. Definisi Graf Berbobot\nGraf berbobot dinyatakan sebagai **G = (V, E)** di mana setiap sisi *(u, v)* memiliki bobot non-negatif **w(u, v) >= 0**.",
      folderId: "demo_folder_algo",
      folderName: "Algoritma & Struktur Data",
      folderColor: "#3E7B58",
      userId: demoUser.id,
      createdAt: ts,
      updatedAt: ts
    },
    {
      id: "demo_file_calc",
      title: "Rangkuman Integral Lipat Dua & Koordinat Polar",
      fileUrl: "/uploads/kalkulus-integral-lipat-dua.pdf",
      fileType: "PDF",
      fileSize: 3800,
      status: "UNREAD",
      notes: "",
      contentText: "# Rangkuman Integral Lipat Dua & Koordinat Polar\n\n## Teorema Fubini\nJika `f(x, y)` kontinu pada persegi panjang `R`, urutan integrasi `dx` dan `dy` dapat ditukar.",
      folderId: "demo_folder_calc",
      folderName: "Kalkulus Lanjut",
      folderColor: "#2B8A9E",
      userId: demoUser.id,
      createdAt: ts,
      updatedAt: ts
    },
    {
      id: "demo_file_uiux",
      title: "Prinsip Hierarki Visual & Sistem Grid Bento",
      fileUrl: "/uploads/panduan-hierarchy-tipografi.pdf",
      fileType: "PDF",
      fileSize: 3600,
      status: "COMPLETED",
      notes: "Disiplin warna 60-30-10 menjaga fokus visual pada tombol aksi utama.",
      contentText: "# Prinsip Hierarki Visual & Sistem Grid Bento\n\n- **60% Kanvas Netral**\n- **30% Permukaan Struktural**\n- **10% Warna Aksen Utama**",
      folderId: "demo_folder_uiux",
      folderName: "Desain UI/UX",
      folderColor: "#FF4081",
      userId: demoUser.id,
      createdAt: ts,
      updatedAt: ts
    }
  ];
  const quests = [
    {
      id: "demo_q_checkin",
      title: "Klaim bonus kehadiran belajar hari ini",
      questKey: "daily_checkin",
      targetCount: 1,
      currentCount: 0,
      xpReward: 25,
      coinReward: 15,
      isCompleted: false,
      date: ts.slice(0, 10)
    },
    {
      id: "demo_q_complete",
      title: "Selesaikan 2 materi atau tugas hari ini",
      questKey: "complete_file",
      targetCount: 2,
      currentCount: 1,
      xpReward: 60,
      coinReward: 30,
      isCompleted: false,
      date: ts.slice(0, 10)
    },
    {
      id: "demo_q_focus",
      title: "Tuntaskan 1 Sesi Fokus Belajar bersama maskot",
      questKey: "focus_sprint",
      targetCount: 1,
      currentCount: 0,
      xpReward: 55,
      coinReward: 25,
      isCompleted: false,
      date: ts.slice(0, 10)
    }
  ];
  const shopItems = SHOP_CATALOG.map((item) => ({
    ...item,
    owned: item.slug === "frogy" || item.slug === "pita-pink" || item.slug === "bg-teratai",
    equipped: item.slug === "frogy" || item.slug === "pita-pink" || item.slug === "bg-teratai"
  }));
  const leaderboard = [
    {
      rank: 1,
      id: "demo_top_1",
      name: "Raka Pratama",
      xp: 1240,
      level: 5,
      streakCount: 14,
      completedFiles: 12,
      campus: "ITB",
      classGroup: "Teknik Informatika",
      weeklyFocusMinutes: 310,
      equippedHat: "mahkota-pink",
      equippedGlasses: "kacamata-bulat",
      equippedBackground: "bg-sakura",
      equippedMascot: "fukurou",
      isCurrentUser: false
    },
    {
      rank: 2,
      id: "demo_top_2",
      name: "Salsa Maharani",
      xp: 890,
      level: 4,
      streakCount: 9,
      completedFiles: 8,
      campus: "UGM",
      classGroup: "Sistem Informasi",
      weeklyFocusMinutes: 215,
      equippedHat: "pita-pink",
      equippedGlasses: null,
      equippedBackground: "bg-teratai",
      equippedMascot: "neko",
      isCurrentUser: false
    },
    {
      rank: 3,
      id: demoUser.id,
      name: demoUser.name,
      xp: demoUser.xp,
      level: demoUser.level,
      streakCount: demoUser.streakCount,
      completedFiles: 1,
      campus: demoUser.campus,
      classGroup: demoUser.classGroup,
      weeklyFocusMinutes: 145,
      equippedHat: demoUser.equippedHat,
      equippedGlasses: null,
      equippedBackground: demoUser.equippedBackground,
      equippedMascot: demoUser.equippedMascot,
      isCurrentUser: true
    }
  ];
  const lobbyPresence = [
    {
      id: "demo_buddy_1",
      name: "Mochi & Raka",
      zoneId: "library",
      seatIndex: 1,
      statusText: "Membaca Modul Algoritma Graf",
      activeFileId: null,
      activeFileTitle: null,
      focusMinutes: 25,
      focusEndsAt: null,
      isFocusing: true,
      mood: "studying",
      equippedHat: "graduation-cap",
      equippedGlasses: "reading-glasses",
      equippedBackground: null,
      equippedMascot: "cat",
      cheerCount: 4,
      updatedAt: ts,
      isCurrentUser: false
    },
    {
      id: "demo_buddy_2",
      name: "Boba & Salsa",
      zoneId: "sakura",
      seatIndex: 3,
      statusText: "Review Kalkulus Lanjut",
      activeFileId: null,
      activeFileTitle: null,
      focusMinutes: 50,
      focusEndsAt: null,
      isFocusing: true,
      mood: "happy",
      equippedHat: "sakura-blossom",
      equippedGlasses: null,
      equippedBackground: null,
      equippedMascot: "bunny",
      cheerCount: 7,
      updatedAt: ts,
      isCurrentUser: false
    }
  ];
  return {
    isDemo: true,
    user: demoUser,
    folders,
    files,
    quests,
    shopItems,
    leaderboard,
    lobbyPresence,
    stats: {
      totalFiles: files.length,
      completedFiles: 1,
      inProgressFiles: 1,
      unreadFiles: 1
    }
  };
}

// api/_lib/economy.ts
var XP_PER_LEVEL = 250;
var FILE_COMPLETE_REWARD = {
  xp: 50,
  coins: 20
};
var QUEST_REWARD_CONFIG = {
  daily_checkin: {
    title: "Klaim bonus kehadiran belajar hari ini",
    targetCount: 1,
    xpReward: 25,
    coinReward: 15
  },
  complete_file: {
    title: "Selesaikan 2 materi atau tugas hari ini",
    targetCount: 2,
    xpReward: 60,
    coinReward: 30
  },
  upload_file: {
    title: "Unggah file atau buat 1 catatan materi baru",
    targetCount: 1,
    xpReward: 40,
    coinReward: 20
  },
  save_notes: {
    title: "Tulis dan simpan catatan di Mode Viewer",
    targetCount: 1,
    xpReward: 35,
    coinReward: 15
  },
  create_folder: {
    title: "Buat 1 folder mata kuliah baru di Study Drive",
    targetCount: 1,
    xpReward: 30,
    coinReward: 15
  },
  customize_frogy: {
    title: "Beli atau pasang aksesoris di Toko Maskot",
    targetCount: 1,
    xpReward: 35,
    coinReward: 20
  },
  focus_sprint: {
    title: "Tuntaskan 1 Sesi Fokus Belajar bersama maskot",
    targetCount: 1,
    xpReward: 55,
    coinReward: 25
  }
};
var FOCUS_SESSION_TOLERANCE_MS = 15e3;
var MAX_DAILY_FOCUS_REWARDS = 8;
var MAX_DAILY_ARENA_XP = 600;
var MAX_DAILY_ARENA_COINS = 300;
function computeServerFocusReward(durationMinutes) {
  const safeMins = Math.max(1, Math.min(180, Math.round(durationMinutes)));
  const xp = Math.min(150, Math.max(15, Math.round(safeMins * 2)));
  const coins = Math.min(80, Math.max(8, Math.round(safeMins * 1)));
  return { xp, coins };
}
function computeServerArenaReward(input) {
  const safeTotal = Math.max(1, Math.min(40, Math.round(input.totalItems)));
  const safeCorrect = Math.max(0, Math.min(safeTotal, Math.round(input.correctCount)));
  if (input.mode === "flashcards") {
    return {
      xp: Math.min(80, 10 + Math.min(15, safeCorrect) * 2),
      coins: Math.min(40, 5 + Math.min(15, safeCorrect))
    };
  }
  if (input.mode === "hunter" || input.mode === "boss") {
    const defeated = Boolean(input.hunterDefeated ?? input.bossDefeated);
    const victoryBonusXp = defeated ? 70 : 15;
    const victoryBonusCoins = defeated ? 35 : 8;
    return {
      xp: Math.min(200, victoryBonusXp + safeCorrect * 6),
      coins: Math.min(110, victoryBonusCoins + safeCorrect * 3)
    };
  }
  return {
    xp: Math.min(180, 15 + safeCorrect * 8),
    coins: Math.min(90, 8 + safeCorrect * 4)
  };
}
function calcLevel(xp) {
  const safeXp = Math.max(0, Math.floor(xp));
  return {
    level: Math.floor(safeXp / XP_PER_LEVEL) + 1,
    xpInCurrentLevel: safeXp % XP_PER_LEVEL,
    xpForNextLevel: XP_PER_LEVEL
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
function extractClientIp(req) {
  const forwarded = req.headers?.["x-forwarded-for"];
  const raw = Array.isArray(forwarded) ? forwarded[0] : forwarded;
  if (typeof raw === "string" && raw.trim()) {
    return raw.split(",")[0].trim().slice(0, 64);
  }
  return req.socket?.remoteAddress || "unknown";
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

// api/_lib/uploadSecurity.ts
import crypto2 from "crypto";
import path from "path";
import { fileTypeFromBuffer } from "file-type";
var MAX_UPLOAD_BYTES = 20 * 1024 * 1024;
var DISALLOWED_MIME_PREFIXES = [
  "text/html",
  "image/svg",
  "application/javascript",
  "text/javascript",
  "application/x-msdownload",
  "application/x-dosexec",
  "application/x-executable",
  "application/x-elf",
  "application/x-mach-binary",
  "application/x-sh"
];
var DANGEROUS_TEXT_PATTERNS = [
  /<!doctype\s+html/i,
  /<html[\s>]/i,
  /<script[\s>]/i,
  /<svg[\s>]/i,
  /<iframe[\s>]/i,
  /onerror\s*=/i,
  /onload\s*=/i
];
function containsXmlPathInZip(buffer, marker) {
  return buffer.includes(Buffer.from(marker, "ascii"));
}
async function validateUploadedFile(buffer, originalName, claimedMime) {
  if (!buffer || buffer.length === 0) {
    throw new Error("File kosong tidak dapat diunggah.");
  }
  if (buffer.length > MAX_UPLOAD_BYTES) {
    throw new Error("Ukuran file melebihi batas maksimal 20 MB.");
  }
  const ext = path.extname(originalName || "").toLowerCase();
  const normalizedClaimed = (claimedMime || "").toLowerCase();
  for (const blocked of DISALLOWED_MIME_PREFIXES) {
    if (normalizedClaimed.startsWith(blocked)) {
      throw new Error("Jenis file HTML, SVG, skrip, atau executable tidak diizinkan.");
    }
  }
  if ([".html", ".htm", ".svg", ".js", ".mjs", ".cjs", ".exe", ".sh", ".bat", ".dll"].includes(ext)) {
    throw new Error("Ekstensi file tersebut tidak diizinkan demi keamanan.");
  }
  const detected = await fileTypeFromBuffer(buffer);
  const randomId = crypto2.randomUUID();
  if (detected) {
    const mime = detected.mime.toLowerCase();
    if (mime === "application/pdf") {
      return {
        fileType: "PDF",
        mimeType: "application/pdf",
        extension: "pdf",
        storageKey: `${randomId}.pdf`
      };
    }
    if (mime === "image/png" || mime === "image/jpeg" || mime === "image/webp") {
      const safeExt = mime === "image/png" ? "png" : mime === "image/webp" ? "webp" : "jpg";
      return {
        fileType: "IMAGE",
        mimeType: mime,
        extension: safeExt,
        storageKey: `${randomId}.${safeExt}`
      };
    }
    if (mime === "application/vnd.openxmlformats-officedocument.wordprocessingml.document" || mime === "application/zip" && ext === ".docx" && containsXmlPathInZip(buffer, "word/")) {
      return {
        fileType: "DOCX",
        mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        extension: "docx",
        storageKey: `${randomId}.docx`
      };
    }
    if (mime === "application/vnd.openxmlformats-officedocument.presentationml.presentation" || mime === "application/zip" && ext === ".pptx" && containsXmlPathInZip(buffer, "ppt/")) {
      return {
        fileType: "PPTX",
        mimeType: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
        extension: "pptx",
        storageKey: `${randomId}.pptx`
      };
    }
    if (mime === "application/x-cfb" && (ext === ".doc" || ext === ".ppt")) {
      return {
        fileType: ext === ".doc" ? "DOCX" : "PPTX",
        mimeType: ext === ".doc" ? "application/msword" : "application/vnd.ms-powerpoint",
        extension: ext.slice(1),
        storageKey: `${randomId}${ext}`
      };
    }
    throw new Error(
      "Format isi file tidak didukung. Gunakan PDF, DOCX, PPTX, PNG, JPG, WebP, MD, atau TXT."
    );
  }
  if (ext !== ".md" && ext !== ".markdown" && ext !== ".txt") {
    throw new Error("Konten biner file tidak cocok dengan format yang diizinkan.");
  }
  const sample = buffer.subarray(0, Math.min(buffer.length, 64 * 1024));
  if (sample.includes(0)) {
    throw new Error("File teks tidak boleh mengandung data biner.");
  }
  const textSample = sample.toString("utf8");
  for (const pat of DANGEROUS_TEXT_PATTERNS) {
    if (pat.test(textSample)) {
      throw new Error("File teks terdeteksi mengandung markup HTML/SVG atau skrip yang dilarang.");
    }
  }
  const isMd = ext === ".md" || ext === ".markdown";
  return {
    fileType: isMd ? "MD" : "TXT",
    mimeType: isMd ? "text/markdown; charset=utf-8" : "text/plain; charset=utf-8",
    extension: isMd ? "md" : "txt",
    storageKey: `${randomId}.${isMd ? "md" : "txt"}`
  };
}

// api/_handlers/app.ts
var PERSIST_FILE = path2.join("/tmp", "animalstudy-serverless-v2.json");
var PRIVATE_UPLOAD_ROOT = path2.join("/tmp", "animalstudy-private-uploads");
var PUBLIC_SAMPLE_PDFS = /* @__PURE__ */ new Set([
  "modul-04-graf-dijkstra.pdf",
  "catatan-dynamic-programming.pdf",
  "kalkulus-integral-lipat-dua.pdf",
  "panduan-hierarchy-tipografi.pdf",
  "template-essay-argumentatif.pdf",
  "cheatsheet-avl-redblack-tree.pdf"
]);
function getTodayStr() {
  return (/* @__PURE__ */ new Date()).toISOString().slice(0, 10);
}
function getYesterdayStr() {
  return new Date(Date.now() - 864e5).toISOString().slice(0, 10);
}
function createId(prefix) {
  return `${prefix}_${Date.now().toString(36)}_${crypto3.randomBytes(4).toString("hex")}`;
}
function buildDailyQuestsForUser(userId, date) {
  return Object.entries(QUEST_REWARD_CONFIG).map(([questKey, cfg]) => ({
    id: createId("quest"),
    questKey,
    title: cfg.title,
    targetCount: cfg.targetCount,
    currentCount: 0,
    xpReward: cfg.xpReward,
    coinReward: cfg.coinReward,
    isCompleted: false,
    date,
    userId
  }));
}
function createEmptyState() {
  return {
    users: [],
    folders: [],
    files: [],
    quests: [],
    inventory: [],
    workspaces: {},
    townPresence: {},
    transactions: [],
    focusSessions: []
  };
}
function loadState() {
  if (globalThis.__animalStudyServerlessStateV2) {
    return globalThis.__animalStudyServerlessStateV2;
  }
  try {
    if (fs.existsSync(PERSIST_FILE)) {
      const raw = fs.readFileSync(PERSIST_FILE, "utf8");
      const parsed = JSON.parse(raw);
      if (parsed && Array.isArray(parsed.users) && Array.isArray(parsed.files)) {
        const hydrated = {
          users: parsed.users,
          folders: Array.isArray(parsed.folders) ? parsed.folders : [],
          files: parsed.files,
          quests: Array.isArray(parsed.quests) ? parsed.quests : [],
          inventory: Array.isArray(parsed.inventory) ? parsed.inventory : [],
          workspaces: parsed.workspaces || {},
          townPresence: parsed.townPresence || {},
          transactions: Array.isArray(parsed.transactions) ? parsed.transactions : [],
          focusSessions: Array.isArray(parsed.focusSessions) ? parsed.focusSessions : []
        };
        globalThis.__animalStudyServerlessStateV2 = hydrated;
        return hydrated;
      }
    }
  } catch {
  }
  const fresh = createEmptyState();
  globalThis.__animalStudyServerlessStateV2 = fresh;
  saveState(fresh);
  return fresh;
}
function saveState(state) {
  globalThis.__animalStudyServerlessStateV2 = state;
  try {
    fs.writeFileSync(PERSIST_FILE, JSON.stringify(state), "utf8");
  } catch {
  }
}
function recordTx(state, userId, type, xpDelta, coinsDelta, reason) {
  state.transactions.push({
    id: createId("tx"),
    userId,
    type,
    xpDelta: Math.trunc(xpDelta),
    coinsDelta: Math.trunc(coinsDelta),
    reason: reason.slice(0, 180),
    createdAt: (/* @__PURE__ */ new Date()).toISOString()
  });
  if (state.transactions.length > 5e3) {
    state.transactions = state.transactions.slice(-3e3);
  }
}
function ensureUserInState(state, authUser) {
  let found = state.users.find((u) => u.id === authUser.uid);
  if (found) {
    ensureTodayQuests(state, found.id);
    return found;
  }
  const now = (/* @__PURE__ */ new Date()).toISOString();
  const today = getTodayStr();
  found = {
    id: authUser.uid,
    name: authUser.name || "Pelajar AnimalStudy",
    email: authUser.email || "",
    xp: 120,
    coins: 150,
    streakCount: 1,
    streakFreezes: 0,
    lastActiveDate: today,
    equippedItem: "pita-pink",
    equippedHat: "pita-pink",
    equippedGlasses: null,
    equippedBackground: "bg-teratai",
    equippedMascot: "frogy",
    onboardingCompleted: {},
    createdAt: now
  };
  state.users.push(found);
  const fAlgo = createId("folder");
  const fUmum = createId("folder");
  state.folders.push(
    { id: fAlgo, name: "Algoritma & Struktur Data", color: "#3E7B58", userId: found.id, createdAt: now },
    { id: fUmum, name: "Materi Kuliah Umum", color: "#FF4081", userId: found.id, createdAt: now }
  );
  state.files.push({
    id: createId("file"),
    title: "Modul 04: Graf & Algoritma Dijkstra",
    fileUrl: "/uploads/modul-04-graf-dijkstra.pdf",
    fileType: "PDF",
    fileSize: 4200,
    status: "IN_PROGRESS",
    notes: "## Ringkasan Kunci\n- Dijkstra valid untuk bobot non-negatif (`w >= 0`).",
    contentText: "# Modul 04: Graf & Algoritma Dijkstra\n\nGraf berbobot G = (V, E) dengan w(u, v) >= 0.",
    folderId: fAlgo,
    userId: found.id,
    createdAt: now,
    updatedAt: now
  });
  state.inventory.push(
    { id: createId("inv"), userId: found.id, shopItemId: "shop_pita_pink", purchasedAt: now },
    { id: createId("inv"), userId: found.id, shopItemId: "shop_bg_teratai", purchasedAt: now },
    { id: createId("inv"), userId: found.id, shopItemId: "shop_mascot_frogy", purchasedAt: now }
  );
  ensureTodayQuests(state, found.id);
  saveState(state);
  return found;
}
function toPublicUser(u) {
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
    equippedMascot: u.equippedMascot || "frogy",
    onboardingCompleted: u.onboardingCompleted || {},
    level: lvl.level,
    xpInCurrentLevel: lvl.xpInCurrentLevel,
    xpForNextLevel: lvl.xpForNextLevel
  };
}
function ensureTodayQuests(state, userId) {
  const today = getTodayStr();
  let list = state.quests.filter((q) => q.userId === userId && q.date === today);
  if (list.length === 0) {
    const fresh = buildDailyQuestsForUser(userId, today);
    state.quests.push(...fresh);
    list = fresh;
  }
  return list;
}
function advanceDailyQuest(state, userId, questKey, delta = 1) {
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
      recordTx(state, userId, "quest_reward", quest.xpReward, quest.coinReward, `Misi: ${quest.questKey}`);
    }
    return quest;
  }
  return null;
}
function touchUserStreak(state, userId) {
  const user = state.users.find((u) => u.id === userId);
  if (!user) return { streakUpdated: false, newStreak: 0, streakFreezeUsed: false };
  const today = getTodayStr();
  const yesterday = getYesterdayStr();
  const twoDaysAgo = new Date(Date.now() - 2 * 864e5).toISOString().slice(0, 10);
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
function hydrateFolder(state, folder) {
  const matching = state.files.filter((f) => f.userId === folder.userId && f.folderId === folder.id);
  return {
    ...folder,
    fileCount: matching.length,
    completedCount: matching.filter((f) => f.status === "COMPLETED").length
  };
}
function hydrateFile(state, file) {
  const folder = file.folderId ? state.folders.find((f) => f.id === file.folderId) : null;
  const { storageKey: _hiddenStorageKey, ...safeFile } = file;
  return {
    ...safeFile,
    folderName: folder?.name || null,
    folderColor: folder?.color || null
  };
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
function getHeader(req, name) {
  const v = req.headers?.[name.toLowerCase()] ?? req.headers?.[name];
  if (Array.isArray(v)) return String(v[0] || "");
  return typeof v === "string" ? v : "";
}
async function readRawBuffer(req, maxBytes = MAX_UPLOAD_BYTES + 1024 * 1024) {
  if (Buffer.isBuffer(req.body)) return req.body;
  if (typeof req.body === "string") return Buffer.from(req.body, "utf8");
  if (req.readableEnded) return Buffer.alloc(0);
  return await new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on("data", (chunk) => {
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      total += buf.length;
      if (total > maxBytes) {
        reject(new ValidationError("Ukuran permintaan melebihi batas maksimal 20 MB.", 413));
        return;
      }
      chunks.push(buf);
    });
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}
async function readJsonBody(req) {
  if (req.body && typeof req.body === "object" && !Buffer.isBuffer(req.body)) {
    return req.body;
  }
  const buf = await readRawBuffer(req, 15e5);
  const raw = buf.toString("utf8").trim();
  if (!raw) return {};
  try {
    return JSON.parse(raw);
  } catch {
    throw new ValidationError("Format JSON permintaan tidak valid.");
  }
}
function parseSimpleMultipart(rawBuf, contentType) {
  const bMatch = contentType.match(/boundary=(?:"([^"]+)"|([^;]+))/i);
  const boundary = bMatch ? (bMatch[1] || bMatch[2]).trim() : "";
  if (!boundary) return null;
  const boundaryBuf = Buffer.from(`--${boundary}`);
  const parts = [];
  let start = rawBuf.indexOf(boundaryBuf);
  while (start !== -1) {
    const next = rawBuf.indexOf(boundaryBuf, start + boundaryBuf.length);
    if (next === -1) break;
    const partBuf = rawBuf.subarray(start + boundaryBuf.length + 2, next - 2);
    const headerEnd = partBuf.indexOf(Buffer.from("\r\n\r\n"));
    if (headerEnd !== -1) {
      const headersText = partBuf.subarray(0, headerEnd).toString("utf8");
      const data = partBuf.subarray(headerEnd + 4);
      const nameMatch = headersText.match(/name="([^"]+)"/i);
      const fileMatch = headersText.match(/filename="([^"]*)"/i);
      const typeMatch = headersText.match(/Content-Type:\s*([^\r\n]+)/i);
      if (nameMatch) {
        parts.push({
          name: nameMatch[1],
          filename: fileMatch?.[1],
          contentType: typeMatch?.[1]?.trim(),
          data
        });
      }
    }
    start = next;
  }
  return parts;
}
function parseRoute(req) {
  const rawUrl = String(req.url || "/");
  const qIdx = rawUrl.indexOf("?");
  const query = new URLSearchParams(qIdx >= 0 ? rawUrl.slice(qIdx + 1) : "");
  if (req.query && typeof req.query === "object") {
    for (const [k, v] of Object.entries(req.query)) {
      if (k === "__route") continue;
      if (!query.has(k)) {
        query.set(k, Array.isArray(v) ? String(v[0] ?? "") : String(v ?? ""));
      }
    }
  }
  const routeParam = req.query?.__route ?? query.get("__route");
  const explicitRoute = Array.isArray(routeParam) ? routeParam.map(String).join("/") : typeof routeParam === "string" ? routeParam : "";
  const normalizedExplicit = explicitRoute.replace(/^\/+|\/+$/g, "").replace(/^api\/?/i, "").replace(/^\/+|\/+$/g, "");
  if (normalizedExplicit && normalizedExplicit !== "app/handler" && normalizedExplicit !== "handler") {
    return { clean: normalizedExplicit, query };
  }
  const candidateUris = [
    getHeader(req, "x-vercel-original-uri"),
    getHeader(req, "x-forwarded-uri"),
    getHeader(req, "x-invoke-path"),
    getHeader(req, "x-matched-path"),
    rawUrl
  ];
  for (const uri of candidateUris) {
    if (!uri) continue;
    const pathOnly2 = String(uri).split("?")[0] || "";
    const cleaned = pathOnly2.replace(/^\/api\/?/i, "").replace(/^\/+|\/+$/g, "");
    if (cleaned && cleaned !== "app/handler" && cleaned !== "handler") {
      return { clean: cleaned, query };
    }
  }
  const pathOnly = qIdx >= 0 ? rawUrl.slice(0, qIdx) : rawUrl;
  const clean = pathOnly.replace(/^\/api\/?/i, "").replace(/^\/+|\/+$/g, "");
  return { clean, query };
}
function getPrivateUserDir(uid) {
  const safeUid = uid.replace(/[^a-zA-Z0-9_-]/g, "_");
  const dir = path2.join(PRIVATE_UPLOAD_ROOT, safeUid);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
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
    const { clean, query } = parseRoute(req);
    const method = String(req.method || "GET").toUpperCase();
    if (clean === "health" && method === "GET") {
      return sendJson(res, 200, { ok: true, serverless: true, timestamp: (/* @__PURE__ */ new Date()).toISOString() });
    }
    if (clean.startsWith("demo/") || clean === "demo") {
      if (method !== "GET") {
        return sendJson(res, 403, { error: "Mode demo bersifat baca-saja. Silakan masuk untuk menyimpan perubahan." });
      }
      const allowedDemo = await enforceRateLimit("demo", extractClientIp(req), res);
      if (!allowedDemo) return;
      const demo = getDemoBundle();
      if (clean === "demo/dashboard") {
        return sendJson(res, 200, {
          isDemo: true,
          user: demo.user,
          frogyMood: "happy",
          frogyMessage: "Mode Pratinjau Demo aktif. Masuk dengan Google untuk menyimpan progresmu!",
          dailyGoal: { completedToday: 1, targetToday: 2, percent: 50 },
          stats: {
            totalFiles: demo.files.length,
            completedFiles: demo.stats.completedFiles,
            inProgressFiles: demo.stats.inProgressFiles,
            totalFolders: demo.folders.length
          },
          dailyQuests: demo.quests,
          recentFiles: demo.files,
          folders: demo.folders
        });
      }
      if (clean === "demo/files") return sendJson(res, 200, { isDemo: true, files: demo.files });
      if (clean === "demo/folders") return sendJson(res, 200, { isDemo: true, folders: demo.folders });
      if (clean === "demo/shop") return sendJson(res, 200, { isDemo: true, user: demo.user, items: demo.shopItems });
      if (clean === "demo/quests") return sendJson(res, 200, { isDemo: true, quests: demo.quests, user: demo.user });
      if (clean === "demo/leaderboard") return sendJson(res, 200, { isDemo: true, entries: demo.leaderboard });
      if (clean === "demo/lobby/presence") return sendJson(res, 200, { isDemo: true, entries: demo.lobbyPresence });
      return sendJson(res, 200, demo);
    }
    const authUser = await requireUser(req);
    const state = loadState();
    const user = ensureUserInState(state, authUser);
    const userId = user.id;
    if (clean === "auth/me" && method === "GET") {
      return sendJson(res, 200, { user: toPublicUser(user), serverless: true });
    }
    if (clean === "user/onboarding") {
      if (method === "GET") {
        return sendJson(res, 200, { onboardingCompleted: user.onboardingCompleted || {} });
      }
      if (method === "PATCH") {
        const parsed = parseWithSchema(OnboardingFeatureUpdateSchema, await readJsonBody(req));
        const nextMap = { ...user.onboardingCompleted || {} };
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
    if (clean === "account/export" && method === "GET") {
      logSecurityEvent("account_exported", { requestId, uid: userId });
      return sendJson(res, 200, {
        exportedAt: (/* @__PURE__ */ new Date()).toISOString(),
        user: toPublicUser(user),
        folders: state.folders.filter((f) => f.userId === userId),
        files: state.files.filter((f) => f.userId === userId).map((f) => hydrateFile(state, f)),
        transactions: state.transactions.filter((t) => t.userId === userId)
      });
    }
    if (clean === "account" && method === "DELETE") {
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
      }
      saveState(state);
      logSecurityEvent("account_deleted", { requestId, uid: userId });
      return sendJson(res, 200, { deleted: true });
    }
    if (clean === "dashboard" && method === "GET") {
      const quests = ensureTodayQuests(state, userId);
      const userFolders = state.folders.filter((f) => f.userId === userId).map((f) => hydrateFolder(state, f));
      const userFiles = state.files.filter((f) => f.userId === userId).sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()).map((f) => hydrateFile(state, f));
      const completeQuest = quests.find((q) => q.questKey === "complete_file");
      const completedToday = completeQuest?.currentCount ?? 0;
      const targetToday = completeQuest?.targetCount ?? 2;
      return sendJson(res, 200, {
        user: toPublicUser(user),
        frogyMood: completedToday >= targetToday ? "celebrating" : "happy",
        frogyMessage: "Yuk lanjutkan belajarmu hari ini bersama Frogy!",
        dailyGoal: {
          completedToday,
          targetToday,
          percent: Math.min(100, Math.round(completedToday / Math.max(1, targetToday) * 100))
        },
        stats: {
          totalFiles: userFiles.length,
          completedFiles: userFiles.filter((f) => f.status === "COMPLETED").length,
          inProgressFiles: userFiles.filter((f) => f.status === "IN_PROGRESS").length,
          totalFolders: userFolders.length
        },
        dailyQuests: quests,
        recentFiles: userFiles.slice(0, 5),
        folders: userFolders
      });
    }
    if (clean === "folders" && method === "GET") {
      const folders = state.folders.filter((f) => f.userId === userId).map((f) => hydrateFolder(state, f));
      return sendJson(res, 200, { folders });
    }
    if (clean === "folders" && method === "POST") {
      const parsed = parseWithSchema(FolderCreateSchema, await readJsonBody(req));
      const beforeXp = user.xp;
      const beforeCoins = user.coins;
      const beforeLevel = calcLevel(beforeXp).level;
      const folder = {
        id: createId("folder"),
        name: parsed.name,
        color: parsed.color || "#839174",
        userId,
        createdAt: (/* @__PURE__ */ new Date()).toISOString()
      };
      state.folders.push(folder);
      const qBonus = advanceDailyQuest(state, userId, "create_folder", 1);
      saveState(state);
      const afterUser = toPublicUser(user);
      return sendJson(res, 201, {
        folder: { ...folder, fileCount: 0, completedCount: 0 },
        user: afterUser,
        reward: qBonus ? {
          xpGained: afterUser.xp - beforeXp,
          coinsGained: afterUser.coins - beforeCoins,
          streakUpdated: false,
          newStreak: afterUser.streakCount,
          leveledUp: afterUser.level > beforeLevel,
          newLevel: afterUser.level,
          completedQuests: [qBonus]
        } : null
      });
    }
    const folderDelMatch = clean.match(/^folders\/([^/]+)$/);
    if (folderDelMatch && method === "DELETE") {
      const fid = folderDelMatch[1];
      const idx = state.folders.findIndex((f) => f.id === fid && f.userId === userId);
      if (idx === -1) return sendJson(res, 404, { error: "Folder tidak ditemukan." });
      state.folders.splice(idx, 1);
      state.files.forEach((f) => {
        if (f.folderId === fid && f.userId === userId) f.folderId = null;
      });
      saveState(state);
      return sendJson(res, 200, { deleted: true });
    }
    if (clean === "files" && method === "GET") {
      const folderId = query.get("folderId");
      const status = query.get("status");
      const q = (query.get("q") || "").trim().toLowerCase();
      let list = state.files.filter((f) => f.userId === userId);
      if (folderId && folderId !== "all") list = list.filter((f) => f.folderId === folderId);
      if (status && ["UNREAD", "IN_PROGRESS", "COMPLETED"].includes(status)) {
        list = list.filter((f) => f.status === status);
      }
      list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
      let hydrated = list.map((f) => hydrateFile(state, f));
      if (q) {
        hydrated = hydrated.filter(
          (f) => f.title.toLowerCase().includes(q) || f.folderName && f.folderName.toLowerCase().includes(q) || f.fileType.toLowerCase().includes(q)
        );
      }
      return sendJson(res, 200, { files: hydrated });
    }
    if (clean === "files/note" && method === "POST") {
      const parsed = parseWithSchema(NoteCreateSchema, await readJsonBody(req));
      if (parsed.folderId && !state.folders.some((f) => f.id === parsed.folderId && f.userId === userId)) {
        return sendJson(res, 404, { error: "Folder tujuan tidak ditemukan." });
      }
      const beforeXp = user.xp;
      const beforeCoins = user.coins;
      const beforeLevel = calcLevel(beforeXp).level;
      const now = (/* @__PURE__ */ new Date()).toISOString();
      const bodyText = parsed.content?.trim() || `# ${parsed.title}

## Poin Penting
- Tulis ringkasan materi di sini...`;
      const created = {
        id: createId("file"),
        title: parsed.title,
        fileUrl: "#local-study-note",
        fileType: "MD",
        mimeType: "text/markdown; charset=utf-8",
        fileSize: Buffer.byteLength(bodyText, "utf8"),
        status: "IN_PROGRESS",
        notes: bodyText,
        contentText: bodyText,
        folderId: parsed.folderId || null,
        userId,
        createdAt: now,
        updatedAt: now
      };
      state.files.push(created);
      const qBonus = advanceDailyQuest(state, userId, "upload_file", 1);
      saveState(state);
      const afterUser = toPublicUser(user);
      return sendJson(res, 201, {
        file: hydrateFile(state, created),
        user: afterUser,
        reward: qBonus ? {
          xpGained: afterUser.xp - beforeXp,
          coinsGained: afterUser.coins - beforeCoins,
          streakUpdated: false,
          newStreak: afterUser.streakCount,
          leveledUp: afterUser.level > beforeLevel,
          newLevel: afterUser.level,
          completedQuests: [qBonus]
        } : null
      });
    }
    if ((clean === "files/upload" || clean === "files/upload-binary") && method === "POST") {
      const allowed = await enforceRateLimit("upload", userId, res);
      if (!allowed) {
        logSecurityEvent("rate_limited", { requestId, uid: userId, route: clean });
        return;
      }
      const contentType = getHeader(req, "content-type");
      if (!contentType.includes("multipart/form-data")) {
        return sendJson(res, 400, { error: "Unggahan harus menggunakan multipart/form-data." });
      }
      const rawBuf = await readRawBuffer(req);
      const parts = parseSimpleMultipart(rawBuf, contentType) || [];
      const filePart = parts.find((p) => p.filename !== void 0);
      if (!filePart) {
        return sendJson(res, 400, { error: "Silakan pilih file untuk diunggah." });
      }
      let verified;
      try {
        verified = await validateUploadedFile(
          filePart.data,
          filePart.filename || "materi.pdf",
          filePart.contentType
        );
      } catch (err) {
        logSecurityEvent("upload_rejected", {
          requestId,
          uid: userId,
          reason: err?.message || "invalid_file"
        });
        return sendJson(res, 400, {
          error: err?.message || "Jenis atau konten file tidak diizinkan."
        });
      }
      const titlePart = parts.find((p) => p.name === "title");
      const folderPart = parts.find((p) => p.name === "folderId");
      const rawTitle = titlePart ? titlePart.data.toString("utf8").trim() : "";
      const folderId = folderPart ? folderPart.data.toString("utf8").trim() || null : null;
      if (folderId && !state.folders.some((f) => f.id === folderId && f.userId === userId)) {
        return sendJson(res, 404, { error: "Folder tujuan tidak ditemukan." });
      }
      const cleanName = (rawTitle || path2.basename(filePart.filename || "Materi Baru", path2.extname(filePart.filename || "")) || "Materi Baru").slice(0, 160);
      let contentText = "";
      if (verified.fileType === "MD" || verified.fileType === "TXT") {
        contentText = filePart.data.toString("utf8").slice(0, 2e4);
      }
      const privateDir = getPrivateUserDir(userId);
      fs.writeFileSync(path2.join(privateDir, verified.storageKey), filePart.data);
      const newFileId = createId("file");
      const privateUrl = `/api/files/${newFileId}/download`;
      if (clean === "files/upload-binary") {
        return sendJson(res, 201, {
          fileUrl: "#local-indexeddb-blob",
          fileType: verified.fileType,
          fileSize: filePart.data.length,
          contentText,
          originalName: cleanName
        });
      }
      const beforeXp = user.xp;
      const beforeCoins = user.coins;
      const beforeLevel = calcLevel(beforeXp).level;
      const now = (/* @__PURE__ */ new Date()).toISOString();
      const created = {
        id: newFileId,
        title: cleanName,
        fileUrl: privateUrl,
        storageKey: verified.storageKey,
        mimeType: verified.mimeType,
        fileType: verified.fileType,
        fileSize: filePart.data.length,
        status: "UNREAD",
        notes: "",
        contentText,
        folderId,
        userId,
        createdAt: now,
        updatedAt: now
      };
      state.files.push(created);
      const qBonus = advanceDailyQuest(state, userId, "upload_file", 1);
      saveState(state);
      const afterUser = toPublicUser(user);
      return sendJson(res, 201, {
        file: hydrateFile(state, created),
        user: afterUser,
        reward: qBonus ? {
          xpGained: afterUser.xp - beforeXp,
          coinsGained: afterUser.coins - beforeCoins,
          streakUpdated: false,
          newStreak: afterUser.streakCount,
          leveledUp: afterUser.level > beforeLevel,
          newLevel: afterUser.level,
          completedQuests: [qBonus]
        } : null
      });
    }
    const fileDownloadMatch = clean.match(/^files\/([^/]+)\/download$/);
    if (fileDownloadMatch && method === "GET") {
      const fileId = fileDownloadMatch[1];
      const file = state.files.find((f) => f.id === fileId && f.userId === userId);
      if (!file) return sendJson(res, 404, { error: "File materi tidak ditemukan." });
      if (file.fileUrl.startsWith("/uploads/")) {
        const sampleName = path2.basename(file.fileUrl);
        if (!PUBLIC_SAMPLE_PDFS.has(sampleName)) {
          return sendJson(res, 404, { error: "Berkas tidak tersedia." });
        }
        const samplePath = path2.resolve(process.cwd(), "public", "uploads", sampleName);
        if (!fs.existsSync(samplePath)) return sendJson(res, 404, { error: "Berkas tidak ditemukan." });
        const buf2 = fs.readFileSync(samplePath);
        res.setHeader("Content-Type", "application/pdf");
        res.setHeader("Content-Disposition", `inline; filename="${sampleName}"`);
        res.statusCode = 200;
        res.end(buf2);
        return;
      }
      if (!file.storageKey) {
        return sendJson(res, 404, { error: "Berkas fisik tidak ditemukan." });
      }
      const targetPath = path2.join(getPrivateUserDir(userId), path2.basename(file.storageKey));
      if (!fs.existsSync(targetPath)) {
        return sendJson(res, 404, { error: "Berkas tidak ditemukan di penyimpanan." });
      }
      const buf = fs.readFileSync(targetPath);
      const mime = file.mimeType || "application/octet-stream";
      const safeInline = mime === "application/pdf" || mime.startsWith("image/");
      const forceAttach = query.get("download") === "1" || !safeInline;
      const safeDownloadName = file.title.replace(/[^a-zA-Z0-9._ -]/g, "_").slice(0, 100) || "materi";
      res.setHeader("Content-Type", mime);
      res.setHeader(
        "Content-Disposition",
        `${forceAttach ? "attachment" : "inline"}; filename="${safeDownloadName}"`
      );
      res.statusCode = 200;
      res.end(buf);
      return;
    }
    const fileCompleteMatch = clean.match(/^files\/([^/]+)\/complete$/);
    if (fileCompleteMatch && method === "POST") {
      const allowed = await enforceRateLimit("economy", userId, res);
      if (!allowed) return;
      const fileId = fileCompleteMatch[1];
      const file = state.files.find((f) => f.id === fileId && f.userId === userId);
      if (!file) return sendJson(res, 404, { error: "File tidak ditemukan." });
      if (file.status === "COMPLETED") {
        return sendJson(res, 200, {
          file: hydrateFile(state, file),
          user: toPublicUser(user),
          reward: null
        });
      }
      const beforeXp = user.xp;
      const beforeCoins = user.coins;
      const beforeLevel = calcLevel(beforeXp).level;
      file.status = "COMPLETED";
      file.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
      user.xp += FILE_COMPLETE_REWARD.xp;
      user.coins += FILE_COMPLETE_REWARD.coins;
      recordTx(
        state,
        userId,
        "file_complete",
        FILE_COMPLETE_REWARD.xp,
        FILE_COMPLETE_REWARD.coins,
        `Menyelesaikan materi: ${file.title}`
      );
      const streakRes = touchUserStreak(state, userId);
      const completedQuests = [];
      const q = advanceDailyQuest(state, userId, "complete_file", 1);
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
          completedQuests
        }
      });
    }
    const fileSubMatch = clean.match(/^files\/([^/]+)\/(folder|status|notes|workspace)$/);
    if (fileSubMatch) {
      const fileId = fileSubMatch[1];
      const sub = fileSubMatch[2];
      const file = state.files.find((f) => f.id === fileId && f.userId === userId);
      if (!file) {
        logSecurityEvent("ownership_denied", { requestId, uid: userId, resource: `file:${fileId}` });
        return sendJson(res, 404, { error: "File tidak ditemukan." });
      }
      if (sub === "workspace") {
        const wsKey = `${userId}:${fileId}`;
        if (method === "GET") {
          const ws = state.workspaces[wsKey];
          return sendJson(res, 200, {
            pages: Array.isArray(ws?.pages) ? ws.pages : [],
            materialEdit: ws?.materialEdit ?? null
          });
        }
        if (method === "PUT") {
          const raw = await readJsonBody(req);
          const parsed = parseWithSchema(WorkspaceSaveSchema, { pages: raw.pages ?? [] });
          const prev = state.workspaces[wsKey] || { pages: [], materialEdit: null, updatedAt: "" };
          const now = (/* @__PURE__ */ new Date()).toISOString();
          state.workspaces[wsKey] = {
            pages: parsed.pages,
            materialEdit: raw.materialEdit !== void 0 ? raw.materialEdit : prev.materialEdit,
            updatedAt: now
          };
          saveState(state);
          return sendJson(res, 200, { saved: true, updatedAt: now });
        }
      }
      if (sub === "folder" && method === "PATCH") {
        const parsed = parseWithSchema(FileMoveFolderSchema, await readJsonBody(req));
        if (parsed.folderId && !state.folders.some((f) => f.id === parsed.folderId && f.userId === userId)) {
          return sendJson(res, 404, { error: "Folder tujuan tidak ditemukan." });
        }
        file.folderId = parsed.folderId || null;
        file.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
        saveState(state);
        return sendJson(res, 200, { updated: true });
      }
      if (sub === "status" && method === "PATCH") {
        const allowed = await enforceRateLimit("economy", userId, res);
        if (!allowed) return;
        const parsed = parseWithSchema(FileStatusUpdateSchema, await readJsonBody(req));
        const prevStatus = file.status;
        file.status = parsed.status;
        file.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
        let reward = null;
        if (parsed.status === "COMPLETED" && prevStatus !== "COMPLETED") {
          const beforeXp = user.xp;
          const beforeCoins = user.coins;
          const beforeLevel = calcLevel(beforeXp).level;
          user.xp += FILE_COMPLETE_REWARD.xp;
          user.coins += FILE_COMPLETE_REWARD.coins;
          recordTx(
            state,
            userId,
            "file_complete",
            FILE_COMPLETE_REWARD.xp,
            FILE_COMPLETE_REWARD.coins,
            `Menyelesaikan materi: ${file.title}`
          );
          const streakRes = touchUserStreak(state, userId);
          const completedQuests = [];
          const q = advanceDailyQuest(state, userId, "complete_file", 1);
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
            completedQuests
          };
        }
        saveState(state);
        return sendJson(res, 200, {
          file: hydrateFile(state, file),
          user: toPublicUser(user),
          reward
        });
      }
      if (sub === "notes" && method === "PATCH") {
        const parsed = parseWithSchema(FileNotesUpdateSchema, await readJsonBody(req));
        const beforeXp = user.xp;
        const beforeCoins = user.coins;
        const beforeLevel = calcLevel(beforeXp).level;
        const nextStatus = file.status === "UNREAD" && parsed.notes.trim().length > 0 ? "IN_PROGRESS" : file.status;
        file.notes = parsed.notes;
        if (file.fileType === "MD") file.contentText = parsed.notes;
        file.status = nextStatus;
        file.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
        const completedQuests = [];
        if (parsed.notes.trim().length >= 5) {
          const q = advanceDailyQuest(state, userId, "save_notes", 1);
          if (q) completedQuests.push(q);
        }
        saveState(state);
        const afterUser = toPublicUser(user);
        return sendJson(res, 200, {
          savedAt: file.updatedAt,
          status: nextStatus,
          user: afterUser,
          reward: completedQuests.length > 0 ? {
            xpGained: afterUser.xp - beforeXp,
            coinsGained: afterUser.coins - beforeCoins,
            streakUpdated: false,
            newStreak: afterUser.streakCount,
            leveledUp: afterUser.level > beforeLevel,
            newLevel: afterUser.level,
            completedQuests
          } : null
        });
      }
    }
    const fileSingleMatch = clean.match(/^files\/([^/]+)$/);
    if (fileSingleMatch) {
      const fileId = fileSingleMatch[1];
      const idx = state.files.findIndex((f) => f.id === fileId && f.userId === userId);
      if (idx === -1) return sendJson(res, 404, { error: "File materi tidak ditemukan." });
      if (method === "GET") {
        return sendJson(res, 200, { file: hydrateFile(state, state.files[idx]) });
      }
      if (method === "DELETE") {
        const removed = state.files[idx];
        if (removed.storageKey) {
          try {
            fs.unlinkSync(path2.join(getPrivateUserDir(userId), path2.basename(removed.storageKey)));
          } catch {
          }
        }
        state.files.splice(idx, 1);
        saveState(state);
        return sendJson(res, 200, { deleted: true });
      }
    }
    if (clean === "shop" && method === "GET") {
      const ownedSet = new Set(
        state.inventory.filter((i) => i.userId === userId).map((i) => i.shopItemId)
      );
      const activeMascot = user.equippedMascot || "frogy";
      const items = SHOP_CATALOG.map((item) => {
        const isUtility = item.category === "Utility";
        return {
          ...item,
          owned: isUtility ? false : ownedSet.has(item.id) || item.slug === "frogy",
          equipped: !isUtility && (item.category === "Hat" && user.equippedHat === item.slug || item.category === "Glasses" && user.equippedGlasses === item.slug || item.category === "Background" && user.equippedBackground === item.slug || item.category === "Mascot" && activeMascot === item.slug)
        };
      });
      return sendJson(res, 200, { user: toPublicUser(user), items });
    }
    if (clean === "shop/buy" && method === "POST") {
      const allowed = await enforceRateLimit("economy", userId, res);
      if (!allowed) return;
      const parsed = parseWithSchema(ShopBuySchema, await readJsonBody(req));
      const item = SHOP_CATALOG.find((i) => i.id === parsed.itemId);
      if (!item) return sendJson(res, 404, { error: "Item toko tidak ditemukan." });
      const isUtility = item.category === "Utility";
      if (!isUtility) {
        const alreadyOwned = item.slug === "frogy" || state.inventory.some((i) => i.userId === userId && i.shopItemId === item.id);
        if (alreadyOwned) {
          return sendJson(res, 400, { error: "Kamu sudah memiliki aksesoris ini." });
        }
      } else if ((user.streakFreezes ?? 0) >= 5) {
        return sendJson(res, 400, { error: "Stok Streak Freeze sudah penuh (maksimal 5)." });
      }
      if (user.coins < item.price) {
        return sendJson(res, 400, {
          error: `Koin belum cukup. Butuh ${item.price - user.coins} koin lagi.`
        });
      }
      const beforeXp = user.xp;
      const beforeCoinsAfterBuy = user.coins - item.price;
      const beforeLevel = calcLevel(beforeXp).level;
      user.coins -= item.price;
      recordTx(state, userId, "shop_buy", 0, -item.price, `Membeli: ${item.name}`);
      if (isUtility) {
        user.streakFreezes = Math.min(5, (user.streakFreezes ?? 0) + 1);
      } else {
        user.equippedItem = item.slug;
        if (item.category === "Hat") user.equippedHat = item.slug;
        else if (item.category === "Glasses") user.equippedGlasses = item.slug;
        else if (item.category === "Mascot") user.equippedMascot = item.slug;
        else user.equippedBackground = item.slug;
        state.inventory.push({
          id: createId("inv"),
          userId,
          shopItemId: item.id,
          purchasedAt: (/* @__PURE__ */ new Date()).toISOString()
        });
      }
      const q = advanceDailyQuest(state, userId, "customize_frogy", 1);
      saveState(state);
      const afterUser = toPublicUser(user);
      return sendJson(res, 200, {
        purchased: item,
        user: afterUser,
        reward: q ? {
          xpGained: afterUser.xp - beforeXp,
          coinsGained: Math.max(0, afterUser.coins - beforeCoinsAfterBuy),
          streakUpdated: false,
          newStreak: afterUser.streakCount,
          leveledUp: afterUser.level > beforeLevel,
          newLevel: afterUser.level,
          completedQuests: [q]
        } : null
      });
    }
    if (clean === "shop/equip" && method === "POST") {
      const parsed = parseWithSchema(ShopEquipSchema, await readJsonBody(req));
      if (parsed.unequipCategory) {
        if (parsed.unequipCategory === "Hat") user.equippedHat = null;
        else if (parsed.unequipCategory === "Glasses") user.equippedGlasses = null;
        else if (parsed.unequipCategory === "Background") user.equippedBackground = null;
        else if (parsed.unequipCategory === "Mascot") user.equippedMascot = "frogy";
        saveState(state);
        return sendJson(res, 200, { user: toPublicUser(user) });
      }
      const item = SHOP_CATALOG.find((i) => i.id === parsed.itemId);
      if (!item) return sendJson(res, 404, { error: "Item tidak ditemukan." });
      const owned = item.slug === "frogy" || state.inventory.some((i) => i.userId === userId && i.shopItemId === item.id);
      if (!owned) {
        return sendJson(res, 403, { error: "Beli aksesoris ini terlebih dahulu sebelum dipasang." });
      }
      const beforeXp = user.xp;
      const beforeCoins = user.coins;
      const beforeLevel = calcLevel(beforeXp).level;
      user.equippedItem = item.slug;
      if (item.category === "Hat") user.equippedHat = item.slug;
      else if (item.category === "Glasses") user.equippedGlasses = item.slug;
      else if (item.category === "Mascot") user.equippedMascot = item.slug;
      else user.equippedBackground = item.slug;
      const q = advanceDailyQuest(state, userId, "customize_frogy", 1);
      saveState(state);
      const afterUser = toPublicUser(user);
      return sendJson(res, 200, {
        user: afterUser,
        reward: q ? {
          xpGained: afterUser.xp - beforeXp,
          coinsGained: afterUser.coins - beforeCoins,
          streakUpdated: false,
          newStreak: afterUser.streakCount,
          leveledUp: afterUser.level > beforeLevel,
          newLevel: afterUser.level,
          completedQuests: [q]
        } : null
      });
    }
    if (clean === "quests" && method === "GET") {
      const quests = ensureTodayQuests(state, userId);
      return sendJson(res, 200, { quests, user: toPublicUser(user) });
    }
    if (clean === "quests/trigger" && method === "POST") {
      const allowed = await enforceRateLimit("economy", userId, res);
      if (!allowed) return;
      const parsed = parseWithSchema(QuestTriggerSchema, await readJsonBody(req));
      const beforeXp = user.xp;
      const beforeCoins = user.coins;
      const beforeLevel = calcLevel(beforeXp).level;
      const completed = advanceDailyQuest(state, userId, parsed.questKey, 1);
      if (!completed) {
        return sendJson(res, 400, { error: "Misi ini sudah dituntaskan hari ini." });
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
          completedQuests: [completed]
        }
      });
    }
    const questClaimMatch = clean.match(/^quests\/([^/]+)\/claim$/);
    if (questClaimMatch && method === "POST") {
      const allowed = await enforceRateLimit("economy", userId, res);
      if (!allowed) return;
      const questId = questClaimMatch[1];
      const quest = state.quests.find((q) => q.id === questId && q.userId === userId);
      if (!quest) return sendJson(res, 404, { error: "Misi tidak ditemukan." });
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
        reward: completed ? {
          xpGained: afterUser.xp - beforeXp,
          coinsGained: afterUser.coins - beforeCoins,
          streakUpdated: streakResult.streakUpdated,
          newStreak: streakResult.newStreak,
          streakFreezeUsed: streakResult.streakFreezeUsed,
          leveledUp: afterUser.level > beforeLevel,
          newLevel: afterUser.level,
          completedQuests: [completed]
        } : null
      });
    }
    if (clean === "focus/start" && method === "POST") {
      const parsed = parseWithSchema(FocusStartSchema, await readJsonBody(req));
      const session = {
        id: createId("focus"),
        userId,
        durationMinutes: parsed.durationMinutes,
        subjectName: parsed.subjectName || "Umum",
        startedAt: (/* @__PURE__ */ new Date()).toISOString(),
        completedAt: null,
        rewardClaimed: false
      };
      state.focusSessions.push(session);
      saveState(state);
      return sendJson(res, 201, { sessionId: session.id, startedAt: session.startedAt });
    }
    if (clean === "focus/complete" && method === "POST") {
      const allowed = await enforceRateLimit("economy", userId, res);
      if (!allowed) return;
      const parsed = parseWithSchema(FocusCompleteSchema, await readJsonBody(req));
      const session = state.focusSessions.find(
        (s) => s.id === parsed.sessionId && s.userId === userId
      );
      if (!session) return sendJson(res, 404, { error: "Sesi fokus tidak ditemukan." });
      if (session.rewardClaimed) {
        return sendJson(res, 200, { user: toPublicUser(user), reward: null });
      }
      const elapsedMs = Date.now() - new Date(session.startedAt).getTime();
      const requiredMs = session.durationMinutes * 6e4 - FOCUS_SESSION_TOLERANCE_MS;
      if (elapsedMs < requiredMs) {
        return sendJson(res, 400, {
          error: "Sesi fokus belum mencapai durasi minimal yang dipilih."
        });
      }
      const today = getTodayStr();
      const todayCount = state.transactions.filter(
        (t) => t.userId === userId && t.type === "focus_complete" && t.createdAt.startsWith(today)
      ).length;
      if (todayCount >= MAX_DAILY_FOCUS_REWARDS) {
        return sendJson(res, 429, {
          error: "Batas hadiah sesi fokus harian tercapai. Istirahat dulu ya!"
        });
      }
      const grant = computeServerFocusReward(session.durationMinutes);
      const beforeXp = user.xp;
      const beforeCoins = user.coins;
      const beforeLevel = calcLevel(beforeXp).level;
      session.completedAt = (/* @__PURE__ */ new Date()).toISOString();
      session.rewardClaimed = true;
      user.xp += grant.xp;
      user.coins += grant.coins;
      recordTx(
        state,
        userId,
        "focus_complete",
        grant.xp,
        grant.coins,
        `Sesi fokus ${session.durationMinutes}m (${session.subjectName})`
      );
      const streakRes = touchUserStreak(state, userId);
      const completedQuests = [];
      const q = advanceDailyQuest(state, userId, "focus_sprint", 1);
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
          completedQuests
        }
      });
    }
    if (clean === "leaderboard" && method === "GET") {
      const sorted = [...state.users].sort(
        (a, b) => b.xp !== a.xp ? b.xp - a.xp : b.streakCount - a.streakCount
      );
      const entries = sorted.map((u, idx) => ({
        rank: idx + 1,
        id: u.id === userId ? u.id : `scholar_${idx + 1}`,
        name: u.name,
        xp: u.xp,
        level: calcLevel(u.xp).level,
        streakCount: u.streakCount,
        completedFiles: state.files.filter((f) => f.userId === u.id && f.status === "COMPLETED").length,
        equippedHat: u.equippedHat,
        equippedGlasses: u.equippedGlasses,
        equippedBackground: u.equippedBackground,
        equippedMascot: u.equippedMascot ?? "frogy",
        isCurrentUser: u.id === userId
      }));
      return sendJson(res, 200, { entries });
    }
    if (clean === "arena/reward" && method === "POST") {
      const allowed = await enforceRateLimit("economy", userId, res);
      if (!allowed) return;
      const parsed = parseWithSchema(ArenaRewardSchema, await readJsonBody(req));
      const grant = computeServerArenaReward(parsed);
      const today = getTodayStr();
      const todayArenaTxs = state.transactions.filter(
        (t) => t.userId === userId && t.type === "arena_reward" && t.createdAt.startsWith(today)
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
        "arena_reward",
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
          completedQuests: []
        }
      });
    }
    if (clean === "lobby/presence") {
      if (method === "GET") {
        const entries = Object.values(state.townPresence).map((entry) => ({ ...entry, isCurrentUser: entry.id === userId })).sort(
          (a, b) => new Date(String(b.updatedAt || 0)).getTime() - new Date(String(a.updatedAt || 0)).getTime()
        );
        return sendJson(res, 200, { entries });
      }
      if (method === "POST") {
        const parsed = parseWithSchema(LobbyPresenceSchema, await readJsonBody(req));
        const existing = state.townPresence[userId];
        const entry = {
          id: userId,
          name: user.name,
          zoneId: parsed.zoneId || "library",
          seatIndex: parsed.seatIndex ?? 0,
          statusText: parsed.statusText || "",
          activeFileId: parsed.activeFileId ?? null,
          activeFileTitle: parsed.activeFileTitle ?? null,
          focusMinutes: parsed.focusMinutes ?? 25,
          focusEndsAt: parsed.focusEndsAt ?? null,
          isFocusing: Boolean(parsed.isFocusing),
          mood: parsed.mood || "happy",
          equippedHat: user.equippedHat ?? null,
          equippedGlasses: user.equippedGlasses ?? null,
          equippedBackground: user.equippedBackground ?? null,
          equippedMascot: user.equippedMascot ?? "frogy",
          cheerCount: existing?.cheerCount ?? 0,
          updatedAt: (/* @__PURE__ */ new Date()).toISOString()
        };
        state.townPresence[userId] = entry;
        saveState(state);
        return sendJson(res, 200, { entry: { ...entry, isCurrentUser: true } });
      }
      if (method === "DELETE") {
        delete state.townPresence[userId];
        saveState(state);
        return sendJson(res, 200, { ok: true });
      }
    }
    const cheerMatch = clean.match(/^lobby\/presence\/([^/]+)\/cheer$/);
    if (cheerMatch && method === "POST") {
      const targetId = cheerMatch[1];
      const existing = state.townPresence[targetId];
      if (!existing) return sendJson(res, 404, { error: "Pelajar tidak lagi di FocusTown." });
      existing.cheerCount = (existing.cheerCount || 0) + 1;
      existing.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
      saveState(state);
      return sendJson(res, 200, { entry: existing });
    }
    return sendJson(res, 404, { error: `Endpoint /api/${clean} tidak ditemukan.` });
  } catch (err) {
    return sendSafeError(res, err, requestId);
  }
}
export {
  handler as default
};
