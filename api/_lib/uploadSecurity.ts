import crypto from 'crypto';
import path from 'path';
import { fileTypeFromBuffer } from 'file-type';

export const MAX_UPLOAD_BYTES = 20 * 1024 * 1024; // 20 MB

export type VerifiedStudyFileType = 'PDF' | 'DOCX' | 'PPTX' | 'IMAGE' | 'MD' | 'TXT';

export interface VerifiedUploadResult {
  fileType: VerifiedStudyFileType;
  mimeType: string;
  extension: string;
  storageKey: string;
}

const DISALLOWED_MIME_PREFIXES = [
  'text/html',
  'image/svg',
  'application/javascript',
  'text/javascript',
  'application/x-msdownload',
  'application/x-dosexec',
  'application/x-executable',
  'application/x-elf',
  'application/x-mach-binary',
  'application/x-sh',
];

const DANGEROUS_TEXT_PATTERNS = [
  /<!doctype\s+html/i,
  /<html[\s>]/i,
  /<script[\s>]/i,
  /<svg[\s>]/i,
  /<iframe[\s>]/i,
  /onerror\s*=/i,
  /onload\s*=/i,
];

function containsXmlPathInZip(buffer: Buffer, marker: string): boolean {
  // OpenXML packages (DOCX/PPTX) contain literal central-directory entry names like "word/" or "ppt/"
  return buffer.includes(Buffer.from(marker, 'ascii'));
}

export async function validateUploadedFile(
  buffer: Buffer,
  originalName: string,
  claimedMime?: string
): Promise<VerifiedUploadResult> {
  if (!buffer || buffer.length === 0) {
    throw new Error('File kosong tidak dapat diunggah.');
  }
  if (buffer.length > MAX_UPLOAD_BYTES) {
    throw new Error('Ukuran file melebihi batas maksimal 20 MB.');
  }

  const ext = path.extname(originalName || '').toLowerCase();
  const normalizedClaimed = (claimedMime || '').toLowerCase();

  for (const blocked of DISALLOWED_MIME_PREFIXES) {
    if (normalizedClaimed.startsWith(blocked)) {
      throw new Error('Jenis file HTML, SVG, skrip, atau executable tidak diizinkan.');
    }
  }
  if (['.html', '.htm', '.svg', '.js', '.mjs', '.cjs', '.exe', '.sh', '.bat', '.dll'].includes(ext)) {
    throw new Error('Ekstensi file tersebut tidak diizinkan demi keamanan.');
  }

  const detected = await fileTypeFromBuffer(buffer);
  const randomId = crypto.randomUUID();

  if (detected) {
    const mime = detected.mime.toLowerCase();

    if (mime === 'application/pdf') {
      return {
        fileType: 'PDF',
        mimeType: 'application/pdf',
        extension: 'pdf',
        storageKey: `${randomId}.pdf`,
      };
    }

    if (mime === 'image/png' || mime === 'image/jpeg' || mime === 'image/webp') {
      const safeExt = mime === 'image/png' ? 'png' : mime === 'image/webp' ? 'webp' : 'jpg';
      return {
        fileType: 'IMAGE',
        mimeType: mime,
        extension: safeExt,
        storageKey: `${randomId}.${safeExt}`,
      };
    }

    if (
      mime === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
      (mime === 'application/zip' && ext === '.docx' && containsXmlPathInZip(buffer, 'word/'))
    ) {
      return {
        fileType: 'DOCX',
        mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        extension: 'docx',
        storageKey: `${randomId}.docx`,
      };
    }

    if (
      mime === 'application/vnd.openxmlformats-officedocument.presentationml.presentation' ||
      (mime === 'application/zip' && ext === '.pptx' && containsXmlPathInZip(buffer, 'ppt/'))
    ) {
      return {
        fileType: 'PPTX',
        mimeType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
        extension: 'pptx',
        storageKey: `${randomId}.pptx`,
      };
    }

    if (mime === 'application/x-cfb' && (ext === '.doc' || ext === '.ppt')) {
      return {
        fileType: ext === '.doc' ? 'DOCX' : 'PPTX',
        mimeType: ext === '.doc' ? 'application/msword' : 'application/vnd.ms-powerpoint',
        extension: ext.slice(1),
        storageKey: `${randomId}${ext}`,
      };
    }

    throw new Error(
      'Format isi file tidak didukung. Gunakan PDF, DOCX, PPTX, PNG, JPG, WebP, MD, atau TXT.'
    );
  }

  // Plain-text / Markdown fallback: must strictly be valid text without binary null bytes or HTML/SVG/script markers
  if (ext !== '.md' && ext !== '.markdown' && ext !== '.txt') {
    throw new Error('Konten biner file tidak cocok dengan format yang diizinkan.');
  }

  const sample = buffer.subarray(0, Math.min(buffer.length, 64 * 1024));
  if (sample.includes(0)) {
    throw new Error('File teks tidak boleh mengandung data biner.');
  }

  const textSample = sample.toString('utf8');
  for (const pat of DANGEROUS_TEXT_PATTERNS) {
    if (pat.test(textSample)) {
      throw new Error('File teks terdeteksi mengandung markup HTML/SVG atau skrip yang dilarang.');
    }
  }

  const isMd = ext === '.md' || ext === '.markdown';
  return {
    fileType: isMd ? 'MD' : 'TXT',
    mimeType: isMd ? 'text/markdown; charset=utf-8' : 'text/plain; charset=utf-8',
    extension: isMd ? 'md' : 'txt',
    storageKey: `${randomId}.${isMd ? 'md' : 'txt'}`,
  };
}
