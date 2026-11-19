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
  Maximize2,
  Minimize2,
  RotateCw,
  RectangleVertical,
  RectangleHorizontal,
  ZoomIn,
  SlidersHorizontal,
  BookOpen,
} from 'lucide-react';
import { apiRequest, formatFileSize } from '../lib/api';
import { useApp } from '../context/AppContext';
import { APP_COPY } from '../lib/i18n';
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

const INK_COLORS = [
  { labelId: 'Hitam Tinta', labelEn: 'Ink Black', value: '#1F1D1A' },
  { labelId: 'Biru Pena', labelEn: 'Pen Blue', value: '#2563EB' },
  { labelId: 'Pink Frogy', labelEn: 'Frogy Pink', value: '#FF4081' },
  { labelId: 'Hijau Sage', labelEn: 'Sage Green', value: '#3E7B58' },
  { labelId: 'Oranye', labelEn: 'Orange', value: '#EA580C' },
  { labelId: 'Ungu', labelEn: 'Purple', value: '#7C5CBF' },
  { labelId: 'Kuning Stabilo', labelEn: 'Highlighter Yellow', value: '#FACC15' },
];

const PAPER_STYLE_KEYS: PaperStyle[] = ['blank', 'lined', 'grid', 'dot'];

type PageOrientation = 'portrait' | 'landscape';
type NoteZoomScale = 'standard' | 'large' | 'xlarge';
type SplitRatioMode = 'even' | 'notes-wide' | 'notes-full' | 'material-wide';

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
    // ignore storage quota errors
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

  // Text Notes (Left GDocs Pane)
  const [notes, setNotes] = useState('');
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved'>('idle');
  const [leftSpaceMode, setLeftSpaceMode] = useState<'hybrid' | 'text' | 'canvas'>('hybrid');
  const [textTab, setTextTab] = useState<'edit' | 'preview'>('edit');
  const [paperStyle, setPaperStyle] = useState<PaperStyle>('lined');

  // Split Ratio, Orientation & Paper Size (Persisted per file)
  const [noteLayout, setNoteLayout] = useState<NoteLayoutPrefs>(() => loadNoteLayoutPrefs(fileId));
  const splitRatio = noteLayout.splitRatio;

  // Mobile / Small-Screen Ergonomic States
  const [mobilePane, setMobilePane] = useState<'both' | 'material' | 'notes'>('both');
  const [mobileHeaderActionsOpen, setMobileHeaderActionsOpen] = useState(false);
  const [mobileInkOptionsOpen, setMobileInkOptionsOpen] = useState(false);
  const [mobileNoteToolsOpen, setMobileNoteToolsOpen] = useState(false);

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
    file,
    notes,
    materialEdit,
    extractedMaterialText,
    loadedPptxSlides,
    loadedDocxHtml,
  ]);

  // Direct-URL / hard-refresh safety fetch if fileId is not yet in files list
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
        if (active && res?.file) {
          setDirectFile(res.file);
        }
      })
      .catch(() => {
        // Not found; fallback UI handles cleanly
      })
      .finally(() => {
        if (active) setResolvingDirectFile(false);
      });

    return () => {
      active = false;
    };
  }, [fileId, listFile, authReady, loadingUser, uid, localBackendAvailable]);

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
      for (const id of noteIds) {
        nextMap[id] = nextOrientation;
      }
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
    if (leftSpaceMode === 'text') setLeftSpaceMode('canvas');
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
        showToast(t.toastIpadOnTitle, t.toastIpadOnSub, 'pink');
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

  const handleMarkComplete = async () => {
    if (!file || completing) return;
    setCompleting(true);
    try {
      await toggleFileComplete(file);
    } catch (err: any) {
      showToast(t.toastStatusErr, err.message, 'error');
    } finally {
      setCompleting(false);
    }
  };

  if (!authReady || loadingUser || resolvingDirectFile) {
    return (
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 animate-pulse">
        <div className="lg:col-span-6 h-[75vh] rounded-2xl bg-[#d8e6f7] dark:bg-[#172a45]" />
        <div className="lg:col-span-6 h-[75vh] rounded-2xl bg-[#d8e6f7] dark:bg-[#172a45]" />
      </div>
    );
  }

  if (!file) {
    return (
      <div className="rounded-2xl border border-[#c5d6ec] dark:border-[#233554] bg-white dark:bg-[#172a45] p-12 text-center">
        <h2 className="font-display text-lg font-bold text-[#0a192f] dark:text-[#e6f1ff]">
          {t.notFound}
        </h2>
        <Link
          to="/drive"
          className="mt-4 inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#0284c7] dark:bg-[#64ffda] text-white dark:text-[#0a192f] text-sm font-semibold"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>{t.backToDrive}</span>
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

  const isNotesFull = splitRatio === 'notes-full';
  const leftColSpan =
    mobilePane === 'material'
      ? 'hidden lg:flex lg:col-span-6'
      : splitRatio === 'notes-full'
        ? 'flex lg:col-span-12'
        : splitRatio === 'notes-wide'
          ? 'flex lg:col-span-8'
          : splitRatio === 'material-wide'
            ? 'flex lg:col-span-4'
            : 'flex lg:col-span-6';
  const rightColSpan =
    mobilePane === 'notes'
      ? 'hidden lg:flex lg:col-span-6'
      : splitRatio === 'notes-full'
        ? 'hidden'
        : splitRatio === 'notes-wide'
          ? 'flex lg:col-span-4'
          : splitRatio === 'material-wide'
            ? 'flex lg:col-span-8'
            : 'flex lg:col-span-6';

  const activeHintForAi = isEditingMaterial
    ? t.activityHints.editing(file.fileType)
    : pdfTextMode
      ? t.activityHints.pdfText
      : tool !== 'cursor'
        ? t.activityHints.drawing(t.tools[tool], ipadMode)
        : t.activityHints.reading;

  return (
    <div className="space-y-3 sm:space-y-4 min-w-0 pb-24 sm:pb-28">
      {/* Studio Header Bar */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3 pb-3 sm:pb-3.5 border-b border-[#c5d6ec] dark:border-[#233554]">
        <div className="min-w-0">
          <Link
            to="/drive"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#0284c7] dark:text-[#64ffda] hover:underline mb-1"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>{t.backToDrive}</span>
          </Link>
          <h1 className="font-display text-lg sm:text-2xl font-bold text-[#0a192f] dark:text-[#e6f1ff] truncate">
            {file.title}
          </h1>
          <p className="text-xs text-[#324a6d] dark:text-[#a8b2d1] mt-0.5 font-mono tabular-nums truncate">
            {file.folderName || t.noFolder} · {file.fileType} · {formatFileSize(file.fileSize)}
            {pdfPageCount > 0 ? ` · ${t.pdfPages(pdfPageCount)}` : ''}
          </p>
        </div>

        {/* Mobile Quick Action Row (<sm) + Full Desktop Row (sm+) */}
        <div className="flex flex-col gap-2">
          <div className="flex items-center gap-2 flex-wrap">
            {/* Primary Mark Complete CTA */}
            <button
              type="button"
              disabled={completing}
              onClick={handleMarkComplete}
              className={`inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer flex-1 sm:flex-initial ${
                isCompleted
                  ? 'bg-[#10b981] text-white hover:bg-[#059669]'
                  : 'bg-[#FF4081] hover:bg-[#E73370] text-white'
              }`}
            >
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{isCompleted ? t.doneBadge : t.completeBtn}</span>
            </button>

            <button
              type="button"
              disabled={downloading}
              onClick={handleDownloadOriginal}
              className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3 py-1.5 rounded-xl border border-[#c5d6ec] dark:border-[#233554] bg-white dark:bg-[#172a45] text-xs font-semibold text-[#0a192f] dark:text-[#e6f1ff] hover:border-[#64ffda] transition-colors whitespace-nowrap cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 shrink-0" />
              <span>{downloading ? t.preparing : t.downloadBtn(file.fileType)}</span>
            </button>

            {/* Mobile Extra Tools Drawer Toggle (<sm) */}
            <button
              type="button"
              onClick={() => setMobileHeaderActionsOpen((v) => !v)}
              className={`sm:hidden inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3 py-1.5 rounded-xl border text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                mobileHeaderActionsOpen
                  ? 'border-[#64ffda] bg-[#0a192f] text-[#64ffda]'
                  : 'border-[#c5d6ec] dark:border-[#233554] bg-white dark:bg-[#172a45] text-[#0a192f] dark:text-[#e6f1ff]'
              }`}
              aria-label={t.optionsAria}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>{t.optionsBtn}</span>
            </button>

            {/* Desktop/Tablet Inline Secondary Actions (sm+) */}
            <div className="hidden sm:flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={toggleIpadMode}
                className={`inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-bold transition-all whitespace-nowrap cursor-pointer border ${
                  ipadMode
                    ? 'bg-[#0284c7] border-[#0284c7] text-white shadow-xs'
                    : 'bg-white dark:bg-[#172a45] border-[#c5d6ec] dark:border-[#233554] text-[#0284c7] dark:text-[#64ffda] hover:border-[#64ffda]'
                }`}
              >
                <Tablet className="w-4 h-4 shrink-0" />
                <span>
                  {ipadMode
                    ? t.pencilActive
                    : isLikelyIpad
                      ? t.ipadPencil
                      : t.ipadMode}
                </span>
              </button>

              {/* Split Ratio Control */}
              <div className="hidden lg:inline-flex items-center p-1 rounded-xl bg-[#d8e6f7] dark:bg-[#112240]">
                <Columns2 className="w-3.5 h-3.5 text-[#324a6d] dark:text-[#a8b2d1] mx-1.5" />
                {(['even', 'notes-wide', 'notes-full', 'material-wide'] as const).map((key) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setSplitRatio(key)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      splitRatio === key
                        ? 'bg-white dark:bg-[#172a45] text-[#0a192f] dark:text-[#e6f1ff] shadow-xs'
                        : 'text-[#324a6d] dark:text-[#a8b2d1]'
                    }`}
                  >
                    {t.splitLabels[key]}
                  </button>
                ))}
              </div>

              {file.fileType === 'PDF' && (
                <button
                  type="button"
                  disabled={exportingMaterial}
                  onClick={handleExportPdfWithExtras}
                  className="inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 rounded-xl border border-[#38bdf8]/45 bg-[#edf4fc] dark:bg-[#112240] text-xs font-semibold text-[#0369a1] dark:text-[#64ffda] hover:border-[#64ffda] transition-colors whitespace-nowrap cursor-pointer"
                >
                  <FileDown className="w-3.5 h-3.5" />
                  <span>{exportingMaterial ? t.exporting : t.exportPdf}</span>
                </button>
              )}

              {hasDocxEdits && (
                <button
                  type="button"
                  disabled={exportingMaterial}
                  onClick={handleExportEditedDocx}
                  className="inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 rounded-xl border border-[#38bdf8]/45 bg-[#edf4fc] dark:bg-[#112240] text-xs font-semibold text-[#0369a1] dark:text-[#64ffda] hover:border-[#64ffda] transition-colors whitespace-nowrap cursor-pointer"
                >
                  <FileDown className="w-3.5 h-3.5" />
                  <span>{exportingMaterial ? t.exporting : t.exportDocx}</span>
                </button>
              )}

              {hasPptxEdits && (
                <button
                  type="button"
                  disabled={exportingMaterial}
                  onClick={handleExportEditedPptx}
                  className="inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 rounded-xl border border-[#fbbf24]/45 bg-[#FEF7EA] dark:bg-[#232018] text-xs font-semibold text-[#9B5D08] dark:text-[#fbbf24] hover:border-[#fbbf24] transition-colors whitespace-nowrap cursor-pointer"
                >
                  <FileDown className="w-3.5 h-3.5" />
                  <span>{exportingMaterial ? t.exporting : t.exportPptx}</span>
                </button>
              )}
            </div>
          </div>

          {/* Mobile Expandable Secondary Actions (<sm) */}
          {mobileHeaderActionsOpen && (
            <div className="sm:hidden flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                onClick={toggleIpadMode}
                className={`inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap cursor-pointer border ${
                  ipadMode
                    ? 'bg-[#0284c7] border-[#0284c7] text-white'
                    : 'bg-white dark:bg-[#172a45] border-[#c5d6ec] dark:border-[#233554] text-[#0284c7] dark:text-[#64ffda]'
                }`}
              >
                <Tablet className="w-4 h-4 shrink-0" />
                <span>{ipadMode ? t.stylusActive : t.stylusMode}</span>
              </button>

              {file.fileType === 'PDF' && (
                <button
                  type="button"
                  disabled={exportingMaterial}
                  onClick={handleExportPdfWithExtras}
                  className="inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 rounded-xl border border-[#38bdf8]/45 bg-[#edf4fc] dark:bg-[#112240] text-xs font-semibold text-[#0369a1] dark:text-[#64ffda] whitespace-nowrap cursor-pointer"
                >
                  <FileDown className="w-3.5 h-3.5" />
                  <span>{exportingMaterial ? t.exporting : t.exportPdf}</span>
                </button>
              )}

              {hasDocxEdits && (
                <button
                  type="button"
                  disabled={exportingMaterial}
                  onClick={handleExportEditedDocx}
                  className="inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 rounded-xl border border-[#38bdf8]/45 bg-[#edf4fc] dark:bg-[#112240] text-xs font-semibold text-[#0369a1] dark:text-[#64ffda] whitespace-nowrap cursor-pointer"
                >
                  <FileDown className="w-3.5 h-3.5" />
                  <span>{exportingMaterial ? t.exporting : t.exportDocx}</span>
                </button>
              )}

              {hasPptxEdits && (
                <button
                  type="button"
                  disabled={exportingMaterial}
                  onClick={handleExportEditedPptx}
                  className="inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 rounded-xl border border-[#fbbf24]/45 bg-[#FEF7EA] dark:bg-[#232018] text-xs font-semibold text-[#9B5D08] dark:text-[#fbbf24] whitespace-nowrap cursor-pointer"
                >
                  <FileDown className="w-3.5 h-3.5" />
                  <span>{exportingMaterial ? t.exporting : t.exportPptx}</span>
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Mobile & Tablet (<lg) Quick Workspace Switcher — prevents endless scrolling between Notes & Material */}
      <div className="lg:hidden grid grid-cols-3 gap-1 p-1 rounded-xl bg-[#d8e6f7] dark:bg-[#112240] border border-[#c5d6ec] dark:border-[#233554]">
        {(
          [
            { key: 'both', label: t.mobileTabs.both, icon: Columns2 },
            { key: 'material', label: t.mobileTabs.material, icon: BookOpen },
            { key: 'notes', label: t.mobileTabs.notes, icon: PenTool },
          ] as const
        ).map(({ key, label, icon: Icon }) => (
          <button
            key={key}
            type="button"
            onClick={() => {
              setMobilePane(key);
              if (key !== 'notes' && splitRatio === 'notes-full') {
                setSplitRatio('even');
              }
            }}
            className={`min-h-[40px] inline-flex items-center justify-center gap-1.5 px-2 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
              mobilePane === key
                ? 'bg-white dark:bg-[#172a45] text-[#0a192f] dark:text-[#64ffda] shadow-xs'
                : 'text-[#324a6d] dark:text-[#a8b2d1]'
            }`}
          >
            <Icon className="w-3.5 h-3.5 shrink-0" />
            <span>{label}</span>
          </button>
        ))}
      </div>

      {/* Unified Drawing & Apple Pencil Pen Dock (non-sticky on mobile so reading/writing viewport stays generous) */}
      <div className="md:sticky md:top-[64px] z-20 rounded-2xl border border-[#c5d6ec] dark:border-[#233554] bg-white/95 dark:bg-[#172a45]/95 px-2.5 py-2 sm:px-3.5 sm:py-2.5 shadow-xs space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-1.5 sm:gap-2">
          {/* Core Drawing / Navigation Tools */}
          <div className="flex items-center gap-1 sm:gap-1.5 overflow-x-auto no-scrollbar py-0.5">
            {(
              [
                { key: 'cursor', label: t.tools.cursor, shortLabel: t.tools.cursorShort, icon: MousePointer2 },
                { key: 'pen', label: t.tools.pen, shortLabel: t.tools.penShort, icon: PenTool },
                { key: 'highlighter', label: t.tools.highlighter, shortLabel: t.tools.highlighterShort, icon: Highlighter },
                { key: 'eraser', label: t.tools.eraser, shortLabel: t.tools.eraserShort, icon: Eraser },
              ] as const
            ).map(({ key, label, shortLabel, icon: Icon }) => (
              <button
                key={key}
                type="button"
                onClick={() => handleSelectTool(key)}
                className={`inline-flex items-center gap-1.5 min-h-[38px] px-2.5 sm:px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  tool === key
                    ? key === 'pen' || key === 'highlighter'
                      ? 'bg-[#FF4081] text-white'
                      : key === 'eraser'
                        ? 'bg-[#DC2626] text-white'
                        : 'bg-[#0a192f] dark:bg-[#64ffda] text-[#e6f1ff] dark:text-[#0a192f]'
                    : 'bg-[#edf4fc] dark:bg-[#0a192f] text-[#324a6d] dark:text-[#e6f1ff] hover:bg-[#d8e6f7] dark:hover:bg-[#1d3456]'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span className="sm:hidden">{shortLabel}</span>
                <span className="hidden sm:inline">{label}</span>
              </button>
            ))}

            {ipadMode && (
              <button
                type="button"
                onClick={() => setApplePencilOnly((v) => !v)}
                className={`hidden sm:inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  applePencilOnly
                    ? 'border-[#38bdf8] bg-[#edf4fc] dark:bg-[#0a192f] text-[#0369a1] dark:text-[#64ffda]'
                    : 'border-[#c5d6ec] dark:border-[#233554] bg-transparent text-[#324a6d] dark:text-[#a8b2d1]'
                }`}
                title={t.pencilOnlyTitle}
              >
                <Tablet className="w-3.5 h-3.5" />
                <span>{applePencilOnly ? t.pencilOnly : t.allTouch}</span>
              </button>
            )}
          </div>

          {/* Mobile Compact Right Controls: Active Ink Color Trigger + Undo + Clear */}
          <div className="flex items-center gap-1.5 shrink-0 sm:hidden">
            <button
              type="button"
              onClick={() => setMobileInkOptionsOpen((v) => !v)}
              className={`inline-flex items-center gap-1.5 min-h-[38px] px-2.5 py-1.5 rounded-xl border text-xs font-semibold cursor-pointer ${
                mobileInkOptionsOpen
                  ? 'border-[#FF4081] bg-[#fff0f6] dark:bg-[#1f3454] text-[#0a192f] dark:text-[#e6f1ff]'
                  : 'border-[#c5d6ec] dark:border-[#233554] bg-[#edf4fc] dark:bg-[#0a192f] text-[#0a192f] dark:text-[#e6f1ff]'
              }`}
              aria-label={t.inkAria}
            >
              <span
                className="w-4 h-4 rounded-full border border-white dark:border-[#233554] shrink-0"
                style={{ backgroundColor: inkColor }}
              />
              <span>{t.inkBtn}</span>
            </button>

            <button
              type="button"
              disabled={undoHistory.length === 0}
              onClick={handleUndo}
              className="min-w-[38px] min-h-[38px] inline-flex items-center justify-center rounded-xl border border-[#c5d6ec] dark:border-[#233554] text-[#0a192f] dark:text-[#e6f1ff] disabled:opacity-40 cursor-pointer"
              aria-label={t.undoAria}
            >
              <Undo2 className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={handleClearActivePage}
              className="min-w-[38px] min-h-[38px] inline-flex items-center justify-center rounded-xl border border-[#c5d6ec] dark:border-[#233554] text-[#DC2626] dark:text-[#f87171] cursor-pointer"
              aria-label={t.clearAria}
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </div>

          {/* Desktop/Tablet Inline Ink Colors, Width & Undo (sm+) */}
          <div className="hidden sm:flex items-center gap-2 flex-wrap">
            <div className="flex items-center gap-1.5">
              {INK_COLORS.map((c) => {
                const colorLabel = language === 'en' ? c.labelEn : c.labelId;
                return (
                  <button
                    key={c.value}
                    type="button"
                    onClick={() => {
                      setInkColor(c.value);
                      if (tool === 'cursor' || tool === 'eraser') setTool('pen');
                    }}
                    className={`w-6 h-6 sm:w-7 sm:h-7 rounded-full border-2 transition-transform cursor-pointer ${
                      inkColor === c.value
                        ? 'scale-110 border-[#0a192f] dark:border-[#64ffda] ring-2 ring-offset-1 ring-[#FF4081]'
                        : 'border-white dark:border-[#233554]'
                    }`}
                    style={{ backgroundColor: c.value }}
                    aria-label={colorLabel}
                    title={colorLabel}
                  />
                );
              })}
            </div>

            <div className="inline-flex items-center p-0.5 rounded-xl bg-[#d8e6f7] dark:bg-[#0a192f]">
              {[
                { w: 1.8, label: t.thickness.thin },
                { w: 3.2, label: t.thickness.medium },
                { w: 5.5, label: t.thickness.thick },
              ].map((sz) => (
                <button
                  key={sz.w}
                  type="button"
                  onClick={() => setStrokeWidth(sz.w)}
                  className={`px-2 sm:px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer ${
                    Math.abs(strokeWidth - sz.w) < 0.5
                      ? 'bg-white dark:bg-[#172a45] text-[#0a192f] dark:text-[#e6f1ff] shadow-xs'
                      : 'text-[#324a6d] dark:text-[#a8b2d1]'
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
                className="inline-flex items-center gap-1 min-h-[36px] px-2.5 py-1 rounded-xl border border-[#c5d6ec] dark:border-[#233554] text-xs font-semibold text-[#0a192f] dark:text-[#e6f1ff] disabled:opacity-40 cursor-pointer"
                title={t.undoAria}
              >
                <Undo2 className="w-3.5 h-3.5" />
                <span>{t.undo}</span>
              </button>
              <button
                type="button"
                onClick={handleClearActivePage}
                className="inline-flex items-center gap-1 min-h-[36px] px-2.5 py-1 rounded-xl border border-[#c5d6ec] dark:border-[#233554] text-xs font-semibold text-[#DC2626] dark:text-[#f87171] hover:bg-[#FEE2E2]/50 dark:hover:bg-[#3b1c24] cursor-pointer"
                title={t.clearTitle}
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{t.clear}</span>
              </button>
            </div>

            {(inkSaveState !== 'idle' || editSaveState !== 'idle') && (
              <span className="text-[11px] font-mono text-[#324a6d] dark:text-[#64ffda]">
                {inkSaveState === 'saving' || editSaveState === 'saving'
                  ? t.saving
                  : t.changesSaved}
              </span>
            )}
          </div>
        </div>

        {/* Mobile Expandable Color & Thickness Row (<sm) */}
        {mobileInkOptionsOpen && (
          <div className="sm:hidden pt-2 border-t border-[#e2ecf8] dark:border-[#233554] flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex items-center gap-2 flex-wrap">
              {INK_COLORS.map((c) => {
                const colorLabel = language === 'en' ? c.labelEn : c.labelId;
                return (
                  <button
                    key={c.value}
                    type="button"
                    onClick={() => {
                      setInkColor(c.value);
                      if (tool === 'cursor' || tool === 'eraser') setTool('pen');
                    }}
                    className={`w-7 h-7 rounded-full border-2 transition-transform cursor-pointer ${
                      inkColor === c.value
                        ? 'scale-110 border-[#0a192f] dark:border-[#64ffda] ring-2 ring-offset-1 ring-[#FF4081]'
                        : 'border-white dark:border-[#233554]'
                    }`}
                    style={{ backgroundColor: c.value }}
                    aria-label={colorLabel}
                  />
                );
              })}
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <div className="inline-flex items-center p-0.5 rounded-xl bg-[#d8e6f7] dark:bg-[#0a192f]">
                {[
                  { w: 1.8, label: t.thickness.thin },
                  { w: 3.2, label: t.thickness.medium },
                  { w: 5.5, label: t.thickness.thick },
                ].map((sz) => (
                  <button
                    key={sz.w}
                    type="button"
                    onClick={() => setStrokeWidth(sz.w)}
                    className={`min-h-[32px] px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer ${
                      Math.abs(strokeWidth - sz.w) < 0.5
                        ? 'bg-white dark:bg-[#172a45] text-[#0a192f] dark:text-[#e6f1ff] shadow-xs'
                        : 'text-[#324a6d] dark:text-[#a8b2d1]'
                    }`}
                  >
                    {sz.label}
                  </button>
                ))}
              </div>

              {ipadMode && (
                <button
                  type="button"
                  onClick={() => setApplePencilOnly((v) => !v)}
                  className={`min-h-[32px] px-2.5 py-1 rounded-lg text-[11px] font-semibold border cursor-pointer ${
                    applePencilOnly
                      ? 'border-[#38bdf8] bg-[#edf4fc] dark:bg-[#0a192f] text-[#0369a1] dark:text-[#64ffda]'
                      : 'border-[#c5d6ec] dark:border-[#233554] text-[#324a6d] dark:text-[#a8b2d1]'
                  }`}
                >
                  {applePencilOnly ? t.stylusOnly : t.allTouch}
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Google Docs + GoodNotes Side-by-Side Split: LEFT = Blank Space & Notes, RIGHT = Material File */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5 items-start">
        {/* LEFT PANE: Blank Space (GDocs Text Notes + Apple Pencil Drawing Pages) */}
        <section className={`${leftColSpan} flex flex-col gap-4 min-w-0`}>
          <div className="rounded-2xl border border-[#c5d6ec] dark:border-[#233554] bg-white dark:bg-[#172a45] flex flex-col overflow-hidden">
            {/* Left Pane Header */}
            <div className="px-3.5 sm:px-4 py-2.5 sm:py-3 border-b border-[#e2ecf8] dark:border-[#233554] flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xs font-bold text-[#0a192f] dark:text-[#e6f1ff]">
                  {t.notesSpace} {isNotesFull ? t.fullscreenTag : ''}
                </span>
                <span className="text-[11px] font-mono text-[#324a6d] dark:text-[#a8b2d1]">
                  {saveState === 'saving'
                    ? `· ${t.saving}`
                    : saveState === 'saved'
                      ? t.savedState
                      : t.autoSaveState}
                </span>
              </div>

              <div className="flex items-center gap-1.5 flex-wrap">
                <div className="inline-flex items-center p-0.5 rounded-lg bg-[#d8e6f7] dark:bg-[#0a192f]">
                  {(['hybrid', 'text', 'canvas'] as const).map((key) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setLeftSpaceMode(key)}
                      className={`min-h-[32px] px-2 sm:px-2.5 py-1 rounded-md text-[11px] font-semibold cursor-pointer whitespace-nowrap shrink-0 ${
                        leftSpaceMode === key
                          ? 'bg-white dark:bg-[#172a45] text-[#0a192f] dark:text-[#e6f1ff] shadow-xs'
                          : 'text-[#324a6d] dark:text-[#a8b2d1]'
                      }`}
                    >
                      {t.spaceModes[key]}
                    </button>
                  ))}
                </div>

                {/* Expand / Collapse Notes Workspace (Desktop lg+) */}
                <button
                  type="button"
                  onClick={() => setSplitRatio(isNotesFull ? 'even' : 'notes-full')}
                  className={`hidden lg:inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
                    isNotesFull
                      ? 'border-[#64ffda] bg-[#0a192f] text-[#64ffda]'
                      : 'border-[#c5d6ec] dark:border-[#233554] bg-white dark:bg-[#0a192f] text-[#0a192f] dark:text-[#e6f1ff] hover:border-[#64ffda]'
                  }`}
                  title={isNotesFull ? t.collapseTitle : t.expandTitle}
                >
                  {isNotesFull ? (
                    <>
                      <Minimize2 className="w-3 h-3" />
                      <span>{t.showMaterial}</span>
                    </>
                  ) : (
                    <>
                      <Maximize2 className="w-3 h-3" />
                      <span>{t.expandSpace}</span>
                    </>
                  )}
                </button>

                {/* Mobile Paper & Format Options Toggle (<md) */}
                <button
                  type="button"
                  onClick={() => setMobileNoteToolsOpen((v) => !v)}
                  className={`md:hidden inline-flex items-center gap-1 min-h-[34px] px-2.5 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer whitespace-nowrap shrink-0 ${
                    mobileNoteToolsOpen
                      ? 'border-[#64ffda] bg-[#0a192f] text-[#64ffda]'
                      : 'border-[#c5d6ec] dark:border-[#233554] bg-white dark:bg-[#0a192f] text-[#0a192f] dark:text-[#e6f1ff]'
                  }`}
                >
                  <SlidersHorizontal className="w-3 h-3" />
                  <span>{t.paperBtn}</span>
                </button>

                <button
                  type="button"
                  onClick={handleDownloadPersonalNotes}
                  className="hidden md:inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#c5d6ec] dark:border-[#233554] text-[11px] font-semibold text-[#0a192f] dark:text-[#e6f1ff] hover:border-[#64ffda] cursor-pointer whitespace-nowrap shrink-0"
                  title={t.downloadMdTitle}
                >
                  <Download className="w-3 h-3" />
                  <span>.MD</span>
                </button>

                <button
                  type="button"
                  onClick={() => persistNotes(notes)}
                  className="inline-flex items-center gap-1 min-h-[34px] px-2.5 py-1 rounded-lg bg-[#0ea5e9]/15 dark:bg-[#64ffda]/15 text-[#0369a1] dark:text-[#64ffda] hover:opacity-90 text-[11px] font-semibold cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Save className="w-3 h-3" />
                  <span>{t.saveBtn}</span>
                </button>
              </div>
            </div>

            {/* GDocs Formatting Toolbar & Paper Orientation / Size / Style Selector (always shown md+, toggled on <md) */}
            <div
              className={`${
                mobileNoteToolsOpen ? 'flex' : 'hidden md:flex'
              } px-3.5 sm:px-4 py-2 border-b border-[#e2ecf8] dark:border-[#233554] bg-[#edf4fc] dark:bg-[#112240] items-center justify-between gap-2.5 flex-wrap`}
            >
              {leftSpaceMode !== 'canvas' ? (
                <div className="flex items-center gap-1 flex-wrap">
                  <button
                    type="button"
                    onClick={() => insertMarkdownFormat('# ')}
                    className="p-1.5 rounded-lg hover:bg-[#d8e6f7] dark:hover:bg-[#1d3456] text-[#324a6d] dark:text-[#e6f1ff] cursor-pointer"
                    title="Heading 1"
                  >
                    <Heading1 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => insertMarkdownFormat('## ')}
                    className="p-1.5 rounded-lg hover:bg-[#d8e6f7] dark:hover:bg-[#1d3456] text-[#324a6d] dark:text-[#e6f1ff] cursor-pointer"
                    title="Heading 2"
                  >
                    <Heading2 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => insertMarkdownFormat('**', '**')}
                    className="p-1.5 rounded-lg hover:bg-[#d8e6f7] dark:hover:bg-[#1d3456] text-[#324a6d] dark:text-[#e6f1ff] cursor-pointer"
                    title={language === 'en' ? 'Bold' : 'Tebal'}
                  >
                    <Bold className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => insertMarkdownFormat('- ')}
                    className="p-1.5 rounded-lg hover:bg-[#d8e6f7] dark:hover:bg-[#1d3456] text-[#324a6d] dark:text-[#e6f1ff] cursor-pointer"
                    title={language === 'en' ? 'Bullet List' : 'Daftar Poin'}
                  >
                    <List className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => insertMarkdownFormat('- [ ] ')}
                    className="p-1.5 rounded-lg hover:bg-[#d8e6f7] dark:hover:bg-[#1d3456] text-[#324a6d] dark:text-[#e6f1ff] cursor-pointer"
                    title="Checklist"
                  >
                    <CheckSquare className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setTextTab((tab) => (tab === 'edit' ? 'preview' : 'edit'))}
                    className="ml-1 inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white dark:bg-[#172a45] border border-[#c5d6ec] dark:border-[#233554] text-[11px] font-semibold text-[#0a192f] dark:text-[#e6f1ff] cursor-pointer whitespace-nowrap shrink-0"
                  >
                    {textTab === 'edit' ? (
                      <>
                        <Eye className="w-3 h-3" />
                        <span>{t.previewBtn}</span>
                      </>
                    ) : (
                      <>
                        <Edit3 className="w-3 h-3" />
                        <span>{t.editTextBtn}</span>
                      </>
                    )}
                  </button>
                </div>
              ) : (
                <span className="text-[11px] font-medium text-[#324a6d] dark:text-[#a8b2d1]">
                  {t.freeCanvasPages(notePages.length)}
                </span>
              )}

              {/* Paper Orientation (Portrait/Landscape), Paper Scale & Paper Texture */}
              <div className="flex items-center gap-2 flex-wrap">
                {/* Orientation Toggle (Portrait / Landscape) */}
                <div
                  className="inline-flex items-center p-0.5 rounded-lg bg-[#d8e6f7] dark:bg-[#0a192f]"
                  title={t.orientTitle}
                >
                  <button
                    type="button"
                    onClick={() => handleSetAllNoteOrientation('portrait')}
                    className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-semibold cursor-pointer whitespace-nowrap shrink-0 ${
                      noteLayout.defaultOrientation === 'portrait'
                        ? 'bg-white dark:bg-[#172a45] text-[#0a192f] dark:text-[#64ffda] shadow-xs'
                        : 'text-[#324a6d] dark:text-[#a8b2d1]'
                    }`}
                  >
                    <RectangleVertical className="w-3 h-3" />
                    <span>{t.portrait}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSetAllNoteOrientation('landscape')}
                    className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-semibold cursor-pointer whitespace-nowrap shrink-0 ${
                      noteLayout.defaultOrientation === 'landscape'
                        ? 'bg-white dark:bg-[#172a45] text-[#0a192f] dark:text-[#64ffda] shadow-xs'
                        : 'text-[#324a6d] dark:text-[#a8b2d1]'
                    }`}
                  >
                    <RectangleHorizontal className="w-3 h-3" />
                    <span>{t.landscape}</span>
                  </button>
                </div>

                {/* Paper Size / Zoom Control */}
                <div
                  className="inline-flex items-center p-0.5 rounded-lg bg-[#d8e6f7] dark:bg-[#0a192f]"
                  title={t.zoomTitle}
                >
                  <ZoomIn className="w-3 h-3 text-[#324a6d] dark:text-[#a8b2d1] mx-1.5" />
                  {(['standard', 'large', 'xlarge'] as const).map((szKey) => (
                    <button
                      key={szKey}
                      type="button"
                      onClick={() =>
                        updateNoteLayout((prev) => ({ ...prev, noteScale: szKey }))
                      }
                      className={`px-2 py-1 rounded-md text-[11px] font-semibold cursor-pointer whitespace-nowrap shrink-0 ${
                        noteLayout.noteScale === szKey
                          ? 'bg-white dark:bg-[#172a45] text-[#0a192f] dark:text-[#64ffda] shadow-xs'
                          : 'text-[#324a6d] dark:text-[#a8b2d1]'
                      }`}
                    >
                      {t.zoomLevels[szKey]}
                    </button>
                  ))}
                </div>

                {/* Paper Texture Switcher */}
                {leftSpaceMode !== 'text' && (
                  <div className="flex items-center gap-1 flex-wrap">
                    {PAPER_STYLE_KEYS.map((styleKey) => (
                      <button
                        key={styleKey}
                        type="button"
                        onClick={() => handleChangeNotePaperStyle(styleKey)}
                        className={`px-2 py-1 rounded-md text-[11px] font-semibold cursor-pointer whitespace-nowrap shrink-0 ${
                          paperStyle === styleKey
                            ? 'bg-[#0284c7] dark:bg-[#64ffda] text-white dark:text-[#0a192f]'
                            : 'bg-white dark:bg-[#172a45] text-[#324a6d] dark:text-[#a8b2d1] border border-[#c5d6ec] dark:border-[#233554]'
                        }`}
                      >
                        {t.paperStyles[styleKey]}
                      </button>
                    ))}
                  </div>
                )}

                <button
                  type="button"
                  onClick={handleDownloadPersonalNotes}
                  className="md:hidden inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-[#c5d6ec] dark:border-[#233554] bg-white dark:bg-[#172a45] text-[11px] font-semibold text-[#0a192f] dark:text-[#e6f1ff] cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Download className="w-3 h-3" />
                  <span>{t.downloadMdBtn}</span>
                </button>
              </div>
            </div>

            {/* Left Pane Body (Generous height without cramped inner box) */}
            <div className="p-3 sm:p-5 space-y-4 sm:space-y-5">
              {/* GDocs Text Editor Block */}
              {leftSpaceMode !== 'canvas' && (
                <div
                  className={`mx-auto w-full rounded-xl border border-[#c5d6ec] dark:border-[#233554] bg-[#edf4fc] dark:bg-[#0a192f] transition-all ${
                    noteLayout.defaultOrientation === 'landscape'
                      ? 'max-w-[1120px]'
                      : 'max-w-[840px]'
                  }`}
                >
                  {textTab === 'edit' ? (
                    <textarea
                      ref={textareaRef}
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder={t.notesPlaceholder}
                      className={`w-full p-4 sm:p-5 bg-transparent text-sm sm:text-[15px] text-[#0a192f] dark:text-[#e6f1ff] placeholder:text-[#4a6285] dark:placeholder:text-[#a8b2d1] focus:outline-none resize-y leading-relaxed font-sans ${
                        leftSpaceMode === 'text'
                          ? isNotesFull
                            ? 'min-h-[68vh]'
                            : 'min-h-[620px]'
                          : isNotesFull || splitRatio === 'notes-wide'
                            ? 'min-h-[300px]'
                            : 'min-h-[260px]'
                      }`}
                    />
                  ) : (
                    <div
                      className={`p-4 sm:p-5 overflow-y-auto ${
                        leftSpaceMode === 'text'
                          ? isNotesFull
                            ? 'min-h-[68vh]'
                            : 'min-h-[620px]'
                          : isNotesFull || splitRatio === 'notes-wide'
                            ? 'min-h-[300px]'
                            : 'min-h-[260px]'
                      }`}
                    >
                      {notes.trim() ? (
                        renderMarkdownBlocks(notes)
                      ) : (
                        <p className="text-sm text-[#4a6285] dark:text-[#a8b2d1]">
                          {t.noNotesYet}
                        </p>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Blank / Lined / Grid / Dot Apple Pencil Drawing Sheets (Portrait / Landscape + Zoomable) */}
              {leftSpaceMode !== 'text' && (
                <div className="space-y-5">
                  {notePages.map((pg, idx) => {
                    const pageOrientation: PageOrientation =
                      noteLayout.pageOrientations[pg.id] || noteLayout.defaultOrientation || 'portrait';
                    const isLandscape = pageOrientation === 'landscape';

                    const sheetSizeClasses =
                      noteLayout.noteScale === 'xlarge'
                        ? isLandscape
                          ? 'w-full min-w-[1160px] max-w-[1440px]'
                          : 'w-full min-w-[1000px] max-w-[1180px]'
                        : noteLayout.noteScale === 'large'
                          ? isLandscape
                            ? 'w-full min-w-[920px] max-w-[1140px]'
                            : 'w-full min-w-[820px] max-w-[960px]'
                          : isLandscape
                            ? 'w-full max-w-[1120px]'
                            : 'w-full max-w-[840px]';

                    return (
                      <div key={pg.id} className="w-full overflow-x-auto pb-1">
                        <div
                          className={`relative mx-auto rounded-xl border overflow-hidden transition-all shadow-xs ${sheetSizeClasses} ${
                            activePageId === pg.id
                              ? 'border-[#FF4081]/75 ring-2 ring-[#FF4081]/20'
                              : 'border-[#c5d6ec] dark:border-[#233554]'
                          } ${
                            isLandscape
                              ? noteLayout.noteScale === 'standard'
                                ? 'min-h-[260px] sm:min-h-[420px]'
                                : 'min-h-[420px] sm:min-h-[540px]'
                              : leftSpaceMode === 'canvas'
                                ? 'min-h-[400px] sm:min-h-[620px]'
                                : 'min-h-[360px] sm:min-h-[540px]'
                          }`}
                          style={{
                            aspectRatio: isLandscape ? '297 / 210' : '210 / 297',
                          }}
                        >
                          <div className="absolute top-2.5 left-3 right-3 z-10 flex items-center justify-between gap-2 pointer-events-none">
                            <span className="px-2.5 py-1 rounded-lg bg-[#0a192f]/85 text-[#e6f1ff] font-mono text-[10px] sm:text-[11px] font-medium">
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
                                className="inline-flex items-center gap-1 min-h-[30px] px-2.5 py-1 rounded-lg bg-white/95 dark:bg-[#172a45]/95 text-[#0a192f] dark:text-[#64ffda] border border-[#c5d6ec] dark:border-[#233554] hover:border-[#64ffda] text-[11px] font-semibold cursor-pointer shadow-xs whitespace-nowrap"
                                title={isLandscape ? t.rotateToPortrait : t.rotateToLandscape}
                              >
                                <RotateCw className="w-3 h-3" />
                                <span>{isLandscape ? t.portrait : t.landscape}</span>
                              </button>

                              {notePages.length > 1 && (
                                <button
                                  type="button"
                                  onClick={() => handleDeletePage(pg.id)}
                                  className="min-h-[30px] p-1.5 rounded-lg bg-white/95 dark:bg-[#172a45]/95 text-[#DC2626] border border-[#c5d6ec] dark:border-[#233554] hover:bg-[#FEE2E2] cursor-pointer shadow-xs"
                                  title={t.deleteNotePageTitle}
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

                  <button
                    type="button"
                    onClick={handleAddNotePage}
                    className="w-full py-3 px-4 rounded-xl border border-dashed border-[#93b3db] dark:border-[#2e4a72] hover:border-[#FF4081] bg-[#edf4fc] dark:bg-[#0a192f] text-xs font-semibold text-[#324a6d] dark:text-[#e6f1ff] hover:text-[#FF4081] inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
                  >
                    <FilePlus className="w-4 h-4" />
                    <span>{t.addBlankSpace}</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </section>

        {/* RIGHT PANE: Study Material Viewer & Editor (DOCX / PPTX / PDF + Text + Pages / MD / TXT / IMAGE) */}
        <section
          className={`${rightColSpan} rounded-2xl border border-[#c5d6ec] dark:border-[#233554] bg-white dark:bg-[#172a45] flex-col min-h-[420px] sm:min-h-[640px] overflow-hidden min-w-0`}
        >
          <div className="px-3.5 sm:px-4 py-2.5 sm:py-3 border-b border-[#e2ecf8] dark:border-[#233554] flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-xs font-bold text-[#0a192f] dark:text-[#e6f1ff]">
                {t.materialHeader(file.fileType)}
              </span>
              {tool !== 'cursor' && !isEditingMaterial && !pdfTextMode && (
                <span className="text-[11px] font-mono text-[#FF4081]">
                  {t.inkActive}
                </span>
              )}
              {isEditingMaterial && (
                <span className="text-[11px] font-mono text-[#0284c7] dark:text-[#64ffda]">
                  {t.editMode}
                </span>
              )}
              {pdfTextMode && (
                <span className="text-[11px] font-mono text-[#0284c7] dark:text-[#64ffda]">
                  {t.pdfTextMode}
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
                      ? 'bg-[#10b981] text-white'
                      : 'bg-[#0ea5e9]/15 dark:bg-[#64ffda]/15 hover:opacity-90 text-[#0369a1] dark:text-[#64ffda]'
                  }`}
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  <span>{isEditingMaterial ? t.finishEdit : t.editFile(file.fileType)}</span>
                </button>
              )}

              {file.fileType === 'PDF' && pdfPageCount > 0 && (
                <>
                  <button
                    type="button"
                    onClick={handleTogglePdfTextMode}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap transition-colors ${
                      pdfTextMode
                        ? 'bg-[#0284c7] text-white'
                        : 'bg-[#edf4fc] dark:bg-[#0a192f] text-[#0a192f] dark:text-[#e6f1ff] hover:bg-[#d8e6f7] dark:hover:bg-[#1d3456]'
                    }`}
                  >
                    <Type className="w-3.5 h-3.5" />
                    <span>{pdfTextMode ? t.finishText : t.addPdfText}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleAddPdfBlankPage(pdfPageCount, paperStyle)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0ea5e9]/15 dark:bg-[#64ffda]/15 hover:opacity-90 text-[#0369a1] dark:text-[#64ffda] text-xs font-semibold cursor-pointer whitespace-nowrap"
                  >
                    <FilePlus className="w-3.5 h-3.5" />
                    <span>{t.addPdfPage}</span>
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

      {/* Left-Corner Half-Body Interactive Mascot + Gemini Study Buddy Chat */}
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
      />
    </div>
  );
}
