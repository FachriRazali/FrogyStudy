import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import mammoth from 'mammoth';
import JSZip from 'jszip';
import { renderAsync as renderDocxAsync } from 'docx-preview';
import { EditablePptxSlide, InkStroke, PaperStyle, PdfTextBox } from '../types';
import { makeSafeFilename, triggerBlobDownload } from './fileBlobStore';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

const activePdfRenderTasks = new WeakMap<HTMLCanvasElement, pdfjsLib.RenderTask>();

export interface VisualTextRun {
  text: string;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  color?: string;
  fontSizePt?: number;
  fontFamily?: string;
}

export interface VisualTextParagraph {
  align: 'left' | 'center' | 'right' | 'justify';
  bullet?: string;
  spaceBeforePt?: number;
  spaceAfterPt?: number;
  runs: VisualTextRun[];
}

export interface VisualSlideElement {
  id: string;
  kind: 'image' | 'shape' | 'table';
  xPct: number;
  yPct: number;
  wPct: number;
  hPct: number;
  rotationDeg?: number;
  flipH?: boolean;
  flipV?: boolean;
  opacity?: number;
  shapeGeom?: 'rect' | 'roundRect' | 'ellipse';
  // Image properties
  imageUrl?: string;
  crop?: { l: number; t: number; r: number; b: number };
  // Shape / TextBox properties
  fillCss?: string;
  borderColor?: string;
  borderWidthPx?: number;
  verticalAlign?: 'top' | 'middle' | 'bottom';
  paddingPct?: { l: number; t: number; r: number; b: number };
  paragraphs?: VisualTextParagraph[];
  // Table properties
  tableRows?: Array<
    Array<{
      fillCss?: string;
      borderColor?: string;
      paragraphs: VisualTextParagraph[];
    }>
  >;
}

export interface ParsedPptxSlide {
  slideNumber: number;
  title: string;
  paragraphs: string[];
  notes: string;
  images: string[];
  slideWidthPt: number;
  slideHeightPt: number;
  backgroundCss: string;
  backgroundImageUrl?: string;
  elements: VisualSlideElement[];
}

export async function loadPdfDocument(buffer: ArrayBuffer): Promise<pdfjsLib.PDFDocumentProxy> {
  const data = new Uint8Array(buffer.slice(0));
  const loadingTask = pdfjsLib.getDocument({
    data,
    useSystemFonts: true,
  });
  return loadingTask.promise;
}

export async function renderPdfPageToCanvas(
  pdfDoc: pdfjsLib.PDFDocumentProxy,
  pageNumber: number,
  canvas: HTMLCanvasElement,
  targetCssWidth = 860
): Promise<{ width: number; height: number }> {
  const prevTask = activePdfRenderTasks.get(canvas);
  if (prevTask) {
    try {
      prevTask.cancel();
    } catch {
      // ignore cancel error
    }
  }

  const page = await pdfDoc.getPage(pageNumber);
  const unscaledViewport = page.getViewport({ scale: 1 });
  const dpr = Math.min(window.devicePixelRatio || 1, 2.2);
  const cssScale = Math.max(0.85, targetCssWidth / unscaledViewport.width);
  const renderViewport = page.getViewport({ scale: cssScale * dpr });

  canvas.width = Math.floor(renderViewport.width);
  canvas.height = Math.floor(renderViewport.height);
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return { width: unscaledViewport.width, height: unscaledViewport.height };
  }

  ctx.clearRect(0, 0, canvas.width, canvas.height);
  const task = page.render({
    canvasContext: ctx,
    canvas,
    viewport: renderViewport,
  });
  activePdfRenderTasks.set(canvas, task);

  try {
    await task.promise;
  } finally {
    if (activePdfRenderTasks.get(canvas) === task) {
      activePdfRenderTasks.delete(canvas);
    }
  }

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

function hexToRgbTuple(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  if (!/^[0-9A-Fa-f]{6}$/.test(clean)) return [0.12, 0.11, 0.1];
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  return [r, g, b];
}

