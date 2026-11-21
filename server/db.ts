import Database from 'better-sqlite3';
import bcrypt from 'bcryptjs';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { INITIAL_SHOP_ITEMS } from '../prisma/seed';

const DATA_DIR = path.resolve(process.cwd(), 'data');
export const UPLOADS_DIR = path.resolve(process.cwd(), 'public', 'uploads');
export const PRIVATE_UPLOADS_DIR = path.resolve(process.cwd(), 'data', 'private_uploads');

fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(UPLOADS_DIR, { recursive: true });
fs.mkdirSync(PRIVATE_UPLOADS_DIR, { recursive: true });

export const db = new Database(path.join(DATA_DIR, 'frogystudy.db'));
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

export const XP_PER_LEVEL = 250;

export function calculateLevel(xp: number) {
  const level = Math.floor(xp / XP_PER_LEVEL) + 1;
  const xpInCurrentLevel = xp % XP_PER_LEVEL;
  return {
    level,
    xpInCurrentLevel,
    xpForNextLevel: XP_PER_LEVEL,
  };
}

export function getTodayDateStr(): string {
  return new Date().toISOString().slice(0, 10);
}

export function createId(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(6).toString('hex')}`;
}

/**
 * Generates a minimal standards-compliant PDF 1.4 document with readable study text
 * so seeded sample files open natively in browser PDF viewers.
 */
function createSamplePdfBuffer(title: string, lines: string[]): Buffer {
  const sanitize = (str: string) =>
    str
      .replace(/[^\x20-\x7E]/g, ' ')
      .replace(/\\/g, '\\\\')
      .replace(/\(/g, '\\(')
      .replace(/\)/g, '\\)');

  const streamLines: string[] = [
    'BT',
    '/F2 18 Tf',
    '54 756 Td',
    `(${sanitize(title)}) Tj`,
    '/F1 10 Tf',
    '0 -22 Td',
    '(FrogyStudy - Dokumen Materi Belajar Terverifikasi) Tj',
    '0 -18 Td',
    '------------------------------------------------------------------------ Tj',
    '/F1 11 Tf',
  ];

  let yOffset = -24;
  for (const rawLine of lines) {
    const wrapped = rawLine.match(/.{1,82}(\s|$)/g) || [rawLine];
    for (const part of wrapped) {
      streamLines.push(`0 ${yOffset} Td`);
      streamLines.push(`(${sanitize(part.trim())}) Tj`);
      yOffset = -17;
    }
    yOffset = -22;
  }
  streamLines.push('ET');

  const contentStream = streamLines.join('\n');
  const objects = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >>\nendobj\n',
    '4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
    '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>\nendobj\n',
    `6 0 obj\n<< /Length ${Buffer.byteLength(contentStream, 'utf8')} >>\nstream\n${contentStream}\nendstream\nendobj\n`,
  ];

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(pdf, 'utf8'));
    pdf += obj;
  }

  const xrefStart = Buffer.byteLength(pdf, 'utf8');
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += '0000000000 65535 f \n';
  for (let i = 1; i <= objects.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;
  return Buffer.from(pdf, 'utf8');
}

export function initDatabase() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT UNIQUE NOT NULL,
      password TEXT NOT NULL,
      xp INTEGER NOT NULL DEFAULT 0,
      coins INTEGER NOT NULL DEFAULT 100,
      streak_count INTEGER NOT NULL DEFAULT 0,
      streak_freezes INTEGER NOT NULL DEFAULT 0,
      last_active_date TEXT NOT NULL,
      equipped_item TEXT,
      equipped_hat TEXT,
      equipped_glasses TEXT,
      equipped_background TEXT,
      equipped_mascot TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS folders (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      color TEXT NOT NULL DEFAULT '#839174',
      user_id TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS file_items (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      file_url TEXT NOT NULL,
      storage_key TEXT,
      file_type TEXT NOT NULL,
      file_size INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'UNREAD',
      notes TEXT NOT NULL DEFAULT '',
      content_text TEXT NOT NULL DEFAULT '',
      folder_id TEXT,
      user_id TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (folder_id) REFERENCES folders(id) ON DELETE SET NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS daily_quests (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      quest_key TEXT NOT NULL,
      target_count INTEGER NOT NULL,
      current_count INTEGER NOT NULL DEFAULT 0,
      xp_reward INTEGER NOT NULL DEFAULT 50,
      coin_reward INTEGER NOT NULL DEFAULT 25,
      is_completed INTEGER NOT NULL DEFAULT 0,
      date TEXT NOT NULL,
      user_id TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS shop_items (
      id TEXT PRIMARY KEY,
      slug TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      category TEXT NOT NULL,
      price INTEGER NOT NULL,
      image_url TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS user_inventory (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      shop_item_id TEXT NOT NULL,
      purchased_at TEXT NOT NULL,
      UNIQUE(user_id, shop_item_id),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (shop_item_id) REFERENCES shop_items(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS file_workspaces (
      file_id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      pages_json TEXT NOT NULL DEFAULT '[]',
      material_edit_json TEXT NOT NULL DEFAULT '{}',
      updated_at TEXT NOT NULL,
      FOREIGN KEY (file_id) REFERENCES file_items(id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS transactions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      type TEXT NOT NULL,
      xp_delta INTEGER NOT NULL DEFAULT 0,
      coins_delta INTEGER NOT NULL DEFAULT 0,
      reason TEXT NOT NULL,
      meta_json TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS focus_sessions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      duration_minutes INTEGER NOT NULL,
      subject_name TEXT NOT NULL DEFAULT 'Umum',
      started_at TEXT NOT NULL,
      completed_at TEXT,
      reward_claimed INTEGER NOT NULL DEFAULT 0,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS lms_connections (
      id TEXT PRIMARY KEY,
      user_id TEXT UNIQUE NOT NULL,
      university_name TEXT NOT NULL,
      base_url TEXT NOT NULL,
      auth_type TEXT NOT NULL,
      encrypted_token TEXT NOT NULL,
      moodle_user_id INTEGER NOT NULL,
      moodle_full_name TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'active',
      last_synced_at TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS lms_courses (
      id TEXT PRIMARY KEY,
      connection_id TEXT NOT NULL,
      moodle_course_id INTEGER NOT NULL,
      shortname TEXT NOT NULL,
      fullname TEXT NOT NULL,
      is_hidden INTEGER NOT NULL DEFAULT 0,
      UNIQUE(connection_id, moodle_course_id),
      FOREIGN KEY (connection_id) REFERENCES lms_connections(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS lms_assignments (
      id TEXT PRIMARY KEY,
      course_id TEXT NOT NULL,
      moodle_assign_id INTEGER NOT NULL,
      title TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      due_date TEXT,
      course_url TEXT NOT NULL,
      is_completed INTEGER NOT NULL DEFAULT 0,
      submission_status TEXT NOT NULL DEFAULT 'new',
      grading_status TEXT NOT NULL DEFAULT 'notgraded',
      UNIQUE(course_id, moodle_assign_id),
      FOREIGN KEY (course_id) REFERENCES lms_courses(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS lms_announcements (
      id TEXT PRIMARY KEY,
      course_id TEXT NOT NULL,
      moodle_discussion_id INTEGER NOT NULL,
      title TEXT NOT NULL,
      message TEXT NOT NULL DEFAULT '',
      author TEXT NOT NULL DEFAULT 'Dosen',
      posted_at TEXT NOT NULL,
      UNIQUE(course_id, moodle_discussion_id),
      FOREIGN KEY (course_id) REFERENCES lms_courses(id) ON DELETE CASCADE
    );
  `);

  try {
    db.exec(`ALTER TABLE file_items ADD COLUMN storage_key TEXT`);
  } catch {
    // Column already exists
  }

  try {
    db.exec(`ALTER TABLE file_workspaces ADD COLUMN material_edit_json TEXT NOT NULL DEFAULT '{}'`);
  } catch {
    // Column already exists
  }

  try {
    db.exec(`ALTER TABLE users ADD COLUMN equipped_mascot TEXT`);
  } catch {
    // Column already exists
  }

  try {
    db.exec(`ALTER TABLE users ADD COLUMN streak_freezes INTEGER NOT NULL DEFAULT 0`);
  } catch {
    // Column already exists
  }

  try {
    db.exec(`ALTER TABLE lms_assignments ADD COLUMN submission_status TEXT NOT NULL DEFAULT 'new'`);
  } catch {
    // Column already exists
  }

  try {
    db.exec(`ALTER TABLE lms_assignments ADD COLUMN grading_status TEXT NOT NULL DEFAULT 'notgraded'`);
  } catch {
    // Column already exists
  }

  seedInitialData();
}

