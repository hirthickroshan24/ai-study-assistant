/**
 * Text extraction for .docx and .pptx files (ZIP packages of XML parts).
 * Only the parts that hold text are ever decompressed, with hard size limits.
 */
import path from 'node:path';
import { DOMParser } from '@xmldom/xmldom';
import { unzipSync } from 'fflate';
import { InputError, cleanTitle, normalizeNoteText, validateNoteContent } from './noteText.js';

export const MAX_OFFICE_UPLOAD_BYTES = 10 * 1024 * 1024;
export const MAX_ZIP_ENTRIES = 5000;
export const MAX_PART_BYTES = 10 * 1024 * 1024; // one XML part, uncompressed
export const MAX_PARTS_TOTAL_BYTES = 30 * 1024 * 1024; // all XML parts read, uncompressed
export const MAX_SLIDES = 500;

const ZIP_SIGNATURE = Buffer.from([0x50, 0x4b, 0x03, 0x04]);
const OLE_SIGNATURE = Buffer.from([0xd0, 0xcf, 0x11, 0xe0]); // legacy .doc/.ppt, or encrypted
const GENERIC_MIME_TYPES = ['application/octet-stream', 'application/zip', 'application/x-zip-compressed'];
const CONTENT_TYPES_PART = '[Content_Types].xml';

const ns = (transitional, strict) => [
  `http://schemas.openxmlformats.org/${transitional}`,
  `http://purl.oclc.org/ooxml/${strict}`,
];
const WORD_NS = ns('wordprocessingml/2006/main', 'wordprocessingml/main');
const DRAWING_NS = ns('drawingml/2006/main', 'drawingml/main');
const SLIDE_NS = ns('presentationml/2006/main', 'presentationml/main');
const REL_ID_NS = ns('officeDocument/2006/relationships', 'officeDocument/relationships');

const FORMATS = {
  '.docx': {
    label: 'Word document',
    mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    mainType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml',
    extract: extractDocx,
  },
  '.pptx': {
    label: 'PowerPoint presentation',
    mime: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    mainType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml',
    extract: extractPptx,
  },
};

const damaged = (label) => new InputError(`This ${label} is corrupted or not a valid file`, 400);

/** Decompresses only the named parts. Sizes are checked before anything is inflated. */
function readParts(buffer, names) {
  const wanted = new Set(names);
  let entries = 0;
  let total = 0;
  const files = unzipSync(buffer, {
    filter(file) {
      entries += 1;
      if (entries > MAX_ZIP_ENTRIES) throw new InputError('File contains too many internal parts', 413);
      if (!wanted.has(file.name)) return false;
      // fflate never writes past originalSize; stored entries are copied at their stored size.
      const size = Math.max(file.originalSize, file.size);
      total += size;
      if (size > MAX_PART_BYTES || total > MAX_PARTS_TOTAL_BYTES) {
        throw new InputError('File is too large once decompressed', 413);
      }
      return true;
    },
  });
  return new Map(Object.entries(files));
}

function parseXml(bytes) {
  if (!bytes) throw new Error('Missing XML part');
  const encoding = bytes[0] === 0xff && bytes[1] === 0xfe ? 'utf-16le' : 'utf-8';
  const text = new TextDecoder(encoding, { fatal: true }).decode(bytes);
  // Office files never declare a DTD; refusing it rules out entity attacks.
  if (text.includes('<!DOCTYPE')) throw new Error('DTD not allowed');
  const parser = new DOMParser({
    onError: (level, message) => {
      throw new Error(`${level}: ${message}`);
    },
  });
  const root = parser.parseFromString(text, 'text/xml').documentElement;
  if (!root) throw new Error('Empty XML part');
  return root;
}

const childElements = (node) => Array.from(node.childNodes ?? []).filter((n) => n.nodeType === 1);

/**
 * Walks Word or DrawingML markup in document order and returns one string per
 * paragraph. Table rows become one line with cells separated by " | ".
 */
function extractParagraphs(root, namespaces) {
  const paragraphs = [];

  function walk(node, current) {
    const local = node.localName;
    // Fallback repeats the preferred content (e.g. text boxes).
    if (local === 'Fallback') return;

    if (namespaces.includes(node.namespaceURI)) {
      // Properties hold formatting (including tab stops); del/moveFrom is removed text.
      if (['pPr', 'rPr', 'del', 'moveFrom'].includes(local)) return;
      // Auto-generated slide numbers and dates are not study content.
      if (local === 'fld' && /^(slidenum|datetime)/.test(node.getAttribute('type') ?? '')) return;
      if (local === 't') return void current?.push(node.textContent);
      if (local === 'tab') return void current?.push('\t');
      if (local === 'br' || local === 'cr') return void current?.push('\n');
      if (local === 'noBreakHyphen') return void current?.push('-');

      if (local === 'p') {
        const slot = paragraphs.push('') - 1;
        const text = [];
        childElements(node).forEach((child) => walk(child, text));
        // Leading spaces are kept: they are the indentation of code.
        const line = text.join('').trimEnd();
        paragraphs[slot] = line.trim() ? line : '';
        return;
      }

      if (local === 'tr') {
        const start = paragraphs.length;
        const cells = childElements(node).map((cell) => {
          const from = paragraphs.length;
          walk(cell, current);
          return paragraphs.slice(from).filter(Boolean).join(' ');
        });
        paragraphs.length = start;
        paragraphs.push(cells.filter(Boolean).join(' | '));
        return;
      }
    }

    childElements(node).forEach((child) => walk(child, current));
  }

  walk(root, null);
  return paragraphs.filter(Boolean);
}