export async function exportAnnotatedPdf(
  originalPdfBytes: ArrayBuffer | null,
  fileTitle: string,
  pagesPlan: Array<{
    kind: 'pdf' | 'blank';
    pdfPageNum?: number;
    paperStyle: PaperStyle;
    strokes: InkStroke[];
    textBoxes?: PdfTextBox[];
  }>
): Promise<string> {
  const outDoc = await PDFDocument.create();
  const helvetica = await outDoc.embedFont(StandardFonts.Helvetica);
  const srcDoc = originalPdfBytes ? await PDFDocument.load(originalPdfBytes.slice(0)) : null;

  for (const item of pagesPlan) {
    let targetPage: ReturnType<PDFDocument['addPage']>;

    if (item.kind === 'pdf' && srcDoc && item.pdfPageNum && item.pdfPageNum <= srcDoc.getPageCount()) {
      const [copied] = await outDoc.copyPages(srcDoc, [item.pdfPageNum - 1]);
      targetPage = outDoc.addPage(copied);
    } else {
      targetPage = outDoc.addPage([595.28, 841.89]);
      drawPaperPatternOnPdfPage(targetPage, item.paperStyle);
    }

    const { width, height } = targetPage.getSize();

    if (item.strokes && item.strokes.length > 0) {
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

    if (item.textBoxes && item.textBoxes.length > 0) {
      for (const box of item.textBoxes) {
        if (!box.text.trim()) continue;
        const [r, g, b] = hexToRgbTuple(box.color || '#1F1D1A');
        const fontSize = Math.max(9, Math.min(36, (box.fontSize || 14) * (width / 740)));
        const lines = box.text.replace(/[^\x20-\x7E\n]/g, ' ').split('\n');
        const startX = Math.max(12, Math.min(width - 40, box.x * width));
        let currY = Math.max(20, Math.min(height - 16, height - box.y * height - fontSize));
        for (const line of lines) {
          if (currY < 16) break;
          targetPage.drawText(line, {
            x: startX,
            y: currY,
            size: fontSize,
            font: helvetica,
            color: rgb(r, g, b),
            maxWidth: Math.max(80, width - startX - 16),
          });
          currY -= fontSize * 1.35;
        }
      }
    }
  }

  const savedBytes = await outDoc.save();
  const ab = savedBytes.buffer.slice(
    savedBytes.byteOffset,
    savedBytes.byteOffset + savedBytes.byteLength
  ) as ArrayBuffer;
  const filename = makeSafeFilename(`${fileTitle}-edit`, 'pdf');
  triggerBlobDownload(new Blob([ab], { type: 'application/pdf' }), filename);
  return filename;
}

export async function renderDocxVisualPreview(
  buffer: ArrayBuffer,
  bodyContainer: HTMLElement,
  styleContainer?: HTMLElement
): Promise<void> {
  bodyContainer.innerHTML = '';
  if (styleContainer) styleContainer.innerHTML = '';
  await renderDocxAsync(buffer.slice(0), bodyContainer, styleContainer, {
    inWrapper: true,
    hideWrapperOnPrint: true,
    ignoreWidth: false,
    ignoreHeight: false,
    ignoreFonts: false,
    breakPages: true,
    experimental: true,
    renderHeaders: true,
    renderFooters: true,
    renderFootnotes: true,
    renderEndnotes: true,
    useBase64URL: true,
    className: 'docx-frogy',
  });
}

export async function renderDocxToHtml(buffer: ArrayBuffer): Promise<string> {
  const result = await mammoth.convertToHtml({ arrayBuffer: buffer.slice(0) });
  return result.value || '<p>Dokumen DOCX kosong atau tidak berisi teks yang dapat dirender.</p>';
}

// ============================================================================
// HIGH-FIDELITY VISUAL PPTX PARSER (Canva / Google Slides / PowerPoint OOXML)
// ============================================================================

function inferImageMime(path: string): string {
  const lower = path.toLowerCase();
  if (lower.endsWith('.svg')) return 'image/svg+xml';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.gif')) return 'image/gif';
  if (lower.endsWith('.bmp')) return 'image/bmp';
  return 'image/png';
}

function resolveZipPath(baseFilePath: string, target: string): string {
  const cleanTarget = decodeURIComponent(target).replace(/\\/g, '/');
  if (cleanTarget.startsWith('/')) {
    return cleanTarget.replace(/^\/+/, '');
  }
  const baseParts = baseFilePath.split('/').slice(0, -1);
  for (const part of cleanTarget.split('/')) {
    if (!part || part === '.') continue;
    if (part === '..') baseParts.pop();
    else baseParts.push(part);
  }
  return baseParts.join('/');
}

function findDirectChildByLocalName(parent: Element, localName: string): Element | null {
  for (let i = 0; i < parent.children.length; i++) {
    const child = parent.children[i];
    if (child.localName === localName) return child;
  }
  return null;
}

function findDirectChildrenByLocalName(parent: Element, localName: string): Element[] {
  const out: Element[] = [];
  for (let i = 0; i < parent.children.length; i++) {
    const child = parent.children[i];
    if (child.localName === localName) out.push(child);
  }
  return out;
}

function findFirstDescendant(root: Element, localName: string): Element | null {
  const els = root.getElementsByTagNameNS('*', localName);
  return els.length > 0 ? els[0] : null;
}

function adjustHexWithModifiers(hex: string, colorNode: Element): string {
  const clean = hex.replace('#', '');
  if (!/^[0-9A-Fa-f]{6}$/.test(clean)) return '#1F1D1A';
  let r = parseInt(clean.slice(0, 2), 16);
  let g = parseInt(clean.slice(2, 4), 16);
  let b = parseInt(clean.slice(4, 6), 16);
  let alpha = 1;

  const lumModEl = findDirectChildByLocalName(colorNode, 'lumMod');
  const lumOffEl = findDirectChildByLocalName(colorNode, 'lumOff');
  const tintEl = findDirectChildByLocalName(colorNode, 'tint');
  const shadeEl = findDirectChildByLocalName(colorNode, 'shade');
  const alphaEl = findDirectChildByLocalName(colorNode, 'alpha');

  if (alphaEl) {
    const val = parseInt(alphaEl.getAttribute('val') || '100000', 10);
    alpha = Math.max(0, Math.min(1, val / 100000));
  }

  if (tintEl) {
    const t = Math.max(0, Math.min(1, parseInt(tintEl.getAttribute('val') || '100000', 10) / 100000));
    r = Math.round(r * t + 255 * (1 - t));
    g = Math.round(g * t + 255 * (1 - t));
    b = Math.round(b * t + 255 * (1 - t));
  }
  if (shadeEl) {
    const s = Math.max(0, Math.min(1, parseInt(shadeEl.getAttribute('val') || '100000', 10) / 100000));
    r = Math.round(r * s);
    g = Math.round(g * s);
    b = Math.round(b * s);
  }
  if (lumModEl || lumOffEl) {
    const mod = lumModEl ? parseInt(lumModEl.getAttribute('val') || '100000', 10) / 100000 : 1;
    const off = lumOffEl ? parseInt(lumOffEl.getAttribute('val') || '0', 10) / 100000 : 0;
    r = Math.max(0, Math.min(255, Math.round(r * mod + 255 * off)));
    g = Math.max(0, Math.min(255, Math.round(g * mod + 255 * off)));
    b = Math.max(0, Math.min(255, Math.round(b * mod + 255 * off)));
  }

  if (alpha < 0.999) {
    return `rgba(${r}, ${g}, ${b}, ${alpha.toFixed(3)})`;
  }
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
}

function parseColorFromContainer(
  container: Element | null,
  themeColors: Record<string, string>
): string | undefined {
  if (!container) return undefined;
  const srgb = findDirectChildByLocalName(container, 'srgbClr');
  if (srgb) {
    const val = srgb.getAttribute('val');
    if (val) return adjustHexWithModifiers(val, srgb);
  }
  const scheme = findDirectChildByLocalName(container, 'schemeClr');
  if (scheme) {
    const key = scheme.getAttribute('val') || '';
    const mapped =
      themeColors[key] ||
      (key === 'tx1'
        ? themeColors.dk1
        : key === 'bg1'
          ? themeColors.lt1
          : key === 'tx2'
            ? themeColors.dk2
            : key === 'bg2'
              ? themeColors.lt2
              : undefined);
    if (mapped) return adjustHexWithModifiers(mapped, scheme);
  }
  const sys = findDirectChildByLocalName(container, 'sysClr');
  if (sys) {
    const lastClr = sys.getAttribute('lastClr') || (sys.getAttribute('val') === 'window' ? 'FFFFFF' : '000000');
    return adjustHexWithModifiers(lastClr, sys);
  }
  const prst = findDirectChildByLocalName(container, 'prstClr');
  if (prst) {
    const val = prst.getAttribute('val');
    if (val === 'white') return '#FFFFFF';
    if (val === 'black') return '#000000';
  }
  return undefined;
}

function parseFillFromProps(
  spPr: Element | null,
  themeColors: Record<string, string>,
  relsMap: Map<string, { type: string; resolvedPath: string }>,
  mediaUrlMap: Map<string, string>
): { fillCss?: string; imageUrl?: string } {
  if (!spPr) return {};
  if (findDirectChildByLocalName(spPr, 'noFill')) return {};

  const solid = findDirectChildByLocalName(spPr, 'solidFill');
  if (solid) {
    const col = parseColorFromContainer(solid, themeColors);
    if (col) return { fillCss: col };
  }

  const grad = findDirectChildByLocalName(spPr, 'gradFill');
  if (grad) {
    const gsLst = findDirectChildByLocalName(grad, 'gsLst');
    const stops = gsLst ? findDirectChildrenByLocalName(gsLst, 'gs') : [];
    const parsedStops = stops
      .map((gs) => {
        const pos = Math.round(parseInt(gs.getAttribute('pos') || '0', 10) / 1000);
        const col = parseColorFromContainer(gs, themeColors);
        return col ? `${col} ${pos}%` : null;
      })
      .filter(Boolean) as string[];

    if (parsedStops.length >= 2) {
      const lin = findDirectChildByLocalName(grad, 'lin');
      const ang = lin ? Math.round(parseInt(lin.getAttribute('ang') || '0', 10) / 60000 + 90) : 135;
      return { fillCss: `linear-gradient(${ang}deg, ${parsedStops.join(', ')})` };
    }
    if (parsedStops.length === 1) {
      return { fillCss: parsedStops[0].split(' ')[0] };
    }
  }

  const blipFill = findDirectChildByLocalName(spPr, 'blipFill');
  if (blipFill) {
    const blip = findDirectChildByLocalName(blipFill, 'blip');
    if (blip) {
      const svgBlip = findFirstDescendant(blip, 'svgBlip');
      const embedId =
        svgBlip?.getAttribute('r:embed') ||
        svgBlip?.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'embed') ||
        blip.getAttribute('r:embed') ||
        blip.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'embed');
      if (embedId) {
        const rel = relsMap.get(embedId);
        if (rel) {
          const url = mediaUrlMap.get(rel.resolvedPath.toLowerCase());
          if (url) return { imageUrl: url };
        }
      }
    }
  }

  return {};
}

