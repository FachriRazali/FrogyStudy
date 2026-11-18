import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import { apiRequest } from './api';
import { db, handleFirestoreError, OperationType } from './firebase';
import {
  getWorkspaceCacheFromIdb,
  saveWorkspaceCacheToIdb,
} from './fileBlobStore';
import { InkStroke, PaperStyle, WorkspacePage } from '../types';

export function makeWorkspacePageId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function createDefaultNotePage(fileId: string, userId: string): WorkspacePage {
  return {
    id: `note_page_${fileId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 40)}_0`,
    fileId,
    userId,
    target: 'note',
    orderIndex: 0,
    afterPdfPage: 0,
    pdfPageNumber: 0,
    paperStyle: 'lined',
    strokes: [],
  };
}

function normalizeStrokesForFirestore(strokes: InkStroke[]) {
  return strokes.slice(0, 2400).map((s) => ({
    id: String(s.id).slice(0, 64),
    tool: s.tool === 'highlighter' ? 'highlighter' : 'pen',
    color: String(s.color || '#1F1D1A').slice(0, 24),
    width: Number(s.width) || 2,
    opacity: Number(s.opacity) || 1,
    points: (s.points || []).slice(0, 1200).map((pt) => ({
      x: Math.round((Number(pt.x) || 0) * 10000) / 10000,
      y: Math.round((Number(pt.y) || 0) * 10000) / 10000,
      p: pt.p !== undefined ? Math.round(Number(pt.p) * 1000) / 1000 : 0.5,
    })),
  }));
}

export async function loadWorkspacePages(
  fileId: string,
  uid?: string | null,
  localBackendAvailable?: boolean
): Promise<WorkspacePage[]> {
  // Try Cloud Firestore first when authenticated
  if (uid) {
    const path = `users/${uid}/files/${fileId}/pages`;
    try {
      const snap = await getDocs(query(collection(db, path), where('userId', '==', uid)));
      const pages: WorkspacePage[] = snap.docs
        .map((d) => {
          const data = d.data();
          return {
            id: data.id,
            fileId: data.fileId,
            userId: data.userId,
            target: (data.target === 'material' ? 'material' : 'note') as 'note' | 'material',
            orderIndex: Number(data.orderIndex) || 0,
            afterPdfPage: Number(data.afterPdfPage) || 0,
            pdfPageNumber: Number(data.pdfPageNumber) || 0,
            paperStyle: (data.paperStyle || 'blank') as PaperStyle,
            strokes: Array.isArray(data.strokes) ? (data.strokes as InkStroke[]) : [],
          };
        })
        .sort((a, b) => a.orderIndex - b.orderIndex);

      if (pages.length > 0) {
        await saveWorkspaceCacheToIdb(fileId, pages);
        return pages;
      }
    } catch {
      // Fall back to IDB cache if offline
    }
  }

  // Try Local Express SQLite backend if available
  if (!uid && localBackendAvailable) {
    try {
      const res = await apiRequest<{ pages: WorkspacePage[] }>(`/api/files/${fileId}/workspace`);
      if (Array.isArray(res.pages) && res.pages.length > 0) {
        await saveWorkspaceCacheToIdb(fileId, res.pages);
        return res.pages;
      }
    } catch {
      // ignore and fall back to IDB
    }
  }

  // Fall back to IndexedDB cache
  const cached = await getWorkspaceCacheFromIdb<WorkspacePage>(fileId);
  if (cached && cached.length > 0) {
    return cached;
  }

  return [createDefaultNotePage(fileId, uid || 'local_user')];
}

export async function saveWorkspacePage(
  fileId: string,
  page: WorkspacePage,
  allPages: WorkspacePage[],
  uid?: string | null,
  localBackendAvailable?: boolean
): Promise<void> {
  await saveWorkspaceCacheToIdb(fileId, allPages);

  if (uid) {
    const path = `users/${uid}/files/${fileId}/pages/${page.id}`;
    try {
      const safePageId = page.id.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
      await setDoc(doc(db, `users/${uid}/files/${fileId}/pages`, safePageId), {
        id: safePageId,
        fileId,
        userId: uid,
        target: page.target,
        orderIndex: Math.max(0, Math.min(500, Math.round(page.orderIndex))),
        afterPdfPage: Math.max(0, Math.min(500, Math.round(page.afterPdfPage))),
        pdfPageNumber: Math.max(0, Math.min(500, Math.round(page.pdfPageNumber))),
        paperStyle: page.paperStyle,
        strokes: normalizeStrokesForFirestore(page.strokes),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, path);
    }
    return;
  }

  if (localBackendAvailable) {
    try {
      await apiRequest(`/api/files/${fileId}/workspace`, {
        method: 'PUT',
        body: JSON.stringify({ pages: allPages }),
      });
    } catch {
      // IDB cache already updated
    }
  }
}

export async function deleteWorkspacePage(
  fileId: string,
  pageId: string,
  remainingPages: WorkspacePage[],
  uid?: string | null,
  localBackendAvailable?: boolean
): Promise<void> {
  await saveWorkspaceCacheToIdb(fileId, remainingPages);

  if (uid) {
    const path = `users/${uid}/files/${fileId}/pages/${pageId}`;
    try {
      await deleteDoc(doc(db, `users/${uid}/files/${fileId}/pages`, pageId));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, path);
    }
    return;
  }

  if (localBackendAvailable) {
    try {
      await apiRequest(`/api/files/${fileId}/workspace`, {
        method: 'PUT',
        body: JSON.stringify({ pages: remainingPages }),
      });
    } catch {
      // ignore
    }
  }
}
