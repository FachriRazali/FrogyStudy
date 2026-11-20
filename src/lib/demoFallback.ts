import { buildShopItems } from './firestoreStore';
import { SHOP_CATALOG } from './shopCatalog';
import {
  CalendarReminderItem,
  DailyQuestItem,
  FolderItem,
  LeaderboardEntry,
  ShopItemData,
  StudyFile,
  StudyLogEntry,
  StudyRoom,
  UserProfile,
} from '../types';

function todayIsoDate(): string {
  return new Date().toISOString().slice(0, 10);
}

export function getStaticPreviewData(): {
  user: UserProfile;
  quests: DailyQuestItem[];
  folders: FolderItem[];
  files: StudyFile[];
  shopItems: ShopItemData[];
  leaderboard: LeaderboardEntry[];
} {
  const today = todayIsoDate();
  const nowIso = new Date().toISOString();

  const user: UserProfile = {
    id: 'demo_preview',
    name: 'Nadia Putri (Pratinjau)',
    email: 'demo@animalstudy.app',
    xp: 480,
    coins: 240,
    streakCount: 5,
    streakFreezes: 1,
    longestStreak: 12,
    totalFocusMinutes: 345,
    campus: 'Universitas Indonesia',
    classGroup: 'IF-2024-A',
    referralCode: 'FRG-NADIA1',
    referredBy: null,
    referralCount: 1,
    lastActiveDate: today,
    equippedItem: 'pita-pink',
    equippedHat: 'pita-pink',
    equippedGlasses: 'kacamata-bulat',
    equippedBackground: 'bg-teratai',
    equippedMascot: 'frogy',
    level: 2,
    xpInCurrentLevel: 230,
    xpForNextLevel: 250,
  };

  const folders: FolderItem[] = [
    {
      id: 'folder_algo',
      name: 'Algoritma & Struktur Data',
      color: '#3E7B58',
      userId: user.id,
      createdAt: nowIso,
      fileCount: 1,
      completedCount: 0,
    },
    {
      id: 'folder_calc',
      name: 'Kalkulus Lanjut',
      color: '#2B8A9E',
      userId: user.id,
      createdAt: nowIso,
      fileCount: 1,
      completedCount: 0,
    },
    {
      id: 'folder_uiux',
      name: 'Desain UI/UX',
      color: '#FF4081',
      userId: user.id,
      createdAt: nowIso,
      fileCount: 1,
      completedCount: 1,
    },
    {
      id: 'folder_eng',
      name: 'Bahasa Inggris Akademik',
      color: '#E59524',
      userId: user.id,
      createdAt: nowIso,
      fileCount: 0,
      completedCount: 0,
    },
  ];

  const files: StudyFile[] = [
    {
      id: 'file_graf_dijkstra',
      title: 'Modul 04: Graf & Algoritma Dijkstra',
      fileUrl: '/uploads/modul-04-graf-dijkstra.pdf',
      fileType: 'PDF',
      fileSize: 4200,
      status: 'IN_PROGRESS',
      notes:
        '## Ringkasan Kunci\n- Dijkstra valid untuk bobot sisi non-negatif (w >= 0).\n- Kompleksitas dengan Binary Heap: O((V + E) log V).',
      contentText:
        '# Modul 04: Graf & Algoritma Dijkstra\n\n## 1. Definisi Graf Berbobot\nGraf berbobot dinyatakan sebagai **G = (V, E)** di mana setiap sisi *(u, v)* memiliki bobot non-negatif **w(u, v) >= 0**.\n\n## 2. Inti Algoritma Dijkstra\n1. Inisialisasi `dist[source] = 0` dan simpul lain `Infinity`.\n2. Gunakan *Min-Priority Queue* untuk memilih simpul dengan jarak minimum.\n3. Lakukan relaksasi sisi hingga seluruh simpul tercapai.',
      folderId: 'folder_algo',
      folderName: 'Algoritma & Struktur Data',
      folderColor: '#3E7B58',
      userId: user.id,
      createdAt: nowIso,
      updatedAt: nowIso,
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
      folderName: 'Kalkulus Lanjut',
      folderColor: '#2B8A9E',
      userId: user.id,
      createdAt: nowIso,
      updatedAt: nowIso,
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
      folderName: 'Desain UI/UX',
      folderColor: '#FF4081',
      userId: user.id,
      createdAt: nowIso,
      updatedAt: nowIso,
    },
  ];

  const quests: DailyQuestItem[] = [
    {
      id: 'q_daily_checkin',
      questKey: 'daily_checkin',
      title: 'Klaim bonus kehadiran belajar hari ini',
      targetCount: 1,
      currentCount: 0,
      xpReward: 25,
      coinReward: 15,
      isCompleted: false,
      date: today,
      userId: user.id,
    },
    {
      id: 'q_complete_file',
      questKey: 'complete_file',
      title: 'Selesaikan 2 materi atau tugas hari ini',
      targetCount: 2,
      currentCount: 1,
      xpReward: 60,
      coinReward: 30,
      isCompleted: false,
      date: today,
      userId: user.id,
    },
    {
      id: 'q_upload_file',
      questKey: 'upload_file',
      title: 'Unggah file atau buat 1 catatan materi baru',
      targetCount: 1,
      currentCount: 0,
      xpReward: 40,
      coinReward: 20,
      isCompleted: false,
      date: today,
      userId: user.id,
    },
    {
      id: 'q_save_notes',
      questKey: 'save_notes',
      title: 'Tulis dan simpan catatan di Mode Viewer',
      targetCount: 1,
      currentCount: 0,
      xpReward: 35,
      coinReward: 15,
      isCompleted: false,
      date: today,
      userId: user.id,
    },
    {
      id: 'q_create_folder',
      questKey: 'create_folder',
      title: 'Buat 1 folder mata kuliah baru di Study Drive',
      targetCount: 1,
      currentCount: 0,
      xpReward: 30,
      coinReward: 15,
      isCompleted: false,
      date: today,
      userId: user.id,
    },
    {
      id: 'q_customize_frogy',
      questKey: 'customize_frogy',
      title: 'Beli atau pasang aksesoris di Toko Maskot',
      targetCount: 1,
      currentCount: 0,
      xpReward: 35,
      coinReward: 20,
      isCompleted: false,
      date: today,
      userId: user.id,
    },
    {
      id: 'q_focus_sprint',
      questKey: 'focus_sprint',
      title: 'Tuntaskan 1 Sesi Fokus Belajar bersama maskot',
      targetCount: 1,
      currentCount: 0,
      xpReward: 55,
      coinReward: 25,
      isCompleted: false,
      date: today,
      userId: user.id,
    },
  ];

  const ownedIds = new Set(['shop_pita_pink', 'shop_kacamata_bulat', 'shop_bg_teratai']);
  const shopItems =
    SHOP_CATALOG.length > 0 ? buildShopItems(user, ownedIds) : ([] as ShopItemData[]);

  const leaderboard: LeaderboardEntry[] = [
    {
      rank: 1,
      id: 'demo_rival_1',
      name: 'Raka Pratama',
      xp: 890,
      level: 4,
      streakCount: 9,
      completedFiles: 11,
      campus: 'Universitas Indonesia',
      classGroup: 'IF-2024-A',
      weeklyFocusMinutes: 410,
      equippedHat: 'topi-wisuda',
      equippedGlasses: 'kacamata-pixel',
      equippedBackground: 'bg-perpustakaan',
      equippedMascot: 'fukurou',
      isCurrentUser: false,
    },
    {
      rank: 2,
      id: user.id,
      name: 'Nadia Putri',
      xp: user.xp,
      level: user.level,
      streakCount: user.streakCount,
      completedFiles: 1,
      campus: user.campus ?? 'Universitas Indonesia',
      classGroup: user.classGroup ?? 'IF-2024-A',
      weeklyFocusMinutes: 215,
      equippedHat: user.equippedHat,
      equippedGlasses: user.equippedGlasses,
      equippedBackground: user.equippedBackground,
      equippedMascot: user.equippedMascot,
      isCurrentUser: true,
    },
    {
      rank: 3,
      id: 'demo_rival_2',
      name: 'Salsa Wijaya',
      xp: 390,
      level: 2,
      streakCount: 4,
      completedFiles: 5,
      campus: 'Universiti Malaya',
      classGroup: 'CS-Year2',
      weeklyFocusMinutes: 175,
      equippedHat: 'mahkota-pink',
      equippedGlasses: 'kacamata-bintang',
      equippedBackground: 'bg-sakura',
      equippedMascot: 'neko',
      isCurrentUser: false,
    },
    {
      rank: 4,
      id: 'demo_rival_3',
      name: 'Aiman Hakim',
      xp: 340,
      level: 2,
      streakCount: 6,
      completedFiles: 4,
      campus: 'UKM',
      classGroup: 'FTSM-2024',
      weeklyFocusMinutes: 160,
      equippedHat: 'headphones',
      equippedGlasses: 'reading-glasses',
      equippedBackground: 'bg-teratai',
      equippedMascot: 'usagi',
      isCurrentUser: false,
    },
  ];

  return { user, quests, folders, files, shopItems, leaderboard };
}