interface PlaceholderSpec {
  x: number;
  y: number;
  cx: number;
  cy: number;
  defaultFontSizePt?: number;
  defaultColor?: string;
}

interface TransformBox {
  x: number;
  y: number;
  cx: number;
  cy: number;
  rotDeg: number;
  flipH: boolean;
  flipV: boolean;
}

function readXfrm(xfrm: Element | null): TransformBox | null {
  if (!xfrm) return null;
  const off = findDirectChildByLocalName(xfrm, 'off');
  const ext = findDirectChildByLocalName(xfrm, 'ext');
  if (!off || !ext) return null;
  const x = parseFloat(off.getAttribute('x') || '0');
  const y = parseFloat(off.getAttribute('y') || '0');
  const cx = parseFloat(ext.getAttribute('cx') || '0');
  const cy = parseFloat(ext.getAttribute('cy') || '0');
  const rotRaw = parseFloat(xfrm.getAttribute('rot') || '0');
  const flipH = xfrm.getAttribute('flipH') === '1';
  const flipV = xfrm.getAttribute('flipV') === '1';
  return {
    x,
    y,
    cx,
    cy,
    rotDeg: rotRaw ? rotRaw / 60000 : 0,
    flipH,
    flipV,
  };
}

function parseParagraphs(
  txBody: Element | null,
  themeColors: Record<string, string>,
  fallbackFontPt: number,
  fallbackColor?: string
): { paragraphs: VisualTextParagraph[]; verticalAlign: 'top' | 'middle' | 'bottom'; paddingPct: { l: number; t: number; r: number; b: number } } {
  const bodyPr = txBody ? findDirectChildByLocalName(txBody, 'bodyPr') : null;
  const anchor = bodyPr?.getAttribute('anchor') || 't';
  const verticalAlign: 'top' | 'middle' | 'bottom' =
    anchor === 'ctr' ? 'middle' : anchor === 'b' ? 'bottom' : 'top';

  const lstStyle = txBody ? findDirectChildByLocalName(txBody, 'lstStyle') : null;
  const lvl1DefRPr = lstStyle
    ? findDirectChildByLocalName(findDirectChildByLocalName(lstStyle, 'lvl1pPr') || lstStyle, 'defRPr')
    : null;
  const lstDefSz = lvl1DefRPr?.getAttribute('sz');
  const defaultSzPt = lstDefSz ? parseInt(lstDefSz, 10) / 100 : fallbackFontPt;

  const pEls = txBody ? findDirectChildrenByLocalName(txBody, 'p') : [];
  const paragraphs: VisualTextParagraph[] = [];

  for (const pEl of pEls) {
    const pPr = findDirectChildByLocalName(pEl, 'pPr');
    const algnAttr = pPr?.getAttribute('algn') || 'l';
    const align: VisualTextParagraph['align'] =
      algnAttr === 'ctr' ? 'center' : algnAttr === 'r' ? 'right' : algnAttr === 'just' ? 'justify' : 'left';

    let bullet: string | undefined;
    if (pPr) {
      const buNone = findDirectChildByLocalName(pPr, 'buNone');
      const buChar = findDirectChildByLocalName(pPr, 'buChar');
      const buAutoNum = findDirectChildByLocalName(pPr, 'buAutoNum');
      if (!buNone) {
        if (buChar) bullet = buChar.getAttribute('char') || '•';
        else if (buAutoNum) bullet = '•';
      }
    }

    const defRPr = pPr ? findDirectChildByLocalName(pPr, 'defRPr') : null;
    const runs: VisualTextRun[] = [];

    for (let i = 0; i < pEl.children.length; i++) {
      const ch = pEl.children[i];
      if (ch.localName === 'r' || ch.localName === 'fld') {
        const rPr = findDirectChildByLocalName(ch, 'rPr');
        const tEl = findDirectChildByLocalName(ch, 't');
        const text = tEl?.textContent || '';
        if (!text) continue;

        const szStr = rPr?.getAttribute('sz') || defRPr?.getAttribute('sz');
        const fontSizePt = szStr ? parseInt(szStr, 10) / 100 : defaultSzPt;
        const bold = (rPr?.getAttribute('b') || defRPr?.getAttribute('b')) === '1';
        const italic = (rPr?.getAttribute('i') || defRPr?.getAttribute('i')) === '1';
        const underlineAttr = rPr?.getAttribute('u') || defRPr?.getAttribute('u');
        const underline = Boolean(underlineAttr && underlineAttr !== 'none');

        const solidFill =
          (rPr && findDirectChildByLocalName(rPr, 'solidFill')) ||
          (defRPr && findDirectChildByLocalName(defRPr, 'solidFill')) ||
          (lvl1DefRPr && findDirectChildByLocalName(lvl1DefRPr, 'solidFill'));
        const color = parseColorFromContainer(solidFill, themeColors) || fallbackColor;

        const latin =
          (rPr && findDirectChildByLocalName(rPr, 'latin')) ||
          (defRPr && findDirectChildByLocalName(defRPr, 'latin'));
        const fontFamily = latin?.getAttribute('typeface') || undefined;

        runs.push({ text, bold, italic, underline, color, fontSizePt, fontFamily });
      } else if (ch.localName === 'br') {
        runs.push({ text: '\n' });
      }
    }

    if (runs.length > 0) {
      paragraphs.push({ align, bullet, runs });
    }
  }

  return {
    paragraphs,
    verticalAlign,
    paddingPct: { l: 1, t: 0.6, r: 1, b: 0.6 },
  };
}

