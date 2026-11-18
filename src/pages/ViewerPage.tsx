import React, { useState, useEffect, useRef, useMemo } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  CheckCircle2,
  Download,
  Save,
  Eye,
  Edit3,
  RefreshCw,
  PenTool,
  Highlighter,
  Eraser,
  MousePointer2,
  Tablet,
  Undo2,
  Trash2,
  FilePlus,
  Columns2,
  Bold,
  Heading1,
  Heading2,
  List,
  CheckSquare,
  FileDown,
} from 'lucide-react';
import { formatFileSize } from '../lib/api';
import { useApp } from '../context/AppContext';
import { FrogyMascot } from '../components/FrogyMascot';
import { InkCanvas } from '../components/InkCanvas';
import { MaterialRenderer, renderMarkdownBlocks } from '../components/MaterialRenderer';
import {
  downloadStudyFile,
  inferMimeFromFileType,
  makeSafeFilename,
  saveFileBlobToFirestore,
  saveFileBlobToIdb,
  triggerBlobDownload,
} from '../lib/fileBlobStore';
import { exportAnnotatedPdf } from '../lib/documentRenderers';
import {
  createDefaultNotePage,
  deleteWorkspacePage,
  loadWorkspacePages,
  makeWorkspacePageId,
  saveWorkspacePage,
} from '../lib/workspaceStore';
import { InkStroke, InkTool, PaperStyle, WorkspacePage } from '../types';

const MOTIVATIONS = [
  'Sedikit demi sedikit menjadi bukit! Tulis atau coret 3 poin paling penting dari materi sebelah kanan.',
  'Gunakan Mode iPad untuk menulis dengan Apple Pencil sambil tetap menggulir materi dengan satu jari.',
  'Fokus 15 menit lagi! Catatan dan coretanmu otomatis tersimpan ke database.',
  'Jika materi berupa PDF, kamu bisa menyelipkan halaman kosong tambahan untuk mengerjakan latihan soal!',
];

const INK_COLORS = [
  { label: 'Hitam Tinta', value: '#1F1D1A' },
  { label: 'Biru Pena', value: '#2563EB' },
  { label: 'Pink Frogy', value: '#FF4081' },
  { label: 'Hijau Sage', value: '#3E7B58' },
  { label: 'Oranye', value: '#EA580C' },
  { label: 'Ungu', value: '#7C5CBF' },
  { label: 'Kuning Stabilo', value: '#FACC15' },
];

const PAPER_STYLES: Array<{ key: PaperStyle; label: string }> = [
  { key: 'blank', label: 'Polos' },
  { key: 'lined', label: 'Bergaris' },
  { key: 'grid', label: 'Kotak' },
  { key: 'dot', label: 'Titik' },
];

function detectIsIpad(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  return /iPad/i.test(ua) || (/Macintosh/i.test(ua) && navigator.maxTouchPoints > 1);
}