export function getDemoStudyLogs(userId: string): StudyLogEntry[] {
  const logs: StudyLogEntry[] = [];
  const subjects = [
    'Algoritma & Struktur Data',
    'Kalkulus Lanjut',
    'Desain UI/UX',
    'Bahasa Inggris Akademik',
  ];
  const pattern = [25, 0, 50, 45, 75, 25, 0, 60, 40, 90, 30, 0, 55, 45];
  const now = new Date();
  for (let i = 111; i >= 0; i--) {
    const d = new Date(now);
    d.setDate(now.getDate() - i);
    const iso = d.toISOString().slice(0, 10);
    const mins = i === 0 ? 50 : pattern[(111 - i) % pattern.length];
    if (mins > 0) {
      const s1 = subjects[i % subjects.length];
      const s2 = subjects[(i + 1) % subjects.length];
      const half = Math.round(mins * 0.6);
      const breakdown: Record<string, number> =
        mins >= 45 ? { [s1]: half, [s2]: mins - half } : { [s1]: mins };
      logs.push({
        id: iso,
        userId,
        date: iso,
        minutes: mins,
        sessions: Math.max(1, Math.round(mins / 25)),
        subjectBreakdown: breakdown,
        updatedAt: d.toISOString(),
      });
    }
  }
  return logs;
}

