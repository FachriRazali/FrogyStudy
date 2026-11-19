import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import {
  Bold,
  ChevronLeft,
  ChevronRight,
  Eye,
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
  RotateCw,
  Trash2,
  Underline,
  Upload,
  X,
} from 'lucide-react';
import {
  compressImageBufferForAi,
  extractHtmlPlainText,
  extractPdfTextSummary,
  loadPdfDocument,
  ParsedPptxSlide,
  parsePptxBuffer,
  renderDocxToHtml,
  renderDocxVisualPreview,
  renderPdfFirstPageSnapshot,
  renderPdfPageToCanvas,
  VisualSlideElement,
  VisualTextParagraph,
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
  pageOrientations?: Record<string, 'portrait' | 'landscape'>;
  onTogglePageOrientation?: (pageId: string) => void;
  onUpdatePageStrokes: (page: WorkspacePage, strokes: InkStroke[]) => void;
  onAddPdfBlankPage: (afterPdfPage: number, paperStyle: PaperStyle) => void;
  onDeleteBlankPage: (pageId: string) => void;
  onSetActivePageId: (pageId: string) => void;
  onUpdateMaterialEdit: (patch: Partial<MaterialEditDoc>) => void;
  onDocxReady?: (initialHtml: string) => void;
  onPptxReady?: (initialSlides: EditablePptxSlide[]) => void;
  onBinaryLoaded?: (buffer: ArrayBuffer | null, pdfPageCount: number) => void;
  onExtractedMaterialReady?: (payload: {
    text?: string;
    image?: { base64: string; mimeType: string } | null;
  }) => void;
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
          className="font-display text-xl font-bold text-[#0a192f] dark:text-[#e6f1ff] mt-4 first:mt-0 mb-2"
        >
          {line.slice(2)}
        </h3>
      );
    }
    if (line.startsWith('## ')) {
      return (
        <h4
          key={i}
          className="font-display text-base font-bold text-[#0284c7] dark:text-[#64ffda] mt-4 mb-1.5"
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
          className="flex items-start gap-2 text-sm text-[#0a192f] dark:text-[#e6f1ff] leading-relaxed"
        >
          <span
            className={`mt-1 w-3.5 h-3.5 rounded border inline-flex items-center justify-center text-[10px] shrink-0 ${
              checked
                ? 'bg-[#10b981] border-[#10b981] text-white'
                : 'border-[#93b3db] dark:border-[#2e4a72]'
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
        <li key={i} className="ml-4 list-disc text-sm text-[#0a192f] dark:text-[#e6f1ff] leading-relaxed">
          {line.slice(2)}
        </li>
      );
    }
    if (!line.trim()) {
      return <div key={i} className="h-2" />;
    }
    return (
      <p key={i} className="text-sm text-[#0a192f] dark:text-[#e6f1ff] leading-relaxed">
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
                ? 'ring-2 ring-[#38bdf8] rounded-lg bg-white/95 shadow-md'
                : pdfTextMode
                  ? 'ring-1 ring-[#38bdf8]/55 rounded-lg bg-white/85'
                  : 'hover:ring-1 hover:ring-[#38bdf8]/45 rounded-lg'
            }`}
          >
            {isSelected && (
              <div
                onClick={(e) => e.stopPropagation()}
                className="absolute -top-9 left-0 z-30 flex items-center gap-1 px-1.5 py-1 rounded-lg bg-[#0a192f] border border-[#233554] text-[#e6f1ff] shadow-lg whitespace-nowrap"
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
        const dims = await renderPdfPageToCanvas(pdfDoc, pageNumber, canvasRef.current, 860);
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
      className={`relative w-full rounded-xl overflow-visible border border-[#c5d6ec] dark:border-[#233554] bg-white shadow-xs ${
        pdfTextMode ? 'cursor-crosshair ring-2 ring-[#38bdf8]/40' : ''
      }`}
      style={{ aspectRatio: String(aspectRatio) }}
    >
      <canvas ref={canvasRef} className="w-full h-full block rounded-xl overflow-hidden" />
      {!pdfTextMode && (
        <div className="absolute inset-0 rounded-xl overflow-hidden pointer-events-none">
          <div className={`w-full h-full ${tool !== 'cursor' ? 'pointer-events-auto' : 'pointer-events-none'}`}>
            <InkCanvas
              key={overlayPage.id}
              pageId={overlayPage.id}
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
  orientation = 'portrait',
  onToggleOrientation,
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
  orientation?: 'portrait' | 'landscape';
  onToggleOrientation?: (pageId: string) => void;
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
      className={`relative w-full rounded-xl overflow-visible border-2 border-[#38bdf8]/45 bg-white shadow-xs transition-all ${
        pdfTextMode ? 'cursor-crosshair' : ''
      }`}
      style={{ aspectRatio: orientation === 'landscape' ? '842 / 595' : '595 / 842' }}
    >
      <div className="absolute top-2.5 left-3 right-3 z-10 flex items-center justify-between gap-2 pointer-events-none">
        <span className="px-2.5 py-0.5 rounded-md bg-[#0284c7] text-white font-mono text-[10px] font-semibold">
          Halaman Tambahan (Setelah Hal. {pageNum} #{bIdx + 1}) ·{' '}
          {orientation === 'landscape' ? 'Landscape' : 'Portrait'}
        </span>
        <div className="flex items-center gap-1.5 pointer-events-auto">
          {onToggleOrientation && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onToggleOrientation(blankPage.id);
              }}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white/95 dark:bg-[#172a45]/95 text-[#0a192f] dark:text-[#64ffda] border border-[#c5d6ec] dark:border-[#233554] hover:border-[#64ffda] text-[10px] font-semibold cursor-pointer"
              title="Putar Portrait / Landscape"
            >
              <RotateCw className="w-3 h-3" />
              <span>{orientation === 'landscape' ? 'Portrait' : 'Landscape'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onDeleteBlankPage(blankPage.id);
            }}
            className="p-1.5 rounded-lg bg-white/95 dark:bg-[#172a45]/95 text-[#DC2626] border border-[#c5d6ec] dark:border-[#233554] hover:bg-[#FEE2E2] cursor-pointer"
            title="Hapus halaman tambahan ini"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
      <div className={`w-full h-full rounded-xl overflow-hidden ${pdfTextMode ? 'pointer-events-none' : ''}`}>
        <InkCanvas
          key={blankPage.id}
          pageId={blankPage.id}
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

function SlideParagraphsBlock({
  paragraphs,
  slideWidthPt,
}: {
  paragraphs: VisualTextParagraph[];
  slideWidthPt: number;
}) {
  return (
    <div className="w-full space-y-[0.35cqw]">
      {paragraphs.map((p, pIdx) => (
        <div
          key={pIdx}
          style={{
            textAlign: p.align,
          }}
          className="leading-[1.24] break-words whitespace-pre-wrap"
        >
          {p.bullet && (
            <span
              className="mr-[0.6cqw] inline-block font-bold"
              style={{
                fontSize: `${((p.runs[0]?.fontSizePt || 16) / slideWidthPt) * 100}cqw`,
                color: p.runs[0]?.color || '#1F1D1A',
              }}
            >
              {p.bullet}
            </span>
          )}
          {p.runs.map((r, rIdx) => (
            <span
              key={rIdx}
              style={{
                fontSize: `${Math.max(0.95, ((r.fontSizePt || 16) / slideWidthPt) * 100)}cqw`,
                fontWeight: r.bold ? 700 : 400,
                fontStyle: r.italic ? 'italic' : 'normal',
                textDecoration: r.underline ? 'underline' : 'none',
                color: r.color || '#1F1D1A',
                fontFamily: r.fontFamily ? `"${r.fontFamily}", sans-serif` : undefined,
              }}
            >
              {r.text}
            </span>
          ))}
        </div>
      ))}
    </div>
  );
}

function VisualSlideElementView({
  el,
  slideWidthPt,
}: {
  el: VisualSlideElement;
  slideWidthPt: number;
}) {
  const transforms: string[] = [];
  if (el.rotationDeg) transforms.push(`rotate(${el.rotationDeg}deg)`);
  if (el.flipH) transforms.push('scaleX(-1)');
  if (el.flipV) transforms.push('scaleY(-1)');

  const borderRadius =
    el.shapeGeom === 'ellipse' ? '9999px' : el.shapeGeom === 'roundRect' ? '1.1cqw' : '0px';

  const baseStyle: React.CSSProperties = {
    left: `${el.xPct}%`,
    top: `${el.yPct}%`,
    width: `${el.wPct}%`,
    height: `${el.hPct}%`,
    transform: transforms.length > 0 ? transforms.join(' ') : undefined,
    opacity: el.opacity ?? 1,
    borderRadius,
  };

  if (el.kind === 'image' && el.imageUrl) {
    const crop = el.crop;
    const hasCrop = crop && (crop.l > 0.5 || crop.t > 0.5 || crop.r > 0.5 || crop.b > 0.5);
    return (
      <div style={baseStyle} className="absolute overflow-hidden pointer-events-none select-none">
        <img
          src={el.imageUrl}
          alt=""
          draggable={false}
          style={
            hasCrop
              ? {
                  width: `${100 / Math.max(0.05, 1 - (crop!.l + crop!.r) / 100)}%`,
                  height: `${100 / Math.max(0.05, 1 - (crop!.t + crop!.b) / 100)}%`,
                  marginLeft: `-${(crop!.l / Math.max(0.05, 1 - (crop!.l + crop!.r) / 100)) * 100}%`,
                  marginTop: `-${(crop!.t / Math.max(0.05, 1 - (crop!.t + crop!.b) / 100)) * 100}%`,
                  objectFit: 'fill',
                }
              : undefined
          }
          className={hasCrop ? 'block max-w-none' : 'w-full h-full object-fill block'}
        />
      </div>
    );
  }

  if (el.kind === 'table' && el.tableRows) {
    return (
      <div style={baseStyle} className="absolute overflow-hidden pointer-events-none select-none">
        <table className="w-full h-full border-collapse table-fixed">
          <tbody>
            {el.tableRows.map((row, rIdx) => (
              <tr key={rIdx}>
                {row.map((cell, cIdx) => (
                  <td
                    key={cIdx}
                    style={{
                      background: cell.fillCss || 'rgba(255,255,255,0.85)',
                      border: `1px solid ${cell.borderColor || '#D6D1C8'}`,
                      padding: '0.45cqw 0.65cqw',
                      verticalAlign: 'middle',
                    }}
                  >
                    <SlideParagraphsBlock paragraphs={cell.paragraphs} slideWidthPt={slideWidthPt} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  // Shape / TextBox / Image-filled Shape
  const justify =
    el.verticalAlign === 'middle'
      ? 'justify-center'
      : el.verticalAlign === 'bottom'
        ? 'justify-end'
        : 'justify-start';

  return (
    <div
      style={{
        ...baseStyle,
        background: el.fillCss,
        backgroundImage: el.imageUrl ? `url("${el.imageUrl}")` : el.fillCss,
        backgroundSize: el.imageUrl ? 'cover' : undefined,
        backgroundPosition: el.imageUrl ? 'center' : undefined,
        border: el.borderColor
          ? `${Math.max(1, el.borderWidthPx || 1)}px solid ${el.borderColor}`
          : undefined,
      }}
      className={`absolute overflow-hidden flex flex-col ${justify} px-[0.8cqw] py-[0.5cqw] pointer-events-none select-none`}
    >
      {el.paragraphs && el.paragraphs.length > 0 && (
        <SlideParagraphsBlock paragraphs={el.paragraphs} slideWidthPt={slideWidthPt} />
      )}
    </div>
  );
}

function VisualPptxSlideStage({
  slide,
  overlayPage,
  tool,
  color,
  strokeWidth,
  ipadMode,
  applePencilOnly,
  onUpdatePageStrokes,
  onSetActivePageId,
}: {
  slide: ParsedPptxSlide;
  overlayPage: WorkspacePage;
  tool: InkTool;
  color: string;
  strokeWidth: number;
  ipadMode: boolean;
  applePencilOnly: boolean;
  onUpdatePageStrokes: (page: WorkspacePage, strokes: InkStroke[]) => void;
  onSetActivePageId: (pageId: string) => void;
}) {
  const aspect =
    slide.slideWidthPt > 0 && slide.slideHeightPt > 0
      ? slide.slideWidthPt / slide.slideHeightPt
      : 16 / 9;

  return (
    <div className="rounded-2xl border border-[#c5d6ec] dark:border-[#233554] bg-white dark:bg-[#172a45] overflow-hidden shadow-xs">
      <div
        className="relative w-full overflow-hidden select-none"
        style={{
          aspectRatio: String(aspect),
          containerType: 'inline-size',
          background: slide.backgroundCss || '#FFFFFF',
          backgroundImage: slide.backgroundImageUrl
            ? `url("${slide.backgroundImageUrl}")`
            : slide.backgroundCss?.includes('gradient')
              ? slide.backgroundCss
              : undefined,
          backgroundSize: 'cover',
          backgroundPosition: 'center',
        }}
      >
        {/* Full Canva / Google Slides Layered Canvas */}
        {slide.elements.map((el) => (
          <VisualSlideElementView
            key={el.id}
            el={el}
            slideWidthPt={slide.slideWidthPt || 960}
          />
        ))}

        {/* Persistent InkCanvas Overlay on Top of Visual Slide */}
        <div
          className={`absolute inset-0 z-10 ${
            tool !== 'cursor' ? 'pointer-events-auto' : 'pointer-events-none'
          }`}
        >
          <InkCanvas
            key={overlayPage.id}
            pageId={overlayPage.id}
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

        <span className="pointer-events-none absolute bottom-2 right-2.5 z-20 px-2 py-0.5 rounded-md bg-black/50 text-white font-mono text-[10px]">
          Slide {slide.slideNumber}
        </span>
      </div>

      {slide.notes && (
        <div className="px-5 py-2.5 border-t border-[#e2ecf8] dark:border-[#233554] bg-[#edf4fc] dark:bg-[#0a192f] text-xs text-[#324a6d] dark:text-[#a8b2d1]">
          <span className="font-semibold text-[#0a192f] dark:text-[#e6f1ff]">Catatan Presenter: </span>
          {slide.notes}
        </div>
      )}
    </div>
  );
}

function DocxVisualCanvas({
  fileId,
  buffer,
  overlayPage,
  tool,
  color,
  strokeWidth,
  ipadMode,
  applePencilOnly,
  onUpdatePageStrokes,
  onSetActivePageId,
}: {
  fileId: string;
  buffer: ArrayBuffer;
  overlayPage: WorkspacePage;
  tool: InkTool;
  color: string;
  strokeWidth: number;
  ipadMode: boolean;
  applePencilOnly: boolean;
  onUpdatePageStrokes: (page: WorkspacePage, strokes: InkStroke[]) => void;
  onSetActivePageId: (pageId: string) => void;
}) {
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const styleHostRef = useRef<HTMLDivElement | null>(null);
  const bodyHostRef = useRef<HTMLDivElement | null>(null);
  const [scale, setScale] = useState(1);
  const [naturalDims, setNaturalDims] = useState<{ w: number; h: number }>({ w: 794, h: 900 });
  const [rendering, setRendering] = useState(true);

  useEffect(() => {
    let active = true;
    setRendering(true);
    (async () => {
      if (!bodyHostRef.current || !styleHostRef.current) return;
      try {
        await renderDocxVisualPreview(buffer, bodyHostRef.current, styleHostRef.current);
        if (!active || !bodyHostRef.current) return;
        window.requestAnimationFrame(() => {
          if (!bodyHostRef.current || !viewportRef.current) return;
          const firstSection = bodyHostRef.current.querySelector('section.docx-frogy') as HTMLElement | null;
          const contentW = Math.max(
            firstSection?.offsetWidth || 0,
            bodyHostRef.current.scrollWidth || 794
          );
          const contentH = Math.max(bodyHostRef.current.scrollHeight || 900, 600);
          const availW = Math.max(280, viewportRef.current.clientWidth - 4);
          setNaturalDims({ w: contentW, h: contentH });
          setScale(Math.min(1, availW / contentW));
          setRendering(false);
        });
      } catch {
        if (active) setRendering(false);
      }
    })();

    return () => {
      active = false;
    };
  }, [fileId, buffer]);

  useEffect(() => {
    const vp = viewportRef.current;
    if (!vp) return;
    const recalc = () => {
      if (!bodyHostRef.current || !viewportRef.current) return;
      const firstSection = bodyHostRef.current.querySelector('section.docx-frogy') as HTMLElement | null;
      const contentW = Math.max(
        firstSection?.offsetWidth || 0,
        bodyHostRef.current.scrollWidth || naturalDims.w
      );
      const contentH = Math.max(bodyHostRef.current.scrollHeight || naturalDims.h, 540);
      const availW = Math.max(280, viewportRef.current.clientWidth - 4);
      setNaturalDims({ w: contentW, h: contentH });
      setScale(Math.min(1, availW / contentW));
    };
    const ro = new ResizeObserver(recalc);
    ro.observe(vp);
    if (bodyHostRef.current) ro.observe(bodyHostRef.current);
    return () => ro.disconnect();
  }, [naturalDims.w, naturalDims.h]);

  const scaledW = Math.round(naturalDims.w * scale);
  const scaledH = Math.round(naturalDims.h * scale);

  return (
    <div ref={viewportRef} className="w-full relative flex flex-col items-center">
      {rendering && (
        <div className="py-10 flex items-center gap-2 text-xs text-[#324a6d] dark:text-[#a8b2d1]">
          <Loader2 className="w-4 h-4 animate-spin text-[#0284c7] dark:text-[#64ffda]" />
          <span>Menyiapkan tata letak & gambar dokumen DOCX...</span>
        </div>
      )}
      <div
        className="relative mx-auto"
        style={{
          width: `${scaledW}px`,
          height: `${scaledH}px`,
        }}
      >
        <div
          className="docx-frogy-stage origin-top-left"
          style={{
            width: `${naturalDims.w}px`,
            transform: `scale(${scale})`,
          }}
        >
          <div ref={styleHostRef} />
          <div ref={bodyHostRef} />
        </div>

        {/* Full Document Coret-Coret Overlay */}
        <div
          className={`absolute inset-0 z-10 ${
            tool !== 'cursor' ? 'pointer-events-auto' : 'pointer-events-none'
          }`}
        >
          <InkCanvas
            key={overlayPage.id}
            pageId={overlayPage.id}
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
    <div className="flex flex-col rounded-2xl border border-[#c5d6ec] dark:border-[#233554] bg-white dark:bg-[#172a45] overflow-hidden shadow-xs">
      <div className="px-3 py-2 border-b border-[#e2ecf8] dark:border-[#233554] bg-[#edf4fc] dark:bg-[#0a192f] flex items-center gap-1 flex-wrap">
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => exec('formatBlock', '<h1>')}
          className="p-1.5 rounded-lg hover:bg-[#d8e6f7] dark:hover:bg-[#1d3456] text-[#324a6d] dark:text-[#e6f1ff] cursor-pointer"
          title="Heading 1"
        >
          <Heading1 className="w-4 h-4" />
        </button>
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => exec('formatBlock', '<h2>')}
          className="p-1.5 rounded-lg hover:bg-[#d8e6f7] dark:hover:bg-[#1d3456] text-[#324a6d] dark:text-[#e6f1ff] cursor-pointer"
          title="Heading 2"
        >
          <Heading2 className="w-4 h-4" />
        </button>
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => exec('bold')}
          className="p-1.5 rounded-lg hover:bg-[#d8e6f7] dark:hover:bg-[#1d3456] text-[#324a6d] dark:text-[#e6f1ff] cursor-pointer"
          title="Tebal (Bold)"
        >
          <Bold className="w-4 h-4" />
        </button>
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => exec('italic')}
          className="p-1.5 rounded-lg hover:bg-[#d8e6f7] dark:hover:bg-[#1d3456] text-[#324a6d] dark:text-[#e6f1ff] cursor-pointer"
          title="Miring (Italic)"
        >
          <Italic className="w-4 h-4" />
        </button>
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => exec('underline')}
          className="p-1.5 rounded-lg hover:bg-[#d8e6f7] dark:hover:bg-[#1d3456] text-[#324a6d] dark:text-[#e6f1ff] cursor-pointer"
          title="Garis Bawah"
        >
          <Underline className="w-4 h-4" />
        </button>
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => exec('insertUnorderedList')}
          className="p-1.5 rounded-lg hover:bg-[#d8e6f7] dark:hover:bg-[#1d3456] text-[#324a6d] dark:text-[#e6f1ff] cursor-pointer"
          title="Daftar Poin"
        >
          <List className="w-4 h-4" />
        </button>
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => exec('insertOrderedList')}
          className="p-1.5 rounded-lg hover:bg-[#d8e6f7] dark:hover:bg-[#1d3456] text-[#324a6d] dark:text-[#e6f1ff] cursor-pointer"
          title="Daftar Bernomor"
        >
          <ListOrdered className="w-4 h-4" />
        </button>
        <span className="ml-auto text-[11px] font-mono text-[#0284c7] dark:text-[#64ffda]">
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
        className="min-h-[500px] p-6 sm:p-8 focus:outline-none text-sm text-[#0a192f] dark:text-[#e6f1ff] [&_img]:max-w-full [&_img]:h-auto [&_img]:rounded-lg [&_h1]:font-display [&_h1]:text-xl [&_h1]:font-bold [&_h1]:mb-3 [&_h2]:font-display [&_h2]:text-base [&_h2]:font-bold [&_h2]:mt-5 [&_h2]:mb-2 [&_p]:mb-2.5 [&_p]:leading-relaxed [&_ul]:list-disc [&_ul]:ml-5 [&_ul]:mb-3 [&_ol]:list-decimal [&_ol]:ml-5 [&_table]:w-full [&_table]:border-collapse [&_td]:border [&_td]:border-[#c5d6ec] dark:[&_td]:border-[#233554] [&_td]:p-2 [&_th]:border [&_th]:border-[#c5d6ec] dark:[&_th]:border-[#233554] [&_th]:p-2"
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
  pageOrientations,
  onTogglePageOrientation,
  onUpdatePageStrokes,
  onAddPdfBlankPage,
  onDeleteBlankPage,
  onSetActivePageId,
  onUpdateMaterialEdit,
  onDocxReady,
  onPptxReady,
  onBinaryLoaded,
  onExtractedMaterialReady,
  onReuploadBinary,
}: MaterialRendererProps) {
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [pdfDoc, setPdfDoc] = useState<PDFDocumentProxy | null>(null);
  const [pdfPageCount, setPdfPageCount] = useState(0);
  const [docxBuffer, setDocxBuffer] = useState<ArrayBuffer | null>(null);
  const [docxHtml, setDocxHtml] = useState<string | null>(null);
  const [docxViewMode, setDocxViewMode] = useState<'original' | 'edited'>('original');
  const [pptxSlides, setPptxSlides] = useState<ParsedPptxSlide[]>([]);
  const [pptxViewMode, setPptxViewMode] = useState<'visual' | 'edited'>('visual');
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
    setDocxBuffer(null);
    setDocxHtml(null);
    setDocxViewMode('original');
    setPptxSlides([]);
    setPptxViewMode('visual');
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

          // Extract PDF text (or page 1 snapshot if scanned/image-only PDF) for Frogy AI
          extractPdfTextSummary(doc)
            .then(async (pdfText) => {
              if (!active) return;
              if (pdfText.trim().length >= 30) {
                onExtractedMaterialReady?.({ text: pdfText, image: null });
              } else {
                const snap = await renderPdfFirstPageSnapshot(doc, 1);
                if (!active) return;
                onExtractedMaterialReady?.({ text: pdfText, image: snap });
              }
            })
            .catch(() => {
              // Non-fatal if extraction fails
            });
        } else if (file.fileType === 'DOCX') {
          setDocxBuffer(bin.buffer);
          const html = await renderDocxToHtml(bin.buffer);
          if (!active) return;
          setDocxHtml(html);
          onDocxReady?.(html);
          onExtractedMaterialReady?.({
            text: extractHtmlPlainText(html),
            image: null,
          });
        } else if (file.fileType === 'PPTX') {
          const slides = await parsePptxBuffer(bin.buffer);
          if (!active) return;
          slides.forEach((s) => {
            s.images.forEach((u) => {
              if (!createdSlideImageUrls.includes(u)) createdSlideImageUrls.push(u);
            });
          });
          setPptxSlides(slides);
          onPptxReady?.(
            slides.map((s) => ({
              slideNumber: s.slideNumber,
              title: s.title,
              paragraphs: s.paragraphs,
              notes: s.notes,
              images: s.images,
            }))
          );
          const pptxText = slides
            .map((s) => {
              const elementLines: string[] = [];
              for (const el of s.elements || []) {
                if (el.paragraphs) {
                  for (const p of el.paragraphs) {
                    const line = p.runs.map((r) => r.text).join('').trim();
                    if (line) elementLines.push(line);
                  }
                }
                if (el.tableRows) {
                  for (const row of el.tableRows) {
                    const cells = row
                      .map((cell) =>
                        cell.paragraphs
                          .map((p) => p.runs.map((r) => r.text).join('').trim())
                          .filter(Boolean)
                          .join(' ')
                      )
                      .filter(Boolean);
                    if (cells.length) elementLines.push(cells.join(' | '));
                  }
                }
              }
              const bodyLines = Array.from(
                new Set([...(s.paragraphs || []), ...elementLines].map((t) => t.trim()).filter(Boolean))
              );
              return [
                `[Slide ${s.slideNumber}${s.title ? `: ${s.title}` : ''}]`,
                bodyLines.join('\n'),
                s.notes ? `Catatan Presenter: ${s.notes}` : '',
              ]
                .filter(Boolean)
                .join('\n');
            })
            .join('\n\n');
          onExtractedMaterialReady?.({ text: pptxText, image: null });
        } else if (file.fileType === 'IMAGE') {
          const url = URL.createObjectURL(new Blob([bin.buffer], { type: bin.mimeType }));
          createdObjectUrl = url;
          setImageUrl(url);
          compressImageBufferForAi(bin.buffer, bin.mimeType)
            .then((snap) => {
              if (active && snap) {
                onExtractedMaterialReady?.({ text: file.contentText || '', image: snap });
              }
            })
            .catch(() => {});
        } else {
          const txt = new TextDecoder('utf-8').decode(bin.buffer).slice(0, 50000);
          setRawTextFallback(txt);
          onExtractedMaterialReady?.({ text: txt, image: null });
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

  // Switch automatically to edited preview when user toggles edit mode off after editing
  useEffect(() => {
    if (isEditingMaterial) {
      if (file.fileType === 'DOCX') setDocxViewMode('edited');
      if (file.fileType === 'PPTX') setPptxViewMode('edited');
    }
  }, [isEditingMaterial, file.fileType]);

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
    return pptxSlides.map((s) => ({
      slideNumber: s.slideNumber,
      title: s.title,
      paragraphs: s.paragraphs,
      notes: s.notes,
      images: s.images,
    }));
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

  // MD / TXT Direct Viewer + Material Editor (Ink always mounted so strokes persist!)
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
          <div className="flex items-center justify-between text-xs text-[#324a6d] dark:text-[#a8b2d1]">
            <span>Edit langsung isi materi ({file.fileType})</span>
            <span className="font-mono text-[#0284c7] dark:text-[#64ffda]">Auto-save</span>
          </div>
          <textarea
            value={effectivePlain}
            onChange={(e) => onUpdateMaterialEdit({ kind: 'text', plainText: e.target.value })}
            placeholder={`Ketik isi materi ${file.fileType} di sini...`}
            className="flex-1 min-h-[520px] w-full p-4 rounded-xl border border-[#c5d6ec] dark:border-[#233554] bg-[#edf4fc] dark:bg-[#0a192f] text-sm text-[#0a192f] dark:text-[#e6f1ff] focus:outline-none focus:border-[#64ffda] resize-y leading-relaxed font-mono"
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
                <pre className="whitespace-pre-wrap font-sans text-sm text-[#0a192f] dark:text-[#e6f1ff] leading-relaxed">
                  {effectivePlain}
                </pre>
              )
            ) : (
              <p className="text-sm text-[#4a6285] dark:text-[#8892b0]">
                Materi masih kosong. Klik "Edit Materi" di atas untuk mulai mengisi teks.
              </p>
            )}
          </div>
          <div
            className={`absolute inset-0 ${
              tool !== 'cursor' ? 'pointer-events-auto' : 'pointer-events-none'
            }`}
          >
            <InkCanvas
              key={overlayPage.id}
              pageId={overlayPage.id}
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

  if (loading) {
    return (
      <div className="flex-1 min-h-[540px] flex flex-col items-center justify-center p-8 text-center">
        <Loader2 className="w-8 h-8 text-[#0284c7] dark:text-[#64ffda] animate-spin" />
        <p className="text-sm font-semibold text-[#0a192f] dark:text-[#e6f1ff] mt-3">
          Memuat dan merender visual dokumen {file.fileType}...
        </p>
      </div>
    );
  }

  // PDF Renderer with InkCanvas overlay + Interactive Typed Text Boxes + Inserted Blank Pages
  if (file.fileType === 'PDF' && pdfDoc && pdfPageCount > 0) {
    const pdfPageNums = Array.from({ length: pdfPageCount }, (_, idx) => idx + 1);
    return (
      <div className="flex-1 p-4 sm:p-5 overflow-y-auto max-h-[780px] space-y-4 bg-[#d8e6f7] dark:bg-[#0a192f]">
        {pdfTextMode && (
          <div className="sticky top-0 z-30 rounded-xl border border-[#38bdf8]/40 bg-[#edf4fc] dark:bg-[#172a45] px-3.5 py-2 text-xs font-semibold text-[#0369a1] dark:text-[#64ffda] flex items-center justify-between gap-2 shadow-xs">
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
                    orientation={pageOrientations?.[blankPage.id] || 'portrait'}
                    onToggleOrientation={onTogglePageOrientation}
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
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-dashed border-[#93b3db] dark:border-[#2e4a72] bg-white/85 dark:bg-[#172a45] hover:border-[#64ffda] hover:text-[#0284c7] dark:hover:text-[#64ffda] text-xs font-semibold text-[#324a6d] dark:text-[#a8b2d1] transition-colors cursor-pointer"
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

  // PPTX Slide Deck: Visual Canva / Google Slides Stage + Direct Coret-Coret + Slide Editor
  if (file.fileType === 'PPTX' && (pptxSlides.length > 0 || effectivePptxSlides.length > 0)) {
    const hasCustomPptxEdits = Boolean(materialEdit?.kind === 'pptx' && materialEdit.pptxSlides.length > 0);
    const totalCount =
      pptxViewMode === 'visual' && pptxSlides.length > 0 && !isEditingMaterial
        ? pptxSlides.length
        : effectivePptxSlides.length;
    const safeActiveIdx = Math.min(activeSlideIdx, Math.max(0, totalCount - 1));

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
      <div className="flex-1 flex flex-col bg-[#d8e6f7] dark:bg-[#0a192f]">
        <div className="px-4 py-2.5 border-b border-[#c5d6ec] dark:border-[#233554] bg-white dark:bg-[#172a45] flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2">
            <span className="font-mono text-xs font-bold text-[#E59524] dark:text-[#fbbf24] tabular-nums">
              {totalCount} Slide
            </span>
            {pptxLayout === 'deck' && !isEditingMaterial && (
              <div className="inline-flex items-center gap-1">
                <button
                  type="button"
                  disabled={safeActiveIdx <= 0}
                  onClick={() => setActiveSlideIdx((i) => Math.max(0, i - 1))}
                  className="p-1.5 rounded-lg border border-[#c5d6ec] dark:border-[#233554] text-[#0a192f] dark:text-[#e6f1ff] disabled:opacity-40 cursor-pointer"
                  aria-label="Slide sebelumnya"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <span className="px-2 font-mono text-xs tabular-nums text-[#0a192f] dark:text-[#e6f1ff]">
                  {safeActiveIdx + 1} / {totalCount}
                </span>
                <button
                  type="button"
                  disabled={safeActiveIdx >= totalCount - 1}
                  onClick={() => setActiveSlideIdx((i) => Math.min(totalCount - 1, i + 1))}
                  className="p-1.5 rounded-lg border border-[#c5d6ec] dark:border-[#233554] text-[#0a192f] dark:text-[#e6f1ff] disabled:opacity-40 cursor-pointer"
                  aria-label="Slide berikutnya"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            )}
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {!isEditingMaterial && pptxSlides.length > 0 && hasCustomPptxEdits && (
              <div className="inline-flex items-center p-0.5 rounded-lg bg-[#d8e6f7] dark:bg-[#0a192f]">
                <button
                  type="button"
                  onClick={() => setPptxViewMode('visual')}
                  className={`px-2 py-1 rounded-md text-[11px] font-semibold cursor-pointer ${
                    pptxViewMode === 'visual'
                      ? 'bg-white dark:bg-[#172a45] text-[#0a192f] dark:text-[#e6f1ff] shadow-xs'
                      : 'text-[#324a6d] dark:text-[#a8b2d1]'
                  }`}
                >
                  Visual Slide Asli
                </button>
                <button
                  type="button"
                  onClick={() => setPptxViewMode('edited')}
                  className={`px-2 py-1 rounded-md text-[11px] font-semibold cursor-pointer ${
                    pptxViewMode === 'edited'
                      ? 'bg-white dark:bg-[#172a45] text-[#0a192f] dark:text-[#e6f1ff] shadow-xs'
                      : 'text-[#324a6d] dark:text-[#a8b2d1]'
                  }`}
                >
                  Versi Edit
                </button>
              </div>
            )}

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
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#edf4fc] dark:bg-[#0a192f] text-[#0a192f] dark:text-[#e6f1ff] text-xs font-semibold cursor-pointer"
              >
                <Layers className="w-3.5 h-3.5" />
                <span>{pptxLayout === 'deck' ? 'Lihat Semua Slide' : 'Mode 1 Slide'}</span>
              </button>
            )}
          </div>
        </div>

        <div className="flex-1 p-4 sm:p-5 overflow-y-auto max-h-[720px] space-y-5">
          {!isEditingMaterial && pptxViewMode === 'visual' && pptxSlides.length > 0 ? (
            (pptxLayout === 'deck' ? [pptxSlides[safeActiveIdx]] : pptxSlides).map((vSlide, mapIdx) => {
              const actualSlideNum =
                pptxLayout === 'deck' ? safeActiveIdx + 1 : mapIdx + 1;
              const overlayPage = getOverlayPage(actualSlideNum);
              return (
                <VisualPptxSlideStage
                  key={`vslide_${actualSlideNum}_${overlayPage.id}`}
                  slide={vSlide}
                  overlayPage={overlayPage}
                  tool={tool}
                  color={color}
                  strokeWidth={strokeWidth}
                  ipadMode={ipadMode}
                  applePencilOnly={applePencilOnly}
                  onUpdatePageStrokes={onUpdatePageStrokes}
                  onSetActivePageId={onSetActivePageId}
                />
              );
            })
          ) : (
            (pptxLayout === 'deck' && !isEditingMaterial
              ? [effectivePptxSlides[safeActiveIdx]]
              : effectivePptxSlides
            ).map((slide, mapIdx) => {
              const actualIdx =
                pptxLayout === 'deck' && !isEditingMaterial ? safeActiveIdx : mapIdx;
              const overlayPage = getOverlayPage(actualIdx + 1);
              return (
                <div
                  key={`slide_${actualIdx + 1}_${overlayPage.id}`}
                  className="relative rounded-2xl border border-[#c5d6ec] dark:border-[#233554] bg-white dark:bg-[#172a45] overflow-hidden shadow-xs"
                >
                  <div className="h-1.5 bg-gradient-to-r from-[#E59524] via-[#FF4081] to-[#64ffda]" />
                  {isEditingMaterial ? (
                    <div className="p-5 sm:p-6 space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-[11px] font-bold text-[#B46E0D] dark:text-[#fbbf24]">
                          Edit Slide {slide.slideNumber}
                        </span>
                        {effectivePptxSlides.length > 1 && (
                          <button
                            type="button"
                            onClick={() => handleDeleteSlide(actualIdx)}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold text-[#DC2626] dark:text-[#f87171] hover:bg-[#FEE2E2]/60 dark:hover:bg-[#3b1c24] cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                            <span>Hapus Slide</span>
                          </button>
                        )}
                      </div>

                      <div>
                        <label className="block text-[11px] font-semibold text-[#324a6d] dark:text-[#a8b2d1] mb-1">
                          Judul Slide
                        </label>
                        <input
                          type="text"
                          value={slide.title}
                          onChange={(e) => updateSlideAt(actualIdx, { title: e.target.value })}
                          className="w-full px-3 py-2 rounded-xl border border-[#c5d6ec] dark:border-[#233554] bg-[#edf4fc] dark:bg-[#0a192f] text-sm font-display font-bold text-[#0a192f] dark:text-[#e6f1ff] focus:outline-none focus:border-[#E59524]"
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] font-semibold text-[#324a6d] dark:text-[#a8b2d1] mb-1">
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
                          className="w-full px-3 py-2 rounded-xl border border-[#c5d6ec] dark:border-[#233554] bg-[#edf4fc] dark:bg-[#0a192f] text-sm text-[#0a192f] dark:text-[#e6f1ff] leading-relaxed focus:outline-none focus:border-[#E59524]"
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] font-semibold text-[#324a6d] dark:text-[#a8b2d1] mb-1">
                          Catatan Presenter (Speaker Notes)
                        </label>
                        <textarea
                          rows={2}
                          value={slide.notes}
                          onChange={(e) => updateSlideAt(actualIdx, { notes: e.target.value })}
                          placeholder="Catatan tambahan untuk slide ini..."
                          className="w-full px-3 py-2 rounded-xl border border-[#c5d6ec] dark:border-[#233554] bg-[#edf4fc] dark:bg-[#0a192f] text-xs text-[#0a192f] dark:text-[#e6f1ff] leading-relaxed focus:outline-none focus:border-[#E59524]"
                        />
                      </div>
                    </div>
                  ) : (
                    <>
                      <div className="relative p-6 sm:p-7 min-h-[340px]">
                        <div className="flex items-center justify-between gap-2 mb-3">
                          <span className="font-mono text-[11px] font-bold text-[#B46E0D] dark:text-[#fbbf24]">
                            Slide {slide.slideNumber}
                          </span>
                        </div>
                        <h3 className="font-display text-lg sm:text-xl font-bold text-[#0a192f] dark:text-[#e6f1ff] mb-3">
                          {slide.title}
                        </h3>
                        {slide.paragraphs.filter((p) => p.trim()).length > 0 && (
                          <ul className="space-y-2 text-sm text-[#0a192f] dark:text-[#e6f1ff]">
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
                                className="rounded-xl border border-[#c5d6ec] dark:border-[#233554] max-h-60 object-contain bg-[#edf4fc] dark:bg-[#0a192f]"
                              />
                            ))}
                          </div>
                        )}

                        <div
                          className={`absolute inset-0 ${
                            tool !== 'cursor' ? 'pointer-events-auto' : 'pointer-events-none'
                          }`}
                        >
                          <InkCanvas
                            key={overlayPage.id}
                            pageId={overlayPage.id}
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
                      {slide.notes && (
                        <div className="px-6 py-3 border-t border-[#e2ecf8] dark:border-[#233554] bg-[#edf4fc] dark:bg-[#0a192f] text-xs text-[#324a6d] dark:text-[#a8b2d1]">
                          <span className="font-semibold text-[#0a192f] dark:text-[#e6f1ff]">Catatan Presenter: </span>
                          {slide.notes}
                        </div>
                      )}
                    </>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    );
  }

  // DOCX Visual Word Renderer (docx-preview with authentic images, shapes, tables) + WYSIWYG Editor + Persistent InkCanvas
  if (file.fileType === 'DOCX' && (docxBuffer || effectiveDocxHtml || isEditingMaterial)) {
    const overlayPage = getOverlayPage(1);
    const htmlContent = effectiveDocxHtml || '<p></p>';
    const hasEditedDocx = Boolean(materialEdit?.kind === 'docx' && materialEdit.docxHtml);

    return (
      <div className="flex-1 flex flex-col bg-[#d8e6f7] dark:bg-[#0a192f]">
        {!isEditingMaterial && docxBuffer && hasEditedDocx && (
          <div className="px-4 py-2 border-b border-[#c5d6ec] dark:border-[#233554] bg-white dark:bg-[#172a45] flex items-center justify-between gap-2 flex-wrap">
            <span className="text-[11px] font-medium text-[#324a6d] dark:text-[#a8b2d1] inline-flex items-center gap-1.5">
              <Eye className="w-3.5 h-3.5 text-[#0284c7] dark:text-[#64ffda]" />
              <span>Tampilan Dokumen DOCX</span>
            </span>
            <div className="inline-flex items-center p-0.5 rounded-lg bg-[#d8e6f7] dark:bg-[#0a192f]">
              <button
                type="button"
                onClick={() => setDocxViewMode('original')}
                className={`px-2.5 py-1 rounded-md text-[11px] font-semibold cursor-pointer ${
                  docxViewMode === 'original'
                    ? 'bg-white dark:bg-[#172a45] text-[#0a192f] dark:text-[#e6f1ff] shadow-xs'
                    : 'text-[#324a6d] dark:text-[#a8b2d1]'
                }`}
              >
                Tampilan Asli (Gambar & Layout)
              </button>
              <button
                type="button"
                onClick={() => setDocxViewMode('edited')}
                className={`px-2.5 py-1 rounded-md text-[11px] font-semibold cursor-pointer ${
                  docxViewMode === 'edited'
                    ? 'bg-white dark:bg-[#172a45] text-[#0a192f] dark:text-[#e6f1ff] shadow-xs'
                    : 'text-[#324a6d] dark:text-[#a8b2d1]'
                }`}
              >
                Versi Hasil Edit
              </button>
            </div>
          </div>
        )}

        <div className="flex-1 p-4 sm:p-6 overflow-y-auto max-h-[760px]">
          {isEditingMaterial ? (
            <DocxRichEditor
              fileId={file.id}
              initialHtml={htmlContent}
              onChangeHtml={(nextHtml) =>
                onUpdateMaterialEdit({ kind: 'docx', docxHtml: nextHtml })
              }
            />
          ) : docxBuffer && (docxViewMode === 'original' || !hasEditedDocx) ? (
            <DocxVisualCanvas
              fileId={file.id}
              buffer={docxBuffer}
              overlayPage={overlayPage}
              tool={tool}
              color={color}
              strokeWidth={strokeWidth}
              ipadMode={ipadMode}
              applePencilOnly={applePencilOnly}
              onUpdatePageStrokes={onUpdatePageStrokes}
              onSetActivePageId={onSetActivePageId}
            />
          ) : (
            <div className="relative rounded-2xl border border-[#c5d6ec] dark:border-[#233554] bg-white dark:bg-[#172a45] p-6 sm:p-8 shadow-xs min-h-[540px]">
              <div
                className="prose prose-sm max-w-none text-[#0a192f] dark:text-[#e6f1ff] [&_img]:max-w-full [&_img]:h-auto [&_img]:rounded-lg [&_h1]:font-display [&_h1]:text-xl [&_h1]:font-bold [&_h1]:mb-3 [&_h2]:font-display [&_h2]:text-base [&_h2]:font-bold [&_h2]:mt-5 [&_h2]:mb-2 [&_p]:mb-2.5 [&_p]:leading-relaxed [&_ul]:list-disc [&_ul]:ml-5 [&_ul]:mb-3 [&_ol]:list-decimal [&_ol]:ml-5 [&_table]:w-full [&_table]:border-collapse [&_td]:border [&_td]:border-[#c5d6ec] dark:[&_td]:border-[#233554] [&_td]:p-2 [&_th]:border [&_th]:border-[#c5d6ec] dark:[&_th]:border-[#233554] [&_th]:p-2"
                dangerouslySetInnerHTML={{ __html: htmlContent }}
              />
              <div
                className={`absolute inset-0 ${
                  tool !== 'cursor' ? 'pointer-events-auto' : 'pointer-events-none'
                }`}
              >
                <InkCanvas
                  key={overlayPage.id}
                  pageId={overlayPage.id}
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
          )}
        </div>
      </div>
    );
  }

  // IMAGE Renderer with direct drawing overlay
  if (file.fileType === 'IMAGE' && (imageUrl || (file.fileUrl && !file.fileUrl.startsWith('#')))) {
    const overlayPage = getOverlayPage(1);
    const src = imageUrl || file.fileUrl;
    return (
      <div className="flex-1 p-5 flex items-center justify-center bg-[#d8e6f7] dark:bg-[#0a192f] overflow-y-auto max-h-[760px]">
        <div className="relative inline-block max-w-full rounded-xl overflow-hidden border border-[#c5d6ec] dark:border-[#233554]">
          <img
            src={src}
            alt={file.title}
            className="max-h-[640px] w-auto object-contain block"
          />
          <div
            className={`absolute inset-0 ${
              tool !== 'cursor' ? 'pointer-events-auto' : 'pointer-events-none'
            }`}
          >
            <InkCanvas
              key={overlayPage.id}
              pageId={overlayPage.id}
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
        <pre className="whitespace-pre-wrap font-mono text-xs text-[#0a192f] dark:text-[#e6f1ff] leading-relaxed">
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
            <FileText className="w-10 h-10 text-[#64ffda] mx-auto" />
            <p className="text-sm font-semibold text-[#0a192f] dark:text-[#e6f1ff] mt-2">
              {errorMsg || `Pratinjau ${file.fileType} belum tersedia di perangkat ini.`}
            </p>
          </div>
        )}
      </div>

      {onReuploadBinary && (
        <div className="rounded-xl border border-dashed border-[#93b3db] dark:border-[#233554] bg-[#edf4fc] dark:bg-[#0a192f] p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
          <div>
            <p className="text-xs font-bold text-[#0a192f] dark:text-[#e6f1ff]">
              Ingin menampilkan, mengedit & mencoret file {file.fileType} aslinya di sini?
            </p>
            <p className="text-xs text-[#324a6d] dark:text-[#a8b2d1] mt-0.5">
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
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0284c7] dark:bg-[#64ffda] hover:opacity-90 text-white dark:text-[#0a192f] text-xs font-bold whitespace-nowrap cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Muat File {file.fileType}</span>
          </button>
        </div>
      )}
    </div>
  );
}