export function ensureTodayQuests(userId: string) {
  const today = getTodayDateStr();
  const existingRows = db
    .prepare('SELECT quest_key FROM daily_quests WHERE user_id = ? AND date = ?')
    .all(userId, today) as { quest_key: string }[];
  const existingKeys = new Set(existingRows.map((r) => r.quest_key));

  const catalog = [
    {
      key: 'daily_checkin',
      title: 'Klaim bonus kehadiran belajar hari ini',
      target: 1,
      xp: 25,
      coins: 15,
    },
    {
      key: 'complete_file',
      title: 'Selesaikan 2 materi atau tugas hari ini',
      target: 2,
      xp: 60,
      coins: 30,
    },
    {
      key: 'upload_file',
      title: 'Unggah file atau buat 1 catatan materi baru',
      target: 1,
      xp: 40,
      coins: 20,
    },
    {
      key: 'save_notes',
      title: 'Tulis dan simpan catatan di Mode Viewer',
      target: 1,
      xp: 35,
      coins: 15,
    },
    {
      key: 'create_folder',
      title: 'Buat 1 folder mata kuliah baru di Study Drive',
      target: 1,
      xp: 30,
      coins: 15,
    },
    {
      key: 'customize_frogy',
      title: 'Beli atau pasang aksesoris di Frogy Shop',
      target: 1,
      xp: 35,
      coins: 20,
    },
    {
      key: 'focus_sprint',
      title: 'Tuntaskan 1 Sesi Fokus Belajar bersama Frogy',
      target: 1,
      xp: 55,
      coins: 25,
    },
  ];

  const insertQuest = db.prepare(`
    INSERT INTO daily_quests (id, title, quest_key, target_count, current_count, xp_reward, coin_reward, is_completed, date, user_id)
    VALUES (?, ?, ?, ?, 0, ?, ?, 0, ?, ?)
  `);

  for (const q of catalog) {
    if (!existingKeys.has(q.key)) {
      insertQuest.run(createId('quest'), q.title, q.key, q.target, q.xp, q.coins, today, userId);
    }
  }
}

