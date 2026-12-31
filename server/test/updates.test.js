import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { createApp } from '../src/app.js';
import { User } from '../src/models/User.js';
import { Deck } from '../src/models/Deck.js';
import { Note } from '../src/models/Note.js';
import { signToken } from '../src/middleware/auth.js';
import { buildDeckUpdate, buildNoteUpdate } from '../src/lib/updates.js';

// The database is not used. Mongoose calls are mocked so these tests can check
// auth, ownership filters, validation and status codes without MongoDB.
process.env.JWT_SECRET ??= 'test-secret';

const OWNER_ID = new mongoose.Types.ObjectId();
const OTHER_ID = new mongoose.Types.ObjectId();
const DECK_ID = '64b000000000000000000000';
const NOTE_ID = '64b000000000000000000001';
const ownerToken = signToken(OWNER_ID.toString());
const otherToken = signToken(OTHER_ID.toString());

let server;
let base;

before(async () => {
  server = createApp().listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(() => new Promise((r) => server.close(r)));

/** Pretends the token's user exists, without a database. */
function mockAuth(t) {
  t.mock.method(User, 'findById', async (id) => {
    if (String(id) === String(OWNER_ID)) return { _id: OWNER_ID };
    if (String(id) === String(OTHER_ID)) return { _id: OTHER_ID };
    return null;
  });
}

function send(method, path, token, body) {
  return fetch(`${base}${path}`, {
    method,
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
}

// ---------- Pure validation (no HTTP, no database) ----------

test('buildDeckUpdate trims values and keeps only allowed fields', () => {
  const update = buildDeckUpdate({
    title: '  Biology  ',
    description: ' Cells ',
    subject: ' Science ',
    owner: 'someone-else',
    _id: 'x',
  });
  assert.deepEqual(update, { title: 'Biology', description: 'Cells', subject: 'Science' });
});

test('buildDeckUpdate allows clearing description and subject with empty strings', () => {
  assert.deepEqual(buildDeckUpdate({ description: '', subject: '  ' }), {
    description: '',
    subject: '',
  });
});

test('buildDeckUpdate rejects an empty body and a blank title', () => {
  assert.throws(() => buildDeckUpdate({}), /at least one field/);
  assert.throws(() => buildDeckUpdate({ title: '   ' }), /title cannot be empty/);
});

test('buildDeckUpdate rejects non-string fields and over-length values', () => {
  assert.throws(() => buildDeckUpdate({ title: 42 }), /title must be a string/);
  assert.throws(() => buildDeckUpdate({ subject: ['x'] }), /subject must be a string/);
  assert.throws(() => buildDeckUpdate({ title: 'a'.repeat(121) }), /120 characters/);
  assert.throws(() => buildDeckUpdate({ description: 'a'.repeat(501) }), /500 characters/);
  assert.throws(() => buildDeckUpdate({ subject: 'a'.repeat(81) }), /80 characters/);
});

test('buildDeckUpdate rejects a body that is not a JSON object', () => {
  assert.throws(() => buildDeckUpdate(['title']), /JSON object/);
  assert.throws(() => buildDeckUpdate('title'), /JSON object/);
});

test('buildNoteUpdate normalises line endings and validates content', () => {
  assert.deepEqual(buildNoteUpdate({ title: ' Cells ', content: 'a\r\nb' }), {
    title: 'Cells',
    content: 'a\nb',
  });
  assert.throws(() => buildNoteUpdate({ content: '   ' }), /cannot be empty/);
  assert.throws(() => buildNoteUpdate({ content: 5 }), /content must be a string/);
  assert.throws(() => buildNoteUpdate({ content: 'a'.repeat(100_001) }), /characters or fewer/);
  assert.throws(() => buildNoteUpdate({}), /at least one field/);
});

// ---------- Deck PATCH over HTTP ----------

test('PATCH deck requires a token', async () => {
  const res = await send('PATCH', `/api/decks/${DECK_ID}`, undefined, { title: 'x' });
  assert.equal(res.status, 401);
});

test('PATCH deck with an invalid ObjectId returns 404 without querying the database', async (t) => {
  mockAuth(t);
  const spy = t.mock.method(Deck, 'findOneAndUpdate', async () => null);
  const res = await send('PATCH', '/api/decks/not-an-id', ownerToken, { title: 'x' });
  assert.equal(res.status, 404);
  assert.equal(spy.mock.callCount(), 0);
});

test('PATCH deck with invalid input returns 400 without querying the database', async (t) => {
  mockAuth(t);
  const spy = t.mock.method(Deck, 'findOneAndUpdate', async () => null);
  const cases = [{}, { title: '' }, { title: 5 }, { subject: 'a'.repeat(81) }];
  for (const body of cases) {
    const res = await send('PATCH', `/api/decks/${DECK_ID}`, ownerToken, body);
    assert.equal(res.status, 400, JSON.stringify(body));
  }
  assert.equal(spy.mock.callCount(), 0);
});

test('PATCH deck updates the owner\'s deck and returns it', async (t) => {
  mockAuth(t);
  const spy = t.mock.method(Deck, 'findOneAndUpdate', async (filter, update) => {
    assert.equal(String(filter.owner), String(OWNER_ID));
    assert.deepEqual(update.$set, { title: 'Chemistry', subject: 'Science' });
    return new Deck({ _id: DECK_ID, owner: OWNER_ID, title: 'Chemistry', subject: 'Science' });
  });
  const res = await send('PATCH', `/api/decks/${DECK_ID}`, ownerToken, {
    title: 'Chemistry',
    subject: 'Science',
    owner: OTHER_ID.toString(), // must be ignored
  });
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.deck.title, 'Chemistry');
  assert.equal(body.deck.subject, 'Science');
  assert.equal(body.deck.id, DECK_ID);
  assert.equal(spy.mock.callCount(), 1);
});

test('PATCH deck returns 404 for a missing deck', async (t) => {
  mockAuth(t);
  t.mock.method(Deck, 'findOneAndUpdate', async () => null);
  const res = await send('PATCH', `/api/decks/${DECK_ID}`, ownerToken, { title: 'x' });
  assert.equal(res.status, 404);
});

test('PATCH deck cannot touch another user\'s deck (query is scoped to the caller)', async (t) => {
  mockAuth(t);
  const spy = t.mock.method(Deck, 'findOneAndUpdate', async () => null);
  const res = await send('PATCH', `/api/decks/${DECK_ID}`, otherToken, { title: 'Hijacked' });
  assert.equal(res.status, 404);
  assert.equal(String(spy.mock.calls[0].arguments[0].owner), String(OTHER_ID));
});

// ---------- Note PATCH over HTTP ----------

test('PATCH note requires a token', async () => {
  const res = await send('PATCH', `/api/decks/${DECK_ID}/notes/${NOTE_ID}`, undefined, { title: 'x' });
  assert.equal(res.status, 401);
});

test('PATCH note with invalid ObjectIds returns 404 without querying the database', async (t) => {
  mockAuth(t);
  const spy = t.mock.method(Note, 'findOneAndUpdate', async () => null);
  let res = await send('PATCH', `/api/decks/bad/notes/${NOTE_ID}`, ownerToken, { title: 'x' });
  assert.equal(res.status, 404);
  res = await send('PATCH', `/api/decks/${DECK_ID}/notes/bad`, ownerToken, { title: 'x' });
  assert.equal(res.status, 404);
  assert.equal(spy.mock.callCount(), 0);
});

test('PATCH note with invalid input returns 400 without querying the database', async (t) => {
  mockAuth(t);
  const spy = t.mock.method(Note, 'findOneAndUpdate', async () => null);
  const cases = [{}, { content: '   ' }, { content: 'a'.repeat(100_001) }, { title: '' }];
  for (const body of cases) {
    const res = await send('PATCH', `/api/decks/${DECK_ID}/notes/${NOTE_ID}`, ownerToken, body);
    assert.equal(res.status, 400, JSON.stringify(body).slice(0, 60));
  }
  assert.equal(spy.mock.callCount(), 0);
});

test('PATCH note updates title and content inside the caller\'s deck', async (t) => {
  mockAuth(t);
  const spy = t.mock.method(Note, 'findOneAndUpdate', async (filter, update) => {
    assert.equal(String(filter.owner), String(OWNER_ID));
    assert.equal(String(filter.deck), DECK_ID);
    assert.equal(String(filter._id), NOTE_ID);
    assert.deepEqual(update.$set, { title: 'Mitochondria', content: 'ATP\nfactory' });
    return new Note({
      _id: NOTE_ID,
      deck: DECK_ID,
      owner: OWNER_ID,
      title: 'Mitochondria',
      content: 'ATP\nfactory',
    });
  });
  const res = await send('PATCH', `/api/decks/${DECK_ID}/notes/${NOTE_ID}`, ownerToken, {
    title: 'Mitochondria',
    content: 'ATP\r\nfactory',
  });
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.note.id, NOTE_ID);
  assert.equal(body.note.deckId, DECK_ID);
  assert.equal(body.note.content, 'ATP\nfactory');
  assert.equal(spy.mock.callCount(), 1);
});

test('PATCH note returns 404 when the note is missing or belongs to someone else', async (t) => {
  mockAuth(t);
  const spy = t.mock.method(Note, 'findOneAndUpdate', async () => null);
  const res = await send('PATCH', `/api/decks/${DECK_ID}/notes/${NOTE_ID}`, otherToken, { title: 'x' });
  assert.equal(res.status, 404);
  assert.equal(String(spy.mock.calls[0].arguments[0].owner), String(OTHER_ID));
});
