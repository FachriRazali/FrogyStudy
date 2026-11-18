import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import {
  Bold,
  ChevronLeft,
  ChevronRight,
  FilePlus,
  FileText,
  Heading1,
  Heading2,
  Italic,
  Layers,
  List,
  ListOrdered,
  Loader2,
  Move,
  Plus,
  Trash2,
  Underline,
  Upload,
  X,
} from 'lucide-react';
import {
  loadPdfDocument,
  ParsedPptxSlide,
  parsePptxBuffer,
  renderDocxToHtml,
  renderPdfPageToCanvas,
} from '../lib/documentRenderers';
import { loadStudyFileBinary } from '../lib/fileBlobStore';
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
import { InkCanvas } from './InkCanvas';

interface MaterialRendererProps {
  file: StudyFile;
  uid?: string | null;
  liveMarkdownText: string;
  materialPages: WorkspacePage[];
  materialEdit: MaterialEditDoc | null;
  isEditingMaterial: boolean;
  pdfTextMode: boolean;
  tool: InkTool;
  color: string;
  strokeWidth: number;
  ipadMode: boolean;
  applePencilOnly: boolean;
  defaultPaperStyle: PaperStyle;
  onUpdatePageStrokes: (page: WorkspacePage, strokes: InkStroke[]) => void;
  onAddPdfBlankPage: (afterPdfPage: number, paperStyle: PaperStyle) => void;
  onDeleteBlankPage: (pageId: string) => void;
  onSetActivePageId: (pageId: string) => void;
  onUpdateMaterialEdit: (patch: Partial<MaterialEditDoc>) => void;
  onDocxReady?: (initialHtml: string) => void;
  onPptxReady?: (initialSlides: EditablePptxSlide[]) => void;
  onBinaryLoaded?: (buffer: ArrayBuffer | null, pdfPageCount: number) => void;
  onReuploadBinary?: (newFile: File) => void;
}

const TEXTBOX_COLORS = ['#1F1D1A', '#2563EB', '#FF4081', '#3E7B58', '#DC2626'];

export function renderMarkdownBlocks(text: string): React.ReactNode {
  const lines = text.split('\n');
  return lines.map((line, i) => {
    if (line.startsWith('# ')) {
      return (
        <h3
          key={i}
          className="font-display text-xl font-bold text-[#1F1D1A] dark:text-[#F4F1EC] mt-4 first:mt-0 mb-2"
        >
          {line.slice(2)}
        </h3>
      );
    }
    if (line.startsWith('## ')) {
      return (
        <h4
          key={i}
          className="font-display text-base font-bold text-[#4F6240] dark:text-[#B4C6A3] mt-4 mb-1.5"
        >
          {line.slice(3)}
        </h4>
      );
    }
    if (line.startsWith('- [ ] ') || line.startsWith('- [x] ')) {
      const checked = line.startsWith('- [x] ');
      return (
        <div
          key={i}
          className="flex items-start gap-2 text-sm text-[#3A3631] dark:text-[#D9D2C9] leading-relaxed"
        >
          <span
            className={`mt-1 w-3.5 h-3.5 rounded border inline-flex items-center justify-center text-[10px] shrink-0 ${
              checked
                ? 'bg-[#3E7B58] border-[#3E7B58] text-white'
                : 'border-[#A6A096] dark:border-[#5C554D]'
            }`}
          >
            {checked ? '✓' : ''}
          </span>
          <span className={checked ? 'line-through opacity-70' : ''}>{line.slice(6)}</span>
        </div>
      );
    }
    if (line.startsWith('- ')) {
      return (
        <li key={i} className="ml-4 list-disc text-sm text-[#3A3631] dark:text-[#D9D2C9] leading-relaxed">
          {line.slice(2)}
        </li>
      );
    }
    if (!line.trim()) {
      return <div key={i} className="h-2" />;
    }
    return (
      <p key={i} className="text-sm text-[#3A3631] dark:text-[#D9D2C9] leading-relaxed">
        {line}
      </p>
    );
  });
}

