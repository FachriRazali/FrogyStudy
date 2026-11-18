import React, { useEffect, useRef, useState } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import {
  ChevronLeft,
  ChevronRight,
  FilePlus,
  FileText,
  Layers,
  Loader2,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  loadPdfDocument,
  ParsedPptxSlide,
  parsePptxBuffer,
  renderDocxToHtml,
  renderPdfPageToCanvas,
} from '../lib/documentRenderers';
import { loadStudyFileBinary } from '../lib/fileBlobStore';
import { InkStroke, InkTool, PaperStyle, StudyFile, WorkspacePage } from '../types';
import { InkCanvas } from './InkCanvas';

interface MaterialRendererProps {
  file: StudyFile;
  uid?: string | null;
  liveMarkdownText: string;
  materialPages: WorkspacePage[];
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
  onBinaryLoaded?: (buffer: ArrayBuffer | null, pdfPageCount: number) => void;
  onReuploadBinary?: (newFile: File) => void;
}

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

function PdfSinglePageView({
  pdfDoc,
  pageNumber,
  overlayPage,
  tool,
  color,
  strokeWidth,
  ipadMode,
  applePencilOnly,
  onUpdateStrokes,
  onActivate,
}: {
  pdfDoc: PDFDocumentProxy;
  pageNumber: number;
  overlayPage: WorkspacePage;
  tool: InkTool;
  color: string;
  strokeWidth: number;
  ipadMode: boolean;
  applePencilOnly: boolean;
  onUpdateStrokes: (strokes: InkStroke[]) => void;
  onActivate: () => void;
}) {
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

  return (
    <div
      className="relative w-full rounded-xl overflow-hidden border border-[#E6E2DA] dark:border-[#342F2A] bg-white shadow-xs"
      style={{ aspectRatio: String(aspectRatio) }}
    >
      <canvas ref={canvasRef} className="w-full h-full block" />
      <div className="absolute inset-0">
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
      <span className="pointer-events-none absolute top-2.5 right-3 px-2 py-0.5 rounded-md bg-black/55 text-white font-mono text-[10px]">
        Hal. {pageNumber}
      </span>
    </div>
  );
}

