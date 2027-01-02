import { test, before, after, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { createApp } from '../src/app.js';
import { signToken } from '../src/middleware/auth.js';
import { User } from '../src/models/User.js';
import { Deck } from '../src/models/Deck.js';
import { Note } from '../src/models/Note.js';
import {
  InputError,
  MAX_PDF_UPLOAD_BYTES,
  MAX_UPLOAD_BYTES,
  notePayloadFromPdf,
  notePayloadFromUpload,
} from '../src/lib/noteText.js';

Note.countDocuments = async () => 0;

process.env.JWT_SECRET ??= 'test-secret';

/** Builds a tiny valid single-page PDF containing readable ASCII text. */
function buildMinimalPdf(text) {
  const escaped = text.replace(/([()\\])/g, '\\$1');
  const stream = `BT /F1 12 Tf 50 700 Td (${escaped}) Tj ET`;
  const objects = [
    '1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n',
    '2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj\n',
    '3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >> endobj\n',
    `4 0 obj << /Length ${Buffer.byteLength(stream, 'ascii')} >> stream\n${stream}\nendstream endobj\n`,
    '5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj\n',
  ];

  let pdf = '%PDF-1.4\n';
  const offsets = [0];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(pdf, 'ascii'));
    pdf += obj;
  }
  const xrefStart = Buffer.byteLength(pdf, 'ascii');
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += '0000000000 65535 f \n';
  for (let i = 1; i <= objects.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer << /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;
  return Buffer.from(pdf, 'ascii');
}

let server;
let base;
let token;
const userId = new mongoose.Types.ObjectId();
const deckId = new mongoose.Types.ObjectId();
const otherDeckId = new mongoose.Types.ObjectId();
const mockUser = { _id: userId, id: userId.toString(), name: 'PDF Tester', email: 'pdf@example.com' };

const originals = {
  userFindById: User.findById,
  deckExists: Deck.exists,
  noteCreate: Note.create,
};

before(async () => {
  token = signToken(userId.toString());
  server = createApp().listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
});

afterEach(() => {
  User.findById = originals.userFindById;
  Deck.exists = originals.deckExists;
  Note.create = originals.noteCreate;
});

after(() => new Promise((r) => server.close(r)));

test('notePayloadFromPdf extracts readable text from a valid PDF', async () => {
  const buffer = buildMinimalPdf('Mitochondria produce ATP energy.');
  const payload = await notePayloadFromPdf({
    originalname: 'Biology Lecture.pdf',
    mimetype: 'application/pdf',
    buffer,
  });

  assert.equal(payload.title, 'Biology Lecture');
  assert.equal(payload.source, 'upload');
  assert.equal(payload.fileName, 'Biology Lecture.pdf');
  assert.match(payload.content, /Mitochondria produce ATP energy/i);
});

test('notePayloadFromPdf rejects invalid extension and invalid MIME type', async () => {
  const buffer = buildMinimalPdf('Hello');
  await assert.rejects(
    () => notePayloadFromPdf({ originalname: 'notes.txt', mimetype: 'application/pdf', buffer }),
    (err) => err instanceof InputError && err.status === 415
  );
  await assert.rejects(
    () => notePayloadFromPdf({ originalname: 'notes.pdf', mimetype: 'image/png', buffer }),
    (err) => err instanceof InputError && err.status === 415
  );
});

test('notePayloadFromPdf rejects incorrect PDF signature', async () => {
  await assert.rejects(
    () =>
      notePayloadFromPdf({
        originalname: 'fake.pdf',
        mimetype: 'application/pdf',
        buffer: Buffer.from('not really a pdf file', 'utf8'),
      }),
    (err) => err instanceof InputError && err.status === 415 && /signature/i.test(err.message)
  );
});

test('notePayloadFromPdf rejects empty PDF buffer', async () => {
  await assert.rejects(
    () =>
      notePayloadFromPdf({
        originalname: 'empty.pdf',
        mimetype: 'application/pdf',
        buffer: Buffer.alloc(0),
      }),
    (err) => err instanceof InputError && err.status === 400
  );
});

test('notePayloadFromPdf rejects oversized PDF (> 10 MB)', async () => {
  const oversized = Buffer.alloc(MAX_PDF_UPLOAD_BYTES + 1, 0x20);
  oversized.write('%PDF-1.4\n', 0, 'ascii');
  await assert.rejects(
    () =>
      notePayloadFromPdf({
        originalname: 'huge.pdf',
        mimetype: 'application/pdf',
        buffer: oversized,
      }),
    (err) => err instanceof InputError && err.status === 413
  );
});

test('notePayloadFromPdf handles corrupted PDF safely', async () => {
  await assert.rejects(
    () =>
      notePayloadFromPdf({
        originalname: 'broken.pdf',
        mimetype: 'application/pdf',
        buffer: Buffer.from('%PDF-1.4\nthis is corrupted garbage %%EOF', 'ascii'),
      }),
    (err) => err instanceof InputError && err.status === 400
  );
});

test('notePayloadFromPdf rejects scanned/empty PDF with no extractable text (422)', async () => {
  await assert.rejects(
    () =>
      notePayloadFromPdf(
        {
          originalname: 'scan.pdf',
          mimetype: 'application/pdf',
          buffer: Buffer.from('%PDF-1.4\n', 'ascii'),
        },
        { extractor: async () => '   \n\t  ' }
      ),
    (err) => err instanceof InputError && err.status === 422
  );
});

test('existing TXT/MD 1 MB upload limit is still preserved', () => {
  assert.throws(
    () =>
      notePayloadFromUpload({
        originalname: 'big.txt',
        buffer: Buffer.alloc(MAX_UPLOAD_BYTES + 1, 'a'),
      }),
    (err) => err instanceof InputError && err.status === 413
  );
});

test('POST /api/decks/:id/notes supports PDF upload and enforces auth and ownership', async () => {
  User.findById = async () => mockUser;
  Deck.exists = async (filter) =>
    String(filter._id) === deckId.toString() && String(filter.owner) === userId.toString();
  Note.create = async (data) => new Note(data);

  // Unauthenticated rejected
  const unauthForm = new FormData();
  unauthForm.append(
    'file',
    new Blob([buildMinimalPdf('Secret')], { type: 'application/pdf' }),
    'secret.pdf'
  );
  const unauthRes = await fetch(`${base}/api/decks/${deckId}/notes`, {
    method: 'POST',
    body: unauthForm,
  });
  assert.equal(unauthRes.status, 401);

  // Another user's deck rejected with 404
  const otherForm = new FormData();
  otherForm.append(
    'file',
    new Blob([buildMinimalPdf('Hello')], { type: 'application/pdf' }),
    'hello.pdf'
  );
  const otherRes = await fetch(`${base}/api/decks/${otherDeckId}/notes`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: otherForm,
  });
  assert.equal(otherRes.status, 404);

  // Valid PDF upload succeeds
  const validForm = new FormData();
  validForm.append(
    'file',
    new Blob([buildMinimalPdf('Valid PDF note text')], { type: 'application/pdf' }),
    'chapter1.pdf'
  );
  const okRes = await fetch(`${base}/api/decks/${deckId}/notes`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: validForm,
  });
  assert.equal(okRes.status, 201);
  const { note } = await okRes.json();
  assert.equal(note.source, 'upload');
  assert.equal(note.fileName, 'chapter1.pdf');
  assert.match(note.content, /Valid PDF note text/i);
});
