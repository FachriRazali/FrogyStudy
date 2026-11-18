import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { PDFDocument, rgb } from 'pdf-lib';
import mammoth from 'mammoth';
import JSZip from 'jszip';
import { InkStroke, PaperStyle } from '../types';
import { makeSafeFilename, triggerBlobDownload } from './fileBlobStore';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export interface ParsedPptxSlide {
  slideNumber: number;
  title: string;
  paragraphs: string[];
  notes: string;
  images: string[];
}

export async function loadPdfDocument(buffer: ArrayBuffer): Promise<pdfjsLib.PDFDocumentProxy> {
  const data = new Uint8Array(buffer.slice(0));
  const loadingTask = pdfjsLib.getDocument({ data });
  return loadingTask.promise;
}

export async function renderPdfPageToCanvas(
  pdfDoc: pdfjsLib.PDFDocumentProxy,
  pageNumber: number,
  canvas: HTMLCanvasElement,
  targetCssWidth = 760
): Promise<{ width: number; height: number }> {
  const page = await pdfDoc.getPage(pageNumber);
  const unscaledViewport = page.getViewport({ scale: 1 });
  const dpr = Math.min(window.devicePixelRatio || 1, 2.2);
  const cssScale = Math.max(0.75, targetCssWidth / unscaledViewport.width);
  const renderViewport = page.getViewport({ scale: cssScale * dpr });

  canvas.width = Math.floor(renderViewport.width);
  canvas.height = Math.floor(renderViewport.height);
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return { width: unscaledViewport.width, height: unscaledViewport.height };
  }

  ctx.clearRect(0, 0, canvas.width, canvas.height);
  await page.render({
    canvasContext: ctx,
    canvas,
    viewport: renderViewport,
  }).promise;

  return {
    width: unscaledViewport.width,
    height: unscaledViewport.height,
  };
}

function drawStrokesToOffscreenCanvas(
  strokes: InkStroke[],
  widthPx: number,
  heightPx: number
): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = widthPx;
  canvas.height = heightPx;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  for (const stroke of strokes) {
    if (!stroke.points || stroke.points.length === 0) continue;
    ctx.save();
    ctx.globalAlpha = stroke.opacity ?? (stroke.tool === 'highlighter' ? 0.35 : 1);
    ctx.strokeStyle = stroke.color || '#1F1D1A';
    ctx.fillStyle = stroke.color || '#1F1D1A';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    const baseWidth = (stroke.width || 2.5) * (widthPx / 760);

    if (stroke.points.length === 1) {
      const pt = stroke.points[0];
      ctx.beginPath();
      ctx.arc(pt.x * widthPx, pt.y * heightPx, Math.max(1, baseWidth * 0.6), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      continue;
    }

    ctx.lineWidth = baseWidth;
    ctx.beginPath();
    const p0 = stroke.points[0];
    ctx.moveTo(p0.x * widthPx, p0.y * heightPx);
    for (let i = 1; i < stroke.points.length - 1; i++) {
      const curr = stroke.points[i];
      const next = stroke.points[i + 1];
      const midX = ((curr.x + next.x) / 2) * widthPx;
      const midY = ((curr.y + next.y) / 2) * heightPx;
      ctx.quadraticCurveTo(curr.x * widthPx, curr.y * heightPx, midX, midY);
    }
    const last = stroke.points[stroke.points.length - 1];
    ctx.lineTo(last.x * widthPx, last.y * heightPx);
    ctx.stroke();
    ctx.restore();
  }

  return canvas;
}

function drawPaperPatternOnPdfPage(
  pdfPage: ReturnType<PDFDocument['addPage']>,
  paperStyle: PaperStyle
) {
  const { width, height } = pdfPage.getSize();
  if (paperStyle === 'blank') return;

  if (paperStyle === 'lined') {
    for (let y = height - 48; y >= 36; y -= 24) {
      pdfPage.drawLine({
        start: { x: 28, y },
        end: { x: width - 28, y },
        thickness: 0.6,
        color: rgb(0.84, 0.87, 0.85),
      });
    }
  } else if (paperStyle === 'grid') {
    for (let x = 24; x <= width - 24; x += 24) {
      pdfPage.drawLine({
        start: { x, y: 24 },
        end: { x, y: height - 24 },
        thickness: 0.5,
        color: rgb(0.86, 0.89, 0.87),
      });
    }
    for (let y = 24; y <= height - 24; y += 24) {
      pdfPage.drawLine({
        start: { x: 24, y },
        end: { x: width - 24, y },
        thickness: 0.5,
        color: rgb(0.86, 0.89, 0.87),
      });
    }
  } else if (paperStyle === 'dot') {
    for (let x = 24; x <= width - 24; x += 24) {
      for (let y = 24; y <= height - 24; y += 24) {
        pdfPage.drawCircle({
          x,
          y,
          size: 0.8,
          color: rgb(0.75, 0.78, 0.76),
        });
      }
    }
  }
}

