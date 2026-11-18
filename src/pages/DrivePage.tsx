import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  Folder,
  FolderPlus,
  Trash2,
  Search,
  LayoutGrid,
  List,
  UploadCloud,
  FileText,
  Image as ImageIcon,
  CheckCircle2,
  Clock,
  Circle,
  BookOpen,
  FilePlus2,
  X,
} from 'lucide-react';
import { apiRequest, formatFileSize, formatRelativeDate } from '../lib/api';
import { useApp } from '../context/AppContext';
import { FileStatus, FolderItem, RewardEvent, StudyFile, UserProfile } from '../types';

const FOLDER_COLORS = ['#3E7B58', '#2B8A9E', '#FF4081', '#E59524', '#7C5CBF'];

function getFileVisualStyle(fileType: string) {
  switch (fileType) {
    case 'PDF':
      return {
        strip: 'bg-[#FF4081]',
        badgeBg: 'bg-[#FFF0F5] dark:bg-[#341E27] text-[#D81B60] dark:text-[#FF8AB3]',
        label: 'PDF',
      };
    case 'MD':
    case 'TXT':
      return {
        strip: 'bg-[#2B8A9E]',
        badgeBg: 'bg-[#EDF6F8] dark:bg-[#1D2B2E] text-[#206B7B] dark:text-[#7CD0E2]',
        label: fileType,
      };
    case 'DOCX':
      return {
        strip: 'bg-[#4F66D0]',
        badgeBg: 'bg-[#EEF1FD] dark:bg-[#1F243B] text-[#3B4FA8] dark:text-[#9CB0FF]',
        label: 'DOCX',
      };
    case 'PPTX':
      return {
        strip: 'bg-[#E59524]',
        badgeBg: 'bg-[#FEF6E8] dark:bg-[#312718] text-[#B46E0D] dark:text-[#F6C06B]',
        label: 'PPTX',
      };
    default:
      return {
        strip: 'bg-[#7C5CBF]',
        badgeBg: 'bg-[#F3EFFC] dark:bg-[#29223B] text-[#5F419B] dark:text-[#B9A4EB]',
        label: fileType,
      };
  }
}