function PdfTextBoxesOverlay({
  boxes,
  pdfTextMode,
  selectedBoxId,
  onSelectBox,
  onChangeBox,
  onDeleteBox,
  containerRef,
}: {
  boxes: PdfTextBox[];
  pdfTextMode: boolean;
  selectedBoxId: string | null;
  onSelectBox: (id: string | null) => void;
  onChangeBox: (id: string, patch: Partial<PdfTextBox>) => void;
  onDeleteBox: (id: string) => void;
  containerRef: React.RefObject<HTMLDivElement | null>;
}) {
  const dragStateRef = useRef<{
    id: string;
    startClientX: number;
    startClientY: number;
    origX: number;
    origY: number;
  } | null>(null);

  const handleDragStart = (e: React.PointerEvent, box: PdfTextBox) => {
    e.stopPropagation();
    e.preventDefault();
    onSelectBox(box.id);
    dragStateRef.current = {
      id: box.id,
      startClientX: e.clientX,
      startClientY: e.clientY,
      origX: box.x,
      origY: box.y,
    };

    const onMove = (ev: PointerEvent) => {
      const st = dragStateRef.current;
      const el = containerRef.current;
      if (!st || !el) return;
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const dx = (ev.clientX - st.startClientX) / rect.width;
      const dy = (ev.clientY - st.startClientY) / rect.height;
      onChangeBox(st.id, {
        x: Math.max(0.02, Math.min(0.88, st.origX + dx)),
        y: Math.max(0.02, Math.min(0.92, st.origY + dy)),
      });
    };

    const onUp = () => {
      dragStateRef.current = null;
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  return (
    <>
      {boxes.map((box) => {
        const isSelected = selectedBoxId === box.id;
        return (
          <div
            key={box.id}
            onClick={(e) => {
              e.stopPropagation();
              onSelectBox(box.id);
            }}
            style={{
              left: `${box.x * 100}%`,
              top: `${box.y * 100}%`,
              width: `${Math.max(18, (box.width || 0.36) * 100)}%`,
            }}
            className={`absolute z-20 group transition-shadow ${
              isSelected
                ? 'ring-2 ring-[#2B8A9E] rounded-lg bg-white/90 dark:bg-[#1E1B18]/90 shadow-md'
                : pdfTextMode
                  ? 'ring-1 ring-[#2B8A9E]/55 rounded-lg bg-white/75 dark:bg-[#1E1B18]/75'
                  : 'hover:ring-1 hover:ring-[#2B8A9E]/45 rounded-lg'
            }`}
          >
            {isSelected && (
              <div
                onClick={(e) => e.stopPropagation()}
                className="absolute -top-9 left-0 z-30 flex items-center gap-1 px-1.5 py-1 rounded-lg bg-[#1F1D1A] text-white shadow-lg whitespace-nowrap"
              >
                <button
                  type="button"
                  onPointerDown={(e) => handleDragStart(e, box)}
                  className="p-1 rounded hover:bg-white/15 cursor-grab active:cursor-grabbing"
                  title="Geser posisi kotak teks"
                >
                  <Move className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  onClick={() => onChangeBox(box.id, { fontSize: Math.max(10, box.fontSize - 2) })}
                  className="px-1.5 py-0.5 text-[10px] font-bold rounded hover:bg-white/15 cursor-pointer"
                  title="Perkecil huruf"
                >
                  A-
                </button>
                <button
                  type="button"
                  onClick={() => onChangeBox(box.id, { fontSize: Math.min(32, box.fontSize + 2) })}
                  className="px-1.5 py-0.5 text-[10px] font-bold rounded hover:bg-white/15 cursor-pointer"
                  title="Perbesar huruf"
                >
                  A+
                </button>
                {TEXTBOX_COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => onChangeBox(box.id, { color: c })}
                    className={`w-3.5 h-3.5 rounded-full border ${
                      box.color === c ? 'border-white scale-110' : 'border-white/40'
                    } cursor-pointer`}
                    style={{ backgroundColor: c }}
                    aria-label={`Warna teks ${c}`}
                  />
                ))}
                <button
                  type="button"
                  onClick={() => onDeleteBox(box.id)}
                  className="p-1 rounded text-[#FCA5A5] hover:bg-white/15 cursor-pointer"
                  title="Hapus kotak teks"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            )}

            <textarea
              value={box.text}
              onFocus={() => onSelectBox(box.id)}
              onChange={(e) => onChangeBox(box.id, { text: e.target.value })}
              placeholder="Ketik teks..."
              rows={Math.max(1, box.text.split('\n').length)}
              style={{
                color: box.color || '#1F1D1A',
                fontSize: `${box.fontSize || 14}px`,
              }}
              className="w-full px-1.5 py-1 bg-transparent resize-none focus:outline-none font-sans font-medium leading-snug"
            />
          </div>
        );
      })}
    </>
  );
}

function PdfSinglePageView({
  pdfDoc,
  pageNumber,
  overlayPage,
  textBoxes,
  pdfTextMode,
  selectedBoxId,
  tool,
  color,
  strokeWidth,
  ipadMode,
  applePencilOnly,
  onUpdateStrokes,
  onActivate,
  onAddTextBoxAt,
  onSelectBox,
  onChangeBox,
  onDeleteBox,
}: {
  pdfDoc: PDFDocumentProxy;
  pageNumber: number;
  overlayPage: WorkspacePage;
  textBoxes: PdfTextBox[];
  pdfTextMode: boolean;
  selectedBoxId: string | null;
  tool: InkTool;
  color: string;
  strokeWidth: number;
  ipadMode: boolean;
  applePencilOnly: boolean;
  onUpdateStrokes: (strokes: InkStroke[]) => void;
  onActivate: () => void;
  onAddTextBoxAt: (x: number, y: number) => void;
  onSelectBox: (id: string | null) => void;
  onChangeBox: (id: string, patch: Partial<PdfTextBox>) => void;
  onDeleteBox: (id: string) => void;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [aspectRatio, setAspectRatio] = useState(595 / 842);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!canvasRef.current) return;
      try {
        const dims = await renderPdfPageToCanvas(pdfDoc, pageNumber, canvasRef.current, 740);
        if (!cancelled && dims.width > 0 && dims.height > 0) {
          setAspectRatio(dims.width / dims.height);
        }
      } catch {
        // ignore cancelled render
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [pdfDoc, pageNumber]);

  const handleContainerClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!pdfTextMode || !containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const x = Math.max(0.04, Math.min(0.75, (e.clientX - rect.left) / rect.width));
    const y = Math.max(0.04, Math.min(0.88, (e.clientY - rect.top) / rect.height));
    onAddTextBoxAt(x, y);
  };

  return (
    <div
      ref={containerRef}
      onClick={handleContainerClick}
      className={`relative w-full rounded-xl overflow-visible border border-[#E6E2DA] dark:border-[#342F2A] bg-white shadow-xs ${
        pdfTextMode ? 'cursor-crosshair ring-2 ring-[#2B8A9E]/40' : ''
      }`}
      style={{ aspectRatio: String(aspectRatio) }}
    >
      <canvas ref={canvasRef} className="w-full h-full block rounded-xl overflow-hidden" />
      {!pdfTextMode && (
        <div className="absolute inset-0 rounded-xl overflow-hidden">
          <InkCanvas
            strokes={overlayPage.strokes}
            onChangeStrokes={onUpdateStrokes}
            tool={tool}
            color={color}
            strokeWidth={strokeWidth}
            ipadMode={ipadMode}
            applePencilOnly={applePencilOnly}
            transparent
            onActivateCanvas={onActivate}
          />
        </div>
      )}
      <PdfTextBoxesOverlay
        boxes={textBoxes}
        pdfTextMode={pdfTextMode}
        selectedBoxId={selectedBoxId}
        onSelectBox={onSelectBox}
        onChangeBox={onChangeBox}
        onDeleteBox={onDeleteBox}
        containerRef={containerRef}
      />
      <span className="pointer-events-none absolute top-2.5 right-3 px-2 py-0.5 rounded-md bg-black/55 text-white font-mono text-[10px]">
        Hal. {pageNumber}
      </span>
    </div>
  );
}

