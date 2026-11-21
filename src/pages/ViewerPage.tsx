import React, { useState, useEffect, useRef, useMemo } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  CheckCircle2,
  Download,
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
  Bold,
  Heading1,
  Heading2,
  List,
  CheckSquare,
  FileDown,
  Type,
  RotateCw,
  RectangleVertical,
  RectangleHorizontal,
  ZoomIn,
  MoreHorizontal,
  ChevronDown,
  Check,
  SlidersHorizontal,
  BookText,
  Sparkles,
} from 'lucide-react';
import { motion } from 'motion/react';
import { apiRequest, formatFileSize } from '../lib/api';
import { useApp } from '../context/AppContext';
import { useReward } from '../context/RewardContext';
import { useReducedMotionPref } from '../context/MotionPreferencesContext';
import { useMascot } from '../context/MascotContext';
import { APP_COPY } from '../lib/i18n';
import { FrogyMascot } from '../components/FrogyMascot';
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
  StudyFile,
  WorkspacePage,
} from '../types';
import { AnimatedCheck, Button, Card, EmptyState, SegmentedControl, Skeleton } from '../components/ui';

const INK_COLORS = [
  { labelId: 'Hitam Tinta', labelEn: 'Ink Black', value: '#1F2A24' },
  { labelId: 'Hijau Hutan', labelEn: 'Forest Green', value: '#2F9E6B' },
  { labelId: 'Biru Pena', labelEn: 'Pen Blue', value: '#3B6FD6' },
  { labelId: 'Pink', labelEn: 'Pink', value: '#EC5F8C' },
  { labelId: 'Oranye', labelEn: 'Orange', value: '#EA580C' },
  { labelId: 'Kuning Stabilo', labelEn: 'Highlighter Yellow', value: '#FACC15' },
];

const PAPER_STYLE_KEYS: PaperStyle[] = ['lined', 'blank', 'grid', 'dot'];

type PageOrientation = 'portrait' | 'landscape';
type NoteZoomScale = 'standard' | 'large' | 'xlarge';
type SplitRatioMode = 'even' | 'notes-wide' | 'notes-full' | 'material-wide';
type ViewerFocusMode = 'read-only' | 'split' | 'notes-only';
type MobileTabMode = 'material' | 'notes';

interface NoteLayoutPrefs {
  defaultOrientation: PageOrientation;
  pageOrientations: Record<string, PageOrientation>;
  noteScale: NoteZoomScale;
  splitRatio: SplitRatioMode;
}

const DEFAULT_NOTE_LAYOUT: NoteLayoutPrefs = {
  defaultOrientation: 'portrait',
  pageOrientations: {},
  noteScale: 'standard',
  splitRatio: 'even',
};

function loadNoteLayoutPrefs(fileId?: string): NoteLayoutPrefs {
  if (!fileId || typeof window === 'undefined') return DEFAULT_NOTE_LAYOUT;
  try {
    const raw = window.localStorage.getItem(`frogystudy_note_layout_v1_${fileId}`);
    if (!raw) return DEFAULT_NOTE_LAYOUT;
    const parsed = JSON.parse(raw) as Partial<NoteLayoutPrefs>;
    return {
      defaultOrientation: parsed.defaultOrientation === 'landscape' ? 'landscape' : 'portrait',
      pageOrientations:
        parsed.pageOrientations && typeof parsed.pageOrientations === 'object'
          ? parsed.pageOrientations
          : {},
      noteScale:
        parsed.noteScale === 'large' || parsed.noteScale === 'xlarge'
          ? parsed.noteScale
          : 'standard',
      splitRatio:
        parsed.splitRatio === 'notes-wide' ||
        parsed.splitRatio === 'notes-full' ||
        parsed.splitRatio === 'material-wide'
          ? parsed.splitRatio
          : 'even',
    };
  } catch {
    return DEFAULT_NOTE_LAYOUT;
  }
}

