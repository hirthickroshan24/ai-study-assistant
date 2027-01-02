import path from 'node:path';
import { extractText, getDocumentProxy } from 'unpdf';

export const MAX_NOTE_CHARS = 100_000; // Keeps each note well under MongoDB's 16 MB document limit.
export const MAX_UPLOAD_BYTES = 1024 * 1024; // 1 MB limit for .txt and .md uploads.
export const MAX_PDF_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB limit for .pdf uploads.
export const ALLOWED_UPLOAD_EXTENSIONS = ['.txt', '.md'];
export const ALLOWED_PDF_MIME_TYPES = ['application/pdf', 'application/octet-stream'];
const PDF_SIGNATURE = '%PDF-';
const MAX_TITLE_CHARS = 120;

/** An error caused by bad user input. Routes turn it into a 400 or 415 response. */
export class InputError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.name = 'InputError';
    this.status = status;
  }
}

/** Normalises line endings and trims surrounding whitespace. */
export function normalizeNoteText(raw) {
  return String(raw).replace(/\r\n?/g, '\n').trim();
}

export function cleanTitle(title) {
  return typeof title === 'string' ? title.trim().slice(0, MAX_TITLE_CHARS) : '';
}

export function validateNoteContent(content) {
  if (!content) throw new InputError('Note content cannot be empty');
  if (content.length > MAX_NOTE_CHARS) {
    throw new InputError(`Note content must be ${MAX_NOTE_CHARS} characters or fewer`);
  }
  return content;
}

/** Validates pasted text from a JSON body: { title?, content }. */
export function notePayloadFromPaste(body = {}) {
  const content = validateNoteContent(normalizeNoteText(typeof body.content === 'string' ? body.content : ''));
  const title = cleanTitle(body.title) || 'Pasted note';
  return { title, content, source: 'paste', fileName: null };
}

/** Turns an uploaded .txt or .md file (a multer file object) into note fields. */
export function notePayloadFromUpload(file) {
  const fileName = path.basename(file.originalname || 'upload');
  const extension = path.extname(fileName).toLowerCase();
  if (!ALLOWED_UPLOAD_EXTENSIONS.includes(extension)) {
    throw new InputError(`Only ${ALLOWED_UPLOAD_EXTENSIONS.join(' and ')} files are supported`, 415);
  }
  const buffer = file.buffer;
  if (buffer.length > MAX_UPLOAD_BYTES) {
    throw new InputError(`File must be ${MAX_UPLOAD_BYTES / 1024} KB or smaller`, 413);
  }
  // A NUL byte means binary data, so the file isn't plain text.
  if (buffer.includes(0)) throw new InputError('File does not look like plain text', 415);

  let text;
  try {
    // fatal: true rejects invalid UTF-8. The BOM is stripped by default.
    text = new TextDecoder('utf-8', { fatal: true }).decode(buffer);
  } catch {
    throw new InputError('File is not valid UTF-8 text', 415);
  }

  const content = validateNoteContent(normalizeNoteText(text));
  const baseName = fileName.slice(0, fileName.length - extension.length);
  const title = cleanTitle(baseName) || 'Uploaded note';
  return { title, content, source: 'upload', fileName };
}

/**
 * Extracts readable text from a PDF buffer using unpdf (native ESM, no native deps).
 */
export async function extractPdfText(buffer, info = {}) {
  let pdf;
  try {
    pdf = await getDocumentProxy(new Uint8Array(buffer));
    // Page by page keeps line breaks (important for code) and page numbers.
    const result = await extractText(pdf, { mergePages: false });
    const pages = Array.isArray(result?.text) ? result.text : [result?.text ?? ''];
    info.pages = pages.length; // includes pages with no readable text
    return pages
      .map((text, i) => (text.trim() ? `Page ${i + 1}\n${text.trim()}` : ''))
      .filter(Boolean)
      .join('\n\n');
  } catch {
    throw new InputError('Could not read the PDF file. It may be corrupted or encrypted.', 400);
  } finally {
    if (pdf && typeof pdf.destroy === 'function') {
      await pdf.destroy().catch(() => {});
    }
  }
}

/**
 * Validates and extracts text from an uploaded PDF file (multer file object).
 */
export async function notePayloadFromPdf(file, { extractor = extractPdfText } = {}) {
  const fileName = path.basename(file?.originalname || 'upload.pdf');
  const extension = path.extname(fileName).toLowerCase();
  if (extension !== '.pdf') {
    throw new InputError('Only .pdf files are accepted by this handler', 415);
  }

  const mime = typeof file?.mimetype === 'string' ? file.mimetype.toLowerCase().trim() : '';
  if (mime && !ALLOWED_PDF_MIME_TYPES.includes(mime)) {
    throw new InputError('Invalid MIME type for PDF upload', 415);
  }

  const buffer = file?.buffer;
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw new InputError('PDF file is empty', 400);
  }

  if (buffer.length > MAX_PDF_UPLOAD_BYTES) {
    throw new InputError(`PDF file must be ${MAX_PDF_UPLOAD_BYTES / (1024 * 1024)} MB or smaller`, 413);
  }

  // Verify the PDF magic header bytes ("%PDF-").
  if (buffer.subarray(0, PDF_SIGNATURE.length).toString('ascii') !== PDF_SIGNATURE) {
    throw new InputError('File does not have a valid PDF signature', 415);
  }

  const info = {};
  const rawText = await extractor(buffer, info);
  const normalized = normalizeNoteText(rawText);
  if (!normalized) {
    throw new InputError(
      'No extractable text found in this PDF. Scanned or image-only PDFs are not supported yet.',
      422
    );
  }

  const content = validateNoteContent(normalized);
  const baseName = fileName.slice(0, fileName.length - extension.length);
  const title = cleanTitle(baseName) || 'Uploaded PDF note';
  return { title, content, source: 'upload', fileName, sourcePages: info.pages ?? null };
}