function InsertedBlankPdfPage({
  pageNum,
  bIdx,
  blankPage,
  textBoxes,
  pdfTextMode,
  selectedBoxId,
  tool,
  color,
  strokeWidth,
  ipadMode,
  applePencilOnly,
  onDeleteBlankPage,
  onUpdatePageStrokes,
  onSetActivePageId,
  onAddTextBoxAt,
  onSelectBox,
  onChangeBox,
  onDeleteBox,
}: {
  pageNum: number;
  bIdx: number;
  blankPage: WorkspacePage;
  textBoxes: PdfTextBox[];
  pdfTextMode: boolean;
  selectedBoxId: string | null;
  tool: InkTool;
  color: string;
  strokeWidth: number;
  ipadMode: boolean;
  applePencilOnly: boolean;
  onDeleteBlankPage: (pageId: string) => void;
  onUpdatePageStrokes: (page: WorkspacePage, strokes: InkStroke[]) => void;
  onSetActivePageId: (pageId: string) => void;
  onAddTextBoxAt: (x: number, y: number) => void;
  onSelectBox: (id: string | null) => void;
  onChangeBox: (id: string, patch: Partial<PdfTextBox>) => void;
  onDeleteBox: (id: string) => void;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);

  const handleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!pdfTextMode || !containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const x = Math.max(0.04, Math.min(0.75, (e.clientX - rect.left) / rect.width));
    const y = Math.max(0.04, Math.min(0.88, (e.clientY - rect.top) / rect.height));
    onAddTextBoxAt(x, y);
  };

  return (
    <div
      ref={containerRef}
      onClick={handleClick}
      className={`relative w-full rounded-xl overflow-visible border-2 border-[#2B8A9E]/45 bg-white dark:bg-[#1E1B18] shadow-xs ${
        pdfTextMode ? 'cursor-crosshair' : ''
      }`}
      style={{ aspectRatio: '595 / 842' }}
    >
      <div className="absolute top-2.5 left-3 right-3 z-10 flex items-center justify-between pointer-events-none">
        <span className="px-2.5 py-0.5 rounded-md bg-[#2B8A9E] text-white font-mono text-[10px] font-semibold">
          Halaman Tambahan (Setelah Hal. {pageNum} #{bIdx + 1})
        </span>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onDeleteBlankPage(blankPage.id);
          }}
          className="pointer-events-auto p-1.5 rounded-lg bg-white/90 dark:bg-[#2A2521]/90 text-[#DC2626] border border-[#E6E2DA] dark:border-[#3A3530] hover:bg-[#FEE2E2] cursor-pointer"
          title="Hapus halaman tambahan ini"
        >
          <Trash2 className="w-3.5 h-3.5" />
        </button>
      </div>
      <div className={`w-full h-full rounded-xl overflow-hidden ${pdfTextMode ? 'pointer-events-none' : ''}`}>
        <InkCanvas
          strokes={blankPage.strokes}
          onChangeStrokes={(s) => onUpdatePageStrokes(blankPage, s)}
          tool={tool === 'cursor' ? 'pen' : tool}
          color={color}
          strokeWidth={strokeWidth}
          ipadMode={ipadMode}
          applePencilOnly={applePencilOnly}
          paperStyle={blankPage.paperStyle}
          onActivateCanvas={() => onSetActivePageId(blankPage.id)}
        />
      </div>
      <PdfTextBoxesOverlay
        boxes={textBoxes}
        pdfTextMode={pdfTextMode}
        selectedBoxId={selectedBoxId}
        onSelectBox={onSelectBox}
        onChangeBox={onChangeBox}
        onDeleteBox={onDeleteBox}
        containerRef={containerRef}
      />
    </div>
  );
}

function DocxRichEditor({
  fileId,
  initialHtml,
  onChangeHtml,
}: {
  fileId: string;
  initialHtml: string;
  onChangeHtml: (html: string) => void;
}) {
  const editorRef = useRef<HTMLDivElement | null>(null);
  const lastInitRef = useRef<string>('');

  useEffect(() => {
    const key = `${fileId}__edit`;
    if (editorRef.current && lastInitRef.current !== key) {
      lastInitRef.current = key;
      editorRef.current.innerHTML = initialHtml || '<p>Mulai mengedit isi dokumen DOCX di sini...</p>';
    }
  }, [fileId, initialHtml]);

  const exec = (command: string, value?: string) => {
    if (!editorRef.current) return;
    editorRef.current.focus();
    try {
      document.execCommand(command, false, value);
      onChangeHtml(editorRef.current.innerHTML);
    } catch {
      // ignore unsupported execCommand
    }
  };

  return (
    <div className="flex flex-col rounded-2xl border border-[#2B8A9E]/45 bg-white dark:bg-[#24201D] overflow-hidden shadow-xs">
      <div className="px-3 py-2 border-b border-[#EFECE5] dark:border-[#312C27] bg-[#FAF9F7] dark:bg-[#1E1B18] flex items-center gap-1 flex-wrap">
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => exec('formatBlock', '<h1>')}
          className="p-1.5 rounded-lg hover:bg-[#EAE6DE] dark:hover:bg-[#2E2925] text-[#4C4740] dark:text-[#CFC8BF] cursor-pointer"
          title="Heading 1"
        >
          <Heading1 className="w-4 h-4" />
        </button>
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => exec('formatBlock', '<h2>')}
          className="p-1.5 rounded-lg hover:bg-[#EAE6DE] dark:hover:bg-[#2E2925] text-[#4C4740] dark:text-[#CFC8BF] cursor-pointer"
          title="Heading 2"
        >
          <Heading2 className="w-4 h-4" />
        </button>
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => exec('bold')}
          className="p-1.5 rounded-lg hover:bg-[#EAE6DE] dark:hover:bg-[#2E2925] text-[#4C4740] dark:text-[#CFC8BF] cursor-pointer"
          title="Tebal (Bold)"
        >
          <Bold className="w-4 h-4" />
        </button>
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => exec('italic')}
          className="p-1.5 rounded-lg hover:bg-[#EAE6DE] dark:hover:bg-[#2E2925] text-[#4C4740] dark:text-[#CFC8BF] cursor-pointer"
          title="Miring (Italic)"
        >
          <Italic className="w-4 h-4" />
        </button>
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => exec('underline')}
          className="p-1.5 rounded-lg hover:bg-[#EAE6DE] dark:hover:bg-[#2E2925] text-[#4C4740] dark:text-[#CFC8BF] cursor-pointer"
          title="Garis Bawah"
        >
          <Underline className="w-4 h-4" />
        </button>
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => exec('insertUnorderedList')}
          className="p-1.5 rounded-lg hover:bg-[#EAE6DE] dark:hover:bg-[#2E2925] text-[#4C4740] dark:text-[#CFC8BF] cursor-pointer"
          title="Daftar Poin"
        >
          <List className="w-4 h-4" />
        </button>
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => exec('insertOrderedList')}
          className="p-1.5 rounded-lg hover:bg-[#EAE6DE] dark:hover:bg-[#2E2925] text-[#4C4740] dark:text-[#CFC8BF] cursor-pointer"
          title="Daftar Bernomor"
        >
          <ListOrdered className="w-4 h-4" />
        </button>
        <span className="ml-auto text-[11px] font-mono text-[#2B8A9E]">
          Mode Edit DOCX
        </span>
      </div>

      <div
        ref={editorRef}
        contentEditable
        suppressContentEditableWarning
        onInput={() => {
          if (editorRef.current) onChangeHtml(editorRef.current.innerHTML);
        }}
        onBlur={() => {
          if (editorRef.current) onChangeHtml(editorRef.current.innerHTML);
        }}
        className="min-h-[500px] p-6 sm:p-8 focus:outline-none text-sm text-[#1F1D1A] dark:text-[#ECE7DF] [&_h1]:font-display [&_h1]:text-xl [&_h1]:font-bold [&_h1]:mb-3 [&_h2]:font-display [&_h2]:text-base [&_h2]:font-bold [&_h2]:mt-5 [&_h2]:mb-2 [&_p]:mb-2.5 [&_p]:leading-relaxed [&_ul]:list-disc [&_ul]:ml-5 [&_ul]:mb-3 [&_ol]:list-decimal [&_ol]:ml-5 [&_table]:w-full [&_table]:border-collapse [&_td]:border [&_td]:border-[#E6E2DA] [&_td]:p-2 [&_th]:border [&_th]:border-[#E6E2DA] [&_th]:p-2"
      />
    </div>
  );
}

