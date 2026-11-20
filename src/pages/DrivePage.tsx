import React, { useState, useMemo, useRef, useEffect } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  FolderPlus,
  Trash2,
  Search,
  LayoutGrid,
  List,
  UploadCloud,
  FileText,
  Image as ImageIcon,
  Clock,
  Circle,
  FilePlus2,
  X,
  MoreHorizontal,
  FolderInput,
  Plus,
} from 'lucide-react';
import { motion } from 'motion/react';
import { formatFileSize, formatRelativeDate } from '../lib/api';
import { fadeUp, stagger } from '../lib/motion';
import { APP_COPY } from '../lib/i18n';
import { useApp } from '../context/AppContext';
import { useReward } from '../context/RewardContext';
import { useReducedMotionPref } from '../context/MotionPreferencesContext';
import { useMascot } from '../context/MascotContext';
import { FileStatus, FolderItem, StudyFile } from '../types';
import {
  AnimatedCheck,
  Badge,
  Button,
  Card,
  CardSkeleton,
  EmptyState,
  PageHeader,
  SegmentedControl,
} from '../components/ui';

const FOLDER_COLORS = ['#2F9E6B', '#3B6FD6', '#EC5F8C', '#B7791F', '#7C5CBF'];

function getFileVisualStyle(fileType: string) {
  switch (fileType) {
    case 'PDF':
      return {
        badgeBg: 'bg-[var(--pink-light)] text-[var(--pink)]',
        label: 'PDF',
      };
    case 'MD':
    case 'TXT':
      return {
        badgeBg: 'bg-[var(--green-light)] text-[var(--green-dark)] dark:text-[var(--green)]',
        label: fileType,
      };
    case 'DOCX':
      return {
        badgeBg: 'bg-[var(--blue-light)] text-[var(--blue)]',
        label: 'DOCX',
      };
    case 'PPTX':
      return {
        badgeBg: 'bg-[var(--yellow-light)] text-[var(--yellow)]',
        label: 'PPTX',
      };
    default:
      return {
        badgeBg: 'bg-[var(--soft)] text-[var(--ink)]',
        label: fileType,
      };
  }
}

