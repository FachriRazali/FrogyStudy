import React, { createContext, useContext, useState, useEffect, useCallback, useMemo } from 'react';
import confetti from 'canvas-confetti';
import { onAuthStateChanged, signInWithPopup, signOut, User as FirebaseUser } from 'firebase/auth';
import { collection, doc, onSnapshot, query, where } from 'firebase/firestore';
import { apiRequest, setStoredToken } from '../lib/api';
import {
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
} from '../lib/firebase';
import {
  buildShopItems,
  ensureUserSeededInFirestore,
  fsBuyShopItem,
  fsCreateFileRecord,
  fsCreateFolder,
  fsDeleteFile,
  fsDeleteFolder,
  fsEquipShopItem,
  fsMoveFileFolder,
  fsSaveFileNotes,
  fsTriggerQuest,
  fsUpdateFileStatus,
  getTodayStr,
  hydrateFoldersWithCounts,
  mapUserDoc,
  sortLeaderboardEntries,
  tsToIso,
} from '../lib/firestoreStore';
import { SHOP_CATALOG } from '../lib/shopCatalog';
import {
  DailyQuestItem,
  FileStatus,
  FolderItem,
  LeaderboardEntry,
  RewardEvent,
  ShopCategory,
  ShopItemData,
  StudyFile,
  UserProfile,
} from '../types';

interface ToastMessage {
  id: number;
  title: string;
  subtitle?: string;
  tone?: 'pink' | 'sage' | 'error';
}

interface AppContextValue {
  user: UserProfile | null;
  quests: DailyQuestItem[];
  folders: FolderItem[];
  files: StudyFile[];
  shopItems: ShopItemData[];
  leaderboard: LeaderboardEntry[];
  loadingUser: boolean;
  authReady: boolean;
  isFirebaseMode: boolean;
  firebaseUser: FirebaseUser | null;
  theme: 'light' | 'dark';
  toggleTheme: () => void;
  refreshAll: () => Promise<void>;
  setUser: React.Dispatch<React.SetStateAction<UserProfile | null>>;
  syncTick: number;
  triggerReward: (reward: RewardEvent, customTitle?: string) => void;
  showToast: (title: string, subtitle?: string, tone?: 'pink' | 'sage' | 'error') => void;
  toast: ToastMessage | null;
  dismissToast: () => void;
  authModalOpen: boolean;
  setAuthModalOpen: (open: boolean) => void;
  uploadModalOpen: boolean;
  setUploadModalOpen: (open: boolean) => void;
  missionDrawerOpen: boolean;
  setMissionDrawerOpen: (open: boolean) => void;
  signInWithGoogle: () => Promise<void>;
  signOutFirebase: () => Promise<void>;
  logoutToDemo: () => Promise<void>;
  // Unified CRUD & Gamification actions (Firestore when signed in, Express fallback otherwise)
  createFolder: (name: string, color: string) => Promise<void>;
  deleteFolder: (folder: FolderItem) => Promise<void>;
  uploadStudyFile: (file: File, title?: string, folderId?: string | null) => Promise<StudyFile | null>;
  createQuickNote: (title: string, content: string, folderId?: string | null) => Promise<StudyFile | null>;
  moveFileFolder: (fileId: string, folderId: string | null) => Promise<void>;
  toggleFileComplete: (file: StudyFile) => Promise<StudyFile | null>;
  saveFileNotes: (file: StudyFile, notes: string) => Promise<{ status: FileStatus }>;
  deleteStudyFile: (file: StudyFile) => Promise<void>;
  triggerMission: (questKey: 'daily_checkin' | 'focus_sprint') => Promise<void>;
  buyShopItem: (item: ShopItemData) => Promise<void>;
  equipShopItem: (item: ShopItemData | null, unequipCategory?: ShopCategory | null) => Promise<void>;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [authReady, setAuthReady] = useState(false);

