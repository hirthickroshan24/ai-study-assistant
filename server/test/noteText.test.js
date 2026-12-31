import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  InputError,
  MAX_NOTE_CHARS,
  MAX_UPLOAD_BYTES,
  notePayloadFromPaste,
  notePayloadFromUpload,
} from '../src/lib/noteText.js';

const file = (name, content) => ({
  originalname: name,
  buffer: Buffer.isBuffer(content) ? content : Buffer.from(content, 'utf8'),
});

test('pasted note is trimmed, CRLF normalised, and gets a default title', () => {
  const note = notePayloadFromPaste({ content: '  line one\r\nline two\r  ' });
  assert.equal(note.content, 'line one\nline two');
  assert.equal(note.title, 'Pasted note');
  assert.equal(note.source, 'paste');
  assert.equal(note.fileName, null);
});

test('pasted note keeps a provided title, trimmed', () => {
  const note = notePayloadFromPaste({ title: '  Cell biology  ', content: 'x' });
  assert.equal(note.title, 'Cell biology');
});

test('empty or whitespace-only paste is rejected', () => {
  assert.throws(() => notePayloadFromPaste({ content: '   \n\t ' }), InputError);
  assert.throws(() => notePayloadFromPaste({}), InputError);
});

test('paste longer than the limit is rejected', () => {
  assert.throws(
    () => notePayloadFromPaste({ content: 'a'.repeat(MAX_NOTE_CHARS + 1) }),
    /characters or fewer/
  );
});

test('uploaded .txt file becomes a note titled after the filename', () => {
  const note = notePayloadFromUpload(file('Photosynthesis.txt', 'Chlorophyll absorbs light.'));
  assert.equal(note.title, 'Photosynthesis');
  assert.equal(note.source, 'upload');
  assert.equal(note.fileName, 'Photosynthesis.txt');
  assert.equal(note.content, 'Chlorophyll absorbs light.');
});

test('uploaded .MD extension is accepted case-insensitively', () => {
  const note = notePayloadFromUpload(file('notes.MD', '# Heading'));
  assert.equal(note.content, '# Heading');
});

test('upload strips a UTF-8 byte order mark', () => {
  const bytes = Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from('hello')]);
  assert.equal(notePayloadFromUpload(file('a.txt', bytes)).content, 'hello');
});

test('unsupported extensions are rejected with 415', () => {
  for (const name of ['doc.pdf', 'essay.docx', 'script.js', 'noextension']) {
    assert.throws(
      () => notePayloadFromUpload(file(name, 'text')),
      (err) => err instanceof InputError && err.status === 415,
      name
    );
  }
});

test('path components in the uploaded filename are stripped', () => {
  const note = notePayloadFromUpload(file('../../etc/notes.txt', 'x'));
  assert.equal(note.fileName, 'notes.txt');
  assert.equal(note.title, 'notes');
});

test('binary content (NUL byte) is rejected even with a .txt name', () => {
  assert.throws(
    () => notePayloadFromUpload(file('fake.txt', Buffer.from([0x50, 0x00, 0x44, 0x46]))),
    (err) => err instanceof InputError && err.status === 415
  );
});

test('invalid UTF-8 is rejected', () => {
  assert.throws(
    () => notePayloadFromUpload(file('latin1.txt', Buffer.from([0xe9, 0x74, 0xe9]))),
    /valid UTF-8/
  );
});

test('upload over the size limit is rejected with 413', () => {
  const big = Buffer.alloc(MAX_UPLOAD_BYTES + 1, 'a');
  assert.throws(
    () => notePayloadFromUpload(file('big.txt', big)),
    (err) => err instanceof InputError && err.status === 413
  );
});

test('empty upload is rejected', () => {
  assert.throws(() => notePayloadFromUpload(file('empty.txt', '   ')), /cannot be empty/);
});