function saveNoteLayoutPrefs(fileId: string, prefs: NoteLayoutPrefs) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(`frogystudy_note_layout_v1_${fileId}`, JSON.stringify(prefs));
  } catch {
    // ignore
  }
}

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
    authReady,
    firebaseUser,
    localBackendAvailable,
    language,
    saveFileNotes,
    toggleFileComplete,
    showToast,
  } = useApp();

  const t = APP_COPY[language].viewer;
  const uid = firebaseUser?.uid || null;
  const [directFile, setDirectFile] = useState<StudyFile | null>(null);
  const [resolvingDirectFile, setResolvingDirectFile] = useState(false);

  const listFile = useMemo(
    () => (Array.isArray(files) ? files.find((f) => f.id === fileId) || null : null),
    [files, fileId]
  );
  const file = listFile || (directFile && directFile.id === fileId ? directFile : null);

  // Notes & Mode
  const [notes, setNotes] = useState('');
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved'>('idle');
  const [textTab, setTextTab] = useState<'edit' | 'preview'>('edit');
  const [paperStyle, setPaperStyle] = useState<PaperStyle>('lined');
  const [viewFocusMode, setViewFocusMode] = useState<ViewerFocusMode>('split');
  const [mobilePane, setMobilePane] = useState<MobileTabMode>('material');

  // Split Ratio, Orientation & Paper Size
  const [noteLayout, setNoteLayout] = useState<NoteLayoutPrefs>(() => loadNoteLayoutPrefs(fileId));
  const splitRatio = noteLayout.splitRatio;

  // Popover states
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [paperMenuOpen, setPaperMenuOpen] = useState(false);
  const [formatMenuOpen, setFormatMenuOpen] = useState(false);

  useEffect(() => {
    const closeAllMenus = () => {
      setMoreMenuOpen(false);
      setPaperMenuOpen(false);
      setFormatMenuOpen(false);
    };
    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target?.closest('[data-viewer-menu]')) {
        closeAllMenus();
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeAllMenus();
    };
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  // Drawing & Touch Mode
  const [ipadMode, setIpadMode] = useState<boolean>(() => detectIsIpad());
  const [applePencilOnly, setApplePencilOnly] = useState<boolean>(true);
  const [tool, setTool] = useState<InkTool>(() => (detectIsIpad() ? 'pen' : 'cursor'));
  const [inkColor, setInkColor] = useState('#1F2A24');
  const [strokeWidth, setStrokeWidth] = useState(2.5);

  // Multi-page Notebook & Material Annotations State
  const [workspacePages, setWorkspacePages] = useState<WorkspacePage[]>([]);
  const [activePageId, setActivePageId] = useState<string | null>(null);
  const [undoHistory, setUndoHistory] = useState<Array<{ pageId: string; prevStrokes: InkStroke[] }>>([]);
  const [inkSaveState, setInkSaveState] = useState<'idle' | 'saving' | 'saved'>('idle');

  // Direct Material Editing State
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
  const [frogyOpen, setFrogyOpen] = useState(false);
  const [frogyPendingPrompt, setFrogyPendingPrompt] = useState<string | null>(null);

  const hydratedFileIdRef = useRef<string | null>(null);
  const lastSavedNotesRef = useRef<string>('');
  const saveTimerRef = useRef<number | null>(null);
  const inkSaveTimersRef = useRef<Record<string, number>>({});
  const editSaveTimerRef = useRef<number | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const isLikelyIpad = useMemo(() => detectIsIpad(), []);

  const materialExcerptForAi = useMemo(() => {
    if (!file) return '';
    if (file.fileType === 'MD') return notes || file.contentText || '';
    if (materialEdit?.plainText) return materialEdit.plainText;
    if (loadedPptxSlides.length > 0 && materialEdit?.kind === 'pptx') {
      return loadedPptxSlides
        .map(
          (s) =>
            `[Slide ${s.slideNumber}${s.title ? `: ${s.title}` : ''}]\n${s.paragraphs.join('\n')}${
              s.notes ? `\n${language === 'en' ? 'Notes' : 'Catatan'}: ${s.notes}` : ''
            }`
        )
        .join('\n\n');
    }
    if (materialEdit?.docxHtml) return extractHtmlPlainText(materialEdit.docxHtml);
    if (extractedMaterialText.trim()) return extractedMaterialText;
    if (loadedPptxSlides.length > 0) {
      return loadedPptxSlides
        .map((s) => `[Slide ${s.slideNumber}: ${s.title}]\n${s.paragraphs.join('\n')}`)
        .join('\n\n');
    }
    if (loadedDocxHtml) return extractHtmlPlainText(loadedDocxHtml);
    return file.contentText || '';
  }, [file, notes, materialEdit, extractedMaterialText, loadedPptxSlides, loadedDocxHtml, language]);

  useEffect(() => {
    setDirectFile(null);
    if (!fileId || listFile || !authReady || loadingUser) {
      setResolvingDirectFile(false);
      return;
    }
    if (uid || !localBackendAvailable) {
      setResolvingDirectFile(false);
      return;
    }

    let active = true;
    setResolvingDirectFile(true);
    apiRequest<{ file?: StudyFile }>(`/api/files/${encodeURIComponent(fileId)}`)
      .then((res) => {
        if (active && res?.file) setDirectFile(res.file);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setResolvingDirectFile(false);
      });

    return () => {
      active = false;
    };
  }, [fileId, listFile, authReady, loadingUser, uid, localBackendAvailable]);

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
      setNoteLayout(loadNoteLayoutPrefs(file.id));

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
          docxHtml:
            loadedDocxHtml ||
            (language === 'en'
              ? '<p>Start editing the DOCX document here...</p>'
              : '<p>Mulai mengedit dokumen DOCX di sini...</p>'),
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
                    paragraphs: [language === 'en' ? 'Key material points' : 'Poin utama materi'],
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
        showToast(t.toastPdfTextTitle, t.toastPdfTextSub, 'sage');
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

  const updateNoteLayout = (updater: (prev: NoteLayoutPrefs) => NoteLayoutPrefs) => {
    setNoteLayout((prev) => {
      const next = updater(prev);
      if (file) saveNoteLayoutPrefs(file.id, next);
      return next;
    });
  };

  const setSplitRatio = (ratio: SplitRatioMode) => {
    updateNoteLayout((prev) => ({ ...prev, splitRatio: ratio }));
  };

  const rotateInkStrokes90 = (strokes: InkStroke[], dir: 'cw' | 'ccw'): InkStroke[] =>
    strokes.map((stk) => ({
      ...stk,
      points: stk.points.map((pt) => {
        const nx = dir === 'cw' ? 1 - pt.y : pt.y;
        const ny = dir === 'cw' ? pt.x : 1 - pt.x;
        return {
          x: Math.max(0, Math.min(1, Math.round(nx * 10000) / 10000)),
          y: Math.max(0, Math.min(1, Math.round(ny * 10000) / 10000)),
          ...(pt.p !== undefined ? { p: pt.p } : {}),
        };
      }),
    }));

  const handleToggleSinglePageOrientation = (pageId: string) => {
    const current = noteLayout.pageOrientations[pageId] || noteLayout.defaultOrientation;
    const nextOrientation: PageOrientation = current === 'portrait' ? 'landscape' : 'portrait';
    const dir: 'cw' | 'ccw' = current === 'portrait' ? 'cw' : 'ccw';

    const targetPage = workspacePages.find((p) => p.id === pageId);
    if (targetPage && targetPage.strokes.length > 0 && file) {
      const rotatedStrokes = rotateInkStrokes90(targetPage.strokes, dir);
      setUndoHistory((hist) => [
        ...hist.slice(-39),
        { pageId: targetPage.id, prevStrokes: targetPage.strokes },
      ]);
      setWorkspacePages((prev) => {
        const updatedPage: WorkspacePage = {
          ...targetPage,
          userId: uid || file.userId,
          strokes: rotatedStrokes,
        };
        const nextPages = prev.map((p) => (p.id === pageId ? updatedPage : p));
        schedulePageSave(updatedPage, nextPages);
        return nextPages;
      });
    }

    if (
      targetPage &&
      targetPage.target === 'material' &&
      targetPage.pdfPageNumber === 0 &&
      targetPage.afterPdfPage > 0 &&
      materialEdit?.kind === 'pdf' &&
      materialEdit.pdfTextBoxes.length > 0
    ) {
      const nextBoxes = materialEdit.pdfTextBoxes.map((b) => {
        if (b.afterPdfPage !== targetPage.afterPdfPage || b.pageNumber !== targetPage.orderIndex) {
          return b;
        }
        const nx = dir === 'cw' ? Math.max(0.02, 1 - b.y - 0.14) : b.y;
        const ny = dir === 'cw' ? b.x : Math.max(0.02, 1 - b.x - 0.14);
        return {
          ...b,
          x: Math.max(0.02, Math.min(0.86, Math.round(nx * 10000) / 10000)),
          y: Math.max(0.02, Math.min(0.9, Math.round(ny * 10000) / 10000)),
        };
      });
      handleUpdateMaterialEdit({ kind: 'pdf', pdfTextBoxes: nextBoxes });
    }

    updateNoteLayout((prev) => ({
      ...prev,
      pageOrientations: {
        ...prev.pageOrientations,
        [pageId]: nextOrientation,
      },
    }));
  };

  const handleSetAllNoteOrientation = (nextOrientation: PageOrientation) => {
    const dir: 'cw' | 'ccw' = nextOrientation === 'landscape' ? 'cw' : 'ccw';
    const noteList = workspacePages.filter((p) => p.target === 'note');
    const noteIds = noteList.map((p) => p.id);

    if (file) {
      const updatesById = new Map<string, WorkspacePage>();
      const undoEntries: Array<{ pageId: string; prevStrokes: InkStroke[] }> = [];

      for (const pg of noteList) {
        const cur = noteLayout.pageOrientations[pg.id] || noteLayout.defaultOrientation;
        if (cur !== nextOrientation && pg.strokes.length > 0) {
          undoEntries.push({ pageId: pg.id, prevStrokes: pg.strokes });
          updatesById.set(pg.id, {
            ...pg,
            userId: uid || file.userId,
            strokes: rotateInkStrokes90(pg.strokes, dir),
          });
        }
      }

      if (updatesById.size > 0) {
        setUndoHistory((hist) => [...hist.slice(-(40 - undoEntries.length)), ...undoEntries]);
        setWorkspacePages((prev) => {
          const nextPages = prev.map((p) => updatesById.get(p.id) || p);
          for (const updated of updatesById.values()) {
            schedulePageSave(updated, nextPages);
          }
          return nextPages;
        });
      }
    }

    updateNoteLayout((prev) => {
      const nextMap = { ...prev.pageOrientations };
      for (const id of noteIds) nextMap[id] = nextOrientation;
      return {
        ...prev,
        defaultOrientation: nextOrientation,
        pageOrientations: nextMap,
      };
    });

    showToast(
      t.toastOrient(nextOrientation === 'landscape' ? t.orientLandscape : t.orientPortrait),
      undefined,
      'sage'
    );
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
    updateNoteLayout((prev) => ({
      ...prev,
      pageOrientations: {
        ...prev.pageOrientations,
        [newPage.id]: prev.defaultOrientation,
      },
    }));
    if (tool === 'cursor') setTool('pen');
    schedulePageSave(newPage, nextPages);
    showToast(t.toastBlankNote, undefined, 'sage');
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
    showToast(t.toastPageDeleted, undefined, 'sage');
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
    showToast(t.toastPdfPageAdded(afterPdfPage), undefined, 'sage');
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
    showToast(t.toastCleared, undefined, 'sage');
  };

  const toggleIpadMode = () => {
    setIpadMode((prev) => {
      const next = !prev;
      if (next) {
        setIsEditingMaterial(false);
        setPdfTextMode(false);
        if (tool === 'cursor') setTool('pen');
        setApplePencilOnly(true);
        showToast(t.toastIpadOnTitle, t.toastIpadOnSub, 'sage');
      } else {
        showToast(t.toastIpadOffTitle, t.toastIpadOffSub, 'sage');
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
    if (nextTool === 'highlighter' && inkColor === '#1F2A24') {
      setInkColor('#FACC15');
    } else if (nextTool === 'pen' && inkColor === '#FACC15') {
      setInkColor('#1F2A24');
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
        showToast(t.toastFallbackMd(res.filename), t.toastFallbackMdSub, 'sage');
      } else {
        showToast(t.toastDownloaded(res.filename), undefined, 'sage');
      }
    } catch (err: any) {
      showToast(t.toastDownloadErr, err?.message, 'error');
    } finally {
      setDownloading(false);
    }
  };

  const handleDownloadPersonalNotes = () => {
    if (!file) return;
    const mdContent =
      notes.trim() ||
      `# ${language === 'en' ? 'Notes' : 'Catatan'}: ${file.title}\n\n${t.noNotesYet}\n`;
    const filename = makeSafeFilename(
      `${file.title}-${language === 'en' ? 'notes' : 'catatan'}`,
      'md'
    );
    triggerBlobDownload(new Blob([mdContent], { type: 'text/markdown;charset=utf-8' }), filename);
    showToast(t.toastNotesDl(filename), undefined, 'sage');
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
      showToast(t.toastPdfExp(filename), undefined, 'pink');
    } catch (err: any) {
      showToast(t.toastPdfExpErr, err?.message || t.toastPdfExpSub, 'error');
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
      showToast(t.toastDocxExp(filename), undefined, 'pink');
    } catch (err: any) {
      showToast(t.toastDocxExpErr, err?.message, 'error');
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
      showToast(t.toastPptxExp(filename), undefined, 'pink');
    } catch (err: any) {
      showToast(t.toastPptxExpErr, err?.message, 'error');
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
      setMaterialReloadTick((tTick) => tTick + 1);
      showToast(t.toastReuploaded(file.fileType), picked.name, 'sage');
    } catch (err: any) {
      showToast(t.toastReuploadErr, err?.message, 'error');
    }
  };

  const { reward } = useReward();
  const reducedMotion = useReducedMotionPref();
  const { triggerReaction } = useMascot();

  const handleMarkComplete = async (e?: React.MouseEvent<HTMLButtonElement>) => {
    if (!file || completing) return;
    const wasCompleted = file.status === 'COMPLETED';
    const fromEl = e?.currentTarget ?? null;
    setCompleting(true);
    try {
      await toggleFileComplete(file);
      if (!wasCompleted) {
        reward({
          coins: 20,
          xp: 50,
          fromElement: fromEl,
          withSmallConfetti: true,
        });
        triggerReaction('happy', 1800);
      }
    } catch (err: any) {
      showToast(t.toastStatusErr, err.message, 'error');
    } finally {
      setCompleting(false);
    }
  };

  if (!authReady || loadingUser || resolvingDirectFile) {
    return (
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <Skeleton className="lg:col-span-6 h-[72vh] rounded-[20px]" />
        <Skeleton className="lg:col-span-6 h-[72vh] rounded-[20px]" />
      </div>
    );
  }

  if (!file) {
    return (
      <EmptyState
        equippedMascot={user?.equippedMascot}
        title={t.notFound}
        description={
          language === 'en'
            ? 'This material could not be found. Return to My Materials to pick another file.'
            : 'Materi ini tidak ditemukan. Kembali ke Materi Saya untuk memilih file lainnya.'
        }
        action={
          <Link to="/drive">
            <Button variant="primary" size="lg" leftIcon={<ArrowLeft className="w-4 h-4" />}>
              {t.backToDrive}
            </Button>
          </Link>
        }
      />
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

  const isDrawModeActive = tool !== 'cursor';
  const showInkCanvasInNotes =
    isDrawModeActive || notePages.some((p) => p.strokes && p.strokes.length > 0);

  // Desktop column spans (Document LEFT, Notes RIGHT)
  const docDesktopSpan =
    viewFocusMode === 'notes-only'
      ? 'lg:hidden'
      : viewFocusMode === 'read-only'
        ? 'lg:flex lg:col-span-12'
        : splitRatio === 'material-wide'
          ? 'lg:flex lg:col-span-7'
          : splitRatio === 'notes-wide'
            ? 'lg:flex lg:col-span-5'
            : 'lg:flex lg:col-span-6';

  const notesDesktopSpan =
    viewFocusMode === 'read-only'
      ? 'lg:hidden'
      : viewFocusMode === 'notes-only'
        ? 'lg:flex lg:col-span-12'
        : splitRatio === 'material-wide'
          ? 'lg:flex lg:col-span-5'
          : splitRatio === 'notes-wide'
            ? 'lg:flex lg:col-span-7'
            : 'lg:flex lg:col-span-6';

  const docMobileClass = mobilePane === 'material' ? 'flex' : 'hidden';
  const notesMobileClass = mobilePane === 'notes' ? 'flex' : 'hidden';

  const activeHintForAi = isEditingMaterial
    ? t.activityHints.editing(file.fileType)
    : pdfTextMode
      ? t.activityHints.pdfText
      : tool !== 'cursor'
        ? t.activityHints.drawing(t.tools[tool], ipadMode)
        : t.activityHints.reading;

  const bottomToolValue: 'cursor' | 'pen' | 'highlighter' =
    tool === 'highlighter' ? 'highlighter' : tool === 'pen' || tool === 'eraser' ? 'pen' : 'cursor';

  const notesSavedLabel =
    saveState === 'saving' || inkSaveState === 'saving' || editSaveState === 'saving'
      ? language === 'en'
        ? 'Saving...'
        : 'Menyimpan...'
      : language === 'en'
        ? '✓ Auto-saved'
        : '✓ Tersimpan otomatis';

  return (
    <div className="space-y-4 min-w-0 pb-16">
      {/* Clean Top Bar: Back, Title + Subject, [Baca saja | Baca + Catat | Catat saja], Lainnya (⋯), Tandai Selesai */}
      <header className="flex flex-col gap-3 pb-4 border-b border-[var(--line)]">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Left: Back + Title & Subject */}
          <div className="flex items-center gap-3 min-w-0 flex-1">
            <Link
              to="/drive"
              aria-label={t.backToDrive}
              className="w-11 h-11 rounded-[14px] border border-[var(--line)] bg-[var(--surface)] hover:bg-[var(--soft)] flex items-center justify-center text-[var(--ink)] shrink-0 transition-colors"
            >
              <ArrowLeft className="w-5 h-5" />
            </Link>

            <div className="min-w-0">
              <h1 className="font-display text-[20px] sm:text-[24px] font-semibold text-[var(--ink)] truncate leading-tight">
                {file.title}
              </h1>
              <p className="text-[13px] text-[var(--muted)] truncate mt-0.5 tabular-nums">
                {file.folderName || (language === 'en' ? 'General' : 'Umum')} · {file.fileType} ·{' '}
                {formatFileSize(file.fileSize)}
                {pdfPageCount > 0 ? ` · ${t.pdfPages(pdfPageCount)}` : ''}
              </p>
            </div>
          </div>

          {/* Right: Ask Frogy + 1-Click Summary + Desktop Mode Switcher + Lainnya (⋯) + Tandai Selesai */}
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <div className="inline-flex items-stretch gap-1.5">
              <button
                type="button"
                onClick={() => setFrogyOpen((v) => !v)}
                aria-expanded={frogyOpen}
                aria-label={APP_COPY[language].frogy.askFrogyTopBtn}
                className={`group inline-flex items-center gap-2 min-h-[44px] px-3 sm:px-3.5 rounded-[14px] border text-[14px] font-semibold whitespace-nowrap transition-all duration-150 cursor-pointer hover:-translate-y-0.5 active:translate-y-0 ${
                  frogyOpen
                    ? 'bg-[var(--green)] text-white border-[var(--green)] shadow-[0_6px_16px_rgba(47,158,107,0.28)]'
                    : 'bg-gradient-to-br from-[#E6F7EE] to-[#D4F0E1] dark:from-[#1B3A2C] dark:to-[#162F24] hover:border-[var(--green)] text-[var(--green-dark)] dark:text-[#86E6B8] border-[var(--green)]/40 shadow-[0_3px_10px_rgba(47,158,107,0.14)]'
                }`}
              >
                <span className="transition-transform duration-200 group-hover:rotate-[-6deg] group-hover:scale-110">
                  <FrogyMascot
                    size="xs"
                    mood={isCompleted ? 'celebrating' : frogyOpen ? 'happy' : 'studying'}
                    equippedMascot={user?.equippedMascot}
                    equippedHat={user?.equippedHat}
                    equippedGlasses={user?.equippedGlasses}
                    className="!w-7 !h-7 shrink-0"
                  />
                </span>
                <span className="inline-flex items-center gap-1">
                  <Sparkles className="w-3.5 h-3.5 shrink-0 opacity-85" />
                  <span>{APP_COPY[language].frogy.askFrogyTopBtn}</span>
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  const summaryPrompt = APP_COPY[language].frogy.quickPrompts[0]?.prompt;
                  if (summaryPrompt) {
                    setFrogyPendingPrompt(summaryPrompt);
                  }
                  setFrogyOpen(true);
                }}
                title={language === 'en' ? '1-click AI summary of this material' : 'Rangkum materi ini 1 klik'}
                aria-label={language === 'en' ? 'Quick Summary' : 'Ringkas'}
                className="inline-flex items-center gap-1.5 min-h-[44px] px-3 rounded-[14px] border border-[var(--line)] bg-[var(--surface)] hover:border-[var(--green)] hover:bg-[var(--green-light)]/50 text-[var(--ink)] hover:text-[var(--green-dark)] dark:hover:text-[#86E6B8] text-[13px] font-semibold whitespace-nowrap transition-all duration-150 cursor-pointer hover:-translate-y-0.5 active:translate-y-0 shadow-[0_2px_6px_rgba(0,0,0,0.04)]"
              >
                <BookText className="w-4 h-4 text-[var(--green)] shrink-0" />
                <span className="hidden sm:inline">{language === 'en' ? 'Summarize' : 'Ringkas'}</span>
              </button>
            </div>

            <div className="hidden lg:block">
              <SegmentedControl<ViewerFocusMode>
                value={viewFocusMode}
                onChange={setViewFocusMode}
                size="sm"
                ariaLabel={language === 'en' ? 'Reading layout mode' : 'Mode tampilan belajar'}
                options={[
                  { value: 'read-only', label: language === 'en' ? 'Read only' : 'Baca saja' },
                  { value: 'split', label: language === 'en' ? 'Read + Notes' : 'Baca + Catat' },
                  { value: 'notes-only', label: language === 'en' ? 'Notes only' : 'Catat saja' },
                ]}
              />
            </div>

            {/* More Options Menu (⋯) */}
            <div className="relative" data-viewer-menu>
              <Button
                variant="secondary"
                size="md"
                onClick={() => {
                  setMoreMenuOpen((v) => !v);
                  setPaperMenuOpen(false);
                  setFormatMenuOpen(false);
                }}
                aria-label={t.optionsBtn}
                aria-expanded={moreMenuOpen}
                leftIcon={<MoreHorizontal className="w-4 h-4" />}
              >
                <span className="hidden sm:inline">{t.optionsBtn}</span>
              </Button>

              {moreMenuOpen && (
                <div className="absolute right-0 mt-2 w-64 rounded-[18px] border border-[var(--line)] bg-[var(--surface)] shadow-[var(--shadow-soft)] p-2 space-y-1 z-40">
                  <button
                    type="button"
                    disabled={downloading}
                    onClick={() => {
                      setMoreMenuOpen(false);
                      handleDownloadOriginal();
                    }}
                    className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-[12px] text-[14px] font-medium text-[var(--ink)] hover:bg-[var(--soft)] cursor-pointer text-left"
                  >
                    <Download className="w-4 h-4 text-[var(--blue)] shrink-0" />
                    <span>{downloading ? t.preparing : t.downloadBtn(file.fileType)}</span>
                  </button>

                  {file.fileType === 'PDF' && (
                    <button
                      type="button"
                      disabled={exportingMaterial}
                      onClick={() => {
                        setMoreMenuOpen(false);
                        handleExportPdfWithExtras();
                      }}
                      className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-[12px] text-[14px] font-medium text-[var(--ink)] hover:bg-[var(--soft)] cursor-pointer text-left"
                    >
                      <FileDown className="w-4 h-4 text-[var(--pink)] shrink-0" />
                      <span>{exportingMaterial ? t.exporting : t.exportPdf}</span>
                    </button>
                  )}

                  {hasDocxEdits && (
                    <button
                      type="button"
                      disabled={exportingMaterial}
                      onClick={() => {
                        setMoreMenuOpen(false);
                        handleExportEditedDocx();
                      }}
                      className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-[12px] text-[14px] font-medium text-[var(--ink)] hover:bg-[var(--soft)] cursor-pointer text-left"
                    >
                      <FileDown className="w-4 h-4 text-[var(--blue)] shrink-0" />
                      <span>{exportingMaterial ? t.exporting : t.exportDocx}</span>
                    </button>
                  )}

                  {hasPptxEdits && (
                    <button
                      type="button"
                      disabled={exportingMaterial}
                      onClick={() => {
                        setMoreMenuOpen(false);
                        handleExportEditedPptx();
                      }}
                      className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-[12px] text-[14px] font-medium text-[var(--ink)] hover:bg-[var(--soft)] cursor-pointer text-left"
                    >
                      <FileDown className="w-4 h-4 text-[var(--yellow)] shrink-0" />
                      <span>{exportingMaterial ? t.exporting : t.exportPptx}</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      setMoreMenuOpen(false);
                      handleDownloadPersonalNotes();
                    }}
                    className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-[12px] text-[14px] font-medium text-[var(--ink)] hover:bg-[var(--soft)] cursor-pointer text-left"
                  >
                    <FileDown className="w-4 h-4 text-[var(--green)] shrink-0" />
                    <span>{t.downloadMdBtn}</span>
                  </button>

                  <div className="my-1 border-t border-[var(--line)]" />

                  <button
                    type="button"
                    onClick={() => {
                      toggleIpadMode();
                      setMoreMenuOpen(false);
                    }}
                    className={`w-full flex items-center justify-between px-3 py-2.5 rounded-[12px] text-[14px] font-medium cursor-pointer ${
                      ipadMode
                        ? 'bg-[var(--green-light)] text-[var(--green-dark)] dark:text-[#7CE0B0]'
                        : 'text-[var(--ink)] hover:bg-[var(--soft)]'
                    }`}
                  >
                    <span className="inline-flex items-center gap-2.5">
                      <Tablet className="w-4 h-4 shrink-0" />
                      <span>{t.ipadMode}</span>
                    </span>
                    {ipadMode && <Check className="w-4 h-4 shrink-0" />}
                  </button>

                  {ipadMode && (
                    <button
                      type="button"
                      onClick={() => setApplePencilOnly((v) => !v)}
                      className="w-full flex items-center justify-between px-3 py-2 rounded-[12px] text-[13px] text-[var(--muted)] hover:bg-[var(--soft)] cursor-pointer"
                    >
                      <span>{applePencilOnly ? t.pencilOnly : t.allTouch}</span>
                      {applePencilOnly && <Check className="w-3.5 h-3.5 text-[var(--green)]" />}
                    </button>
                  )}

                  <div className="hidden lg:block my-1 border-t border-[var(--line)] pt-1">
                    <p className="px-3 py-1 text-[12px] font-semibold text-[var(--muted)]">
                      {language === 'en' ? 'Split Width' : 'Rasio Layar'}
                    </p>
                    {(['even', 'material-wide', 'notes-wide'] as const).map((ratioKey) => (
                      <button
                        key={ratioKey}
                        type="button"
                        onClick={() => {
                          setViewFocusMode('split');
                          setSplitRatio(ratioKey);
                          setMoreMenuOpen(false);
                        }}
                        className={`w-full flex items-center justify-between px-3 py-2 rounded-[10px] text-[13px] cursor-pointer ${
                          splitRatio === ratioKey && viewFocusMode === 'split'
                            ? 'bg-[var(--green-light)] text-[var(--green-dark)] font-semibold'
                            : 'text-[var(--ink)] hover:bg-[var(--soft)]'
                        }`}
                      >
                        <span>{t.splitLabels[ratioKey]}</span>
                        {splitRatio === ratioKey && viewFocusMode === 'split' && (
                          <Check className="w-3.5 h-3.5" />
                        )}
                      </button>
                    ))}
                  </div>

                  {(canDirectEditMaterial || (file.fileType === 'PDF' && pdfPageCount > 0)) && (
                    <div className="my-1 border-t border-[var(--line)] pt-1 space-y-0.5">
                      {canDirectEditMaterial && (
                        <button
                          type="button"
                          onClick={() => {
                            handleToggleEditMaterial();
                            setMoreMenuOpen(false);
                          }}
                          className="w-full flex items-center gap-2.5 px-3 py-2 rounded-[10px] text-[13px] font-medium text-[var(--ink)] hover:bg-[var(--soft)] cursor-pointer text-left"
                        >
                          <Edit3 className="w-4 h-4 text-[var(--green)]" />
                          <span>{isEditingMaterial ? t.finishEdit : t.editFile(file.fileType)}</span>
                        </button>
                      )}
                      {file.fileType === 'PDF' && pdfPageCount > 0 && (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              handleTogglePdfTextMode();
                              setMoreMenuOpen(false);
                            }}
                            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-[10px] text-[13px] font-medium text-[var(--ink)] hover:bg-[var(--soft)] cursor-pointer text-left"
                          >
                            <Type className="w-4 h-4 text-[var(--blue)]" />
                            <span>{pdfTextMode ? t.finishText : t.addPdfText}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              handleAddPdfBlankPage(pdfPageCount, paperStyle);
                              setMoreMenuOpen(false);
                            }}
                            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-[10px] text-[13px] font-medium text-[var(--ink)] hover:bg-[var(--soft)] cursor-pointer text-left"
                          >
                            <FilePlus className="w-4 h-4 text-[var(--green)]" />
                            <span>{t.addPdfPage}</span>
                          </button>
                        </>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Primary CTA: Tandai Selesai */}
            <Button
              variant={isCompleted ? 'soft' : 'primary'}
              size="md"
              disabled={completing}
              onClick={handleMarkComplete}
              leftIcon={<AnimatedCheck checked={isCompleted} size={17} />}
              className={
                isCompleted
                  ? 'bg-[var(--green-light)] text-[var(--green-dark)] dark:text-[#7CE0B0] border-[var(--green)]/30'
                  : ''
              }
            >
              {isCompleted ? t.doneBadge : t.completeBtn}
            </Button>
          </div>
        </div>

        {/* Mobile Tab Switcher: [Materi | Catatan] */}
        <div className="lg:hidden">
          <SegmentedControl<MobileTabMode>
            value={mobilePane}
            onChange={setMobilePane}
            fullWidth
            ariaLabel={language === 'en' ? 'Switch between material and notes' : 'Pilih Materi atau Catatan'}
            options={[
              { value: 'material', label: t.mobileTabs.material },
              { value: 'notes', label: t.mobileTabs.notes },
            ]}
          />
        </div>
      </header>

      {/* Main Split Workspace: LEFT = Document, RIGHT = Catatanku */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* LEFT PANE: Document Viewer */}
        <section
          className={`${docMobileClass} ${docDesktopSpan} flex-col rounded-[20px] border border-[var(--line)] bg-[var(--surface)] shadow-[var(--shadow-card)] overflow-hidden min-w-0 min-h-[520px] lg:min-h-[72vh]`}
        >
          {(isEditingMaterial || pdfTextMode) && (
            <div className="px-4 py-2.5 border-b border-[var(--line)] bg-[var(--green-light)]/50 flex items-center justify-between gap-2">
              <span className="text-[13px] font-semibold text-[var(--green-dark)] dark:text-[#7CE0B0]">
                {isEditingMaterial ? t.activityHints.editing(file.fileType) : t.activityHints.pdfText}
              </span>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  setIsEditingMaterial(false);
                  setPdfTextMode(false);
                }}
              >
                {isEditingMaterial ? t.finishEdit : t.finishText}
              </Button>
            </div>
          )}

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
            pageOrientations={noteLayout.pageOrientations}
            onTogglePageOrientation={handleToggleSinglePageOrientation}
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
              if (typeof text === 'string' && text.trim()) setExtractedMaterialText(text);
              if (image !== undefined) setExtractedMaterialImage(image || null);
            }}
            onReuploadBinary={handleReuploadBinary}
          />
        </section>

        {/* RIGHT PANE: Catatanku */}
        <section
          className={`${notesMobileClass} ${notesDesktopSpan} flex-col min-w-0`}
        >
          <Card padding="none" className="flex flex-col overflow-hidden min-h-[520px] lg:min-h-[72vh]">
            {/* Catatanku Header */}
            <div className="px-4 sm:px-5 py-3.5 border-b border-[var(--line)] flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <h2 className="font-display text-[18px] font-semibold text-[var(--ink)]">
                  {t.notesSpace}
                </h2>
                <motion.span
                  key={notesSavedLabel}
                  initial={reducedMotion ? undefined : { opacity: 0.35 }}
                  animate={{ opacity: 1 }}
                  transition={{ duration: 0.22 }}
                  className="text-[13px] font-medium text-[var(--green-dark)] dark:text-[#7CE0B0] truncate"
                >
                  {notesSavedLabel}
                </motion.span>
              </div>

              {/* Subtle Format menu for text notes */}
              <div className="relative" data-viewer-menu>
                <button
                  type="button"
                  onClick={() => {
                    setFormatMenuOpen((v) => !v);
                    setPaperMenuOpen(false);
                    setMoreMenuOpen(false);
                  }}
                  className="inline-flex items-center gap-1 min-h-[38px] px-3 rounded-[10px] border border-[var(--line)] bg-[var(--soft)]/60 hover:bg-[var(--soft)] text-[13px] font-medium text-[var(--ink)] cursor-pointer"
                >
                  <span>{textTab === 'preview' ? t.editTextBtn : 'Format'}</span>
                  <ChevronDown className="w-3.5 h-3.5 text-[var(--muted)]" />
                </button>

                {formatMenuOpen && (
                  <div className="absolute right-0 mt-1.5 w-52 rounded-[16px] border border-[var(--line)] bg-[var(--surface)] shadow-[var(--shadow-soft)] p-2 space-y-2 z-30">
                    <div className="grid grid-cols-5 gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          insertMarkdownFormat('# ');
                          setFormatMenuOpen(false);
                        }}
                        className="p-2 rounded-lg hover:bg-[var(--soft)] text-[var(--ink)] flex justify-center cursor-pointer"
                        title="Heading 1"
                        aria-label="Heading 1"
                      >
                        <Heading1 className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          insertMarkdownFormat('## ');
                          setFormatMenuOpen(false);
                        }}
                        className="p-2 rounded-lg hover:bg-[var(--soft)] text-[var(--ink)] flex justify-center cursor-pointer"
                        title="Heading 2"
                        aria-label="Heading 2"
                      >
                        <Heading2 className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          insertMarkdownFormat('**', '**');
                          setFormatMenuOpen(false);
                        }}
                        className="p-2 rounded-lg hover:bg-[var(--soft)] text-[var(--ink)] flex justify-center cursor-pointer"
                        title={language === 'en' ? 'Bold' : 'Tebal'}
                        aria-label={language === 'en' ? 'Bold' : 'Tebal'}
                      >
                        <Bold className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          insertMarkdownFormat('- ');
                          setFormatMenuOpen(false);
                        }}
                        className="p-2 rounded-lg hover:bg-[var(--soft)] text-[var(--ink)] flex justify-center cursor-pointer"
                        title={language === 'en' ? 'Bullet List' : 'Daftar'}
                        aria-label={language === 'en' ? 'Bullet List' : 'Daftar'}
                      >
                        <List className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          insertMarkdownFormat('- [ ] ');
                          setFormatMenuOpen(false);
                        }}
                        className="p-2 rounded-lg hover:bg-[var(--soft)] text-[var(--ink)] flex justify-center cursor-pointer"
                        title="Checklist"
                        aria-label="Checklist"
                      >
                        <CheckSquare className="w-4 h-4" />
                      </button>
                    </div>

                    <div className="pt-1.5 border-t border-[var(--line)]">
                      <button
                        type="button"
                        onClick={() => {
                          setTextTab((tab) => (tab === 'edit' ? 'preview' : 'edit'));
                          setFormatMenuOpen(false);
                        }}
                        className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-[10px] bg-[var(--soft)] text-[13px] font-semibold text-[var(--ink)] cursor-pointer"
                      >
                        {textTab === 'edit' ? (
                          <>
                            <Eye className="w-3.5 h-3.5" />
                            <span>{t.previewBtn}</span>
                          </>
                        ) : (
                          <>
                            <Edit3 className="w-3.5 h-3.5" />
                            <span>{t.editTextBtn}</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Lined Paper Notes Body + Optional Drawing Canvas */}
            <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-5">
              {/* Lined Writing Area */}
              <div
                className={`mx-auto w-full rounded-[16px] border border-[var(--line)] overflow-hidden ${
                  paperStyle === 'lined' ? 'note-lined-paper' : 'bg-[var(--surface)]'
                } ${
                  noteLayout.defaultOrientation === 'landscape'
                    ? 'max-w-[1040px]'
                    : 'max-w-[820px]'
                }`}
              >
                {textTab === 'edit' ? (
                  <textarea
                    ref={textareaRef}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder={t.notesPlaceholder}
                    className={`w-full p-4 sm:px-6 sm:py-4 bg-transparent text-[15px] text-[var(--ink)] placeholder:text-[var(--muted)] focus:outline-none resize-y leading-[32px] font-sans ${
                      showInkCanvasInNotes ? 'min-h-[260px]' : 'min-h-[420px] lg:min-h-[54vh]'
                    }`}
                  />
                ) : (
                  <div className="p-5 sm:p-6 min-h-[320px]">
                    {notes.trim() ? (
                      renderMarkdownBlocks(notes)
                    ) : (
                      <p className="text-[14px] text-[var(--muted)]">{t.noNotesYet}</p>
                    )}
                  </div>
                )}
              </div>

              {/* Drawing Canvas Pages (Shown cleanly when Gambar/Stabilo active or drawings exist) */}
              {showInkCanvasInNotes && (
                <div className="space-y-4">
                  {notePages.map((pg, idx) => {
                    const pageOrientation: PageOrientation =
                      noteLayout.pageOrientations[pg.id] || noteLayout.defaultOrientation || 'portrait';
                    const isLandscape = pageOrientation === 'landscape';

                    const sheetSizeClasses =
                      noteLayout.noteScale === 'xlarge'
                        ? isLandscape
                          ? 'w-full min-w-[1080px] max-w-[1360px]'
                          : 'w-full min-w-[920px] max-w-[1120px]'
                        : noteLayout.noteScale === 'large'
                          ? isLandscape
                            ? 'w-full min-w-[860px] max-w-[1080px]'
                            : 'w-full min-w-[760px] max-w-[920px]'
                          : isLandscape
                            ? 'w-full max-w-[1040px]'
                            : 'w-full max-w-[820px]';

                    return (
                      <div key={pg.id} className="w-full overflow-x-auto pb-1">
                        <div
                          className={`relative mx-auto rounded-[16px] border overflow-hidden transition-all ${sheetSizeClasses} ${
                            activePageId === pg.id
                              ? 'border-[var(--green)] ring-2 ring-[var(--green)]/15'
                              : 'border-[var(--line)]'
                          } ${isLandscape ? 'min-h-[260px] sm:min-h-[380px]' : 'min-h-[360px] sm:min-h-[480px]'}`}
                          style={{
                            aspectRatio: isLandscape ? '297 / 210' : '210 / 297',
                          }}
                        >
                          <div className="absolute top-2.5 left-3 right-3 z-10 flex items-center justify-between gap-2 pointer-events-none">
                            <span className="px-2.5 py-1 rounded-full bg-[var(--ink)]/80 text-white text-[12px] font-medium">
                              {t.pageLabel(
                                idx + 1,
                                t.paperStyles[pg.paperStyle || 'lined'],
                                isLandscape ? t.landscape : t.portrait
                              )}
                            </span>

                            <div className="flex items-center gap-1.5 pointer-events-auto">
                              <button
                                type="button"
                                onClick={() => handleToggleSinglePageOrientation(pg.id)}
                                className="inline-flex items-center gap-1 min-h-[32px] px-2.5 py-1 rounded-full bg-[var(--surface)]/95 text-[var(--ink)] border border-[var(--line)] text-[12px] font-medium cursor-pointer"
                                title={isLandscape ? t.rotateToPortrait : t.rotateToLandscape}
                              >
                                <RotateCw className="w-3 h-3" />
                                <span>{isLandscape ? t.portrait : t.landscape}</span>
                              </button>

                              {notePages.length > 1 && (
                                <button
                                  type="button"
                                  onClick={() => handleDeletePage(pg.id)}
                                  className="min-h-[32px] p-1.5 rounded-full bg-[var(--surface)]/95 text-[#DC2626] border border-[var(--line)] cursor-pointer"
                                  title={t.deleteNotePageTitle}
                                  aria-label={t.deleteNotePageTitle}
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </div>

                          <InkCanvas
                            key={pg.id}
                            pageId={pg.id}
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
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Conditional Pen/Highlighter Controls — Visible ONLY when Gambar / Stabilo / Hapus is active */}
            {isDrawModeActive && (
              <div className="px-4 py-2.5 border-t border-[var(--line)] bg-[var(--soft)]/60 flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  {/* Pen colors */}
                  <div className="flex items-center gap-1.5">
                    {INK_COLORS.map((c) => {
                      const colorLabel = language === 'en' ? c.labelEn : c.labelId;
                      return (
                        <button
                          key={c.value}
                          type="button"
                          onClick={() => {
                            setInkColor(c.value);
                            if (tool === 'eraser') setTool('pen');
                          }}
                          className={`w-6 h-6 rounded-full border-2 transition-transform cursor-pointer ${
                            inkColor === c.value
                              ? 'scale-110 border-[var(--ink)] ring-2 ring-[var(--green)]/40'
                              : 'border-[var(--surface)]'
                          }`}
                          style={{ backgroundColor: c.value }}
                          aria-label={colorLabel}
                          title={colorLabel}
                        />
                      );
                    })}
                  </div>

                  {/* Stroke widths */}
                  <div className="inline-flex items-center gap-1 p-0.5 rounded-[10px] bg-[var(--surface)] border border-[var(--line)]">
                    {[
                      { w: 1.8, label: t.thickness.thin },
                      { w: 3.2, label: t.thickness.medium },
                      { w: 5.5, label: t.thickness.thick },
                    ].map((sz) => (
                      <button
                        key={sz.w}
                        type="button"
                        onClick={() => setStrokeWidth(sz.w)}
                        className={`px-2.5 py-1 rounded-[8px] text-[12px] font-semibold cursor-pointer ${
                          Math.abs(strokeWidth - sz.w) < 0.5
                            ? 'bg-[var(--ink)] text-[var(--surface)]'
                            : 'text-[var(--muted)]'
                        }`}
                      >
                        {sz.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Eraser + Undo + Clear */}
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleSelectTool(tool === 'eraser' ? 'pen' : 'eraser')}
                    className={`inline-flex items-center gap-1.5 min-h-[36px] px-2.5 rounded-[10px] text-[13px] font-medium cursor-pointer border ${
                      tool === 'eraser'
                        ? 'bg-[#DC2626] text-white border-[#DC2626]'
                        : 'bg-[var(--surface)] text-[var(--ink)] border-[var(--line)] hover:bg-[var(--soft)]'
                    }`}
                  >
                    <Eraser className="w-3.5 h-3.5" />
                    <span>{t.tools.eraser}</span>
                  </button>

                  <button
                    type="button"
                    disabled={undoHistory.length === 0}
                    onClick={handleUndo}
                    aria-label={t.undoAria}
                    className="inline-flex items-center gap-1 min-h-[36px] px-2.5 rounded-[10px] border border-[var(--line)] bg-[var(--surface)] text-[13px] font-medium text-[var(--ink)] disabled:opacity-40 cursor-pointer"
                  >
                    <Undo2 className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">{t.undo}</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleClearActivePage}
                    aria-label={t.clearAria}
                    title={t.clearTitle}
                    className="inline-flex items-center justify-center min-w-[36px] min-h-[36px] px-2 rounded-[10px] border border-[var(--line)] bg-[var(--surface)] text-[#DC2626] hover:bg-[#FEE2E2]/40 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}

            {/* Minimal Bottom Toolbar: ONLY [Ketik | Gambar | Stabilo] + "Atur kertas" */}
            <div className="px-4 py-3 border-t border-[var(--line)] bg-[var(--surface)] flex items-center justify-between gap-2 flex-wrap">
              <SegmentedControl<'cursor' | 'pen' | 'highlighter'>
                value={bottomToolValue}
                onChange={(val) => handleSelectTool(val)}
                size="sm"
                ariaLabel={language === 'en' ? 'Note tools' : 'Alat catatan'}
                options={[
                  {
                    value: 'cursor',
                    label: t.tools.cursor,
                    icon: <MousePointer2 className="w-4 h-4" />,
                  },
                  {
                    value: 'pen',
                    label: t.tools.pen,
                    icon: <PenTool className="w-4 h-4" />,
                  },
                  {
                    value: 'highlighter',
                    label: t.tools.highlighter,
                    icon: <Highlighter className="w-4 h-4" />,
                  },
                ]}
              />

              {/* Paper Settings Popover ("Atur kertas") */}
              <div className="relative" data-viewer-menu>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    setPaperMenuOpen((v) => !v);
                    setMoreMenuOpen(false);
                    setFormatMenuOpen(false);
                  }}
                  leftIcon={<SlidersHorizontal className="w-4 h-4 text-[var(--muted)]" />}
                >
                  {t.paperBtn}
                </Button>

                {paperMenuOpen && (
                  <div className="absolute right-0 bottom-full mb-2 w-64 rounded-[18px] border border-[var(--line)] bg-[var(--surface)] shadow-[var(--shadow-soft)] p-3.5 space-y-3 z-40">
                    <div>
                      <p className="text-[12px] font-semibold text-[var(--muted)] mb-1.5">
                        {language === 'en' ? 'Line style' : 'Jenis garis'}
                      </p>
                      <div className="grid grid-cols-2 gap-1.5">
                        {PAPER_STYLE_KEYS.map((styleKey) => (
                          <button
                            key={styleKey}
                            type="button"
                            onClick={() => handleChangeNotePaperStyle(styleKey)}
                            className={`px-2.5 py-2 rounded-[10px] text-[13px] font-medium cursor-pointer ${
                              paperStyle === styleKey
                                ? 'bg-[var(--green-light)] text-[var(--green-dark)] font-semibold'
                                : 'bg-[var(--soft)] text-[var(--ink)]'
                            }`}
                          >
                            {t.paperStyles[styleKey]}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <p className="text-[12px] font-semibold text-[var(--muted)] mb-1.5">
                        {language === 'en' ? 'Orientation' : 'Arah kertas'}
                      </p>
                      <div className="grid grid-cols-2 gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleSetAllNoteOrientation('portrait')}
                          className={`inline-flex items-center justify-center gap-1.5 py-2 rounded-[10px] text-[13px] font-medium cursor-pointer ${
                            noteLayout.defaultOrientation === 'portrait'
                              ? 'bg-[var(--green-light)] text-[var(--green-dark)] font-semibold'
                              : 'bg-[var(--soft)] text-[var(--ink)]'
                          }`}
                        >
                          <RectangleVertical className="w-3.5 h-3.5" />
                          <span>{t.portrait}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSetAllNoteOrientation('landscape')}
                          className={`inline-flex items-center justify-center gap-1.5 py-2 rounded-[10px] text-[13px] font-medium cursor-pointer ${
                            noteLayout.defaultOrientation === 'landscape'
                              ? 'bg-[var(--green-light)] text-[var(--green-dark)] font-semibold'
                              : 'bg-[var(--soft)] text-[var(--ink)]'
                          }`}
                        >
                          <RectangleHorizontal className="w-3.5 h-3.5" />
                          <span>{t.landscape}</span>
                        </button>
                      </div>
                    </div>

                    <div>
                      <p className="text-[12px] font-semibold text-[var(--muted)] mb-1.5 inline-flex items-center gap-1">
                        <ZoomIn className="w-3.5 h-3.5" />
                        <span>{language === 'en' ? 'Paper size' : 'Ukuran kertas'}</span>
                      </p>
                      <div className="grid grid-cols-3 gap-1">
                        {(['standard', 'large', 'xlarge'] as const).map((szKey) => (
                          <button
                            key={szKey}
                            type="button"
                            onClick={() =>
                              updateNoteLayout((prev) => ({ ...prev, noteScale: szKey }))
                            }
                            className={`py-1.5 rounded-[8px] text-[12px] font-medium cursor-pointer ${
                              noteLayout.noteScale === szKey
                                ? 'bg-[var(--green-light)] text-[var(--green-dark)] font-semibold'
                                : 'bg-[var(--soft)] text-[var(--ink)]'
                            }`}
                          >
                            {t.zoomLevels[szKey]}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="pt-2 border-t border-[var(--line)]">
                      <button
                        type="button"
                        onClick={() => {
                          handleAddNotePage();
                          setPaperMenuOpen(false);
                        }}
                        className="w-full flex items-center justify-center gap-1.5 py-2 rounded-[10px] bg-[var(--soft)] hover:bg-[var(--line)] text-[13px] font-semibold text-[var(--ink)] cursor-pointer"
                      >
                        <FilePlus className="w-4 h-4 text-[var(--green)]" />
                        <span>{t.addBlankSpace}</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </Card>
        </section>
      </div>

      {/* Ask Frogy AI Assistant Drawer (triggered cleanly from top bar) */}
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
        equippedMascot={user?.equippedMascot}
        equippedHat={user?.equippedHat}
        equippedGlasses={user?.equippedGlasses}
        activityHint={activeHintForAi}
        open={frogyOpen}
        onOpenChange={setFrogyOpen}
        pendingPrompt={frogyPendingPrompt}
        onPendingPromptConsumed={() => setFrogyPendingPrompt(null)}
        hideFloatingButton
      />
    </div>
  );
}
