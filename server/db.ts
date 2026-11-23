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
      onboarding_completed TEXT NOT NULL DEFAULT '{}',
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

    CREATE TABLE IF NOT EXISTS attendance_courses (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      moodle_course_id INTEGER,
      course_code TEXT NOT NULL,
      course_name TEXT NOT NULL,
      session_type TEXT NOT NULL DEFAULT 'lecture',
      occ TEXT,
      total_required_classes INTEGER NOT NULL DEFAULT 14,
      min_threshold_percent INTEGER NOT NULL DEFAULT 80,
      sync_source TEXT NOT NULL DEFAULT 'manual',
      api_restricted INTEGER NOT NULL DEFAULT 0,
      restriction_reason TEXT,
      present_count INTEGER NOT NULL DEFAULT 0,
      late_count INTEGER NOT NULL DEFAULT 0,
      excused_count INTEGER NOT NULL DEFAULT 0,
      absent_count INTEGER NOT NULL DEFAULT 0,
      last_synced_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS attendance_records (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      attendance_course_id TEXT NOT NULL,
      course_code TEXT NOT NULL,
      session_type TEXT NOT NULL DEFAULT 'lecture',
      occ TEXT,
      session_date TEXT NOT NULL,
      start_time TEXT,
      end_time TEXT,
      timezone TEXT DEFAULT 'Asia/Kuala_Lumpur',
      schedule_id TEXT,
      status TEXT NOT NULL DEFAULT 'present',
      note TEXT NOT NULL DEFAULT '',
      source TEXT NOT NULL DEFAULT 'manual',
      moodle_session_id INTEGER,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (attendance_course_id) REFERENCES attendance_courses(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS attendance_schedules (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      attendance_course_id TEXT,
      moodle_course_id INTEGER,
      course_code TEXT NOT NULL,
      course_name TEXT NOT NULL,
      session_type TEXT NOT NULL DEFAULT 'lecture',
      occ TEXT,
      day_of_week INTEGER NOT NULL,
      start_time TEXT NOT NULL,
      end_time TEXT NOT NULL,
      allow_early_minutes INTEGER NOT NULL DEFAULT 0,
      late_after_minutes INTEGER NOT NULL DEFAULT 15,
      timezone TEXT NOT NULL DEFAULT 'Asia/Kuala_Lumpur',
      manual_override_allowed INTEGER NOT NULL DEFAULT 1,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS lms_grades (
      id TEXT PRIMARY KEY,
      connection_id TEXT NOT NULL,
      moodle_course_id INTEGER NOT NULL,
      moodle_item_id INTEGER NOT NULL,
      item_name TEXT NOT NULL,
      item_module TEXT NOT NULL DEFAULT 'grade',
      category_name TEXT NOT NULL DEFAULT '',
      grade_raw REAL,
      grade_min REAL,
      grade_max REAL,
      grade_formatted TEXT NOT NULL DEFAULT '-',
      percentage_formatted TEXT NOT NULL DEFAULT '-',
      weight_formatted TEXT NOT NULL DEFAULT '',
      range_formatted TEXT NOT NULL DEFAULT '',
      feedback TEXT NOT NULL DEFAULT '',
      UNIQUE(connection_id, moodle_course_id, moodle_item_id),
      FOREIGN KEY (connection_id) REFERENCES lms_connections(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS lms_quizzes (
      id TEXT PRIMARY KEY,
      connection_id TEXT NOT NULL,
      moodle_course_id INTEGER NOT NULL,
      moodle_quiz_id INTEGER NOT NULL,
      cmid INTEGER NOT NULL,
      name TEXT NOT NULL,
      intro TEXT NOT NULL DEFAULT '',
      time_open TEXT,
      time_close TEXT,
      time_limit_minutes INTEGER NOT NULL DEFAULT 0,
      attempts_allowed INTEGER NOT NULL DEFAULT 0,
      attempts_count INTEGER NOT NULL DEFAULT 0,
      best_grade REAL,
      grade_max REAL,
      url TEXT NOT NULL,
      UNIQUE(connection_id, moodle_quiz_id),
      FOREIGN KEY (connection_id) REFERENCES lms_connections(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS lms_calendar_events (
      id TEXT PRIMARY KEY,
      connection_id TEXT NOT NULL,
      moodle_event_id INTEGER NOT NULL,
      moodle_course_id INTEGER,
      course_shortname TEXT NOT NULL DEFAULT '',
      title TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      event_type TEXT NOT NULL DEFAULT 'course',
      module_name TEXT,
      start_at TEXT NOT NULL,
      end_at TEXT,
      url TEXT,
      UNIQUE(connection_id, moodle_event_id),
      FOREIGN KEY (connection_id) REFERENCES lms_connections(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS lms_groups (
      id TEXT PRIMARY KEY,
      connection_id TEXT NOT NULL,
      moodle_course_id INTEGER NOT NULL,
      moodle_group_id INTEGER NOT NULL,
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      members_json TEXT NOT NULL DEFAULT '[]',
      UNIQUE(connection_id, moodle_course_id, moodle_group_id),
      FOREIGN KEY (connection_id) REFERENCES lms_connections(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS lms_notifications (
      id TEXT PRIMARY KEY,
      connection_id TEXT NOT NULL,
      moodle_notification_id INTEGER NOT NULL,
      subject TEXT NOT NULL,
      short_message TEXT NOT NULL DEFAULT '',
      full_message TEXT NOT NULL DEFAULT '',
      component TEXT NOT NULL DEFAULT 'mod_assign',
      event_type TEXT NOT NULL DEFAULT '',
      is_read INTEGER NOT NULL DEFAULT 0,
      context_url TEXT,
      created_at_moodle TEXT NOT NULL,
      UNIQUE(connection_id, moodle_notification_id),
      FOREIGN KEY (connection_id) REFERENCES lms_connections(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS lms_module_completions (
      id TEXT PRIMARY KEY,
      connection_id TEXT NOT NULL,
      moodle_course_id INTEGER NOT NULL,
      cmid INTEGER NOT NULL,
      completed INTEGER NOT NULL DEFAULT 0,
      time_completed TEXT,
      UNIQUE(connection_id, cmid),
      FOREIGN KEY (connection_id) REFERENCES lms_connections(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_att_courses_user ON attendance_courses(user_id);
    CREATE INDEX IF NOT EXISTS idx_att_records_course ON attendance_records(attendance_course_id);
    CREATE INDEX IF NOT EXISTS idx_att_records_user ON attendance_records(user_id, session_date);
    CREATE INDEX IF NOT EXISTS idx_att_schedules_user ON attendance_schedules(user_id, day_of_week);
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
    db.exec(`ALTER TABLE users ADD COLUMN onboarding_completed TEXT NOT NULL DEFAULT '{}'`);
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

  for (const alterSql of [
    `ALTER TABLE attendance_records ADD COLUMN start_time TEXT`,
    `ALTER TABLE attendance_records ADD COLUMN end_time TEXT`,
    `ALTER TABLE attendance_records ADD COLUMN timezone TEXT DEFAULT 'Asia/Kuala_Lumpur'`,
    `ALTER TABLE attendance_records ADD COLUMN schedule_id TEXT`,
    `ALTER TABLE lms_announcements ADD COLUMN pinned INTEGER NOT NULL DEFAULT 0`,
    `ALTER TABLE lms_announcements ADD COLUMN is_unread INTEGER NOT NULL DEFAULT 0`,
  ]) {
    try {
      db.exec(alterSql);
    } catch {
      // Column already exists
    }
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

export function parseOnboardingCompleted(raw?: string | null): Record<string, boolean> {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const allowed = ['dashboard', 'spectrum', 'attendance', 'hunter', 'focus', 'wrapped'];
    const clean: Record<string, boolean> = {};
    for (const k of allowed) {
      if (parsed[k] === true) clean[k] = true;
    }
    return clean;
  } catch {
    return {};
  }
}

export function getUserProfile(userId: string) {
  const row = db
    .prepare(
      `SELECT id, name, email, xp, coins, streak_count, streak_freezes, last_active_date,
              equipped_item, equipped_hat, equipped_glasses, equipped_background, equipped_mascot,
              onboarding_completed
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
        onboarding_completed: string | null;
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
    onboardingCompleted: parseOnboardingCompleted(row.onboarding_completed),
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

const ONBOARDING_FEATURE_KEYS = new Set([
  'dashboard',
  'spectrum',
  'attendance',
  'hunter',
  'focus',
  'wrapped',
]);

export function getUserOnboardingCompleted(userId: string): Record<string, boolean> {
  const row = db
    .prepare('SELECT onboarding_completed FROM users WHERE id = ?')
    .get(userId) as { onboarding_completed: string | null } | undefined;
  return parseOnboardingCompleted(row?.onboarding_completed);
}

export function updateUserOnboarding(
  userId: string,
  featureKey: string,
  completed: boolean
): Record<string, boolean> {
  const current = getUserOnboardingCompleted(userId);
  if (ONBOARDING_FEATURE_KEYS.has(featureKey)) {
    if (completed) {
      current[featureKey] = true;
    } else {
      delete current[featureKey];
    }
  }
  db.prepare('UPDATE users SET onboarding_completed = ? WHERE id = ?').run(
    JSON.stringify(current),
    userId
  );
  return current;
}

export interface DbAttendanceCourse {
  id: string;
  userId: string;
  moodleCourseId: number | null;
  courseCode: string;
  courseName: string;
  sessionType: 'lecture' | 'tutorial';
  occ: string | null;
  totalRequiredClasses: number;
  minThresholdPercent: number;
  syncSource: 'spectrum' | 'manual';
  apiRestricted: boolean;
  restrictionReason: string | null;
  presentCount: number;
  lateCount: number;
  excusedCount: number;
  absentCount: number;
  lastSyncedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface DbAttendanceRecord {
  id: string;
  userId: string;
  attendanceCourseId: string;
  courseCode: string;
  sessionType: 'lecture' | 'tutorial';
  occ: string | null;
  sessionDate: string;
  startTime: string | null;
  endTime: string | null;
  timezone: string | null;
  scheduleId: string | null;
  status: 'present' | 'late' | 'excused' | 'absent';
  note: string;
  source: 'spectrum' | 'manual';
  moodleSessionId: number | null;
  createdAt: string;
  updatedAt: string;
}

export interface DbAttendanceSchedule {
  id: string;
  userId: string;
  attendanceCourseId: string | null;
  moodleCourseId: number | null;
  courseCode: string;
  courseName: string;
  sessionType: 'lecture' | 'tutorial';
  occ: string | null;
  dayOfWeek: number;
  startTime: string;
  endTime: string;
  allowEarlyMinutes: number;
  lateAfterMinutes: number;
  timezone: string;
  manualOverrideAllowed: boolean;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

function mapAttendanceCourseRow(row: Record<string, unknown>): DbAttendanceCourse {
  return {
    id: String(row.id),
    userId: String(row.user_id),
    moodleCourseId: row.moodle_course_id == null ? null : Number(row.moodle_course_id),
    courseCode: String(row.course_code),
    courseName: String(row.course_name),
    sessionType: row.session_type === 'tutorial' ? 'tutorial' : 'lecture',
    occ: row.occ ? String(row.occ) : null,
    totalRequiredClasses: Number(row.total_required_classes ?? 14),
    minThresholdPercent: Number(row.min_threshold_percent ?? 80),
    syncSource: row.sync_source === 'spectrum' ? 'spectrum' : 'manual',
    apiRestricted: Number(row.api_restricted ?? 0) === 1,
    restrictionReason: row.restriction_reason ? String(row.restriction_reason) : null,
    presentCount: Number(row.present_count ?? 0),
    lateCount: Number(row.late_count ?? 0),
    excusedCount: Number(row.excused_count ?? 0),
    absentCount: Number(row.absent_count ?? 0),
    lastSyncedAt: row.last_synced_at ? String(row.last_synced_at) : null,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

function mapAttendanceRecordRow(row: Record<string, unknown>): DbAttendanceRecord {
  const s = String(row.status);
  const status: DbAttendanceRecord['status'] =
    s === 'late' || s === 'excused' || s === 'absent' ? s : 'present';
  return {
    id: String(row.id),
    userId: String(row.user_id),
    attendanceCourseId: String(row.attendance_course_id),
    courseCode: String(row.course_code),
    sessionType: row.session_type === 'tutorial' ? 'tutorial' : 'lecture',
    occ: row.occ ? String(row.occ) : null,
    sessionDate: String(row.session_date),
    startTime: row.start_time ? String(row.start_time) : null,
    endTime: row.end_time ? String(row.end_time) : null,
    timezone: row.timezone ? String(row.timezone) : null,
    scheduleId: row.schedule_id ? String(row.schedule_id) : null,
    status,
    note: String(row.note ?? ''),
    source: row.source === 'spectrum' ? 'spectrum' : 'manual',
    moodleSessionId: row.moodle_session_id == null ? null : Number(row.moodle_session_id),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

function mapAttendanceScheduleRow(row: Record<string, unknown>): DbAttendanceSchedule {
  return {
    id: String(row.id),
    userId: String(row.user_id),
    attendanceCourseId: row.attendance_course_id ? String(row.attendance_course_id) : null,
    moodleCourseId: row.moodle_course_id == null ? null : Number(row.moodle_course_id),
    courseCode: String(row.course_code),
    courseName: String(row.course_name),
    sessionType: row.session_type === 'tutorial' ? 'tutorial' : 'lecture',
    occ: row.occ ? String(row.occ) : null,
    dayOfWeek: Number(row.day_of_week ?? 1),
    startTime: String(row.start_time || '09:00'),
    endTime: String(row.end_time || '10:00'),
    allowEarlyMinutes: Number(row.allow_early_minutes ?? 0),
    lateAfterMinutes: Number(row.late_after_minutes ?? 15),
    timezone: String(row.timezone || 'Asia/Kuala_Lumpur'),
    manualOverrideAllowed: Number(row.manual_override_allowed ?? 1) === 1,
    isActive: Number(row.is_active ?? 1) === 1,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export function listAttendanceTracker(userId: string): {
  courses: DbAttendanceCourse[];
  records: DbAttendanceRecord[];
} {
  const courseRows = db
    .prepare('SELECT * FROM attendance_courses WHERE user_id = ? ORDER BY updated_at DESC, course_code ASC')
    .all(userId) as Record<string, unknown>[];
  const recordRows = db
    .prepare('SELECT * FROM attendance_records WHERE user_id = ? ORDER BY session_date DESC, created_at DESC')
    .all(userId) as Record<string, unknown>[];
  return {
    courses: courseRows.map(mapAttendanceCourseRow),
    records: recordRows.map(mapAttendanceRecordRow),
  };
}

export function recalculateAttendanceCourseCounts(courseId: string): DbAttendanceCourse | null {
  const existing = db.prepare('SELECT * FROM attendance_courses WHERE id = ?').get(courseId) as
    | Record<string, unknown>
    | undefined;
  if (!existing) return null;

  const counts = db
    .prepare(
      `SELECT
         SUM(CASE WHEN status = 'present' THEN 1 ELSE 0 END) as present_cnt,
         SUM(CASE WHEN status = 'late' THEN 1 ELSE 0 END) as late_cnt,
         SUM(CASE WHEN status = 'excused' THEN 1 ELSE 0 END) as excused_cnt,
         SUM(CASE WHEN status = 'absent' THEN 1 ELSE 0 END) as absent_cnt,
         COUNT(*) as total_cnt
       FROM attendance_records WHERE attendance_course_id = ?`
    )
    .get(courseId) as {
    present_cnt: number | null;
    late_cnt: number | null;
    excused_cnt: number | null;
    absent_cnt: number | null;
    total_cnt: number;
  };

  if (counts.total_cnt > 0) {
    const now = new Date().toISOString();
    db.prepare(
      `UPDATE attendance_courses
       SET present_count = ?, late_count = ?, excused_count = ?, absent_count = ?, updated_at = ?
       WHERE id = ?`
    ).run(
      counts.present_cnt ?? 0,
      counts.late_cnt ?? 0,
      counts.excused_cnt ?? 0,
      counts.absent_cnt ?? 0,
      now,
      courseId
    );
  }

  const updated = db.prepare('SELECT * FROM attendance_courses WHERE id = ?').get(courseId) as
    | Record<string, unknown>
    | undefined;
  return updated ? mapAttendanceCourseRow(updated) : null;
}

export function upsertAttendanceCourse(
  userId: string,
  input: {
    id?: string;
    moodleCourseId?: number | null;
    courseCode: string;
    courseName: string;
    sessionType?: 'lecture' | 'tutorial';
    occ?: string | null;
    totalRequiredClasses?: number;
    minThresholdPercent?: number;
    syncSource?: 'spectrum' | 'manual';
    apiRestricted?: boolean;
    restrictionReason?: string | null;
    presentCount?: number;
    lateCount?: number;
    excusedCount?: number;
    absentCount?: number;
    lastSyncedAt?: string | null;
  }
): DbAttendanceCourse {
  const now = new Date().toISOString();
  const sessionType = input.sessionType === 'tutorial' ? 'tutorial' : 'lecture';
  const moodleCourseId = input.moodleCourseId ?? null;
  const occ = input.occ ? input.occ.trim().slice(0, 40) : null;

  let existing: Record<string, unknown> | undefined;
  if (input.id) {
    existing = db
      .prepare('SELECT * FROM attendance_courses WHERE id = ? AND user_id = ?')
      .get(input.id, userId) as Record<string, unknown> | undefined;
  } else if (moodleCourseId != null) {
    existing = db
      .prepare(
        'SELECT * FROM attendance_courses WHERE user_id = ? AND moodle_course_id = ? AND session_type = ? LIMIT 1'
      )
      .get(userId, moodleCourseId, sessionType) as Record<string, unknown> | undefined;
  } else {
    existing = db
      .prepare(
        'SELECT * FROM attendance_courses WHERE user_id = ? AND LOWER(course_code) = LOWER(?) AND session_type = ? LIMIT 1'
      )
      .get(userId, input.courseCode.trim(), sessionType) as Record<string, unknown> | undefined;
  }

  const totalReq = Math.max(1, Math.min(60, Math.round(input.totalRequiredClasses ?? Number(existing?.total_required_classes ?? 14))));
  const minPct = Math.max(50, Math.min(100, Math.round(input.minThresholdPercent ?? Number(existing?.min_threshold_percent ?? 80))));

  if (existing) {
    const id = String(existing.id);
    db.prepare(
      `UPDATE attendance_courses
       SET moodle_course_id = ?, course_code = ?, course_name = ?, session_type = ?, occ = ?,
           total_required_classes = ?, min_threshold_percent = ?, sync_source = ?,
           api_restricted = ?, restriction_reason = ?,
           present_count = ?, late_count = ?, excused_count = ?, absent_count = ?,
           last_synced_at = ?, updated_at = ?
       WHERE id = ? AND user_id = ?`
    ).run(
      moodleCourseId ?? existing.moodle_course_id,
      input.courseCode.trim().slice(0, 40),
      input.courseName.trim().slice(0, 180),
      sessionType,
      occ ?? existing.occ,
      totalReq,
      minPct,
      input.syncSource ?? existing.sync_source,
      input.apiRestricted !== undefined ? (input.apiRestricted ? 1 : 0) : existing.api_restricted,
      input.restrictionReason !== undefined ? input.restrictionReason : existing.restriction_reason,
      input.presentCount ?? Number(existing.present_count ?? 0),
      input.lateCount ?? Number(existing.late_count ?? 0),
      input.excusedCount ?? Number(existing.excused_count ?? 0),
      input.absentCount ?? Number(existing.absent_count ?? 0),
      input.lastSyncedAt !== undefined ? input.lastSyncedAt : existing.last_synced_at,
      now,
      id,
      userId
    );
    const updated = db.prepare('SELECT * FROM attendance_courses WHERE id = ?').get(id) as Record<string, unknown>;
    return mapAttendanceCourseRow(updated);
  }

  const id = input.id && /^[a-zA-Z0-9_-]{3,80}$/.test(input.id) ? input.id : createId('attc');
  db.prepare(
    `INSERT INTO attendance_courses (
       id, user_id, moodle_course_id, course_code, course_name, session_type, occ,
       total_required_classes, min_threshold_percent, sync_source, api_restricted, restriction_reason,
       present_count, late_count, excused_count, absent_count, last_synced_at, created_at, updated_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    userId,
    moodleCourseId,
    input.courseCode.trim().slice(0, 40),
    input.courseName.trim().slice(0, 180),
    sessionType,
    occ,
    totalReq,
    minPct,
    input.syncSource === 'spectrum' ? 'spectrum' : 'manual',
    input.apiRestricted ? 1 : 0,
    input.restrictionReason ? input.restrictionReason.slice(0, 240) : null,
    Math.max(0, Math.round(input.presentCount ?? 0)),
    Math.max(0, Math.round(input.lateCount ?? 0)),
    Math.max(0, Math.round(input.excusedCount ?? 0)),
    Math.max(0, Math.round(input.absentCount ?? 0)),
    input.lastSyncedAt ?? null,
    now,
    now
  );
  const created = db.prepare('SELECT * FROM attendance_courses WHERE id = ?').get(id) as Record<string, unknown>;
  return mapAttendanceCourseRow(created);
}

export function deleteAttendanceCourse(userId: string, courseId: string): boolean {
  const res = db
    .prepare('DELETE FROM attendance_courses WHERE id = ? AND user_id = ?')
    .run(courseId, userId);
  return res.changes > 0;
}

export function createAttendanceRecord(
  userId: string,
  input: {
    id?: string;
    attendanceCourseId: string;
    courseCode?: string;
    sessionType?: 'lecture' | 'tutorial';
    occ?: string | null;
    sessionDate: string;
    startTime?: string | null;
    endTime?: string | null;
    timezone?: string | null;
    scheduleId?: string | null;
    status: 'present' | 'late' | 'excused' | 'absent';
    note?: string;
    source?: 'spectrum' | 'manual';
    moodleSessionId?: number | null;
  }
): { record: DbAttendanceRecord; course: DbAttendanceCourse } {
  const course = db
    .prepare('SELECT * FROM attendance_courses WHERE id = ? AND user_id = ?')
    .get(input.attendanceCourseId, userId) as Record<string, unknown> | undefined;
  if (!course) {
    throw new Error('Attendance course not found');
  }

  const now = new Date().toISOString();
  const id = input.id && /^[a-zA-Z0-9_-]{3,80}$/.test(input.id) ? input.id : createId('attr');
  const sessionType =
    input.sessionType === 'tutorial' || course.session_type === 'tutorial' ? 'tutorial' : 'lecture';
  const occ = input.occ !== undefined ? input.occ : course.occ ? String(course.occ) : null;
  const courseCode = (input.courseCode || String(course.course_code)).trim().slice(0, 40);

  if (input.moodleSessionId != null) {
    const existingSynced = db
      .prepare(
        'SELECT id FROM attendance_records WHERE user_id = ? AND attendance_course_id = ? AND moodle_session_id = ? LIMIT 1'
      )
      .get(userId, input.attendanceCourseId, input.moodleSessionId) as { id: string } | undefined;
    if (existingSynced) {
      return updateAttendanceRecord(userId, existingSynced.id, {
        status: input.status,
        sessionDate: input.sessionDate,
        note: input.note,
        occ,
      })!;
    }
  }

  db.prepare(
    `INSERT INTO attendance_records (
       id, user_id, attendance_course_id, course_code, session_type, occ, session_date,
       start_time, end_time, timezone, schedule_id, status, note, source, moodle_session_id, created_at, updated_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    userId,
    input.attendanceCourseId,
    courseCode,
    sessionType,
    occ ? occ.slice(0, 40) : null,
    input.sessionDate.slice(0, 32),
    input.startTime ? input.startTime.slice(0, 10) : null,
    input.endTime ? input.endTime.slice(0, 10) : null,
    input.timezone ? input.timezone.slice(0, 64) : 'Asia/Kuala_Lumpur',
    input.scheduleId ? input.scheduleId.slice(0, 128) : null,
    input.status,
    (input.note ?? '').slice(0, 240),
    input.source === 'spectrum' ? 'spectrum' : 'manual',
    input.moodleSessionId ?? null,
    now,
    now
  );

  const updatedCourse = recalculateAttendanceCourseCounts(input.attendanceCourseId)!;
  const row = db.prepare('SELECT * FROM attendance_records WHERE id = ?').get(id) as Record<string, unknown>;
  return { record: mapAttendanceRecordRow(row), course: updatedCourse };
}

export function updateAttendanceRecord(
  userId: string,
  recordId: string,
  patch: {
    status?: 'present' | 'late' | 'excused' | 'absent';
    sessionDate?: string;
    note?: string;
    occ?: string | null;
  }
): { record: DbAttendanceRecord; course: DbAttendanceCourse } | null {
  const existing = db
    .prepare('SELECT * FROM attendance_records WHERE id = ? AND user_id = ?')
    .get(recordId, userId) as Record<string, unknown> | undefined;
  if (!existing) return null;

  const now = new Date().toISOString();
  db.prepare(
    `UPDATE attendance_records
     SET status = ?, session_date = ?, note = ?, occ = ?, updated_at = ?
     WHERE id = ? AND user_id = ?`
  ).run(
    patch.status ?? existing.status,
    (patch.sessionDate ?? String(existing.session_date)).slice(0, 32),
    (patch.note !== undefined ? patch.note : String(existing.note ?? '')).slice(0, 240),
    patch.occ !== undefined ? (patch.occ ? patch.occ.slice(0, 40) : null) : existing.occ,
    now,
    recordId,
    userId
  );

  const updatedCourse = recalculateAttendanceCourseCounts(String(existing.attendance_course_id))!;
  const row = db.prepare('SELECT * FROM attendance_records WHERE id = ?').get(recordId) as Record<string, unknown>;
  return { record: mapAttendanceRecordRow(row), course: updatedCourse };
}

export function deleteAttendanceRecord(
  userId: string,
  recordId: string
): { deleted: boolean; course: DbAttendanceCourse | null } {
  const existing = db
    .prepare('SELECT attendance_course_id FROM attendance_records WHERE id = ? AND user_id = ?')
    .get(recordId, userId) as { attendance_course_id: string } | undefined;
  if (!existing) return { deleted: false, course: null };

  db.prepare('DELETE FROM attendance_records WHERE id = ? AND user_id = ?').run(recordId, userId);

  // If that was the last record in the course, reset manual counts to 0
  const remaining = db
    .prepare('SELECT COUNT(*) as cnt FROM attendance_records WHERE attendance_course_id = ?')
    .get(existing.attendance_course_id) as { cnt: number };
  if (remaining.cnt === 0) {
    db.prepare(
      `UPDATE attendance_courses
       SET present_count = 0, late_count = 0, excused_count = 0, absent_count = 0, updated_at = ?
       WHERE id = ?`
    ).run(new Date().toISOString(), existing.attendance_course_id);
  }
  const updatedCourse = recalculateAttendanceCourseCounts(existing.attendance_course_id);
  return { deleted: true, course: updatedCourse };
}

export function listAttendanceSchedules(userId: string): DbAttendanceSchedule[] {
  const rows = db
    .prepare('SELECT * FROM attendance_schedules WHERE user_id = ? ORDER BY day_of_week ASC, start_time ASC')
    .all(userId) as Record<string, unknown>[];
  return rows.map(mapAttendanceScheduleRow);
}

export function upsertAttendanceSchedule(
  userId: string,
  input: {
    id?: string;
    attendanceCourseId?: string | null;
    moodleCourseId?: number | null;
    courseCode: string;
    courseName: string;
    sessionType?: 'lecture' | 'tutorial';
    occ?: string | null;
    dayOfWeek: number;
    startTime: string;
    endTime: string;
    allowEarlyMinutes?: number;
    lateAfterMinutes?: number;
    timezone?: string;
    manualOverrideAllowed?: boolean;
    isActive?: boolean;
  }
): DbAttendanceSchedule {
  const now = new Date().toISOString();
  const id =
    input.id && /^[a-zA-Z0-9_-]{3,80}$/.test(input.id) ? input.id : createId('attsch');
  const existing = db
    .prepare('SELECT * FROM attendance_schedules WHERE id = ? AND user_id = ?')
    .get(id, userId) as Record<string, unknown> | undefined;

  const dayOfWeek = Math.max(0, Math.min(6, Math.round(input.dayOfWeek)));
  const allowEarly = Math.max(0, Math.min(120, Math.round(input.allowEarlyMinutes ?? 0)));
  const lateAfter = Math.max(0, Math.min(180, Math.round(input.lateAfterMinutes ?? 15)));
  const sessionType = input.sessionType === 'tutorial' ? 'tutorial' : 'lecture';
  const occ = input.occ ? input.occ.trim().slice(0, 40) : null;
  const tz = (input.timezone || 'Asia/Kuala_Lumpur').trim().slice(0, 64);

  if (existing) {
    db.prepare(
      `UPDATE attendance_schedules
       SET attendance_course_id = ?, moodle_course_id = ?, course_code = ?, course_name = ?,
           session_type = ?, occ = ?, day_of_week = ?, start_time = ?, end_time = ?,
           allow_early_minutes = ?, late_after_minutes = ?, timezone = ?,
           manual_override_allowed = ?, is_active = ?, updated_at = ?
       WHERE id = ? AND user_id = ?`
    ).run(
      input.attendanceCourseId ?? existing.attendance_course_id,
      input.moodleCourseId ?? existing.moodle_course_id,
      input.courseCode.trim().slice(0, 40),
      input.courseName.trim().slice(0, 180),
      sessionType,
      occ,
      dayOfWeek,
      input.startTime.trim().slice(0, 10),
      input.endTime.trim().slice(0, 10),
      allowEarly,
      lateAfter,
      tz,
      input.manualOverrideAllowed !== undefined ? (input.manualOverrideAllowed ? 1 : 0) : existing.manual_override_allowed,
      input.isActive !== undefined ? (input.isActive ? 1 : 0) : existing.is_active,
      now,
      id,
      userId
    );
  } else {
    db.prepare(
      `INSERT INTO attendance_schedules (
         id, user_id, attendance_course_id, moodle_course_id, course_code, course_name,
         session_type, occ, day_of_week, start_time, end_time, allow_early_minutes, late_after_minutes,
         timezone, manual_override_allowed, is_active, created_at, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      userId,
      input.attendanceCourseId ?? null,
      input.moodleCourseId ?? null,
      input.courseCode.trim().slice(0, 40),
      input.courseName.trim().slice(0, 180),
      sessionType,
      occ,
      dayOfWeek,
      input.startTime.trim().slice(0, 10),
      input.endTime.trim().slice(0, 10),
      allowEarly,
      lateAfter,
      tz,
      input.manualOverrideAllowed === false ? 0 : 1,
      input.isActive === false ? 0 : 1,
      now,
      now
    );
  }

  const row = db
    .prepare('SELECT * FROM attendance_schedules WHERE id = ?')
    .get(id) as Record<string, unknown>;
  return mapAttendanceScheduleRow(row);
}

export function deleteAttendanceSchedule(userId: string, scheduleId: string): boolean {
  const res = db
    .prepare('DELETE FROM attendance_schedules WHERE id = ? AND user_id = ?')
    .run(scheduleId, userId);
  return res.changes > 0;
}

export function awardLmsActionReward(
  userId: string,
  input: {
    actionKey: string;
    type: string;
    xpDelta: number;
    coinsDelta: number;
    reason: string;
  }
): {
  awarded: boolean;
  xpGained: number;
  coinsGained: number;
  xp: number;
  coins: number;
  level: number;
  streakCount: number;
} {
  const userRow = db.prepare('SELECT * FROM users WHERE id = ?').get(userId) as
    | { xp: number; coins: number; streak_count: number; last_active_date: string }
    | undefined;
  if (!userRow) {
    return {
      awarded: false,
      xpGained: 0,
      coinsGained: 0,
      xp: 0,
      coins: 0,
      level: 1,
      streakCount: 0,
    };
  }

  const dup = db
    .prepare('SELECT id FROM transactions WHERE user_id = ? AND type = ? AND meta_json = ? LIMIT 1')
    .get(userId, input.type, JSON.stringify({ actionKey: input.actionKey })) as
    | { id: string }
    | undefined;
  if (dup) {
    return {
      awarded: false,
      xpGained: 0,
      coinsGained: 0,
      xp: userRow.xp,
      coins: userRow.coins,
      level: calculateLevel(userRow.xp).level,
      streakCount: userRow.streak_count,
    };
  }

  const today = getTodayDateStr();
  let newStreak = userRow.streak_count;
  if (userRow.last_active_date !== today) {
    const yesterday = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
    newStreak = userRow.last_active_date === yesterday ? userRow.streak_count + 1 : Math.max(1, userRow.streak_count);
  }

  const nextXp = userRow.xp + Math.max(0, Math.round(input.xpDelta));
  const nextCoins = userRow.coins + Math.max(0, Math.round(input.coinsDelta));

  db.transaction(() => {
    db.prepare(
      'UPDATE users SET xp = ?, coins = ?, streak_count = ?, last_active_date = ? WHERE id = ?'
    ).run(nextXp, nextCoins, newStreak, today, userId);

    db.prepare(
      `INSERT INTO transactions (id, user_id, type, xp_delta, coins_delta, reason, meta_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      createId('tx'),
      userId,
      input.type,
      Math.max(0, Math.round(input.xpDelta)),
      Math.max(0, Math.round(input.coinsDelta)),
      input.reason.slice(0, 180),
      JSON.stringify({ actionKey: input.actionKey }),
      new Date().toISOString()
    );
  })();

  return {
    awarded: true,
    xpGained: Math.max(0, Math.round(input.xpDelta)),
    coinsGained: Math.max(0, Math.round(input.coinsDelta)),
    xp: nextXp,
    coins: nextCoins,
    level: calculateLevel(nextXp).level,
    streakCount: newStreak,
  };
}


