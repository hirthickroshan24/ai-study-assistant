import { test, before, after, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import mongoose from 'mongoose';
import { strToU8, zipSync } from 'fflate';
import { createApp } from '../src/app.js';
import { signToken } from '../src/middleware/auth.js';
import { MAX_NOTE_CHARS } from '../src/lib/noteText.js';
import {
  MAX_OFFICE_UPLOAD_BYTES,
  MAX_PART_BYTES,
  MAX_SLIDES,
  MAX_ZIP_ENTRIES,
  notePayloadFromOffice,
} from '../src/lib/officeText.js';
import { User } from '../src/models/User.js';
import { Deck } from '../src/models/Deck.js';
import { Note } from '../src/models/Note.js';
import { StudyActivity } from '../src/models/StudyActivity.js';
import { resetGeminiClientFactory, setGeminiClientFactory } from '../src/services/gemini.js';
import { AiUsage } from '../src/models/AiUsage.js';

// Usage limits have their own tests in usageLimits.test.js.
AiUsage.updateOne = async () => ({ modifiedCount: 1 });
process.env.AI_REQUESTS_PER_MINUTE = '1000';
Note.countDocuments = async () => 0;

process.env.JWT_SECRET ??= 'test-secret';
process.env.GEMINI_API_KEY ??= 'test-gemini-key';

const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const PPTX_MIME = 'application/vnd.openxmlformats-officedocument.presentationml.presentation';
const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const A = 'http://schemas.openxmlformats.org/drawingml/2006/main';
const P = 'http://schemas.openxmlformats.org/presentationml/2006/main';
const R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';

const fixture = (name) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url));
const zip = (parts) =>
  Buffer.from(zipSync(Object.fromEntries(Object.entries(parts).map(([k, v]) => [k, strToU8(v)]))));
const contentTypes = (part, type) =>
  `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Override PartName="/${part}" ContentType="${type}.main+xml"/></Types>`;

const paragraph = (text) => `<w:p><w:r><w:t>${text}</w:t></w:r></w:p>`;
const docxParts = (body) => ({
  '[Content_Types].xml': contentTypes('word/document.xml', DOCX_MIME),
  'word/document.xml': `<w:document xmlns:w="${W}"><w:body>${body}</w:body></w:document>`,
});
const docx = (body) => zip(docxParts(body));

/** slides[i] is the text of file slide{i+1}.xml; order lists file numbers as shown. */
function pptxParts(slides, order = slides.map((_, i) => i + 1)) {
  const parts = {
    '[Content_Types].xml': contentTypes('ppt/presentation.xml', PPTX_MIME),
    'ppt/presentation.xml': `<p:presentation xmlns:p="${P}" xmlns:r="${R}"><p:sldIdLst>${order
      .map((n, i) => `<p:sldId id="${256 + i}" r:id="rId${n}"/>`)
      .join('')}</p:sldIdLst></p:presentation>`,
    'ppt/_rels/presentation.xml.rels': `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${slides
      .map((_, i) => `<Relationship Id="rId${i + 1}" Target="slides/slide${i + 1}.xml"/>`)
      .join('')}</Relationships>`,
  };
  slides.forEach((text, i) => {
    parts[`ppt/slides/slide${i + 1}.xml`] = `<p:sld xmlns:p="${P}" xmlns:a="${A}"><p:cSld><p:spTree>${
      text ? `<p:sp><p:txBody><a:p><a:r><a:t>${text}</a:t></a:r></a:p></p:txBody></p:sp>` : ''
    }</p:spTree></p:cSld></p:sld>`;
  });
  return parts;
}
const pptx = (slides, order) => zip(pptxParts(slides, order));

const upload = (originalname, buffer, mimetype = '') => notePayloadFromOffice({ originalname, buffer, mimetype });
const rejects = (fn, status, message) =>
  assert.throws(fn, (err) => err.name === 'InputError' && err.status === status && (!message || message.test(err.message)));

test('DOCX: extracts a real Word file with paragraphs, line breaks and tables', () => {
  const note = upload('Cell Biology.docx', fixture('sample.docx'), DOCX_MIME);
  assert.equal(note.title, 'Cell Biology');
  assert.equal(note.source, 'upload');
  assert.match(note.content, /Mitochondria make ATP\.\n\nFirst line\nSecond line/);
  assert.match(note.content, /Nucleus \| Stores DNA/);
  assert.doesNotMatch(note.content, /<|w:/);
});

