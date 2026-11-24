import { User as FirebaseUser } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import { deleteFileSubcollectionsInFirestore } from './fileBlobStore';
import { SHOP_CATALOG, ShopCatalogItem } from './shopCatalog';
import {
  AttendanceCourseItem,
  AttendanceRecordItem,
  AttendanceScheduleItem,
  CalendarReminderItem,
  DailyQuestItem,
  FileStatus,
  FolderItem,
  FrogyMood,
  LeaderboardEntry,
  OnboardingCompletedMap,
  OnboardingFeatureKey,
  ReferralClaimItem,
  RewardEvent,
  ShopCategory,
  ShopItemData,
  StudyFile,
  StudyLogEntry,
  StudyRoom,
  StudyRoomMessage,
  StudyRoomParticipant,
  TownPresenceEntry,
  TownZoneId,
  UserProfile,
} from '../types';

const XP_PER_LEVEL = 250;

export function calcLevel(xp: number) {
  return {
    level: Math.floor(xp / XP_PER_LEVEL) + 1,
    xpInCurrentLevel: xp % XP_PER_LEVEL,
    xpForNextLevel: XP_PER_LEVEL,
  };
}

export function getTodayStr(): string {
  return new Date().toISOString().slice(0, 10);
}

export function makeFsId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export function tsToIso(val: unknown): string {
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (typeof val === 'string') return val;
  return new Date().toISOString();
}

const QUEST_TEMPLATES = [
  {
    questKey: 'daily_checkin',
    title: 'Klaim bonus kehadiran belajar hari ini',
    targetCount: 1,
    xpReward: 25,
    coinReward: 15,
  },
  {
    questKey: 'complete_file',
    title: 'Selesaikan 2 materi atau tugas hari ini',
    targetCount: 2,
    xpReward: 60,
    coinReward: 30,
  },
  {
    questKey: 'upload_file',
    title: 'Unggah file atau buat 1 catatan materi baru',
    targetCount: 1,
    xpReward: 40,
    coinReward: 20,
  },
  {
    questKey: 'save_notes',
    title: 'Tulis dan simpan catatan di Mode Viewer',
    targetCount: 1,
    xpReward: 35,
    coinReward: 15,
  },
  {
    questKey: 'create_folder',
    title: 'Buat 1 folder mata kuliah baru di Study Drive',
    targetCount: 1,
    xpReward: 30,
    coinReward: 15,
  },
  {
    questKey: 'customize_frogy',
    title: 'Beli atau pasang aksesoris di Toko Maskot',
    targetCount: 1,
    xpReward: 35,
    coinReward: 20,
  },
  {
    questKey: 'focus_sprint',
    title: 'Tuntaskan 1 Sesi Fokus Belajar bersama maskot',
    targetCount: 1,
    xpReward: 55,
    coinReward: 25,
  },
];

export function mapUserDoc(uid: string, data: Record<string, any>): UserProfile {
  const xp = typeof data.xp === 'number' ? data.xp : 0;
  const streakCount = typeof data.streakCount === 'number' ? data.streakCount : 0;
  return {
    id: uid,
    name: data.name || 'Pelajar Frogy',
    email: data.email || '',
    xp,
    coins: typeof data.coins === 'number' ? data.coins : 100,
    streakCount,
    streakFreezes: typeof data.streakFreezes === 'number' ? data.streakFreezes : 0,
    longestStreak:
      typeof data.longestStreak === 'number' ? Math.max(data.longestStreak, streakCount) : streakCount,
    totalFocusMinutes: typeof data.totalFocusMinutes === 'number' ? data.totalFocusMinutes : 0,
    campus: data.campus ?? null,
    classGroup: data.classGroup ?? null,
    referralCode: data.referralCode ?? null,
    referredBy: data.referredBy ?? null,
    referralCount: typeof data.referralCount === 'number' ? data.referralCount : 0,
    lastActiveDate: data.lastActiveDate || getTodayStr(),
    equippedItem: data.equippedHat || data.equippedGlasses || data.equippedBackground || null,
    equippedHat: data.equippedHat ?? null,
    equippedGlasses: data.equippedGlasses ?? null,
    equippedBackground: data.equippedBackground ?? null,
    equippedMascot: data.equippedMascot ?? 'frogy',
    onboardingCompleted:
      data.onboardingCompleted && typeof data.onboardingCompleted === 'object'
        ? (data.onboardingCompleted as OnboardingCompletedMap)
        : {},
    ...calcLevel(xp),
  };
}