export function ViewerPage() {
  const { fileId } = useParams<{ fileId: string }>();
  const {
    user,
    files,
    loadingUser,
    firebaseUser,
    localBackendAvailable,
    saveFileNotes,
    toggleFileComplete,
    showToast,
  } = useApp();

  const file = files.find((f) => f.id === fileId) || null;
  const uid = firebaseUser?.uid || null;

  // Text Notes (Left GDocs Pane)
  const [notes, setNotes] = useState('');
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved'>('idle');
  const [leftSpaceMode, setLeftSpaceMode] = useState<'hybrid' | 'text' | 'canvas'>('hybrid');
  const [textTab, setTextTab] = useState<'edit' | 'preview'>('edit');
  const [paperStyle, setPaperStyle] = useState<PaperStyle>('lined');

  // Split Ratio (Left Blank Space : Right Material)
  const [splitRatio, setSplitRatio] = useState<'even' | 'notes-wide' | 'material-wide'>('even');

  // Drawing & iPad Apple Pencil State
  const [ipadMode, setIpadMode] = useState<boolean>(() => detectIsIpad());
  const [applePencilOnly, setApplePencilOnly] = useState<boolean>(true);
  const [tool, setTool] = useState<InkTool>(() => (detectIsIpad() ? 'pen' : 'cursor'));
  const [inkColor, setInkColor] = useState('#1F1D1A');
  const [strokeWidth, setStrokeWidth] = useState(2.5);

  // Multi-page Notebook & Material Annotations State
  const [workspacePages, setWorkspacePages] = useState<WorkspacePage[]>([]);
  const [activePageId, setActivePageId] = useState<string | null>(null);
  const [undoHistory, setUndoHistory] = useState<Array<{ pageId: string; prevStrokes: InkStroke[] }>>([]);
  const [inkSaveState, setInkSaveState] = useState<'idle' | 'saving' | 'saved'>('idle');

  // PDF Export & Reupload tracking
  const [loadedPdfBuffer, setLoadedPdfBuffer] = useState<ArrayBuffer | null>(null);
  const [pdfPageCount, setPdfPageCount] = useState(0);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [materialReloadTick, setMaterialReloadTick] = useState(0);

  const [completing, setCompleting] = useState(false);
  const [quoteIdx, setQuoteIdx] = useState(0);

  const hydratedFileIdRef = useRef<string | null>(null);
  const lastSavedNotesRef = useRef<string>('');
  const saveTimerRef = useRef<number | null>(null);
  const inkSaveTimersRef = useRef<Record<string, number>>({});
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const isLikelyIpad = useMemo(() => detectIsIpad(), []);

  // Hydrate text notes & workspace pages when opening a file
  useEffect(() => {
    if (!file) return;
    if (hydratedFileIdRef.current !== file.id) {
      hydratedFileIdRef.current = file.id;
      const initialNotes =
        file.fileType === 'MD' ? file.notes || file.contentText || '' : file.notes || '';
      lastSavedNotesRef.current = initialNotes;
      setNotes(initialNotes);
      setSaveState('idle');
      setUndoHistory([]);
      setLoadedPdfBuffer(null);
      setPdfPageCount(0);

      let active = true;
      loadWorkspacePages(file.id, uid, localBackendAvailable).then((pages) => {
        if (!active) return;
        const notePages = pages.filter((p) => p.target === 'note');
        const normalized =
          notePages.length > 0
            ? pages
            : [createDefaultNotePage(file.id, uid || file.userId), ...pages];
        setWorkspacePages(normalized);
        const firstNote = normalized.find((p) => p.target === 'note');
        if (firstNote) {
          setActivePageId(firstNote.id);
          setPaperStyle(firstNote.paperStyle || 'lined');
        }
      });

      return () => {
        active = false;
      };
    }
  }, [file?.id, uid, localBackendAvailable]);

  const persistNotes = async (textToSave: string) => {
    if (!file) return;
    setSaveState('saving');
    try {
      await saveFileNotes(file, textToSave);
      lastSavedNotesRef.current = textToSave;
      setSaveState('saved');
    } catch {
      setSaveState('idle');
    }
  };

  // Debounced autosave for text notes
  useEffect(() => {
    if (!file || hydratedFileIdRef.current !== file.id) return;
    if (notes === lastSavedNotesRef.current) return;
    if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    setSaveState('idle');
    saveTimerRef.current = window.setTimeout(() => {
      persistNotes(notes);
    }, 900);
    return () => {
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    };
  }, [notes, file?.id]);

  // Helper: schedule workspace page persistence
  const schedulePageSave = (updatedPage: WorkspacePage, allPagesSnapshot: WorkspacePage[]) => {
    if (!file) return;
    setInkSaveState('saving');
    if (inkSaveTimersRef.current[updatedPage.id]) {
      window.clearTimeout(inkSaveTimersRef.current[updatedPage.id]);
    }
    inkSaveTimersRef.current[updatedPage.id] = window.setTimeout(async () => {
      try {
        await saveWorkspacePage(
          file.id,
          updatedPage,
          allPagesSnapshot,
          uid,
          localBackendAvailable
        );
        setInkSaveState('saved');
      } catch {
        setInkSaveState('idle');
      }
    }, 650);
  };

  const handleUpdatePageStrokes = (targetPage: WorkspacePage, nextStrokes: InkStroke[]) => {
    if (!file) return;
    setActivePageId(targetPage.id);

    setWorkspacePages((prev) => {
      const exists = prev.some((p) => p.id === targetPage.id);
      const prevStrokes = exists
        ? prev.find((p) => p.id === targetPage.id)!.strokes
        : targetPage.strokes;

      if (prevStrokes.length !== nextStrokes.length) {
        setUndoHistory((hist) => [
          ...hist.slice(-39),
          { pageId: targetPage.id, prevStrokes },
        ]);
      }

      const updatedPage: WorkspacePage = {
        ...targetPage,
        userId: uid || file.userId,
        strokes: nextStrokes,
      };
      const nextPages = exists
        ? prev.map((p) => (p.id === targetPage.id ? updatedPage : p))
        : [...prev, updatedPage];

      schedulePageSave(updatedPage, nextPages);
      return nextPages;
    });
  };

  const handleAddNotePage = () => {
    if (!file) return;
    const notePages = workspacePages.filter((p) => p.target === 'note');
    const nextOrder = notePages.length > 0 ? Math.max(...notePages.map((p) => p.orderIndex)) + 1 : 0;
    const newPage: WorkspacePage = {
      id: makeWorkspacePageId('note_pg'),
      fileId: file.id,
      userId: uid || file.userId,
      target: 'note',
      orderIndex: nextOrder,
      afterPdfPage: 0,
      pdfPageNumber: 0,
      paperStyle,
      strokes: [],
    };
    const nextPages = [...workspacePages, newPage];
    setWorkspacePages(nextPages);
    setActivePageId(newPage.id);
    if (tool === 'cursor') setTool('pen');
    if (leftSpaceMode === 'text') setLeftSpaceMode('canvas');
    schedulePageSave(newPage, nextPages);
    showToast('Halaman kosong ditambahkan ke Ruang Catatan', undefined, 'sage');
  };

  const handleDeletePage = async (pageId: string) => {
    if (!file) return;
    const target = workspacePages.find((p) => p.id === pageId);
    if (!target) return;
    if (target.target === 'note' && workspacePages.filter((p) => p.target === 'note').length <= 1) {
      // Clear strokes instead of deleting the last note page
      handleUpdatePageStrokes(target, []);
      return;
    }
    const remaining = workspacePages.filter((p) => p.id !== pageId);
    setWorkspacePages(remaining);
    if (activePageId === pageId) {
      const fallback = remaining.find((p) => p.target === 'note') || remaining[0] || null;
      setActivePageId(fallback?.id || null);
    }
    await deleteWorkspacePage(file.id, pageId, remaining, uid, localBackendAvailable);
    showToast('Halaman dihapus', undefined, 'sage');
  };

  const handleChangeNotePaperStyle = (nextStyle: PaperStyle) => {
    setPaperStyle(nextStyle);
    if (!file) return;
    setWorkspacePages((prev) =>
      prev.map((p) => {
        if (p.target !== 'note') return p;
        const updated = { ...p, paperStyle: nextStyle };
        schedulePageSave(updated, prev.map((x) => (x.id === p.id ? updated : x)));
        return updated;
      })
    );
  };

  const handleAddPdfBlankPage = (afterPdfPage: number, style: PaperStyle) => {
    if (!file) return;
    const existingAfter = workspacePages.filter(
      (p) => p.target === 'material' && p.pdfPageNumber === 0 && p.afterPdfPage === afterPdfPage
    );
    const newPage: WorkspacePage = {
      id: makeWorkspacePageId('pdf_pg'),
      fileId: file.id,
      userId: uid || file.userId,
      target: 'material',
      orderIndex: afterPdfPage * 10 + existingAfter.length + 1,
      afterPdfPage,
      pdfPageNumber: 0,
      paperStyle: style,
      strokes: [],
    };
    const nextPages = [...workspacePages, newPage];
    setWorkspacePages(nextPages);
    setActivePageId(newPage.id);
    if (tool === 'cursor') setTool('pen');
    schedulePageSave(newPage, nextPages);
    showToast(`Halaman PDF baru ditambahkan setelah Hal. ${afterPdfPage}`, undefined, 'sage');
  };

  const handleUndo = () => {
    const last = undoHistory[undoHistory.length - 1];
    if (!last || !file) return;
    setUndoHistory((h) => h.slice(0, -1));
    setWorkspacePages((prev) => {
      const target = prev.find((p) => p.id === last.pageId);
      if (!target) return prev;
      const updated = { ...target, strokes: last.prevStrokes };
      const nextPages = prev.map((p) => (p.id === last.pageId ? updated : p));
      schedulePageSave(updated, nextPages);
      return nextPages;
    });
  };

  const handleClearActivePage = () => {
    if (!activePageId) return;
    const target = workspacePages.find((p) => p.id === activePageId);
    if (!target || target.strokes.length === 0) return;
    handleUpdatePageStrokes(target, []);
    showToast('Coretan pada halaman aktif dibersihkan', undefined, 'sage');
  };

  const toggleIpadMode = () => {
    setIpadMode((prev) => {
      const next = !prev;
      if (next) {
        if (tool === 'cursor') setTool('pen');
        setApplePencilOnly(true);
        showToast(
          'Mode iPad (Apple Pencil) Aktif!',
          'Tulis langsung dengan Apple Pencil · Anti-telapak aktif, 1 jari tetap bisa scroll',
          'pink'
        );
      } else {
        showToast('Mode iPad dimatikan', 'Kembali ke mode pointer standar', 'sage');
      }
      return next;
    });
  };

  const handleSelectTool = (nextTool: InkTool) => {
    setTool(nextTool);
    if (nextTool === 'highlighter' && inkColor === '#1F1D1A') {
      setInkColor('#FACC15');
    } else if (nextTool === 'pen' && inkColor === '#FACC15') {
      setInkColor('#1F1D1A');
    }
  };

  const insertMarkdownFormat = (prefix: string, suffix = '') => {
    const el = textareaRef.current;
    if (!el) {
      setNotes((prev) => `${prev}${prev.endsWith('\n') || !prev ? '' : '\n'}${prefix}`);
      return;
    }
    const start = el.selectionStart || 0;
    const end = el.selectionEnd || 0;
    const selected = notes.slice(start, end);
    const replacement = `${prefix}${selected}${suffix}`;
    const next = notes.slice(0, start) + replacement + notes.slice(end);
    setNotes(next);
    window.requestAnimationFrame(() => {
      el.focus();
      const cursorPos = start + prefix.length + selected.length;
      el.setSelectionRange(cursorPos, cursorPos);
    });
  };

  const handleDownloadOriginal = async () => {
    if (!file || downloading) return;
    setDownloading(true);
    try {
      const res = await downloadStudyFile(file, file.fileType === 'MD' ? notes : undefined, uid);
      if (res.mode === 'fallback_markdown') {
        showToast(
          `Diunduh sebagai ${res.filename}`,
          'File biner asli belum tersimpan di perangkat ini; catatan Markdown diekspor.',
          'sage'
        );
      } else {
        showToast(`Berhasil mengunduh ${res.filename}`, undefined, 'sage');
      }
    } catch (err: any) {
      showToast('Gagal mengunduh file', err?.message || 'Coba ulangi kembali', 'error');
    } finally {
      setDownloading(false);
    }
  };

  const handleDownloadPersonalNotes = () => {
    if (!file) return;
    const mdContent =
      notes.trim() || `# Catatan: ${file.title}\n\nBelum ada catatan teks yang ditulis.\n`;
    const filename = makeSafeFilename(`${file.title}-catatan`, 'md');
    triggerBlobDownload(new Blob([mdContent], { type: 'text/markdown;charset=utf-8' }), filename);
    showToast(`Catatan diunduh: ${filename}`, undefined, 'sage');
  };

  const handleExportPdfWithExtras = async () => {
    if (!file || file.fileType !== 'PDF' || exportingPdf) return;
    setExportingPdf(true);
    try {
      const materialOnly = workspacePages.filter((p) => p.target === 'material');
      const total = Math.max(1, pdfPageCount);
      const plan: Array<{
        kind: 'pdf' | 'blank';
        pdfPageNum?: number;
        paperStyle: PaperStyle;
        strokes: InkStroke[];
      }> = [];

      for (let i = 1; i <= total; i++) {
        const overlay = materialOnly.find((p) => p.pdfPageNumber === i && p.afterPdfPage === 0);
        plan.push({
          kind: 'pdf',
          pdfPageNum: i,
          paperStyle: 'blank',
          strokes: overlay?.strokes || [],
        });

        const inserted = materialOnly
          .filter((p) => p.pdfPageNumber === 0 && p.afterPdfPage === i)
          .sort((a, b) => a.orderIndex - b.orderIndex);
        for (const extra of inserted) {
          plan.push({
            kind: 'blank',
            paperStyle: extra.paperStyle,
            strokes: extra.strokes,
          });
        }
      }

      const filename = await exportAnnotatedPdf(loadedPdfBuffer, file.title, plan);
      showToast(`PDF + Halaman Tambahan diekspor: ${filename}`, undefined, 'pink');
    } catch (err: any) {
      showToast('Gagal mengekspor PDF', err?.message || 'Pastikan file PDF sudah termuat', 'error');
    } finally {
      setExportingPdf(false);
    }
  };

  const handleReuploadBinary = async (picked: File) => {
    if (!file) return;
    try {
      const buf = await picked.arrayBuffer();
      const mime = picked.type || inferMimeFromFileType(file.fileType);
      await saveFileBlobToIdb(file.id, buf, mime, picked.name);
      if (uid) {
        await saveFileBlobToFirestore(uid, file.id, buf, mime, picked.name);
      }
      setMaterialReloadTick((t) => t + 1);
      showToast(`File ${file.fileType} dimuat & disimpan permanen!`, picked.name, 'sage');
    } catch (err: any) {
      showToast('Gagal memuat file', err?.message, 'error');
    }
  };

  const handleMarkComplete = async () => {
    if (!file || completing) return;
    setCompleting(true);
    try {
      await toggleFileComplete(file);
    } catch (err: any) {
      showToast('Gagal memperbarui status', err.message, 'error');
    } finally {
      setCompleting(false);
    }
  };

  if (loadingUser) {
    return (
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 animate-pulse">
        <div className="lg:col-span-6 h-[75vh] rounded-2xl bg-[#EAE6DE] dark:bg-[#26221F]" />
        <div className="lg:col-span-6 h-[75vh] rounded-2xl bg-[#EAE6DE] dark:bg-[#26221F]" />
      </div>
    );
  }

  if (!file) {
    return (
      <div className="rounded-2xl border border-[#E6E2DA] dark:border-[#342F2A] bg-white dark:bg-[#24201D] p-12 text-center">
        <h2 className="font-display text-lg font-bold">File materi tidak ditemukan</h2>
        <Link
          to="/drive"
          className="mt-4 inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#839174] text-white text-sm font-semibold"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Kembali ke Study Drive</span>
        </Link>
      </div>
    );
  }

  const isCompleted = file.status === 'COMPLETED';
  const notePages = workspacePages
    .filter((p) => p.target === 'note')
    .sort((a, b) => a.orderIndex - b.orderIndex);
  const materialPages = workspacePages.filter((p) => p.target === 'material');

  const leftColSpan =
    splitRatio === 'notes-wide'
      ? 'lg:col-span-7'
      : splitRatio === 'material-wide'
        ? 'lg:col-span-5'
        : 'lg:col-span-6';
  const rightColSpan =
    splitRatio === 'notes-wide'
      ? 'lg:col-span-5'
      : splitRatio === 'material-wide'
        ? 'lg:col-span-7'
        : 'lg:col-span-6';

  return (
    <div className="space-y-4">
      {/* Studio Header Bar */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3.5 pb-3.5 border-b border-[#E6E2DA] dark:border-[#342F2A]">
        <div className="min-w-0">
          <Link
            to="/drive"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#5F6E51] dark:text-[#A5B694] hover:underline mb-1"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Kembali ke Study Drive</span>
          </Link>
          <h1 className="font-display text-xl sm:text-2xl font-bold text-[#1F1D1A] dark:text-[#F4F1EC] truncate">
            {file.title}
          </h1>
          <p className="text-xs text-[#6B655D] dark:text-[#9E968C] mt-0.5 font-mono tabular-nums">
            {file.folderName || 'Tanpa Folder'} · {file.fileType} · {formatFileSize(file.fileSize)}
            {pdfPageCount > 0 ? ` · ${pdfPageCount} hal PDF` : ''}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0 flex-wrap">
          {/* Dedicated iPad / Apple Pencil Activation Button */}
          <button
            type="button"
            onClick={toggleIpadMode}
            className={`inline-flex items-center gap-2 min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-bold transition-all whitespace-nowrap cursor-pointer border ${
              ipadMode
                ? 'bg-[#2B8A9E] border-[#2B8A9E] text-white shadow-sm'
                : 'bg-white dark:bg-[#24201D] border-[#2B8A9E]/45 text-[#1F6A7A] dark:text-[#7CD0E2] hover:bg-[#EDF6F8] dark:hover:bg-[#1D282B]'
            }`}
          >
            <Tablet className="w-4 h-4 shrink-0" />
            <span>
              {ipadMode
                ? 'Mode iPad (Apple Pencil): AKTIF'
                : isLikelyIpad
                  ? 'Aktifkan Mode iPad (Apple Pencil)'
                  : 'Mode iPad / Apple Pencil'}
            </span>
          </button>

          {/* Split Ratio Control */}
          <div className="hidden lg:inline-flex items-center p-1 rounded-xl bg-[#EFECE5] dark:bg-[#26221F]">
            <Columns2 className="w-3.5 h-3.5 text-[#6B655D] mx-1.5" />
            {(
              [
                ['even', '50:50'],
                ['notes-wide', 'Lebar Catatan'],
                ['material-wide', 'Lebar Materi'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setSplitRatio(key)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  splitRatio === key
                    ? 'bg-white dark:bg-[#35302B] text-[#1F1D1A] dark:text-[#F4F1EC] shadow-xs'
                    : 'text-[#6B655D] dark:text-[#9E968C]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <button
            type="button"
            disabled={downloading}
            onClick={handleDownloadOriginal}
            className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 py-2 rounded-xl border border-[#DFDBD2] dark:border-[#3A3530] bg-white dark:bg-[#24201D] text-xs font-semibold text-[#3D3934] dark:text-[#E5DFD7] hover:border-[#839174] transition-colors whitespace-nowrap cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{downloading ? 'Menyiapkan...' : `Unduh ${file.fileType}`}</span>
          </button>

          {file.fileType === 'PDF' && (
            <button
              type="button"
              disabled={exportingPdf}
              onClick={handleExportPdfWithExtras}
              className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 py-2 rounded-xl border border-[#2B8A9E]/40 bg-[#EDF6F8] dark:bg-[#1D282B] text-xs font-semibold text-[#154B57] dark:text-[#9BE2F0] hover:border-[#2B8A9E] transition-colors whitespace-nowrap cursor-pointer"
            >
              <FileDown className="w-3.5 h-3.5" />
              <span>{exportingPdf ? 'Mengekspor...' : 'Ekspor PDF (+Coretan)'}</span>
            </button>
          )}

          <button
            type="button"
            disabled={completing}
            onClick={handleMarkComplete}
            className={`inline-flex items-center gap-2 min-h-[40px] px-4 py-2 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
              isCompleted
                ? 'bg-[#839174] text-white hover:bg-[#6E7C60]'
                : 'bg-[#FF4081] hover:bg-[#E73370] text-white'
            }`}
          >
            <CheckCircle2 className="w-4 h-4" />
            <span>{isCompleted ? 'Materi Tuntas ✓' : 'Selesai (+50 XP)'}</span>
          </button>
        </div>
      </div>

      {/* Unified Drawing & Apple Pencil Pen Dock */}
      <div className="sticky top-[68px] z-20 rounded-2xl border border-[#E6E2DA] dark:border-[#342F2A] bg-white/95 dark:bg-[#24201D]/95 px-3.5 py-2.5 shadow-xs flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-1.5 flex-wrap">
          {(
            [
              { key: 'cursor', label: 'Ketik / Geser', icon: MousePointer2 },
              { key: 'pen', label: 'Pena', icon: PenTool },
              { key: 'highlighter', label: 'Stabilo', icon: Highlighter },
              { key: 'eraser', label: 'Hapus', icon: Eraser },
            ] as const
          ).map(({ key, label, icon: Icon }) => (
            <button
              key={key}
              type="button"
              onClick={() => handleSelectTool(key)}
              className={`inline-flex items-center gap-1.5 min-h-[40px] px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                tool === key
                  ? key === 'pen' || key === 'highlighter'
                    ? 'bg-[#FF4081] text-white'
                    : key === 'eraser'
                      ? 'bg-[#DC2626] text-white'
                      : 'bg-[#1F1D1A] dark:bg-[#F4F1EC] text-white dark:text-[#1F1D1A]'
                  : 'bg-[#F5F2EC] dark:bg-[#2E2925] text-[#4C4740] dark:text-[#CFC8BF] hover:bg-[#EAE5DC]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{label}</span>
            </button>
          ))}

          {ipadMode && (
            <button
              type="button"
              onClick={() => setApplePencilOnly((v) => !v)}
              className={`inline-flex items-center gap-1.5 min-h-[40px] px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors whitespace-nowrap cursor-pointer ${
                applePencilOnly
                  ? 'border-[#2B8A9E] bg-[#EDF6F8] dark:bg-[#1D282B] text-[#154B57] dark:text-[#9BE2F0]'
                  : 'border-[#E6E2DA] dark:border-[#3A3530] bg-transparent text-[#5C564F] dark:text-[#B4ACA3]'
              }`}
              title="Jika aktif, hanya Apple Pencil yang menggambar; jari tetap bisa menggulir halaman."
            >
              <Tablet className="w-3.5 h-3.5" />
              <span>{applePencilOnly ? 'Hanya Apple Pencil (Anti-Telapak)' : 'Semua Sentuhan & Pencil'}</span>
            </button>
          )}
        </div>

        {/* Ink Colors, Width & Undo */}
        <div className="flex items-center gap-2.5 flex-wrap">
          <div className="flex items-center gap-1.5">
            {INK_COLORS.map((c) => (
              <button
                key={c.value}
                type="button"
                onClick={() => {
                  setInkColor(c.value);
                  if (tool === 'cursor' || tool === 'eraser') setTool('pen');
                }}
                className={`w-7 h-7 rounded-full border-2 transition-transform cursor-pointer ${
                  inkColor === c.value
                    ? 'scale-110 border-[#1F1D1A] dark:border-white ring-2 ring-offset-1 ring-[#FF4081]'
                    : 'border-white dark:border-[#342F2A]'
                }`}
                style={{ backgroundColor: c.value }}
                aria-label={c.label}
                title={c.label}
              />
            ))}
          </div>

          <div className="inline-flex items-center p-0.5 rounded-xl bg-[#EFECE5] dark:bg-[#1B1816]">
            {[
              { w: 1.8, label: 'Tipis' },
              { w: 3.2, label: 'Sedang' },
              { w: 5.5, label: 'Tebal' },
            ].map((sz) => (
              <button
                key={sz.label}
                type="button"
                onClick={() => setStrokeWidth(sz.w)}
                className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold cursor-pointer ${
                  Math.abs(strokeWidth - sz.w) < 0.5
                    ? 'bg-white dark:bg-[#35302B] text-[#1F1D1A] dark:text-[#F4F1EC] shadow-xs'
                    : 'text-[#6B655D] dark:text-[#9E968C]'
                }`}
              >
                {sz.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              disabled={undoHistory.length === 0}
              onClick={handleUndo}
              className="inline-flex items-center gap-1 min-h-[38px] px-2.5 py-1.5 rounded-xl border border-[#DFDBD2] dark:border-[#3A3530] text-xs font-semibold disabled:opacity-40 cursor-pointer"
              title="Urungkan coretan terakhir"
            >
              <Undo2 className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Undo</span>
            </button>
            <button
              type="button"
              onClick={handleClearActivePage}
              className="inline-flex items-center gap-1 min-h-[38px] px-2.5 py-1.5 rounded-xl border border-[#DFDBD2] dark:border-[#3A3530] text-xs font-semibold text-[#DC2626] hover:bg-[#FEE2E2]/50 cursor-pointer"
              title="Bersihkan coretan pada halaman yang terakhir disentuh"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Bersihkan</span>
            </button>
          </div>

          <span className="text-[11px] font-mono text-[#6B655D] dark:text-[#9E968C]">
            {inkSaveState === 'saving'
              ? 'Menyimpan coretan...'
              : inkSaveState === 'saved'
                ? 'Coretan tersimpan'
                : ''}
          </span>
        </div>
      </div>

      {/* Google Docs + GoodNotes Side-by-Side Split: LEFT = Blank Space & Notes, RIGHT = Material File */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* LEFT PANE: Blank Space (GDocs Text Notes + Apple Pencil Drawing Pages) */}
        <section className={`${leftColSpan} flex flex-col gap-4`}>
          <div className="rounded-2xl border border-[#E6E2DA] dark:border-[#342F2A] bg-white dark:bg-[#24201D] flex flex-col overflow-hidden">
            {/* Left Pane Header */}
            <div className="px-4 py-3 border-b border-[#EFECE5] dark:border-[#312C27] flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold text-[#1F1D1A] dark:text-[#F4F1EC]">
                  Ruang Catatan & Coretan (Kiri)
                </span>
                <span className="text-[11px] font-mono text-[#6B655D] dark:text-[#9E968C]">
                  {saveState === 'saving'
                    ? '· Menyimpan...'
                    : saveState === 'saved'
                      ? '· Tersimpan'
                      : '· Auto-save'}
                </span>
              </div>

              <div className="flex items-center gap-1.5 flex-wrap">
                <div className="inline-flex items-center p-0.5 rounded-lg bg-[#EFECE5] dark:bg-[#1B1816]">
                  {(
                    [
                      ['hybrid', 'Gabungan'],
                      ['text', 'Teks'],
                      ['canvas', 'Coret-Coret'],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setLeftSpaceMode(key)}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-semibold cursor-pointer ${
                        leftSpaceMode === key
                          ? 'bg-white dark:bg-[#312C28] text-[#1F1D1A] dark:text-[#F4F1EC] shadow-xs'
                          : 'text-[#6B655D] dark:text-[#9E968C]'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={handleDownloadPersonalNotes}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#DFDBD2] dark:border-[#3A3530] text-[11px] font-semibold text-[#5C564F] dark:text-[#CFC8BF] hover:border-[#839174] cursor-pointer"
                  title="Unduh catatan teks sebagai file Markdown (.md)"
                >
                  <Download className="w-3 h-3" />
                  <span>.MD</span>
                </button>

                <button
                  type="button"
                  onClick={() => persistNotes(notes)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#839174]/16 text-[#4D5D40] dark:text-[#C4D3B4] hover:bg-[#839174]/26 text-[11px] font-semibold cursor-pointer"
                >
                  <Save className="w-3 h-3" />
                  <span>Simpan</span>
                </button>
              </div>
            </div>

            {/* GDocs Formatting Toolbar & Paper Style Selector */}
            <div className="px-4 py-2 border-b border-[#EFECE5] dark:border-[#312C27] bg-[#FAF9F7] dark:bg-[#1E1B18] flex items-center justify-between gap-2 flex-wrap">
              {leftSpaceMode !== 'canvas' ? (
                <div className="flex items-center gap-1 flex-wrap">
                  <button
                    type="button"
                    onClick={() => insertMarkdownFormat('# ')}
                    className="p-1.5 rounded-lg hover:bg-[#EAE6DE] dark:hover:bg-[#2E2925] text-[#4C4740] dark:text-[#CFC8BF] cursor-pointer"
                    title="Heading 1"
                  >
                    <Heading1 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => insertMarkdownFormat('## ')}
                    className="p-1.5 rounded-lg hover:bg-[#EAE6DE] dark:hover:bg-[#2E2925] text-[#4C4740] dark:text-[#CFC8BF] cursor-pointer"
                    title="Heading 2"
                  >
                    <Heading2 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => insertMarkdownFormat('**', '**')}
                    className="p-1.5 rounded-lg hover:bg-[#EAE6DE] dark:hover:bg-[#2E2925] text-[#4C4740] dark:text-[#CFC8BF] cursor-pointer"
                    title="Tebal"
                  >
                    <Bold className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => insertMarkdownFormat('- ')}
                    className="p-1.5 rounded-lg hover:bg-[#EAE6DE] dark:hover:bg-[#2E2925] text-[#4C4740] dark:text-[#CFC8BF] cursor-pointer"
                    title="Daftar Poin"
                  >
                    <List className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => insertMarkdownFormat('- [ ] ')}
                    className="p-1.5 rounded-lg hover:bg-[#EAE6DE] dark:hover:bg-[#2E2925] text-[#4C4740] dark:text-[#CFC8BF] cursor-pointer"
                    title="Checklist"
                  >
                    <CheckSquare className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setTextTab((t) => (t === 'edit' ? 'preview' : 'edit'))}
                    className="ml-1 inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white dark:bg-[#2A2521] border border-[#E6E2DA] dark:border-[#342F2A] text-[11px] font-semibold cursor-pointer"
                  >
                    {textTab === 'edit' ? (
                      <>
                        <Eye className="w-3 h-3" />
                        <span>Pratinjau</span>
                      </>
                    ) : (
                      <>
                        <Edit3 className="w-3 h-3" />
                        <span>Edit Teks</span>
                      </>
                    )}
                  </button>
                </div>
              ) : (
                <span className="text-[11px] font-medium text-[#6B655D] dark:text-[#9E968C]">
                  Kertas Kanvas Bebas ({notePages.length} halaman)
                </span>
              )}

              {/* Paper Texture Switcher */}
              {leftSpaceMode !== 'text' && (
                <div className="flex items-center gap-1">
                  {PAPER_STYLES.map((ps) => (
                    <button
                      key={ps.key}
                      type="button"
                      onClick={() => handleChangeNotePaperStyle(ps.key)}
                      className={`px-2 py-1 rounded-md text-[11px] font-semibold cursor-pointer ${
                        paperStyle === ps.key
                          ? 'bg-[#839174] text-white'
                          : 'bg-white dark:bg-[#2A2521] text-[#6B655D] dark:text-[#9E968C] border border-[#E6E2DA] dark:border-[#342F2A]'
                      }`}
                    >
                      {ps.label}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Left Pane Body */}
            <div className="p-4 sm:p-5 space-y-4 overflow-y-auto max-h-[720px]">
              {/* GDocs Text Editor Block */}
              {leftSpaceMode !== 'canvas' && (
                <div className="rounded-xl border border-[#EFECE5] dark:border-[#312C27] bg-[#FCFBF9] dark:bg-[#1D1A17]">
                  {textTab === 'edit' ? (
                    <textarea
                      ref={textareaRef}
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder="Ketik rangkuman, poin kuliah, atau catatan seperti Google Docs di sini (mendukung # judul, - daftar, dan - [ ] checklist)..."
                      className={`w-full p-4 bg-transparent text-sm text-[#1F1D1A] dark:text-[#F4F1EC] placeholder:text-[#9C948A] focus:outline-none resize-y leading-relaxed font-sans ${
                        leftSpaceMode === 'text' ? 'min-h-[540px]' : 'min-h-[210px]'
                      }`}
                    />
                  ) : (
                    <div
                      className={`p-4 overflow-y-auto ${
                        leftSpaceMode === 'text' ? 'min-h-[540px]' : 'min-h-[210px]'
                      }`}
                    >
                      {notes.trim() ? (
                        renderMarkdownBlocks(notes)
                      ) : (
                        <p className="text-sm text-[#8C857B]">Belum ada catatan teks yang ditulis.</p>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Blank / Lined / Grid / Dot Apple Pencil Drawing Sheets */}
              {leftSpaceMode !== 'text' && (
                <div className="space-y-4">
                  {notePages.map((pg, idx) => (
                    <div
                      key={pg.id}
                      className={`relative rounded-xl border overflow-hidden transition-colors ${
                        activePageId === pg.id
                          ? 'border-[#FF4081]/60 ring-2 ring-[#FF4081]/15'
                          : 'border-[#DFDBD2] dark:border-[#3A3530]'
                      }`}
                      style={{
                        height: leftSpaceMode === 'canvas' ? '520px' : '400px',
                      }}
                    >
                      <div className="absolute top-2.5 left-3 right-3 z-10 flex items-center justify-between pointer-events-none">
                        <span className="px-2 py-0.5 rounded-md bg-[#1F1D1A]/70 text-white font-mono text-[10px]">
                          Halaman Catatan {idx + 1} ·{' '}
                          {PAPER_STYLES.find((p) => p.key === pg.paperStyle)?.label || 'Bergaris'}
                        </span>
                        {notePages.length > 1 && (
                          <button
                            type="button"
                            onClick={() => handleDeletePage(pg.id)}
                            className="pointer-events-auto p-1 rounded-lg bg-white/90 dark:bg-[#2A2521]/90 text-[#DC2626] border border-[#E6E2DA] dark:border-[#3A3530] cursor-pointer"
                            title="Hapus halaman catatan ini"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>

                      <InkCanvas
                        strokes={pg.strokes}
                        onChangeStrokes={(s) => handleUpdatePageStrokes(pg, s)}
                        tool={tool === 'cursor' ? 'pen' : tool}
                        color={inkColor}
                        strokeWidth={strokeWidth}
                        ipadMode={ipadMode}
                        applePencilOnly={applePencilOnly}
                        paperStyle={pg.paperStyle || paperStyle}
                        darkInkSurface={false}
                        onActivateCanvas={() => setActivePageId(pg.id)}
                      />
                    </div>
                  ))}

                  <button
                    type="button"
                    onClick={handleAddNotePage}
                    className="w-full py-2.5 px-4 rounded-xl border border-dashed border-[#839174]/60 hover:border-[#FF4081] bg-[#FAF9F7] dark:bg-[#1E1B18] text-xs font-semibold text-[#4C4740] dark:text-[#CFC8BF] hover:text-[#FF4081] inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
                  >
                    <FilePlus className="w-4 h-4" />
                    <span>+ Tambah Halaman Blank Space Baru</span>
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Frogy Motivation Card */}
          <div className="rounded-2xl border border-[#839174]/25 dark:border-[#839174]/30 bg-[#839174]/10 dark:bg-[#839174]/14 p-4 flex items-center gap-4">
            <FrogyMascot
              mood={isCompleted ? 'celebrating' : 'studying'}
              equippedHat={user?.equippedHat}
              equippedGlasses={user?.equippedGlasses}
              equippedBackground={user?.equippedBackground}
              size="sm"
              interactive
              onClick={() => setQuoteIdx((i) => (i + 1) % MOTIVATIONS.length)}
            />
            <div className="min-w-0 flex-1">
              <p className="font-display text-sm font-bold text-[#1F1D1A] dark:text-[#F4F1EC]">
                {isCompleted ? 'Frogy Bangga Padamu!' : 'Frogy Menemanimu Belajar'}
              </p>
              <p className="text-xs text-[#4C4740] dark:text-[#CFC8BF] mt-0.5 leading-relaxed">
                {isCompleted
                  ? 'Materi ini sudah tuntas dan poin XP sudah masuk ke profilmu!'
                  : MOTIVATIONS[quoteIdx]}
              </p>
              <button
                type="button"
                onClick={() => setQuoteIdx((i) => (i + 1) % MOTIVATIONS.length)}
                className="mt-1.5 inline-flex items-center gap-1 text-xs font-semibold text-[#FF4081] hover:underline cursor-pointer"
              >
                <RefreshCw className="w-3 h-3" />
                <span>Semangat Lainnya</span>
              </button>
            </div>
          </div>
        </section>

        {/* RIGHT PANE: Study Material Viewer (PDF + Insert Page / PPTX / DOCX / IMAGE / MD) */}
        <section
          className={`${rightColSpan} rounded-2xl border border-[#E6E2DA] dark:border-[#342F2A] bg-white dark:bg-[#24201D] flex flex-col min-h-[640px] overflow-hidden`}
        >
          <div className="px-4 py-3 border-b border-[#EFECE5] dark:border-[#312C27] flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-[#1F1D1A] dark:text-[#F4F1EC]">
                File Materi ({file.fileType})
              </span>
              {tool !== 'cursor' && (
                <span className="text-[11px] font-mono text-[#FF4081]">
                  · Coretan langsung aktif
                </span>
              )}
            </div>

            {file.fileType === 'PDF' && pdfPageCount > 0 && (
              <button
                type="button"
                onClick={() => handleAddPdfBlankPage(pdfPageCount, paperStyle)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#2B8A9E]/12 hover:bg-[#2B8A9E]/20 text-[#154B57] dark:text-[#9BE2F0] text-xs font-semibold cursor-pointer whitespace-nowrap"
              >
                <FilePlus className="w-3.5 h-3.5" />
                <span>+ Tambah Halaman PDF</span>
              </button>
            )}
          </div>

          <MaterialRenderer
            key={`${file.id}_${materialReloadTick}`}
            file={file}
            uid={uid}
            liveMarkdownText={file.fileType === 'MD' ? notes : file.contentText}
            materialPages={materialPages}
            tool={tool}
            color={inkColor}
            strokeWidth={strokeWidth}
            ipadMode={ipadMode}
            applePencilOnly={applePencilOnly}
            defaultPaperStyle={paperStyle}
            onUpdatePageStrokes={handleUpdatePageStrokes}
            onAddPdfBlankPage={handleAddPdfBlankPage}
            onDeleteBlankPage={handleDeletePage}
            onSetActivePageId={setActivePageId}
            onBinaryLoaded={(buf, count) => {
              setLoadedPdfBuffer(buf);
              setPdfPageCount(count);
            }}
            onReuploadBinary={handleReuploadBinary}
          />
        </section>
      </div>
    </div>
  );
}
