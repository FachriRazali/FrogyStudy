import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import mammoth from 'mammoth';
import JSZip from 'jszip';
import { EditablePptxSlide, InkStroke, PaperStyle, PdfTextBox } from '../types';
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
      targetPage = outDoc.addPage([595.28, 841.89]); // A4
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
      if (el.children.length > 0 && Array.from(el.children).some((c) => ['p', 'div', 'h1', 'h2', 'h3', 'ul', 'ol', 'table'].includes(c.tagName.toLowerCase()))) {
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
  const safeSlides = slides.length > 0 ? slides : [{ slideNumber: 1, title: fileTitle, paragraphs: [], notes: '', images: [] }];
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
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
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
