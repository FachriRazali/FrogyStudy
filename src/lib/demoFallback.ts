import { buildShopItems } from './firestoreStore';
import { SHOP_CATALOG } from './shopCatalog';
import {
  DailyQuestItem,
  FolderItem,
  LeaderboardEntry,
  ShopItemData,
  StudyFile,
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
    email: 'demo@frogystudy.app',
    xp: 480,
    coins: 240,
    streakCount: 5,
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
      title: 'Beli atau pasang aksesoris di Frogy Shop',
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
      title: 'Tuntaskan 1 Sesi Fokus Belajar bersama Frogy',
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
      equippedHat: 'mahkota-pink',
      equippedGlasses: 'kacamata-bintang',
      equippedBackground: 'bg-sakura',
      equippedMascot: 'neko',
      isCurrentUser: false,
    },
  ];

  return { user, quests, folders, files, shopItems, leaderboard };
}