function seedInitialData() {
  // Always upsert shop catalog so items exist
  const upsertShop = db.prepare(`
    INSERT OR IGNORE INTO shop_items (id, slug, name, description, category, price, image_url)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);

  for (const item of INITIAL_SHOP_ITEMS) {
    upsertShop.run(
      item.id,
      item.slug,
      item.name,
      item.description,
      item.category,
      item.price,
      item.imageUrl
    );
  }

  const userCount = (db.prepare('SELECT COUNT(*) as count FROM users').get() as { count: number }).count;
  if (userCount > 0) return;

  const now = new Date().toISOString();
  const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
  const today = getTodayDateStr();
  const hashedPw = bcrypt.hashSync(crypto.randomBytes(24).toString('hex'), 8);

  const insertUser = db.prepare(`
    INSERT INTO users (id, name, email, password, xp, coins, streak_count, last_active_date, equipped_item, equipped_hat, equipped_glasses, equipped_background, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  // Primary demo user (signed in automatically for instant interactive experience)
  const mainUserId = 'user_nadia_01';
  insertUser.run(
    mainUserId,
    'Nadia Putri',
    'nadia@frogystudy.id',
    hashedPw,
    540,
    210,
    6,
    yesterday,
    'pita-pink',
    'pita-pink',
    null,
    'bg-teratai',
    now
  );

  // Leaderboard peers
  const peers = [
    {
      id: 'user_rafi_02',
      name: 'Rafi Pratama',
      email: 'rafi@frogystudy.id',
      xp: 1290,
      coins: 340,
      streak: 14,
      hat: 'mahkota-pink',
      glasses: 'kacamata-pixel',
      bg: 'bg-perpustakaan',
    },
    {
      id: 'user_citra_03',
      name: 'Citra Maheswari',
      email: 'citra@frogystudy.id',
      xp: 980,
      coins: 280,
      streak: 11,
      hat: 'topi-wisuda',
      glasses: 'kacamata-bulat',
      bg: 'bg-sakura',
    },
    {
      id: 'user_dimas_04',
      name: 'Dimas Anggara',
      email: 'dimas@frogystudy.id',
      xp: 720,
      coins: 190,
      streak: 8,
      hat: 'headphone-lofi',
      glasses: null,
      bg: 'bg-teratai',
    },
    {
      id: 'user_salsa_05',
      name: 'Salsabila Kirana',
      email: 'salsa@frogystudy.id',
      xp: 410,
      coins: 145,
      streak: 4,
      hat: 'baret-seni',
      glasses: 'kacamata-bintang',
      bg: null,
    },
    {
      id: 'user_bagas_06',
      name: 'Bagas Wicaksono',
      email: 'bagas@frogystudy.id',
      xp: 265,
      coins: 120,
      streak: 2,
      hat: null,
      glasses: 'kacamata-bulat',
      bg: null,
    },
  ];

  for (const p of peers) {
    insertUser.run(
      p.id,
      p.name,
      p.email,
      hashedPw,
      p.xp,
      p.coins,
      p.streak,
      today,
      p.hat || p.glasses || p.bg,
      p.hat,
      p.glasses,
      p.bg,
      now
    );
  }

  // Give main user initial starter inventory items
  const insertInv = db.prepare(`
    INSERT OR IGNORE INTO user_inventory (id, user_id, shop_item_id, purchased_at)
    VALUES (?, ?, ?, ?)
  `);
  insertInv.run(createId('inv'), mainUserId, 'shop_pita_pink', now);
  insertInv.run(createId('inv'), mainUserId, 'shop_bg_teratai', now);

  // Create folders for main user
  const insertFolder = db.prepare(`
    INSERT INTO folders (id, name, color, user_id, created_at)
    VALUES (?, ?, ?, ?, ?)
  `);
  const fAlgo = 'folder_algo';
  const fCalc = 'folder_calc';
  const fUiux = 'folder_uiux';
  const fEng = 'folder_eng';

  insertFolder.run(fAlgo, 'Algoritma & Struktur Data', '#839174', mainUserId, now);
  insertFolder.run(fCalc, 'Kalkulus Lanjut', '#6E8268', mainUserId, now);
  insertFolder.run(fUiux, 'Desain UI/UX', '#FF4081', mainUserId, now);
  insertFolder.run(fEng, 'Bahasa Inggris Akademik', '#9CA88D', mainUserId, now);

  // Generate actual PDF files on disk in /public/uploads and insert FileItems
  const seededDocs = [
    {
      id: 'file_graf_dijkstra',
      filename: 'modul-04-graf-dijkstra.pdf',
      title: 'Modul 04: Graf & Algoritma Dijkstra',
      fileType: 'PDF',
      status: 'IN_PROGRESS',
      folderId: fAlgo,
      notes:
        '## Ringkasan Kunci\n- Dijkstra hanya valid jika semua bobot sisi non-negatif (w >= 0).\n- Kompleksitas dengan Binary Heap Priority Queue: O((V + E) log V).\n- Perlu latihan ulang studi kasus rute tercepat untuk kuis Jumat.',
      pdfLines: [
        'Bab 4: Representasi Graf dan Pencarian Jalur Terpendek',
        '1. Definisi Graf Berbobot: G = (V, E) dengan fungsi bobot w: E -> R+.',
        '2. Struktur Data: Adjacency List lebih efisien untuk sparse graph O(V + E).',
        '3. Algoritma Dijkstra bekerja secara greedy dengan memilih simpul belum',
        '   dikunjungi yang memiliki estimasi jarak minimum dari simpul sumber.',
        '4. Langkah Relaksasi Sisi (u, v):',
        '   Jika dist[u] + w(u, v) < dist[v], perbarui dist[v] = dist[u] + w(u, v).',
        '5. Latihan Soal: Hitung jarak minimum dari simpul A ke F pada graf kampus.',
      ],
      contentText: `# Modul 04: Graf & Algoritma Dijkstra

## 1. Definisi Graf Berbobot
Graf berbobot dinyatakan sebagai **G = (V, E)** di mana setiap sisi *(u, v)* memiliki bobot non-negatif **w(u, v) >= 0**.

## 2. Representasi Memori
- **Adjacency List**: Membutuhkan ruang O(V + E), sangat ideal untuk graf jarang (*sparse graph*).
- **Adjacency Matrix**: Membutuhkan ruang O(V^2), cepat untuk pengecekan keberadaan sisi O(1).

## 3. Inti Algoritma Dijkstra
1. Inisialisasi \`dist[source] = 0\` dan seluruh simpul lain \`Infinity\`.
2. Masukkan pasangan \`(0, source)\` ke dalam *Min-Priority Queue*.
3. Ambil simpul \`u\` dengan jarak terkecil, lalu lakukan **relaksasi** untuk setiap tetangga \`v\`:
   \`if (dist[u] + w(u, v) < dist[v]) { dist[v] = dist[u] + w(u, v); }\`

## 4. Latihan Evaluasi
- Analisis mengapa bobot negatif dapat merusak sifat *greedy* Dijkstra (bandingkan dengan Bellman-Ford).
- Implementasikan rute terpendek antar gedung fakultas dengan 8 simpul.`,
    },
    {
      id: 'file_dynamic_prog',
      filename: 'catatan-dynamic-programming.pdf',
      title: 'Latihan Dynamic Programming & Knapsack',
      fileType: 'PDF',
      status: 'UNREAD',
      folderId: fAlgo,
      notes: '',
      pdfLines: [
        'Dynamic Programming: Memoization vs Tabulation',
        '1. Syarat DP: Optimal Substructure & Overlapping Subproblems.',
        '2. Pendekatan Top-Down (Memoization) menyimpan hasil rekursi pada cache.',
        '3. Pendekatan Bottom-Up (Tabulation) membangun tabel solusi secara iteratif.',
        '4. Studi Kasus 0/1 Knapsack: dp[i][w] = max(dp[i-1][w], val[i] + dp[i-1][w-wt[i]]).',
        '5. Optimasi Memori: Reduksi ruang 2D menjadi array 1D O(W).',
      ],
      contentText: `# Latihan Dynamic Programming & 0/1 Knapsack

## Dua Sifat Wajib Dynamic Programming
1. **Optimal Substructure**: Solusi optimal masalah utama dapat dibentuk dari solusi optimal sub-masalahnya.
2. **Overlapping Subproblems**: Sub-masalah yang sama dihitung berulang kali jika diselesaikan dengan rekursi naif.

## Perbandingan Strategi
- **Top-Down (Memoization)**: Mudah ditulis dari relasi rekurensi, memakai stack rekursi.
- **Bottom-Up (Tabulation)**: Menghindari *stack overflow* dan mudah dioptimasi ruang memorinya.

## Rumus Transisi 0/1 Knapsack
\`dp[i][w] = max(dp[i-1][w], value[i] + dp[i-1][w - weight[i]])\`

## Target Tugas Pekan Ini
Selesaikan 3 soal latihan: Coin Change, Longest Increasing Subsequence, dan Edit Distance.`,
    },
    {
      id: 'file_integral_lipat',
      filename: 'kalkulus-integral-lipat-dua.pdf',
      title: 'Rangkuman Integral Lipat Dua & Koordinat Polar',
      fileType: 'PDF',
      status: 'UNREAD',
      folderId: fCalc,
      notes: '- Ingat faktor Jacobian r saat konversi dx dy -> r dr dtheta.',
      pdfLines: [
        'Kalkulus Peubah Banyak: Integral Lipat Dua',
        '1. Teorema Fubini memungkinkan pertukaran urutan integrasi pada domain kontinu.',
        '2. Transformasi Koordinat Polar: x = r cos(theta), y = r sin(theta).',
        '3. Elemen Luas Polar: dA = r dr dtheta (jangan lupa faktor r).',
        '4. Aplikasi: Menghitung volume benda pejal, luas permukaan, dan pusat massa.',
      ],
      contentText: `# Rangkuman Integral Lipat Dua & Koordinat Polar

## 1. Teorema Fubini
Jika \`f(x, y)\` kontinu pada persegi panjang \`R = [a, b] x [c, d]\`, maka urutan integrasi terhadap \`dx\` dan \`dy\` dapat ditukar tanpa mengubah hasil akhir.

## 2. Konversi ke Koordinat Polar
Gunakan koordinat polar ketika batas daerah berbentuk lingkaran, cincin (*annulus*), atau sektor:
- \`x = r cos(theta)\`
- \`y = r sin(theta)\`
- \`x^2 + y^2 = r^2\`
- **Elemen luas**: \`dA = r dr dtheta\`

## 3. Contoh Soal Cepat
Hitung volume di bawah paraboloid \`z = 9 - x^2 - y^2\` di atas bidang \`xy\`.`,
    },
    {
      id: 'file_design_system',
      filename: 'panduan-hierarchy-tipografi.pdf',
      title: 'Prinsip Hierarki Visual & Sistem Grid Bento',
      fileType: 'PDF',
      status: 'COMPLETED',
      folderId: fUiux,
      notes:
        'Aturan 60-30-10 sangat membantu menjaga keseimbangan kontras antara permukaan netral dan warna aksen utama.',
      pdfLines: [
        'Sistem Desain Modern & Tipografi Fungsional',
        '1. Proporsi Warna 60-30-10: 60% kanvas netral, 30% struktur, 10% aksen aksi.',
        '2. Skala Tipografi: Batasi maksimal 2 keluarga huruf utama + 1 monospace data.',
        '3. Kontras Aksesibilitas WCAG AA minimal 4.5:1 untuk teks bacaan reguler.',
        '4. Bento Grid: Gunakan satu titik fokus utama per layar agar mudah dipindai.',
      ],
      contentText: `# Prinsip Hierarki Visual & Sistem Grid Bento

## 1. Disiplin Warna 60-30-10
- **60% Kanvas Netral**: Memberi ruang napas bagi mata saat membaca berjam-jam.
- **30% Permukaan Struktural**: Kartu materi, garis pemisah halus, dan panel navigasi.
- **10% Warna Aksen**: Dikhususkan untuk tombol aksi utama, indikator progres, dan fokus aktif.

## 2. Aksesibilitas & Kontras
Pastikan rasio kontras teks reguler minimal **4.5:1** baik di *Light Mode* maupun *Dark Mode*, dan gunakan angka tabular (*tabular-nums*) pada setiap metrik agar kolom selalu sejajar.`,
    },
    {
      id: 'file_academic_writing',
      filename: 'template-essay-argumentatif.pdf',
      title: 'Struktur Esai Argumentatif & Sitasi APA 7',
      fileType: 'PDF',
      status: 'IN_PROGRESS',
      folderId: fEng,
      notes: 'Periksa kembali kalimat tesis di paragraf pembuka sebelum dikumpulkan.',
      pdfLines: [
        'Academic Writing Workshop - APA 7th Edition',
        '1. Thesis Statement: Harus spesifik, dapat diperdebatkan, dan memetakan argumen.',
        '2. Topic Sentence di awal setiap paragraf tubuh mengikat bukti empiris.',
        '3. Counter-argument & Rebuttal meningkatkan objektivitas tulisan ilmiah.',
        '4. Format Sitasi Dalam Teks: (Putra & Sari, 2025, hlm. 42).',
      ],
      contentText: `# Struktur Esai Argumentatif & Sitasi APA 7

## Kerangka 5 Bagian
1. **Pendahuluan & Thesis Statement**: Konteks isu + posisi argumen yang terukur.
2. **Argumen Utama 1 & Bukti Jurnal**: Kutipan literatur 5 tahun terakhir.
3. **Argumen Utama 2 & Analisis Data**: Hubungkan data kuantitatif dengan klaim.
4. **Counter-Argument & Rebuttal**: Akui sudut pandang lain, lalu sanggah dengan bukti kuat.
5. **Simpulan**: Sintesis temuan tanpa memperkenalkan klaim baru.

## Pengingat Format APA 7
- Penulis tunggal: \`(Wijaya, 2024)\`
- Dua penulis: \`(Wijaya & Lestari, 2025)\`
- Tiga atau lebih: \`(Wijaya et al., 2026)\``,
    },
    {
      id: 'file_binary_tree',
      filename: 'cheatsheet-avl-redblack-tree.pdf',
      title: 'Cheatsheet AVL Tree & Rotasi Seimbang',
      fileType: 'PDF',
      status: 'COMPLETED',
      folderId: fAlgo,
      notes: 'Balance factor harus selalu berada di rentang {-1, 0, +1}.',
      pdfLines: [
        'Self-Balancing Binary Search Trees (AVL)',
        '1. Balance Factor(N) = Height(Left) - Height(Right) dalam rentang [-1, 1].',
        '2. Empat Kasus Rotasi: LL (Single Right), RR (Single Left), LR, dan RL.',
        '3. Kompleksitas Search, Insert, Delete terjamin O(log n) pada kasus terburuk.',
      ],
      contentText: `# Cheatsheet AVL Tree & Rotasi Seimbang

## Definisi Balance Factor
\`BF(node) = height(node.left) - height(node.right)\`

Jika \`|BF| > 1\`, lakukan salah satu dari 4 rotasi:
- **LL Case**: *Single Right Rotation*
- **RR Case**: *Single Left Rotation*
- **LR Case**: *Left Rotation* pada anak kiri, lalu *Right Rotation* pada akar
- **RL Case**: *Right Rotation* pada anak kanan, lalu *Left Rotation* pada akar`,
    },
  ];

  const insertFile = db.prepare(`
    INSERT INTO file_items (id, title, file_url, file_type, file_size, status, notes, content_text, folder_id, user_id, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  seededDocs.forEach((doc, idx) => {
    const filePath = path.join(UPLOADS_DIR, doc.filename);
    const pdfBuffer = createSamplePdfBuffer(doc.title, doc.pdfLines);
    fs.writeFileSync(filePath, pdfBuffer);

    const createdAt = new Date(Date.now() - (idx + 1) * 3600 * 1000 * 6).toISOString();
    insertFile.run(
      doc.id,
      doc.title,
      `/uploads/${doc.filename}`,
      doc.fileType,
      pdfBuffer.length,
      doc.status,
      doc.notes,
      doc.contentText,
      doc.folderId,
      mainUserId,
      createdAt,
      createdAt
    );
  });

  // Seed some completed files for peers so leaderboard counts look realistic
  for (const p of peers) {
    const count = Math.max(2, Math.floor(p.xp / 110));
    for (let i = 0; i < count; i++) {
      insertFile.run(
        createId('file'),
        `Materi Belajar #${i + 1}`,
        '/uploads/modul-04-graf-dijkstra.pdf',
        'PDF',
        4200,
        'COMPLETED',
        '',
        '',
        null,
        p.id,
        now,
        now
      );
    }
  }

  ensureTodayQuests(mainUserId);
}