  const [user, setUser] = useState<UserProfile | null>(null);
  const [quests, setQuests] = useState<DailyQuestItem[]>([]);
  const [rawFolders, setRawFolders] = useState<Array<Record<string, any>>>([]);
  const [rawFiles, setRawFiles] = useState<StudyFile[]>([]);
  const [ownedIds, setOwnedIds] = useState<Set<string>>(new Set());
  const [rawShopItems, setRawShopItems] = useState<ShopItemData[]>([]);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);

  const [loadingUser, setLoadingUser] = useState(true);
  const [syncTick, setSyncTick] = useState(0);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [uploadModalOpen, setUploadModalOpen] = useState(false);
  const [missionDrawerOpen, setMissionDrawerOpen] = useState(false);

  const isFirebaseMode = Boolean(firebaseUser);

  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    try {
      const saved = localStorage.getItem('frogystudy_theme');
      if (saved === 'dark' || saved === 'light') return saved;
    } catch {
      // ignore
    }
    return 'light';
  });

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') root.classList.add('dark');
    else root.classList.remove('dark');
    try {
      localStorage.setItem('frogystudy_theme', theme);
    } catch {
      // ignore
    }
  }, [theme]);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => (prev === 'light' ? 'dark' : 'light'));
  }, []);

  const showToast = useCallback(
    (title: string, subtitle?: string, tone: 'pink' | 'sage' | 'error' = 'pink') => {
      const id = Date.now();
      setToast({ id, title, subtitle, tone });
      window.setTimeout(() => {
        setToast((curr) => (curr && curr.id === id ? null : curr));
      }, 4600);
    },
    []
  );

  const dismissToast = useCallback(() => setToast(null), []);

  const triggerReward = useCallback(
    (reward: RewardEvent, customTitle?: string) => {
      try {
        confetti({
          particleCount: reward.leveledUp ? 110 : 65,
          spread: 72,
          origin: { y: 0.68 },
          colors: ['#FF4081', '#839174', '#E59524', '#2B8A9E', '#7C5CBF'],
        });
      } catch {
        // ignore
      }

      const parts: string[] = [];
      if (reward.xpGained > 0) parts.push(`+${reward.xpGained} XP`);
      if (reward.coinsGained > 0) parts.push(`+${reward.coinsGained} Koin`);
      if (reward.streakUpdated) parts.push(`Streak ${reward.newStreak} hari!`);
      if (reward.leveledUp) parts.push(`Naik ke Level ${reward.newLevel}!`);
      if (reward.completedQuests.length > 0) {
        parts.push(`Misi selesai: ${reward.completedQuests[0].title}`);
      }

      showToast(
        customTitle || (reward.leveledUp ? `Level Up! Level ${reward.newLevel}` : 'Materi Tuntas!'),
        parts.join(' · '),
        'pink'
      );
    },
    [showToast]
  );

  // Listen to Firebase Auth state
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      setFirebaseUser(fbUser);
      setAuthReady(true);
      if (fbUser) {
        try {
          await ensureUserSeededInFirestore(fbUser);
        } catch (err) {
          console.error(err);
        }
      }
      setLoadingUser(false);
    });
    return () => unsub();
  }, []);

  // Local Express fallback fetcher (only active when NOT signed in with Firebase)
  const loadLocalBackend = useCallback(async () => {
    if (firebaseUser) return;
    try {
      const [meRes, questRes, folderRes, fileRes, shopRes, lbRes] = await Promise.all([
        apiRequest<{ user: UserProfile }>('/api/auth/me'),
        apiRequest<{ quests: DailyQuestItem[] }>('/api/quests'),
        apiRequest<{ folders: FolderItem[] }>('/api/folders'),
        apiRequest<{ files: StudyFile[] }>('/api/files'),
        apiRequest<{ items: ShopItemData[] }>('/api/shop'),
        apiRequest<{ entries: LeaderboardEntry[] }>('/api/leaderboard'),
      ]);
      setUser(meRes.user);
      setQuests(questRes.quests);
      setRawFolders(folderRes.folders);
      setRawFiles(fileRes.files);
      setRawShopItems(shopRes.items);
      setLeaderboard(lbRes.entries);
    } catch {
      // ignore transient error
    } finally {
      setLoadingUser(false);
    }
  }, [firebaseUser]);

  // Attach real-time Firestore onSnapshot listeners when authenticated with Firebase
  useEffect(() => {
    if (!authReady) return;
    if (!firebaseUser) {
      loadLocalBackend();
      return;
    }

    const uid = firebaseUser.uid;
    const today = getTodayStr();

    const unsubUser = onSnapshot(
      doc(db, 'users', uid),
      (snap) => {
        if (snap.exists()) {
          setUser(mapUserDoc(uid, snap.data()));
        }
      },
      (err) => handleFirestoreError(err, OperationType.GET, `users/${uid}`)
    );

    const unsubFolders = onSnapshot(
      collection(db, `users/${uid}/folders`),
      (snap) => {
        setRawFolders(snap.docs.map((d) => d.data()));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `users/${uid}/folders`)
    );

    const unsubFiles = onSnapshot(
      collection(db, `users/${uid}/files`),
      (snap) => {
        const list: StudyFile[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: data.id,
            title: data.title,
            fileUrl: data.fileUrl,
            fileType: data.fileType,
            fileSize: data.fileSize || 0,
            status: data.status || 'UNREAD',
            notes: data.notes || '',
            contentText: data.contentText || '',
            folderId: data.folderId ?? null,
            userId: data.userId,
            createdAt: tsToIso(data.createdAt),
            updatedAt: tsToIso(data.updatedAt),
          };
        });
        list.sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
        setRawFiles(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `users/${uid}/files`)
    );

    const questsQ = query(collection(db, `users/${uid}/dailyQuests`), where('date', '==', today));
    const unsubQuests = onSnapshot(
      questsQ,
      (snap) => {
        const list: DailyQuestItem[] = snap.docs.map((d) => d.data() as DailyQuestItem);
        setQuests(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `users/${uid}/dailyQuests`)
    );

    const unsubInventory = onSnapshot(
      collection(db, `users/${uid}/inventory`),
      (snap) => {
        setOwnedIds(new Set(snap.docs.map((d) => d.data().shopItemId as string)));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `users/${uid}/inventory`)
    );

    const unsubLeaderboard = onSnapshot(
      collection(db, 'leaderboard'),
      (snap) => {
        setLeaderboard(sortLeaderboardEntries(snap.docs.map((d) => d.data()), uid));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'leaderboard')
    );

    return () => {
      unsubUser();
      unsubFolders();
      unsubFiles();
      unsubQuests();
      unsubInventory();
      unsubLeaderboard();
    };
  }, [authReady, firebaseUser, loadLocalBackend]);

  // Local SSE listener only when in local fallback mode
  useEffect(() => {
    if (firebaseUser) return;
    const es = new EventSource('/api/events');
    const onSync = () => {
      setSyncTick((t) => t + 1);
      loadLocalBackend();
    };
    es.addEventListener('sync', onSync);
    return () => {
      es.removeEventListener('sync', onSync);
      es.close();
    };
  }, [firebaseUser, loadLocalBackend]);

  // Derived hydrated folders & files with folderName/color
  const files = useMemo<StudyFile[]>(() => {
    const folderMap = new Map(rawFolders.map((f) => [f.id, f]));
    return rawFiles.map((file) => {
      const folder = file.folderId ? folderMap.get(file.folderId) : null;
      return {
        ...file,
        folderName: folder?.name ?? file.folderName ?? null,
        folderColor: folder?.color ?? file.folderColor ?? null,
      };
    });
  }, [rawFiles, rawFolders]);

  const folders = useMemo<FolderItem[]>(() => {
    if (!isFirebaseMode) return rawFolders as FolderItem[];
    return hydrateFoldersWithCounts(rawFolders, files);
  }, [isFirebaseMode, rawFolders, files]);

  const shopItems = useMemo<ShopItemData[]>(() => {
    if (!isFirebaseMode) return rawShopItems;
    if (!user) return [];
    return buildShopItems(user, ownedIds);
  }, [isFirebaseMode, rawShopItems, user, ownedIds]);

  const completedFilesCount = useMemo(
    () => files.filter((f) => f.status === 'COMPLETED').length,
    [files]
  );

  const refreshAll = useCallback(async () => {
    if (!firebaseUser) {
      await loadLocalBackend();
    }
    setSyncTick((t) => t + 1);
  }, [firebaseUser, loadLocalBackend]);

  const signInWithGoogle = useCallback(async () => {
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      await ensureUserSeededInFirestore(cred.user);
      setAuthModalOpen(false);
      showToast(
        `Terhubung ke Firebase sebagai ${cred.user.displayName || 'Pelajar'}`,
        'Data kini tersinkron real-time ke Cloud Firestore',
        'sage'
      );
    } catch (err: any) {
      showToast('Gagal masuk dengan Google', err.message || 'Coba ulangi kembali', 'error');
    }
  }, [showToast]);

  const signOutFirebase = useCallback(async () => {
    await signOut(auth);
    setAuthModalOpen(false);
    showToast('Keluar dari akun Google', 'Kembali ke mode pratinjau lokal', 'sage');
  }, [showToast]);

  const logoutToDemo = useCallback(async () => {
    if (firebaseUser) {
      await signOut(auth);
    }
    setStoredToken(null);
    await loadLocalBackend();
    showToast('Kembali ke akun demo Nadia Putri', undefined, 'sage');
  }, [firebaseUser, loadLocalBackend, showToast]);

  // --- UNIFIED MUTATIONS ---
  const createFolder = useCallback(
    async (name: string, color: string) => {
      if (firebaseUser && user) {
        const reward = await fsCreateFolder(
          firebaseUser.uid,
          name,
          color,
          user,
          quests,
          completedFilesCount
        );
        if (reward) triggerReward(reward, 'Folder Baru & Misi Tuntas!');
        else showToast('Folder mata kuliah ditambahkan', name, 'sage');
        return;
      }

      const res = await apiRequest<{
        folder: FolderItem;
        user: UserProfile;
        reward: RewardEvent | null;
      }>('/api/folders', {
        method: 'POST',
        body: JSON.stringify({ name, color }),
      });
      if (res.user) setUser(res.user);
      if (res.reward) triggerReward(res.reward, 'Folder Baru & Misi Tuntas!');
      else showToast('Folder mata kuliah ditambahkan', res.folder.name, 'sage');
      await loadLocalBackend();
    },
    [firebaseUser, user, quests, completedFilesCount, triggerReward, showToast, loadLocalBackend]
  );

  const deleteFolder = useCallback(
    async (folder: FolderItem) => {
      if (firebaseUser) {
        await fsDeleteFolder(firebaseUser.uid, folder.id);
        showToast(`Folder "${folder.name}" dihapus`, undefined, 'sage');
        return;
      }
      await apiRequest(`/api/folders/${folder.id}`, { method: 'DELETE' });
      showToast(`Folder "${folder.name}" dihapus`, undefined, 'sage');
      await loadLocalBackend();
    },
    [firebaseUser, showToast, loadLocalBackend]
  );

  const uploadStudyFile = useCallback(
    async (file: File, title?: string, folderId?: string | null): Promise<StudyFile | null> => {
      if (firebaseUser && user) {
        const fd = new FormData();
        fd.append('file', file);
        const binRes = await apiRequest<{
          fileUrl: string;
          fileType: string;
          fileSize: number;
          contentText: string;
          originalName: string;
        }>('/api/files/upload-binary', {
          method: 'POST',
          body: fd,
        });

        const finalTitle = title?.trim() || binRes.originalName || file.name;
        const { fileId, reward } = await fsCreateFileRecord(
          firebaseUser.uid,
          {
            title: finalTitle,
            fileUrl: binRes.fileUrl,
            fileType: binRes.fileType,
            fileSize: binRes.fileSize,
            contentText: binRes.contentText,
            folderId: folderId || null,
          },
          user,
          quests,
          completedFilesCount
        );
        if (reward) triggerReward(reward, 'Unggahan Berhasil & Misi Tuntas!');
        else showToast('Materi berhasil diunggah ke Firestore', finalTitle, 'sage');
        return {
          id: fileId,
          title: finalTitle,
          fileUrl: binRes.fileUrl,
          fileType: binRes.fileType,
          fileSize: binRes.fileSize,
          status: 'UNREAD',
          notes: '',
          contentText: binRes.contentText,
          folderId: folderId || null,
          userId: firebaseUser.uid,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        };
      }

      const fd = new FormData();
      fd.append('file', file);
      fd.append('title', title?.trim() || file.name.replace(/\.[^/.]+$/, ''));
      if (folderId) fd.append('folderId', folderId);
      const res = await apiRequest<{
        file: StudyFile;
        user: UserProfile;
        reward: RewardEvent | null;
      }>('/api/files/upload', { method: 'POST', body: fd });
      setUser(res.user);
      if (res.reward) triggerReward(res.reward, 'Unggahan Berhasil & Misi Tuntas!');
      else showToast('Materi berhasil diunggah', res.file.title, 'sage');
      await loadLocalBackend();
      return res.file;
    },
    [firebaseUser, user, quests, completedFilesCount, triggerReward, showToast, loadLocalBackend]
  );

  const createQuickNote = useCallback(
    async (title: string, content: string, folderId?: string | null): Promise<StudyFile | null> => {
      const bodyText = content.trim() || `# ${title.trim()}\n\n## Poin Penting\n- `;
      if (firebaseUser && user) {
        const { fileId, reward } = await fsCreateFileRecord(
          firebaseUser.uid,
          {
            title,
            fileUrl: '/uploads/modul-04-graf-dijkstra.pdf',
            fileType: 'MD',
            fileSize: new Blob([bodyText]).size,
            status: 'IN_PROGRESS',
            notes: bodyText,
            contentText: bodyText,
            folderId: folderId || null,
          },
          user,
          quests,
          completedFilesCount
        );
        if (reward) triggerReward(reward, 'Catatan Baru & Misi Tuntas!');
        else showToast('Catatan disimpan di Firestore!', undefined, 'sage');
        return {
          id: fileId,
          title,
          fileUrl: '/uploads/modul-04-graf-dijkstra.pdf',
          fileType: 'MD',
          fileSize: new Blob([bodyText]).size,
          status: 'IN_PROGRESS',
          notes: bodyText,
          contentText: bodyText,
          folderId: folderId || null,
          userId: firebaseUser.uid,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        };
      }

      const res = await apiRequest<{
        file: StudyFile;
        user: UserProfile;
        reward: RewardEvent | null;
      }>('/api/files/note', {
        method: 'POST',
        body: JSON.stringify({ title, content: bodyText, folderId: folderId || null }),
      });
      setUser(res.user);
      if (res.reward) triggerReward(res.reward, 'Catatan Baru & Misi Tuntas!');
      else showToast('Catatan baru dibuat!', undefined, 'sage');
      await loadLocalBackend();
      return res.file;
    },
    [firebaseUser, user, quests, completedFilesCount, triggerReward, showToast, loadLocalBackend]
  );

  const moveFileFolder = useCallback(
    async (fileId: string, folderId: string | null) => {
      if (firebaseUser) {
        await fsMoveFileFolder(firebaseUser.uid, fileId, folderId);
        showToast('File dipindahkan ke folder baru', undefined, 'sage');
        return;
      }
      await apiRequest(`/api/files/${fileId}/folder`, {
        method: 'PATCH',
        body: JSON.stringify({ folderId }),
      });
      showToast('File dipindahkan ke folder baru', undefined, 'sage');
      await loadLocalBackend();
    },
    [firebaseUser, showToast, loadLocalBackend]
  );

  const toggleFileComplete = useCallback(
    async (file: StudyFile): Promise<StudyFile | null> => {
      const nextStatus: FileStatus = file.status === 'COMPLETED' ? 'IN_PROGRESS' : 'COMPLETED';
      if (firebaseUser && user) {
        const reward = await fsUpdateFileStatus(
          firebaseUser.uid,
          file,
          nextStatus,
          user,
          quests,
          completedFilesCount
        );
        if (reward) triggerReward(reward, `"${file.title}" Selesai!`);
        else showToast('Status materi diperbarui', `${file.title} → Sedang diproses`, 'sage');
        return { ...file, status: nextStatus };
      }

      const res = await apiRequest<{
        file: StudyFile;
        user: UserProfile;
        reward: RewardEvent | null;
      }>(`/api/files/${file.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus }),
      });
      setUser(res.user);
      if (res.reward) triggerReward(res.reward, `"${file.title}" Selesai!`);
      else showToast('Status materi diperbarui', `${file.title} → Sedang diproses`, 'sage');
      await loadLocalBackend();
      return res.file;
    },
    [firebaseUser, user, quests, completedFilesCount, triggerReward, showToast, loadLocalBackend]
  );

  const saveFileNotes = useCallback(
    async (file: StudyFile, notes: string): Promise<{ status: FileStatus }> => {
      if (firebaseUser && user) {
        const { status, reward } = await fsSaveFileNotes(
          firebaseUser.uid,
          file,
          notes,
          user,
          quests,
          completedFilesCount
        );
        if (reward) triggerReward(reward, 'Catatan Tersimpan & Misi Selesai!');
        return { status };
      }

      const res = await apiRequest<{
        status: FileStatus;
        user: UserProfile;
        reward: RewardEvent | null;
      }>(`/api/files/${file.id}/notes`, {
        method: 'PATCH',
        body: JSON.stringify({ notes }),
      });
      setUser(res.user);
      if (res.reward) triggerReward(res.reward, 'Catatan Tersimpan & Misi Selesai!');
      return { status: res.status };
    },
    [firebaseUser, user, quests, completedFilesCount, triggerReward]
  );

  const deleteStudyFile = useCallback(
    async (file: StudyFile) => {
      if (firebaseUser) {
        await fsDeleteFile(firebaseUser.uid, file.id);
        showToast(`"${file.title}" dihapus dari Drive`, undefined, 'sage');
        return;
      }
      await apiRequest(`/api/files/${file.id}`, { method: 'DELETE' });
      showToast(`"${file.title}" dihapus dari Drive`, undefined, 'sage');
      await loadLocalBackend();
    },
    [firebaseUser, showToast, loadLocalBackend]
  );

  const triggerMission = useCallback(
    async (questKey: 'daily_checkin' | 'focus_sprint') => {
      if (firebaseUser && user) {
        const reward = await fsTriggerQuest(
          firebaseUser.uid,
          questKey,
          user,
          quests,
          completedFilesCount
        );
        triggerReward(
          reward,
          questKey === 'daily_checkin' ? 'Bonus Kehadiran Diklaim!' : 'Sesi Fokus Tuntas!'
        );
        return;
      }

      const res = await apiRequest<{ user: UserProfile; reward: RewardEvent }>('/api/quests/trigger', {
        method: 'POST',
        body: JSON.stringify({ questKey }),
      });
      setUser(res.user);
      triggerReward(
        res.reward,
        questKey === 'daily_checkin' ? 'Bonus Kehadiran Diklaim!' : 'Sesi Fokus Tuntas!'
      );
      await loadLocalBackend();
    },
    [firebaseUser, user, quests, completedFilesCount, triggerReward, loadLocalBackend]
  );

  const buyShopItem = useCallback(
    async (item: ShopItemData) => {
      if (firebaseUser && user) {
        const catalogItem = SHOP_CATALOG.find((c) => c.id === item.id);
        if (!catalogItem) throw new Error('Item tidak ditemukan.');
        const reward = await fsBuyShopItem(
          firebaseUser.uid,
          catalogItem,
          user,
          quests,
          completedFilesCount
        );
        if (reward) triggerReward(reward, `Berhasil membeli ${item.name}!`);
        else showToast(`Berhasil membeli ${item.name}!`, 'Langsung terpasang pada Frogy', 'pink');
        return;
      }

      const res = await apiRequest<{ user: UserProfile; reward?: RewardEvent | null }>(
        '/api/shop/buy',
        {
          method: 'POST',
          body: JSON.stringify({ itemId: item.id }),
        }
      );
      setUser(res.user);
      if (res.reward) triggerReward(res.reward, `Berhasil membeli ${item.name}!`);
      else showToast(`Berhasil membeli ${item.name}!`, 'Langsung terpasang pada Frogy', 'pink');
      await loadLocalBackend();
    },
    [firebaseUser, user, quests, completedFilesCount, triggerReward, showToast, loadLocalBackend]
  );

  const equipShopItem = useCallback(
    async (item: ShopItemData | null, unequipCategory: ShopCategory | null = null) => {
      if (firebaseUser && user) {
        const reward = await fsEquipShopItem(
          firebaseUser.uid,
          item,
          unequipCategory,
          user,
          quests,
          completedFilesCount
        );
        if (reward) triggerReward(reward, `${item?.name} dipasang!`);
        else if (item) {
          showToast(
            item.equipped ? `${item.name} dilepas` : `${item.name} dipasang!`,
            undefined,
            'sage'
          );
        }
        return;
      }

      const res = await apiRequest<{ user: UserProfile; reward?: RewardEvent | null }>(
        '/api/shop/equip',
        {
          method: 'POST',
          body: JSON.stringify(
            unequipCategory ? { unequipCategory } : { itemId: item?.id }
          ),
        }
      );
      setUser(res.user);
      if (res.reward) triggerReward(res.reward, `${item?.name} dipasang!`);
      else if (item) {
        showToast(
          item.equipped ? `${item.name} dilepas` : `${item.name} dipasang!`,
          undefined,
          'sage'
        );
      }
      await loadLocalBackend();
    },
    [firebaseUser, user, quests, completedFilesCount, triggerReward, showToast, loadLocalBackend]
  );

  return (
    <AppContext.Provider
      value={{
        user,
        quests,
        folders,
        files,
        shopItems,
        leaderboard,
        loadingUser,
        authReady,
        isFirebaseMode,
        firebaseUser,
        theme,
        toggleTheme,
        refreshAll,
        setUser,
        syncTick,
        triggerReward,
        showToast,
        toast,
        dismissToast,
        authModalOpen,
        setAuthModalOpen,
        uploadModalOpen,
        setUploadModalOpen,
        missionDrawerOpen,
        setMissionDrawerOpen,
        signInWithGoogle,
        signOutFirebase,
        logoutToDemo,
        createFolder,
        deleteFolder,
        uploadStudyFile,
        createQuickNote,
        moveFileFolder,
        toggleFileComplete,
        saveFileNotes,
        deleteStudyFile,
        triggerMission,
        buyShopItem,
        equipShopItem,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used within AppProvider');
  return ctx;
}