export function MaterialRenderer({
  file,
  uid,
  liveMarkdownText,
  materialPages,
  materialEdit,
  isEditingMaterial,
  pdfTextMode,
  tool,
  color,
  strokeWidth,
  ipadMode,
  applePencilOnly,
  defaultPaperStyle,
  onUpdatePageStrokes,
  onAddPdfBlankPage,
  onDeleteBlankPage,
  onSetActivePageId,
  onUpdateMaterialEdit,
  onDocxReady,
  onPptxReady,
  onBinaryLoaded,
  onReuploadBinary,
}: MaterialRendererProps) {
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [pdfDoc, setPdfDoc] = useState<PDFDocumentProxy | null>(null);
  const [pdfPageCount, setPdfPageCount] = useState(0);
  const [docxHtml, setDocxHtml] = useState<string | null>(null);
  const [pptxSlides, setPptxSlides] = useState<ParsedPptxSlide[]>([]);
  const [activeSlideIdx, setActiveSlideIdx] = useState(0);
  const [pptxLayout, setPptxLayout] = useState<'deck' | 'scroll'>('deck');
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [rawTextFallback, setRawTextFallback] = useState<string | null>(null);
  const [selectedBoxId, setSelectedBoxId] = useState<string | null>(null);
  const reuploadRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    let active = true;
    let createdObjectUrl: string | null = null;
    const createdSlideImageUrls: string[] = [];

    setErrorMsg(null);
    setPdfDoc(null);
    setPdfPageCount(0);
    setDocxHtml(null);
    setPptxSlides([]);
    setActiveSlideIdx(0);
    setImageUrl(null);
    setRawTextFallback(null);
    setSelectedBoxId(null);

    if (file.fileType === 'MD' || file.fileType === 'TXT') {
      onBinaryLoaded?.(null, 0);
      return;
    }

    (async () => {
      setLoading(true);
      try {
        const bin = await loadStudyFileBinary(file, uid);
        if (!active) return;

        if (!bin) {
          onBinaryLoaded?.(null, 0);
          setLoading(false);
          return;
        }

        onBinaryLoaded?.(bin.buffer, 0);

        if (file.fileType === 'PDF') {
          const doc = await loadPdfDocument(bin.buffer);
          if (!active) return;
          setPdfDoc(doc);
          setPdfPageCount(doc.numPages);
          onBinaryLoaded?.(bin.buffer, doc.numPages);
        } else if (file.fileType === 'DOCX') {
          const html = await renderDocxToHtml(bin.buffer);
          if (!active) return;
          setDocxHtml(html);
          onDocxReady?.(html);
        } else if (file.fileType === 'PPTX') {
          const slides = await parsePptxBuffer(bin.buffer);
          if (!active) return;
          slides.forEach((s) => createdSlideImageUrls.push(...s.images));
          setPptxSlides(slides);
          onPptxReady?.(slides);
        } else if (file.fileType === 'IMAGE') {
          const url = URL.createObjectURL(new Blob([bin.buffer], { type: bin.mimeType }));
          createdObjectUrl = url;
          setImageUrl(url);
        } else {
          const txt = new TextDecoder('utf-8').decode(bin.buffer).slice(0, 50000);
          setRawTextFallback(txt);
        }
      } catch (err: any) {
        if (active) {
          setErrorMsg(err?.message || `Gagal merender dokumen ${file.fileType}.`);
        }
      } finally {
        if (active) setLoading(false);
      }
    })();

    return () => {
      active = false;
      if (createdObjectUrl) URL.revokeObjectURL(createdObjectUrl);
      createdSlideImageUrls.forEach((u) => URL.revokeObjectURL(u));
    };
  }, [file.id, file.fileType, file.fileUrl, uid]);

  const effectiveDocxHtml = useMemo(() => {
    if (materialEdit?.kind === 'docx' && materialEdit.docxHtml) {
      return materialEdit.docxHtml;
    }
    return docxHtml;
  }, [materialEdit, docxHtml]);

  const effectivePptxSlides = useMemo<EditablePptxSlide[]>(() => {
    if (materialEdit?.kind === 'pptx' && materialEdit.pptxSlides.length > 0) {
      return materialEdit.pptxSlides.map((s, idx) => ({
        ...s,
        images: s.images?.length ? s.images : pptxSlides[idx]?.images || [],
      }));
    }
    return pptxSlides;
  }, [materialEdit, pptxSlides]);

  const pdfTextBoxes = useMemo<PdfTextBox[]>(() => {
    return materialEdit?.kind === 'pdf' && Array.isArray(materialEdit.pdfTextBoxes)
      ? materialEdit.pdfTextBoxes
      : [];
  }, [materialEdit]);

  const getOverlayPage = (pageNum: number): WorkspacePage => {
    const found = materialPages.find(
      (p) => p.target === 'material' && p.pdfPageNumber === pageNum && p.afterPdfPage === 0
    );
    if (found) return found;
    return {
      id: `mat_p_${file.id.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32)}_${pageNum}`,
      fileId: file.id,
      userId: file.userId,
      target: 'material',
      orderIndex: pageNum * 10,
      afterPdfPage: 0,
      pdfPageNumber: pageNum,
      paperStyle: 'blank',
      strokes: [],
    };
  };

  const getInsertedPagesAfter = (afterPdfPage: number): WorkspacePage[] => {
    return materialPages
      .filter((p) => p.target === 'material' && p.pdfPageNumber === 0 && p.afterPdfPage === afterPdfPage)
      .sort((a, b) => a.orderIndex - b.orderIndex);
  };

  const handleAddPdfTextBox = (pageNumber: number, afterPdfPage: number, x: number, y: number) => {
    const newBox: PdfTextBox = {
      id: `tb_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      pageNumber,
      afterPdfPage,
      x,
      y,
      width: 0.36,
      text: 'Catatan Teks',
      color: color === '#FACC15' ? '#1F1D1A' : color,
      fontSize: 14,
    };
    const nextBoxes = [...pdfTextBoxes, newBox];
    setSelectedBoxId(newBox.id);
    onUpdateMaterialEdit({ kind: 'pdf', pdfTextBoxes: nextBoxes });
  };

  const handleChangePdfBox = (id: string, patch: Partial<PdfTextBox>) => {
    const nextBoxes = pdfTextBoxes.map((b) => (b.id === id ? { ...b, ...patch } : b));
    onUpdateMaterialEdit({ kind: 'pdf', pdfTextBoxes: nextBoxes });
  };

  const handleDeletePdfBox = (id: string) => {
    const nextBoxes = pdfTextBoxes.filter((b) => b.id !== id);
    if (selectedBoxId === id) setSelectedBoxId(null);
    onUpdateMaterialEdit({ kind: 'pdf', pdfTextBoxes: nextBoxes });
  };

  // MD / TXT Direct Viewer + Material Editor
  if (file.fileType === 'MD' || file.fileType === 'TXT') {
    const overlayPage = getOverlayPage(1);
    const effectivePlain =
      materialEdit?.kind === 'text'
        ? materialEdit.plainText
        : file.fileType === 'MD'
          ? liveMarkdownText
          : file.contentText || '';

    if (isEditingMaterial) {
      return (
        <div className="flex-1 p-4 sm:p-6 flex flex-col gap-3">
          <div className="flex items-center justify-between text-xs text-[#6B655D] dark:text-[#9E968C]">
            <span>Edit langsung isi materi ({file.fileType})</span>
            <span className="font-mono text-[#2B8A9E]">Auto-save</span>
          </div>
          <textarea
            value={effectivePlain}
            onChange={(e) => onUpdateMaterialEdit({ kind: 'text', plainText: e.target.value })}
            placeholder={`Ketik isi materi ${file.fileType} di sini...`}
            className="flex-1 min-h-[520px] w-full p-4 rounded-xl border border-[#DFDBD2] dark:border-[#3A3530] bg-[#FCFBF9] dark:bg-[#1D1A17] text-sm text-[#1F1D1A] dark:text-[#F4F1EC] focus:outline-none focus:border-[#2B8A9E] resize-y leading-relaxed font-mono"
          />
        </div>
      );
    }

    return (
      <div className="relative flex-1 p-5 sm:p-7 overflow-y-auto max-h-[760px]">
        <div className="relative min-h-[520px] max-w-prose">
          <div className="space-y-1">
            {effectivePlain.trim() ? (
              file.fileType === 'MD' ? (
                renderMarkdownBlocks(effectivePlain)
              ) : (
                <pre className="whitespace-pre-wrap font-sans text-sm text-[#3A3631] dark:text-[#D9D2C9] leading-relaxed">
                  {effectivePlain}
                </pre>
              )
            ) : (
              <p className="text-sm text-[#8C857B]">
                Materi masih kosong. Klik "Edit Materi" di atas untuk mulai mengisi teks.
              </p>
            )}
          </div>
          {tool !== 'cursor' && (
            <div className="absolute inset-0">
              <InkCanvas
                strokes={overlayPage.strokes}
                onChangeStrokes={(s) => onUpdatePageStrokes(overlayPage, s)}
                tool={tool}
                color={color}
                strokeWidth={strokeWidth}
                ipadMode={ipadMode}
                applePencilOnly={applePencilOnly}
                transparent
                onActivateCanvas={() => onSetActivePageId(overlayPage.id)}
              />
            </div>
          )}
        </div>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="flex-1 min-h-[540px] flex flex-col items-center justify-center p-8 text-center">
        <Loader2 className="w-8 h-8 text-[#2B8A9E] animate-spin" />
        <p className="text-sm font-semibold text-[#1F1D1A] dark:text-[#F4F1EC] mt-3">
          Memuat dan merender dokumen {file.fileType}...
        </p>
      </div>
    );
  }

  // PDF Renderer with InkCanvas overlay + Interactive Typed Text Boxes + Inserted Blank Pages
  if (file.fileType === 'PDF' && pdfDoc && pdfPageCount > 0) {
    const pdfPageNums = Array.from({ length: pdfPageCount }, (_, idx) => idx + 1);
    return (
      <div className="flex-1 p-4 sm:p-5 overflow-y-auto max-h-[780px] space-y-4 bg-[#F5F3EE] dark:bg-[#191614]">
        {pdfTextMode && (
          <div className="sticky top-0 z-30 rounded-xl border border-[#2B8A9E]/40 bg-[#EDF6F8] dark:bg-[#1D282B] px-3.5 py-2 text-xs font-semibold text-[#154B57] dark:text-[#9BE2F0] flex items-center justify-between gap-2 shadow-xs">
            <span>Klik area mana saja di halaman PDF untuk mengetik / menambahkan teks.</span>
            <span className="font-mono text-[11px] shrink-0">{pdfTextBoxes.length} Teks</span>
          </div>
        )}

        {pdfPageNums.map((pageNum) => {
          const overlayPage = getOverlayPage(pageNum);
          const insertedAfter = getInsertedPagesAfter(pageNum);
          const pageBoxes = pdfTextBoxes.filter(
            (b) => b.afterPdfPage === 0 && b.pageNumber === pageNum
          );

          return (
            <React.Fragment key={`pdf_block_${pageNum}`}>
              <PdfSinglePageView
                pdfDoc={pdfDoc}
                pageNumber={pageNum}
                overlayPage={overlayPage}
                textBoxes={pageBoxes}
                pdfTextMode={pdfTextMode}
                selectedBoxId={selectedBoxId}
                tool={tool}
                color={color}
                strokeWidth={strokeWidth}
                ipadMode={ipadMode}
                applePencilOnly={applePencilOnly}
                onUpdateStrokes={(s) => onUpdatePageStrokes(overlayPage, s)}
                onActivate={() => onSetActivePageId(overlayPage.id)}
                onAddTextBoxAt={(x, y) => handleAddPdfTextBox(pageNum, 0, x, y)}
                onSelectBox={setSelectedBoxId}
                onChangeBox={handleChangePdfBox}
                onDeleteBox={handleDeletePdfBox}
              />

              {insertedAfter.map((blankPage, bIdx) => {
                const blankBoxes = pdfTextBoxes.filter(
                  (b) => b.afterPdfPage === pageNum && b.pageNumber === blankPage.orderIndex
                );
                return (
                  <InsertedBlankPdfPage
                    key={blankPage.id}
                    pageNum={pageNum}
                    bIdx={bIdx}
                    blankPage={blankPage}
                    textBoxes={blankBoxes}
                    pdfTextMode={pdfTextMode}
                    selectedBoxId={selectedBoxId}
                    tool={tool}
                    color={color}
                    strokeWidth={strokeWidth}
                    ipadMode={ipadMode}
                    applePencilOnly={applePencilOnly}
                    onDeleteBlankPage={onDeleteBlankPage}
                    onUpdatePageStrokes={onUpdatePageStrokes}
                    onSetActivePageId={onSetActivePageId}
                    onAddTextBoxAt={(x, y) =>
                      handleAddPdfTextBox(blankPage.orderIndex, pageNum, x, y)
                    }
                    onSelectBox={setSelectedBoxId}
                    onChangeBox={handleChangePdfBox}
                    onDeleteBox={handleDeletePdfBox}
                  />
                );
              })}

              <div className="flex justify-center">
                <button
                  type="button"
                  onClick={() => onAddPdfBlankPage(pageNum, defaultPaperStyle)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-dashed border-[#839174]/60 bg-white/80 dark:bg-[#24201D]/80 hover:border-[#2B8A9E] hover:text-[#2B8A9E] text-xs font-semibold text-[#5C564F] dark:text-[#B4ACA3] transition-colors cursor-pointer"
                >
                  <FilePlus className="w-3.5 h-3.5" />
                  <span>+ Tambah Halaman Baru Setelah Hal. {pageNum}</span>
                </button>
              </div>
            </React.Fragment>
          );
        })}
      </div>
    );
  }

  // PPTX Slide Deck Viewer & Editor
  if (file.fileType === 'PPTX' && effectivePptxSlides.length > 0) {
    const safeActiveIdx = Math.min(activeSlideIdx, effectivePptxSlides.length - 1);
    const slidesToShow =
      pptxLayout === 'deck' && !isEditingMaterial
        ? [effectivePptxSlides[safeActiveIdx]]
        : effectivePptxSlides;

    const updateSlideAt = (slideIdx: number, patch: Partial<EditablePptxSlide>) => {
      const next = effectivePptxSlides.map((s, idx) =>
        idx === slideIdx ? { ...s, ...patch } : s
      );
      onUpdateMaterialEdit({ kind: 'pptx', pptxSlides: next });
    };

    const handleAddSlide = () => {
      const nextNum = effectivePptxSlides.length + 1;
      const newSlide: EditablePptxSlide = {
        slideNumber: nextNum,
        title: `Slide ${nextNum}`,
        paragraphs: ['Tambahkan poin pembahasan di sini'],
        notes: '',
        images: [],
      };
      const next = [...effectivePptxSlides, newSlide];
      onUpdateMaterialEdit({ kind: 'pptx', pptxSlides: next });
      setActiveSlideIdx(next.length - 1);
    };

    const handleDeleteSlide = (slideIdx: number) => {
      if (effectivePptxSlides.length <= 1) return;
      const next = effectivePptxSlides
        .filter((_, idx) => idx !== slideIdx)
        .map((s, idx) => ({ ...s, slideNumber: idx + 1 }));
      onUpdateMaterialEdit({ kind: 'pptx', pptxSlides: next });
      setActiveSlideIdx(Math.max(0, Math.min(safeActiveIdx, next.length - 1)));
    };

    return (
      <div className="flex-1 flex flex-col bg-[#F5F3EE] dark:bg-[#191614]">
        <div className="px-4 py-2.5 border-b border-[#E6E2DA] dark:border-[#342F2A] bg-white dark:bg-[#24201D] flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2">
            <span className="font-mono text-xs font-bold text-[#E59524] tabular-nums">
              {effectivePptxSlides.length} Slide
            </span>
            {pptxLayout === 'deck' && !isEditingMaterial && (
              <div className="inline-flex items-center gap-1">
                <button
                  type="button"
                  disabled={safeActiveIdx <= 0}
                  onClick={() => setActiveSlideIdx((i) => Math.max(0, i - 1))}
                  className="p-1.5 rounded-lg border border-[#E6E2DA] dark:border-[#342F2A] disabled:opacity-40 cursor-pointer"
                  aria-label="Slide sebelumnya"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <span className="px-2 font-mono text-xs tabular-nums">
                  {safeActiveIdx + 1} / {effectivePptxSlides.length}
                </span>
                <button
                  type="button"
                  disabled={safeActiveIdx >= effectivePptxSlides.length - 1}
                  onClick={() =>
                    setActiveSlideIdx((i) => Math.min(effectivePptxSlides.length - 1, i + 1))
                  }
                  className="p-1.5 rounded-lg border border-[#E6E2DA] dark:border-[#342F2A] disabled:opacity-40 cursor-pointer"
                  aria-label="Slide berikutnya"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            )}
          </div>

          <div className="flex items-center gap-2">
            {isEditingMaterial ? (
              <button
                type="button"
                onClick={handleAddSlide}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#E59524] hover:bg-[#CA811B] text-white text-xs font-semibold cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Tambah Slide</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setPptxLayout((m) => (m === 'deck' ? 'scroll' : 'deck'))}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#EFECE5] dark:bg-[#2E2925] text-xs font-semibold cursor-pointer"
              >
                <Layers className="w-3.5 h-3.5" />
                <span>{pptxLayout === 'deck' ? 'Lihat Semua Slide' : 'Mode 1 Slide'}</span>
              </button>
            )}
          </div>
        </div>

        <div className="flex-1 p-4 sm:p-5 overflow-y-auto max-h-[720px] space-y-5">
          {slidesToShow.map((slide, mapIdx) => {
            const actualIdx =
              pptxLayout === 'deck' && !isEditingMaterial ? safeActiveIdx : mapIdx;
            const overlayPage = getOverlayPage(slide.slideNumber);
            return (
              <div
                key={`slide_${slide.slideNumber}_${actualIdx}`}
                className="relative rounded-2xl border border-[#E6E2DA] dark:border-[#342F2A] bg-white dark:bg-[#24201D] overflow-hidden shadow-xs"
              >
                <div className="h-1.5 bg-gradient-to-r from-[#E59524] via-[#FF4081] to-[#2B8A9E]" />
                {isEditingMaterial ? (
                  <div className="p-5 sm:p-6 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[11px] font-bold text-[#B46E0D] dark:text-[#F6C06B]">
                        Edit Slide {slide.slideNumber}
                      </span>
                      {effectivePptxSlides.length > 1 && (
                        <button
                          type="button"
                          onClick={() => handleDeleteSlide(actualIdx)}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold text-[#DC2626] hover:bg-[#FEE2E2]/60 cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                          <span>Hapus Slide</span>
                        </button>
                      )}
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-[#6B655D] dark:text-[#9E968C] mb-1">
                        Judul Slide
                      </label>
                      <input
                        type="text"
                        value={slide.title}
                        onChange={(e) => updateSlideAt(actualIdx, { title: e.target.value })}
                        className="w-full px-3 py-2 rounded-xl border border-[#DFDBD2] dark:border-[#3A3530] bg-[#FAF9F7] dark:bg-[#1B1816] text-sm font-display font-bold focus:outline-none focus:border-[#E59524]"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-[#6B655D] dark:text-[#9E968C] mb-1">
                        Isi Poin Slide (1 baris = 1 poin bullet)
                      </label>
                      <textarea
                        rows={4}
                        value={slide.paragraphs.join('\n')}
                        onChange={(e) =>
                          updateSlideAt(actualIdx, {
                            paragraphs: e.target.value.split('\n'),
                          })
                        }
                        className="w-full px-3 py-2 rounded-xl border border-[#DFDBD2] dark:border-[#3A3530] bg-[#FCFBF9] dark:bg-[#1B1816] text-sm leading-relaxed focus:outline-none focus:border-[#E59524]"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-[#6B655D] dark:text-[#9E968C] mb-1">
                        Catatan Presenter (Speaker Notes)
                      </label>
                      <textarea
                        rows={2}
                        value={slide.notes}
                        onChange={(e) => updateSlideAt(actualIdx, { notes: e.target.value })}
                        placeholder="Catatan tambahan untuk slide ini..."
                        className="w-full px-3 py-2 rounded-xl border border-[#DFDBD2] dark:border-[#3A3530] bg-[#FCFBF9] dark:bg-[#1B1816] text-xs leading-relaxed focus:outline-none focus:border-[#E59524]"
                      />
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="relative p-6 sm:p-7 min-h-[340px]">
                      <div className="flex items-center justify-between gap-2 mb-3">
                        <span className="font-mono text-[11px] font-bold text-[#B46E0D] dark:text-[#F6C06B]">
                          Slide {slide.slideNumber}
                        </span>
                      </div>
                      <h3 className="font-display text-lg sm:text-xl font-bold text-[#1F1D1A] dark:text-[#F4F1EC] mb-3">
                        {slide.title}
                      </h3>
                      {slide.paragraphs.filter((p) => p.trim()).length > 0 && (
                        <ul className="space-y-2 text-sm text-[#3A3631] dark:text-[#D9D2C9]">
                          {slide.paragraphs
                            .filter((p) => p.trim())
                            .map((p, idx) => (
                              <li key={idx} className="flex items-start gap-2 leading-relaxed">
                                <span className="text-[#FF4081] font-bold mt-0.5">•</span>
                                <span>{p}</span>
                              </li>
                            ))}
                        </ul>
                      )}
                      {slide.images.length > 0 && (
                        <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
                          {slide.images.map((imgSrc, imgIdx) => (
                            <img
                              key={imgIdx}
                              src={imgSrc}
                              alt={`Slide ${slide.slideNumber} gambar ${imgIdx + 1}`}
                              className="rounded-xl border border-[#E6E2DA] dark:border-[#342F2A] max-h-60 object-contain bg-[#FAF9F7] dark:bg-[#1A1715]"
                            />
                          ))}
                        </div>
                      )}

                      {tool !== 'cursor' && (
                        <div className="absolute inset-0">
                          <InkCanvas
                            strokes={overlayPage.strokes}
                            onChangeStrokes={(s) => onUpdatePageStrokes(overlayPage, s)}
                            tool={tool}
                            color={color}
                            strokeWidth={strokeWidth}
                            ipadMode={ipadMode}
                            applePencilOnly={applePencilOnly}
                            transparent
                            onActivateCanvas={() => onSetActivePageId(overlayPage.id)}
                          />
                        </div>
                      )}
                    </div>
                    {slide.notes && (
                      <div className="px-6 py-3 border-t border-[#EFECE5] dark:border-[#312C27] bg-[#FAF9F7] dark:bg-[#1E1B18] text-xs text-[#5C564F] dark:text-[#B4ACA3]">
                        <span className="font-semibold">Catatan Presenter: </span>
                        {slide.notes}
                      </div>
                    )}
                  </>
                )}
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  // DOCX Rich Document Renderer + Direct WYSIWYG Editor
  if (file.fileType === 'DOCX' && (effectiveDocxHtml || isEditingMaterial)) {
    const overlayPage = getOverlayPage(1);
    const htmlContent = effectiveDocxHtml || '<p></p>';
    return (
      <div className="flex-1 p-4 sm:p-6 overflow-y-auto max-h-[760px] bg-[#FAF9F7] dark:bg-[#191614]">
        {isEditingMaterial ? (
          <DocxRichEditor
            fileId={file.id}
            initialHtml={htmlContent}
            onChangeHtml={(nextHtml) =>
              onUpdateMaterialEdit({ kind: 'docx', docxHtml: nextHtml })
            }
          />
        ) : (
          <div className="relative rounded-2xl border border-[#E6E2DA] dark:border-[#342F2A] bg-white dark:bg-[#24201D] p-6 sm:p-8 shadow-xs min-h-[540px]">
            <div
              className="prose prose-sm max-w-none text-[#1F1D1A] dark:text-[#ECE7DF] [&_h1]:font-display [&_h1]:text-xl [&_h1]:font-bold [&_h1]:mb-3 [&_h2]:font-display [&_h2]:text-base [&_h2]:font-bold [&_h2]:mt-5 [&_h2]:mb-2 [&_p]:mb-2.5 [&_p]:leading-relaxed [&_ul]:list-disc [&_ul]:ml-5 [&_ul]:mb-3 [&_ol]:list-decimal [&_ol]:ml-5 [&_table]:w-full [&_table]:border-collapse [&_td]:border [&_td]:border-[#E6E2DA] [&_td]:p-2 [&_th]:border [&_th]:border-[#E6E2DA] [&_th]:p-2"
              dangerouslySetInnerHTML={{ __html: htmlContent }}
            />
            {tool !== 'cursor' && (
              <div className="absolute inset-0">
                <InkCanvas
                  strokes={overlayPage.strokes}
                  onChangeStrokes={(s) => onUpdatePageStrokes(overlayPage, s)}
                  tool={tool}
                  color={color}
                  strokeWidth={strokeWidth}
                  ipadMode={ipadMode}
                  applePencilOnly={applePencilOnly}
                  transparent
                  onActivateCanvas={() => onSetActivePageId(overlayPage.id)}
                />
              </div>
            )}
          </div>
        )}
      </div>
    );
  }

  // IMAGE Renderer with direct drawing overlay
  if (file.fileType === 'IMAGE' && (imageUrl || (file.fileUrl && !file.fileUrl.startsWith('#')))) {
    const overlayPage = getOverlayPage(1);
    const src = imageUrl || file.fileUrl;
    return (
      <div className="flex-1 p-5 flex items-center justify-center bg-[#FAF9F7] dark:bg-[#1C1916] overflow-y-auto max-h-[760px]">
        <div className="relative inline-block max-w-full rounded-xl overflow-hidden border border-[#E6E2DA] dark:border-[#342F2A]">
          <img
            src={src}
            alt={file.title}
            className="max-h-[640px] w-auto object-contain block"
          />
          <div className="absolute inset-0">
            <InkCanvas
              strokes={overlayPage.strokes}
              onChangeStrokes={(s) => onUpdatePageStrokes(overlayPage, s)}
              tool={tool}
              color={color}
              strokeWidth={strokeWidth}
              ipadMode={ipadMode}
              applePencilOnly={applePencilOnly}
              transparent
              onActivateCanvas={() => onSetActivePageId(overlayPage.id)}
            />
          </div>
        </div>
      </div>
    );
  }

  // Raw text fallback (CSV, JSON, etc.)
  if (rawTextFallback) {
    return (
      <div className="flex-1 p-6 overflow-y-auto max-h-[760px]">
        <pre className="whitespace-pre-wrap font-mono text-xs text-[#3A3631] dark:text-[#D9D2C9] leading-relaxed">
          {rawTextFallback}
        </pre>
      </div>
    );
  }

  // Fallback when binary isn't cached yet
  return (
    <div className="flex-1 p-7 overflow-y-auto max-h-[760px] flex flex-col justify-between gap-6">
      <div className="space-y-3">
        {file.contentText ? (
          renderMarkdownBlocks(file.contentText)
        ) : (
          <div className="py-8 text-center">
            <FileText className="w-10 h-10 text-[#839174] mx-auto" />
            <p className="text-sm font-semibold mt-2">
              {errorMsg || `Pratinjau ${file.fileType} belum tersedia di perangkat ini.`}
            </p>
          </div>
        )}
      </div>

      {onReuploadBinary && (
        <div className="rounded-xl border border-dashed border-[#839174]/50 bg-[#EEF4EE]/60 dark:bg-[#222B23]/60 p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
          <div>
            <p className="text-xs font-bold text-[#1F1D1A] dark:text-[#F4F1EC]">
              Ingin menampilkan, mengedit & mencoret file {file.fileType} aslinya di sini?
            </p>
            <p className="text-xs text-[#5C564F] dark:text-[#B4ACA3] mt-0.5">
              {errorMsg || 'Pilih ulang file dari perangkat agar tersimpan permanen ke Cloud Firestore & IndexedDB.'}
            </p>
          </div>
          <input
            ref={reuploadRef}
            type="file"
            accept=".pdf,.doc,.docx,.ppt,.pptx,.png,.jpg,.jpeg,.webp,.md,.txt"
            className="hidden"
            onChange={(e) => {
              const picked = e.target.files?.[0];
              if (picked) onReuploadBinary(picked);
            }}
          />
          <button
            type="button"
            onClick={() => reuploadRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#3E7B58] hover:bg-[#316346] text-white text-xs font-semibold whitespace-nowrap cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Muat File {file.fileType}</span>
          </button>
        </div>
      )}
    </div>
  );
}
