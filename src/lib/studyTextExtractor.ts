import mammoth from 'mammoth';
import { StudyFile } from '../types';
import { loadStudyFileBinary } from './fileBlobStore';
import { loadMaterialEdit } from './workspaceStore';
import {
  compressImageBufferForAi,
  extractHtmlPlainText,
  extractPdfTextSummary,
  loadPdfDocument,
  parsePptxBuffer,
  renderPdfFirstPageSnapshot,
} from './documentRenderers';

export interface ExtractedStudyContext {
  text: string;
  materialImage: { base64: string; mimeType: string } | null;
  detailLabel: string;
}

const PLACEHOLDER_CONTENT_RE =
  /^#\s+[^\n]+\s+Berkas\s+\*\*[^*]+\*\*\s*\(\d+\s*KB\)\s*siap dibuka langsung di Workspace Belajar\.?$/is;

export function isPlaceholderContentText(text?: string | null): boolean {
  if (!text) return true;
  const trimmed = text.trim();
  if (!trimmed) return true;
  if (PLACEHOLDER_CONTENT_RE.test(trimmed)) return true;
  if (/siap dibuka langsung di Workspace Belajar\.?$/i.test(trimmed) && trimmed.length < 220) {
    return true;
  }
  return false;
}

export async function extractTextFromBuffer(
  buffer: ArrayBuffer,
  fileType: string,
  mimeType = 'image/png'
): Promise<{ text: string; materialImage: { base64: string; mimeType: string } | null; detailLabel: string }> {
  const kind = fileType.toUpperCase();

  if (kind === 'MD' || kind === 'TXT' || kind === 'CSV' || kind === 'JSON') {
    const decoded = new TextDecoder('utf-8').decode(buffer).slice(0, 45000).trim();
    return {
      text: decoded,
      materialImage: null,
      detailLabel: decoded ? `${decoded.length} karakter teks` : 'Teks kosong',
    };
  }

  if (kind === 'PDF') {
    try {
      const pdfDoc = await loadPdfDocument(buffer);
      const numPages = pdfDoc.numPages || 0;
      const text = await extractPdfTextSummary(pdfDoc, 30, 16000);
      let materialImage: { base64: string; mimeType: string } | null = null;
      if (text.trim().length < 80) {
        materialImage = await renderPdfFirstPageSnapshot(pdfDoc, 1);
      }
      return {
        text,
        materialImage,
        detailLabel: text
          ? `${numPages} halaman PDF (${text.length.toLocaleString('id-ID')} karakter)`
          : materialImage
            ? `${numPages} halaman PDF (mode visual halaman 1)`
            : 'PDF kosong',
      };
    } catch {
      return { text: '', materialImage: null, detailLabel: 'Gagal membaca PDF' };
    }
  }

  if (kind === 'DOCX') {
    try {
      const rawRes = await mammoth.extractRawText({ arrayBuffer: buffer.slice(0) });
      const text = (rawRes.value || '').replace(/\n{3,}/g, '\n\n').trim().slice(0, 18000);
      if (text) {
        return {
          text,
          materialImage: null,
          detailLabel: `Dokumen Word (${text.length.toLocaleString('id-ID')} karakter)`,
        };
      }
    } catch {
      // ignore and fall back
    }
    return { text: '', materialImage: null, detailLabel: 'DOCX kosong' };
  }

  if (kind === 'PPTX') {
    try {
      const slides = await parsePptxBuffer(buffer);
      const blocks = slides.map((s) => {
        const lines = [
          `[Slide ${s.slideNumber}: ${s.title}]`,
          ...s.paragraphs.map((p) => `- ${p}`),
          s.notes?.trim() ? `Catatan presenter: ${s.notes.trim()}` : '',
        ].filter(Boolean);
        return lines.join('\n');
      });
      const text = blocks.join('\n\n').slice(0, 18000).trim();
      return {
        text,
        materialImage: null,
        detailLabel: `${slides.length} slide presentasi (${text.length.toLocaleString('id-ID')} karakter)`,
      };
    } catch {
      return { text: '', materialImage: null, detailLabel: 'PPTX kosong' };
    }
  }

  if (kind === 'IMAGE') {
    const compressed = await compressImageBufferForAi(buffer, mimeType || 'image/png');
    return {
      text: '',
      materialImage: compressed,
      detailLabel: compressed ? 'Gambar materi siap dibaca AI' : 'Gambar tidak terbaca',
    };
  }

  return { text: '', materialImage: null, detailLabel: '' };
}

export async function extractStudyFileContext(
  file: StudyFile,
  uid?: string | null
): Promise<ExtractedStudyContext> {
  const sections: string[] = [];
  let materialImage: { base64: string; mimeType: string } | null = null;
  let detailLabel = '';

  // 1. Check existing real contentText (skipping placeholder stub text)
  if (file.contentText && !isPlaceholderContentText(file.contentText)) {
    sections.push(file.contentText.trim());
  }

  // 2. Check saved workspace material edits (e.g., edited DOCX HTML / PPTX slides / plainText)
  try {
    const edit = await loadMaterialEdit(file.id, uid);
    if (edit) {
      if (edit.kind === 'pptx' && Array.isArray(edit.pptxSlides) && edit.pptxSlides.length > 0) {
        const slideText = edit.pptxSlides
          .map((s) =>
            [
              `[Slide ${s.slideNumber}: ${s.title}]`,
              ...(s.paragraphs || []).map((p) => `- ${p}`),
              s.notes ? `Catatan: ${s.notes}` : '',
            ]
              .filter(Boolean)
              .join('\n')
          )
          .join('\n\n')
          .trim();
        if (slideText) {
          sections.push(slideText);
          detailLabel = `${edit.pptxSlides.length} slide teredit`;
        }
      } else if (edit.kind === 'docx' && edit.docxHtml?.trim()) {
        const plain = extractHtmlPlainText(edit.docxHtml);
        if (plain) {
          sections.push(plain);
          detailLabel = `Dokumen teredit (${plain.length.toLocaleString('id-ID')} karakter)`;
        }
      } else if (edit.plainText?.trim()) {
        sections.push(edit.plainText.trim());
      }
    }
  } catch {
    // ignore workspace read failures
  }

  // 3. Always try loading binary if extracted text is still short/empty, OR for IMAGE files
  const combinedSoFar = sections.join('\n\n').trim();
  const isImageFile = file.fileType.toUpperCase() === 'IMAGE';

  if (combinedSoFar.length < 150 || isImageFile) {
    const bin = await loadStudyFileBinary(file, uid);
    if (bin && bin.buffer.byteLength > 0) {
      const extracted = await extractTextFromBuffer(bin.buffer, file.fileType, bin.mimeType);
      if (extracted.text && !combinedSoFar.includes(extracted.text.slice(0, 80))) {
        sections.unshift(extracted.text);
      }
      if (extracted.materialImage) {
        materialImage = extracted.materialImage;
      }
      if (extracted.detailLabel) {
        detailLabel = extracted.detailLabel;
      }
    }
  }

  // 4. Deduplicate and clamp final material text
  const finalText = sections
    .map((s) => s.trim())
    .filter((s) => s && !isPlaceholderContentText(s))
    .join('\n\n')
    .slice(0, 16000)
    .trim();

  if (!detailLabel && finalText) {
    detailLabel = `${finalText.length.toLocaleString('id-ID')} karakter materi`;
  }

  return {
    text: finalText,
    materialImage,
    detailLabel,
  };
}
