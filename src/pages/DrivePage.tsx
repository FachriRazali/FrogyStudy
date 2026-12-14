import React, { useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  BookOpen,
  CheckCircle2,
  Clock,
  FileImage,
  FilePlus2,
  FileText,
  FolderOpen,
  FolderPlus,
  Presentation,
  Search,
  Trash2,
  UploadCloud,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useLitWorkspace } from '../hooks/useLitWorkspace';
import { formatFileSize, formatRelativeDate } from '../lib/api';
import { getCourseColor } from '../lib/litStore';
import { FileStatus, FolderItem, StudyFile } from '../types';
import { Button, Card, SegmentedControl, Skeleton } from '../components/ui';

const FOLDER_COLORS = ['#2E2A88', '#FF6F61', '#9B1B30', '#2F8F6B', '#5E5B7A'];
const MAX_UPLOAD_MB = 25;

function getFileIcon(fileType: string) {
  switch (fileType) {
    case 'PDF':
      return { icon: FileText, tint: 'bg-[var(--urgent-50)] text-[var(--urgent)]' };
    case 'PPTX':
      return { icon: Presentation, tint: 'bg-[var(--action-50)] text-[var(--action-deep)]' };
    case 'IMAGE':
      return { icon: FileImage, tint: 'bg-[var(--brand-50)] text-[var(--brand)]' };
    default:
      return { icon: BookOpen, tint: 'bg-[var(--brand-50)] text-[var(--brand)]' };
  }
}