async function readRelsMap(
  zip: JSZip,
  xmlPath: string
): Promise<Map<string, { type: string; resolvedPath: string }>> {
  const parts = xmlPath.split('/');
  const fileName = parts.pop()!;
  const relsPath = [...parts, '_rels', `${fileName}.rels`].join('/');
  const map = new Map<string, { type: string; resolvedPath: string }>();
  const relsFile = zip.file(relsPath);
  if (!relsFile) return map;

  const relsXml = await relsFile.async('text');
  const parser = new DOMParser();
  const doc = parser.parseFromString(relsXml, 'application/xml');
  const rels = Array.from(doc.getElementsByTagName('Relationship'));
  for (const r of rels) {
    const id = r.getAttribute('Id') || '';
    const type = r.getAttribute('Type') || '';
    const target = r.getAttribute('Target') || '';
    if (id && target) {
      map.set(id, { type, resolvedPath: resolveZipPath(xmlPath, target) });
    }
  }
  return map;
}

function parseThemeColors(themeXml: string): Record<string, string> {
  const defaults: Record<string, string> = {
    dk1: '1F1D1A',
    lt1: 'FFFFFF',
    dk2: '3A3631',
    lt2: 'F5F3EE',
    accent1: '2B8A9E',
    accent2: 'FF4081',
    accent3: '839174',
    accent4: 'E59524',
    accent5: '7C5CBF',
    accent6: '3E7B58',
  };
  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(themeXml, 'application/xml');
    const clrScheme = doc.getElementsByTagNameNS('*', 'clrScheme')[0];
    if (!clrScheme) return defaults;
    for (let i = 0; i < clrScheme.children.length; i++) {
      const slot = clrScheme.children[i];
      const name = slot.localName;
      const srgb = findDirectChildByLocalName(slot, 'srgbClr');
      const sys = findDirectChildByLocalName(slot, 'sysClr');
      const hex = srgb?.getAttribute('val') || sys?.getAttribute('lastClr');
      if (hex) defaults[name] = hex;
    }
  } catch {
    // ignore malformed theme
  }
  return defaults;
}

function parseXmlParagraphsPlain(xmlText: string): string[] {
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
    if (text) paragraphs.push(text);
  }
  return paragraphs;
}