export function getDemoStudyRooms(user: UserProfile): StudyRoom[] {
  const nowIso = new Date().toISOString();
  return [
    {
      id: 'room_demo_um01',
      inviteCode: 'FROG-UM01',
      name: 'Fokus Graf & Basis Data',
      subject: 'Algoritma & Struktur Data',
      hostUid: user.id,
      hostName: user.name,
      focusMinutes: 25,
      isRunning: false,
      timerEndsAt: null,
      isActive: true,
      createdAt: nowIso,
      updatedAt: nowIso,
    },
  ];
}

export function getDemoReminders(userId: string): CalendarReminderItem[] {
  const now = Date.now();
  const inTwoDays = new Date(now + 2 * 86400000).toISOString().slice(0, 16);
  const inFiveDays = new Date(now + 5 * 86400000).toISOString().slice(0, 16);
  return [
    {
      id: 'rem_demo_1',
      userId,
      title: 'Kuis Graf & Shortest Path (Dijkstra)',
      courseShortname: 'IF2120',
      dueDate: inTwoDays,
      isCompleted: false,
      notes: 'Review kompleksitas min-heap & soal latihan.',
      createdAt: new Date(now).toISOString(),
      updatedAt: new Date(now).toISOString(),
    },
    {
      id: 'rem_demo_2',
      userId,
      title: 'Review Integral Lipat Koordinat Polar',
      courseShortname: 'MA1201',
      dueDate: inFiveDays,
      isCompleted: false,
      notes: '',
      createdAt: new Date(now).toISOString(),
      updatedAt: new Date(now).toISOString(),
    },
  ];
}