export function getUserProfile(userId: string) {
  const row = db
    .prepare(
      `SELECT id, name, email, xp, coins, streak_count, streak_freezes, last_active_date,
              equipped_item, equipped_hat, equipped_glasses, equipped_background, equipped_mascot
       FROM users WHERE id = ?`
    )
    .get(userId) as
    | {
        id: string;
        name: string;
        email: string;
        xp: number;
        coins: number;
        streak_count: number;
        streak_freezes: number | null;
        last_active_date: string;
        equipped_item: string | null;
        equipped_hat: string | null;
        equipped_glasses: string | null;
        equipped_background: string | null;
        equipped_mascot: string | null;
      }
    | undefined;

  if (!row) return null;

  const lvl = calculateLevel(row.xp);
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    xp: row.xp,
    coins: row.coins,
    streakCount: row.streak_count,
    streakFreezes: row.streak_freezes ?? 0,
    lastActiveDate: row.last_active_date,
    equippedItem: row.equipped_item,
    equippedHat: row.equipped_hat,
    equippedGlasses: row.equipped_glasses,
    equippedBackground: row.equipped_background,
    equippedMascot: row.equipped_mascot ?? 'frogy',
    ...lvl,
  };
}

export function advanceDailyQuest(userId: string, questKey: string, amount = 1) {
  ensureTodayQuests(userId);
  const today = getTodayDateStr();
  const quest = db
    .prepare(
      `SELECT * FROM daily_quests WHERE user_id = ? AND date = ? AND quest_key = ? LIMIT 1`
    )
    .get(userId, today, questKey) as
    | {
        id: string;
        title: string;
        target_count: number;
        current_count: number;
        xp_reward: number;
        coin_reward: number;
        is_completed: number;
      }
    | undefined;

  if (!quest || quest.is_completed === 1) {
    return null;
  }

  const nextCount = Math.min(quest.target_count, quest.current_count + amount);
  const completedNow = nextCount >= quest.target_count ? 1 : 0;

  db.prepare(`UPDATE daily_quests SET current_count = ?, is_completed = ? WHERE id = ?`).run(
    nextCount,
    completedNow,
    quest.id
  );

  if (completedNow === 1) {
    db.prepare(`UPDATE users SET xp = xp + ?, coins = coins + ? WHERE id = ?`).run(
      quest.xp_reward,
      quest.coin_reward,
      userId
    );
    return {
      title: quest.title,
      xpReward: quest.xp_reward,
      coinReward: quest.coin_reward,
    };
  }
  return null;
}