export async function parsePptxBuffer(buffer: ArrayBuffer): Promise<ParsedPptxSlide[]> {
  const zip = await JSZip.loadAsync(buffer.slice(0));
  const parser = new DOMParser();

  // 1. Slide Dimensions from ppt/presentation.xml
  let slideW = 12192000;
  let slideH = 6858000;
  const presFile = zip.file('ppt/presentation.xml');
  if (presFile) {
    const presDoc = parser.parseFromString(await presFile.async('text'), 'application/xml');
    const sldSz = presDoc.getElementsByTagNameNS('*', 'sldSz')[0];
    if (sldSz) {
      const cx = parseFloat(sldSz.getAttribute('cx') || '0');
      const cy = parseFloat(sldSz.getAttribute('cy') || '0');
      if (cx > 0 && cy > 0) {
        slideW = cx;
        slideH = cy;
      }
    }
  }
  const slideWidthPt = slideW / 12700;
  const slideHeightPt = slideH / 12700;

  // 2. Theme Colors
  let themeColors: Record<string, string> = {
    dk1: '1F1D1A',
    lt1: 'FFFFFF',
    dk2: '3A3631',
    lt2: 'F5F3EE',
    accent1: '2B8A9E',
    accent2: 'FF4081',
    accent3: '839174',
    accent4: 'E59524',
    accent5: '7C5CBF',
    accent6: '3E7B58',
  };
  const themePath = Object.keys(zip.files).find((n) => /^ppt\/theme\/theme\d*\.xml$/i.test(n));
  if (themePath && zip.file(themePath)) {
    themeColors = parseThemeColors(await zip.file(themePath)!.async('text'));
  }

  // 3. Media Object URLs (case-insensitive map with proper MIME types for SVG/PNG/JPEG/WebP)
  const mediaUrlMap = new Map<string, string>();
  const mediaEntries = Object.keys(zip.files).filter((name) =>
    /^ppt\/media\/.+\.(png|jpg|jpeg|gif|webp|svg|bmp)$/i.test(name)
  );
  for (const mediaPath of mediaEntries) {
    const zFile = zip.file(mediaPath);
    if (!zFile) continue;
    const rawBuf = await zFile.async('arraybuffer');
    const mime = inferImageMime(mediaPath);
    const url = URL.createObjectURL(new Blob([rawBuf], { type: mime }));
    mediaUrlMap.set(mediaPath.toLowerCase(), url);
  }

  const extractBackground = (
    doc: Document,
    relsMap: Map<string, { type: string; resolvedPath: string }>
  ): { css?: string; imageUrl?: string } => {
    const cSld = doc.getElementsByTagNameNS('*', 'cSld')[0];
    if (!cSld) return {};
    const bg = findDirectChildByLocalName(cSld, 'bg');
    if (!bg) return {};
    const bgPr = findDirectChildByLocalName(bg, 'bgPr');
    if (bgPr) {
      const parsed = parseFillFromProps(bgPr, themeColors, relsMap, mediaUrlMap);
      return { css: parsed.fillCss, imageUrl: parsed.imageUrl };
    }
    const bgRef = findDirectChildByLocalName(bg, 'bgRef');
    if (bgRef) {
      const col = parseColorFromContainer(bgRef, themeColors);
      if (col) return { css: col };
    }
    return {};
  };

  const extractPlaceholders = (doc: Document): Map<string, PlaceholderSpec> => {
    const map = new Map<string, PlaceholderSpec>();
    const spList = Array.from(doc.getElementsByTagNameNS('*', 'sp'));
    for (const sp of spList) {
      const nvSpPr = findDirectChildByLocalName(sp, 'nvSpPr');
      const nvPr = nvSpPr ? findDirectChildByLocalName(nvSpPr, 'nvPr') : null;
      const ph = nvPr ? findDirectChildByLocalName(nvPr, 'ph') : null;
      if (!ph) continue;
      const spPr = findDirectChildByLocalName(sp, 'spPr');
      const xfrm = spPr ? readXfrm(findDirectChildByLocalName(spPr, 'xfrm')) : null;
      if (!xfrm) continue;
      const type = ph.getAttribute('type') || 'body';
      const idx = ph.getAttribute('idx') || '';
      const defSize = type === 'ctrTitle' || type === 'title' ? 34 : type === 'subTitle' ? 20 : 18;
      const spec: PlaceholderSpec = { x: xfrm.x, y: xfrm.y, cx: xfrm.cx, cy: xfrm.cy, defaultFontSizePt: defSize };
      if (idx) map.set(`${type}:${idx}`, spec);
      map.set(type, spec);
      if (idx) map.set(`idx:${idx}`, spec);
    }
    return map;
  };

  const extractTreeElements = (
    spTree: Element | null,
    relsMap: Map<string, { type: string; resolvedPath: string }>,
    phLookup: Map<string, PlaceholderSpec>,
    idPrefix: string,
    skipPlaceholders: boolean,
    parentMatrix?: { gx: number; gy: number; gcx: number; gcy: number; chx: number; chy: number; chcx: number; chcy: number }
  ): VisualSlideElement[] => {
    if (!spTree) return [];
    const results: VisualSlideElement[] = [];

    const mapBox = (box: TransformBox) => {
      let ax = box.x;
      let ay = box.y;
      let acx = box.cx;
      let acy = box.cy;
      if (parentMatrix && parentMatrix.chcx > 0 && parentMatrix.chcy > 0) {
        ax = parentMatrix.gx + ((box.x - parentMatrix.chx) / parentMatrix.chcx) * parentMatrix.gcx;
        ay = parentMatrix.gy + ((box.y - parentMatrix.chy) / parentMatrix.chcy) * parentMatrix.gcy;
        acx = (box.cx / parentMatrix.chcx) * parentMatrix.gcx;
        acy = (box.cy / parentMatrix.chcy) * parentMatrix.gcy;
      }
      return {
        xPct: (ax / slideW) * 100,
        yPct: (ay / slideH) * 100,
        wPct: (acx / slideW) * 100,
        hPct: (acy / slideH) * 100,
      };
    };

    for (let i = 0; i < spTree.children.length; i++) {
      const node = spTree.children[i];
      const tag = node.localName;

      if (tag === 'grpSp') {
        const grpSpPr = findDirectChildByLocalName(node, 'grpSpPr');
        const xfrm = grpSpPr ? findDirectChildByLocalName(grpSpPr, 'xfrm') : null;
        const box = readXfrm(xfrm);
        const chOff = xfrm ? findDirectChildByLocalName(xfrm, 'chOff') : null;
        const chExt = xfrm ? findDirectChildByLocalName(xfrm, 'chExt') : null;

        let nextMatrix = parentMatrix;
        if (box && chOff && chExt) {
          const chx = parseFloat(chOff.getAttribute('x') || '0');
          const chy = parseFloat(chOff.getAttribute('y') || '0');
          const chcx = parseFloat(chExt.getAttribute('cx') || String(box.cx || 1));
          const chcy = parseFloat(chExt.getAttribute('cy') || String(box.cy || 1));

          if (parentMatrix && parentMatrix.chcx > 0 && parentMatrix.chcy > 0) {
            const absGx =
              parentMatrix.gx + ((box.x - parentMatrix.chx) / parentMatrix.chcx) * parentMatrix.gcx;
            const absGy =
              parentMatrix.gy + ((box.y - parentMatrix.chy) / parentMatrix.chcy) * parentMatrix.gcy;
            const absGcx = (box.cx / parentMatrix.chcx) * parentMatrix.gcx;
            const absGcy = (box.cy / parentMatrix.chcy) * parentMatrix.gcy;
            nextMatrix = { gx: absGx, gy: absGy, gcx: absGcx, gcy: absGcy, chx, chy, chcx, chcy };
          } else {
            nextMatrix = { gx: box.x, gy: box.y, gcx: box.cx, gcy: box.cy, chx, chy, chcx, chcy };
          }
        }

        results.push(
          ...extractTreeElements(
            node,
            relsMap,
            phLookup,
            `${idPrefix}_g${i}`,
            skipPlaceholders,
            nextMatrix
          )
        );
        continue;
      }

      if (tag === 'pic') {
        const spPr = findDirectChildByLocalName(node, 'spPr');
        const xfrm = spPr ? readXfrm(findDirectChildByLocalName(spPr, 'xfrm')) : null;
        if (!xfrm || xfrm.cx <= 0 || xfrm.cy <= 0) continue;

        const blipFill = findDirectChildByLocalName(node, 'blipFill');
        const blip = blipFill ? findDirectChildByLocalName(blipFill, 'blip') : null;
        if (!blip) continue;

        const svgBlip = findFirstDescendant(blip, 'svgBlip');
        const embedId =
          svgBlip?.getAttribute('r:embed') ||
          svgBlip?.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'embed') ||
          blip.getAttribute('r:embed') ||
          blip.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'embed');
        if (!embedId) continue;

        const rel = relsMap.get(embedId);
        const imageUrl = rel ? mediaUrlMap.get(rel.resolvedPath.toLowerCase()) : undefined;
        if (!imageUrl) continue;

        const prstGeom = spPr ? findDirectChildByLocalName(spPr, 'prstGeom') : null;
        const prst = prstGeom?.getAttribute('prst');
        const shapeGeom: VisualSlideElement['shapeGeom'] =
          prst === 'ellipse' ? 'ellipse' : prst === 'roundRect' ? 'roundRect' : 'rect';

        const alphaMod = findFirstDescendant(blip, 'alphaModFix');
        const opacity = alphaMod
          ? Math.max(0.05, Math.min(1, parseInt(alphaMod.getAttribute('amt') || '100000', 10) / 100000))
          : 1;

        const srcRect = blipFill ? findDirectChildByLocalName(blipFill, 'srcRect') : null;
        const crop = srcRect
          ? {
              l: parseInt(srcRect.getAttribute('l') || '0', 10) / 1000,
              t: parseInt(srcRect.getAttribute('t') || '0', 10) / 1000,
              r: parseInt(srcRect.getAttribute('r') || '0', 10) / 1000,
              b: parseInt(srcRect.getAttribute('b') || '0', 10) / 1000,
            }
          : undefined;

        const coords = mapBox(xfrm);
        results.push({
          id: `${idPrefix}_pic_${i}`,
          kind: 'image',
          ...coords,
          rotationDeg: xfrm.rotDeg,
          flipH: xfrm.flipH,
          flipV: xfrm.flipV,
          opacity,
          shapeGeom,
          imageUrl,
          crop,
        });
        continue;
      }

      if (tag === 'sp') {
        const nvSpPr = findDirectChildByLocalName(node, 'nvSpPr');
        const nvPr = nvSpPr ? findDirectChildByLocalName(nvSpPr, 'nvPr') : null;
        const ph = nvPr ? findDirectChildByLocalName(nvPr, 'ph') : null;
        if (skipPlaceholders && ph) continue;

        const spPr = findDirectChildByLocalName(node, 'spPr');
        let xfrm = spPr ? readXfrm(findDirectChildByLocalName(spPr, 'xfrm')) : null;
        let defaultFontPt = 16;

        if (ph) {
          const phType = ph.getAttribute('type') || 'body';
          const phIdx = ph.getAttribute('idx') || '';
          const matchedPh =
            (phIdx && phLookup.get(`${phType}:${phIdx}`)) ||
            phLookup.get(phType) ||
            (phIdx && phLookup.get(`idx:${phIdx}`));
          if (matchedPh) {
            if (!xfrm) {
              xfrm = {
                x: matchedPh.x,
                y: matchedPh.y,
                cx: matchedPh.cx,
                cy: matchedPh.cy,
                rotDeg: 0,
                flipH: false,
                flipV: false,
              };
            }
            if (matchedPh.defaultFontSizePt) defaultFontPt = matchedPh.defaultFontSizePt;
          } else if (phType === 'ctrTitle' || phType === 'title') {
            defaultFontPt = 32;
          } else if (phType === 'subTitle') {
            defaultFontPt = 20;
          }
        }

        if (!xfrm || xfrm.cx <= 0 || xfrm.cy <= 0) continue;

        const { fillCss, imageUrl } = parseFillFromProps(spPr, themeColors, relsMap, mediaUrlMap);
        const ln = spPr ? findDirectChildByLocalName(spPr, 'ln') : null;
        const borderNoFill = ln && findDirectChildByLocalName(ln, 'noFill');
        const borderColor = !borderNoFill && ln ? parseColorFromContainer(findDirectChildByLocalName(ln, 'solidFill'), themeColors) : undefined;
        const borderWidthPx = borderColor ? Math.max(1, Math.min(6, (parseInt(ln?.getAttribute('w') || '12700', 10) || 12700) / 12700)) : 0;

        const prstGeom = spPr ? findDirectChildByLocalName(spPr, 'prstGeom') : null;
        const prst = prstGeom?.getAttribute('prst');
        const shapeGeom: VisualSlideElement['shapeGeom'] =
          prst === 'ellipse' ? 'ellipse' : prst === 'roundRect' ? 'roundRect' : 'rect';

        const txBody = findDirectChildByLocalName(node, 'txBody');
        const parsedText = parseParagraphs(txBody, themeColors, defaultFontPt);

        // Skip completely empty decorative boxes with no fill, no border, no image, no text
        if (!fillCss && !imageUrl && !borderColor && parsedText.paragraphs.length === 0) {
          continue;
        }

        const coords = mapBox(xfrm);
        results.push({
          id: `${idPrefix}_sp_${i}`,
          kind: 'shape',
          ...coords,
          rotationDeg: xfrm.rotDeg,
          flipH: xfrm.flipH,
          flipV: xfrm.flipV,
          shapeGeom,
          fillCss,
          imageUrl,
          borderColor,
          borderWidthPx,
          verticalAlign: parsedText.verticalAlign,
          paddingPct: parsedText.paddingPct,
          paragraphs: parsedText.paragraphs,
        });
        continue;
      }

      if (tag === 'graphicFrame') {
        const xfrm = readXfrm(findDirectChildByLocalName(node, 'xfrm'));
        const tbl = findFirstDescendant(node, 'tbl');
        if (!xfrm || !tbl) continue;

        const trList = findDirectChildrenByLocalName(tbl, 'tr');
        const tableRows: VisualSlideElement['tableRows'] = trList.map((tr) => {
          const tcList = findDirectChildrenByLocalName(tr, 'tc');
          return tcList.map((tc) => {
            const tcPr = findDirectChildByLocalName(tc, 'tcPr');
            const { fillCss } = parseFillFromProps(tcPr, themeColors, relsMap, mediaUrlMap);
            const txBody = findDirectChildByLocalName(tc, 'txBody');
            const parsedText = parseParagraphs(txBody, themeColors, 12);
            return {
              fillCss,
              borderColor: '#D6D1C8',
              paragraphs: parsedText.paragraphs,
            };
          });
        });

        const coords = mapBox(xfrm);
        results.push({
          id: `${idPrefix}_tbl_${i}`,
          kind: 'table',
          ...coords,
          tableRows,
        });
      }
    }

    return results;
  };

  // 4. Parse slides in exact deck order
  const slidePaths = Object.keys(zip.files)
    .filter((name) => /^ppt\/slides\/slide\d+\.xml$/i.test(name))
    .sort((a, b) => {
      const na = parseInt(a.match(/slide(\d+)\.xml/i)?.[1] || '0', 10);
      const nb = parseInt(b.match(/slide(\d+)\.xml/i)?.[1] || '0', 10);
      return na - nb;
    });

  const layoutCache = new Map<
    string,
    {
      bg: { css?: string; imageUrl?: string };
      phLookup: Map<string, PlaceholderSpec>;
      decorativeElements: VisualSlideElement[];
      masterPath?: string;
    }
  >();

  const slides: ParsedPptxSlide[] = [];

  for (const slidePath of slidePaths) {
    const num = parseInt(slidePath.match(/slide(\d+)\.xml/i)?.[1] || '1', 10);
    const slideXmlText = await zip.file(slidePath)!.async('text');
    const slideDoc = parser.parseFromString(slideXmlText, 'application/xml');
    const slideRels = await readRelsMap(zip, slidePath);

    // Resolve layout & master inheritance
    let layoutBg: { css?: string; imageUrl?: string } = {};
    let masterBg: { css?: string; imageUrl?: string } = {};
    let phLookup = new Map<string, PlaceholderSpec>();
    let decorativeBgElements: VisualSlideElement[] = [];

    const layoutRel = Array.from(slideRels.values()).find((r) =>
      r.type.toLowerCase().includes('slidelayout')
    );
    if (layoutRel && zip.file(layoutRel.resolvedPath)) {
      let cachedLayout = layoutCache.get(layoutRel.resolvedPath);
      if (!cachedLayout) {
        const layoutDoc = parser.parseFromString(
          await zip.file(layoutRel.resolvedPath)!.async('text'),
          'application/xml'
        );
        const layoutRels = await readRelsMap(zip, layoutRel.resolvedPath);
        const masterRel = Array.from(layoutRels.values()).find((r) =>
          r.type.toLowerCase().includes('slidemaster')
        );
        let masterPh = new Map<string, PlaceholderSpec>();
        let masterDecorative: VisualSlideElement[] = [];

        if (masterRel && zip.file(masterRel.resolvedPath)) {
          const masterDoc = parser.parseFromString(
            await zip.file(masterRel.resolvedPath)!.async('text'),
            'application/xml'
          );
          const masterRels = await readRelsMap(zip, masterRel.resolvedPath);
          masterBg = extractBackground(masterDoc, masterRels);
          masterPh = extractPlaceholders(masterDoc);
          const masterTree = masterDoc.getElementsByTagNameNS('*', 'spTree')[0] || null;
          masterDecorative = extractTreeElements(
            masterTree,
            masterRels,
            masterPh,
            `m_${num}`,
            true
          );
        }

        const lPh = extractPlaceholders(layoutDoc);
        masterPh.forEach((v, k) => {
          if (!lPh.has(k)) lPh.set(k, v);
        });

        const layoutTree = layoutDoc.getElementsByTagNameNS('*', 'spTree')[0] || null;
        const lBg = extractBackground(layoutDoc, layoutRels);
        const lDecor = extractTreeElements(layoutTree, layoutRels, lPh, `l_${num}`, true);

        cachedLayout = {
          bg: lBg.css || lBg.imageUrl ? lBg : masterBg,
          phLookup: lPh,
          decorativeElements: [...masterDecorative, ...lDecor],
          masterPath: masterRel?.resolvedPath,
        };
        layoutCache.set(layoutRel.resolvedPath, cachedLayout);
      }
      layoutBg = cachedLayout.bg;
      phLookup = cachedLayout.phLookup;
      decorativeBgElements = cachedLayout.decorativeElements;
    }

    const slideBg = extractBackground(slideDoc, slideRels);
    const backgroundCss = slideBg.css || layoutBg.css || '#FFFFFF';
    const backgroundImageUrl = slideBg.imageUrl || layoutBg.imageUrl;

    const cSld = slideDoc.getElementsByTagNameNS('*', 'cSld')[0];
    const spTree = cSld ? findDirectChildByLocalName(cSld, 'spTree') : null;
    const slideElements = extractTreeElements(spTree, slideRels, phLookup, `s_${num}`, false);
    const elements = [...decorativeBgElements, ...slideElements];

    // Collect plain-text summary + unique slide images for Edit mode & fallback compatibility
    const paragraphs = parseXmlParagraphsPlain(slideXmlText);
    const title = paragraphs[0] || `Slide ${num}`;
    const body = paragraphs.slice(1);

    const images: string[] = [];
    if (backgroundImageUrl) images.push(backgroundImageUrl);
    for (const el of elements) {
      if (el.imageUrl && !images.includes(el.imageUrl)) images.push(el.imageUrl);
    }

    let notes = '';
    const notesRel = Array.from(slideRels.values()).find((r) =>
      r.type.toLowerCase().includes('notesslide')
    );
    const notesPath = notesRel?.resolvedPath || `ppt/notesSlides/notesSlide${num}.xml`;
    const notesFile = zip.file(notesPath);
    if (notesFile) {
      const notesXml = await notesFile.async('text');
      const noteParagraphs = parseXmlParagraphsPlain(notesXml).filter((line) => line !== String(num));
      notes = noteParagraphs.join('\n');
    }

    const slideIndex = slides.length + 1;
    slides.push({
      slideNumber: slideIndex,
      title,
      paragraphs: body,
      notes,
      images,
      slideWidthPt,
      slideHeightPt,
      backgroundCss,
      backgroundImageUrl,
      elements,
    });
  }

  return slides;
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export async function exportDocxFromHtml(html: string, fileTitle: string): Promise<string> {
  const parser = new DOMParser();
  const dom = parser.parseFromString(html || '<p></p>', 'text/html');

  const paragraphsXml: string[] = [];

  const pushParagraph = (text: string, opts?: { heading?: 1 | 2; bold?: boolean; bullet?: boolean }) => {
    const clean = text.replace(/\s+/g, ' ').trim();
    if (!clean) return;
    const prefix = opts?.bullet ? '• ' : '';
    const pStyle =
      opts?.heading === 1
        ? '<w:pStyle w:val="Heading1"/>'
        : opts?.heading === 2
          ? '<w:pStyle w:val="Heading2"/>'
          : '';
    const rPr = opts?.heading
      ? `<w:rPr><w:b/><w:sz w:val="${opts.heading === 1 ? 36 : 28}"/></w:rPr>`
      : opts?.bold
        ? '<w:rPr><w:b/></w:rPr>'
        : '';

    paragraphsXml.push(
      `<w:p>${pStyle ? `<w:pPr>${pStyle}</w:pPr>` : ''}<w:r>${rPr}<w:t xml:space="preserve">${escapeXml(prefix + clean)}</w:t></w:r></w:p>`
    );
  };

  const walkBlock = (el: Element) => {
    const tag = el.tagName.toLowerCase();
    if (tag === 'h1') {
      pushParagraph(el.textContent || '', { heading: 1 });
    } else if (tag === 'h2' || tag === 'h3') {
      pushParagraph(el.textContent || '', { heading: 2 });
    } else if (tag === 'li') {
      pushParagraph(el.textContent || '', { bullet: true });
    } else if (tag === 'ul' || tag === 'ol') {
      Array.from(el.children).forEach(walkBlock);
    } else if (tag === 'tr') {
      const cells = Array.from(el.children)
        .map((c) => (c.textContent || '').trim())
        .filter(Boolean);
      if (cells.length > 0) pushParagraph(cells.join('  |  '));
    } else if (tag === 'table' || tag === 'tbody' || tag === 'thead') {
      Array.from(el.children).forEach(walkBlock);
    } else if (tag === 'p' || tag === 'div' || tag === 'blockquote') {
      if (
        el.children.length > 0 &&
        Array.from(el.children).some((c) =>
          ['p', 'div', 'h1', 'h2', 'h3', 'ul', 'ol', 'table'].includes(c.tagName.toLowerCase())
        )
      ) {
        Array.from(el.children).forEach(walkBlock);
      } else {
        pushParagraph(el.textContent || '');
      }
    } else {
      pushParagraph(el.textContent || '');
    }
  };

  Array.from(dom.body.children).forEach(walkBlock);
  if (paragraphsXml.length === 0) {
    pushParagraph(dom.body.textContent || fileTitle);
  }

  const zip = new JSZip();
  zip.file(
    '[Content_Types].xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
  <Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
</Types>`
  );
  zip.file(
    '_rels/.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`
  );
  zip.file(
    'word/_rels/document.xml.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`
  );
  zip.file(
    'word/styles.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style>
  <w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:rPr><w:b/><w:sz w:val="36"/></w:rPr></w:style>
  <w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="heading 2"/><w:rPr><w:b/><w:sz w:val="28"/></w:rPr></w:style>
</w:styles>`
  );
  zip.file(
    'word/document.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    ${paragraphsXml.join('\n    ')}
    <w:sectPr><w:pgSz w:w="11906" w:h="16838"/></w:sectPr>
  </w:body>
</w:document>`
  );

  const blob = await zip.generateAsync({
    type: 'blob',
    mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  });
  const filename = makeSafeFilename(`${fileTitle}-edit`, 'docx');
  triggerBlobDownload(blob, filename);
  return filename;
}