export async function exportAnnotatedPdf(
  originalPdfBytes: ArrayBuffer | null,
  fileTitle: string,
  pagesPlan: Array<{
    kind: 'pdf' | 'blank';
    pdfPageNum?: number;
    paperStyle: PaperStyle;
    strokes: InkStroke[];
  }>
): Promise<string> {
  const outDoc = await PDFDocument.create();
  const srcDoc = originalPdfBytes ? await PDFDocument.load(originalPdfBytes.slice(0)) : null;

  for (const item of pagesPlan) {
    let targetPage: ReturnType<PDFDocument['addPage']>;

    if (item.kind === 'pdf' && srcDoc && item.pdfPageNum && item.pdfPageNum <= srcDoc.getPageCount()) {
      const [copied] = await outDoc.copyPages(srcDoc, [item.pdfPageNum - 1]);
      targetPage = outDoc.addPage(copied);
    } else {
      targetPage = outDoc.addPage([595.28, 841.89]); // A4
      drawPaperPatternOnPdfPage(targetPage, item.paperStyle);
    }

    if (item.strokes && item.strokes.length > 0) {
      const { width, height } = targetPage.getSize();
      const overlayCanvas = drawStrokesToOffscreenCanvas(
        item.strokes,
        Math.round(width * 2),
        Math.round(height * 2)
      );
      const pngDataUrl = overlayCanvas.toDataURL('image/png');
      const pngBytes = await fetch(pngDataUrl).then((r) => r.arrayBuffer());
      const pngImage = await outDoc.embedPng(pngBytes);
      targetPage.drawImage(pngImage, {
        x: 0,
        y: 0,
        width,
        height,
      });
    }
  }

  const savedBytes = await outDoc.save();
  const ab = savedBytes.buffer.slice(
    savedBytes.byteOffset,
    savedBytes.byteOffset + savedBytes.byteLength
  ) as ArrayBuffer;
  const filename = makeSafeFilename(`${fileTitle}-coretan`, 'pdf');
  triggerBlobDownload(new Blob([ab], { type: 'application/pdf' }), filename);
  return filename;
}

export async function renderDocxToHtml(buffer: ArrayBuffer): Promise<string> {
  const result = await mammoth.convertToHtml({ arrayBuffer: buffer.slice(0) });
  return result.value || '<p>Dokumen DOCX kosong atau tidak berisi teks yang dapat dirender.</p>';
}

function extractParagraphsFromXml(xmlText: string): string[] {
  const parser = new DOMParser();
  const xmlDoc = parser.parseFromString(xmlText, 'application/xml');
  const paragraphs: string[] = [];

  const pNodes = Array.from(xmlDoc.getElementsByTagNameNS('*', 'p'));
  for (const p of pNodes) {
    const tNodes = Array.from(p.getElementsByTagNameNS('*', 't'));
    const text = tNodes
      .map((t) => t.textContent || '')
      .join('')
      .trim();
    if (text) {
      paragraphs.push(text);
    }
  }
  return paragraphs;
}

export async function parsePptxBuffer(buffer: ArrayBuffer): Promise<ParsedPptxSlide[]> {
  const zip = await JSZip.loadAsync(buffer.slice(0));

  const slidePaths = Object.keys(zip.files)
    .filter((name) => /^ppt\/slides\/slide\d+\.xml$/i.test(name))
    .sort((a, b) => {
      const na = parseInt(a.match(/slide(\d+)\.xml/i)?.[1] || '0', 10);
      const nb = parseInt(b.match(/slide(\d+)\.xml/i)?.[1] || '0', 10);
      return na - nb;
    });

  const mediaUrlMap = new Map<string, string>();
  const mediaEntries = Object.keys(zip.files).filter((name) =>
    /^ppt\/media\/.+\.(png|jpg|jpeg|gif|webp|svg)$/i.test(name)
  );
  for (const mediaPath of mediaEntries) {
    const file = zip.file(mediaPath);
    if (!file) continue;
    const blob = await file.async('blob');
    mediaUrlMap.set(mediaPath, URL.createObjectURL(blob));
  }

  const slides: ParsedPptxSlide[] = [];

  for (const slidePath of slidePaths) {
    const num = parseInt(slidePath.match(/slide(\d+)\.xml/i)?.[1] || '1', 10);
    const slideXml = await zip.file(slidePath)!.async('text');
    const paragraphs = extractParagraphsFromXml(slideXml);
    const title = paragraphs[0] || `Slide ${num}`;
    const body = paragraphs.slice(1);

    // Resolve embedded images via slide relationships
    const images: string[] = [];
    const relsPath = `ppt/slides/_rels/slide${num}.xml.rels`;
    const relsFile = zip.file(relsPath);
    if (relsFile) {
      const relsXml = await relsFile.async('text');
      const parser = new DOMParser();
      const relsDoc = parser.parseFromString(relsXml, 'application/xml');
      const rels = Array.from(relsDoc.getElementsByTagName('Relationship'));
      for (const rel of rels) {
        const target = rel.getAttribute('Target') || '';
        const type = rel.getAttribute('Type') || '';
        if (type.includes('/image') && target) {
          const normalized = target.replace(/^\.\.\//, 'ppt/');
          const url = mediaUrlMap.get(normalized);
          if (url && !images.includes(url)) {
            images.push(url);
          }
        }
      }
    }

    // Resolve speaker notes if present
    let notes = '';
    const notesPath = `ppt/notesSlides/notesSlide${num}.xml`;
    const notesFile = zip.file(notesPath);
    if (notesFile) {
      const notesXml = await notesFile.async('text');
      const noteParagraphs = extractParagraphsFromXml(notesXml).filter(
        (line) => line !== String(num)
      );
      notes = noteParagraphs.join('\n');
    }

    slides.push({
      slideNumber: num,
      title,
      paragraphs: body,
      notes,
      images,
    });
  }

  return slides;
}