export function touchUserStreak(userId: string): {
  streakUpdated: boolean;
  newStreak: number;
  streakFreezeUsed: boolean;
} {
  const today = getTodayDateStr();
  const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
  const twoDaysAgo = new Date(Date.now() - 2 * 86400000).toISOString().slice(0, 10);

  const row = db
    .prepare('SELECT streak_count, streak_freezes, last_active_date FROM users WHERE id = ?')
    .get(userId) as
    | { streak_count: number; streak_freezes: number | null; last_active_date: string }
    | undefined;

  if (!row) return { streakUpdated: false, newStreak: 0, streakFreezeUsed: false };

  const lastDate = row.last_active_date.slice(0, 10);
  if (lastDate === today) {
    return { streakUpdated: false, newStreak: row.streak_count, streakFreezeUsed: false };
  }

  let nextStreak = 1;
  let nextFreezes = row.streak_freezes ?? 0;
  let streakFreezeUsed = false;

  if (lastDate === yesterday) {
    nextStreak = row.streak_count + 1;
  } else if (lastDate === twoDaysAgo && row.streak_count > 0 && nextFreezes > 0) {
    nextStreak = row.streak_count + 1;
    nextFreezes -= 1;
    streakFreezeUsed = true;
  }

  db.prepare(
    'UPDATE users SET streak_count = ?, streak_freezes = ?, last_active_date = ? WHERE id = ?'
  ).run(nextStreak, nextFreezes, today, userId);

  return { streakUpdated: true, newStreak: nextStreak, streakFreezeUsed };
}

