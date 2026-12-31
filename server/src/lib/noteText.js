import path from 'node:path';

export const MAX_NOTE_CHARS = 100_000; // Keeps each note well under MongoDB's 16 MB document limit.
export const MAX_UPLOAD_BYTES = 1024 * 1024; // 1 MB upload limit.
export const ALLOWED_UPLOAD_EXTENSIONS = ['.txt', '.md'];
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

function cleanTitle(title) {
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
