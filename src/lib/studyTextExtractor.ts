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
  mimeType = 'image/png',
  lang: 'id' | 'en' = 'id'
): Promise<{ text: string; materialImage: { base64: string; mimeType: string } | null; detailLabel: string }> {
  const kind = fileType.toUpperCase();
  const locale = lang === 'en' ? 'en-US' : 'id-ID';

  if (kind === 'MD' || kind === 'TXT' || kind === 'CSV' || kind === 'JSON') {
    const decoded = new TextDecoder('utf-8').decode(buffer).slice(0, 45000).trim();
    return {
      text: decoded,
      materialImage: null,
      detailLabel: decoded
        ? lang === 'en'
          ? `${decoded.length.toLocaleString(locale)} text characters`
          : `${decoded.length} karakter teks`
        : lang === 'en'
          ? 'Empty text'
          : 'Teks kosong',
    };
  }

  if (kind === 'PDF') {
    try {
      const pdfDoc = await loadPdfDocument(buffer);
      const numPages = pdfDoc.numPages || 0;
      const text = await extractPdfTextSummary(pdfDoc, 45, 26000);
      let materialImage: { base64: string; mimeType: string } | null = null;
      if (text.trim().length < 80) {
        materialImage = await renderPdfFirstPageSnapshot(pdfDoc, 1);
      }
      return {
        text,
        materialImage,
        detailLabel: text
          ? lang === 'en'
            ? `${numPages} PDF pages (${text.length.toLocaleString(locale)} characters)`
            : `${numPages} halaman PDF (${text.length.toLocaleString(locale)} karakter)`
          : materialImage
            ? lang === 'en'
              ? `${numPages} PDF pages (page 1 visual mode)`
              : `${numPages} halaman PDF (mode visual halaman 1)`
            : lang === 'en'
              ? 'Empty PDF'
              : 'PDF kosong',
      };
    } catch {
      return {
        text: '',
        materialImage: null,
        detailLabel: lang === 'en' ? 'Failed to parse PDF' : 'Gagal membaca PDF',
      };
    }
  }

  if (kind === 'DOCX') {
    try {
      const rawRes = await mammoth.extractRawText({ arrayBuffer: buffer.slice(0) });
      const text = (rawRes.value || '').replace(/\n{3,}/g, '\n\n').trim().slice(0, 26000);
      if (text) {
        return {
          text,
          materialImage: null,
          detailLabel:
            lang === 'en'
              ? `Word Document (${text.length.toLocaleString(locale)} characters)`
              : `Dokumen Word (${text.length.toLocaleString(locale)} karakter)`,
        };
      }
    } catch {
      // ignore and fall back
    }
    return {
      text: '',
      materialImage: null,
      detailLabel: lang === 'en' ? 'Empty DOCX' : 'DOCX kosong',
    };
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
      const text = blocks.join('\n\n').slice(0, 26000).trim();
      return {
        text,
        materialImage: null,
        detailLabel:
          lang === 'en'
            ? `${slides.length} presentation slides (${text.length.toLocaleString(locale)} characters)`
            : `${slides.length} slide presentasi (${text.length.toLocaleString(locale)} karakter)`,
      };
    } catch {
      return {
        text: '',
        materialImage: null,
        detailLabel: lang === 'en' ? 'Empty PPTX' : 'PPTX kosong',
      };
    }
  }

  if (kind === 'IMAGE') {
    const compressed = await compressImageBufferForAi(buffer, mimeType || 'image/png');
    return {
      text: '',
      materialImage: compressed,
      detailLabel: compressed
        ? lang === 'en'
          ? 'Material image ready for AI'
          : 'Gambar materi siap dibaca AI'
        : lang === 'en'
          ? 'Unreadable image'
          : 'Gambar tidak terbaca',
    };
  }

  return { text: '', materialImage: null, detailLabel: '' };
}

export async function extractStudyFileContext(
  file: StudyFile,
  uid?: string | null,
  lang: 'id' | 'en' = 'id'
): Promise<ExtractedStudyContext> {
  const sections: string[] = [];
  let materialImage: { base64: string; mimeType: string } | null = null;
  let detailLabel = '';
  const locale = lang === 'en' ? 'en-US' : 'id-ID';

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
          detailLabel =
            lang === 'en'
              ? `${edit.pptxSlides.length} edited slides`
              : `${edit.pptxSlides.length} slide teredit`;
        }
      } else if (edit.kind === 'docx' && edit.docxHtml?.trim()) {
        const plain = extractHtmlPlainText(edit.docxHtml);
        if (plain) {
          sections.push(plain);
          detailLabel =
            lang === 'en'
              ? `Edited document (${plain.length.toLocaleString(locale)} characters)`
              : `Dokumen teredit (${plain.length.toLocaleString(locale)} karakter)`;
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
      const extracted = await extractTextFromBuffer(bin.buffer, file.fileType, bin.mimeType, lang);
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
    .slice(0, 26000)
    .trim();

  if (!detailLabel && finalText) {
    detailLabel =
      lang === 'en'
        ? `${finalText.length.toLocaleString(locale)} study characters`
        : `${finalText.length.toLocaleString(locale)} karakter materi`;
  }

  return {
    text: finalText,
    materialImage,
    detailLabel,
  };
}