export async function syncLeaderboardDoc(
  uid: string,
  user: UserProfile,
  completedFiles: number,
  weeklyFocusMinutes?: number
) {
  const path = `leaderboard/${uid}`;
  try {
    const ref = doc(db, 'leaderboard', uid);
    const snap = await getDoc(ref);
    const existingWeekly =
      snap.exists() && typeof snap.data()?.weeklyFocusMinutes === 'number'
        ? snap.data().weeklyFocusMinutes
        : 0;
    const payload = {
      id: uid,
      name: user.name.slice(0, 100),
      xp: user.xp,
      level: calcLevel(user.xp).level,
      streakCount: user.streakCount,
      completedFiles,
      campus: user.campus ?? null,
      classGroup: user.classGroup ?? null,
      weeklyFocusMinutes:
        typeof weeklyFocusMinutes === 'number'
          ? Math.max(0, Math.min(10080, Math.round(weeklyFocusMinutes)))
          : existingWeekly,
      equippedHat: user.equippedHat ?? null,
      equippedGlasses: user.equippedGlasses ?? null,
      equippedBackground: user.equippedBackground ?? null,
      equippedMascot: user.equippedMascot ?? 'frogy',
      updatedAt: serverTimestamp(),
    };
    if (snap.exists()) {
      await updateDoc(ref, {
        name: payload.name,
        xp: payload.xp,
        level: payload.level,
        streakCount: payload.streakCount,
        completedFiles: payload.completedFiles,
        campus: payload.campus,
        classGroup: payload.classGroup,
        weeklyFocusMinutes: payload.weeklyFocusMinutes,
        equippedHat: payload.equippedHat,
        equippedGlasses: payload.equippedGlasses,
        equippedBackground: payload.equippedBackground,
        equippedMascot: payload.equippedMascot,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, payload);
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function ensureTodayQuestsInFirestore(uid: string) {
  const today = getTodayStr();
  const questsPath = `users/${uid}/dailyQuests`;
  try {
    const q = query(collection(db, questsPath), where('userId', '==', uid));
    const snap = await getDocs(q);
    const existingKeys = new Set(
      snap.docs
        .map((d) => d.data())
        .filter((data) => data.date === today)
        .map((data) => data.questKey as string)
    );
    const missing = QUEST_TEMPLATES.filter((t) => !existingKeys.has(t.questKey));
    if (missing.length === 0) return;

    const batch = writeBatch(db);
    for (const tpl of missing) {
      const questId = `q_${today.replace(/-/g, '')}_${tpl.questKey}`;
      batch.set(doc(db, questsPath, questId), {
        id: questId,
        title: tpl.title,
        questKey: tpl.questKey,
        targetCount: tpl.targetCount,
        currentCount: 0,
        xpReward: tpl.xpReward,
        coinReward: tpl.coinReward,
        isCompleted: false,
        date: today,
        userId: uid,
      });
    }
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, questsPath);
  }
}

export async function ensureUserSeededInFirestore(fbUser: FirebaseUser) {
  const uid = fbUser.uid;
  const userPath = `users/${uid}`;
  try {
    const userRef = doc(db, 'users', uid);
    const snap = await getDoc(userRef);

    if (!snap.exists()) {
      const today = getTodayStr();
      const displayName = (fbUser.displayName || fbUser.email?.split('@')[0] || 'Pelajar Frogy').slice(0, 100);
      const email = (fbUser.email || `${uid}@frogystudy.app`).slice(0, 180);

      await setDoc(userRef, {
        id: uid,
        name: displayName,
        email,
        xp: 120,
        coins: 150,
        streakCount: 1,
        streakFreezes: 0,
        longestStreak: 1,
        totalFocusMinutes: 0,
        campus: null,
        classGroup: null,
        referralCode: null,
        referredBy: null,
        referralCount: 0,
        lastActiveDate: today,
        equippedHat: 'pita-pink',
        equippedGlasses: null,
        equippedBackground: 'bg-teratai',
        equippedMascot: 'frogy',
        onboardingCompleted: {},
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      const batch = writeBatch(db);

      // Starter folders
      const folders = [
        { id: 'folder_algo', name: 'Algoritma & Struktur Data', color: '#3E7B58' },
        { id: 'folder_calc', name: 'Kalkulus Lanjut', color: '#2B8A9E' },
        { id: 'folder_uiux', name: 'Desain UI/UX', color: '#FF4081' },
        { id: 'folder_eng', name: 'Bahasa Inggris Akademik', color: '#E59524' },
      ];
      for (const f of folders) {
        batch.set(doc(db, `users/${uid}/folders`, f.id), {
          id: f.id,
          name: f.name,
          color: f.color,
          userId: uid,
          createdAt: serverTimestamp(),
        });
      }

      // Starter study files (linked to ready PDFs on server)
      const starterFiles = [
        {
          id: 'file_graf_dijkstra',
          title: 'Modul 04: Graf & Algoritma Dijkstra',
          fileUrl: '/uploads/modul-04-graf-dijkstra.pdf',
          fileType: 'PDF',
          fileSize: 4200,
          status: 'IN_PROGRESS',
          folderId: 'folder_algo',
          notes: '## Ringkasan Kunci\n- Dijkstra valid untuk bobot sisi non-negatif (w >= 0).\n- Kompleksitas dengan Binary Heap: O((V + E) log V).',
          contentText:
            '# Modul 04: Graf & Algoritma Dijkstra\n\n## 1. Definisi Graf Berbobot\nGraf berbobot dinyatakan sebagai **G = (V, E)** di mana setiap sisi *(u, v)* memiliki bobot non-negatif **w(u, v) >= 0**.\n\n## 2. Inti Algoritma Dijkstra\n1. Inisialisasi `dist[source] = 0` dan simpul lain `Infinity`.\n2. Gunakan *Min-Priority Queue* untuk memilih simpul dengan jarak minimum.\n3. Lakukan relaksasi sisi hingga seluruh simpul tercapai.',
        },
        {
          id: 'file_integral_lipat',
          title: 'Rangkuman Integral Lipat Dua & Koordinat Polar',
          fileUrl: '/uploads/kalkulus-integral-lipat-dua.pdf',
          fileType: 'PDF',
          fileSize: 3800,
          status: 'UNREAD',
          folderId: 'folder_calc',
          notes: '',
          contentText:
            '# Rangkuman Integral Lipat Dua & Koordinat Polar\n\n## 1. Teorema Fubini\nJika `f(x, y)` kontinu pada persegi panjang `R = [a, b] x [c, d]`, urutan integrasi `dx` dan `dy` dapat ditukar.\n\n## 2. Transformasi Polar\n- `x = r cos(theta)`\n- `y = r sin(theta)`\n- Elemen luas: `dA = r dr dtheta`.',
        },
        {
          id: 'file_design_system',
          title: 'Prinsip Hierarki Visual & Sistem Grid Bento',
          fileUrl: '/uploads/panduan-hierarchy-tipografi.pdf',
          fileType: 'PDF',
          fileSize: 3600,
          status: 'COMPLETED',
          folderId: 'folder_uiux',
          notes: 'Disiplin warna 60-30-10 menjaga fokus visual pada tombol aksi utama.',
          contentText:
            '# Prinsip Hierarki Visual & Sistem Grid Bento\n\n## Disiplin Warna 60-30-10\n- **60% Kanvas Netral**\n- **30% Permukaan Struktural**\n- **10% Warna Aksen Utama**',
        },
      ];
      for (const sf of starterFiles) {
        batch.set(doc(db, `users/${uid}/files`, sf.id), {
          ...sf,
          userId: uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      // Starter inventory items
      batch.set(doc(db, `users/${uid}/inventory`, 'shop_pita_pink'), {
        id: 'shop_pita_pink',
        userId: uid,
        shopItemId: 'shop_pita_pink',
        purchasedAt: serverTimestamp(),
      });
      batch.set(doc(db, `users/${uid}/inventory`, 'shop_bg_teratai'), {
        id: 'shop_bg_teratai',
        userId: uid,
        shopItemId: 'shop_bg_teratai',
        purchasedAt: serverTimestamp(),
      });

      batch.set(doc(db, `users/${uid}/inventory`, 'shop_mascot_frogy'), {
        id: 'shop_mascot_frogy',
        userId: uid,
        shopItemId: 'shop_mascot_frogy',
        purchasedAt: serverTimestamp(),
      });

      // Public leaderboard doc
      batch.set(doc(db, 'leaderboard', uid), {
        id: uid,
        name: displayName,
        xp: 120,
        level: 1,
        streakCount: 1,
        completedFiles: 1,
        campus: null,
        classGroup: null,
        weeklyFocusMinutes: 0,
        equippedHat: 'pita-pink',
        equippedGlasses: null,
        equippedBackground: 'bg-teratai',
        equippedMascot: 'frogy',
        updatedAt: serverTimestamp(),
      });

      await batch.commit();
    }

    await ensureTodayQuestsInFirestore(uid);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, userPath);
  }
}

async function advanceQuestInFirestore(
  uid: string,
  questKey: string,
  quests: DailyQuestItem[]
): Promise<{ xpReward: number; coinReward: number; title: string } | null> {
  await ensureTodayQuestsInFirestore(uid);
  const today = getTodayStr();
  let target = quests.find((q) => q.questKey === questKey && q.date === today);
  if (!target) {
    const fallbackQuestId = `q_${today.replace(/-/g, '')}_${questKey}`;
    const qSnap = await getDoc(doc(db, `users/${uid}/dailyQuests`, fallbackQuestId));
    if (qSnap.exists()) {
      target = qSnap.data() as DailyQuestItem;
    }
  }
  if (!target || target.isCompleted) return null;

  const nextCount = Math.min(target.targetCount, target.currentCount + 1);
  const completedNow = nextCount >= target.targetCount;
  const questPath = `users/${uid}/dailyQuests/${target.id}`;

  try {
    await updateDoc(doc(db, `users/${uid}/dailyQuests`, target.id), {
      currentCount: nextCount,
      isCompleted: completedNow,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, questPath);
  }

  if (completedNow) {
    return {
      title: target.title,
      xpReward: target.xpReward,
      coinReward: target.coinReward,
    };
  }
  return null;
}

function computeNextStreak(user: UserProfile): {
  streakUpdated: boolean;
  newStreak: number;
  today: string;
  streakFreezeUsed: boolean;
  nextStreakFreezes: number;
} {
  const today = getTodayStr();
  const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
  const twoDaysAgo = new Date(Date.now() - 2 * 86400000).toISOString().slice(0, 10);
  const lastDate = (user.lastActiveDate || '').slice(0, 10);
  const currentFreezes = user.streakFreezes ?? 0;

  if (lastDate === today && user.streakCount > 0) {
    return {
      streakUpdated: false,
      newStreak: user.streakCount,
      today,
      streakFreezeUsed: false,
      nextStreakFreezes: currentFreezes,
    };
  }

  if (lastDate === yesterday) {
    return {
      streakUpdated: true,
      newStreak: user.streakCount + 1,
      today,
      streakFreezeUsed: false,
      nextStreakFreezes: currentFreezes,
    };
  }

  if (lastDate === twoDaysAgo && user.streakCount > 0 && currentFreezes > 0) {
    return {
      streakUpdated: true,
      newStreak: user.streakCount + 1,
      today,
      streakFreezeUsed: true,
      nextStreakFreezes: Math.max(0, currentFreezes - 1),
    };
  }

  return {
    streakUpdated: true,
    newStreak: 1,
    today,
    streakFreezeUsed: false,
    nextStreakFreezes: currentFreezes,
  };
}

export async function fsCreateFolder(
  uid: string,
  name: string,
  color: string,
  user: UserProfile,
  quests: DailyQuestItem[],
  completedFilesCount: number
): Promise<RewardEvent | null> {
  const folderId = makeFsId('folder');
  const folderPath = `users/${uid}/folders/${folderId}`;
  try {
    await setDoc(doc(db, `users/${uid}/folders`, folderId), {
      id: folderId,
      name: name.trim().slice(0, 80),
      color: /^#[0-9A-Fa-f]{6}$/.test(color) ? color : '#3E7B58',
      userId: uid,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, folderPath);
  }

  const questDone = await advanceQuestInFirestore(uid, 'create_folder', quests);
  if (!questDone) return null;

  const newXp = user.xp + questDone.xpReward;
  const newCoins = user.coins + questDone.coinReward;
  const beforeLvl = calcLevel(user.xp).level;
  const afterLvl = calcLevel(newXp).level;

  try {
    await updateDoc(doc(db, 'users', uid), {
      xp: newXp,
      coins: newCoins,
      updatedAt: serverTimestamp(),
    });
    await syncLeaderboardDoc(uid, { ...user, xp: newXp, coins: newCoins }, completedFilesCount);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${uid}`);
  }

  return {
    xpGained: questDone.xpReward,
    coinsGained: questDone.coinReward,
    streakUpdated: false,
    newStreak: user.streakCount,
    leveledUp: afterLvl > beforeLvl,
    newLevel: afterLvl,
    completedQuests: [questDone],
  };
}

export async function fsDeleteFolder(uid: string, folderId: string) {
  const path = `users/${uid}/folders/${folderId}`;
  try {
    const filesSnap = await getDocs(
      query(collection(db, `users/${uid}/files`), where('userId', '==', uid))
    );
    const batch = writeBatch(db);
    for (const fileDoc of filesSnap.docs) {
      if (fileDoc.data().folderId === folderId) {
        batch.update(fileDoc.ref, {
          folderId: null,
          updatedAt: serverTimestamp(),
        });
      }
    }
    batch.delete(doc(db, `users/${uid}/folders`, folderId));
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function fsCreateFileRecord(
  uid: string,
  input: {
    title: string;
    fileUrl: string;
    fileType: string;
    fileSize: number;
    contentText?: string;
    notes?: string;
    status?: FileStatus;
    folderId?: string | null;
  },
  user: UserProfile,
  quests: DailyQuestItem[],
  completedFilesCount: number
): Promise<{ fileId: string; reward: RewardEvent | null }> {
  const fileId = makeFsId('file');
  const filePath = `users/${uid}/files/${fileId}`;
  try {
    await setDoc(doc(db, `users/${uid}/files`, fileId), {
      id: fileId,
      title: input.title.trim().slice(0, 160),
      fileUrl: input.fileUrl.slice(0, 500),
      fileType: input.fileType.slice(0, 20),
      fileSize: Math.max(0, Math.round(input.fileSize)),
      status: input.status || 'UNREAD',
      notes: (input.notes || '').slice(0, 50000),
      contentText: (input.contentText || '').slice(0, 50000),
      folderId: input.folderId || null,
      userId: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, filePath);
  }

  const questDone = await advanceQuestInFirestore(uid, 'upload_file', quests);
  if (!questDone) return { fileId, reward: null };

  const newXp = user.xp + questDone.xpReward;
  const newCoins = user.coins + questDone.coinReward;
  const beforeLvl = calcLevel(user.xp).level;
  const afterLvl = calcLevel(newXp).level;

  try {
    await updateDoc(doc(db, 'users', uid), {
      xp: newXp,
      coins: newCoins,
      updatedAt: serverTimestamp(),
    });
    await syncLeaderboardDoc(uid, { ...user, xp: newXp, coins: newCoins }, completedFilesCount);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${uid}`);
  }

  return {
    fileId,
    reward: {
      xpGained: questDone.xpReward,
      coinsGained: questDone.coinReward,
      streakUpdated: false,
      newStreak: user.streakCount,
      leveledUp: afterLvl > beforeLvl,
      newLevel: afterLvl,
      completedQuests: [questDone],
    },
  };
}

export async function fsMoveFileFolder(uid: string, fileId: string, folderId: string | null) {
  const path = `users/${uid}/files/${fileId}`;
  try {
    await updateDoc(doc(db, `users/${uid}/files`, fileId), {
      folderId: folderId || null,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function fsDeleteFile(uid: string, fileId: string) {
  const path = `users/${uid}/files/${fileId}`;
  try {
    await deleteFileSubcollectionsInFirestore(uid, fileId);
    await deleteDoc(doc(db, `users/${uid}/files`, fileId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function fsUpdateFileStatus(
  uid: string,
  file: StudyFile,
  nextStatus: FileStatus,
  user: UserProfile,
  quests: DailyQuestItem[],
  completedFilesCount: number
): Promise<RewardEvent | null> {
  const filePath = `users/${uid}/files/${file.id}`;
  try {
    await updateDoc(doc(db, `users/${uid}/files`, file.id), {
      status: nextStatus,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, filePath);
  }

  if (nextStatus !== 'COMPLETED' || file.status === 'COMPLETED') {
    return null;
  }

  const BASE_XP = 50;
  const BASE_COINS = 20;
  const streak = computeNextStreak(user);
  const questDone = await advanceQuestInFirestore(uid, 'complete_file', quests);

  const xpGained = BASE_XP + (questDone?.xpReward || 0);
  const coinsGained = BASE_COINS + (questDone?.coinReward || 0);
  const newXp = user.xp + xpGained;
  const newCoins = user.coins + coinsGained;
  const beforeLvl = calcLevel(user.xp).level;
  const afterLvl = calcLevel(newXp).level;

  try {
    await updateDoc(doc(db, 'users', uid), {
      xp: newXp,
      coins: newCoins,
      streakCount: streak.newStreak,
      streakFreezes: streak.nextStreakFreezes,
      lastActiveDate: streak.today,
      updatedAt: serverTimestamp(),
    });
    await syncLeaderboardDoc(
      uid,
      { ...user, xp: newXp, coins: newCoins, streakCount: streak.newStreak },
      completedFilesCount + 1
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${uid}`);
  }

  return {
    xpGained,
    coinsGained,
    streakUpdated: streak.streakUpdated,
    newStreak: streak.newStreak,
    streakFreezeUsed: streak.streakFreezeUsed,
    leveledUp: afterLvl > beforeLvl,
    newLevel: afterLvl,
    completedQuests: questDone ? [questDone] : [],
  };
}

export async function fsSaveFileNotes(
  uid: string,
  file: StudyFile,
  notes: string,
  user: UserProfile,
  quests: DailyQuestItem[],
  completedFilesCount: number
): Promise<{ status: FileStatus; reward: RewardEvent | null }> {
  const trimmedNotes = notes.slice(0, 50000);
  const nextStatus: FileStatus =
    file.status === 'UNREAD' && trimmedNotes.trim().length > 0 ? 'IN_PROGRESS' : file.status;

  const filePath = `users/${uid}/files/${file.id}`;
  try {
    const updates: Record<string, unknown> = {
      notes: trimmedNotes,
      updatedAt: serverTimestamp(),
    };
    if (file.fileType === 'MD') {
      updates.contentText = trimmedNotes;
    }
    if (nextStatus !== file.status) {
      updates.status = nextStatus;
    }
    await updateDoc(doc(db, `users/${uid}/files`, file.id), updates);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, filePath);
  }

  if (trimmedNotes.trim().length < 5) {
    return { status: nextStatus, reward: null };
  }

  const questDone = await advanceQuestInFirestore(uid, 'save_notes', quests);
  if (!questDone) {
    return { status: nextStatus, reward: null };
  }

  const newXp = user.xp + questDone.xpReward;
  const newCoins = user.coins + questDone.coinReward;
  const beforeLvl = calcLevel(user.xp).level;
  const afterLvl = calcLevel(newXp).level;

  try {
    await updateDoc(doc(db, 'users', uid), {
      xp: newXp,
      coins: newCoins,
      updatedAt: serverTimestamp(),
    });
    await syncLeaderboardDoc(uid, { ...user, xp: newXp, coins: newCoins }, completedFilesCount);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${uid}`);
  }

  return {
    status: nextStatus,
    reward: {
      xpGained: questDone.xpReward,
      coinsGained: questDone.coinReward,
      streakUpdated: false,
      newStreak: user.streakCount,
      leveledUp: afterLvl > beforeLvl,
      newLevel: afterLvl,
      completedQuests: [questDone],
    },
  };
}

export async function fsTriggerQuest(
  uid: string,
  questKey: 'daily_checkin' | 'focus_sprint',
  user: UserProfile,
  quests: DailyQuestItem[],
  completedFilesCount: number
): Promise<RewardEvent> {
  const questDone = await advanceQuestInFirestore(uid, questKey, quests);
  if (!questDone) {
    throw new Error('Misi ini sudah dituntaskan hari ini.');
  }

  const streak = computeNextStreak(user);
  const newXp = user.xp + questDone.xpReward;
  const newCoins = user.coins + questDone.coinReward;
  const beforeLvl = calcLevel(user.xp).level;
  const afterLvl = calcLevel(newXp).level;

  try {
    await updateDoc(doc(db, 'users', uid), {
      xp: newXp,
      coins: newCoins,
      streakCount: streak.newStreak,
      streakFreezes: streak.nextStreakFreezes,
      lastActiveDate: streak.today,
      updatedAt: serverTimestamp(),
    });
    await syncLeaderboardDoc(
      uid,
      { ...user, xp: newXp, coins: newCoins, streakCount: streak.newStreak },
      completedFilesCount
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${uid}`);
  }

  return {
    xpGained: questDone.xpReward,
    coinsGained: questDone.coinReward,
    streakUpdated: streak.streakUpdated,
    newStreak: streak.newStreak,
    streakFreezeUsed: streak.streakFreezeUsed,
    leveledUp: afterLvl > beforeLvl,
    newLevel: afterLvl,
    completedQuests: [questDone],
  };
}

export async function fsAwardArenaReward(
  uid: string,
  xpGained: number,
  coinsGained: number,
  user: UserProfile,
  completedFilesCount: number
): Promise<RewardEvent> {
  const safeXp = Math.max(0, Math.min(250, Math.round(xpGained)));
  const safeCoins = Math.max(0, Math.min(150, Math.round(coinsGained)));
  const streak = computeNextStreak(user);
  const newXp = user.xp + safeXp;
  const newCoins = user.coins + safeCoins;
  const beforeLvl = calcLevel(user.xp).level;
  const afterLvl = calcLevel(newXp).level;

  try {
    await updateDoc(doc(db, 'users', uid), {
      xp: newXp,
      coins: newCoins,
      streakCount: streak.newStreak,
      streakFreezes: streak.nextStreakFreezes,
      lastActiveDate: streak.today,
      updatedAt: serverTimestamp(),
    });
    await syncLeaderboardDoc(
      uid,
      { ...user, xp: newXp, coins: newCoins, streakCount: streak.newStreak },
      completedFilesCount
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${uid}`);
  }

  return {
    xpGained: safeXp,
    coinsGained: safeCoins,
    streakUpdated: streak.streakUpdated,
    newStreak: streak.newStreak,
    streakFreezeUsed: streak.streakFreezeUsed,
    leveledUp: afterLvl > beforeLvl,
    newLevel: afterLvl,
    completedQuests: [],
  };
}

export async function fsBuyShopItem(
  uid: string,
  item: ShopCatalogItem,
  user: UserProfile,
  quests: DailyQuestItem[],
  completedFilesCount: number
): Promise<RewardEvent | null> {
  const isUtility = item.category === 'Utility';
  if (isUtility && (user.streakFreezes ?? 0) >= 5) {
    throw new Error('Stok Streak Freeze sudah penuh (maksimal 5).');
  }
  if (user.coins < item.price) {
    throw new Error(`Koin belum cukup. Butuh ${item.price - user.coins} koin lagi.`);
  }

  const invDocId = isUtility ? `${item.id}_${Date.now().toString(36)}` : item.id;
  const invPath = `users/${uid}/inventory/${invDocId}`;
  try {
    await setDoc(doc(db, `users/${uid}/inventory`, invDocId), {
      id: invDocId,
      userId: uid,
      shopItemId: item.id,
      purchasedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, invPath);
  }

  const questDone = await advanceQuestInFirestore(uid, 'customize_frogy', quests);
  const newXp = user.xp + (questDone?.xpReward || 0);
  const newCoins = user.coins - item.price + (questDone?.coinReward || 0);
  const beforeLvl = calcLevel(user.xp).level;
  const afterLvl = calcLevel(newXp).level;

  if (isUtility) {
    const nextFreezes = Math.min(5, (user.streakFreezes ?? 0) + 1);
    const updatedUser: UserProfile = {
      ...user,
      xp: newXp,
      coins: newCoins,
      streakFreezes: nextFreezes,
    };
    try {
      await updateDoc(doc(db, 'users', uid), {
        xp: newXp,
        coins: newCoins,
        streakFreezes: nextFreezes,
        updatedAt: serverTimestamp(),
      });
      await syncLeaderboardDoc(uid, updatedUser, completedFilesCount);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${uid}`);
    }
  } else {
    const slotField =
      item.category === 'Hat'
        ? 'equippedHat'
        : item.category === 'Glasses'
          ? 'equippedGlasses'
          : item.category === 'Mascot'
            ? 'equippedMascot'
            : 'equippedBackground';

    const updatedUser: UserProfile = {
      ...user,
      xp: newXp,
      coins: newCoins,
      [slotField]: item.slug,
    };

    try {
      await updateDoc(doc(db, 'users', uid), {
        xp: newXp,
        coins: newCoins,
        [slotField]: item.slug,
        updatedAt: serverTimestamp(),
      });
      await syncLeaderboardDoc(uid, updatedUser, completedFilesCount);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${uid}`);
    }
  }

  if (!questDone) return null;
  return {
    xpGained: questDone.xpReward,
    coinsGained: questDone.coinReward,
    streakUpdated: false,
    newStreak: user.streakCount,
    leveledUp: afterLvl > beforeLvl,
    newLevel: afterLvl,
    completedQuests: [questDone],
  };
}

export async function fsEquipShopItem(
  uid: string,
  item: ShopItemData | null,
  unequipCategory: ShopCategory | null,
  user: UserProfile,
  quests: DailyQuestItem[],
  completedFilesCount: number
): Promise<RewardEvent | null> {
  const category = unequipCategory || item?.category;
  if (!category) return null;

  const slotField =
    category === 'Hat'
      ? 'equippedHat'
      : category === 'Glasses'
        ? 'equippedGlasses'
        : category === 'Mascot'
          ? 'equippedMascot'
          : 'equippedBackground';

  const nextValue = unequipCategory
    ? category === 'Mascot'
      ? 'frogy'
      : null
    : item?.slug || null;
  const questDone = !unequipCategory
    ? await advanceQuestInFirestore(uid, 'customize_frogy', quests)
    : null;

  const newXp = user.xp + (questDone?.xpReward || 0);
  const newCoins = user.coins + (questDone?.coinReward || 0);
  const beforeLvl = calcLevel(user.xp).level;
  const afterLvl = calcLevel(newXp).level;

  const updatedUser: UserProfile = {
    ...user,
    xp: newXp,
    coins: newCoins,
    [slotField]: nextValue,
  };

  try {
    await updateDoc(doc(db, 'users', uid), {
      xp: newXp,
      coins: newCoins,
      [slotField]: nextValue,
      updatedAt: serverTimestamp(),
    });
    await syncLeaderboardDoc(uid, updatedUser, completedFilesCount);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${uid}`);
  }

  if (!questDone) return null;
  return {
    xpGained: questDone.xpReward,
    coinsGained: questDone.coinReward,
    streakUpdated: false,
    newStreak: user.streakCount,
    leveledUp: afterLvl > beforeLvl,
    newLevel: afterLvl,
    completedQuests: [questDone],
  };
}

export function buildShopItems(user: UserProfile, ownedIds: Set<string>): ShopItemData[] {
  const activeMascot = user.equippedMascot || 'frogy';
  return SHOP_CATALOG.map((item) => {
    const isUtility = item.category === 'Utility';
    return {
      ...item,
      owned: isUtility ? false : ownedIds.has(item.id) || item.slug === 'frogy',
      equipped:
        !isUtility &&
        ((item.category === 'Hat' && user.equippedHat === item.slug) ||
          (item.category === 'Glasses' && user.equippedGlasses === item.slug) ||
          (item.category === 'Background' && user.equippedBackground === item.slug) ||
          (item.category === 'Mascot' && activeMascot === item.slug)),
    };
  });
}

export function sortLeaderboardEntries(
  rows: Array<Record<string, any>>,
  currentUid: string
): LeaderboardEntry[] {
  const sorted = [...rows].sort((a, b) => (b.xp || 0) - (a.xp || 0));
  return sorted.map((r, idx) => ({
    rank: idx + 1,
    id: r.id,
    name: r.name || 'Pelajar',
    xp: r.xp || 0,
    level: r.level || calcLevel(r.xp || 0).level,
    streakCount: r.streakCount || 0,
    completedFiles: r.completedFiles || 0,
    campus: r.campus ?? null,
    classGroup: r.classGroup ?? null,
    weeklyFocusMinutes: typeof r.weeklyFocusMinutes === 'number' ? r.weeklyFocusMinutes : 0,
    equippedHat: r.equippedHat ?? null,
    equippedGlasses: r.equippedGlasses ?? null,
    equippedBackground: r.equippedBackground ?? null,
    equippedMascot: r.equippedMascot ?? 'frogy',
    isCurrentUser: r.id === currentUid,
  }));
}

export function hydrateFoldersWithCounts(
  rawFolders: Array<Record<string, any>>,
  files: StudyFile[]
): FolderItem[] {
  return rawFolders.map((f) => {
    const inFolder = files.filter((fi) => fi.folderId === f.id);
    return {
      id: f.id,
      name: f.name,
      color: f.color || '#839174',
      userId: f.userId,
      createdAt: tsToIso(f.createdAt),
      fileCount: inFolder.length,
      completedCount: inFolder.filter((fi) => fi.status === 'COMPLETED').length,
    };
  });
}

const VALID_TOWN_ZONES: TownZoneId[] = ['library', 'cafe', 'sakura', 'pavilion', 'observatory'];
const VALID_MOODS: FrogyMood[] = ['happy', 'studying', 'celebrating', 'reminder'];

export function mapTownPresenceDoc(
  data: Record<string, any>,
  currentUid: string
): TownPresenceEntry {
  const zoneId = VALID_TOWN_ZONES.includes(data.zoneId) ? (data.zoneId as TownZoneId) : 'library';
  const mood = VALID_MOODS.includes(data.mood) ? (data.mood as FrogyMood) : 'happy';
  return {
    id: data.id,
    name: data.name || 'Pelajar Frogy',
    zoneId,
    seatIndex: typeof data.seatIndex === 'number' ? data.seatIndex : 0,
    statusText: typeof data.statusText === 'string' ? data.statusText : '',
    activeFileId: data.activeFileId ?? null,
    activeFileTitle: data.activeFileTitle ?? null,
    focusMinutes: typeof data.focusMinutes === 'number' ? data.focusMinutes : 25,
    focusEndsAt: data.focusEndsAt ?? null,
    isFocusing: Boolean(data.isFocusing),
    mood,
    equippedHat: data.equippedHat ?? null,
    equippedGlasses: data.equippedGlasses ?? null,
    equippedBackground: data.equippedBackground ?? null,
    equippedMascot: data.equippedMascot ?? 'frogy',
    cheerCount: typeof data.cheerCount === 'number' ? data.cheerCount : 0,
    updatedAt: tsToIso(data.updatedAt),
    isCurrentUser: data.id === currentUid,
  };
}

export async function fsUpsertTownPresence(
  uid: string,
  user: UserProfile,
  input: {
    zoneId: TownZoneId;
    seatIndex: number;
    statusText: string;
    activeFileId?: string | null;
    activeFileTitle?: string | null;
    focusMinutes: number;
    focusEndsAt?: string | null;
    isFocusing: boolean;
    mood: FrogyMood;
  }
) {
  const path = `townPresence/${uid}`;
  try {
    const ref = doc(db, 'townPresence', uid);
    const snap = await getDoc(ref);
    const safeMinutes = Math.max(1, Math.min(180, Math.round(input.focusMinutes || 25)));
    const safeSeat = Math.max(0, Math.min(20, Math.round(input.seatIndex || 0)));
    const fields = {
      name: (user.name || 'Pelajar Frogy').slice(0, 100),
      zoneId: VALID_TOWN_ZONES.includes(input.zoneId) ? input.zoneId : 'library',
      seatIndex: safeSeat,
      statusText: (input.statusText || '').trim().slice(0, 140),
      activeFileId: input.activeFileId ? input.activeFileId.slice(0, 128) : null,
      activeFileTitle: input.activeFileTitle ? input.activeFileTitle.slice(0, 160) : null,
      focusMinutes: safeMinutes,
      focusEndsAt: input.focusEndsAt ? input.focusEndsAt.slice(0, 40) : null,
      isFocusing: Boolean(input.isFocusing),
      mood: VALID_MOODS.includes(input.mood) ? input.mood : 'happy',
      equippedHat: user.equippedHat ?? null,
      equippedGlasses: user.equippedGlasses ?? null,
      equippedBackground: user.equippedBackground ?? null,
      equippedMascot: user.equippedMascot ?? 'frogy',
      updatedAt: serverTimestamp(),
    };

    if (snap.exists()) {
      await updateDoc(ref, fields);
    } else {
      await setDoc(ref, {
        id: uid,
        ...fields,
        cheerCount: 0,
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function fsLeaveTownPresence(uid: string) {
  const path = `townPresence/${uid}`;
  try {
    await deleteDoc(doc(db, 'townPresence', uid));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function fsCheerTownBuddy(targetUid: string) {
  const path = `townPresence/${targetUid}`;
  try {
    await updateDoc(doc(db, 'townPresence', targetUid), {
      cheerCount: increment(1),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

// --- PHASE 4 FIRESTORE HELPERS ---

export function mapStudyLogDoc(data: Record<string, any>): StudyLogEntry {
  let parsedBreakdown: Record<string, number> = {};
  if (typeof data.subjectBreakdownJson === 'string' && data.subjectBreakdownJson.trim()) {
    try {
      const raw = JSON.parse(data.subjectBreakdownJson);
      if (raw && typeof raw === 'object') {
        for (const [k, v] of Object.entries(raw)) {
          if (typeof v === 'number' && v > 0) parsedBreakdown[k] = v;
        }
      }
    } catch {
      parsedBreakdown = {};
    }
  }
  return {
    id: data.id,
    userId: data.userId,
    date: data.date,
    minutes: typeof data.minutes === 'number' ? data.minutes : 0,
    sessions: typeof data.sessions === 'number' ? data.sessions : 0,
    subjectBreakdown: parsedBreakdown,
    updatedAt: tsToIso(data.updatedAt),
  };
}

export function mapReminderDoc(data: Record<string, any>): CalendarReminderItem {
  return {
    id: data.id,
    userId: data.userId,
    title: data.title || '',
    courseShortname: data.courseShortname || '',
    dueDate: data.dueDate || '',
    isCompleted: Boolean(data.isCompleted),
    notes: data.notes ?? '',
    createdAt: tsToIso(data.createdAt),
    updatedAt: tsToIso(data.updatedAt),
  };
}

export function mapReferralClaimDoc(data: Record<string, any>): ReferralClaimItem {
  return {
    id: data.id,
    code: data.code,
    ownerUid: data.ownerUid,
    claimantUid: data.claimantUid,
    claimantName: data.claimantName || 'Scholar',
    rewardCoins: typeof data.rewardCoins === 'number' ? data.rewardCoins : 150,
    claimedAt: tsToIso(data.claimedAt),
  };
}

export function mapStudyRoomDoc(data: Record<string, any>): StudyRoom {
  return {
    id: data.id,
    inviteCode: data.inviteCode,
    name: data.name || 'Study Room',
    subject: data.subject || '',
    hostUid: data.hostUid,
    hostName: data.hostName || 'Host',
    focusMinutes: typeof data.focusMinutes === 'number' ? data.focusMinutes : 25,
    isRunning: Boolean(data.isRunning),
    timerEndsAt: data.timerEndsAt ?? null,
    isActive: Boolean(data.isActive),
    createdAt: tsToIso(data.createdAt),
    updatedAt: tsToIso(data.updatedAt),
  };
}

export function mapStudyRoomParticipantDoc(
  data: Record<string, any>,
  currentUid: string
): StudyRoomParticipant {
  return {
    id: data.id,
    roomId: data.roomId,
    userId: data.userId,
    name: data.name || 'Scholar',
    statusText: data.statusText || '',
    isFocusing: Boolean(data.isFocusing),
    equippedHat: data.equippedHat ?? null,
    equippedGlasses: data.equippedGlasses ?? null,
    equippedMascot: data.equippedMascot ?? 'frogy',
    joinedAt: tsToIso(data.joinedAt),
    updatedAt: tsToIso(data.updatedAt),
    isCurrentUser: data.userId === currentUid,
  };
}

export function mapStudyRoomMessageDoc(data: Record<string, any>): StudyRoomMessage {
  return {
    id: data.id,
    roomId: data.roomId,
    userId: data.userId,
    userName: data.userName || 'Scholar',
    text: data.text || '',
    kind: data.kind === 'cheer' || data.kind === 'timer' ? data.kind : 'chat',
    createdAt: tsToIso(data.createdAt),
  };
}

export async function fsUpdateCampusProfile(
  uid: string,
  user: UserProfile,
  campus: string | null,
  classGroup: string | null,
  completedFilesCount: number
) {
  const cleanCampus = campus && campus.trim() ? campus.trim().slice(0, 80) : null;
  const cleanClass = classGroup && classGroup.trim() ? classGroup.trim().slice(0, 60) : null;
  const userPath = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      campus: cleanCampus,
      classGroup: cleanClass,
      updatedAt: serverTimestamp(),
    });
    await syncLeaderboardDoc(
      uid,
      { ...user, campus: cleanCampus, classGroup: cleanClass },
      completedFilesCount
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, userPath);
  }
}

export async function fsLogStudyMinutes(
  uid: string,
  user: UserProfile,
  minutes: number,
  subjectName: string,
  completedFilesCount: number,
  currentLogs: StudyLogEntry[]
) {
  const safeMins = Math.max(1, Math.min(240, Math.round(minutes)));
  const today = getTodayStr();
  const safeSubject = (subjectName || 'Umum').trim().slice(0, 60) || 'Umum';
  const logPath = `users/${uid}/studyLogs/${today}`;

  try {
    const ref = doc(db, `users/${uid}/studyLogs`, today);
    const snap = await getDoc(ref);
    let nextMinutes = safeMins;
    let nextSessions = 1;
    let breakdown: Record<string, number> = { [safeSubject]: safeMins };

    if (snap.exists()) {
      const existing = mapStudyLogDoc(snap.data());
      nextMinutes = Math.min(1440, existing.minutes + safeMins);
      nextSessions = Math.min(200, existing.sessions + 1);
      breakdown = {
        ...existing.subjectBreakdown,
        [safeSubject]: (existing.subjectBreakdown[safeSubject] || 0) + safeMins,
      };
    }

    const serialized = JSON.stringify(breakdown).slice(0, 3950);
    if (snap.exists()) {
      await updateDoc(ref, {
        minutes: nextMinutes,
        sessions: nextSessions,
        subjectBreakdownJson: serialized,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        id: today,
        userId: uid,
        date: today,
        minutes: nextMinutes,
        sessions: nextSessions,
        subjectBreakdownJson: serialized,
        updatedAt: serverTimestamp(),
      });
    }

    const nextLongest = Math.max(user.longestStreak ?? user.streakCount, user.streakCount);
    const nextTotal = (user.totalFocusMinutes ?? 0) + safeMins;
    await updateDoc(doc(db, 'users', uid), {
      totalFocusMinutes: nextTotal,
      longestStreak: nextLongest,
      updatedAt: serverTimestamp(),
    });

    const sevenDaysAgo = new Date(Date.now() - 6 * 86400000).toISOString().slice(0, 10);
    const weeklyMins =
      currentLogs
        .filter((l) => l.date >= sevenDaysAgo && l.date !== today)
        .reduce((acc, l) => acc + l.minutes, 0) + nextMinutes;

    await syncLeaderboardDoc(uid, user, completedFilesCount, weeklyMins);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, logPath);
  }
}

export async function fsEnsureReferralCode(uid: string, user: UserProfile): Promise<string> {
  if (user.referralCode) return user.referralCode;
  const suffix = uid
    .replace(/[^a-zA-Z0-9]/g, '')
    .slice(-6)
    .toUpperCase()
    .padEnd(6, 'X');
  const code = `FRG-${suffix}`;
  const refPath = `referrals/${code}`;
  try {
    const codeRef = doc(db, 'referrals', code);
    const existing = await getDoc(codeRef);
    if (!existing.exists()) {
      await setDoc(codeRef, {
        id: code,
        ownerUid: uid,
        ownerName: (user.name || 'Pelajar Frogy').slice(0, 100),
        createdAt: serverTimestamp(),
      });
    }
    await updateDoc(doc(db, 'users', uid), {
      referralCode: code,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, refPath);
  }
  return code;
}

export async function fsApplyReferralCode(
  uid: string,
  user: UserProfile,
  rawCode: string,
  completedFilesCount: number
) {
  const code = rawCode.trim().toUpperCase();
  if (!code || code.length < 4 || code.length > 24 || !/^[a-zA-Z0-9_-]+$/.test(code)) {
    throw new Error('Format kode referral tidak valid.');
  }
  if (user.referredBy) {
    throw new Error('Akunmu sudah pernah mengklaim kode referral.');
  }

  const codeRef = doc(db, 'referrals', code);
  const codeSnap = await getDoc(codeRef);
  if (!codeSnap.exists()) {
    throw new Error('Kode referral tidak ditemukan.');
  }
  const ownerUid = codeSnap.data().ownerUid as string;
  if (ownerUid === uid) {
    throw new Error('Tidak dapat memakai kode referral milikmu sendiri.');
  }

  const claimPath = `referrals/${code}/claims/${uid}`;
  try {
    await setDoc(doc(db, `referrals/${code}/claims`, uid), {
      id: uid,
      code,
      ownerUid,
      claimantUid: uid,
      claimantName: (user.name || 'Pelajar Frogy').slice(0, 100),
      rewardCoins: 150,
      claimedAt: serverTimestamp(),
    });

    const nextCoins = user.coins + 150;
    const nextFreezes = Math.min(5, (user.streakFreezes ?? 0) + 1);
    await updateDoc(doc(db, 'users', uid), {
      coins: nextCoins,
      streakFreezes: nextFreezes,
      referredBy: code,
      updatedAt: serverTimestamp(),
    });
    await syncLeaderboardDoc(uid, { ...user, coins: nextCoins }, completedFilesCount);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, claimPath);
  }
}

export async function fsSyncPendingReferralCredits(
  uid: string,
  user: UserProfile,
  claimsCount: number,
  completedFilesCount: number
) {
  const alreadyCredited = user.referralCount ?? 0;
  if (claimsCount <= alreadyCredited) return;
  const delta = claimsCount - alreadyCredited;
  const nextCoins = user.coins + delta * 150;
  const userPath = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      coins: nextCoins,
      referralCount: claimsCount,
      updatedAt: serverTimestamp(),
    });
    await syncLeaderboardDoc(uid, { ...user, coins: nextCoins }, completedFilesCount);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, userPath);
  }
}

export async function fsCreateReminder(
  uid: string,
  input: { title: string; courseShortname: string; dueDate: string; notes?: string }
): Promise<string> {
  const reminderId = makeFsId('rem');
  const path = `users/${uid}/reminders/${reminderId}`;
  try {
    await setDoc(doc(db, `users/${uid}/reminders`, reminderId), {
      id: reminderId,
      userId: uid,
      title: input.title.trim().slice(0, 140),
      courseShortname: input.courseShortname.trim().slice(0, 40),
      dueDate: input.dueDate.slice(0, 40),
      isCompleted: false,
      notes: (input.notes || '').slice(0, 500),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
  return reminderId;
}

export async function fsToggleReminder(uid: string, reminderId: string, nextCompleted: boolean) {
  const path = `users/${uid}/reminders/${reminderId}`;
  try {
    await updateDoc(doc(db, `users/${uid}/reminders`, reminderId), {
      isCompleted: nextCompleted,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function fsDeleteReminder(uid: string, reminderId: string) {
  const path = `users/${uid}/reminders/${reminderId}`;
  try {
    await deleteDoc(doc(db, `users/${uid}/reminders`, reminderId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export function generateInviteCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = 'FROG-';
  for (let i = 0; i < 4; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

export async function fsCreateStudyRoom(
  uid: string,
  user: UserProfile,
  input: { name: string; subject: string; focusMinutes: number }
): Promise<StudyRoom> {
  const roomId = makeFsId('room');
  const inviteCode = generateInviteCode();
  const safeMinutes = Math.max(5, Math.min(180, Math.round(input.focusMinutes || 25)));
  const path = `studyRooms/${roomId}`;

  try {
    await setDoc(doc(db, 'studyRooms', roomId), {
      id: roomId,
      inviteCode,
      name: input.name.trim().slice(0, 100),
      subject: input.subject.trim().slice(0, 100),
      hostUid: uid,
      hostName: (user.name || 'Host').slice(0, 100),
      focusMinutes: safeMinutes,
      isRunning: false,
      timerEndsAt: null,
      isActive: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    await setDoc(doc(db, `studyRooms/${roomId}/participants`, uid), {
      id: uid,
      roomId,
      userId: uid,
      name: (user.name || 'Scholar').slice(0, 100),
      statusText: input.subject.trim().slice(0, 120),
      isFocusing: false,
      equippedHat: user.equippedHat ?? null,
      equippedGlasses: user.equippedGlasses ?? null,
      equippedMascot: user.equippedMascot ?? 'frogy',
      joinedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }

  const nowIso = new Date().toISOString();
  return {
    id: roomId,
    inviteCode,
    name: input.name.trim().slice(0, 100),
    subject: input.subject.trim().slice(0, 100),
    hostUid: uid,
    hostName: user.name,
    focusMinutes: safeMinutes,
    isRunning: false,
    timerEndsAt: null,
    isActive: true,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
}

export async function fsJoinStudyRoomById(
  uid: string,
  user: UserProfile,
  roomId: string,
  statusText = ''
) {
  const path = `studyRooms/${roomId}/participants/${uid}`;
  try {
    const pRef = doc(db, `studyRooms/${roomId}/participants`, uid);
    const snap = await getDoc(pRef);
    if (snap.exists()) {
      await updateDoc(pRef, {
        name: (user.name || 'Scholar').slice(0, 100),
        equippedHat: user.equippedHat ?? null,
        equippedGlasses: user.equippedGlasses ?? null,
        equippedMascot: user.equippedMascot ?? 'frogy',
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(pRef, {
        id: uid,
        roomId,
        userId: uid,
        name: (user.name || 'Scholar').slice(0, 100),
        statusText: statusText.slice(0, 120),
        isFocusing: false,
        equippedHat: user.equippedHat ?? null,
        equippedGlasses: user.equippedGlasses ?? null,
        equippedMascot: user.equippedMascot ?? 'frogy',
        joinedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function fsJoinStudyRoomByCode(
  uid: string,
  user: UserProfile,
  rawCode: string
): Promise<StudyRoom | null> {
  const normalized = rawCode.trim().toUpperCase();
  if (!normalized) return null;
  const path = 'studyRooms';
  try {
    const snap = await getDocs(
      query(collection(db, 'studyRooms'), where('isActive', '==', true))
    );
    const matchedDoc = snap.docs.find(
      (d) => String(d.data().inviteCode || '').toUpperCase() === normalized
    );
    if (!matchedDoc) return null;
    const room = mapStudyRoomDoc(matchedDoc.data());
    await fsJoinStudyRoomById(uid, user, room.id, room.subject);
    return room;
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
    return null;
  }
}

export async function fsLeaveStudyRoom(uid: string, roomId: string) {
  const path = `studyRooms/${roomId}/participants/${uid}`;
  try {
    await deleteDoc(doc(db, `studyRooms/${roomId}/participants`, uid));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function fsCloseStudyRoom(roomId: string) {
  const path = `studyRooms/${roomId}`;
  try {
    await updateDoc(doc(db, 'studyRooms', roomId), {
      isActive: false,
      isRunning: false,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function fsUpdateRoomTimer(
  roomId: string,
  input: { focusMinutes: number; isRunning: boolean; timerEndsAt: string | null }
) {
  const path = `studyRooms/${roomId}`;
  try {
    await updateDoc(doc(db, 'studyRooms', roomId), {
      focusMinutes: Math.max(5, Math.min(180, Math.round(input.focusMinutes))),
      isRunning: Boolean(input.isRunning),
      timerEndsAt: input.timerEndsAt ? input.timerEndsAt.slice(0, 40) : null,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function fsUpdateParticipantStatus(
  uid: string,
  user: UserProfile,
  roomId: string,
  statusText: string,
  isFocusing: boolean
) {
  const path = `studyRooms/${roomId}/participants/${uid}`;
  try {
    await updateDoc(doc(db, `studyRooms/${roomId}/participants`, uid), {
      name: (user.name || 'Scholar').slice(0, 100),
      statusText: statusText.trim().slice(0, 120),
      isFocusing: Boolean(isFocusing),
      equippedHat: user.equippedHat ?? null,
      equippedGlasses: user.equippedGlasses ?? null,
      equippedMascot: user.equippedMascot ?? 'frogy',
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function fsSendRoomMessage(
  uid: string,
  userName: string,
  roomId: string,
  text: string,
  kind: 'chat' | 'cheer' | 'timer' = 'chat'
) {
  const messageId = makeFsId('msg');
  const path = `studyRooms/${roomId}/messages/${messageId}`;
  try {
    await setDoc(doc(db, `studyRooms/${roomId}/messages`, messageId), {
      id: messageId,
      roomId,
      userId: uid,
      userName: (userName || 'Scholar').slice(0, 100),
      text: text.trim().slice(0, 300),
      kind,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function fsExportUserData(uid: string): Promise<Record<string, unknown>> {
  const subcollections = [
    'folders',
    'files',
    'dailyQuests',
    'inventory',
    'studyLogs',
    'reminders',
    'attendanceCourses',
    'attendanceRecords',
    'transactions',
  ];
  const [userSnap, ...subSnaps] = await Promise.all([
    getDoc(doc(db, 'users', uid)),
    ...subcollections.map((name) => getDocs(collection(db, `users/${uid}/${name}`))),
  ]);

  const collectionsData: Record<string, unknown[]> = {};
  subcollections.forEach((name, idx) => {
    collectionsData[name] = subSnaps[idx].docs.map((d) => d.data());
  });

  return {
    exportedAt: new Date().toISOString(),
    uid,
    profile: userSnap.exists() ? userSnap.data() : null,
    ...collectionsData,
  };
}

export async function fsDeleteUserAccountData(uid: string): Promise<void> {
  const subcollections = [
    'folders',
    'files',
    'dailyQuests',
    'inventory',
    'studyLogs',
    'reminders',
    'attendanceCourses',
    'attendanceRecords',
    'transactions',
    'fileBlobs',
    'workspaces',
    'materialEdits',
  ];

  for (const name of subcollections) {
    try {
      const snap = await getDocs(collection(db, `users/${uid}/${name}`));
      if (!snap.empty) {
        const batch = writeBatch(db);
        snap.docs.forEach((d) => batch.delete(d.ref));
        await batch.commit();
      }
    } catch {
      // Continue deleting remaining collections
    }
  }

  await Promise.allSettled([
    deleteDoc(doc(db, 'leaderboard', uid)),
    deleteDoc(doc(db, 'townPresence', uid)),
    deleteDoc(doc(db, 'users', uid)),
  ]);
}

export async function fsUpdateOnboardingCompleted(
  uid: string,
  currentMap: OnboardingCompletedMap,
  featureKey: OnboardingFeatureKey,
  completed: boolean
): Promise<OnboardingCompletedMap> {
  const nextMap: OnboardingCompletedMap = { ...(currentMap || {}) };
  if (completed) {
    nextMap[featureKey] = true;
  } else {
    delete nextMap[featureKey];
  }
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      onboardingCompleted: nextMap,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
  return nextMap;
}

export function mapAttendanceCourseDoc(data: Record<string, any>): AttendanceCourseItem {
  return {
    id: String(data.id),
    userId: String(data.userId),
    moodleCourseId: typeof data.moodleCourseId === 'number' ? data.moodleCourseId : null,
    courseCode: String(data.courseCode || ''),
    courseName: String(data.courseName || ''),
    sessionType: data.sessionType === 'tutorial' ? 'tutorial' : 'lecture',
    occ: data.occ ? String(data.occ) : null,
    totalRequiredClasses: Number(data.totalRequiredClasses ?? 14),
    minThresholdPercent: Number(data.minThresholdPercent ?? 80),
    syncSource: data.syncSource === 'spectrum' ? 'spectrum' : 'manual',
    apiRestricted: Boolean(data.apiRestricted),
    restrictionReason: data.restrictionReason ? String(data.restrictionReason) : null,
    presentCount: Number(data.presentCount ?? 0),
    lateCount: Number(data.lateCount ?? 0),
    excusedCount: Number(data.excusedCount ?? 0),
    absentCount: Number(data.absentCount ?? 0),
    lastSyncedAt: data.lastSyncedAt ? String(data.lastSyncedAt) : null,
    createdAt: tsToIso(data.createdAt),
    updatedAt: tsToIso(data.updatedAt),
  };
}

export function mapAttendanceRecordDoc(data: Record<string, any>): AttendanceRecordItem {
  const s = String(data.status || 'present');
  const status: AttendanceRecordItem['status'] =
    s === 'late' || s === 'excused' || s === 'absent' ? s : 'present';
  return {
    id: String(data.id),
    userId: String(data.userId),
    attendanceCourseId: String(data.attendanceCourseId),
    courseCode: String(data.courseCode || ''),
    sessionType: data.sessionType === 'tutorial' ? 'tutorial' : 'lecture',
    occ: data.occ ? String(data.occ) : null,
    sessionDate: String(data.sessionDate || getTodayStr()),
    startTime: data.startTime ? String(data.startTime) : null,
    endTime: data.endTime ? String(data.endTime) : null,
    timezone: data.timezone ? String(data.timezone) : null,
    scheduleId: data.scheduleId ? String(data.scheduleId) : null,
    status,
    note: String(data.note || ''),
    source: data.source === 'spectrum' ? 'spectrum' : 'manual',
    moodleSessionId: typeof data.moodleSessionId === 'number' ? data.moodleSessionId : null,
    createdAt: tsToIso(data.createdAt),
    updatedAt: tsToIso(data.updatedAt),
  };
}

export function mapAttendanceScheduleDoc(data: Record<string, any>): AttendanceScheduleItem {
  return {
    id: String(data.id),
    userId: String(data.userId),
    attendanceCourseId: data.attendanceCourseId ? String(data.attendanceCourseId) : null,
    moodleCourseId: typeof data.moodleCourseId === 'number' ? data.moodleCourseId : null,
    courseCode: String(data.courseCode || ''),
    courseName: String(data.courseName || ''),
    sessionType: data.sessionType === 'tutorial' ? 'tutorial' : 'lecture',
    occ: data.occ ? String(data.occ) : null,
    dayOfWeek: Math.max(0, Math.min(6, Math.round(Number(data.dayOfWeek ?? 1)))),
    startTime: String(data.startTime || '10:00'),
    endTime: String(data.endTime || '12:00'),
    allowEarlyMinutes: Math.max(0, Math.min(120, Math.round(Number(data.allowEarlyMinutes ?? 0)))),
    lateAfterMinutes: Math.max(0, Math.min(180, Math.round(Number(data.lateAfterMinutes ?? 15)))),
    timezone: String(data.timezone || 'Asia/Kuala_Lumpur'),
    manualOverrideAllowed: data.manualOverrideAllowed !== false,
    isActive: data.isActive !== false,
    createdAt: tsToIso(data.createdAt),
    updatedAt: tsToIso(data.updatedAt),
  };
}

export async function fsUpsertAttendanceCourse(
  uid: string,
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
): Promise<string> {
  const courseId = input.id && /^[a-zA-Z0-9_-]{3,128}$/.test(input.id) ? input.id : makeFsId('attc');
  const path = `users/${uid}/attendanceCourses/${courseId}`;
  const ref = doc(db, `users/${uid}/attendanceCourses`, courseId);
  try {
    const snap = await getDoc(ref);
    const payloadBase = {
      moodleCourseId: input.moodleCourseId ?? null,
      courseCode: input.courseCode.trim().slice(0, 40),
      courseName: input.courseName.trim().slice(0, 180),
      sessionType: input.sessionType === 'tutorial' ? 'tutorial' : 'lecture',
      occ: input.occ ? input.occ.trim().slice(0, 40) : null,
      totalRequiredClasses: Math.max(1, Math.min(60, Math.round(input.totalRequiredClasses ?? 14))),
      minThresholdPercent: Math.max(50, Math.min(100, Math.round(input.minThresholdPercent ?? 80))),
      syncSource: input.syncSource === 'spectrum' ? 'spectrum' : 'manual',
      apiRestricted: Boolean(input.apiRestricted),
      restrictionReason: input.restrictionReason ? input.restrictionReason.slice(0, 240) : null,
      presentCount: Math.max(0, Math.round(input.presentCount ?? 0)),
      lateCount: Math.max(0, Math.round(input.lateCount ?? 0)),
      excusedCount: Math.max(0, Math.round(input.excusedCount ?? 0)),
      absentCount: Math.max(0, Math.round(input.absentCount ?? 0)),
      lastSyncedAt: input.lastSyncedAt ? input.lastSyncedAt.slice(0, 40) : null,
      updatedAt: serverTimestamp(),
    };
    if (snap.exists()) {
      await updateDoc(ref, payloadBase);
    } else {
      await setDoc(ref, {
        id: courseId,
        userId: uid,
        ...payloadBase,
        createdAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
  return courseId;
}

export async function fsDeleteAttendanceCourse(
  uid: string,
  courseId: string,
  courseRecords: AttendanceRecordItem[]
) {
  const path = `users/${uid}/attendanceCourses/${courseId}`;
  try {
    const batch = writeBatch(db);
    courseRecords.forEach((r) => {
      batch.delete(doc(db, `users/${uid}/attendanceRecords`, r.id));
    });
    batch.delete(doc(db, `users/${uid}/attendanceCourses`, courseId));
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function fsLogAttendanceRecord(
  uid: string,
  course: AttendanceCourseItem,
  input: {
    id?: string;
    sessionDate: string;
    startTime?: string | null;
    endTime?: string | null;
    timezone?: string | null;
    scheduleId?: string | null;
    status: AttendanceRecordItem['status'];
    note?: string;
    occ?: string | null;
    source?: 'spectrum' | 'manual';
    moodleSessionId?: number | null;
  },
  existingRecordsForCourse: AttendanceRecordItem[]
) {
  const recordId =
    input.id && /^[a-zA-Z0-9_-]{3,128}$/.test(input.id) ? input.id : makeFsId('attr');
  const path = `users/${uid}/attendanceRecords/${recordId}`;
  try {
    const nextRec: AttendanceRecordItem = {
      id: recordId,
      userId: uid,
      attendanceCourseId: course.id,
      courseCode: course.courseCode,
      sessionType: course.sessionType,
      occ: input.occ !== undefined ? input.occ : course.occ ?? null,
      sessionDate: input.sessionDate.slice(0, 32),
      startTime: input.startTime ? input.startTime.slice(0, 10) : null,
      endTime: input.endTime ? input.endTime.slice(0, 10) : null,
      timezone: input.timezone ? input.timezone.slice(0, 64) : null,
      scheduleId: input.scheduleId ? input.scheduleId.slice(0, 128) : null,
      status: input.status,
      note: (input.note ?? '').slice(0, 240),
      source: input.source === 'spectrum' ? 'spectrum' : 'manual',
      moodleSessionId: input.moodleSessionId ?? null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    const merged = [
      nextRec,
      ...existingRecordsForCourse.filter((r) => r.id !== recordId),
    ];
    const recordRef = doc(db, `users/${uid}/attendanceRecords`, recordId);
    const existingSnap = await getDoc(recordRef);
    const batch = writeBatch(db);
    if (existingSnap.exists()) {
      batch.update(recordRef, {
        courseCode: course.courseCode.slice(0, 40),
        sessionType: course.sessionType,
        occ: nextRec.occ ? nextRec.occ.slice(0, 40) : null,
        sessionDate: nextRec.sessionDate,
        startTime: nextRec.startTime ?? null,
        endTime: nextRec.endTime ?? null,
        timezone: nextRec.timezone ?? null,
        scheduleId: nextRec.scheduleId ?? null,
        status: nextRec.status,
        note: nextRec.note,
        source: nextRec.source,
        moodleSessionId: nextRec.moodleSessionId ?? null,
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.set(recordRef, {
        id: recordId,
        userId: uid,
        attendanceCourseId: course.id,
        courseCode: course.courseCode.slice(0, 40),
        sessionType: course.sessionType,
        occ: nextRec.occ ? nextRec.occ.slice(0, 40) : null,
        sessionDate: nextRec.sessionDate,
        startTime: nextRec.startTime ?? null,
        endTime: nextRec.endTime ?? null,
        timezone: nextRec.timezone ?? null,
        scheduleId: nextRec.scheduleId ?? null,
        status: nextRec.status,
        note: nextRec.note,
        source: nextRec.source,
        moodleSessionId: nextRec.moodleSessionId ?? null,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    batch.update(doc(db, `users/${uid}/attendanceCourses`, course.id), {
      presentCount: merged.filter((r) => r.status === 'present').length,
      lateCount: merged.filter((r) => r.status === 'late').length,
      excusedCount: merged.filter((r) => r.status === 'excused').length,
      absentCount: merged.filter((r) => r.status === 'absent').length,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function fsUpdateAttendanceRecord(
  uid: string,
  course: AttendanceCourseItem,
  recordId: string,
  patch: {
    status?: AttendanceRecordItem['status'];
    sessionDate?: string;
    note?: string;
    occ?: string | null;
  },
  existingRecordsForCourse: AttendanceRecordItem[]
) {
  const path = `users/${uid}/attendanceRecords/${recordId}`;
  try {
    const merged = existingRecordsForCourse.map((r) =>
      r.id === recordId
        ? {
            ...r,
            status: patch.status ?? r.status,
            sessionDate: patch.sessionDate ?? r.sessionDate,
            note: patch.note !== undefined ? patch.note : r.note,
            occ: patch.occ !== undefined ? patch.occ : r.occ,
          }
        : r
    );
    const target = merged.find((r) => r.id === recordId);
    if (!target) return;

    const batch = writeBatch(db);
    batch.update(doc(db, `users/${uid}/attendanceRecords`, recordId), {
      courseCode: course.courseCode.slice(0, 40),
      sessionType: course.sessionType,
      occ: target.occ ? target.occ.slice(0, 40) : null,
      sessionDate: target.sessionDate.slice(0, 32),
      status: target.status,
      note: target.note.slice(0, 240),
      source: target.source,
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, `users/${uid}/attendanceCourses`, course.id), {
      presentCount: merged.filter((r) => r.status === 'present').length,
      lateCount: merged.filter((r) => r.status === 'late').length,
      excusedCount: merged.filter((r) => r.status === 'excused').length,
      absentCount: merged.filter((r) => r.status === 'absent').length,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function fsDeleteAttendanceRecord(
  uid: string,
  course: AttendanceCourseItem,
  recordId: string,
  existingRecordsForCourse: AttendanceRecordItem[]
) {
  const path = `users/${uid}/attendanceRecords/${recordId}`;
  try {
    const remaining = existingRecordsForCourse.filter((r) => r.id !== recordId);
    const batch = writeBatch(db);
    batch.delete(doc(db, `users/${uid}/attendanceRecords`, recordId));
    batch.update(doc(db, `users/${uid}/attendanceCourses`, course.id), {
      presentCount: remaining.filter((r) => r.status === 'present').length,
      lateCount: remaining.filter((r) => r.status === 'late').length,
      excusedCount: remaining.filter((r) => r.status === 'excused').length,
      absentCount: remaining.filter((r) => r.status === 'absent').length,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function fsUpsertAttendanceSchedule(
  uid: string,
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
): Promise<string> {
  const scheduleId =
    input.id && /^[a-zA-Z0-9_-]{3,128}$/.test(input.id) ? input.id : makeFsId('attsch');
  const path = `users/${uid}/attendanceSchedules/${scheduleId}`;
  const ref = doc(db, `users/${uid}/attendanceSchedules`, scheduleId);
  try {
    const snap = await getDoc(ref);
    const payloadBase = {
      attendanceCourseId: input.attendanceCourseId ? input.attendanceCourseId.slice(0, 128) : null,
      moodleCourseId: typeof input.moodleCourseId === 'number' ? input.moodleCourseId : null,
      courseCode: input.courseCode.trim().slice(0, 40),
      courseName: input.courseName.trim().slice(0, 180),
      sessionType: input.sessionType === 'tutorial' ? 'tutorial' : 'lecture',
      occ: input.occ ? input.occ.trim().slice(0, 40) : null,
      dayOfWeek: Math.max(0, Math.min(6, Math.round(input.dayOfWeek ?? 1))),
      startTime: input.startTime.trim().slice(0, 10),
      endTime: input.endTime.trim().slice(0, 10),
      allowEarlyMinutes: Math.max(0, Math.min(120, Math.round(input.allowEarlyMinutes ?? 0))),
      lateAfterMinutes: Math.max(0, Math.min(180, Math.round(input.lateAfterMinutes ?? 15))),
      timezone: (input.timezone || 'Asia/Kuala_Lumpur').trim().slice(0, 64),
      manualOverrideAllowed: input.manualOverrideAllowed !== false,
      isActive: input.isActive !== false,
      updatedAt: serverTimestamp(),
    };
    if (snap.exists()) {
      await updateDoc(ref, payloadBase);
    } else {
      await setDoc(ref, {
        id: scheduleId,
        userId: uid,
        ...payloadBase,
        createdAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
  return scheduleId;
}

export async function fsDeleteAttendanceSchedule(uid: string, scheduleId: string) {
  const path = `users/${uid}/attendanceSchedules/${scheduleId}`;
  try {
    await deleteDoc(doc(db, `users/${uid}/attendanceSchedules`, scheduleId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}