function extractDocx(buffer, mainPart) {
  const parts = readParts(buffer, [mainPart]);
  return extractParagraphs(parseXml(parts.get(mainPart)), WORD_NS).join('\n\n');
}

/** Returns slide part names in the order the presentation shows them. */
function slideOrder(presentation, relationships, mainPart) {
  const targets = new Map(
    childElements(relationships).map((rel) => [rel.getAttribute('Id'), rel.getAttribute('Target')])
  );
  const ids = SLIDE_NS.flatMap((uri) => Array.from(presentation.getElementsByTagNameNS(uri, 'sldId')));
  if (ids.length > MAX_SLIDES) throw new InputError(`Presentations can have at most ${MAX_SLIDES} slides`, 413);

  const slides = ids.map((node) => {
    const relId = REL_ID_NS.map((uri) => node.getAttributeNS(uri, 'id')).find(Boolean);
    const target = targets.get(relId);
    if (!target) throw new Error('Slide reference is broken');
    return target.startsWith('/')
      ? target.slice(1)
      : path.posix.join(path.posix.dirname(mainPart), target);
  });
  if (new Set(slides).size !== slides.length) throw new Error('Slide listed twice');
  return slides;
}

function extractPptx(buffer, mainPart, info) {
  const relsPart = path.posix.join(
    path.posix.dirname(mainPart),
    '_rels',
    `${path.posix.basename(mainPart)}.rels`
  );
  const index = readParts(buffer, [mainPart, relsPart]);
  const slides = slideOrder(parseXml(index.get(mainPart)), parseXml(index.get(relsPart)), mainPart);
  const parts = readParts(buffer, slides);
  info.pages = slides.length;

  return slides
    .map((name, i) => {
      const lines = extractParagraphs(parseXml(parts.get(name)), DRAWING_NS);
      // Slides without text are left out, but the others keep their real numbers.
      return lines.length ? `Slide ${i + 1}\n${lines.join('\n')}` : '';
    })
    .filter(Boolean)
    .join('\n\n');
}

/** Finds the main part and confirms the package really is the claimed format. */
function findMainPart(buffer, format) {
  const types = parseXml(readParts(buffer, [CONTENT_TYPES_PART]).get(CONTENT_TYPES_PART));
  const main = childElements(types).find((node) => node.getAttribute('ContentType') === format.mainType);
  if (!main) throw new InputError(`This file is not a valid ${format.label}`, 415);
  return main.getAttribute('PartName').replace(/^\//, '');
}

/** Turns an uploaded .docx or .pptx (a multer file object) into note fields. */
export function notePayloadFromOffice(file) {
  const fileName = path.basename(file?.originalname || 'upload');
  const extension = path.extname(fileName).toLowerCase();
  const format = FORMATS[extension];
  if (!format) throw new InputError('Only .docx and .pptx files are accepted by this handler', 415);

  const mime = String(file.mimetype ?? '').toLowerCase().trim();
  if (mime && mime !== format.mime && !GENERIC_MIME_TYPES.includes(mime)) {
    throw new InputError(`Invalid MIME type for a ${extension} upload`, 415);
  }

  const buffer = file.buffer;
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) throw new InputError('File is empty', 400);
  if (buffer.length > MAX_OFFICE_UPLOAD_BYTES) {
    throw new InputError(`File must be ${MAX_OFFICE_UPLOAD_BYTES / (1024 * 1024)} MB or smaller`, 413);
  }
  if (buffer.subarray(0, 4).equals(OLE_SIGNATURE)) {
    throw new InputError(
      'This file is password-protected or uses the old .doc/.ppt format. Save an unprotected .docx or .pptx and try again.',
      415
    );
  }
  if (!buffer.subarray(0, 4).equals(ZIP_SIGNATURE)) {
    throw new InputError(`File does not have a valid ${extension} signature`, 415);
  }

  let text;
  const info = {};
  try {
    text = format.extract(buffer, findMainPart(buffer, format), info);
  } catch (err) {
    if (err instanceof InputError) throw err;
    throw damaged(format.label);
  }

  const normalized = normalizeNoteText(text);
  if (!normalized) {
    throw new InputError(`No extractable text found in this ${format.label}. Text inside images is not read.`, 422);
  }
  const content = validateNoteContent(normalized);
  const title = cleanTitle(fileName.slice(0, -extension.length)) || `Uploaded ${format.label}`;
  return { title, content, source: 'upload', fileName, sourcePages: info.pages ?? null };
}