export async function exportPptxFromSlides(
  slides: EditablePptxSlide[],
  fileTitle: string
): Promise<string> {
  const safeSlides =
    slides.length > 0
      ? slides
      : [{ slideNumber: 1, title: fileTitle, paragraphs: [], notes: '', images: [] }];
  const zip = new JSZip();

  const slideOverrides = safeSlides
    .map(
      (_, i) =>
        `<Override PartName="/ppt/slides/slide${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>`
    )
    .join('\n  ');

  zip.file(
    '[Content_Types].xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-officedocument.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/>
  <Override PartName="/ppt/slideLayouts/slideLayout1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideLayout+xml"/>
  <Override PartName="/ppt/slideMasters/slideMaster1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideMaster+xml"/>
  ${slideOverrides}
</Types>`
  );

  zip.file(
    '_rels/.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="ppt/presentation.xml"/>
</Relationships>`
  );

  const sldIds = safeSlides
    .map((_, i) => `<p:sldId id="${256 + i}" r:id="rId${i + 2}"/>`)
    .join('');

  zip.file(
    'ppt/presentation.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:presentation xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst>
  <p:sldIdLst>${sldIds}</p:sldIdLst>
  <p:sldSz cx="12192000" cy="6858000"/>
  <p:notesSz cx="6858000" cy="9144000"/>
</p:presentation>`
  );

  const presRels = safeSlides
    .map(
      (_, i) =>
        `<Relationship Id="rId${i + 2}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide${i + 1}.xml"/>`
    )
    .join('\n  ');

  zip.file(
    'ppt/_rels/presentation.xml.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="slideMasters/slideMaster1.xml"/>
  ${presRels}
</Relationships>`
  );

  zip.file(
    'ppt/slideMasters/slideMaster1.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sldMaster xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/></p:spTree></p:cSld>
  <p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst>
</p:sldMaster>`
  );

  zip.file(
    'ppt/slideMasters/_rels/slideMaster1.xml.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>
</Relationships>`
  );

  zip.file(
    'ppt/slideLayouts/slideLayout1.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sldLayout xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" type="blank">
  <p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/></p:spTree></p:cSld>
</p:sldLayout>`
  );

  zip.file(
    'ppt/slideLayouts/_rels/slideLayout1.xml.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="../slideMasters/slideMaster1.xml"/>
</Relationships>`
  );

  safeSlides.forEach((slide, i) => {
    const idx = i + 1;
    const bodyXml = (slide.paragraphs || [])
      .map(
        (line) =>
          `<a:p><a:r><a:rPr lang="id-ID" sz="1800"/><a:t>• ${escapeXml(line)}</a:t></a:r></a:p>`
      )
      .join('');

    zip.file(
      `ppt/slides/_rels/slide${idx}.xml.rels`,
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>
</Relationships>`
    );

    zip.file(
      `ppt/slides/slide${idx}.xml`,
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:cSld>
    <p:spTree>
      <p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>
      <p:grpSpPr/>
      <p:sp>
        <p:nvSpPr><p:cNvPr id="2" name="Title"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr>
        <p:spPr><a:xfrm><a:off x="685800" y="457200"/><a:ext cx="10820400" cy="1143000"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr>
        <p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:r><a:rPr lang="id-ID" sz="2800" b="1"/><a:t>${escapeXml(slide.title || `Slide ${idx}`)}</a:t></a:r></a:p></p:txBody>
      </p:sp>
      <p:sp>
        <p:nvSpPr><p:cNvPr id="3" name="Content"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr>
        <p:spPr><a:xfrm><a:off x="685800" y="1800000"/><a:ext cx="10820400" cy="4500000"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr>
        <p:txBody><a:bodyPr/><a:lstStyle/>${bodyXml || '<a:p><a:r><a:t></a:t></a:r></a:p>'}</p:txBody>
      </p:sp>
    </p:spTree>
  </p:cSld>
</p:sld>`
    );
  });

  const blob = await zip.generateAsync({
    type: 'blob',
    mimeType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  });
  const filename = makeSafeFilename(`${fileTitle}-edit`, 'pptx');
  triggerBlobDownload(blob, filename);
  return filename;
}