test('DOCX: skips removed text, fallback duplicates and tab-stop settings', () => {
  const body =
    '<w:p><w:pPr><w:tabs><w:tab/></w:tabs></w:pPr><w:r><w:t>kept</w:t></w:r><w:del><w:r><w:t>removed</w:t></w:r></w:del></w:p>' +
    `<mc:AlternateContent xmlns:mc="x"><mc:Choice>${paragraph('box')}</mc:Choice><mc:Fallback>${paragraph('box')}</mc:Fallback></mc:AlternateContent>`;
  assert.equal(upload('a.docx', docx(body)).content, 'kept\n\nbox');
});

test('DOCX: rejects empty, corrupted and wrong-type files', () => {
  rejects(() => upload('a.docx', docx('<w:p/>')), 422, /No extractable text/);
  rejects(() => upload('a.docx', Buffer.alloc(0)), 400);
  rejects(() => upload('a.docx', fixture('sample.docx').subarray(0, 900)), 400, /corrupted/);
  rejects(() => upload('a.docx', docx('<w:p><w:r>')), 400, /corrupted/);
  rejects(() => upload('a.docx', Buffer.from('just some text')), 415, /signature/);
  rejects(() => upload('a.docx', Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0])), 415, /old \.doc/);
  rejects(() => upload('a.docx', fixture('sample.pptx')), 415, /not a valid Word/);
  rejects(() => upload('a.docx', zip({ 'hello.txt': 'hi' })), 400);
  rejects(() => upload('a.docx', fixture('sample.docx'), 'image/png'), 415, /MIME/);
  rejects(() => upload('a.doc', fixture('sample.docx')), 415);
});

test('PPTX: extracts a real PowerPoint file in display order with slide numbers', () => {
  const { content } = upload('Deck.pptx', fixture('sample.pptx'), PPTX_MIME);
  const headings = content.match(/^Slide \d+$/gm);
  assert.deepEqual(headings, ['Slide 1', 'Slide 2', 'Slide 3', 'Slide 5']); // slide 4 is blank
  assert.match(content, /Slide 1\nSummary\nReview the organelles\n\nSlide 2\nIntro/);
  assert.match(content, /Term \| Meaning/);
});

test('PPTX: order comes from the presentation, not from file names', () => {
  assert.equal(
    upload('a.pptx', pptx(['alpha', 'beta', 'gamma'], [3, 1, 2])).content,
    'Slide 1\ngamma\n\nSlide 2\nalpha\n\nSlide 3\nbeta'
  );
});

test('PPTX: rejects empty, corrupted and wrong-type files', () => {
  rejects(() => upload('a.pptx', pptx(['', ''])), 422, /No extractable text/);
  rejects(() => upload('a.pptx', pptx([])), 422);
  rejects(() => upload('a.pptx', fixture('sample.pptx').subarray(0, 900)), 400, /corrupted/);
  const missing = pptxParts(['one', 'two']);
  delete missing['ppt/slides/slide2.xml'];
  rejects(() => upload('a.pptx', zip(missing)), 400);
  rejects(() => upload('a.pptx', pptx(['one'], [1, 1])), 400);
  rejects(() => upload('a.pptx', fixture('sample.docx')), 415, /not a valid PowerPoint/);
  rejects(() => upload('a.pptx', Buffer.from('plain')), 415);
  rejects(() => upload('a.pptx', fixture('sample.pptx'), 'text/plain'), 415);
  rejects(() => upload('a.ppt', fixture('sample.pptx')), 415);
});

test('size limits: upload, decompressed parts, entry count, slides and extracted text', () => {
  rejects(() => upload('a.docx', Buffer.alloc(MAX_OFFICE_UPLOAD_BYTES + 1)), 413);
  rejects(() => upload('a.docx', docx(paragraph('a'.repeat(MAX_PART_BYTES)))), 413, /decompressed/);
  rejects(() => upload('a.docx', docx(paragraph('a'.repeat(MAX_NOTE_CHARS + 1)))), 400, /characters or fewer/);
  rejects(() => upload('a.pptx', pptx(Array(MAX_SLIDES + 1).fill('x'))), 413, /slides/);
  const many = Object.fromEntries(Array.from({ length: MAX_ZIP_ENTRIES }, (_, i) => [`m/${i}`, '']));
  rejects(() => upload('a.docx', zip({ ...docxParts(paragraph('x')), ...many })), 413, /internal parts/);
});

