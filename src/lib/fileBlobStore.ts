import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  query,
  serverTimestamp,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import { StudyFile } from '../types';
import { apiFetchBlob } from './api';
import { decryptJsonFromStorage, encryptJsonForStorage, isEncryptedEnvelope } from './clientCrypto';

const IDB_NAME = 'frogystudy_store_v1';
const IDB_VERSION = 1;
const BLOB_STORE = 'file_blobs';
const WORKSPACE_STORE = 'file_workspaces';
const CHUNK_CHAR_LIMIT = 450_000;
const MAX_CHUNKS = 30; // ~10 MB raw binary safely inside Firestore rules & payload limits

export interface StoredFileBinary {
  buffer: ArrayBuffer;
  mimeType: string;
  fileName: string;
}

function openIdb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB tidak tersedia'));
      return;
    }
    const req = indexedDB.open(IDB_NAME, IDB_VERSION);
    req.onupgradeneeded = () => {
      const dbInst = req.result;
      if (!dbInst.objectStoreNames.contains(BLOB_STORE)) {
        dbInst.createObjectStore(BLOB_STORE, { keyPath: 'fileId' });
      }
      if (!dbInst.objectStoreNames.contains(WORKSPACE_STORE)) {
        dbInst.createObjectStore(WORKSPACE_STORE, { keyPath: 'fileId' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Gagal membuka IndexedDB'));
  });
}

export async function saveFileBlobToIdb(
  fileId: string,
  buffer: ArrayBuffer,
  mimeType: string,
  fileName: string
): Promise<void> {
  try {
    const idb = await openIdb();
    await new Promise<void>((resolve, reject) => {
      const tx = idb.transaction(BLOB_STORE, 'readwrite');
      tx.objectStore(BLOB_STORE).put({
        fileId,
        buffer: buffer.slice(0),
        mimeType,
        fileName,
        updatedAt: Date.now(),
      });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Ignore IDB quota/private mode errors gracefully
  }
}

export async function getFileBlobFromIdb(fileId: string): Promise<StoredFileBinary | null> {
  try {
    const idb = await openIdb();
    return await new Promise<StoredFileBinary | null>((resolve) => {
      const tx = idb.transaction(BLOB_STORE, 'readonly');
      const req = tx.objectStore(BLOB_STORE).get(fileId);
      req.onsuccess = () => {
        const res = req.result;
        if (res && res.buffer) {
          resolve({
            buffer: res.buffer as ArrayBuffer,
            mimeType: res.mimeType || 'application/octet-stream',
            fileName: res.fileName || 'materi',
          });
        } else {
          resolve(null);
        }
      };
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

export async function deleteFileBlobFromIdb(fileId: string): Promise<void> {
  try {
    const idb = await openIdb();
    await new Promise<void>((resolve) => {
      const tx = idb.transaction([BLOB_STORE, WORKSPACE_STORE], 'readwrite');
      tx.objectStore(BLOB_STORE).delete(fileId);
      tx.objectStore(WORKSPACE_STORE).delete(fileId);
      tx.objectStore(WORKSPACE_STORE).delete(`${fileId}__edit`);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // ignore
  }
}

export async function saveWorkspaceCacheToIdb(fileId: string, pages: unknown[]): Promise<void> {
  try {
    const encryptedPages = await encryptJsonForStorage(pages, 'workspace_pages', fileId);
    const idb = await openIdb();
    await new Promise<void>((resolve) => {
      const tx = idb.transaction(WORKSPACE_STORE, 'readwrite');
      tx.objectStore(WORKSPACE_STORE).put({
        fileId,
        encryptedPages,
        updatedAt: Date.now(),
      });
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // ignore
  }
}

export async function getWorkspaceCacheFromIdb<T = unknown>(fileId: string): Promise<T[] | null> {
  try {
    const idb = await openIdb();
    const res = await new Promise<any>((resolve) => {
      const tx = idb.transaction(WORKSPACE_STORE, 'readonly');
      const req = tx.objectStore(WORKSPACE_STORE).get(fileId);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => resolve(null);
    });
    if (!res) return null;

    if (typeof res.encryptedPages === 'string' && isEncryptedEnvelope(res.encryptedPages)) {
      const { data } = await decryptJsonFromStorage<T[]>(
        res.encryptedPages,
        'workspace_pages',
        fileId
      );
      return Array.isArray(data) ? data : null;
    }

    if (Array.isArray(res.pages)) {
      // Automatically migrate legacy plaintext IndexedDB workspace pages to AES-256-GCM
      void saveWorkspaceCacheToIdb(fileId, res.pages);
      return res.pages as T[];
    }
    return null;
  } catch {
    return null;
  }
}

export async function saveMaterialEditCacheToIdb(fileId: string, edit: unknown): Promise<void> {
  try {
    const encryptedEdit = await encryptJsonForStorage(edit, 'workspace_edit', fileId);
    const idb = await openIdb();
    await new Promise<void>((resolve) => {
      const tx = idb.transaction(WORKSPACE_STORE, 'readwrite');
      tx.objectStore(WORKSPACE_STORE).put({
        fileId: `${fileId}__edit`,
        encryptedEdit,
        updatedAt: Date.now(),
      });
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // ignore
  }
}

export async function getMaterialEditCacheFromIdb<T = unknown>(fileId: string): Promise<T | null> {
  try {
    const idb = await openIdb();
    const res = await new Promise<any>((resolve) => {
      const tx = idb.transaction(WORKSPACE_STORE, 'readonly');
      const req = tx.objectStore(WORKSPACE_STORE).get(`${fileId}__edit`);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => resolve(null);
    });
    if (!res) return null;

    if (typeof res.encryptedEdit === 'string' && isEncryptedEnvelope(res.encryptedEdit)) {
      const { data } = await decryptJsonFromStorage<T>(
        res.encryptedEdit,
        'workspace_edit',
        fileId
      );
      return data ?? null;
    }

    if (res.edit) {
      // Automatically migrate legacy plaintext IndexedDB edit cache to AES-256-GCM
      void saveMaterialEditCacheToIdb(fileId, res.edit);
      return res.edit as T;
    }
    return null;
  } catch {
    return null;
  }
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const blockSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += blockSize) {
    const slice = bytes.subarray(i, i + blockSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

function base64ToArrayBuffer(base64: string): ArrayBuffer {
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

export async function saveFileBlobToFirestore(
  uid: string,
  fileId: string,
  buffer: ArrayBuffer,
  mimeType: string,
  fileName: string
): Promise<boolean> {
  const base64 = arrayBufferToBase64(buffer);
  const totalChunks = Math.ceil(base64.length / CHUNK_CHAR_LIMIT);
  if (totalChunks === 0 || totalChunks > MAX_CHUNKS) {
    return false;
  }

  const basePath = `users/${uid}/files/${fileId}/blobs`;
  try {
    const safeMime = (mimeType || 'application/octet-stream').slice(0, 120);
    const safeName = (fileName || 'materi').slice(0, 200);

    // Commit in batches of up to 4 chunks so writeBatch stays well within payload limits
    for (let start = 0; start < totalChunks; start += 4) {
      const batch = writeBatch(db);
      const end = Math.min(totalChunks, start + 4);
      for (let i = start; i < end; i++) {
        const chunkId = `chunk_${i}`;
        const chunkData = base64.slice(i * CHUNK_CHAR_LIMIT, (i + 1) * CHUNK_CHAR_LIMIT);
        batch.set(doc(db, basePath, chunkId), {
          id: chunkId,
          fileId,
          userId: uid,
          chunkIndex: i,
          totalChunks,
          mimeType: safeMime,
          fileName: safeName,
          dataBase64: chunkData,
          createdAt: serverTimestamp(),
        });
      }
      await batch.commit();
    }
    return true;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, basePath);
  }
}

export async function loadFileBlobFromFirestore(
  uid: string,
  fileId: string
): Promise<StoredFileBinary | null> {
  const basePath = `users/${uid}/files/${fileId}/blobs`;
  try {
    const snap = await getDocs(query(collection(db, basePath), where('userId', '==', uid)));
    if (snap.empty) return null;
    const chunks = snap.docs
      .map((d) => d.data())
      .sort((a, b) => (a.chunkIndex || 0) - (b.chunkIndex || 0));

    const first = chunks[0];
    const combinedBase64 = chunks.map((c) => c.dataBase64 || '').join('');
    if (!combinedBase64) return null;

    const buffer = base64ToArrayBuffer(combinedBase64);
    const result: StoredFileBinary = {
      buffer,
      mimeType: first.mimeType || 'application/octet-stream',
      fileName: first.fileName || 'materi',
    };
    await saveFileBlobToIdb(fileId, result.buffer, result.mimeType, result.fileName);
    return result;
  } catch {
    return null;
  }
}

export async function deleteFileSubcollectionsInFirestore(uid: string, fileId: string): Promise<void> {
  try {
    const blobSnap = await getDocs(
      query(collection(db, `users/${uid}/files/${fileId}/blobs`), where('userId', '==', uid))
    );
    const pageSnap = await getDocs(
      query(collection(db, `users/${uid}/files/${fileId}/pages`), where('userId', '==', uid))
    );
    const editSnap = await getDocs(
      query(collection(db, `users/${uid}/files/${fileId}/edits`), where('userId', '==', uid))
    );
    const allDocs = [...blobSnap.docs, ...pageSnap.docs, ...editSnap.docs];
    for (let i = 0; i < allDocs.length; i += 200) {
      const batch = writeBatch(db);
      for (const d of allDocs.slice(i, i + 200)) {
        batch.delete(d.ref);
      }
      await batch.commit();
    }
  } catch {
    // Fallback individual delete if needed
    try {
      const pageSnap = await getDocs(
        query(collection(db, `users/${uid}/files/${fileId}/pages`), where('userId', '==', uid))
      );
      await Promise.all(pageSnap.docs.map((d) => deleteDoc(d.ref)));
    } catch {
      // ignore
    }
  }
}

export function inferMimeFromFileType(fileType: string): string {
  switch (fileType.toUpperCase()) {
    case 'PDF':
      return 'application/pdf';
    case 'DOCX':
      return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
    case 'PPTX':
      return 'application/vnd.openxmlformats-officedocument.presentationml.presentation';
    case 'MD':
      return 'text/markdown;charset=utf-8';
    case 'TXT':
      return 'text/plain;charset=utf-8';
    case 'IMAGE':
      return 'image/png';
    default:
      return 'application/octet-stream';
  }
}

export function inferExtFromFileType(fileType: string): string {
  switch (fileType.toUpperCase()) {
    case 'PDF':
      return 'pdf';
    case 'DOCX':
      return 'docx';
    case 'PPTX':
      return 'pptx';
    case 'MD':
      return 'md';
    case 'TXT':
      return 'txt';
    case 'IMAGE':
      return 'png';
    default:
      return fileType.toLowerCase() || 'bin';
  }
}

export function makeSafeFilename(title: string, ext: string): string {
  const clean = title
    .trim()
    .replace(/[\\/:*?"<>|]+/g, '-')
    .replace(/\s+/g, ' ')
    .slice(0, 90);
  const base = clean || 'materi-frogystudy';
  const cleanExt = ext.replace(/^\./, '');
  if (base.toLowerCase().endsWith(`.${cleanExt.toLowerCase()}`)) {
    return base;
  }
  return `${base}.${cleanExt}`;
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}

/**
 * Loads binary bytes for a study file from IndexedDB -> Cloud Firestore -> static/server URL.
 * Rejects text/html responses (e.g. SPA Vercel rewrites) so index.html is NEVER mistaken for a file.
 */
export async function loadStudyFileBinary(
  file: StudyFile,
  uid?: string | null
): Promise<StoredFileBinary | null> {
  // 1. Check fast local IndexedDB cache first
  const cached = await getFileBlobFromIdb(file.id);
  if (cached && cached.buffer.byteLength > 0) {
    return cached;
  }

  // 2. Check Cloud Firestore chunks if authenticated
  if (uid) {
    const fsBlob = await loadFileBlobFromFirestore(uid, file.id);
    if (fsBlob && fsBlob.buffer.byteLength > 0) {
      return fsBlob;
    }
  }

  // 3. Try fetching valid remote/static URL (rejecting HTML SPA rewrites!)
  if (
    file.fileUrl &&
    !file.fileUrl.startsWith('#') &&
    (file.fileUrl.startsWith('/') || file.fileUrl.startsWith('http'))
  ) {
    try {
      let buffer: ArrayBuffer;
      let ct = '';

      if (file.fileUrl.startsWith('/api/')) {
        const fetched = await apiFetchBlob(file.fileUrl);
        ct = fetched.contentType.toLowerCase();
        buffer = await fetched.blob.arrayBuffer();
      } else {
        const res = await fetch(file.fileUrl);
        if (!res.ok) return null;
        ct = (res.headers.get('content-type') || '').toLowerCase();
        if (ct.includes('text/html')) return null;
        buffer = await res.arrayBuffer();
      }

      if (buffer.byteLength > 0) {
        // Double check magic bytes aren't <!doctype html
        const head = new TextDecoder().decode(buffer.slice(0, 64)).trim().toLowerCase();
        if (!head.startsWith('<!doctype html') && !head.startsWith('<html')) {
          const mimeType = ct || inferMimeFromFileType(file.fileType);
          const fileName = makeSafeFilename(file.title, inferExtFromFileType(file.fileType));
          await saveFileBlobToIdb(file.id, buffer, mimeType, fileName);
          return { buffer, mimeType, fileName };
        }
      }
    } catch {
      // ignore network fetch failures
    }
  }

  return null;
}

/**
 * Downloads the real study file or Markdown note—guaranteed to never save index.html.
 */
export async function downloadStudyFile(
  file: StudyFile,
  notesOverride?: string,
  uid?: string | null
): Promise<{ mode: 'binary' | 'markdown' | 'fallback_markdown'; filename: string }> {
  if (file.fileType === 'MD' || file.fileType === 'TXT') {
    const text =
      notesOverride !== undefined
        ? notesOverride
        : file.notes || file.contentText || `# ${file.title}\n`;
    const ext = file.fileType === 'TXT' ? 'txt' : 'md';
    const filename = makeSafeFilename(file.title, ext);
    const blob = new Blob([text], {
      type: file.fileType === 'TXT' ? 'text/plain;charset=utf-8' : 'text/markdown;charset=utf-8',
    });
    triggerBlobDownload(blob, filename);
    return { mode: 'markdown', filename };
  }

  const bin = await loadStudyFileBinary(file, uid);
  if (bin) {
    const ext = inferExtFromFileType(file.fileType);
    const filename = makeSafeFilename(file.title, ext);
    const blob = new Blob([bin.buffer], {
      type: bin.mimeType || inferMimeFromFileType(file.fileType),
    });
    triggerBlobDownload(blob, filename);
    return { mode: 'binary', filename };
  }

  // Fallback if legacy item had no stored binary: download clean Markdown content instead of index.html
  const fallbackText =
    notesOverride ||
    file.notes ||
    file.contentText ||
    `# ${file.title}\n\nFile asli belum tersimpan di perangkat ini.`;
  const filename = makeSafeFilename(`${file.title}-catatan`, 'md');
  const blob = new Blob([fallbackText], { type: 'text/markdown;charset=utf-8' });
  triggerBlobDownload(blob, filename);
  return { mode: 'fallback_markdown', filename };
}