export function DrivePage() {
  const {
    folders,
    files: allFiles,
    loadingUser,
    language,
    showToast,
    createFolder,
    deleteFolder,
    uploadStudyFile,
    createQuickNote,
    moveFileFolder,
    toggleFileComplete,
    deleteStudyFile,
  } = useApp();

  const t = APP_COPY[language].drive;
  const navT = APP_COPY[language].nav;
  const isEn = language === 'en';
  const [searchParams, setSearchParams] = useSearchParams();
  const activeFolderId = searchParams.get('folder') || 'all';
  const navigate = useNavigate();

  const [statusFilter, setStatusFilter] = useState<'ALL' | FileStatus>('ALL');
  const [search, setSearch] = useState('');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [openMenuFileId, setOpenMenuFileId] = useState<string | null>(null);

  // New folder inline form
  const [addingFolder, setAddingFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [newFolderColor, setNewFolderColor] = useState('#2F9E6B');

  // Quick note creator inline form
  const [creatingNote, setCreatingNote] = useState(false);
  const [noteTitle, setNoteTitle] = useState('');
  const [noteContent, setNoteContent] = useState('');
  const [savingNote, setSavingNote] = useState(false);

  const { reward } = useReward();
  const reducedMotion = useReducedMotionPref();
  const { hopToElement, triggerReaction } = useMascot();

  // Drag & drop upload
  const [dragActive, setDragActive] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [busyFileId, setBusyFileId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const dropZoneRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!openMenuFileId) return;
    const closeMenu = () => setOpenMenuFileId(null);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenMenuFileId(null);
    };
    document.addEventListener('click', closeMenu);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('click', closeMenu);
      document.removeEventListener('keydown', onKey);
    };
  }, [openMenuFileId]);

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
      showToast(t.createFolderErr, err.message, 'error');
    }
  };

  const handleDeleteFolder = async (folder: FolderItem, e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      await deleteFolder(folder);
      if (activeFolderId === folder.id) selectFolder('all');
    } catch (err: any) {
      showToast(t.deleteFolderErr, err.message, 'error');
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
      showToast(t.uploadErr, err.message, 'error');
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
      showToast(t.createNoteErr, err.message, 'error');
    } finally {
      setSavingNote(false);
    }
  };

  const handleMoveFolder = async (fileId: string, nextFolderId: string) => {
    try {
      await moveFileFolder(fileId, nextFolderId || null);
    } catch (err: any) {
      showToast(t.moveErr, err.message, 'error');
    }
  };

  const handleToggleComplete = async (
    file: StudyFile,
    fromElement?: HTMLElement | null
  ) => {
    const wasCompleted = file.status === 'COMPLETED';
    setBusyFileId(file.id);
    try {
      await toggleFileComplete(file);
      if (!wasCompleted) {
        reward({
          coins: 20,
          xp: 50,
          fromElement: fromElement ?? null,
          withSmallConfetti: true,
        });
        triggerReaction('happy', 1800);
      }
    } catch (err: any) {
      showToast(t.statusErr, err.message, 'error');
    } finally {
      setBusyFileId(null);
    }
  };

  const handleDeleteFile = async (file: StudyFile) => {
    setBusyFileId(file.id);
    try {
      await deleteStudyFile(file);
    } catch (err: any) {
      showToast(t.deleteErr, err.message, 'error');
    } finally {
      setBusyFileId(null);
    }
  };

  const renderStatusBadge = (file: StudyFile) => {
    if (file.status === 'COMPLETED') {
      return (
        <Badge variant="green" dot>
          {t.statusDone}
        </Badge>
      );
    }
    if (file.status === 'IN_PROGRESS') {
      return (
        <Badge variant="yellow" dot>
          {t.statusProgress}
        </Badge>
      );
    }
    return (
      <Badge variant="neutral" dot>
        {t.statusNew}
      </Badge>
    );
  };

  return (
    <div
      className="space-y-6"
      onDragOver={(e) => {
        e.preventDefault();
        setDragActive(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setDragActive(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setDragActive(false);
        hopToElement(dropZoneRef.current);
        handleDirectUpload(e.dataTransfer.files);
      }}
    >
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept=".pdf,.doc,.docx,.ppt,.pptx,.png,.jpg,.jpeg,.webp,.txt,.md"
        className="hidden"
        onChange={(e) => handleDirectUpload(e.target.files)}
      />

      {/* Header + Secondary "+ Mata Kuliah" + Primary "Unggah Materi" */}
      <PageHeader
        title={t.title}
        subtitle={t.subtitle}
        action={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="secondary"
              size="md"
              onClick={() => setAddingFolder((v) => !v)}
              leftIcon={<Plus className="w-4 h-4" />}
            >
              {isEn ? 'Subject' : 'Mata Kuliah'}
            </Button>
            <Button
              variant="primary"
              size="md"
              disabled={uploading}
              onClick={() => fileInputRef.current?.click()}
              leftIcon={<UploadCloud className="w-4 h-4" />}
            >
              {uploading ? t.uploading : t.chooseFile}
            </Button>
          </div>
        }
      />

      {/* Large Search Box */}
      <div className="relative">
        <Search className="w-5 h-5 text-[var(--muted)] absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={t.searchPlaceholder}
          aria-label={t.searchPlaceholder}
          className="w-full min-h-[50px] pl-12 pr-10 rounded-[16px] border border-[var(--line)] bg-[var(--surface)] text-[15px] text-[var(--ink)] placeholder:text-[var(--muted)] focus:outline-none focus:border-[var(--green)] shadow-[var(--shadow-card)]"
        />
        {search && (
          <button
            type="button"
            onClick={() => setSearch('')}
            aria-label={isEn ? 'Clear search' : 'Hapus pencarian'}
            className="absolute right-3 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full text-[var(--muted)] hover:text-[var(--ink)] hover:bg-[var(--soft)] flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Subject Filter Chips */}
      <div className="space-y-3">
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
          <button
            type="button"
            onClick={() => selectFolder('all')}
            className={`inline-flex items-center gap-2 min-h-[40px] px-4 py-1.5 rounded-full border text-[13px] font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              activeFolderId === 'all'
                ? 'border-[var(--green)] bg-[var(--green-light)] text-[var(--green-dark)] dark:text-[var(--ink)]'
                : 'border-[var(--line)] bg-[var(--surface)] text-[var(--muted)] hover:text-[var(--ink)]'
            }`}
          >
            <span>{t.allMaterials}</span>
            <span className="tabular-nums opacity-75">{allFiles.length}</span>
          </button>

          {folders.map((folder) => {
            const isSelected = activeFolderId === folder.id;
            return (
              <div
                key={folder.id}
                onClick={() => selectFolder(folder.id)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    selectFolder(folder.id);
                  }
                }}
                className={`group inline-flex items-center gap-2 min-h-[40px] px-3.5 py-1.5 rounded-full border text-[13px] font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  isSelected
                    ? 'border-[var(--green)] bg-[var(--green-light)] text-[var(--green-dark)] dark:text-[var(--ink)]'
                    : 'border-[var(--line)] bg-[var(--surface)] text-[var(--muted)] hover:text-[var(--ink)]'
                }`}
              >
                <span
                  className="w-2.5 h-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: folder.color || 'var(--green)' }}
                />
                <span className="max-w-[140px] truncate">{folder.name}</span>
                <span className="tabular-nums opacity-70">{folder.fileCount}</span>
                <button
                  type="button"
                  onClick={(e) => handleDeleteFolder(folder, e)}
                  className="opacity-60 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100 p-1 rounded-full text-[var(--muted)] hover:text-[#DC2626] transition-opacity cursor-pointer"
                  aria-label={t.deleteFolderAria(folder.name)}
                  title={t.deleteFolderAria(folder.name)}
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
            );
          })}
        </div>

        {/* Inline Add Folder Form */}
        {addingFolder && (
          <Card padding="sm">
            <form
              onSubmit={handleCreateFolder}
              className="flex flex-col sm:flex-row sm:items-center gap-3"
            >
              <div className="flex items-center gap-2 flex-1 min-w-0">
                <FolderPlus className="w-4 h-4 text-[var(--green)] shrink-0" />
                <input
                  type="text"
                  autoFocus
                  value={newFolderName}
                  onChange={(e) => setNewFolderName(e.target.value)}
                  placeholder={t.folderPlaceholder}
                  className="flex-1 min-w-0 px-3.5 py-2.5 rounded-[12px] border border-[var(--line)] bg-[var(--soft)] text-[14px] text-[var(--ink)] focus:outline-none focus:border-[var(--green)]"
                />
              </div>
              <div className="flex items-center gap-2">
                {FOLDER_COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setNewFolderColor(c)}
                    className={`w-6 h-6 rounded-full cursor-pointer transition-transform ${
                      newFolderColor === c
                        ? 'scale-110 ring-2 ring-offset-2 ring-[var(--ink)]'
                        : ''
                    }`}
                    style={{ backgroundColor: c }}
                    aria-label={t.colorAria(c)}
                  />
                ))}
              </div>
              <div className="flex items-center gap-2">
                <Button type="submit" variant="primary" size="sm">
                  {t.saveFolderBtn}
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setAddingFolder(false)}
                >
                  {isEn ? 'Cancel' : 'Batal'}
                </Button>
              </div>
            </form>
          </Card>
        )}
      </div>

      {/* Clear Drop Zone & Quick Note Action */}
      <motion.div
        ref={dropZoneRef}
        animate={
          dragActive && !reducedMotion
            ? { scale: 1.015 }
            : { scale: 1 }
        }
        transition={{ duration: 0.16 }}
        className={`rounded-[20px] border-2 border-dashed p-5 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
          dragActive
            ? 'border-[var(--green)] bg-[var(--green-light)]/70 shadow-[0_0_0_4px_rgba(47,158,107,0.14)]'
            : 'border-[var(--line)] bg-[var(--surface)] hover:border-[var(--green)]/60'
        }`}
      >
        <div
          onClick={() => fileInputRef.current?.click()}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              fileInputRef.current?.click();
            }
          }}
          className="flex items-center gap-3.5 min-w-0 flex-1 cursor-pointer"
        >
          <span className="w-12 h-12 rounded-[14px] bg-[var(--blue-light)] text-[var(--blue)] flex items-center justify-center shrink-0">
            <UploadCloud className="w-6 h-6" />
          </span>
          <div className="min-w-0">
            <p className="text-[15px] font-semibold text-[var(--ink)]">{t.dropTitle}</p>
            <p className="text-[13px] text-[var(--muted)] truncate">{t.dropSub}</p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <Button
            variant="secondary"
            size="md"
            onClick={() => setCreatingNote((v) => !v)}
            leftIcon={<FilePlus2 className="w-4 h-4 text-[var(--green)]" />}
          >
            {creatingNote ? t.closeQuickEditor : t.newNoteBtn}
          </Button>
        </div>
      </motion.div>

      {/* Inline Quick Note Creator */}
      {creatingNote && (
        <Card padding="md">
          <form onSubmit={handleCreateQuickNote} className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-[17px] font-semibold text-[var(--ink)]">
                {t.newNoteModalTitle}
              </h2>
              <button
                type="button"
                onClick={() => setCreatingNote(false)}
                aria-label={isEn ? 'Close' : 'Tutup'}
                className="w-8 h-8 rounded-[10px] text-[var(--muted)] hover:text-[var(--ink)] hover:bg-[var(--soft)] flex items-center justify-center cursor-pointer"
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
              placeholder={t.noteTitlePlaceholder}
              className="w-full px-3.5 py-2.5 rounded-[12px] border border-[var(--line)] bg-[var(--soft)] text-[14px] text-[var(--ink)] focus:outline-none focus:border-[var(--green)]"
            />
            <textarea
              rows={3}
              value={noteContent}
              onChange={(e) => setNoteContent(e.target.value)}
              placeholder={t.noteContentPlaceholder}
              className="w-full px-3.5 py-2.5 rounded-[12px] border border-[var(--line)] bg-[var(--soft)] text-[14px] text-[var(--ink)] focus:outline-none focus:border-[var(--green)]"
            />
            <div className="flex justify-end">
              <Button type="submit" variant="primary" size="md" disabled={savingNote}>
                {savingNote ? t.saving : t.saveAndOpen}
              </Button>
            </div>
          </form>
        </Card>
      )}

      {/* Status Filter & Grid/List View Toggle */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="overflow-x-auto no-scrollbar">
          <SegmentedControl
            size="sm"
            value={statusFilter}
            onChange={(val) => setStatusFilter(val)}
            ariaLabel={isEn ? 'Filter by status' : 'Saring status belajar'}
            options={[
              { value: 'ALL', label: t.filters.ALL },
              { value: 'UNREAD', label: t.filters.UNREAD },
              { value: 'IN_PROGRESS', label: t.filters.IN_PROGRESS },
              { value: 'COMPLETED', label: t.filters.COMPLETED },
            ]}
          />
        </div>

        <div className="inline-flex items-center p-1 rounded-[12px] bg-[var(--soft)] border border-[var(--line)] self-end sm:self-auto shrink-0">
          <button
            type="button"
            onClick={() => setViewMode('grid')}
            className={`w-9 h-9 flex items-center justify-center rounded-[9px] transition-colors cursor-pointer ${
              viewMode === 'grid'
                ? 'bg-[var(--surface)] text-[var(--ink)] shadow-[var(--shadow-card)]'
                : 'text-[var(--muted)] hover:text-[var(--ink)]'
            }`}
            aria-label={t.gridAria}
          >
            <LayoutGrid className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setViewMode('list')}
            className={`w-9 h-9 flex items-center justify-center rounded-[9px] transition-colors cursor-pointer ${
              viewMode === 'list'
                ? 'bg-[var(--surface)] text-[var(--ink)] shadow-[var(--shadow-card)]'
                : 'text-[var(--muted)] hover:text-[var(--ink)]'
            }`}
            aria-label={t.listAria}
          >
            <List className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* File Collection */}
      {loadingUser ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {[1, 2, 3, 4, 5, 6].map((n) => (
            <CardSkeleton key={n} />
          ))}
        </div>
      ) : files.length === 0 ? (
        <EmptyState
          title={t.emptyTitle}
          description={t.emptySub}
          action={
            <Button
              variant="primary"
              size="md"
              onClick={() => fileInputRef.current?.click()}
              leftIcon={<UploadCloud className="w-4 h-4" />}
            >
              {t.chooseFile}
            </Button>
          }
        />
      ) : viewMode === 'grid' ? (
        <motion.div
          variants={reducedMotion ? undefined : stagger(0.035)}
          initial={reducedMotion ? false : 'hidden'}
          animate="visible"
          className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4"
        >
          {files.map((file) => {
            const isCompleted = file.status === 'COMPLETED';
            const style = getFileVisualStyle(file.fileType);
            const menuOpen = openMenuFileId === file.id;
            return (
              <motion.div key={file.id} variants={reducedMotion ? undefined : fadeUp}>
                <Card
                  padding="md"
                  hoverable
                  className="relative h-full flex flex-col justify-between gap-4"
                >
                <div className="flex items-start justify-between gap-3">
                  <Link
                    to={`/viewer/${file.id}`}
                    className="flex items-start gap-3 min-w-0 flex-1 group"
                  >
                    <div
                      className={`w-11 h-11 rounded-[12px] flex items-center justify-center shrink-0 text-[12px] font-bold ${style.badgeBg}`}
                    >
                      {file.fileType === 'IMAGE' ? (
                        <ImageIcon className="w-5 h-5" />
                      ) : (
                        style.label.slice(0, 4)
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="font-display text-[16px] font-semibold text-[var(--ink)] group-hover:text-[var(--green)] transition-colors line-clamp-2">
                        {file.title}
                      </p>
                      <p className="text-[13px] text-[var(--muted)] mt-1 tabular-nums truncate">
                        {file.folderName || t.noFolder} · {formatFileSize(file.fileSize)}
                      </p>
                    </div>
                  </Link>

                  <div className="relative shrink-0" onClick={(e) => e.stopPropagation()}>
                    <button
                      type="button"
                      onClick={() => setOpenMenuFileId(menuOpen ? null : file.id)}
                      className="w-9 h-9 flex items-center justify-center rounded-[10px] text-[var(--muted)] hover:text-[var(--ink)] hover:bg-[var(--soft)] cursor-pointer"
                      aria-label={navT.moreActions}
                    >
                      <MoreHorizontal className="w-4 h-4" />
                    </button>

                    {menuOpen && (
                      <div className="absolute right-0 top-full mt-1 w-56 rounded-[16px] border border-[var(--line)] bg-[var(--surface)] p-2 shadow-[var(--shadow-soft)] z-30 space-y-1.5">
                        <button
                          type="button"
                          disabled={busyFileId === file.id}
                          onClick={(e) => {
                            const btnEl = e.currentTarget;
                            setOpenMenuFileId(null);
                            void handleToggleComplete(file, btnEl);
                          }}
                          className="w-full flex items-center gap-2 px-3 py-2 rounded-[10px] text-[13px] font-medium text-[var(--ink)] hover:bg-[var(--soft)] cursor-pointer"
                        >
                          <AnimatedCheck checked={isCompleted} size={16} className="text-[var(--green)]" />
                          <span>{isCompleted ? navT.uncompleteAction : navT.completeAction}</span>
                        </button>

                        <div className="px-3 py-2 space-y-1.5 border-t border-[var(--line)]">
                          <label className="flex items-center gap-1.5 text-[12px] font-semibold text-[var(--muted)]">
                            <FolderInput className="w-3.5 h-3.5" />
                            <span>{navT.moveFolder}</span>
                          </label>
                          <select
                            value={file.folderId || ''}
                            onChange={(e) => {
                              handleMoveFolder(file.id, e.target.value);
                              setOpenMenuFileId(null);
                            }}
                            aria-label={t.folderSelectAria(file.title)}
                            className="w-full px-2.5 py-2 rounded-[10px] border border-[var(--line)] bg-[var(--soft)] text-[13px] text-[var(--ink)]"
                          >
                            <option value="">{t.noFolder}</option>
                            {folders.map((f) => (
                              <option key={f.id} value={f.id}>
                                {f.name}
                              </option>
                            ))}
                          </select>
                        </div>

                        <button
                          type="button"
                          disabled={busyFileId === file.id}
                          onClick={() => {
                            setOpenMenuFileId(null);
                            handleDeleteFile(file);
                          }}
                          className="w-full flex items-center gap-2 px-3 py-2 rounded-[10px] text-[13px] font-semibold text-[#DC2626] hover:bg-[#DC2626]/10 cursor-pointer border-t border-[var(--line)]"
                        >
                          <Trash2 className="w-4 h-4" />
                          <span>{t.deleteAria(file.title).split(' ')[0]}</span>
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                <div className="pt-3 border-t border-[var(--line)] flex items-center justify-between gap-2 text-[13px]">
                  {renderStatusBadge(file)}
                  <span className="text-[12px] text-[var(--muted)] tabular-nums">
                    {formatRelativeDate(file.updatedAt, language)}
                  </span>
                </div>
                </Card>
              </motion.div>
            );
          })}
        </motion.div>
      ) : (
        <Card padding="none" className="divide-y divide-[var(--line)] overflow-visible">
          {files.map((file) => {
            const isCompleted = file.status === 'COMPLETED';
            const style = getFileVisualStyle(file.fileType);
            const menuOpen = openMenuFileId === file.id;
            return (
              <div
                key={file.id}
                className="px-4 sm:px-5 py-3.5 flex items-center justify-between gap-3 hover:bg-[var(--soft)]/60 transition-colors"
              >
                <Link
                  to={`/viewer/${file.id}`}
                  className="flex items-center gap-3.5 min-w-0 flex-1 group"
                >
                  <span
                    className={`w-10 h-10 rounded-[12px] flex items-center justify-center text-[11px] font-bold shrink-0 ${style.badgeBg}`}
                  >
                    {file.fileType.slice(0, 4)}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-[15px] font-semibold text-[var(--ink)] group-hover:text-[var(--green)] truncate">
                      {file.title}
                    </p>
                    <p className="text-[13px] text-[var(--muted)] truncate tabular-nums">
                      {file.folderName || t.noFolder} · {formatFileSize(file.fileSize)} ·{' '}
                      {formatRelativeDate(file.updatedAt, language)}
                    </p>
                  </div>
                </Link>

                <div className="hidden sm:block shrink-0">{renderStatusBadge(file)}</div>

                <div
                  className="flex items-center gap-1 shrink-0"
                  onClick={(e) => e.stopPropagation()}
                >
                  <button
                    type="button"
                    disabled={busyFileId === file.id}
                    onClick={(e) => handleToggleComplete(file, e.currentTarget)}
                    title={isCompleted ? navT.uncompleteAction : navT.completeAction}
                    aria-label={isCompleted ? navT.uncompleteAction : navT.completeAction}
                    className={`w-9 h-9 flex items-center justify-center rounded-[10px] transition-colors cursor-pointer ${
                      isCompleted
                        ? 'text-[var(--green)] bg-[var(--green-light)]'
                        : 'text-[var(--muted)] hover:text-[var(--ink)] hover:bg-[var(--soft)]'
                    }`}
                  >
                    <AnimatedCheck checked={isCompleted} size={17} />
                  </button>

                  <div className="relative">
                    <button
                      type="button"
                      onClick={() => setOpenMenuFileId(menuOpen ? null : file.id)}
                      className="w-9 h-9 flex items-center justify-center rounded-[10px] text-[var(--muted)] hover:text-[var(--ink)] hover:bg-[var(--soft)] cursor-pointer"
                      aria-label={navT.moreActions}
                    >
                      <MoreHorizontal className="w-4 h-4" />
                    </button>

                    {menuOpen && (
                      <div className="absolute right-0 top-full mt-1 w-56 rounded-[16px] border border-[var(--line)] bg-[var(--surface)] p-2 shadow-[var(--shadow-soft)] z-30 space-y-1.5">
                        <div className="px-3 py-1.5 space-y-1">
                          <label className="flex items-center gap-1.5 text-[12px] font-semibold text-[var(--muted)]">
                            <FolderInput className="w-3.5 h-3.5" />
                            <span>{navT.moveFolder}</span>
                          </label>
                          <select
                            value={file.folderId || ''}
                            onChange={(e) => {
                              handleMoveFolder(file.id, e.target.value);
                              setOpenMenuFileId(null);
                            }}
                            className="w-full px-2.5 py-2 rounded-[10px] border border-[var(--line)] bg-[var(--soft)] text-[13px] text-[var(--ink)]"
                          >
                            <option value="">{t.noFolder}</option>
                            {folders.map((f) => (
                              <option key={f.id} value={f.id}>
                                {f.name}
                              </option>
                            ))}
                          </select>
                        </div>

                        <button
                          type="button"
                          disabled={busyFileId === file.id}
                          onClick={() => {
                            setOpenMenuFileId(null);
                            handleDeleteFile(file);
                          }}
                          className="w-full flex items-center gap-2 px-3 py-2 rounded-[10px] text-[13px] font-semibold text-[#DC2626] hover:bg-[#DC2626]/10 cursor-pointer border-t border-[var(--line)]"
                        >
                          <Trash2 className="w-4 h-4" />
                          <span>{t.deleteAria(file.title).split(' ')[0]}</span>
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </Card>
      )}
    </div>
  );
}