test('XML with a DTD is refused', () => {
  const parts = docxParts(paragraph('x'));
  parts['word/document.xml'] = `<!DOCTYPE d [<!ENTITY a "boom">]>${parts['word/document.xml']}`;
  rejects(() => upload('a.docx', zip(parts)), 400);
});

// --- Route: upload, persist, then use the note with the AI features ---

const userId = new mongoose.Types.ObjectId();
const deckId = new mongoose.Types.ObjectId();
const originals = [
  [User, 'findById'], [Deck, 'exists'], [Note, 'create'], [Note, 'findOne'], [StudyActivity, 'create'],
].map(([model, name]) => [model, name, model[name]]);
let server;
let base;
let auth;

before(async () => {
  auth = { Authorization: `Bearer ${signToken(userId.toString())}` };
  server = createApp().listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => new Promise((r) => server.close(r)));
afterEach(() => {
  resetGeminiClientFactory();
  originals.forEach(([model, name, fn]) => { model[name] = fn; });
});

function stubModels() {
  const saved = [];
  User.findById = async () => ({ _id: userId, id: String(userId) });
  Deck.exists = async (f) => String(f.owner) === String(userId) && String(f._id) === String(deckId);
  Note.create = async (data) => {
    const doc = new Note(data);
    await doc.validate();
    doc.save = async () => doc;
    saved.push(doc);
    return doc;
  };
  StudyActivity.create = async () => {};
  return saved;
}

const post = (id, name, buffer, headers = auth) => {
  const form = new FormData();
  form.append('file', new Blob([buffer]), name);
  return fetch(`${base}/api/decks/${id}/notes`, { method: 'POST', headers, body: form });
};

test('uploaded DOCX and PPTX are saved as normal notes that the AI can use', async () => {
  const saved = stubModels();
  const ownsDeck = Deck.exists;
  for (const [name, expected] of [['sample.docx', /Mitochondria make ATP/], ['sample.pptx', /ATP powers the cell/]]) {
    const res = await post(deckId, name, fixture(name));
    assert.equal(res.status, 201, name);
    const { note } = await res.json();
    assert.match(note.content, expected);
    assert.equal(note.fileName, name);

    let prompt;
    setGeminiClientFactory(() => ({
      models: {
        generateContent: async ({ contents }) => {
          prompt = contents;
          return { text: JSON.stringify({ overview: 'ok', mainConcepts: ['a'], importantPoints: ['b'], keyDefinitions: [{ term: 't', definition: 'd' }], importantFacts: ['f'] }) };
        },
      },
    }));
    const doc = saved.at(-1);
    Note.findOne = async () => doc;
    Deck.exists = async () => true;
    const summary = await fetch(`${base}/api/ai/notes/${doc.id}/summary`, { method: 'POST', headers: auth });
    assert.equal(summary.status, 200);
    assert.match(prompt, expected);
    Deck.exists = ownsDeck;
  }
});

test('TXT and MD uploads still work through the route', async () => {
  stubModels();
  for (const name of ['a.txt', 'b.md']) {
    assert.equal((await post(deckId, name, Buffer.from('plain words'))).status, 201, name);
  }
});

test('route refuses legacy and unknown formats, other decks and anonymous users', async () => {
  const saved = stubModels();
  for (const name of ['old.doc', 'old.ppt', 'sheet.xlsx', 'macro.docm', 'noextension']) {
    const res = await post(deckId, name, fixture('sample.docx'));
    assert.equal(res.status, 415, name);
    assert.match((await res.json()).error, /Supported files are/);
  }
  assert.equal((await post(new mongoose.Types.ObjectId(), 'a.docx', fixture('sample.docx'))).status, 404);
  assert.equal((await post(deckId, 'a.docx', fixture('sample.docx'), {})).status, 401);
  assert.equal((await post(deckId, 'big.docx', Buffer.alloc(MAX_OFFICE_UPLOAD_BYTES + 1))).status, 413);
  assert.equal(saved.length, 0);
});