/**
 * Materi (/drive) — PRD LIT v0.2 §5.4
 * Course folders with color strips (from LMS + manual folders), search + status filter,
 * PDF/DOCX/PPTX/image/Markdown upload with visible size limit, quick note creator.
 */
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
    toggleFileComplete,
    deleteStudyFile,
  } = useApp();
  const { courses } = useLitWorkspace();

  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const activeFolderId = searchParams.get('folder') || 'all';

  const [statusFilter, setStatusFilter] = useState<'ALL' | FileStatus>('ALL');
  const [search, setSearch] = useState('');
  const [addingFolder, setAddingFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [newFolderColor, setNewFolderColor] = useState(FOLDER_COLORS[0]);
  const [creatingNote, setCreatingNote] = useState(false);
  const [noteTitle, setNoteTitle] = useState('');
  const [noteContent, setNoteContent] = useState('');
  const [uploading, setUploading] = useState(false);
  const [savingNote, setSavingNote] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Synced LMS courses that don't yet have a folder can be created with one click
  const unsyncedLmsCourses = useMemo(() => {
    const existingNames = new Set(folders.map((f) => f.name.toLowerCase()));
    return courses.filter((c) => !existingNames.has(c.code.toLowerCase()) && !existingNames.has(c.name.toLowerCase()));
  }, [courses, folders]);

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
      showToast('Folder mata kuliah dibuat', newFolderName.trim(), 'sage');
    } catch (err: any) {
      showToast('Gagal membuat folder', err?.message, 'error');
    }
  };

  const handleCreateLmsFolder = async (courseLabel: string) => {
    try {
      await createFolder(courseLabel, getCourseColor(courseLabel));
      showToast('Folder mata kuliah dibuat', courseLabel, 'sage');
    } catch (err: any) {
      showToast('Gagal membuat folder', err?.message, 'error');
    }
  };

  const handleDirectUpload = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setUploading(true);
    try {
      const targetFolderId = activeFolderId !== 'all' ? activeFolderId : null;
      for (let i = 0; i < fileList.length; i++) {
        const file = fileList[i];
        if (file.size > MAX_UPLOAD_MB * 1024 * 1024) {
          showToast(
            'File terlalu besar',
            `${file.name} melebihi batas ${MAX_UPLOAD_MB} MB.`,
            'error'
          );
          continue;
        }
        await uploadStudyFile(file, file.name.replace(/\.[^/.]+$/, ''), targetFolderId);
      }
    } catch (err: any) {
      showToast('Gagal mengunggah materi', err?.message, 'error');
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleCreateNote = async (e: React.FormEvent) => {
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
      if (created) navigate(`/viewer/${created.id}`);
    } catch (err: any) {
      showToast('Gagal membuat catatan', err?.message, 'error');
    } finally {
      setSavingNote(false);
    }
  };

  const handleDeleteFolder = async (folder: FolderItem, e: React.MouseEvent) => {
    e.stopPropagation();
    await deleteFolder(folder);
    if (activeFolderId === folder.id) selectFolder('all');
  };

  if (loadingUser) {
    return (
      <div className="space-y-5">
        <Skeleton className="h-12 w-48 rounded-[12px]" />
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          <Skeleton className="h-24 rounded-[12px]" />
          <Skeleton className="h-24 rounded-[12px]" />
          <Skeleton className="h-24 rounded-[12px]" />
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header + Single Coral CTA */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-display text-[26px] font-bold text-[var(--ink)]">Materi</h1>
          <p className="text-[13.5px] text-[var(--muted)] mt-0.5">
            PDF, DOCX, PPTX, gambar, dan catatan kuliahmu. Maks. {MAX_UPLOAD_MB} MB per file.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept=".pdf,.docx,.pptx,.md,.txt,image/*"
            onChange={(e) => void handleDirectUpload(e.target.files)}
            className="hidden"
          />
          <Button
            variant="secondary"
            size="sm"
            onClick={() => setCreatingNote((v) => !v)}
            leftIcon={<FilePlus2 className="w-4 h-4" />}
          >
            Catatan baru
          </Button>
          <Button
            variant="primary"
            size="sm"
            disabled={uploading}
            onClick={() => fileInputRef.current?.click()}
            leftIcon={<UploadCloud className="w-4 h-4" />}
          >
            {uploading ? 'Mengunggah...' : 'Unggah materi'}
          </Button>
        </div>
      </div>

      {/* Inline Quick Note Creator */}
      {creatingNote && (
        <Card padding="md" className="space-y-3 border-[var(--brand)]/30">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-[16px] font-bold text-[var(--ink)]">
              Buat catatan Markdown baru
            </h2>
            <button
              type="button"
              onClick={() => setCreatingNote(false)}
              className="p-1.5 rounded-full text-[var(--muted)] hover:bg-[var(--soft)] cursor-pointer"
              aria-label="Tutup"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <form onSubmit={handleCreateNote} className="space-y-3">
            <input
              type="text"
              required
              value={noteTitle}
              onChange={(e) => setNoteTitle(e.target.value)}
              placeholder="Judul catatan, mis. Ringkasan Bab 4 Graf"
              className="w-full min-h-[44px] px-3.5 rounded-[10px] border border-[var(--line)] bg-[var(--bg)] text-[14px] text-[var(--ink)]"
            />
            <textarea
              rows={3}
              value={noteContent}
              onChange={(e) => setNoteContent(e.target.value)}
              placeholder="Tulis catatan awal atau biarkan kosong untuk langsung mengetik di Pembaca..."
              className="w-full p-3.5 rounded-[10px] border border-[var(--line)] bg-[var(--bg)] text-[14px] text-[var(--ink)] resize-none"
            />
            <div className="flex justify-end gap-2">
              <Button variant="ghost" size="sm" onClick={() => setCreatingNote(false)}>
                Batal
              </Button>
              <Button variant="brand" size="sm" type="submit" disabled={savingNote}>
                {savingNote ? 'Menyimpan...' : 'Buat & buka'}
              </Button>
            </div>
          </form>
        </Card>
      )}

      {/* Course Folders with color strips */}
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-[16px] font-bold text-[var(--ink)]">
            Folder mata kuliah
          </h2>
          <button
            type="button"
            onClick={() => setAddingFolder((v) => !v)}
            className="inline-flex items-center gap-1 text-[13px] font-semibold text-[var(--brand)] hover:underline cursor-pointer"
          >
            <FolderPlus className="w-4 h-4" />
            <span>Folder baru</span>
          </button>
        </div>

        {addingFolder && (
          <Card padding="sm" className="space-y-3">
            <form onSubmit={handleCreateFolder} className="flex flex-wrap items-center gap-2.5">
              <input
                type="text"
                required
                value={newFolderName}
                onChange={(e) => setNewFolderName(e.target.value)}
                placeholder="Nama mata kuliah (mis. Struktur Data)"
                className="flex-1 min-w-[200px] min-h-[42px] px-3.5 rounded-[10px] border border-[var(--line)] bg-[var(--bg)] text-[14px] text-[var(--ink)]"
              />
              <div className="flex items-center gap-1.5">
                {FOLDER_COLORS.map((col) => (
                  <button
                    key={col}
                    type="button"
                    onClick={() => setNewFolderColor(col)}
                    aria-label={`Pilih warna ${col}`}
                    className={`w-7 h-7 rounded-full cursor-pointer transition-transform ${
                      newFolderColor === col ? 'ring-2 ring-offset-2 ring-[var(--brand)] scale-105' : ''
                    }`}
                    style={{ backgroundColor: col }}
                  />
                ))}
              </div>
              <Button variant="brand" size="sm" type="submit">
                Simpan
              </Button>
            </form>
          </Card>
        )}

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          {/* "Semua materi" card */}
          <button
            type="button"
            onClick={() => selectFolder('all')}
            className={`text-left rounded-[12px] p-4 border transition-colors cursor-pointer relative overflow-hidden ${
              activeFolderId === 'all'
                ? 'bg-[var(--brand-50)] border-[var(--brand)]'
                : 'bg-[var(--surface)] border-[var(--line)] hover:border-[var(--brand)]/40'
            }`}
          >
            <div className="h-1 absolute inset-x-0 top-0 bg-[var(--brand)]" />
            <div className="flex items-center justify-between gap-2 pt-1">
              <FolderOpen className="w-4 h-4 text-[var(--brand)]" />
              <span className="font-mono text-[12px] font-semibold tabular-nums text-[var(--muted)]">
                {allFiles.length}
              </span>
            </div>
            <p className="text-[14px] font-semibold text-[var(--ink)] mt-2 truncate">
              Semua materi
            </p>
            <p className="text-[12px] text-[var(--muted)] mt-0.5">
              {allFiles.length} file tersimpan
            </p>
          </button>

          {folders.map((folder) => {
            const active = activeFolderId === folder.id;
            const folderFiles = allFiles.filter((f) => f.folderId === folder.id);
            const latest = folderFiles[0]?.updatedAt;
            return (
              <div
                key={folder.id}
                role="button"
                tabIndex={0}
                onClick={() => selectFolder(folder.id)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') selectFolder(folder.id);
                }}
                className={`group text-left rounded-[12px] p-4 border transition-colors cursor-pointer relative overflow-hidden ${
                  active
                    ? 'bg-[var(--brand-50)] border-[var(--brand)]'
                    : 'bg-[var(--surface)] border-[var(--line)] hover:border-[var(--brand)]/40'
                }`}
              >
                <div
                  className="h-1 absolute inset-x-0 top-0"
                  style={{ backgroundColor: folder.color || '#2E2A88' }}
                />
                <div className="flex items-center justify-between gap-2 pt-1">
                  <span className="font-mono text-[12px] font-semibold tabular-nums text-[var(--muted)]">
                    {folderFiles.length} file
                  </span>
                  <button
                    type="button"
                    onClick={(e) => void handleDeleteFolder(folder, e)}
                    aria-label={`Hapus folder ${folder.name}`}
                    className="opacity-0 group-hover:opacity-100 focus:opacity-100 p-1 rounded-full text-[var(--muted)] hover:text-[var(--urgent)] hover:bg-[var(--urgent-50)] transition-all cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
                <p className="text-[14px] font-semibold text-[var(--ink)] mt-2 truncate">
                  {folder.name}
                </p>
                <p className="text-[11.5px] text-[var(--muted)] mt-0.5 truncate">
                  {latest ? `Dibuka ${formatRelativeDate(latest)}` : 'Belum ada file'}
                </p>
              </div>
            );
          })}
        </div>

        {/* One-click auto-create folder for synced LMS courses */}
        {unsyncedLmsCourses.length > 0 && (
          <div className="flex items-center gap-2 flex-wrap pt-1">
            <span className="text-[12px] text-[var(--muted)]">Buat folder dari LMS:</span>
            {unsyncedLmsCourses.slice(0, 4).map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => void handleCreateLmsFolder(c.code)}
                className="min-h-[34px] px-3 rounded-full bg-[var(--surface)] border border-dashed border-[var(--brand)]/40 text-[12px] font-semibold text-[var(--brand)] hover:bg-[var(--brand-50)] transition-colors cursor-pointer"
              >
                + {c.code}
              </button>
            ))}
          </div>
        )}
      </section>

      {/* Search + Status Filter */}
      <div className="flex flex-col sm:flex-row sm:items-center gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[var(--muted)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari judul materi atau jenis file..."
            className="w-full min-h-[44px] pl-10 pr-4 rounded-[12px] border border-[var(--line)] bg-[var(--surface)] text-[14px] text-[var(--ink)]"
          />
        </div>

        <SegmentedControl<'ALL' | FileStatus>
          size="sm"
          value={statusFilter}
          onChange={setStatusFilter}
          ariaLabel="Filter status materi"
          options={[
            { value: 'ALL', label: 'Semua' },
            { value: 'IN_PROGRESS', label: 'Dibaca' },
            { value: 'COMPLETED', label: 'Selesai' },
          ]}
        />
      </div>

      {/* Materials List */}
      {files.length === 0 ? (
        <Card padding="lg" className="text-center space-y-3">
          <p className="font-display text-[18px] font-bold text-[var(--ink)]">
            Belum ada materi di sini
          </p>
          <p className="text-[14px] text-[var(--muted)] max-w-sm mx-auto">
            Unggah slide kuliah (PDF/PPTX/DOCX) atau buat catatan baru untuk mulai membaca bersama pembantu AI.
          </p>
          <div className="pt-1">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => fileInputRef.current?.click()}
              leftIcon={<UploadCloud className="w-4 h-4" />}
            >
              Pilih file dari perangkat
            </Button>
          </div>
        </Card>
      ) : (
        <div className="rounded-[12px] border border-[var(--line)] bg-[var(--surface)] divide-y divide-[var(--line)] overflow-hidden">
          {files.map((file: StudyFile) => {
            const meta = getFileIcon(file.fileType);
            const Icon = meta.icon;
            return (
              <div
                key={file.id}
                onClick={() => navigate(`/viewer/${file.id}`)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') navigate(`/viewer/${file.id}`);
                }}
                className="flex items-center gap-3.5 px-4 py-3.5 hover:bg-[var(--bg)]/70 transition-colors cursor-pointer"
              >
                <div
                  className={`w-10 h-10 rounded-[10px] flex items-center justify-center shrink-0 ${meta.tint}`}
                >
                  <Icon className="w-5 h-5" />
                </div>

                <div className="min-w-0 flex-1 space-y-0.5">
                  <p className="text-[14.5px] font-semibold text-[var(--ink)] truncate">
                    {file.title}
                  </p>
                  <p className="text-[12px] text-[var(--muted)] font-mono tabular-nums truncate">
                    {file.fileType} · {formatFileSize(file.fileSize)}
                    {file.folderName ? ` · ${file.folderName}` : ''} ·{' '}
                    {formatRelativeDate(file.updatedAt)}
                  </p>
                </div>

                <div
                  className="flex items-center gap-1.5 shrink-0"
                  onClick={(e) => e.stopPropagation()}
                >
                  <button
                    type="button"
                    onClick={() => void toggleFileComplete(file)}
                    title={file.status === 'COMPLETED' ? 'Selesai dibaca' : 'Tandai selesai'}
                    aria-label="Ubah status selesai"
                    className={`inline-flex items-center justify-center w-9 h-9 rounded-full transition-colors cursor-pointer ${
                      file.status === 'COMPLETED'
                        ? 'text-[var(--success)] bg-[var(--success-50)]'
                        : 'text-[var(--muted)] hover:bg-[var(--soft)]'
                    }`}
                  >
                    {file.status === 'COMPLETED' ? (
                      <CheckCircle2 className="w-4 h-4" />
                    ) : (
                      <Clock className="w-4 h-4" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => void deleteStudyFile(file)}
                    title="Hapus materi"
                    aria-label="Hapus materi"
                    className="inline-flex items-center justify-center w-9 h-9 rounded-full text-[var(--muted)] hover:text-[var(--urgent)] hover:bg-[var(--urgent-50)] transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