export function MaterialRenderer({
  file,
  uid,
  liveMarkdownText,
  materialPages,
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
        } else if (file.fileType === 'PPTX') {
          const slides = await parsePptxBuffer(bin.buffer);
          if (!active) return;
          slides.forEach((s) => createdSlideImageUrls.push(...s.images));
          setPptxSlides(slides);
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

  if (file.fileType === 'MD' || file.fileType === 'TXT') {
    const overlayPage = getOverlayPage(1);
    return (
      <div className="relative flex-1 p-5 sm:p-7 overflow-y-auto max-h-[760px]">
        <div className="relative min-h-[520px] max-w-prose">
          <div className="space-y-1">
            {liveMarkdownText.trim() ? (
              file.fileType === 'MD' ? (
                renderMarkdownBlocks(liveMarkdownText)
              ) : (
                <pre className="whitespace-pre-wrap font-sans text-sm text-[#3A3631] dark:text-[#D9D2C9] leading-relaxed">
                  {liveMarkdownText}
                </pre>
              )
            ) : (
              <p className="text-sm text-[#8C857B]">
                Catatan masih kosong. Mulai mengetik atau mencoret di panel sebelah kiri...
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

  // PDF Renderer with per-page InkCanvas overlay + inline inserted blank/lined/grid pages!
  if (file.fileType === 'PDF' && pdfDoc && pdfPageCount > 0) {
    const pdfPageNums = Array.from({ length: pdfPageCount }, (_, idx) => idx + 1);
    return (
      <div className="flex-1 p-4 sm:p-5 overflow-y-auto max-h-[780px] space-y-4 bg-[#F5F3EE] dark:bg-[#191614]">
        {pdfPageNums.map((pageNum) => {
          const overlayPage = getOverlayPage(pageNum);
          const insertedAfter = getInsertedPagesAfter(pageNum);

          return (
            <React.Fragment key={`pdf_block_${pageNum}`}>
              <PdfSinglePageView
                pdfDoc={pdfDoc}
                pageNumber={pageNum}
                overlayPage={overlayPage}
                tool={tool}
                color={color}
                strokeWidth={strokeWidth}
                ipadMode={ipadMode}
                applePencilOnly={applePencilOnly}
                onUpdateStrokes={(s) => onUpdatePageStrokes(overlayPage, s)}
                onActivate={() => onSetActivePageId(overlayPage.id)}
              />

              {/* Inserted Blank/Lined/Grid PDF Pages after this page */}
              {insertedAfter.map((blankPage, bIdx) => (
                <div
                  key={blankPage.id}
                  className="relative w-full rounded-xl overflow-hidden border-2 border-[#2B8A9E]/45 bg-white dark:bg-[#1E1B18] shadow-xs"
                  style={{ aspectRatio: '595 / 842' }}
                >
                  <div className="absolute top-2.5 left-3 right-3 z-10 flex items-center justify-between pointer-events-none">
                    <span className="px-2.5 py-0.5 rounded-md bg-[#2B8A9E] text-white font-mono text-[10px] font-semibold">
                      Halaman Tambahan (Setelah Hal. {pageNum} #{bIdx + 1})
                    </span>
                    <button
                      type="button"
                      onClick={() => onDeleteBlankPage(blankPage.id)}
                      className="pointer-events-auto p-1.5 rounded-lg bg-white/90 dark:bg-[#2A2521]/90 text-[#DC2626] border border-[#E6E2DA] dark:border-[#3A3530] hover:bg-[#FEE2E2] cursor-pointer"
                      title="Hapus halaman tambahan ini"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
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
              ))}

              {/* Insert new PDF page trigger */}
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

  // PPTX Slide Deck Renderer
  if (file.fileType === 'PPTX' && pptxSlides.length > 0) {
    const slidesToShow =
      pptxLayout === 'deck' ? [pptxSlides[Math.min(activeSlideIdx, pptxSlides.length - 1)]] : pptxSlides;

    return (
      <div className="flex-1 flex flex-col bg-[#F5F3EE] dark:bg-[#191614]">
        <div className="px-4 py-2.5 border-b border-[#E6E2DA] dark:border-[#342F2A] bg-white dark:bg-[#24201D] flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2">
            <span className="font-mono text-xs font-bold text-[#E59524] tabular-nums">
              {pptxSlides.length} Slide
            </span>
            {pptxLayout === 'deck' && (
              <div className="inline-flex items-center gap-1">
                <button
                  type="button"
                  disabled={activeSlideIdx <= 0}
                  onClick={() => setActiveSlideIdx((i) => Math.max(0, i - 1))}
                  className="p-1.5 rounded-lg border border-[#E6E2DA] dark:border-[#342F2A] disabled:opacity-40 cursor-pointer"
                  aria-label="Slide sebelumnya"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <span className="px-2 font-mono text-xs tabular-nums">
                  {activeSlideIdx + 1} / {pptxSlides.length}
                </span>
                <button
                  type="button"
                  disabled={activeSlideIdx >= pptxSlides.length - 1}
                  onClick={() => setActiveSlideIdx((i) => Math.min(pptxSlides.length - 1, i + 1))}
                  className="p-1.5 rounded-lg border border-[#E6E2DA] dark:border-[#342F2A] disabled:opacity-40 cursor-pointer"
                  aria-label="Slide berikutnya"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => setPptxLayout((m) => (m === 'deck' ? 'scroll' : 'deck'))}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#EFECE5] dark:bg-[#2E2925] text-xs font-semibold cursor-pointer"
          >
            <Layers className="w-3.5 h-3.5" />
            <span>{pptxLayout === 'deck' ? 'Lihat Semua Slide' : 'Mode 1 Slide'}</span>
          </button>
        </div>

        <div className="flex-1 p-4 sm:p-5 overflow-y-auto max-h-[720px] space-y-5">
          {slidesToShow.map((slide) => {
            const overlayPage = getOverlayPage(slide.slideNumber);
            return (
              <div
                key={slide.slideNumber}
                className="relative rounded-2xl border border-[#E6E2DA] dark:border-[#342F2A] bg-white dark:bg-[#24201D] overflow-hidden shadow-xs"
              >
                <div className="h-1.5 bg-gradient-to-r from-[#E59524] via-[#FF4081] to-[#2B8A9E]" />
                <div className="relative p-6 sm:p-7 min-h-[340px]">
                  <div className="flex items-center justify-between gap-2 mb-3">
                    <span className="font-mono text-[11px] font-bold text-[#B46E0D] dark:text-[#F6C06B]">
                      Slide {slide.slideNumber}
                    </span>
                  </div>
                  <h3 className="font-display text-lg sm:text-xl font-bold text-[#1F1D1A] dark:text-[#F4F1EC] mb-3">
                    {slide.title}
                  </h3>
                  {slide.paragraphs.length > 0 && (
                    <ul className="space-y-2 text-sm text-[#3A3631] dark:text-[#D9D2C9]">
                      {slide.paragraphs.map((p, idx) => (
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
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  // DOCX Rich Document Renderer
  if (file.fileType === 'DOCX' && docxHtml) {
    const overlayPage = getOverlayPage(1);
    return (
      <div className="flex-1 p-5 sm:p-7 overflow-y-auto max-h-[760px] bg-[#FAF9F7] dark:bg-[#191614]">
        <div className="relative rounded-2xl border border-[#E6E2DA] dark:border-[#342F2A] bg-white dark:bg-[#24201D] p-6 sm:p-8 shadow-xs min-h-[540px]">
          <div
            className="prose prose-sm max-w-none text-[#1F1D1A] dark:text-[#ECE7DF] [&_h1]:font-display [&_h1]:text-xl [&_h1]:font-bold [&_h1]:mb-3 [&_h2]:font-display [&_h2]:text-base [&_h2]:font-bold [&_h2]:mt-5 [&_h2]:mb-2 [&_p]:mb-2.5 [&_p]:leading-relaxed [&_ul]:list-disc [&_ul]:ml-5 [&_ul]:mb-3 [&_ol]:list-decimal [&_ol]:ml-5 [&_table]:w-full [&_table]:border-collapse [&_td]:border [&_td]:border-[#E6E2DA] [&_td]:p-2 [&_th]:border [&_th]:border-[#E6E2DA] [&_th]:p-2"
            dangerouslySetInnerHTML={{ __html: docxHtml }}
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

  // Fallback when binary isn't cached yet (e.g. legacy uploaded file metadata before binary sync)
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
              Ingin menampilkan & mencoret file {file.fileType} aslinya di sini?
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
