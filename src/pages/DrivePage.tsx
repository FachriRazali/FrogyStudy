import React, { useState, useMemo, useRef } from 'react';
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
import { formatFileSize, formatRelativeDate } from '../lib/api';
import { useApp } from '../context/AppContext';
import { FileStatus, FolderItem, StudyFile } from '../types';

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
  const {
    folders,
    files: allFiles,
    loadingUser,
    showToast,
    createFolder,
    deleteFolder,
    uploadStudyFile,
    createQuickNote,
    moveFileFolder,
    toggleFileComplete,
    deleteStudyFile,
  } = useApp();

  const [searchParams, setSearchParams] = useSearchParams();
  const activeFolderId = searchParams.get('folder') || 'all';
  const navigate = useNavigate();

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

  const files = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allFiles.filter((file) => {
      if (activeFolderId !== 'all' && file.folderId !== activeFolderId) return false;
      if (statusFilter !== 'ALL' && file.status !== statusFilter) return false;
      if (q) {
        const hay = `${file.title} ${file.fileType} ${file.folderName || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [allFiles, activeFolderId, statusFilter, search]);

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
      await createFolder(newFolderName.trim(), newFolderColor);
      setNewFolderName('');
      setAddingFolder(false);
    } catch (err: any) {
      showToast('Gagal membuat folder', err.message, 'error');
    }
  };

  const handleDeleteFolder = async (folder: FolderItem, e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      await deleteFolder(folder);
      if (activeFolderId === folder.id) selectFolder('all');
    } catch (err: any) {
      showToast('Gagal menghapus folder', err.message, 'error');
    }
  };

  const handleDirectUpload = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setUploading(true);
    try {
      const targetFolderId = activeFolderId !== 'all' ? activeFolderId : null;
      for (let i = 0; i < fileList.length; i++) {
        const file = fileList[i];
        await uploadStudyFile(file, file.name.replace(/\.[^/.]+$/, ''), targetFolderId);
      }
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
      const created = await createQuickNote(
        noteTitle.trim(),
        noteContent.trim(),
        activeFolderId !== 'all' ? activeFolderId : null
      );
      setCreatingNote(false);
      setNoteTitle('');
      setNoteContent('');
      if (created) {
        navigate(`/viewer/${created.id}`);
      }
    } catch (err: any) {
      showToast('Gagal membuat catatan', err.message, 'error');
    } finally {
      setSavingNote(false);
    }
  };

  const handleMoveFolder = async (fileId: string, nextFolderId: string) => {
    try {
      await moveFileFolder(fileId, nextFolderId || null);
    } catch (err: any) {
      showToast('Gagal memindahkan file', err.message, 'error');
    }
  };

  const handleToggleComplete = async (file: StudyFile) => {
    setBusyFileId(file.id);
    try {
      await toggleFileComplete(file);
    } catch (err: any) {
      showToast('Gagal memperbarui status', err.message, 'error');
    } finally {
      setBusyFileId(null);
    }
  };

  const handleDeleteFile = async (file: StudyFile) => {
    setBusyFileId(file.id);
    try {
      await deleteStudyFile(file);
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
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#0a192f] dark:text-[#e6f1ff]">
              Study Drive
            </h1>
            <p className="text-sm text-[#324a6d] dark:text-[#a8b2d1]">
              Pilih folder mata kuliah di bawah, buat catatan cepat, atau seret file untuk langsung menyimpan.
            </p>
          </div>

          <button
            type="button"
            onClick={() => setAddingFolder((v) => !v)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-[#c5d6ec] dark:border-[#233554] bg-white dark:bg-[#172a45] hover:border-[#64ffda] text-xs font-semibold text-[#0a192f] dark:text-[#e6f1ff] transition-colors cursor-pointer whitespace-nowrap"
          >
            <FolderPlus className="w-4 h-4 text-[#0284c7] dark:text-[#64ffda]" />
            <span>{addingFolder ? 'Tutup Form Folder' : '+ Folder Mata Kuliah'}</span>
          </button>
        </div>

        {/* Inline Add Folder Card */}
        {addingFolder && (
          <form
            onSubmit={handleCreateFolder}
            className="rounded-2xl border border-[#c5d6ec] dark:border-[#233554] bg-white dark:bg-[#172a45] p-4 flex flex-col sm:flex-row sm:items-center gap-3"
          >
            <input
              type="text"
              autoFocus
              value={newFolderName}
              onChange={(e) => setNewFolderName(e.target.value)}
              placeholder="Nama folder baru, misal: Pemrograman Web..."
              className="flex-1 px-3.5 py-2 rounded-xl border border-[#c5d6ec] dark:border-[#233554] bg-[#edf4fc] dark:bg-[#0a192f] text-sm text-[#0a192f] dark:text-[#e6f1ff] focus:outline-none focus:border-[#64ffda]"
            />
            <div className="flex items-center gap-2">
              {FOLDER_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setNewFolderColor(c)}
                  className={`w-6 h-6 rounded-full cursor-pointer transition-transform ${
                    newFolderColor === c ? 'scale-115 ring-2 ring-offset-2 ring-[#0a192f] dark:ring-[#64ffda]' : ''
                  }`}
                  style={{ backgroundColor: c }}
                  aria-label={`Warna ${c}`}
                />
              ))}
            </div>
            <button
              type="submit"
              className="px-4 py-2 rounded-xl bg-[#0284c7] dark:bg-[#64ffda] hover:opacity-90 text-white dark:text-[#0a192f] text-xs font-bold cursor-pointer whitespace-nowrap"
            >
              Simpan Folder (+30 XP)
            </button>
          </form>
        )}

        {/* Tactile Colorful Folder Tabs Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5 sm:gap-3.5">
          <button
            type="button"
            onClick={() => selectFolder('all')}
            className={`text-left rounded-2xl border p-3 sm:p-3.5 min-h-[100px] sm:min-h-[106px] flex flex-col justify-between transition-all cursor-pointer ${
              activeFolderId === 'all'
                ? 'border-[#0a192f] dark:border-[#64ffda] bg-white dark:bg-[#1d3456] shadow-sm'
                : 'border-[#c5d6ec] dark:border-[#233554] bg-white/85 dark:bg-[#172a45] hover:border-[#64ffda]'
            }`}
          >
            <div className="flex items-center justify-between w-full">
              <span className="w-8 h-8 rounded-xl bg-[#0a192f] dark:bg-[#64ffda] text-[#e6f1ff] dark:text-[#0a192f] flex items-center justify-center">
                <Folder className="w-4 h-4" />
              </span>
              <span className="font-mono text-xs font-bold tabular-nums text-[#324a6d] dark:text-[#a8b2d1]">
                {allFiles.length} file
              </span>
            </div>
            <div>
              <p className="mt-2.5 text-sm font-bold text-[#0a192f] dark:text-[#e6f1ff] truncate">
                Semua Materi
              </p>
              <div className="mt-2 h-1 rounded-full bg-[#e2ecf8] dark:bg-[#0a192f] overflow-hidden">
                <div className="h-full rounded-full bg-[#0a192f] dark:bg-[#64ffda] w-full opacity-35" />
              </div>
            </div>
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
                className={`group relative rounded-2xl border p-3 sm:p-3.5 min-h-[100px] sm:min-h-[106px] flex flex-col justify-between transition-all cursor-pointer overflow-hidden ${
                  isSelected
                    ? 'border-[#0a192f] dark:border-[#64ffda] bg-white dark:bg-[#1d3456] shadow-sm'
                    : 'border-[#c5d6ec] dark:border-[#233554] bg-white/85 dark:bg-[#172a45] hover:border-[#64ffda]'
                }`}
              >
                <div
                  className="absolute inset-x-0 top-0 h-1"
                  style={{ backgroundColor: folder.color || '#64ffda' }}
                />
                <div className="flex items-center justify-between pt-0.5">
                  <span
                    className="w-8 h-8 rounded-xl flex items-center justify-center text-white"
                    style={{ backgroundColor: folder.color || '#64ffda' }}
                  >
                    <Folder className="w-4 h-4" />
                  </span>
                  <div className="flex items-center gap-0.5">
                    <span className="font-mono text-xs font-semibold tabular-nums text-[#324a6d] dark:text-[#a8b2d1]">
                      {folder.fileCount}
                    </span>
                    <button
                      type="button"
                      onClick={(e) => handleDeleteFolder(folder, e)}
                      className="opacity-75 sm:opacity-45 group-hover:opacity-100 hover:opacity-100 min-w-[30px] min-h-[30px] flex items-center justify-center rounded-md text-[#4a6285] dark:text-[#8892b0] hover:text-[#DC2626] transition-opacity cursor-pointer"
                      aria-label={`Hapus folder ${folder.name}`}
                      title={`Hapus folder ${folder.name}`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
                <p className="mt-2.5 text-sm font-bold text-[#0a192f] dark:text-[#e6f1ff] truncate">
                  {folder.name}
                </p>
                <div className="mt-2 h-1 rounded-full bg-[#e2ecf8] dark:bg-[#0a192f] overflow-hidden">
                  <div
                    className="h-full rounded-full"
                    style={{ width: `${pct}%`, backgroundColor: folder.color || '#64ffda' }}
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
              ? 'border-[#FF4081] bg-[#FFF0F5] dark:bg-[#2b172c]'
              : 'border-[#93b3db] dark:border-[#233554] bg-white dark:bg-[#172a45] hover:border-[#64ffda]'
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
            <div className="w-11 h-11 rounded-2xl bg-[#0284c7] dark:bg-[#64ffda] text-white dark:text-[#0a192f] flex items-center justify-center shrink-0">
              <UploadCloud className="w-5 h-5" />
            </div>
            <div>
              <p className="font-display text-base font-bold text-[#0a192f] dark:text-[#e6f1ff]">
                {uploading ? 'Sedang mengunggah file...' : 'Seret & Lepas File Materi ke Sini'}
              </p>
              <p className="text-xs text-[#324a6d] dark:text-[#a8b2d1] mt-0.5">
                PDF, DOCX, PPTX, Gambar, atau Markdown · Tersimpan otomatis ke folder yang aktif
              </p>
            </div>
          </div>

          <span className="px-4 py-2 rounded-xl bg-[#FF4081] text-white text-xs font-semibold whitespace-nowrap self-start sm:self-center">
            Pilih File
          </span>
        </div>

        {/* Quick Note Trigger Card */}
        <div className="lg:col-span-4 rounded-2xl border border-[#c5d6ec] dark:border-[#233554] bg-white dark:bg-[#172a45] p-5 flex flex-col justify-between">
          <div>
            <p className="font-display text-base font-bold text-[#0369a1] dark:text-[#64ffda]">
              Tulis Catatan Langsung
            </p>
            <p className="text-xs text-[#324a6d] dark:text-[#a8b2d1] mt-0.5">
              Tidak punya file PDF? Buat catatan belajar Markdown instan dan buka Mode Split-Screen.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setCreatingNote((v) => !v)}
            className="mt-3 w-full py-2 px-4 rounded-xl bg-[#0284c7] hover:bg-[#0369a1] text-white text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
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
          className="rounded-2xl border border-[#c5d6ec] dark:border-[#233554] bg-white dark:bg-[#172a45] p-5 space-y-3"
        >
          <div className="flex items-center justify-between">
            <h2 className="font-display text-base font-bold text-[#0a192f] dark:text-[#e6f1ff]">
              Buat Catatan Belajar Baru (.md)
            </h2>
            <button
              type="button"
              onClick={() => setCreatingNote(false)}
              className="p-1 rounded-lg text-[#4a6285] dark:text-[#8892b0] hover:bg-[#edf4fc] dark:hover:bg-[#1d3456] cursor-pointer"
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
            className="w-full px-3.5 py-2.5 rounded-xl border border-[#c5d6ec] dark:border-[#233554] bg-[#edf4fc] dark:bg-[#0a192f] text-sm text-[#0a192f] dark:text-[#e6f1ff] focus:outline-none focus:border-[#64ffda]"
          />
          <textarea
            rows={3}
            value={noteContent}
            onChange={(e) => setNoteContent(e.target.value)}
            placeholder="Isi awal catatan (opsional)..."
            className="w-full px-3.5 py-2.5 rounded-xl border border-[#c5d6ec] dark:border-[#233554] bg-[#edf4fc] dark:bg-[#0a192f] text-sm text-[#0a192f] dark:text-[#e6f1ff] focus:outline-none focus:border-[#64ffda]"
          />
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={savingNote}
              className="px-4 py-2 rounded-xl bg-[#0284c7] hover:bg-[#0369a1] text-white text-xs font-semibold cursor-pointer"
            >
              {savingNote ? 'Menyimpan...' : 'Simpan & Buka Mode Belajar'}
            </button>
          </div>
        </form>
      )}

      {/* Section 3: Search, Filter Bar & Grid/List Toggle */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-[#4a6285] dark:text-[#8892b0] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari judul materi, mata kuliah, atau PDF/DOCX..."
            className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-[#c5d6ec] dark:border-[#233554] bg-white dark:bg-[#172a45] text-sm text-[#0a192f] dark:text-[#e6f1ff] focus:outline-none focus:border-[#64ffda]"
          />
        </div>

        <div className="flex items-center justify-between gap-2">
          <div className="inline-flex items-center p-1 rounded-xl bg-[#d8e6f7] dark:bg-[#112240] overflow-x-auto no-scrollbar max-w-full">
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
                className={`min-h-[34px] px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  statusFilter === key
                    ? 'bg-white dark:bg-[#172a45] text-[#0a192f] dark:text-[#e6f1ff] shadow-xs'
                    : 'text-[#324a6d] dark:text-[#a8b2d1] hover:text-[#0a192f] dark:hover:text-[#e6f1ff]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="inline-flex items-center p-1 rounded-xl bg-[#d8e6f7] dark:bg-[#112240] shrink-0">
            <button
              type="button"
              onClick={() => setViewMode('grid')}
              className={`min-w-[34px] min-h-[34px] flex items-center justify-center p-1.5 rounded-lg transition-colors cursor-pointer ${
                viewMode === 'grid'
                  ? 'bg-white dark:bg-[#172a45] text-[#0a192f] dark:text-[#e6f1ff] shadow-xs'
                  : 'text-[#324a6d] dark:text-[#a8b2d1]'
              }`}
              aria-label="Tampilan Grid"
            >
              <LayoutGrid className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setViewMode('list')}
              className={`min-w-[34px] min-h-[34px] flex items-center justify-center p-1.5 rounded-lg transition-colors cursor-pointer ${
                viewMode === 'list'
                  ? 'bg-white dark:bg-[#172a45] text-[#0a192f] dark:text-[#e6f1ff] shadow-xs'
                  : 'text-[#324a6d] dark:text-[#a8b2d1]'
              }`}
              aria-label="Tampilan Daftar"
            >
              <List className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Section 4: Colorful File Collection */}
      {loadingUser ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 animate-pulse">
          {[1, 2, 3, 4, 5, 6].map((n) => (
            <div key={n} className="h-52 rounded-2xl bg-[#d8e6f7] dark:bg-[#172a45]" />
          ))}
        </div>
      ) : files.length === 0 ? (
        <div className="rounded-3xl border border-[#c5d6ec] dark:border-[#233554] bg-white dark:bg-[#172a45] p-12 text-center">
          <FileText className="w-10 h-10 text-[#64ffda] mx-auto" />
          <h3 className="font-display text-lg font-bold text-[#0a192f] dark:text-[#e6f1ff] mt-3">
            Folder ini masih kosong
          </h3>
          <p className="text-sm text-[#324a6d] dark:text-[#a8b2d1] mt-1 max-w-sm mx-auto">
            Seret file ke area unggah di atas atau klik "Buat Catatan Baru" untuk mulai mengisi materi.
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
                className="relative overflow-hidden rounded-2xl border border-[#c5d6ec] dark:border-[#233554] bg-white dark:bg-[#172a45] p-4 sm:p-5 flex flex-col justify-between hover:border-[#64ffda] transition-colors"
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
                          className="font-display text-base font-bold text-[#0a192f] dark:text-[#e6f1ff] hover:text-[#FF4081] transition-colors line-clamp-2"
                        >
                          {file.title}
                        </Link>
                        <p className="text-xs text-[#324a6d] dark:text-[#a8b2d1] mt-1 font-mono tabular-nums">
                          {formatFileSize(file.fileSize)} · {formatRelativeDate(file.updatedAt)}
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleDeleteFile(file)}
                      disabled={busyFileId === file.id}
                      className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-[#4a6285] dark:text-[#8892b0] hover:text-[#DC2626] hover:bg-[#edf4fc] dark:hover:bg-[#1d3456] transition-colors shrink-0 cursor-pointer"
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
                      className="max-w-[165px] min-h-[36px] px-2.5 py-1 rounded-lg border border-[#c5d6ec] dark:border-[#233554] bg-[#edf4fc] dark:bg-[#0a192f] text-xs font-medium text-[#0a192f] dark:text-[#e6f1ff] focus:outline-none focus:border-[#64ffda] truncate cursor-pointer"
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
                          <CheckCircle2 className="w-3.5 h-3.5 text-[#15803d] dark:text-[#64ffda]" />
                          <span className="text-[#15803d] dark:text-[#64ffda]">Selesai</span>
                        </>
                      ) : file.status === 'IN_PROGRESS' ? (
                        <>
                          <Clock className="w-3.5 h-3.5 text-[#E59524]" />
                          <span className="text-[#B46E0D] dark:text-[#F6C06B]">Diproses</span>
                        </>
                      ) : (
                        <>
                          <Circle className="w-3.5 h-3.5 text-[#4a6285] dark:text-[#8892b0]" />
                          <span className="text-[#324a6d] dark:text-[#a8b2d1]">Baru</span>
                        </>
                      )}
                    </span>
                  </div>
                </div>

                <div className="mt-4 pt-3.5 border-t border-[#e2ecf8] dark:border-[#233554] flex items-center justify-between gap-2">
                  <Link
                    to={`/viewer/${file.id}`}
                    className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3.5 py-2 rounded-xl border border-[#c5d6ec] dark:border-[#233554] text-xs font-semibold text-[#0a192f] dark:text-[#e6f1ff] hover:border-[#64ffda] hover:text-[#0284c7] dark:hover:text-[#64ffda] transition-colors whitespace-nowrap"
                  >
                    <BookOpen className="w-3.5 h-3.5" />
                    <span>Buka</span>
                  </Link>

                  <button
                    type="button"
                    disabled={busyFileId === file.id}
                    onClick={() => handleToggleComplete(file)}
                    className={`flex-1 min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                      isCompleted
                        ? 'bg-[#ecfdf5] dark:bg-[#0f3834] text-[#15803d] dark:text-[#64ffda]'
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
        <>
          {/* Mobile Compact List Cards (<md) — avoids cramped horizontal table scrolling */}
          <div className="md:hidden space-y-2.5">
            {files.map((file) => {
              const isCompleted = file.status === 'COMPLETED';
              const style = getFileVisualStyle(file.fileType);
              return (
                <div
                  key={file.id}
                  className="rounded-2xl border border-[#c5d6ec] dark:border-[#233554] bg-white dark:bg-[#172a45] p-3.5 space-y-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <span className={`px-2 py-1 rounded-md font-mono text-[10px] font-bold shrink-0 ${style.badgeBg}`}>
                        {file.fileType}
                      </span>
                      <div className="min-w-0">
                        <Link
                          to={`/viewer/${file.id}`}
                          className="text-sm font-bold text-[#0a192f] dark:text-[#e6f1ff] block truncate"
                        >
                          {file.title}
                        </Link>
                        <p className="text-[11px] font-mono text-[#4a6285] dark:text-[#8892b0] mt-0.5">
                          {formatFileSize(file.fileSize)} · {isCompleted ? 'Selesai' : file.status === 'IN_PROGRESS' ? 'Diproses' : 'Baru'}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={busyFileId === file.id}
                      onClick={() => handleDeleteFile(file)}
                      className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-[#4a6285] dark:text-[#8892b0] hover:text-[#DC2626] shrink-0"
                      aria-label={`Hapus ${file.title}`}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="flex items-center gap-2">
                    <Link
                      to={`/viewer/${file.id}`}
                      className="flex-1 min-h-[38px] inline-flex items-center justify-center gap-1.5 px-3 rounded-xl border border-[#c5d6ec] dark:border-[#233554] text-xs font-semibold text-[#0a192f] dark:text-[#e6f1ff]"
                    >
                      <BookOpen className="w-3.5 h-3.5" />
                      <span>Buka</span>
                    </Link>
                    <button
                      type="button"
                      disabled={busyFileId === file.id}
                      onClick={() => handleToggleComplete(file)}
                      className={`flex-1 min-h-[38px] px-3 rounded-xl text-xs font-semibold cursor-pointer ${
                        isCompleted
                          ? 'bg-[#ecfdf5] dark:bg-[#0f3834] text-[#15803d] dark:text-[#64ffda]'
                          : 'bg-[#FF4081] text-white'
                      }`}
                    >
                      {isCompleted ? 'Tuntas ✓' : 'Selesai +50 XP'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="hidden md:block rounded-2xl border border-[#c5d6ec] dark:border-[#233554] bg-white dark:bg-[#172a45] overflow-x-auto">
            <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#e2ecf8] dark:border-[#233554] text-xs text-[#324a6d] dark:text-[#a8b2d1]">
                <th className="py-3 px-4 font-semibold">Judul Materi</th>
                <th className="py-3 px-4 font-semibold">Folder</th>
                <th className="py-3 px-4 font-semibold">Status</th>
                <th className="py-3 px-4 font-semibold text-right">Ukuran</th>
                <th className="py-3 px-4 font-semibold text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#e2ecf8] dark:divide-[#233554] text-sm">
              {files.map((file) => {
                const isCompleted = file.status === 'COMPLETED';
                const style = getFileVisualStyle(file.fileType);
                return (
                  <tr
                    key={file.id}
                    className="hover:bg-[#edf4fc] dark:hover:bg-[#1d3456] transition-colors"
                  >
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-2.5">
                        <span className={`px-2 py-0.5 rounded-md font-mono text-[11px] font-bold ${style.badgeBg}`}>
                          {file.fileType}
                        </span>
                        <Link
                          to={`/viewer/${file.id}`}
                          className="font-semibold text-[#0a192f] dark:text-[#e6f1ff] hover:text-[#FF4081]"
                        >
                          {file.title}
                        </Link>
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      <select
                        value={file.folderId || ''}
                        onChange={(e) => handleMoveFolder(file.id, e.target.value)}
                        className="px-2 py-1 rounded-lg border border-[#c5d6ec] dark:border-[#233554] bg-[#edf4fc] dark:bg-[#0a192f] text-xs text-[#0a192f] dark:text-[#e6f1ff]"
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
                        <span className="text-[#15803d] dark:text-[#64ffda] font-semibold">Selesai</span>
                      ) : file.status === 'IN_PROGRESS' ? (
                        <span className="text-[#B46E0D] dark:text-[#F6C06B] font-semibold">Diproses</span>
                      ) : (
                        <span className="text-[#324a6d] dark:text-[#a8b2d1]">Baru</span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-xs tabular-nums text-[#324a6d] dark:text-[#a8b2d1]">
                      {formatFileSize(file.fileSize)}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <div className="inline-flex items-center gap-2">
                        <Link
                          to={`/viewer/${file.id}`}
                          className="text-xs font-semibold text-[#0284c7] dark:text-[#64ffda] hover:underline"
                        >
                          Buka
                        </Link>
                        <button
                          type="button"
                          disabled={busyFileId === file.id}
                          onClick={() => handleToggleComplete(file)}
                          className={`px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer ${
                            isCompleted
                              ? 'bg-[#ecfdf5] dark:bg-[#0f3834] text-[#15803d] dark:text-[#64ffda]'
                              : 'bg-[#FF4081] text-white'
                          }`}
                        >
                          {isCompleted ? 'Tuntas' : 'Selesai'}
                        </button>
                        <button
                          type="button"
                          disabled={busyFileId === file.id}
                          onClick={() => handleDeleteFile(file)}
                          className="p-1.5 rounded-lg text-[#4a6285] dark:text-[#8892b0] hover:text-[#DC2626] hover:bg-[#edf4fc] dark:hover:bg-[#1d3456] cursor-pointer"
                          aria-label={`Hapus ${file.title}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        </>
      )}
    </div>
  );
}
