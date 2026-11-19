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
  calcLevel,
  ensureUserSeededInFirestore,
  fsAwardArenaReward,
  fsBuyShopItem,
  fsCheerTownBuddy,
  fsCreateFileRecord,
  fsCreateFolder,
  fsDeleteFile,
  fsDeleteFolder,
  fsEquipShopItem,
  fsLeaveTownPresence,
  fsMoveFileFolder,
  fsSaveFileNotes,
  fsTriggerQuest,
  fsUpdateFileStatus,
  fsUpsertTownPresence,
  getTodayStr,
  hydrateFoldersWithCounts,
  makeFsId,
  mapTownPresenceDoc,
  mapUserDoc,
  sortLeaderboardEntries,
  tsToIso,
} from '../lib/firestoreStore';
import {
  deleteFileBlobFromIdb,
  inferMimeFromFileType,
  saveFileBlobToFirestore,
  saveFileBlobToIdb,
} from '../lib/fileBlobStore';
import { extractTextFromBuffer } from '../lib/studyTextExtractor';
import { getStaticPreviewData } from '../lib/demoFallback';
import { SHOP_CATALOG } from '../lib/shopCatalog';
import {
  DailyQuestItem,
  FileStatus,
  FolderItem,
  FrogyMood,
  LeaderboardEntry,
  RewardEvent,
  ShopCategory,
  ShopItemData,
  StudyFile,
  TownPresenceEntry,
  TownZoneId,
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
  townPresence: TownPresenceEntry[];
  loadingUser: boolean;
  authReady: boolean;
  isFirebaseMode: boolean;
  localBackendAvailable: boolean;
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
  updateTownPresence: (input: {
    zoneId: TownZoneId;
    seatIndex: number;
    statusText: string;
    activeFileId?: string | null;
    activeFileTitle?: string | null;
    focusMinutes: number;
    focusEndsAt?: string | null;
    isFocusing: boolean;
    mood: FrogyMood;
  }) => Promise<void>;
  leaveTownPresence: () => Promise<void>;
  cheerTownBuddy: (targetUid: string) => Promise<void>;
  awardArenaReward: (xpGained: number, coinsGained: number, customTitle: string) => Promise<void>;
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
  const [townPresence, setTownPresence] = useState<TownPresenceEntry[]>([]);

  const [loadingUser, setLoadingUser] = useState(true);
  const [localBackendAvailable, setLocalBackendAvailable] = useState(false);
  const [syncTick, setSyncTick] = useState(0);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [uploadModalOpen, setUploadModalOpen] = useState(false);
  const [missionDrawerOpen, setMissionDrawerOpen] = useState(false);

  const isFirebaseMode = Boolean(firebaseUser);

  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    try {
      const saved = localStorage.getItem('frogystudy_theme_v2');
      if (saved === 'dark' || saved === 'light') return saved;
    } catch {
      // ignore
    }
    return 'dark';
  });

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') root.classList.add('dark');
    else root.classList.remove('dark');
    try {
      localStorage.setItem('frogystudy_theme_v2', theme);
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
      if (!meRes?.user) throw new Error('BACKEND_UNAVAILABLE');
      setLocalBackendAvailable(true);
      setUser(meRes.user);
      setQuests(questRes.quests);
      setRawFolders(folderRes.folders);
      setRawFiles(fileRes.files);
      setRawShopItems(shopRes.items);
      setLeaderboard(lbRes.entries);
      try {
        const lobbyRes = await apiRequest<{ entries: TownPresenceEntry[] }>('/api/lobby/presence');
        setTownPresence(lobbyRes.entries || []);
      } catch {
        // ignore
      }
    } catch {
      // Static / serverless deployment (e.g. Vercel): hydrate instant preview state cleanly
      setLocalBackendAvailable(false);
      const preview = getStaticPreviewData();
      setUser((prev) => prev || preview.user);
      setQuests((prev) => (prev.length > 0 ? prev : preview.quests));
      setRawFolders((prev) => (prev.length > 0 ? prev : preview.folders));
      setRawFiles((prev) => (prev.length > 0 ? prev : preview.files));
      setRawShopItems((prev) => (prev.length > 0 ? prev : preview.shopItems));
      setLeaderboard((prev) => (prev.length > 0 ? prev : preview.leaderboard));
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
      query(collection(db, `users/${uid}/folders`), where('userId', '==', uid)),
      (snap) => {
        setRawFolders(snap.docs.map((d) => d.data()));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `users/${uid}/folders`)
    );

    const unsubFiles = onSnapshot(
      query(collection(db, `users/${uid}/files`), where('userId', '==', uid)),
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

    const questsQ = query(collection(db, `users/${uid}/dailyQuests`), where('userId', '==', uid));
    const unsubQuests = onSnapshot(
      questsQ,
      (snap) => {
        const list: DailyQuestItem[] = snap.docs
          .map((d) => d.data() as DailyQuestItem)
          .filter((q) => q.date === today);
        setQuests(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `users/${uid}/dailyQuests`)
    );

    const unsubInventory = onSnapshot(
      query(collection(db, `users/${uid}/inventory`), where('userId', '==', uid)),
      (snap) => {
        setOwnedIds(new Set(snap.docs.map((d) => d.data().shopItemId as string)));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `users/${uid}/inventory`)
    );

    const unsubLeaderboard = onSnapshot(
      query(collection(db, 'leaderboard'), where('xp', '>=', 0)),
      (snap) => {
        setLeaderboard(sortLeaderboardEntries(snap.docs.map((d) => d.data()), uid));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'leaderboard')
    );

    const unsubTownPresence = onSnapshot(
      query(collection(db, 'townPresence'), where('seatIndex', '>=', 0)),
      (snap) => {
        const list = snap.docs.map((d) => mapTownPresenceDoc(d.data(), uid));
        list.sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
        setTownPresence(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'townPresence')
    );

    return () => {
      unsubUser();
      unsubFolders();
      unsubFiles();
      unsubQuests();
      unsubInventory();
      unsubLeaderboard();
      unsubTownPresence();
    };
  }, [authReady, firebaseUser, loadLocalBackend]);

  // Local SSE listener only when an actual Express backend is running
  useEffect(() => {
    if (firebaseUser || !localBackendAvailable) return;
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
  }, [firebaseUser, localBackendAvailable, loadLocalBackend]);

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
      if (err?.code === 'auth/unauthorized-domain') {
        const host = window.location.hostname;
        showToast(
          `Domain ${host} belum diizinkan di Firebase Auth`,
          'Tambahkan domain ini di Firebase Console → Authentication → Settings → Authorized domains',
          'error'
        );
        return;
      }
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

      if (!localBackendAvailable && user) {
        const fid = makeFsId('folder');
        setRawFolders((prev) => [
          ...prev,
          {
            id: fid,
            name,
            color,
            userId: user.id,
            createdAt: new Date().toISOString(),
            fileCount: 0,
            completedCount: 0,
          },
        ]);
        showToast('Folder dibuat (Mode Pratinjau)', 'Masuk Google untuk simpan ke Cloud Firestore', 'sage');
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
    [firebaseUser, user, quests, completedFilesCount, localBackendAvailable, triggerReward, showToast, loadLocalBackend]
  );

  const deleteFolder = useCallback(
    async (folder: FolderItem) => {
      if (firebaseUser) {
        await fsDeleteFolder(firebaseUser.uid, folder.id);
        showToast(`Folder "${folder.name}" dihapus`, undefined, 'sage');
        return;
      }
      if (!localBackendAvailable) {
        setRawFolders((prev) => prev.filter((f) => f.id !== folder.id));
        setRawFiles((prev) => prev.map((f) => (f.folderId === folder.id ? { ...f, folderId: null } : f)));
        showToast(`Folder "${folder.name}" dihapus`, undefined, 'sage');
        return;
      }
      await apiRequest(`/api/folders/${folder.id}`, { method: 'DELETE' });
      showToast(`Folder "${folder.name}" dihapus`, undefined, 'sage');
      await loadLocalBackend();
    },
    [firebaseUser, localBackendAvailable, showToast, loadLocalBackend]
  );

  const uploadStudyFile = useCallback(
    async (file: File, title?: string, folderId?: string | null): Promise<StudyFile | null> => {
      const ext = (file.name.split('.').pop() || '').toLowerCase();
      const inferredType =
        ext === 'pdf'
          ? 'PDF'
          : ext === 'doc' || ext === 'docx'
            ? 'DOCX'
            : ext === 'ppt' || ext === 'pptx'
              ? 'PPTX'
              : ['png', 'jpg', 'jpeg', 'webp', 'gif'].includes(ext)
                ? 'IMAGE'
                : ext === 'md'
                  ? 'MD'
                  : ext === 'txt'
                    ? 'TXT'
                    : (ext || 'FILE').toUpperCase();

      const fileBuffer = await file.arrayBuffer();
      const mimeType = file.type || inferMimeFromFileType(inferredType);

      const buildClientFallbackMeta = async () => {
        const finalTitle = title?.trim() || file.name.replace(/\.[^/.]+$/, '');
        let contentText = '';
        if (['md', 'txt', 'csv', 'json'].includes(ext)) {
          contentText = new TextDecoder('utf-8').decode(fileBuffer).slice(0, 48000);
        } else {
          try {
            const extracted = await extractTextFromBuffer(fileBuffer, inferredType);
            contentText = extracted.text.slice(0, 48000);
          } catch {
            contentText = '';
          }
        }
        return {
          fileUrl: '#firestore-study-item',
          fileType: inferredType,
          fileSize: file.size,
          contentText,
          originalName: finalTitle,
        };
      };

      if (firebaseUser && user) {
        let binRes: {
          fileUrl: string;
          fileType: string;
          fileSize: number;
          contentText: string;
          originalName: string;
        };

        if (localBackendAvailable) {
          try {
            const fd = new FormData();
            fd.append('file', file);
            binRes = await apiRequest('/api/files/upload-binary', {
              method: 'POST',
              body: fd,
            });
            if (!binRes.contentText?.trim()) {
              const extracted = await extractTextFromBuffer(fileBuffer, inferredType);
              binRes.contentText = extracted.text.slice(0, 48000);
            }
          } catch {
            binRes = await buildClientFallbackMeta();
          }
        } else {
          binRes = await buildClientFallbackMeta();
        }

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

        await saveFileBlobToIdb(fileId, fileBuffer, mimeType, file.name);
        if (!['md', 'txt'].includes(ext)) {
          try {
            await saveFileBlobToFirestore(firebaseUser.uid, fileId, fileBuffer, mimeType, file.name);
          } catch (err) {
            console.warn('File too large or failed Firestore blob sync, cached locally in IndexedDB:', err);
          }
        }

        if (reward) triggerReward(reward, 'Unggahan Berhasil & Misi Tuntas!');
        else showToast('Materi berhasil diunggah & siap dibuka', finalTitle, 'sage');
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

      if (!localBackendAvailable && user) {
        const meta = await buildClientFallbackMeta();
        const now = new Date().toISOString();
        const previewId = makeFsId('file');
        await saveFileBlobToIdb(previewId, fileBuffer, mimeType, file.name);
        const previewFile: StudyFile = {
          id: previewId,
          title: meta.originalName,
          fileUrl: meta.fileUrl,
          fileType: meta.fileType,
          fileSize: meta.fileSize,
          status: 'UNREAD',
          notes: '',
          contentText: meta.contentText,
          folderId: folderId || null,
          userId: user.id,
          createdAt: now,
          updatedAt: now,
        };
        setRawFiles((prev) => [previewFile, ...prev]);
        showToast('Materi siap dibuka (Pratinjau)', 'Masuk Google untuk sinkron antar perangkat via Firebase', 'sage');
        return previewFile;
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
      await saveFileBlobToIdb(res.file.id, fileBuffer, mimeType, file.name);
      setUser(res.user);
      if (res.reward) triggerReward(res.reward, 'Unggahan Berhasil & Misi Tuntas!');
      else showToast('Materi berhasil diunggah', res.file.title, 'sage');
      await loadLocalBackend();
      return res.file;
    },
    [firebaseUser, user, quests, completedFilesCount, localBackendAvailable, triggerReward, showToast, loadLocalBackend]
  );

  const createQuickNote = useCallback(
    async (title: string, content: string, folderId?: string | null): Promise<StudyFile | null> => {
      const bodyText = content.trim() || `# ${title.trim()}\n\n## Poin Penting\n- `;
      if (firebaseUser && user) {
        const { fileId, reward } = await fsCreateFileRecord(
          firebaseUser.uid,
          {
            title,
            fileUrl: '#note-markdown',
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
          fileUrl: '#note-markdown',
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

      if (!localBackendAvailable && user) {
        const now = new Date().toISOString();
        const previewNote: StudyFile = {
          id: makeFsId('note'),
          title,
          fileUrl: '#firestore-study-item',
          fileType: 'MD',
          fileSize: new Blob([bodyText]).size,
          status: 'IN_PROGRESS',
          notes: bodyText,
          contentText: bodyText,
          folderId: folderId || null,
          userId: user.id,
          createdAt: now,
          updatedAt: now,
        };
        setRawFiles((prev) => [previewNote, ...prev]);
        showToast('Catatan dibuat (Pratinjau)', 'Masuk Google untuk menyimpan ke Firebase', 'sage');
        return previewNote;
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
    [firebaseUser, user, quests, completedFilesCount, localBackendAvailable, triggerReward, showToast, loadLocalBackend]
  );

  const moveFileFolder = useCallback(
    async (fileId: string, folderId: string | null) => {
      if (firebaseUser) {
        await fsMoveFileFolder(firebaseUser.uid, fileId, folderId);
        showToast('File dipindahkan ke folder baru', undefined, 'sage');
        return;
      }
      if (!localBackendAvailable) {
        setRawFiles((prev) => prev.map((f) => (f.id === fileId ? { ...f, folderId } : f)));
        showToast('File dipindahkan (Pratinjau)', undefined, 'sage');
        return;
      }
      await apiRequest(`/api/files/${fileId}/folder`, {
        method: 'PATCH',
        body: JSON.stringify({ folderId }),
      });
      showToast('File dipindahkan ke folder baru', undefined, 'sage');
      await loadLocalBackend();
    },
    [firebaseUser, localBackendAvailable, showToast, loadLocalBackend]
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

      if (!localBackendAvailable && user) {
        setRawFiles((prev) =>
          prev.map((f) => (f.id === file.id ? { ...f, status: nextStatus } : f))
        );
        if (nextStatus === 'COMPLETED' && file.status !== 'COMPLETED') {
          const newXp = user.xp + 50;
          const newCoins = user.coins + 20;
          setUser({ ...user, xp: newXp, coins: newCoins, ...calcLevel(newXp) });
          triggerReward(
            {
              xpGained: 50,
              coinsGained: 20,
              streakUpdated: false,
              newStreak: user.streakCount,
              leveledUp: calcLevel(newXp).level > user.level,
              newLevel: calcLevel(newXp).level,
              completedQuests: [],
            },
            `"${file.title}" Selesai (Pratinjau)!`
          );
        } else {
          showToast('Status materi diperbarui', `${file.title} → Sedang diproses`, 'sage');
        }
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
    [firebaseUser, user, quests, completedFilesCount, localBackendAvailable, triggerReward, showToast, loadLocalBackend]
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

      if (!localBackendAvailable) {
        const nextStatus: FileStatus =
          file.status === 'UNREAD' && notes.trim().length > 0 ? 'IN_PROGRESS' : file.status;
        setRawFiles((prev) =>
          prev.map((f) =>
            f.id === file.id
              ? {
                  ...f,
                  notes,
                  contentText: f.fileType === 'MD' ? notes : f.contentText,
                  status: nextStatus,
                }
              : f
          )
        );
        return { status: nextStatus };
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
    [firebaseUser, user, quests, completedFilesCount, localBackendAvailable, triggerReward]
  );

  const deleteStudyFile = useCallback(
    async (file: StudyFile) => {
      await deleteFileBlobFromIdb(file.id);
      if (firebaseUser) {
        await fsDeleteFile(firebaseUser.uid, file.id);
        showToast(`"${file.title}" dihapus dari Drive`, undefined, 'sage');
        return;
      }
      if (!localBackendAvailable) {
        setRawFiles((prev) => prev.filter((f) => f.id !== file.id));
        showToast(`"${file.title}" dihapus dari pratinjau`, undefined, 'sage');
        return;
      }
      await apiRequest(`/api/files/${file.id}`, { method: 'DELETE' });
      showToast(`"${file.title}" dihapus dari Drive`, undefined, 'sage');
      await loadLocalBackend();
    },
    [firebaseUser, localBackendAvailable, showToast, loadLocalBackend]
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

      if (!localBackendAvailable && user) {
        const target = quests.find((q) => q.questKey === questKey);
        if (!target || target.isCompleted) {
          throw new Error('Misi ini sudah dituntaskan hari ini.');
        }
        const newXp = user.xp + target.xpReward;
        const newCoins = user.coins + target.coinReward;
        setUser({ ...user, xp: newXp, coins: newCoins, ...calcLevel(newXp) });
        setQuests((prev) =>
          prev.map((q) =>
            q.questKey === questKey ? { ...q, currentCount: q.targetCount, isCompleted: true } : q
          )
        );
        triggerReward(
          {
            xpGained: target.xpReward,
            coinsGained: target.coinReward,
            streakUpdated: false,
            newStreak: user.streakCount,
            leveledUp: calcLevel(newXp).level > user.level,
            newLevel: calcLevel(newXp).level,
            completedQuests: [{ title: target.title, xpReward: target.xpReward, coinReward: target.coinReward }],
          },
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
    [firebaseUser, user, quests, completedFilesCount, localBackendAvailable, triggerReward, loadLocalBackend]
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

      if (!localBackendAvailable && user) {
        if (user.coins < item.price) {
          throw new Error(`Koin belum cukup. Butuh ${item.price - user.coins} koin lagi.`);
        }
        const slotField =
          item.category === 'Hat'
            ? 'equippedHat'
            : item.category === 'Glasses'
              ? 'equippedGlasses'
              : item.category === 'Mascot'
                ? 'equippedMascot'
                : 'equippedBackground';
        setUser({ ...user, coins: user.coins - item.price, [slotField]: item.slug });
        setRawShopItems((prev) =>
          prev.map((s) =>
            s.id === item.id
              ? { ...s, owned: true, equipped: true }
              : s.category === item.category
                ? { ...s, equipped: false }
                : s
          )
        );
        showToast(`Berhasil membeli ${item.name} (Pratinjau)!`, 'Masuk Google untuk simpan ke Firebase', 'pink');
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
      else showToast(`Berhasil membeli ${item.name}!`, 'Langsung terpasang pada maskotmu', 'pink');
      await loadLocalBackend();
    },
    [firebaseUser, user, quests, completedFilesCount, localBackendAvailable, triggerReward, showToast, loadLocalBackend]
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

      if (!localBackendAvailable && user) {
        const category = unequipCategory || item?.category;
        if (!category) return;
        const slotField =
          category === 'Hat'
            ? 'equippedHat'
            : category === 'Glasses'
              ? 'equippedGlasses'
              : category === 'Mascot'
                ? 'equippedMascot'
                : 'equippedBackground';
        const nextSlug = unequipCategory
          ? category === 'Mascot'
            ? 'frogy'
            : null
          : item?.slug || null;
        setUser({ ...user, [slotField]: nextSlug });
        setRawShopItems((prev) =>
          prev.map((s) =>
            s.category === category
              ? { ...s, equipped: (!unequipCategory && s.id === item?.id) || (Boolean(unequipCategory) && category === 'Mascot' && s.slug === 'frogy') }
              : s
          )
        );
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
    [firebaseUser, user, quests, completedFilesCount, localBackendAvailable, triggerReward, showToast, loadLocalBackend]
  );

  const updateTownPresence = useCallback(
    async (input: {
      zoneId: TownZoneId;
      seatIndex: number;
      statusText: string;
      activeFileId?: string | null;
      activeFileTitle?: string | null;
      focusMinutes: number;
      focusEndsAt?: string | null;
      isFocusing: boolean;
      mood: FrogyMood;
    }) => {
      if (firebaseUser && user) {
        await fsUpsertTownPresence(firebaseUser.uid, user, input);
        return;
      }

      if (!localBackendAvailable && user) {
        setTownPresence((prev) => {
          const existing = prev.find((p) => p.id === user.id);
          const nextEntry: TownPresenceEntry = {
            id: user.id,
            name: user.name,
            zoneId: input.zoneId,
            seatIndex: input.seatIndex,
            statusText: input.statusText,
            activeFileId: input.activeFileId ?? null,
            activeFileTitle: input.activeFileTitle ?? null,
            focusMinutes: input.focusMinutes,
            focusEndsAt: input.focusEndsAt ?? null,
            isFocusing: input.isFocusing,
            mood: input.mood,
            equippedHat: user.equippedHat,
            equippedGlasses: user.equippedGlasses,
            equippedBackground: user.equippedBackground,
            equippedMascot: user.equippedMascot ?? 'frogy',
            cheerCount: existing?.cheerCount ?? 0,
            updatedAt: new Date().toISOString(),
            isCurrentUser: true,
          };
          return [nextEntry, ...prev.filter((p) => p.id !== user.id)];
        });
        return;
      }

      const res = await apiRequest<{ entry: TownPresenceEntry }>('/api/lobby/presence', {
        method: 'POST',
        body: JSON.stringify(input),
      });
      setTownPresence((prev) => [res.entry, ...prev.filter((p) => p.id !== res.entry.id)]);
    },
    [firebaseUser, user, localBackendAvailable]
  );

  const leaveTownPresence = useCallback(async () => {
    if (firebaseUser) {
      await fsLeaveTownPresence(firebaseUser.uid);
      return;
    }
    if (!localBackendAvailable && user) {
      setTownPresence((prev) => prev.filter((p) => p.id !== user.id));
      return;
    }
    await apiRequest('/api/lobby/presence', { method: 'DELETE' });
    if (user) {
      setTownPresence((prev) => prev.filter((p) => p.id !== user.id));
    }
  }, [firebaseUser, localBackendAvailable, user]);

  const cheerTownBuddy = useCallback(
    async (targetUid: string) => {
      if (firebaseUser) {
        if (targetUid === firebaseUser.uid) return;
        await fsCheerTownBuddy(targetUid);
        showToast('Semangat terkirim!', 'Frogy temanmu menerima dukunganmu', 'pink');
        return;
      }
      if (!localBackendAvailable) {
        setTownPresence((prev) =>
          prev.map((p) => (p.id === targetUid ? { ...p, cheerCount: p.cheerCount + 1 } : p))
        );
        return;
      }
      await apiRequest(`/api/lobby/presence/${targetUid}/cheer`, { method: 'POST' });
      showToast('Semangat terkirim!', undefined, 'pink');
      await loadLocalBackend();
    },
    [firebaseUser, localBackendAvailable, showToast, loadLocalBackend]
  );

  const awardArenaReward = useCallback(
    async (xpGained: number, coinsGained: number, customTitle: string) => {
      const safeXp = Math.max(0, Math.min(250, Math.round(xpGained)));
      const safeCoins = Math.max(0, Math.min(150, Math.round(coinsGained)));
      if (safeXp === 0 && safeCoins === 0) return;

      if (firebaseUser && user) {
        const reward = await fsAwardArenaReward(
          firebaseUser.uid,
          safeXp,
          safeCoins,
          user,
          completedFilesCount
        );
        triggerReward(reward, customTitle);
        return;
      }

      if (!localBackendAvailable && user) {
        const newXp = user.xp + safeXp;
        const newCoins = user.coins + safeCoins;
        const afterLvl = calcLevel(newXp).level;
        setUser({ ...user, xp: newXp, coins: newCoins, ...calcLevel(newXp) });
        triggerReward(
          {
            xpGained: safeXp,
            coinsGained: safeCoins,
            streakUpdated: false,
            newStreak: user.streakCount,
            leveledUp: afterLvl > user.level,
            newLevel: afterLvl,
            completedQuests: [],
          },
          customTitle
        );
        return;
      }

      const res = await apiRequest<{ user: UserProfile; reward: RewardEvent }>('/api/arena/reward', {
        method: 'POST',
        body: JSON.stringify({ xpGained: safeXp, coinsGained: safeCoins }),
      });
      setUser(res.user);
      triggerReward(res.reward, customTitle);
      await loadLocalBackend();
    },
    [firebaseUser, user, completedFilesCount, localBackendAvailable, triggerReward, loadLocalBackend]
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
        townPresence,
        loadingUser,
        authReady,
        isFirebaseMode,
        localBackendAvailable,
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
        updateTownPresence,
        leaveTownPresence,
        cheerTownBuddy,
        awardArenaReward,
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