export async function extractPdfTextSummary(
  pdfDoc: pdfjsLib.PDFDocumentProxy,
  maxPages = 25,
  maxChars = 14000
): Promise<string> {
  const total = Math.min(pdfDoc.numPages || 0, maxPages);
  const chunks: string[] = [];
  let charCount = 0;

  for (let p = 1; p <= total; p++) {
    try {
      const page = await pdfDoc.getPage(p);
      const textContent = await page.getTextContent();
      const pageLines: string[] = [];
      let currentLine = '';

      for (const item of textContent.items as Array<{ str?: string; hasEOL?: boolean }>) {
        if (typeof item?.str !== 'string') continue;
        currentLine += item.str;
        if (item.hasEOL) {
          if (currentLine.trim()) pageLines.push(currentLine.trim());
          currentLine = '';
        } else if (!currentLine.endsWith(' ')) {
          currentLine += ' ';
        }
      }
      if (currentLine.trim()) pageLines.push(currentLine.trim());

      const pageText = pageLines.join('\n').trim();
      if (pageText) {
        const block = `[Halaman ${p}]\n${pageText}`;
        chunks.push(block);
        charCount += block.length;
        if (charCount >= maxChars) break;
      }
    } catch {
      // Skip unreadable page without breaking other pages
    }
  }

  return chunks.join('\n\n').slice(0, maxChars).trim();
}

