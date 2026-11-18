import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import { apiRequest } from './api';
import { db, handleFirestoreError, OperationType } from './firebase';
import {
  getMaterialEditCacheFromIdb,
  getWorkspaceCacheFromIdb,
  saveMaterialEditCacheToIdb,
  saveWorkspaceCacheToIdb,
} from './fileBlobStore';
import {
  EditablePptxSlide,
  InkStroke,
  MaterialEditDoc,
  PaperStyle,
  PdfTextBox,
  WorkspacePage,
} from '../types';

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

function sanitizePptxSlidesForFirestore(slides: EditablePptxSlide[]) {
  return slides.slice(0, 120).map((s, idx) => ({
    slideNumber: Number(s.slideNumber) || idx + 1,
    title: String(s.title || '').slice(0, 500),
    paragraphs: Array.isArray(s.paragraphs)
      ? s.paragraphs.slice(0, 60).map((p) => String(p).slice(0, 2000))
      : [],
    notes: String(s.notes || '').slice(0, 4000),
    images: [], // Never store transient blob: object URLs in Firestore
  }));
}

function sanitizePdfTextBoxesForFirestore(boxes: PdfTextBox[]) {
  return boxes.slice(0, 400).map((b) => ({
    id: String(b.id).slice(0, 64),
    pageNumber: Number(b.pageNumber) || 1,
    afterPdfPage: Number(b.afterPdfPage) || 0,
    x: Math.round((Number(b.x) || 0.1) * 10000) / 10000,
    y: Math.round((Number(b.y) || 0.1) * 10000) / 10000,
    width: Math.round((Number(b.width) || 0.35) * 10000) / 10000,
    text: String(b.text || '').slice(0, 4000),
    color: String(b.color || '#1F1D1A').slice(0, 24),
    fontSize: Math.max(10, Math.min(48, Number(b.fontSize) || 14)),
  }));
}

export async function loadMaterialEdit(
  fileId: string,
  uid?: string | null,
  localBackendAvailable?: boolean
): Promise<MaterialEditDoc | null> {
  if (uid) {
    try {
      const snap = await getDoc(doc(db, `users/${uid}/files/${fileId}/edits`, 'current'));
      if (snap.exists()) {
        const d = snap.data();
        const loaded: MaterialEditDoc = {
          id: 'current',
          fileId: d.fileId,
          userId: d.userId,
          kind: d.kind || 'text',
          docxHtml: d.docxHtml || '',
          pptxSlides: Array.isArray(d.pptxSlides) ? (d.pptxSlides as EditablePptxSlide[]) : [],
          pdfTextBoxes: Array.isArray(d.pdfTextBoxes) ? (d.pdfTextBoxes as PdfTextBox[]) : [],
          plainText: d.plainText || '',
        };
        await saveMaterialEditCacheToIdb(fileId, loaded);
        return loaded;
      }
    } catch {
      // fall back to IDB
    }
  }

  if (!uid && localBackendAvailable) {
    try {
      const res = await apiRequest<{ materialEdit: MaterialEditDoc | null }>(
        `/api/files/${fileId}/workspace`
      );
      if (res.materialEdit && res.materialEdit.kind) {
        await saveMaterialEditCacheToIdb(fileId, res.materialEdit);
        return res.materialEdit;
      }
    } catch {
      // ignore
    }
  }

  return getMaterialEditCacheFromIdb<MaterialEditDoc>(fileId);
}

export async function saveMaterialEdit(
  fileId: string,
  edit: Omit<MaterialEditDoc, 'id' | 'fileId' | 'userId'>,
  uid?: string | null,
  localBackendAvailable?: boolean
): Promise<void> {
  const fullDoc: MaterialEditDoc = {
    id: 'current',
    fileId,
    userId: uid || 'local_user',
    kind: edit.kind,
    docxHtml: (edit.docxHtml || '').slice(0, 295000),
    pptxSlides: sanitizePptxSlidesForFirestore(edit.pptxSlides || []),
    pdfTextBoxes: sanitizePdfTextBoxesForFirestore(edit.pdfTextBoxes || []),
    plainText: (edit.plainText || '').slice(0, 95000),
  };

  await saveMaterialEditCacheToIdb(fileId, fullDoc);

  if (uid) {
    const path = `users/${uid}/files/${fileId}/edits/current`;
    try {
      await setDoc(doc(db, `users/${uid}/files/${fileId}/edits`, 'current'), {
        ...fullDoc,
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
        body: JSON.stringify({ materialEdit: fullDoc }),
      });
    } catch {
      // IDB cache already saved
    }
  }
}
