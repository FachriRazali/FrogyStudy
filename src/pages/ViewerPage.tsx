import React, { useState, useEffect, useRef, useMemo } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  CheckCircle2,
  Download,
  Save,
  Eye,
  Edit3,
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
  Type,
} from 'lucide-react';
import { formatFileSize } from '../lib/api';
import { useApp } from '../context/AppContext';
import { ViewerMascotBuddy } from '../components/ViewerMascotBuddy';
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
import {
  exportAnnotatedPdf,
  exportDocxFromHtml,
  exportPptxFromSlides,
  extractHtmlPlainText,
} from '../lib/documentRenderers';
import {
  createDefaultNotePage,
  deleteWorkspacePage,
  loadMaterialEdit,
  loadWorkspacePages,
  makeWorkspacePageId,
  saveMaterialEdit,
  saveWorkspacePage,
} from '../lib/workspaceStore';
import {
  EditablePptxSlide,
  InkStroke,
  InkTool,
  MaterialEditDoc,
  PaperStyle,
  PdfTextBox,
  WorkspacePage,
} from '../types';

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

  // Direct Material Editing State (DOCX, PPTX, PDF Text Boxes, MD/TXT)
  const [materialEdit, setMaterialEdit] = useState<MaterialEditDoc | null>(null);
  const [isEditingMaterial, setIsEditingMaterial] = useState(false);
  const [pdfTextMode, setPdfTextMode] = useState(false);
  const [editSaveState, setEditSaveState] = useState<'idle' | 'saving' | 'saved'>('idle');
  const [loadedDocxHtml, setLoadedDocxHtml] = useState<string | null>(null);
  const [loadedPptxSlides, setLoadedPptxSlides] = useState<EditablePptxSlide[]>([]);
  const [extractedMaterialText, setExtractedMaterialText] = useState<string>('');
  const [extractedMaterialImage, setExtractedMaterialImage] = useState<{
    base64: string;
    mimeType: string;
  } | null>(null);

  // Export & Binary Tracking
  const [loadedPdfBuffer, setLoadedPdfBuffer] = useState<ArrayBuffer | null>(null);
  const [pdfPageCount, setPdfPageCount] = useState(0);
  const [exportingMaterial, setExportingMaterial] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [materialReloadTick, setMaterialReloadTick] = useState(0);

  const [completing, setCompleting] = useState(false);

  const hydratedFileIdRef = useRef<string | null>(null);
  const lastSavedNotesRef = useRef<string>('');
  const saveTimerRef = useRef<number | null>(null);
  const inkSaveTimersRef = useRef<Record<string, number>>({});
  const editSaveTimerRef = useRef<number | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const isLikelyIpad = useMemo(() => detectIsIpad(), []);

  // Hydrate text notes, workspace pages & material edits when opening a file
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
      setIsEditingMaterial(false);
      setPdfTextMode(false);
      setMaterialEdit(null);
      setEditSaveState('idle');
      setLoadedDocxHtml(null);
      setLoadedPptxSlides([]);
      setExtractedMaterialText('');
      setExtractedMaterialImage(null);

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

      loadMaterialEdit(file.id, uid, localBackendAvailable).then((editDoc) => {
        if (!active) return;
        if (editDoc) {
          setMaterialEdit(editDoc);
          if (file.fileType === 'MD' && editDoc.kind === 'text' && editDoc.plainText) {
            setNotes(editDoc.plainText);
            lastSavedNotesRef.current = editDoc.plainText;
          }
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

  // Helper: update & persist direct material edits (DOCX / PPTX / PDF Text Boxes / MD / TXT)
  const handleUpdateMaterialEdit = (patch: Partial<MaterialEditDoc>) => {
    if (!file) return;
    const defaultKind: MaterialEditDoc['kind'] =
      file.fileType === 'DOCX'
        ? 'docx'
        : file.fileType === 'PPTX'
          ? 'pptx'
          : file.fileType === 'PDF'
            ? 'pdf'
            : 'text';

    setMaterialEdit((prev) => {
      const next: MaterialEditDoc = {
        id: 'current',
        fileId: file.id,
        userId: uid || file.userId,
        kind: patch.kind || prev?.kind || defaultKind,
        docxHtml:
          patch.docxHtml !== undefined
            ? patch.docxHtml
            : prev?.docxHtml || loadedDocxHtml || '',
        pptxSlides:
          patch.pptxSlides !== undefined
            ? patch.pptxSlides
            : prev?.pptxSlides?.length
              ? prev.pptxSlides
              : loadedPptxSlides,
        pdfTextBoxes:
          patch.pdfTextBoxes !== undefined ? patch.pdfTextBoxes : prev?.pdfTextBoxes || [],
        plainText:
          patch.plainText !== undefined
            ? patch.plainText
            : prev?.plainText || (file.fileType === 'MD' ? notes : file.contentText || ''),
      };

      if (file.fileType === 'MD' && patch.plainText !== undefined) {
        setNotes(patch.plainText);
      }

      setEditSaveState('saving');
      if (editSaveTimerRef.current) window.clearTimeout(editSaveTimerRef.current);
      editSaveTimerRef.current = window.setTimeout(async () => {
        try {
          await saveMaterialEdit(
            file.id,
            {
              kind: next.kind,
              docxHtml: next.docxHtml,
              pptxSlides: next.pptxSlides,
              pdfTextBoxes: next.pdfTextBoxes,
              plainText: next.plainText,
            },
            uid,
            localBackendAvailable
          );
          setEditSaveState('saved');
        } catch {
          setEditSaveState('idle');
        }
      }, 650);

      return next;
    });
  };

  const handleToggleEditMaterial = () => {
    if (!file) return;
    const next = !isEditingMaterial;
    setIsEditingMaterial(next);
    if (next) {
      setPdfTextMode(false);
      setTool('cursor');
      if (file.fileType === 'DOCX' && (!materialEdit || materialEdit.kind !== 'docx')) {
        handleUpdateMaterialEdit({
          kind: 'docx',
          docxHtml: loadedDocxHtml || '<p>Mulai mengedit dokumen DOCX di sini...</p>',
        });
      } else if (file.fileType === 'PPTX' && (!materialEdit || materialEdit.kind !== 'pptx')) {
        handleUpdateMaterialEdit({
          kind: 'pptx',
          pptxSlides:
            loadedPptxSlides.length > 0
              ? loadedPptxSlides
              : [
                  {
                    slideNumber: 1,
                    title: file.title,
                    paragraphs: ['Poin utama materi'],
                    notes: '',
                    images: [],
                  },
                ],
        });
      } else if (
        (file.fileType === 'MD' || file.fileType === 'TXT') &&
        (!materialEdit || materialEdit.kind !== 'text')
      ) {
        handleUpdateMaterialEdit({
          kind: 'text',
          plainText: file.fileType === 'MD' ? notes : file.contentText || '',
        });
      }
    }
  };

  const handleTogglePdfTextMode = () => {
    setPdfTextMode((prev) => {
      const next = !prev;
      if (next) {
        setTool('cursor');
        showToast(
          'Mode Tambah Teks PDF Aktif',
          'Klik di bagian halaman PDF mana saja untuk menambahkan kotak teks.',
          'sage'
        );
      }
      return next;
    });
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
    if (tool === 'cursor' && !pdfTextMode) setTool('pen');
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
        setIsEditingMaterial(false);
        setPdfTextMode(false);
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
    if (nextTool !== 'cursor') {
      setPdfTextMode(false);
      setIsEditingMaterial(false);
    }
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
      const overrideText =
        materialEdit?.kind === 'text'
          ? materialEdit.plainText
          : file.fileType === 'MD'
            ? notes
            : file.fileType === 'TXT'
              ? file.contentText
              : undefined;
      const res = await downloadStudyFile(file, overrideText, uid);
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
    if (!file || file.fileType !== 'PDF' || exportingMaterial) return;
    setExportingMaterial(true);
    try {
      const materialOnly = workspacePages.filter((p) => p.target === 'material');
      const allTextBoxes =
        materialEdit?.kind === 'pdf' && Array.isArray(materialEdit.pdfTextBoxes)
          ? materialEdit.pdfTextBoxes
          : [];
      const total = Math.max(1, pdfPageCount);
      const plan: Array<{
        kind: 'pdf' | 'blank';
        pdfPageNum?: number;
        paperStyle: PaperStyle;
        strokes: InkStroke[];
        textBoxes?: PdfTextBox[];
      }> = [];

      for (let i = 1; i <= total; i++) {
        const overlay = materialOnly.find((p) => p.pdfPageNumber === i && p.afterPdfPage === 0);
        const pageBoxes = allTextBoxes.filter((b) => b.afterPdfPage === 0 && b.pageNumber === i);
        plan.push({
          kind: 'pdf',
          pdfPageNum: i,
          paperStyle: 'blank',
          strokes: overlay?.strokes || [],
          textBoxes: pageBoxes,
        });

        const inserted = materialOnly
          .filter((p) => p.pdfPageNumber === 0 && p.afterPdfPage === i)
          .sort((a, b) => a.orderIndex - b.orderIndex);
        for (const extra of inserted) {
          const blankBoxes = allTextBoxes.filter(
            (b) => b.afterPdfPage === i && b.pageNumber === extra.orderIndex
          );
          plan.push({
            kind: 'blank',
            paperStyle: extra.paperStyle,
            strokes: extra.strokes,
            textBoxes: blankBoxes,
          });
        }
      }

      const filename = await exportAnnotatedPdf(loadedPdfBuffer, file.title, plan);
      showToast(`PDF Hasil Edit & Coretan diekspor: ${filename}`, undefined, 'pink');
    } catch (err: any) {
      showToast('Gagal mengekspor PDF', err?.message || 'Pastikan file PDF sudah termuat', 'error');
    } finally {
      setExportingMaterial(false);
    }
  };

  const handleExportEditedDocx = async () => {
    if (!file || exportingMaterial) return;
    setExportingMaterial(true);
    try {
      const html = materialEdit?.docxHtml || loadedDocxHtml || `<p>${file.contentText || file.title}</p>`;
      const filename = await exportDocxFromHtml(html, file.title);
      showToast(`DOCX hasil edit diekspor: ${filename}`, undefined, 'pink');
    } catch (err: any) {
      showToast('Gagal mengekspor DOCX', err?.message || 'Coba ulangi kembali', 'error');
    } finally {
      setExportingMaterial(false);
    }
  };

  const handleExportEditedPptx = async () => {
    if (!file || exportingMaterial) return;
    setExportingMaterial(true);
    try {
      const slides =
        materialEdit?.pptxSlides && materialEdit.pptxSlides.length > 0
          ? materialEdit.pptxSlides
          : loadedPptxSlides;
      const filename = await exportPptxFromSlides(slides, file.title);
      showToast(`PPTX hasil edit diekspor: ${filename}`, undefined, 'pink');
    } catch (err: any) {
      showToast('Gagal mengekspor PPTX', err?.message || 'Coba ulangi kembali', 'error');
    } finally {
      setExportingMaterial(false);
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

  const canDirectEditMaterial = ['DOCX', 'PPTX', 'MD', 'TXT'].includes(file.fileType);
  const hasDocxEdits = file.fileType === 'DOCX' && Boolean(materialEdit?.docxHtml || loadedDocxHtml);
  const hasPptxEdits =
    file.fileType === 'PPTX' &&
    Boolean((materialEdit?.pptxSlides && materialEdit.pptxSlides.length > 0) || loadedPptxSlides.length > 0);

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

  const materialExcerptForAi = useMemo(() => {
    if (file.fileType === 'MD') return notes || file.contentText || '';
    if (materialEdit?.plainText) return materialEdit.plainText;
    if (loadedPptxSlides.length > 0 && materialEdit?.kind === 'pptx') {
      return loadedPptxSlides
        .map(
          (s) =>
            `[Slide ${s.slideNumber}${s.title ? `: ${s.title}` : ''}]\n${s.paragraphs.join('\n')}${
              s.notes ? `\nCatatan: ${s.notes}` : ''
            }`
        )
        .join('\n\n');
    }
    if (materialEdit?.docxHtml) {
      return extractHtmlPlainText(materialEdit.docxHtml);
    }
    if (extractedMaterialText.trim()) {
      return extractedMaterialText;
    }
    if (loadedPptxSlides.length > 0) {
      return loadedPptxSlides
        .map((s) => `[Slide ${s.slideNumber}: ${s.title}]\n${s.paragraphs.join('\n')}`)
        .join('\n\n');
    }
    if (loadedDocxHtml) {
      return extractHtmlPlainText(loadedDocxHtml);
    }
    return file.contentText || '';
  }, [
    file.fileType,
    file.contentText,
    notes,
    materialEdit,
    extractedMaterialText,
    loadedPptxSlides,
    loadedDocxHtml,
  ]);

  const activeHintForAi = isEditingMaterial
    ? `Sedang mengedit langsung materi ${file.fileType}`
    : pdfTextMode
      ? 'Sedang menambahkan kotak teks pada PDF'
      : tool !== 'cursor'
        ? `Sedang mencoret dengan alat ${tool}${ipadMode ? ' (Mode iPad/Pencil)' : ''}`
        : 'Sedang membaca dan mencatat materi';

  return (
    <div className="space-y-4 min-w-0 pb-24 sm:pb-28">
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
          <h1 className="font-display text-lg sm:text-2xl font-bold text-[#1F1D1A] dark:text-[#F4F1EC] truncate">
            {file.title}
          </h1>
          <p className="text-xs text-[#6B655D] dark:text-[#9E968C] mt-0.5 font-mono tabular-nums truncate">
            {file.folderName || 'Tanpa Folder'} · {file.fileType} · {formatFileSize(file.fileSize)}
            {pdfPageCount > 0 ? ` · ${pdfPageCount} hal PDF` : ''}
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {/* Dedicated iPad / Apple Pencil Activation Button */}
          <button
            type="button"
            onClick={toggleIpadMode}
            className={`inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-bold transition-all whitespace-nowrap cursor-pointer border ${
              ipadMode
                ? 'bg-[#2B8A9E] border-[#2B8A9E] text-white shadow-xs'
                : 'bg-white dark:bg-[#24201D] border-[#2B8A9E]/45 text-[#1F6A7A] dark:text-[#7CD0E2] hover:bg-[#EDF6F8] dark:hover:bg-[#1D282B]'
            }`}
          >
            <Tablet className="w-4 h-4 shrink-0" />
            <span>
              {ipadMode
                ? 'Apple Pencil: AKTIF'
                : isLikelyIpad
                  ? 'Mode iPad (Pencil)'
                  : 'Mode iPad'}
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
            className="inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 rounded-xl border border-[#DFDBD2] dark:border-[#3A3530] bg-white dark:bg-[#24201D] text-xs font-semibold text-[#3D3934] dark:text-[#E5DFD7] hover:border-[#839174] transition-colors whitespace-nowrap cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{downloading ? 'Menyiapkan...' : `Unduh ${file.fileType}`}</span>
          </button>

          {file.fileType === 'PDF' && (
            <button
              type="button"
              disabled={exportingMaterial}
              onClick={handleExportPdfWithExtras}
              className="inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 rounded-xl border border-[#2B8A9E]/40 bg-[#EDF6F8] dark:bg-[#1D282B] text-xs font-semibold text-[#154B57] dark:text-[#9BE2F0] hover:border-[#2B8A9E] transition-colors whitespace-nowrap cursor-pointer"
            >
              <FileDown className="w-3.5 h-3.5" />
              <span>{exportingMaterial ? 'Mengekspor...' : 'Ekspor PDF (+Edit)'}</span>
            </button>
          )}

          {hasDocxEdits && (
            <button
              type="button"
              disabled={exportingMaterial}
              onClick={handleExportEditedDocx}
              className="inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 rounded-xl border border-[#2B8A9E]/40 bg-[#EDF6F8] dark:bg-[#1D282B] text-xs font-semibold text-[#154B57] dark:text-[#9BE2F0] hover:border-[#2B8A9E] transition-colors whitespace-nowrap cursor-pointer"
            >
              <FileDown className="w-3.5 h-3.5" />
              <span>{exportingMaterial ? 'Mengekspor...' : 'Ekspor DOCX (Edit)'}</span>
            </button>
          )}

          {hasPptxEdits && (
            <button
              type="button"
              disabled={exportingMaterial}
              onClick={handleExportEditedPptx}
              className="inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 rounded-xl border border-[#E59524]/45 bg-[#FEF7EA] dark:bg-[#2B2418] text-xs font-semibold text-[#9B5D08] dark:text-[#F6C06B] hover:border-[#E59524] transition-colors whitespace-nowrap cursor-pointer"
            >
              <FileDown className="w-3.5 h-3.5" />
              <span>{exportingMaterial ? 'Mengekspor...' : 'Ekspor PPTX (Edit)'}</span>
            </button>
          )}

          <button
            type="button"
            disabled={completing}
            onClick={handleMarkComplete}
            className={`inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
              isCompleted
                ? 'bg-[#839174] text-white hover:bg-[#6E7C60]'
                : 'bg-[#FF4081] hover:bg-[#E73370] text-white'
            }`}
          >
            <CheckCircle2 className="w-4 h-4" />
            <span>{isCompleted ? 'Tuntas ✓' : 'Selesai (+50 XP)'}</span>
          </button>
        </div>
      </div>

      {/* Unified Drawing & Apple Pencil Pen Dock */}
      <div className="sticky top-[56px] sm:top-[64px] z-20 rounded-2xl border border-[#E6E2DA] dark:border-[#342F2A] bg-white/95 dark:bg-[#24201D]/95 px-3 py-2 sm:px-3.5 sm:py-2.5 shadow-xs flex flex-wrap items-center justify-between gap-2">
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
              className={`inline-flex items-center gap-1.5 min-h-[36px] sm:min-h-[38px] px-2.5 sm:px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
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
              className={`inline-flex items-center gap-1.5 min-h-[36px] sm:min-h-[38px] px-2.5 sm:px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors whitespace-nowrap cursor-pointer ${
                applePencilOnly
                  ? 'border-[#2B8A9E] bg-[#EDF6F8] dark:bg-[#1D282B] text-[#154B57] dark:text-[#9BE2F0]'
                  : 'border-[#E6E2DA] dark:border-[#3A3530] bg-transparent text-[#5C564F] dark:text-[#B4ACA3]'
              }`}
              title="Jika aktif, hanya Apple Pencil yang menggambar; jari tetap bisa menggulir halaman."
            >
              <Tablet className="w-3.5 h-3.5" />
              <span>{applePencilOnly ? 'Apple Pencil Only' : 'Semua Sentuhan'}</span>
            </button>
          )}
        </div>

        {/* Ink Colors, Width & Undo */}
        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex items-center gap-1.5">
            {INK_COLORS.map((c) => (
              <button
                key={c.value}
                type="button"
                onClick={() => {
                  setInkColor(c.value);
                  if (tool === 'cursor' || tool === 'eraser') setTool('pen');
                }}
                className={`w-6 h-6 sm:w-7 sm:h-7 rounded-full border-2 transition-transform cursor-pointer ${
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
                className={`px-2 sm:px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer ${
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
              className="inline-flex items-center gap-1 min-h-[36px] px-2.5 py-1 rounded-xl border border-[#DFDBD2] dark:border-[#3A3530] text-xs font-semibold disabled:opacity-40 cursor-pointer"
              title="Urungkan coretan terakhir"
            >
              <Undo2 className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Undo</span>
            </button>
            <button
              type="button"
              onClick={handleClearActivePage}
              className="inline-flex items-center gap-1 min-h-[36px] px-2.5 py-1 rounded-xl border border-[#DFDBD2] dark:border-[#3A3530] text-xs font-semibold text-[#DC2626] hover:bg-[#FEE2E2]/50 cursor-pointer"
              title="Bersihkan coretan pada halaman yang terakhir disentuh"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Bersihkan</span>
            </button>
          </div>

          {(inkSaveState !== 'idle' || editSaveState !== 'idle') && (
            <span className="text-[11px] font-mono text-[#6B655D] dark:text-[#9E968C]">
              {inkSaveState === 'saving' || editSaveState === 'saving'
                ? 'Menyimpan...'
                : 'Perubahan tersimpan'}
            </span>
          )}
        </div>
      </div>

      {/* Google Docs + GoodNotes Side-by-Side Split: LEFT = Blank Space & Notes, RIGHT = Material File */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* LEFT PANE: Blank Space (GDocs Text Notes + Apple Pencil Drawing Pages) */}
        <section className={`${leftColSpan} flex flex-col gap-4 min-w-0`}>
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
                      className={`px-2 sm:px-2.5 py-1 rounded-md text-[11px] font-semibold cursor-pointer ${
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
                <div className="flex items-center gap-1 flex-wrap">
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
        </section>

        {/* RIGHT PANE: Study Material Viewer & Editor (DOCX / PPTX / PDF + Text + Pages / MD / TXT / IMAGE) */}
        <section
          className={`${rightColSpan} rounded-2xl border border-[#E6E2DA] dark:border-[#342F2A] bg-white dark:bg-[#24201D] flex flex-col min-h-[640px] overflow-hidden min-w-0`}
        >
          <div className="px-4 py-3 border-b border-[#EFECE5] dark:border-[#312C27] flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-xs font-bold text-[#1F1D1A] dark:text-[#F4F1EC]">
                File Materi ({file.fileType})
              </span>
              {tool !== 'cursor' && !isEditingMaterial && !pdfTextMode && (
                <span className="text-[11px] font-mono text-[#FF4081]">
                  · Coretan aktif
                </span>
              )}
              {isEditingMaterial && (
                <span className="text-[11px] font-mono text-[#2B8A9E]">
                  · Mode Edit
                </span>
              )}
              {pdfTextMode && (
                <span className="text-[11px] font-mono text-[#2B8A9E]">
                  · Mode Teks PDF
                </span>
              )}
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              {canDirectEditMaterial && (
                <button
                  type="button"
                  onClick={handleToggleEditMaterial}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap transition-colors ${
                    isEditingMaterial
                      ? 'bg-[#3E7B58] text-white'
                      : 'bg-[#2B8A9E]/12 hover:bg-[#2B8A9E]/20 text-[#154B57] dark:text-[#9BE2F0]'
                  }`}
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  <span>{isEditingMaterial ? 'Selesai Edit' : `Edit ${file.fileType}`}</span>
                </button>
              )}

              {file.fileType === 'PDF' && pdfPageCount > 0 && (
                <>
                  <button
                    type="button"
                    onClick={handleTogglePdfTextMode}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap transition-colors ${
                      pdfTextMode
                        ? 'bg-[#2B8A9E] text-white'
                        : 'bg-[#EFECE5] dark:bg-[#2E2925] text-[#4C4740] dark:text-[#CFC8BF] hover:bg-[#E2DDD3]'
                    }`}
                  >
                    <Type className="w-3.5 h-3.5" />
                    <span>{pdfTextMode ? 'Selesai Teks' : '+ Tambah Teks PDF'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleAddPdfBlankPage(pdfPageCount, paperStyle)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#2B8A9E]/12 hover:bg-[#2B8A9E]/20 text-[#154B57] dark:text-[#9BE2F0] text-xs font-semibold cursor-pointer whitespace-nowrap"
                  >
                    <FilePlus className="w-3.5 h-3.5" />
                    <span>+ Halaman PDF</span>
                  </button>
                </>
              )}
            </div>
          </div>

          <MaterialRenderer
            key={`${file.id}_${materialReloadTick}`}
            file={file}
            uid={uid}
            liveMarkdownText={file.fileType === 'MD' ? notes : file.contentText}
            materialPages={materialPages}
            materialEdit={materialEdit}
            isEditingMaterial={isEditingMaterial}
            pdfTextMode={pdfTextMode}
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
            onUpdateMaterialEdit={handleUpdateMaterialEdit}
            onDocxReady={(html) => setLoadedDocxHtml(html)}
            onPptxReady={(slides) => setLoadedPptxSlides(slides)}
            onBinaryLoaded={(buf, count) => {
              setLoadedPdfBuffer(buf);
              setPdfPageCount(count);
            }}
            onExtractedMaterialReady={({ text, image }) => {
              if (typeof text === 'string' && text.trim()) {
                setExtractedMaterialText(text);
              }
              if (image !== undefined) {
                setExtractedMaterialImage(image || null);
              }
            }}
            onReuploadBinary={handleReuploadBinary}
          />
        </section>
      </div>

      {/* Left-Corner Half-Body Interactive Frogy Mascot + Gemini Study Buddy Chat */}
      <ViewerMascotBuddy
        fileId={file.id}
        fileTitle={file.title}
        fileType={file.fileType}
        materialExcerpt={materialExcerptForAi}
        notesExcerpt={notes}
        materialImage={extractedMaterialImage}
        isCompleted={isCompleted}
        userName={user?.name}
        streakCount={user?.streakCount}
        equippedHat={user?.equippedHat}
        equippedGlasses={user?.equippedGlasses}
        activityHint={activeHintForAi}
      />
    </div>
  );
}