export async function renderPdfFirstPageSnapshot(
  pdfDoc: pdfjsLib.PDFDocumentProxy,
  pageNumber = 1
): Promise<{ base64: string; mimeType: string } | null> {
  try {
    if (!pdfDoc.numPages || pageNumber > pdfDoc.numPages) return null;
    const page = await pdfDoc.getPage(pageNumber);
    const unscaled = page.getViewport({ scale: 1 });
    const scale = Math.min(1.5, Math.max(0.7, 920 / Math.max(1, unscaled.width)));
    const viewport = page.getViewport({ scale });

    const canvas = document.createElement('canvas');
    canvas.width = Math.floor(viewport.width);
    canvas.height = Math.floor(viewport.height);
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    await page.render({ canvasContext: ctx, canvas, viewport }).promise;
    const dataUrl = canvas.toDataURL('image/jpeg', 0.8);
    const base64 = dataUrl.split(',')[1];
    return base64 ? { base64, mimeType: 'image/jpeg' } : null;
  } catch {
    return null;
  }
}

export async function compressImageBufferForAi(
  buffer: ArrayBuffer,
  mimeType: string
): Promise<{ base64: string; mimeType: string } | null> {
  const blobUrl = URL.createObjectURL(new Blob([buffer], { type: mimeType || 'image/png' }));
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Image load failed'));
      el.src = blobUrl;
    });

    const maxDim = 1080;
    const ratio = Math.min(1, maxDim / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
    const w = Math.max(1, Math.round((img.naturalWidth || 1) * ratio));
    const h = Math.max(1, Math.round((img.naturalHeight || 1) * ratio));

    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);

    const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
    const base64 = dataUrl.split(',')[1];
    return base64 ? { base64, mimeType: 'image/jpeg' } : null;
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(blobUrl);
  }
}

export function extractHtmlPlainText(html: string): string {
  if (!html) return '';
  if (typeof DOMParser !== 'undefined') {
    try {
      const normalized = html
        .replace(/<\/(p|div|h1|h2|h3|h4|h5|h6|li|tr|blockquote)>/gi, '</$1>\n')
        .replace(/<br\s*\/?>/gi, '\n')
        .replace(/<\/(td|th)>/gi, ' | ');
      const doc = new DOMParser().parseFromString(normalized, 'text/html');
      return (doc.body.textContent || '')
        .replace(/[ \t]+\n/g, '\n')
        .replace(/\n{3,}/g, '\n\n')
        .trim();
    } catch {
      // Fallback below
    }
  }
  return html
    .replace(/<\/(p|div|h1|h2|h3|h4|h5|h6|li|tr)>/gi, '\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

