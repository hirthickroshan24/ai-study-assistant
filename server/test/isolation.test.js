/** One signed-in user must never read or change another user's data. Models are stubbed. */
import { test, before, after, mock } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { createApp } from '../src/app.js';
import { signToken } from '../src/middleware/auth.js';
import { User } from '../src/models/User.js';
import { Deck } from '../src/models/Deck.js';
import { Note } from '../src/models/Note.js';
import { Flashcard } from '../src/models/Flashcard.js';
import { Quiz } from '../src/models/Quiz.js';
import { StudyActivity } from '../src/models/StudyActivity.js';
import { StudyMaterial } from '../src/models/StudyMaterial.js';

process.env.JWT_SECRET ??= 'test-secret';

const oid = () => new mongoose.Types.ObjectId();
const alice = oid();
const mallory = oid();
const deck = Deck.hydrate({ _id: oid(), owner: alice, title: 'Private deck' });
const note = Note.hydrate({ _id: oid(), owner: alice, deck: deck._id, title: 'Private note', content: 'secret text' });
const card = Flashcard.hydrate({ _id: oid(), owner: alice, deck: deck._id, note: note._id, question: 'q', answer: 'secret' });
const quiz = Quiz.hydrate({ _id: oid(), owner: alice, deck: deck._id, note: note._id, title: 'Quiz', totalQuestions: 1, questions: [] });

const writes = [];
const matches = (doc, filter) =>
  Object.entries(filter).every(([key, wanted]) =>
    typeof wanted === 'object' && wanted !== null && !(wanted instanceof mongoose.Types.ObjectId)
      ? true
      : String(doc[key] ?? null) === String(wanted)
  );

/** A query that can be chained like Mongoose's and resolves to the result. */
function query(result) {
  const chain = { then: (ok, bad) => Promise.resolve(result).then(ok, bad) };
  for (const name of ['sort', 'select', 'limit', 'lean']) chain[name] = () => chain;
  return chain;
}

function stub(Model, docs) {
  mock.method(Model, 'find', (filter) => query(docs.filter((d) => matches(d, filter))));
  mock.method(Model, 'findOne', (filter) => query(docs.find((d) => matches(d, filter)) ?? null));
  mock.method(Model, 'exists', async (filter) => docs.find((d) => matches(d, filter)) ?? null);
  mock.method(Model, 'countDocuments', async (filter) => docs.filter((d) => matches(d, filter)).length);
  mock.method(Model, 'findOneAndUpdate', async (filter) => docs.find((d) => matches(d, filter)) ?? null);
  for (const name of ['deleteOne', 'deleteMany']) {
    mock.method(Model, name, async (filter) => {
      const found = docs.filter((d) => matches(d, filter)).length;
      if (found) writes.push(`${Model.modelName}.${name}`);
      return { deletedCount: found };
    });
  }
  mock.method(Model, 'create', async () => writes.push(`${Model.modelName}.create`));
}

let server;
let base;

before(async () => {
  stub(Deck, [deck]);
  stub(Note, [note]);
  stub(Flashcard, [card]);
  stub(Quiz, [quiz]);
  stub(StudyActivity, []);
  stub(StudyMaterial, []);
  mock.method(Note, 'aggregate', async (pipeline) => (String(pipeline[0].$match.owner) === String(alice) ? [{ _id: deck._id, count: 1 }] : []));
  mock.method(User, 'findById', async (id) => User.hydrate({ _id: id, name: 'U', email: 'u@b.co' }));
  server = createApp().listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(() => {
  mock.restoreAll();
  return new Promise((r) => server.close(r));
});

const call = (user, method, path, body) =>
  fetch(`${base}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${signToken(user.toString())}`,
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });

const routes = [
  ['GET', `/api/decks/${deck._id}`],
  ['PATCH', `/api/decks/${deck._id}`, { title: 'mine now' }],
  ['DELETE', `/api/decks/${deck._id}`],
  ['POST', `/api/decks/${deck._id}/notes`, { content: 'injected' }],
  ['PATCH', `/api/decks/${deck._id}/notes/${note._id}`, { title: 'mine now' }],
  ['DELETE', `/api/decks/${deck._id}/notes/${note._id}`],
  ['POST', `/api/ai/notes/${note._id}/summary`],
  ['GET', `/api/ai/notes/${note._id}/flashcards`],
  ['POST', `/api/ai/notes/${note._id}/flashcards`],
  ['POST', `/api/ai/notes/${note._id}/quizzes`],
  ['GET', `/api/ai/notes/${note._id}/materials`],
  ['POST', `/api/ai/notes/${note._id}/materials/exam`],
  ['PATCH', `/api/flashcards/${card._id}`, { bookmarked: true }],
  ['POST', `/api/flashcards/${card._id}/review`, { rating: 'good' }],
  ['GET', `/api/quizzes/${quiz._id}`],
  ['POST', `/api/quizzes/${quiz._id}/submit`, { answers: [] }],
];

test("another user gets 404 for every route that names someone else's data", async () => {
  for (const [method, path, body] of routes) {
    const res = await call(mallory, method, path, body);
    assert.equal(res.status, 404, `${method} ${path}`);
    assert.doesNotMatch(await res.text(), /secret|Private/);
  }
  assert.deepEqual(writes, []);
});

test("list endpoints never include another user's data", async () => {
  const paths = ['/api/decks', '/api/flashcards/due', `/api/flashcards/bookmarked?deckId=${deck._id}`, '/api/quizzes/history', '/api/activity', '/api/stats'];
  for (const path of paths) {
    const res = await call(mallory, 'GET', path);
    assert.equal(res.status, 200, path);
    const text = await res.text();
    assert.doesNotMatch(text, /secret|Private/, path);
    assert.ok(!text.includes(String(deck._id)), path);
  }
});

test('the owner can still reach their own data', async () => {
  const res = await call(alice, 'GET', `/api/decks/${deck._id}`);
  assert.equal(res.status, 200);
  assert.match(await res.text(), /secret text/);
});
