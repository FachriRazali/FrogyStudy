import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

// 100% self-contained Vercel Serverless handler for core FrogyStudy endpoints
// (Zero ../ relative imports so Vercel bundles reliably)

const JWT_SECRET = process.env.JWT_SECRET || 'frogystudy-local-dev-secret-2026';
const DEFAULT_USER_ID = 'user_nadia_01';
const PERSIST_FILE = path.join('/tmp', 'frogystudy-serverless-v1.json');

interface StoredUser {
  id: string;
  name: string;
  email: string;
  passwordHash: string;
  xp: number;
  coins: number;
  streakCount: number;
  streakFreezes?: number;
  lastActiveDate: string;
  equippedItem: string;
  equippedHat: string | null;
  equippedGlasses: string | null;
  equippedBackground: string | null;
  equippedMascot: string;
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

interface StoredShopItem {
  id: string;
  slug: string;
  name: string;
  description: string;
  category: 'Hat' | 'Glasses' | 'Background' | 'Mascot' | 'Utility';
  price: number;
  imageUrl: string;
}

interface AppState {
  users: StoredUser[];
  folders: StoredFolder[];
  files: StoredFile[];
  quests: StoredQuest[];
  inventory: Array<{ id: string; userId: string; shopItemId: string; purchasedAt: string }>;
  workspaces: Record<string, { pages: unknown[]; materialEdit: unknown; updatedAt: string }>;
  townPresence: Record<string, any>;
}

const SHOP_CATALOG: StoredShopItem[] = [
  {
    id: 'shop_pita_pink',
    slug: 'pita-pink',
    name: 'Pita Pink Klasik',
    description: 'Pita satin pink khas Frogy agar semangat belajar selalu ceria.',
    category: 'Hat',
    price: 40,
    imageUrl: 'svg:pita-pink',
  },
  {
    id: 'shop_topi_wisuda',
    slug: 'topi-wisuda',
    name: 'Topi Wisuda Sarjana',
    description: 'Simbol tekad lulus tepat waktu dengan IPK gemilang.',
    category: 'Hat',
    price: 120,
    imageUrl: 'svg:topi-wisuda',
  },
  {
    id: 'shop_mahkota_pink',
    slug: 'mahkota-pink',
    name: 'Mahkota Raja Belajar',
    description: 'Mahkota emas bertahtakan permata pink untuk juara leaderboard.',
    category: 'Hat',
    price: 220,
    imageUrl: 'svg:mahkota-pink',
  },
  {
    id: 'shop_headphone_lofi',
    slug: 'headphone-lofi',
    name: 'Headphone Lo-Fi Beats',
    description: 'Teman setia sesi belajar malam dengan irama lo-fi menenangkan.',
    category: 'Hat',
    price: 150,
    imageUrl: 'svg:headphone-lofi',
  },
  {
    id: 'shop_baret_seni',
    slug: 'baret-seni',
    name: 'Baret Seniman',
    description: 'Gaya klasik untuk mahasiswa desain, arsitektur, dan sastra.',
    category: 'Hat',
    price: 90,
    imageUrl: 'svg:baret-seni',
  },
  {
    id: 'shop_kacamata_bulat',
    slug: 'kacamata-bulat',
    name: 'Kacamata Bulat Akademis',
    description: 'Bingkai tipis elegan untuk tampilan kutu buku yang fokus.',
    category: 'Glasses',
    price: 75,
    imageUrl: 'svg:kacamata-bulat',
  },
  {
    id: 'shop_kacamata_bintang',
    slug: 'kacamata-bintang',
    name: 'Kacamata Bintang Pink',
    description: 'Percaya diri penuh saat presentasi tugas besar di kelas.',
    category: 'Glasses',
    price: 130,
    imageUrl: 'svg:kacamata-bintang',
  },
  {
    id: 'shop_kacamata_pixel',
    slug: 'kacamata-pixel',
    name: 'Kacamata Pixel Fokus',
    description: 'Mode fokus anti-distraksi ala developer dan gamer produktif.',
    category: 'Glasses',
    price: 160,
    imageUrl: 'svg:kacamata-pixel',
  },
  {
    id: 'shop_bg_teratai',
    slug: 'bg-teratai',
    name: 'Kolam Teratai Tenang',
    description: 'Suasana pagi sejuk dengan daun teratai dan riak air tenang.',
    category: 'Background',
    price: 80,
    imageUrl: 'svg:bg-teratai',
  },
  {
    id: 'shop_bg_sakura',
    slug: 'bg-sakura',
    name: 'Taman Sakura Pink',
    description: 'Kelopak bunga sakura bermekaran menemani catatan harianmu.',
    category: 'Background',
    price: 140,
    imageUrl: 'svg:bg-sakura',
  },
  {
    id: 'shop_bg_perpustakaan',
    slug: 'bg-perpustakaan',
    name: 'Perpustakaan Senja',
    description: 'Lampu meja hangat di sudut perpustakaan favorit kampus.',
    category: 'Background',
    price: 170,
    imageUrl: 'svg:bg-perpustakaan',
  },
  {
    id: 'shop_mascot_frogy',
    slug: 'frogy',
    name: 'Frogy Si Katak',
    description: 'Maskot katak ikonik FrogyStudy yang ceria menemani belajarmu setiap hari.',
    category: 'Mascot',
    price: 0,
    imageUrl: 'svg:mascot-frogy',
  },
  {
    id: 'shop_mascot_neko',
    slug: 'neko',
    name: 'Mochi Si Kucing',
    description: 'Kucing jahe hangat dengan telinga runcing dan kumis manis pencinta catatan rapi.',
    category: 'Mascot',
    price: 110,
    imageUrl: 'svg:mascot-neko',
  },
  {
    id: 'shop_mascot_shiba',
    slug: 'shiba',
    name: 'Koko Si Shiba Inu',
    description: 'Shiba Inu setia berpipi krem yang selalu siap menjaga konsistensi streak harianmu.',
    category: 'Mascot',
    price: 130,
    imageUrl: 'svg:mascot-shiba',
  },
  {
    id: 'shop_mascot_usagi',
    slug: 'usagi',
    name: 'Mimi Si Kelinci',
    description: 'Kelinci putih lembut bertelinga panjang yang penuh energi saat menuntaskan tugas.',
    category: 'Mascot',
    price: 140,
    imageUrl: 'svg:mascot-usagi',
  },
  {
    id: 'shop_mascot_kuma',
    slug: 'kuma',
    name: 'Berry Si Beruang',
    description: 'Beruang cokelat kalem bertelinga bulat yang cocok untuk sesi membaca maraton.',
    category: 'Mascot',
    price: 150,
    imageUrl: 'svg:mascot-kuma',
  },
  {
    id: 'shop_mascot_panda',
    slug: 'panda',
    name: 'Boba Si Panda',
    description: 'Panda bulat menggemaskan yang gemar menemani fokus di malam hari dengan lofi beats.',
    category: 'Mascot',
    price: 160,
    imageUrl: 'svg:mascot-panda',
  },
  {
    id: 'shop_mascot_fukurou',
    slug: 'fukurou',
    name: 'Hoot Si Burung Hantu',
    description: 'Burung hantu bijak bernuansa malam untuk mahasiswa pencinta studi larut malam.',
    category: 'Mascot',
    price: 175,
    imageUrl: 'svg:mascot-fukurou',
  },
  {
    id: 'shop_mascot_kitsune',
    slug: 'kitsune',
    name: 'Sora Si Rubah',
    description: 'Rubah jingga cerdas bertelinga putih yang gesit menaklukkan kuis dan deadline.',
    category: 'Mascot',
    price: 200,
    imageUrl: 'svg:mascot-kitsune',
  },
  {
    id: 'shop_streak_freeze',
    slug: 'streak-freeze',
    name: 'Streak Freeze',
    description: 'Pelindung streak otomatis untuk 1 hari absen belajar agar streak harianmu tetap aman.',
    category: 'Utility',
    price: 100,
    imageUrl: 'svg:streak-freeze',
  },
];

function getTodayStr(): string {
  return new Date().toISOString().slice(0, 10);
}

function getYesterdayStr(): string {
  return new Date(Date.now() - 86400000).toISOString().slice(0, 10);
}

function createId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${crypto.randomBytes(3).toString('hex')}`;
}

function calculateLevel(xp: number) {
  let level = 1;
  let remaining = Math.max(0, xp);
  let required = 150;
  while (remaining >= required) {
    remaining -= required;
    level += 1;
    required = Math.round(150 * Math.pow(1.28, level - 1));
  }
  return { level, xpInCurrentLevel: remaining, xpForNextLevel: required };
}

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(8).toString('hex');
  const hash = crypto.scryptSync(password, salt, 32).toString('hex');
  return `${salt}:${hash}`;
}

function verifyPassword(password: string, stored: string): boolean {
  const [salt, hash] = stored.split(':');
  if (!salt || !hash) return false;
  const candidate = crypto.scryptSync(password, salt, 32).toString('hex');
  return crypto.timingSafeEqual(Buffer.from(hash, 'hex'), Buffer.from(candidate, 'hex'));
}

function signToken(userId: string): string {
  const payload = Buffer.from(
    JSON.stringify({ userId, exp: Date.now() + 14 * 86400000 })
  ).toString('base64url');
  const sig = crypto.createHmac('sha256', JWT_SECRET).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function verifyToken(token: string): { userId: string } | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 2) return null;
    const [payload, sig] = parts;
    const expected = crypto.createHmac('sha256', JWT_SECRET).update(payload).digest('base64url');
    if (sig !== expected) return null;
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (!parsed?.userId || (parsed.exp && Number(parsed.exp) < Date.now())) return null;
    return { userId: String(parsed.userId) };
  } catch {
    return null;
  }
}

function buildDailyQuestsForUser(userId: string, date: string): StoredQuest[] {
  return [
    {
      id: createId('quest'),
      questKey: 'daily_checkin',
      title: 'Klaim bonus kehadiran belajar hari ini',
      targetCount: 1,
      currentCount: 0,
      xpReward: 25,
      coinReward: 15,
      isCompleted: false,
      date,
      userId,
    },
    {
      id: createId('quest'),
      questKey: 'complete_file',
      title: 'Selesaikan 2 materi atau tugas hari ini',
      targetCount: 2,
      currentCount: 1,
      xpReward: 60,
      coinReward: 30,
      isCompleted: false,
      date,
      userId,
    },
    {
      id: createId('quest'),
      questKey: 'upload_file',
      title: 'Unggah file atau buat 1 catatan materi baru',
      targetCount: 1,
      currentCount: 0,
      xpReward: 40,
      coinReward: 20,
      isCompleted: false,
      date,
      userId,
    },
    {
      id: createId('quest'),
      questKey: 'save_notes',
      title: 'Tulis dan simpan catatan di Mode Viewer',
      targetCount: 1,
      currentCount: 0,
      xpReward: 35,
      coinReward: 15,
      isCompleted: false,
      date,
      userId,
    },
    {
      id: createId('quest'),
      questKey: 'create_folder',
      title: 'Buat 1 folder mata kuliah baru di Study Drive',
      targetCount: 1,
      currentCount: 0,
      xpReward: 30,
      coinReward: 15,
      isCompleted: false,
      date,
      userId,
    },
    {
      id: createId('quest'),
      questKey: 'customize_frogy',
      title: 'Beli atau pasang aksesoris di Frogy Shop',
      targetCount: 1,
      currentCount: 0,
      xpReward: 35,
      coinReward: 20,
      isCompleted: false,
      date,
      userId,
    },
    {
      id: createId('quest'),
      questKey: 'focus_sprint',
      title: 'Tuntaskan 1 Sesi Fokus Belajar bersama Frogy',
      targetCount: 1,
      currentCount: 0,
      xpReward: 55,
      coinReward: 25,
      isCompleted: false,
      date,
      userId,
    },
  ];
}

function createInitialState(): AppState {
  const today = getTodayStr();
  const yesterday = getYesterdayStr();
  const now = new Date().toISOString();
  const defaultHash = hashPassword('belajar123');

  const users: StoredUser[] = [
    {
      id: DEFAULT_USER_ID,
      name: 'Nadia Putri',
      email: 'nadia@frogystudy.app',
      passwordHash: defaultHash,
      xp: 480,
      coins: 240,
      streakCount: 5,
      streakFreezes: 1,
      lastActiveDate: today,
      equippedItem: 'pita-pink',
      equippedHat: 'pita-pink',
      equippedGlasses: 'kacamata-bulat',
      equippedBackground: 'bg-teratai',
      equippedMascot: 'frogy',
      createdAt: now,
    },
    {
      id: 'user_raka_02',
      name: 'Raka Pratama',
      email: 'raka@kampus.ac.id',
      passwordHash: defaultHash,
      xp: 890,
      coins: 320,
      streakCount: 9,
      lastActiveDate: today,
      equippedItem: 'topi-wisuda',
      equippedHat: 'topi-wisuda',
      equippedGlasses: 'kacamata-pixel',
      equippedBackground: 'bg-perpustakaan',
      equippedMascot: 'fukurou',
      createdAt: now,
    },
    {
      id: 'user_salsa_03',
      name: 'Salsa Wijaya',
      email: 'salsa@kampus.ac.id',
      passwordHash: defaultHash,
      xp: 610,
      coins: 190,
      streakCount: 6,
      lastActiveDate: yesterday,
      equippedItem: 'mahkota-pink',
      equippedHat: 'mahkota-pink',
      equippedGlasses: 'kacamata-bintang',
      equippedBackground: 'bg-sakura',
      equippedMascot: 'neko',
      createdAt: now,
    },
    {
      id: 'user_budi_04',
      name: 'Budi Santoso',
      email: 'budi@kampus.ac.id',
      passwordHash: defaultHash,
      xp: 340,
      coins: 150,
      streakCount: 3,
      lastActiveDate: today,
      equippedItem: 'headphone-lofi',
      equippedHat: 'headphone-lofi',
      equippedGlasses: null,
      equippedBackground: 'bg-teratai',
      equippedMascot: 'shiba',
      createdAt: now,
    },
  ];

  const folders: StoredFolder[] = [
    { id: 'folder_algo', name: 'Algoritma & Struktur Data', color: '#3E7B58', userId: DEFAULT_USER_ID, createdAt: now },
    { id: 'folder_calc', name: 'Kalkulus Lanjut', color: '#2B8A9E', userId: DEFAULT_USER_ID, createdAt: now },
    { id: 'folder_uiux', name: 'Desain UI/UX', color: '#FF4081', userId: DEFAULT_USER_ID, createdAt: now },
    { id: 'folder_eng', name: 'Bahasa Inggris Akademik', color: '#E59524', userId: DEFAULT_USER_ID, createdAt: now },
  ];

  const files: StoredFile[] = [
    {
      id: 'file_graf_dijkstra',
      title: 'Modul 04: Graf & Algoritma Dijkstra',
      fileUrl: '/uploads/modul-04-graf-dijkstra.pdf',
      fileType: 'PDF',
      fileSize: 4200,
      status: 'IN_PROGRESS',
      notes:
        '## Ringkasan Kunci\n- Dijkstra valid untuk bobot sisi non-negatif (`w >= 0`).\n- Kompleksitas dengan Binary Heap: `O((V + E) log V)`.\n- Relaksasi sisi dijalankan saat ditemukan jalur lebih pendek.',
      contentText:
        '# Modul 04: Graf & Algoritma Dijkstra\n\n## 1. Definisi Graf Berbobot\nGraf berbobot dinyatakan sebagai **G = (V, E)** di mana setiap sisi *(u, v)* memiliki bobot non-negatif **w(u, v) >= 0**.\n\n## 2. Inti Algoritma Dijkstra\n1. Inisialisasi `dist[source] = 0` dan simpul lain `Infinity`.\n2. Gunakan *Min-Priority Queue* untuk memilih simpul dengan jarak minimum.\n3. Lakukan relaksasi sisi hingga seluruh simpul tercapai.',
      folderId: 'folder_algo',
      userId: DEFAULT_USER_ID,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'file_dp_catatan',
      title: 'Catatan Kuliah: Dynamic Programming',
      fileUrl: '/uploads/catatan-dynamic-programming.pdf',
      fileType: 'PDF',
      fileSize: 3900,
      status: 'COMPLETED',
      notes:
        '# Poin Ujian DP\n- Cari *overlapping subproblems* terlebih dahulu.\n- Tentukan **base case** dan **state transition**.\n- Bandingkan top-down (memoization) vs bottom-up (tabulation).',
      contentText:
        '# Catatan Kuliah: Dynamic Programming\n\n## Dua Pilar Dynamic Programming\n- **Optimal Substructure**: Solusi optimal dibangun dari sub-masalah optimal.\n- **Overlapping Subproblems**: Sub-masalah dihitung berulang lalu disimpan dalam tabel.',
      folderId: 'folder_algo',
      userId: DEFAULT_USER_ID,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'file_integral_lipat',
      title: 'Rangkuman Integral Lipat Dua & Koordinat Polar',
      fileUrl: '/uploads/kalkulus-integral-lipat-dua.pdf',
      fileType: 'PDF',
      fileSize: 3800,
      status: 'UNREAD',
      notes: '',
      contentText:
        '# Rangkuman Integral Lipat Dua & Koordinat Polar\n\n## 1. Teorema Fubini\nJika `f(x, y)` kontinu pada persegi panjang `R = [a, b] x [c, d]`, urutan integrasi `dx` dan `dy` dapat ditukar.\n\n## 2. Transformasi Polar\n- `x = r cos(theta)`\n- `y = r sin(theta)`\n- Elemen luas: `dA = r dr dtheta`.',
      folderId: 'folder_calc',
      userId: DEFAULT_USER_ID,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'file_design_system',
      title: 'Prinsip Hierarki Visual & Sistem Grid Bento',
      fileUrl: '/uploads/panduan-hierarchy-tipografi.pdf',
      fileType: 'PDF',
      fileSize: 3600,
      status: 'COMPLETED',
      notes: 'Disiplin warna 60-30-10 menjaga fokus visual pada tombol aksi utama.',
      contentText:
        '# Prinsip Hierarki Visual & Sistem Grid Bento\n\n## Disiplin Warna 60-30-10\n- **60% Kanvas Netral**\n- **30% Permukaan Struktural**\n- **10% Warna Aksen Utama**',
      folderId: 'folder_uiux',
      userId: DEFAULT_USER_ID,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'file_academic_essay',
      title: 'Academic Writing: Argumentative Essay Structure',
      fileUrl: '/uploads/template-essay-argumentatif.pdf',
      fileType: 'PDF',
      fileSize: 3500,
      status: 'IN_PROGRESS',
      notes: 'Pastikan setiap body paragraph memiliki topic sentence & counter-argument.',
      contentText:
        '# Academic Writing: Argumentative Essay Structure\n\n- **Introduction**: Hook, Background Context, Clear Thesis Statement\n- **Body Paragraphs**: Topic Sentence, Evidence, Critical Analysis\n- **Counter-Argument & Refutation**\n- **Conclusion**: Restate Thesis & Final Implication',
      folderId: 'folder_eng',
      userId: DEFAULT_USER_ID,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'file_avl_tree',
      title: 'Cheat Sheet Pohon AVL & Red-Black Tree',
      fileUrl: '/uploads/cheatsheet-avl-redblack-tree.pdf',
      fileType: 'PDF',
      fileSize: 4100,
      status: 'UNREAD',
      notes: '',
      contentText:
        '# Cheat Sheet Pohon AVL & Red-Black Tree\n\n- **AVL Tree**: Balance factor `{-1, 0, +1}`, rotasi LL, RR, LR, RL.\n- **Red-Black Tree**: Root selalu hitam, tidak ada dua simpul merah berurutan.',
      folderId: 'folder_algo',
      userId: DEFAULT_USER_ID,
      createdAt: now,
      updatedAt: now,
    },
  ];

  // Peer completed counts so leaderboard stays realistic
  files.push(
    {
      id: 'file_peer_raka_1',
      title: 'Peer Material Raka 1',
      fileUrl: '/uploads/modul-04-graf-dijkstra.pdf',
      fileType: 'PDF',
      fileSize: 4200,
      status: 'COMPLETED',
      notes: '',
      contentText: '',
      folderId: null,
      userId: 'user_raka_02',
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'file_peer_raka_2',
      title: 'Peer Material Raka 2',
      fileUrl: '/uploads/catatan-dynamic-programming.pdf',
      fileType: 'PDF',
      fileSize: 3900,
      status: 'COMPLETED',
      notes: '',
      contentText: '',
      folderId: null,
      userId: 'user_raka_02',
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'file_peer_salsa_1',
      title: 'Peer Material Salsa 1',
      fileUrl: '/uploads/panduan-hierarchy-tipografi.pdf',
      fileType: 'PDF',
      fileSize: 3600,
      status: 'COMPLETED',
      notes: '',
      contentText: '',
      folderId: null,
      userId: 'user_salsa_03',
      createdAt: now,
      updatedAt: now,
    }
  );

  const inventory = [
    { id: 'inv_1', userId: DEFAULT_USER_ID, shopItemId: 'shop_pita_pink', purchasedAt: now },
    { id: 'inv_2', userId: DEFAULT_USER_ID, shopItemId: 'shop_kacamata_bulat', purchasedAt: now },
    { id: 'inv_3', userId: DEFAULT_USER_ID, shopItemId: 'shop_bg_teratai', purchasedAt: now },
    { id: 'inv_4', userId: 'user_raka_02', shopItemId: 'shop_topi_wisuda', purchasedAt: now },
    { id: 'inv_5', userId: 'user_salsa_03', shopItemId: 'shop_mahkota_pink', purchasedAt: now },
  ];

  return {
    users,
    folders,
    files,
    quests: buildDailyQuestsForUser(DEFAULT_USER_ID, today),
    inventory,
    workspaces: {},
    townPresence: {},
  };
}

declare global {
  var __frogyServerlessState: AppState | undefined;
}

function loadState(): AppState {
  if (globalThis.__frogyServerlessState) {
    return globalThis.__frogyServerlessState;
  }
  try {
    if (fs.existsSync(PERSIST_FILE)) {
      const raw = fs.readFileSync(PERSIST_FILE, 'utf8');
      const parsed = JSON.parse(raw) as AppState;
      if (parsed && Array.isArray(parsed.users) && Array.isArray(parsed.files)) {
        globalThis.__frogyServerlessState = parsed;
        return parsed;
      }
    }
  } catch {
    // ignore tmp read errors
  }
  const seeded = createInitialState();
  globalThis.__frogyServerlessState = seeded;
  saveState(seeded);
  return seeded;
}

function saveState(state: AppState) {
  globalThis.__frogyServerlessState = state;
  try {
    fs.writeFileSync(PERSIST_FILE, JSON.stringify(state), 'utf8');
  } catch {
    // ignore tmp write failures on read-only environments
  }
}

function toPublicUser(u: StoredUser) {
  const lvl = calculateLevel(u.xp);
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
    saveState(state);
    list = fresh;
  }
  return list;
}

function advanceDailyQuest(state: AppState, userId: string, questKey: string, delta = 1): StoredQuest | null {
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
  return {
    ...file,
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

async function readRawBuffer(req: any): Promise<Buffer> {
  if (Buffer.isBuffer(req.body)) return req.body;
  if (typeof req.body === 'string') return Buffer.from(req.body, 'utf8');
  return await new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on('data', (chunk: any) => {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

async function readJsonBody(req: any): Promise<Record<string, any>> {
  if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) {
    return req.body;
  }
  try {
    const buf = await readRawBuffer(req);
    const raw = buf.toString('utf8').trim();
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function inferFileType(filename: string, mimeType = ''): string {
  const ext = path.extname(filename).toLowerCase();
  if (ext === '.pdf' || mimeType.includes('pdf')) return 'PDF';
  if (ext === '.doc' || ext === '.docx' || mimeType.includes('word')) return 'DOCX';
  if (ext === '.ppt' || ext === '.pptx' || mimeType.includes('presentation')) return 'PPTX';
  if (['.png', '.jpg', '.jpeg', '.webp', '.gif'].includes(ext) || mimeType.startsWith('image/')) return 'IMAGE';
  if (ext === '.md') return 'MD';
  if (ext === '.txt' || mimeType.startsWith('text/')) return 'TXT';
  return ext.replace('.', '').toUpperCase() || 'FILE';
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

  // Merge req.query entries cleanly (Vercel populates req.query from rewrites)
  if (req.query && typeof req.query === 'object') {
    for (const [k, v] of Object.entries(req.query)) {
      if (k === '__route') continue;
      if (!query.has(k)) {
        query.set(k, Array.isArray(v) ? String(v[0] ?? '') : String(v ?? ''));
      }
    }
  }

  // 1. Prefer explicit __route query param injected by vercel.json rewrites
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

  // 2. Fallback to Vercel original URI / proxy headers before req.url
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

function getAuthedUserId(req: any, state: AppState): string {
  const authHeader = getHeader(req, 'authorization');
  if (authHeader.startsWith('Bearer ')) {
    const verified = verifyToken(authHeader.slice(7).trim());
    if (verified && state.users.some((u) => u.id === verified.userId)) {
      return verified.userId;
    }
  }
  return DEFAULT_USER_ID;
}

export default async function handler(req: any, res: any) {
  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    res.end();
    return;
  }

  try {
    const state = loadState();
    const { clean, query } = parseRoute(req);
    const method = String(req.method || 'GET').toUpperCase();
    const userId = getAuthedUserId(req, state);

    // Health check
    if (clean === 'health') {
      return sendJson(res, 200, { ok: true, serverless: true, timestamp: new Date().toISOString() });
    }

    // Auth
    if (clean === 'auth/register' && method === 'POST') {
      const { name, email, password } = await readJsonBody(req);
      if (!String(name || '').trim() || !String(email || '').trim() || !password || String(password).length < 6) {
        return sendJson(res, 400, { error: 'Nama, email valid, dan kata sandi (min. 6 karakter) wajib diisi.' });
      }
      const normEmail = String(email).trim().toLowerCase();
      if (state.users.some((u) => u.email.toLowerCase() === normEmail)) {
        return sendJson(res, 409, { error: 'Email sudah terdaftar. Silakan masuk dengan akun tersebut.' });
      }
      const now = new Date().toISOString();
      const newUser: StoredUser = {
        id: createId('user'),
        name: String(name).trim(),
        email: normEmail,
        passwordHash: hashPassword(String(password)),
        xp: 0,
        coins: 100,
        streakCount: 0,
        lastActiveDate: getTodayStr(),
        equippedItem: 'pita-pink',
        equippedHat: null,
        equippedGlasses: null,
        equippedBackground: null,
        equippedMascot: 'frogy',
        createdAt: now,
      };
      state.users.push(newUser);
      state.folders.push(
        { id: createId('folder'), name: 'Materi Kuliah Umum', color: '#839174', userId: newUser.id, createdAt: now },
        { id: createId('folder'), name: 'Tugas & Latihan', color: '#FF4081', userId: newUser.id, createdAt: now }
      );
      ensureTodayQuests(state, newUser.id);
      saveState(state);
      return sendJson(res, 201, { token: signToken(newUser.id), user: toPublicUser(newUser), serverless: true });
    }

    if (clean === 'auth/login' && method === 'POST') {
      const { email, password } = await readJsonBody(req);
      if (!String(email || '').trim() || !password) {
        return sendJson(res, 400, { error: 'Email dan kata sandi wajib diisi.' });
      }
      const found = state.users.find((u) => u.email.toLowerCase() === String(email).trim().toLowerCase());
      if (!found || !verifyPassword(String(password), found.passwordHash)) {
        return sendJson(res, 401, { error: 'Email atau kata sandi tidak cocok.' });
      }
      ensureTodayQuests(state, found.id);
      saveState(state);
      return sendJson(res, 200, { token: signToken(found.id), user: toPublicUser(found), serverless: true });
    }

    if (clean === 'auth/me' && method === 'GET') {
      const found = state.users.find((u) => u.id === userId) || state.users[0];
      return sendJson(res, 200, { user: toPublicUser(found), serverless: true });
    }

    // Dashboard
    if (clean === 'dashboard' && method === 'GET') {
      const found = state.users.find((u) => u.id === userId) || state.users[0];
      const quests = ensureTodayQuests(state, found.id);
      const userFolders = state.folders.filter((f) => f.userId === found.id).map((f) => hydrateFolder(state, f));
      const userFiles = state.files
        .filter((f) => f.userId === found.id)
        .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())
        .map((f) => hydrateFile(state, f));
      const completeQuest = quests.find((q) => q.questKey === 'complete_file');
      const completedToday = completeQuest?.currentCount ?? 0;
      const targetToday = completeQuest?.targetCount ?? 2;
      return sendJson(res, 200, {
        user: toPublicUser(found),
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
      const { name, color } = await readJsonBody(req);
      if (!String(name || '').trim()) {
        return sendJson(res, 400, { error: 'Nama folder tidak boleh kosong.' });
      }
      const user = state.users.find((u) => u.id === userId)!;
      const beforeXp = user.xp;
      const beforeCoins = user.coins;
      const beforeLevel = calculateLevel(beforeXp).level;

      const folder: StoredFolder = {
        id: createId('folder'),
        name: String(name).trim(),
        color: /^#[0-9A-Fa-f]{6}$/.test(String(color || '')) ? String(color) : '#839174',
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

    // Files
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
      const { title, content, folderId } = await readJsonBody(req);
      if (!String(title || '').trim()) {
        return sendJson(res, 400, { error: 'Judul catatan wajib diisi.' });
      }
      const user = state.users.find((u) => u.id === userId)!;
      const beforeXp = user.xp;
      const beforeCoins = user.coins;
      const beforeLevel = calculateLevel(beforeXp).level;
      const now = new Date().toISOString();
      const bodyText =
        String(content || '').trim() ||
        `# ${String(title).trim()}\n\n## Poin Penting\n- Tulis ringkasan materi di sini...`;
      const created: StoredFile = {
        id: createId('file'),
        title: String(title).trim(),
        fileUrl: '#local-study-note',
        fileType: 'MD',
        fileSize: Buffer.byteLength(bodyText, 'utf8'),
        status: 'IN_PROGRESS',
        notes: bodyText,
        contentText: bodyText,
        folderId: folderId || null,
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
      const contentType = getHeader(req, 'content-type');
      let filename = 'materi.pdf';
      let mimeType = '';
      let title = '';
      let folderId: string | null = null;
      let fileSize = 0;
      let contentText = '';

      if (contentType.includes('multipart/form-data')) {
        const rawBuf = await readRawBuffer(req);
        const parts = parseSimpleMultipart(rawBuf, contentType) || [];
        const filePart = parts.find((p) => p.filename !== undefined);
        if (!filePart) {
          return sendJson(res, 400, { error: 'Silakan pilih file untuk diunggah.' });
        }
        filename = filePart.filename || 'materi.pdf';
        mimeType = filePart.contentType || '';
        fileSize = filePart.data.length;
        const titlePart = parts.find((p) => p.name === 'title');
        const folderPart = parts.find((p) => p.name === 'folderId');
        title = titlePart ? titlePart.data.toString('utf8').trim() : '';
        folderId = folderPart ? folderPart.data.toString('utf8').trim() || null : null;
        const inferred = inferFileType(filename, mimeType);
        if (inferred === 'MD' || inferred === 'TXT') {
          contentText = filePart.data.toString('utf8').slice(0, 20000);
        }
      } else {
        const body = await readJsonBody(req);
        filename = String(body.filename || body.title || 'materi.pdf');
        mimeType = String(body.mimeType || '');
        title = String(body.title || '').trim();
        folderId = body.folderId || null;
        fileSize = Number(body.fileSize || 0);
        contentText = String(body.contentText || '').slice(0, 20000);
      }

      const fileType = inferFileType(filename, mimeType);
      const cleanName = title || path.basename(filename, path.extname(filename)) || 'Materi Baru';

      if (clean === 'files/upload-binary') {
        return sendJson(res, 201, {
          fileUrl: '#local-indexeddb-blob',
          fileType,
          fileSize,
          contentText,
          originalName: cleanName,
        });
      }

      const user = state.users.find((u) => u.id === userId)!;
      const beforeXp = user.xp;
      const beforeCoins = user.coins;
      const beforeLevel = calculateLevel(beforeXp).level;
      const now = new Date().toISOString();
      const created: StoredFile = {
        id: createId('file'),
        title: cleanName,
        fileUrl: '#local-indexeddb-blob',
        fileType,
        fileSize,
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

    const fileSubMatch = clean.match(/^files\/([^/]+)\/(folder|status|notes|workspace)$/);
    if (fileSubMatch) {
      const fileId = fileSubMatch[1];
      const sub = fileSubMatch[2];
      const file = state.files.find((f) => f.id === fileId && f.userId === userId);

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
          if (!file) return sendJson(res, 404, { error: 'File tidak ditemukan.' });
          const { pages, materialEdit } = await readJsonBody(req);
          const prev = state.workspaces[wsKey] || { pages: [], materialEdit: null, updatedAt: '' };
          const now = new Date().toISOString();
          state.workspaces[wsKey] = {
            pages: pages !== undefined ? (Array.isArray(pages) ? pages : []) : prev.pages,
            materialEdit: materialEdit !== undefined ? materialEdit : prev.materialEdit,
            updatedAt: now,
          };
          saveState(state);
          return sendJson(res, 200, { saved: true, updatedAt: now });
        }
      }

      if (!file) return sendJson(res, 404, { error: 'File tidak ditemukan.' });

      if (sub === 'folder' && method === 'PATCH') {
        const { folderId } = await readJsonBody(req);
        file.folderId = folderId || null;
        file.updatedAt = new Date().toISOString();
        saveState(state);
        return sendJson(res, 200, { updated: true });
      }

      if (sub === 'status' && method === 'PATCH') {
        const { status } = await readJsonBody(req);
        if (!status || !['UNREAD', 'IN_PROGRESS', 'COMPLETED'].includes(status)) {
          return sendJson(res, 400, { error: 'Status tidak valid.' });
        }
        const prevStatus = file.status;
        file.status = status;
        file.updatedAt = new Date().toISOString();
        const user = state.users.find((u) => u.id === userId)!;
        let reward = null;

        if (status === 'COMPLETED' && prevStatus !== 'COMPLETED') {
          const beforeXp = user.xp;
          const beforeCoins = user.coins;
          const beforeLevel = calculateLevel(beforeXp).level;
          user.xp += 50;
          user.coins += 20;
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
        const { notes } = await readJsonBody(req);
        const user = state.users.find((u) => u.id === userId)!;
        const beforeXp = user.xp;
        const beforeCoins = user.coins;
        const beforeLevel = calculateLevel(beforeXp).level;
        const nextNotes = String(notes ?? '');
        const nextStatus =
          file.status === 'UNREAD' && nextNotes.trim().length > 0 ? 'IN_PROGRESS' : file.status;
        file.notes = nextNotes;
        if (file.fileType === 'MD') file.contentText = nextNotes;
        file.status = nextStatus;
        file.updatedAt = new Date().toISOString();
        const completedQuests = [];
        if (nextNotes.trim().length >= 5) {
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
        state.files.splice(idx, 1);
        saveState(state);
        return sendJson(res, 200, { deleted: true });
      }
    }

    // Shop
    if (clean === 'shop' && method === 'GET') {
      const user = state.users.find((u) => u.id === userId) || state.users[0];
      const ownedSet = new Set(
        state.inventory.filter((i) => i.userId === user.id).map((i) => i.shopItemId)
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
      const { itemId } = await readJsonBody(req);
      const item = SHOP_CATALOG.find((i) => i.id === itemId);
      if (!item) return sendJson(res, 404, { error: 'Item toko tidak ditemukan.' });

      const user = state.users.find((u) => u.id === userId)!;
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
      const beforeLevel = calculateLevel(beforeXp).level;

      user.coins -= item.price;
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
      const { itemId, unequipCategory } = await readJsonBody(req);
      const user = state.users.find((u) => u.id === userId)!;

      if (unequipCategory) {
        if (unequipCategory === 'Hat') user.equippedHat = null;
        else if (unequipCategory === 'Glasses') user.equippedGlasses = null;
        else if (unequipCategory === 'Background') user.equippedBackground = null;
        else if (unequipCategory === 'Mascot') user.equippedMascot = 'frogy';
        saveState(state);
        return sendJson(res, 200, { user: toPublicUser(user) });
      }

      const item = SHOP_CATALOG.find((i) => i.id === itemId);
      if (!item) return sendJson(res, 404, { error: 'Item tidak ditemukan.' });
      const owned =
        item.slug === 'frogy' ||
        state.inventory.some((i) => i.userId === userId && i.shopItemId === item.id);
      if (!owned) {
        return sendJson(res, 403, { error: 'Beli aksesoris ini terlebih dahulu sebelum dipasang.' });
      }

      const beforeXp = user.xp;
      const beforeCoins = user.coins;
      const beforeLevel = calculateLevel(beforeXp).level;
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
      const user = state.users.find((u) => u.id === userId) || state.users[0];
      return sendJson(res, 200, { quests, user: toPublicUser(user) });
    }

    if (clean === 'quests/trigger' && method === 'POST') {
      const { questKey } = await readJsonBody(req);
      if (!questKey || !['daily_checkin', 'focus_sprint'].includes(String(questKey))) {
        return sendJson(res, 400, { error: 'Aksi misi tidak valid.' });
      }
      const user = state.users.find((u) => u.id === userId)!;
      const beforeXp = user.xp;
      const beforeCoins = user.coins;
      const beforeLevel = calculateLevel(beforeXp).level;

      const completed = advanceDailyQuest(state, userId, String(questKey), 1);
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

    // Leaderboard
    if (clean === 'leaderboard' && method === 'GET') {
      const sorted = [...state.users].sort((a, b) =>
        b.xp !== a.xp ? b.xp - a.xp : b.streakCount - a.streakCount
      );
      const entries = sorted.map((u, idx) => ({
        rank: idx + 1,
        id: u.id,
        name: u.name,
        xp: u.xp,
        level: calculateLevel(u.xp).level,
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

    // Arena reward
    if (clean === 'arena/reward' && method === 'POST') {
      const { xpGained, coinsGained } = await readJsonBody(req);
      const safeXp = Math.max(0, Math.min(250, Math.round(Number(xpGained) || 0)));
      const safeCoins = Math.max(0, Math.min(150, Math.round(Number(coinsGained) || 0)));
      const user = state.users.find((u) => u.id === userId);
      if (!user) return sendJson(res, 404, { error: 'Pengguna tidak ditemukan.' });

      const beforeXp = user.xp;
      const beforeCoins = user.coins;
      const beforeLevel = calculateLevel(beforeXp).level;
      user.xp += safeXp;
      user.coins += safeCoins;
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
        const profile = state.users.find((u) => u.id === userId);
        if (!profile) return sendJson(res, 404, { error: 'Profil pengguna tidak ditemukan.' });
        const body = await readJsonBody(req);
        const existing = state.townPresence[userId];
        const entry = {
          id: userId,
          name: profile.name,
          zoneId: body.zoneId || 'library',
          seatIndex: Math.max(0, Math.min(20, Number(body.seatIndex) || 0)),
          statusText: String(body.statusText || '').slice(0, 140),
          activeFileId: body.activeFileId ? String(body.activeFileId).slice(0, 128) : null,
          activeFileTitle: body.activeFileTitle ? String(body.activeFileTitle).slice(0, 160) : null,
          focusMinutes: Math.max(1, Math.min(180, Number(body.focusMinutes) || 25)),
          focusEndsAt: body.focusEndsAt ? String(body.focusEndsAt).slice(0, 40) : null,
          isFocusing: Boolean(body.isFocusing),
          mood: body.mood || 'happy',
          equippedHat: profile.equippedHat ?? null,
          equippedGlasses: profile.equippedGlasses ?? null,
          equippedBackground: profile.equippedBackground ?? null,
          equippedMascot: profile.equippedMascot ?? 'frogy',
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
      const existing = state.townPresence[targetId];
      if (!existing) return sendJson(res, 404, { error: 'Pelajar tidak lagi di FocusTown.' });
      existing.cheerCount = (existing.cheerCount || 0) + 1;
      existing.updatedAt = new Date().toISOString();
      saveState(state);
      return sendJson(res, 200, { entry: existing });
    }

    return sendJson(res, 404, { error: `Endpoint /api/${clean} tidak ditemukan.` });
  } catch (err: any) {
    return sendJson(res, 500, { error: err?.message || 'Terjadi kesalahan server internal.' });
  }
}
