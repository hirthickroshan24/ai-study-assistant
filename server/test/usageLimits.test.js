/** Daily Gemini limits and storage caps. The database is replaced with an in-memory stand-in. */
import { test, beforeEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { createApp } from '../src/app.js';
import { signToken } from '../src/middleware/auth.js';
import { AiUsage } from '../src/models/AiUsage.js';
import { User } from '../src/models/User.js';
import { Deck } from '../src/models/Deck.js';
import { Note } from '../src/models/Note.js';
import { StudyMaterial } from '../src/models/StudyMaterial.js';
import { resetGeminiClientFactory, setGeminiClientFactory } from '../src/services/gemini.js';
import { msUntilReset, reserveAiCall, runAsAiUser } from '../src/services/aiUsage.js';
import { generateText } from '../src/services/gemini.js';

process.env.JWT_SECRET ??= 'test-secret';

const counters = new Map();
const settings = ['AI_DAILY_LIMIT_PER_USER', 'AI_DAILY_LIMIT_GLOBAL', 'AI_REQUESTS_PER_MINUTE', 'MAX_DECKS_PER_USER', 'MAX_NOTES_PER_DECK'];

/** Behaves like updateOne with a "below the limit" filter, including the duplicate key error. */
async function updateOne(filter, update, options = {}) {
  const value = counters.get(filter._id);
  const limit = filter.count?.$lt ?? Infinity;
  if (value === undefined) {
    if (options.upsert) counters.set(filter._id, update.$inc.count);
    return { modifiedCount: 0 };
  }
  if (value >= limit) {
    if (options.upsert) throw Object.assign(new Error('duplicate key'), { code: 11000 });
    return { modifiedCount: 0 };
  }
  counters.set(filter._id, value + update.$inc.count);
  return { modifiedCount: 1 };
}

beforeEach(() => {
  counters.clear();
  for (const name of settings) delete process.env[name];
  mock.restoreAll();
  mock.method(AiUsage, 'updateOne', updateOne);
});

const NOON = new Date('2027-01-10T20:00:00Z'); // Noon in US Pacific time.
const fill = async (user, times, now = NOON) => {
  for (let i = 0; i < times; i += 1) await reserveAiCall(user, now);
};

test('a user gets 30 Gemini calls a day, then a clear message', async () => {
  await fill('u1', 30);
  await assert.rejects(reserveAiCall('u1', NOON), (err) => {
    assert.equal(err.status, 429);
    assert.equal(err.code, 'AI_DAILY_LIMIT');
    assert.match(err.message, /all 30 AI requests.*midnight US Pacific time, in 12 h 0 min/);
    return true;
  });
  await reserveAiCall('u2', NOON); // Other users are unaffected.
});

test('the count starts again after midnight Pacific, not midnight UTC', async () => {
  await fill('u1', 30);
  await assert.rejects(reserveAiCall('u1', new Date('2027-01-11T07:59:00Z')));
  await reserveAiCall('u1', new Date('2027-01-11T08:00:00Z'));
});

test('the global limit covers all users and does not charge a blocked user', async () => {
  process.env.AI_DAILY_LIMIT_GLOBAL = '3';
  await fill('u1', 3);
  await assert.rejects(reserveAiCall('u2', NOON), /The app has used all/);
  assert.equal(counters.get('user:u2:2027-01-10'), 0);
});

test('time until reset is right on daylight saving days', () => {
  const hours = (iso) => msUntilReset(new Date(iso)) / 3_600_000;
  assert.equal(hours('2027-01-10T20:00:00Z'), 12);
  assert.equal(hours('2027-03-14T08:30:00Z'), 22.5); // 23-hour day.
  assert.equal(hours('2027-11-07T07:30:00Z'), 24.5); // 25-hour day.
});

const fakeClient = (calls) => ({
  models: { generateContent: async () => { calls.count += 1; return { text: 'hi' }; } },
});

test('every real Gemini call is counted, and none is sent once the limit is reached', async () => {
  process.env.AI_DAILY_LIMIT_PER_USER = '2';
  const calls = { count: 0 };
  const ask = () => generateText({ prompt: 'p', client: fakeClient(calls) });
  await runAsAiUser('u1', async () => {
    await ask();
    await ask();
    await assert.rejects(ask(), { code: 'AI_DAILY_LIMIT' });
  });
  assert.equal(calls.count, 2);
});

async function withApp(run) {
  const owner = new mongoose.Types.ObjectId();
  mock.method(User, 'findById', async () => ({ _id: owner, id: String(owner) }));
  const server = createApp().listen(0);
  await new Promise((r) => server.once('listening', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const post = (path, body) =>
    fetch(`${base}${path}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${signToken(String(owner))}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body ?? {}),
    });
  try {
    await run(post);
  } finally {
    await new Promise((r) => server.close(r));
  }
}

test('the 11th AI request in a minute asks the app to wait', () =>
  withApp(async (post) => {
    const path = '/api/ai/notes/nope/materials/exam';
    for (let i = 0; i < 10; i += 1) assert.equal((await post(path)).status, 404);
    const res = await post(path);
    assert.equal(res.status, 429);
    const body = await res.json();
    assert.equal(body.retryable, true);
    assert.ok(body.retryAfter >= 1 && body.retryAfter <= 60);
  }));

test('the 31st deck and 51st note are refused without saving anything', async () => {
  const create = { deck: 0, note: 0 };
  await withApp(async (post) => {
    mock.method(Deck, 'countDocuments', async () => 30);
    mock.method(Note, 'countDocuments', async () => 50);
    mock.method(Deck, 'exists', async () => true);
    mock.method(Deck, 'create', async () => { create.deck += 1; });
    mock.method(Note, 'create', async () => { create.note += 1; });
    const deck = await post('/api/decks', { title: 'One more' });
    assert.equal(deck.status, 403);
    assert.equal((await deck.json()).code, 'DECK_LIMIT');
    const note = await post(`/api/decks/${'a'.repeat(24)}/notes`, { content: 'text' });
    assert.equal(note.status, 403);
    assert.equal((await note.json()).code, 'NOTE_LIMIT');
  });
  assert.deepEqual(create, { deck: 0, note: 0 });
});

test('generating notes past the daily limit stops without automatic retries', async (t) => {
  process.env.AI_DAILY_LIMIT_PER_USER = '0';
  const calls = { count: 0 };
  setGeminiClientFactory(() => fakeClient(calls));
  t.after(resetGeminiClientFactory);
  await withApp(async (post) => {
    const note = { _id: new mongoose.Types.ObjectId(), deck: new mongoose.Types.ObjectId(), title: 'N', content: 'Stacks are LIFO.' };
    mock.method(Note, 'findOne', async () => note);
    mock.method(Deck, 'exists', async () => true);
    mock.method(StudyMaterial, 'findOne', async () => null);
    const res = await post(`/api/ai/notes/${note._id}/materials/exam`);
    assert.equal(res.status, 429);
    const body = await res.json();
    assert.equal(body.retryable, false);
    assert.match(body.error, /resets at midnight US Pacific/);
  });
  assert.equal(calls.count, 0);
});