export function DrivePage() {
  const { syncTick, setUser, triggerReward, showToast } = useApp();
  const [searchParams, setSearchParams] = useSearchParams();
  const activeFolderId = searchParams.get('folder') || 'all';
  const navigate = useNavigate();

  const [folders, setFolders] = useState<FolderItem[]>([]);
  const [files, setFiles] = useState<StudyFile[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<'ALL' | FileStatus>('ALL');
  const [search, setSearch] = useState('');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');

  // New folder inline form
  const [addingFolder, setAddingFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [newFolderColor, setNewFolderColor] = useState('#3E7B58');

  // Quick note creator inline form
  const [creatingNote, setCreatingNote] = useState(false);
  const [noteTitle, setNoteTitle] = useState('');
  const [noteContent, setNoteContent] = useState('');
  const [savingNote, setSavingNote] = useState(false);

  // Drag & drop upload
  const [dragActive, setDragActive] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [busyFileId, setBusyFileId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const loadData = useCallback(async () => {
    try {
      const qs = new URLSearchParams();
      if (activeFolderId !== 'all') qs.set('folderId', activeFolderId);
      if (statusFilter !== 'ALL') qs.set('status', statusFilter);
      if (search.trim()) qs.set('q', search.trim());

      const [folderRes, fileRes] = await Promise.all([
        apiRequest<{ folders: FolderItem[] }>('/api/folders'),
        apiRequest<{ files: StudyFile[] }>(`/api/files?${qs.toString()}`),
      ]);
      setFolders(folderRes.folders);
      setFiles(fileRes.files);
    } catch {
      // keep existing state
    } finally {
      setLoading(false);
    }
  }, [activeFolderId, statusFilter, search]);

  useEffect(() => {
    loadData();
  }, [loadData, syncTick]);

  const selectFolder = (id: string) => {
    if (id === 'all') {
      searchParams.delete('folder');
      setSearchParams(searchParams);
    } else {
      setSearchParams({ folder: id });
    }
  };

  const handleCreateFolder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newFolderName.trim()) return;
    try {
      const res = await apiRequest<{
        folder: FolderItem;
        user: UserProfile;
        reward: RewardEvent | null;
      }>('/api/folders', {
        method: 'POST',
        body: JSON.stringify({ name: newFolderName.trim(), color: newFolderColor }),
      });
      setNewFolderName('');
      setAddingFolder(false);
      if (res.user) setUser(res.user);
      if (res.reward) {
        triggerReward(res.reward, 'Folder Baru & Misi Tuntas!');
      } else {
        showToast('Folder mata kuliah ditambahkan', res.folder.name, 'sage');
      }
      await loadData();
    } catch (err: any) {
      showToast('Gagal membuat folder', err.message, 'error');
    }
  };

  const handleDeleteFolder = async (folder: FolderItem, e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      await apiRequest(`/api/folders/${folder.id}`, { method: 'DELETE' });
      if (activeFolderId === folder.id) selectFolder('all');
      showToast(`Folder "${folder.name}" dihapus`, 'File di dalamnya tetap tersimpan di Semua Materi', 'sage');
      await loadData();
    } catch (err: any) {
      showToast('Gagal menghapus folder', err.message, 'error');
    }
  };

  const handleDirectUpload = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setUploading(true);
    try {
      let lastReward: RewardEvent | null = null;
      for (let i = 0; i < fileList.length; i++) {
        const file = fileList[i];
        const formData = new FormData();
        formData.append('file', file);
        formData.append('title', file.name.replace(/\.[^/.]+$/, ''));
        if (activeFolderId !== 'all') {
          formData.append('folderId', activeFolderId);
        }
        const res = await apiRequest<{
          file: StudyFile;
          user: UserProfile;
          reward: RewardEvent | null;
        }>('/api/files/upload', {
          method: 'POST',
          body: formData,
        });
        setUser(res.user);
        if (res.reward) lastReward = res.reward;
      }

      if (lastReward) {
        triggerReward(lastReward, 'Unggahan Berhasil & Misi Tuntas!');
      } else {
        showToast(
          `${fileList.length} file berhasil diunggah`,
          'Tersimpan di Study Drive dan siap dipelajari',
          'sage'
        );
      }
      await loadData();
    } catch (err: any) {
      showToast('Gagal mengunggah file', err.message, 'error');
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleCreateQuickNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!noteTitle.trim()) return;
    setSavingNote(true);
    try {
      const res = await apiRequest<{
        file: StudyFile;
        user: UserProfile;
        reward: RewardEvent | null;
      }>('/api/files/note', {
        method: 'POST',
        body: JSON.stringify({
          title: noteTitle.trim(),
          content: noteContent.trim(),
          folderId: activeFolderId !== 'all' ? activeFolderId : null,
        }),
      });
      setUser(res.user);
      if (res.reward) {
        triggerReward(res.reward, 'Catatan Baru & Misi Tuntas!');
      } else {
        showToast('Catatan baru dibuat!', 'Membuka Mode Belajar...', 'sage');
      }
      setCreatingNote(false);
      setNoteTitle('');
      setNoteContent('');
      navigate(`/viewer/${res.file.id}`);
    } catch (err: any) {
      showToast('Gagal membuat catatan', err.message, 'error');
    } finally {
      setSavingNote(false);
    }
  };

  const handleMoveFolder = async (fileId: string, nextFolderId: string) => {
    try {
      await apiRequest(`/api/files/${fileId}/folder`, {
        method: 'PATCH',
        body: JSON.stringify({ folderId: nextFolderId || null }),
      });
      showToast('File dipindahkan ke folder baru', undefined, 'sage');
      await loadData();
    } catch (err: any) {
      showToast('Gagal memindahkan file', err.message, 'error');
    }
  };

  const handleToggleComplete = async (file: StudyFile) => {
    const nextStatus: FileStatus = file.status === 'COMPLETED' ? 'IN_PROGRESS' : 'COMPLETED';
    setBusyFileId(file.id);
    try {
      const res = await apiRequest<{
        file: StudyFile;
        user: UserProfile;
        reward: RewardEvent | null;
      }>(`/api/files/${file.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus }),
      });
      setUser(res.user);
      if (res.reward) {
        triggerReward(res.reward, `"${file.title}" Selesai!`);
      } else {
        showToast('Status materi diperbarui', `${file.title} → Sedang diproses`, 'sage');
      }
      await loadData();
    } catch (err: any) {
      showToast('Gagal memperbarui status', err.message, 'error');
    } finally {
      setBusyFileId(null);
    }
  };

  const handleDeleteFile = async (file: StudyFile) => {
    setBusyFileId(file.id);
    try {
      await apiRequest(`/api/files/${file.id}`, { method: 'DELETE' });
      showToast(`"${file.title}" dihapus dari Drive`, undefined, 'sage');
      await loadData();
    } catch (err: any) {
      showToast('Gagal menghapus file', err.message, 'error');
    } finally {
      setBusyFileId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Section 1: Visual Horizontal Folder Shelf (Easy One-Click Navigation) */}
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#1F1D1A] dark:text-[#F4F1EC]">
              Study Drive
            </h1>
            <p className="text-sm text-[#6B655D] dark:text-[#A39B91]">
              Pilih folder mata kuliah di bawah, buat catatan cepat, atau seret file untuk langsung menyimpan.
            </p>
          </div>

          <button
            type="button"
            onClick={() => setAddingFolder((v) => !v)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-[#839174]/40 bg-white dark:bg-[#24201D] hover:border-[#839174] text-xs font-semibold text-[#3E4C32] dark:text-[#D5E0CA] transition-colors cursor-pointer whitespace-nowrap"
          >
            <FolderPlus className="w-4 h-4 text-[#3E7B58] dark:text-[#86CFA4]" />
            <span>{addingFolder ? 'Tutup Form Folder' : '+ Folder Mata Kuliah'}</span>
          </button>
        </div>

        {/* Inline Add Folder Card */}
        {addingFolder && (
          <form
            onSubmit={handleCreateFolder}
            className="rounded-2xl border border-[#839174]/40 bg-[#EEF4EE] dark:bg-[#222B23] p-4 flex flex-col sm:flex-row sm:items-center gap-3"
          >
            <input
              type="text"
              autoFocus
              value={newFolderName}
              onChange={(e) => setNewFolderName(e.target.value)}
              placeholder="Nama folder baru, misal: Pemrograman Web..."
              className="flex-1 px-3.5 py-2 rounded-xl border border-[#D4DFD5] dark:border-[#39483B] bg-white dark:bg-[#1B221C] text-sm text-[#1F1D1A] dark:text-[#F4F1EC] focus:outline-none focus:border-[#3E7B58]"
            />
            <div className="flex items-center gap-2">
              {FOLDER_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setNewFolderColor(c)}
                  className={`w-6 h-6 rounded-full cursor-pointer transition-transform ${
                    newFolderColor === c ? 'scale-115 ring-2 ring-offset-2 ring-[#1F1D1A] dark:ring-white' : ''
                  }`}
                  style={{ backgroundColor: c }}
                  aria-label={`Warna ${c}`}
                />
              ))}
            </div>
            <button
              type="submit"
              className="px-4 py-2 rounded-xl bg-[#3E7B58] hover:bg-[#316346] text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
            >
              Simpan Folder (+30 XP)
            </button>
          </form>
        )}

        {/* Tactile Colorful Folder Tabs Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
          <button
            type="button"
            onClick={() => selectFolder('all')}
            className={`text-left rounded-2xl border p-3.5 transition-all cursor-pointer ${
              activeFolderId === 'all'
                ? 'border-[#1F1D1A] dark:border-[#F4F1EC] bg-white dark:bg-[#2A2521] shadow-sm'
                : 'border-[#E6E2DA] dark:border-[#342F2A] bg-white/75 dark:bg-[#24201D] hover:border-[#839174]'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="w-8 h-8 rounded-xl bg-[#1F1D1A] dark:bg-[#F4F1EC] text-white dark:text-[#1F1D1A] flex items-center justify-center">
                <Folder className="w-4 h-4" />
              </span>
              <span className="font-mono text-xs font-bold tabular-nums text-[#6B655D] dark:text-[#A39B91]">
                {folders.reduce((s, f) => s + f.fileCount, 0)} file
              </span>
            </div>
            <p className="mt-2.5 text-sm font-bold text-[#1F1D1A] dark:text-[#F4F1EC] truncate">
              Semua Materi
            </p>
          </button>

          {folders.map((folder) => {
            const isSelected = activeFolderId === folder.id;
            const pct =
              folder.fileCount > 0
                ? Math.round((folder.completedCount / folder.fileCount) * 100)
                : 0;
            return (
              <div
                key={folder.id}
                onClick={() => selectFolder(folder.id)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => e.key === 'Enter' && selectFolder(folder.id)}
                className={`group relative rounded-2xl border p-3.5 transition-all cursor-pointer overflow-hidden ${
                  isSelected
                    ? 'border-[#1F1D1A] dark:border-[#F4F1EC] bg-white dark:bg-[#2A2521] shadow-sm'
                    : 'border-[#E6E2DA] dark:border-[#342F2A] bg-white/75 dark:bg-[#24201D] hover:border-[#839174]'
                }`}
              >
                <div
                  className="absolute inset-x-0 top-0 h-1"
                  style={{ backgroundColor: folder.color || '#839174' }}
                />
                <div className="flex items-center justify-between pt-0.5">
                  <span
                    className="w-8 h-8 rounded-xl flex items-center justify-center text-white"
                    style={{ backgroundColor: folder.color || '#839174' }}
                  >
                    <Folder className="w-4 h-4" />
                  </span>
                  <div className="flex items-center gap-1">
                    <span className="font-mono text-xs font-semibold tabular-nums text-[#6B655D] dark:text-[#A39B91]">
                      {folder.fileCount}
                    </span>
                    <button
                      type="button"
                      onClick={(e) => handleDeleteFolder(folder, e)}
                      className="opacity-0 group-hover:opacity-100 p-1 rounded-md text-[#8C857B] hover:text-[#DC2626] transition-opacity"
                      aria-label={`Hapus folder ${folder.name}`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
                <p className="mt-2.5 text-sm font-bold text-[#1F1D1A] dark:text-[#F4F1EC] truncate">
                  {folder.name}
                </p>
                <div className="mt-2 h-1 rounded-full bg-[#EFECE5] dark:bg-[#312C27] overflow-hidden">
                  <div
                    className="h-full rounded-full"
                    style={{ width: `${pct}%`, backgroundColor: folder.color || '#839174' }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Section 2: Dual Action Workbench (Drag & Drop Upload + Quick Markdown Note Creator) */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragActive(true);
          }}
          onDragLeave={() => setDragActive(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragActive(false);
            handleDirectUpload(e.dataTransfer.files);
          }}
          onClick={() => fileInputRef.current?.click()}
          className={`lg:col-span-8 rounded-2xl border-2 border-dashed p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 cursor-pointer transition-colors ${
            dragActive
              ? 'border-[#FF4081] bg-[#FFF0F5] dark:bg-[#331E26]'
              : 'border-[#839174]/45 bg-[#EEF4EE]/75 dark:bg-[#212A22]/75 hover:border-[#3E7B58]'
          }`}
        >
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept=".pdf,.doc,.docx,.ppt,.pptx,.png,.jpg,.jpeg,.webp,.txt,.md"
            className="hidden"
            onChange={(e) => handleDirectUpload(e.target.files)}
          />
          <div className="flex items-center gap-3.5">
            <div className="w-11 h-11 rounded-2xl bg-[#3E7B58] text-white flex items-center justify-center shrink-0">
              <UploadCloud className="w-5 h-5" />
            </div>
            <div>
              <p className="font-display text-base font-bold text-[#1F1D1A] dark:text-[#F4F1EC]">
                {uploading ? 'Sedang mengunggah file...' : 'Seret & Lepas File Materi ke Sini'}
              </p>
              <p className="text-xs text-[#4F5B4A] dark:text-[#A9B9A4] mt-0.5">
                PDF, DOCX, PPTX, Gambar, atau Markdown · Tersimpan otomatis ke folder yang aktif
              </p>
            </div>
          </div>

          <span className="px-4 py-2 rounded-xl bg-[#FF4081] text-white text-xs font-semibold whitespace-nowrap self-start sm:self-center">
            Pilih File
          </span>
        </div>

        {/* Quick Note Trigger Card */}
        <div className="lg:col-span-4 rounded-2xl border border-[#2B8A9E]/35 bg-[#EDF6F8] dark:bg-[#1D282B] p-5 flex flex-col justify-between">
          <div>
            <p className="font-display text-base font-bold text-[#154B57] dark:text-[#9BE2F0]">
              Tulis Catatan Langsung
            </p>
            <p className="text-xs text-[#36646E] dark:text-[#8DC0CB] mt-0.5">
              Tidak punya file PDF? Buat catatan belajar Markdown instan dan buka Mode Split-Screen.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setCreatingNote((v) => !v)}
            className="mt-3 w-full py-2 px-4 rounded-xl bg-[#2B8A9E] hover:bg-[#227182] text-white text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            <FilePlus2 className="w-4 h-4" />
            <span>{creatingNote ? 'Tutup Editor Cepat' : '+ Buat Catatan Baru'}</span>
          </button>
        </div>
      </section>

      {/* Inline Quick Note Creator */}
      {creatingNote && (
        <form
          onSubmit={handleCreateQuickNote}
          className="rounded-2xl border border-[#2B8A9E]/40 bg-white dark:bg-[#24201D] p-5 space-y-3"
        >
          <div className="flex items-center justify-between">
            <h2 className="font-display text-base font-bold text-[#1F1D1A] dark:text-[#F4F1EC]">
              Buat Catatan Belajar Baru (.md)
            </h2>
            <button
              type="button"
              onClick={() => setCreatingNote(false)}
              className="p-1 rounded-lg text-[#7B746B] hover:bg-[#F1EFEA] dark:hover:bg-[#312C27]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <input
            type="text"
            required
            autoFocus
            value={noteTitle}
            onChange={(e) => setNoteTitle(e.target.value)}
            placeholder="Judul catatan, misal: Ringkasan Bab 6 Basis Data Relasional"
            className="w-full px-3.5 py-2.5 rounded-xl border border-[#DFDBD2] dark:border-[#3A3530] bg-[#FAF9F7] dark:bg-[#1B1816] text-sm text-[#1F1D1A] dark:text-[#F4F1EC] focus:outline-none focus:border-[#2B8A9E]"
          />
          <textarea
            rows={3}
            value={noteContent}
            onChange={(e) => setNoteContent(e.target.value)}
            placeholder="Isi awal catatan (opsional)..."
            className="w-full px-3.5 py-2.5 rounded-xl border border-[#DFDBD2] dark:border-[#3A3530] bg-[#FAF9F7] dark:bg-[#1B1816] text-sm text-[#1F1D1A] dark:text-[#F4F1EC] focus:outline-none focus:border-[#2B8A9E]"
          />
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={savingNote}
              className="px-4 py-2 rounded-xl bg-[#2B8A9E] hover:bg-[#227182] text-white text-xs font-semibold cursor-pointer"
            >
              {savingNote ? 'Menyimpan...' : 'Simpan & Buka Mode Belajar'}
            </button>
          </div>
        </form>
      )}

      {/* Section 3: Search, Filter Bar & Grid/List Toggle */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-[#8C857B] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari judul materi, mata kuliah, atau PDF/DOCX..."
            className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-[#E6E2DA] dark:border-[#342F2A] bg-white dark:bg-[#24201D] text-sm text-[#1F1D1A] dark:text-[#F4F1EC] focus:outline-none focus:border-[#839174]"
          />
        </div>

        <div className="flex items-center justify-between sm:justify-end gap-2.5 flex-wrap">
          <div className="inline-flex items-center p-1 rounded-xl bg-[#EFECE5] dark:bg-[#26221F]">
            {(
              [
                ['ALL', 'Semua'],
                ['UNREAD', 'Belum'],
                ['IN_PROGRESS', 'Proses'],
                ['COMPLETED', 'Selesai'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setStatusFilter(key)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  statusFilter === key
                    ? 'bg-white dark:bg-[#35302B] text-[#1F1D1A] dark:text-[#F4F1EC] shadow-xs'
                    : 'text-[#6B655D] dark:text-[#9E968C] hover:text-[#1F1D1A] dark:hover:text-[#F4F1EC]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="inline-flex items-center p-1 rounded-xl bg-[#EFECE5] dark:bg-[#26221F]">
            <button
              type="button"
              onClick={() => setViewMode('grid')}
              className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                viewMode === 'grid'
                  ? 'bg-white dark:bg-[#35302B] text-[#1F1D1A] dark:text-[#F4F1EC] shadow-xs'
                  : 'text-[#6B655D] dark:text-[#9E968C]'
              }`}
              aria-label="Tampilan Grid"
            >
              <LayoutGrid className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setViewMode('list')}
              className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                viewMode === 'list'
                  ? 'bg-white dark:bg-[#35302B] text-[#1F1D1A] dark:text-[#F4F1EC] shadow-xs'
                  : 'text-[#6B655D] dark:text-[#9E968C]'
              }`}
              aria-label="Tampilan Daftar"
            >
              <List className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Section 4: Colorful File Collection */}
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 animate-pulse">
          {[1, 2, 3, 4, 5, 6].map((n) => (
            <div key={n} className="h-52 rounded-2xl bg-[#EAE6DE] dark:bg-[#26221F]" />
          ))}
        </div>
      ) : files.length === 0 ? (
        <div className="rounded-3xl border border-[#E6E2DA] dark:border-[#342F2A] bg-white dark:bg-[#24201D] p-12 text-center">
          <FileText className="w-10 h-10 text-[#839174] mx-auto" />
          <h3 className="font-display text-lg font-bold text-[#1F1D1A] dark:text-[#F4F1EC] mt-3">
            Folder ini masih kosong
          </h3>
          <p className="text-sm text-[#6B655D] dark:text-[#A39B91] mt-1 max-w-sm mx-auto">
            Seret file ke area hijau di atas atau klik "Buat Catatan Baru" untuk mulai mengisi materi.
          </p>
        </div>
      ) : viewMode === 'grid' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {files.map((file) => {
            const isCompleted = file.status === 'COMPLETED';
            const style = getFileVisualStyle(file.fileType);
            return (
              <article
                key={file.id}
                className="relative overflow-hidden rounded-2xl border border-[#E6E2DA] dark:border-[#342F2A] bg-white dark:bg-[#24201D] p-5 flex flex-col justify-between hover:border-[#839174] transition-colors"
              >
                {/* Colorful top edge indicator */}
                <div className={`absolute inset-x-0 top-0 h-1 ${style.strip}`} />

                <div>
                  <div className="flex items-start justify-between gap-3 pt-1">
                    <div className="flex items-start gap-3 min-w-0">
                      <div
                        className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 font-mono text-xs font-bold ${style.badgeBg}`}
                      >
                        {file.fileType === 'IMAGE' ? (
                          <ImageIcon className="w-5 h-5" />
                        ) : (
                          style.label.slice(0, 4)
                        )}
                      </div>
                      <div className="min-w-0">
                        <Link
                          to={`/viewer/${file.id}`}
                          className="font-display text-base font-bold text-[#1F1D1A] dark:text-[#F4F1EC] hover:text-[#FF4081] transition-colors line-clamp-2"
                        >
                          {file.title}
                        </Link>
                        <p className="text-xs text-[#6B655D] dark:text-[#9E968C] mt-1 font-mono tabular-nums">
                          {formatFileSize(file.fileSize)} · {formatRelativeDate(file.updatedAt)}
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleDeleteFile(file)}
                      disabled={busyFileId === file.id}
                      className="p-1.5 rounded-lg text-[#9C948A] hover:text-[#DC2626] hover:bg-[#F5F2EC] dark:hover:bg-[#312C27] transition-colors shrink-0 cursor-pointer"
                      aria-label={`Hapus ${file.title}`}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>

                  {/* Quick inline folder organizer + status */}
                  <div className="mt-4 flex items-center justify-between gap-2 text-xs">
                    <select
                      value={file.folderId || ''}
                      onChange={(e) => handleMoveFolder(file.id, e.target.value)}
                      aria-label={`Folder untuk ${file.title}`}
                      className="max-w-[155px] px-2.5 py-1 rounded-lg border border-[#E6E2DA] dark:border-[#342F2A] bg-[#FAF9F7] dark:bg-[#1B1816] text-xs font-medium text-[#4D4740] dark:text-[#C8C0B6] focus:outline-none focus:border-[#839174] truncate cursor-pointer"
                    >
                      <option value="">Tanpa Folder</option>
                      {folders.map((f) => (
                        <option key={f.id} value={f.id}>
                          {f.name}
                        </option>
                      ))}
                    </select>

                    <span className="inline-flex items-center gap-1 font-medium shrink-0">
                      {isCompleted ? (
                        <>
                          <CheckCircle2 className="w-3.5 h-3.5 text-[#3E7B58] dark:text-[#86CFA4]" />
                          <span className="text-[#3E7B58] dark:text-[#86CFA4]">Selesai</span>
                        </>
                      ) : file.status === 'IN_PROGRESS' ? (
                        <>
                          <Clock className="w-3.5 h-3.5 text-[#E59524]" />
                          <span className="text-[#B46E0D] dark:text-[#F6C06B]">Diproses</span>
                        </>
                      ) : (
                        <>
                          <Circle className="w-3.5 h-3.5 text-[#8C857B]" />
                          <span className="text-[#7B746B] dark:text-[#9E968C]">Baru</span>
                        </>
                      )}
                    </span>
                  </div>
                </div>

                <div className="mt-5 pt-3.5 border-t border-[#EFECE5] dark:border-[#312C27] flex items-center justify-between gap-2">
                  <Link
                    to={`/viewer/${file.id}`}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[#DFDBD2] dark:border-[#3A3530] text-xs font-semibold text-[#2E2A26] dark:text-[#E8E2DA] hover:border-[#2B8A9E] hover:text-[#2B8A9E] transition-colors whitespace-nowrap"
                  >
                    <BookOpen className="w-3.5 h-3.5" />
                    <span>Buka</span>
                  </Link>

                  <button
                    type="button"
                    disabled={busyFileId === file.id}
                    onClick={() => handleToggleComplete(file)}
                    className={`flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                      isCompleted
                        ? 'bg-[#EDF4EE] dark:bg-[#232E24] text-[#3E7B58] dark:text-[#86CFA4]'
                        : 'bg-[#FF4081] hover:bg-[#E73370] text-white'
                    }`}
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>{isCompleted ? 'Tuntas ✓' : 'Selesai (+50 XP)'}</span>
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <div className="rounded-2xl border border-[#E6E2DA] dark:border-[#342F2A] bg-white dark:bg-[#24201D] overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#EFECE5] dark:border-[#312C27] text-xs text-[#6B655D] dark:text-[#9E968C]">
                <th className="py-3 px-4 font-semibold">Judul Materi</th>
                <th className="py-3 px-4 font-semibold">Folder</th>
                <th className="py-3 px-4 font-semibold">Status</th>
                <th className="py-3 px-4 font-semibold text-right">Ukuran</th>
                <th className="py-3 px-4 font-semibold text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFECE5] dark:divide-[#312C27] text-sm">
              {files.map((file) => {
                const isCompleted = file.status === 'COMPLETED';
                const style = getFileVisualStyle(file.fileType);
                return (
                  <tr
                    key={file.id}
                    className="hover:bg-[#FAF9F7] dark:hover:bg-[#2B2622] transition-colors"
                  >
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-2.5">
                        <span className={`px-2 py-0.5 rounded-md font-mono text-[11px] font-bold ${style.badgeBg}`}>
                          {file.fileType}
                        </span>
                        <Link
                          to={`/viewer/${file.id}`}
                          className="font-semibold text-[#1F1D1A] dark:text-[#F4F1EC] hover:text-[#FF4081]"
                        >
                          {file.title}
                        </Link>
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      <select
                        value={file.folderId || ''}
                        onChange={(e) => handleMoveFolder(file.id, e.target.value)}
                        className="px-2 py-1 rounded-lg border border-[#E6E2DA] dark:border-[#342F2A] bg-transparent text-xs text-[#5C564F] dark:text-[#B4ACA3]"
                      >
                        <option value="">Tanpa Folder</option>
                        {folders.map((f) => (
                          <option key={f.id} value={f.id}>
                            {f.name}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="py-3 px-4 text-xs">
                      {isCompleted ? (
                        <span className="text-[#3E7B58] dark:text-[#86CFA4] font-semibold">Selesai</span>
                      ) : file.status === 'IN_PROGRESS' ? (
                        <span className="text-[#B46E0D] dark:text-[#F6C06B] font-semibold">Diproses</span>
                      ) : (
                        <span className="text-[#7B746B] dark:text-[#9E968C]">Baru</span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-xs tabular-nums text-[#6B655D] dark:text-[#A39B91]">
                      {formatFileSize(file.fileSize)}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <div className="inline-flex items-center gap-2">
                        <Link
                          to={`/viewer/${file.id}`}
                          className="text-xs font-semibold text-[#2B8A9E] dark:text-[#7CD0E2] hover:underline"
                        >
                          Buka
                        </Link>
                        <button
                          type="button"
                          disabled={busyFileId === file.id}
                          onClick={() => handleToggleComplete(file)}
                          className={`px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer ${
                            isCompleted
                              ? 'bg-[#EDF4EE] dark:bg-[#232E24] text-[#3E7B58] dark:text-[#86CFA4]'
                              : 'bg-[#FF4081] text-white'
                          }`}
                        >
                          {isCompleted ? 'Tuntas' : 'Selesai'}
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