export function ensureFirebaseUserInDb(uid: string, email: string, name: string) {
  const existing = db.prepare('SELECT id FROM users WHERE id = ?').get(uid) as { id: string } | undefined;
  if (existing) {
    ensureTodayQuests(uid);
    return;
  }

  const now = new Date().toISOString();
  const today = getTodayDateStr();
  const safeEmail = (email || `${uid}@animalstudy.local`).slice(0, 180);
  const safeName = (name || 'Pelajar AnimalStudy').slice(0, 100);
  const randomPw = bcrypt.hashSync(crypto.randomBytes(24).toString('hex'), 6);

  const tx = db.transaction(() => {
    db.prepare(
      `INSERT OR IGNORE INTO users (
         id, name, email, password, xp, coins, streak_count, streak_freezes, last_active_date,
         equipped_item, equipped_hat, equipped_glasses, equipped_background, equipped_mascot, created_at
       ) VALUES (?, ?, ?, ?, 120, 150, 1, 0, ?, 'pita-pink', 'pita-pink', NULL, 'bg-teratai', 'frogy', ?)`
    ).run(uid, safeName, safeEmail, randomPw, today, now);

    const inv = db.prepare(
      `INSERT OR IGNORE INTO user_inventory (id, user_id, shop_item_id, purchased_at) VALUES (?, ?, ?, ?)`
    );
    inv.run(createId('inv'), uid, 'shop_pita_pink', now);
    inv.run(createId('inv'), uid, 'shop_bg_teratai', now);
    inv.run(createId('inv'), uid, 'shop_mascot_frogy', now);

    ensureTodayQuests(uid);
  });
  tx();
}

export function recordTransaction(
  userId: string,
  type: string,
  xpDelta: number,
  coinsDelta: number,
  reason: string,
  meta: Record<string, unknown> = {}
) {
  db.prepare(
    `INSERT INTO transactions (id, user_id, type, xp_delta, coins_delta, reason, meta_json, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    createId('tx'),
    userId,
    type.slice(0, 60),
    Math.trunc(xpDelta),
    Math.trunc(coinsDelta),
    reason.slice(0, 180),
    JSON.stringify(meta).slice(0, 2000),
    new Date().toISOString()
  );
}

