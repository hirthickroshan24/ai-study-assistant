import { test, before, after, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { createApp } from '../src/app.js';
import { signToken } from '../src/middleware/auth.js';
import { User } from '../src/models/User.js';
import { Deck } from '../src/models/Deck.js';
import { Flashcard } from '../src/models/Flashcard.js';
import { Quiz } from '../src/models/Quiz.js';
import { StudyActivity } from '../src/models/StudyActivity.js';
import { computeStreaks, dayKeyFormatter, safeTimeZone } from '../src/lib/dates.js';
import { MIN_EASE, cardStage, scheduleReview } from '../src/lib/spacedRepetition.js';
import { buildStats } from '../src/lib/stats.js';

process.env.JWT_SECRET ??= 'test-secret';

const userId = new mongoose.Types.ObjectId();
const id = new mongoose.Types.ObjectId();
let server;
let base;
let headers;

const originals = [
  [User, 'findById'], [User, 'updateOne'], [Deck, 'findOne'], [Flashcard, 'findOne'],
  [Flashcard, 'findOneAndUpdate'], [Quiz, 'findOne'], [StudyActivity, 'updateOne'],
  [Quiz, 'find'], [StudyActivity, 'find'],
].map(([model, name]) => [model, name, model[name]]);

before(async () => {
  headers = { Authorization: `Bearer ${signToken(userId.toString())}`, 'Content-Type': 'application/json' };
  server = createApp().listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => new Promise((r) => server.close(r)));
afterEach(() => originals.forEach(([model, name, fn]) => { model[name] = fn; }));

const login = () => { User.findById = async () => ({ _id: userId, id: String(userId) }); };
const send = (method, path, body) =>
  fetch(`${base}${path}`, { method, headers, body: body && JSON.stringify(body) });

test('new study routes require authentication', async () => {
  for (const [method, path] of [
    ['GET', '/api/stats'], ['PUT', '/api/stats/goal'], ['GET', '/api/activity'],
    ['GET', '/api/flashcards/due'], ['GET', '/api/flashcards/bookmarked'],
    ['PATCH', `/api/flashcards/${id}`], ['POST', `/api/flashcards/${id}/review`], ['GET', `/api/quizzes/${id}`],
  ]) {
    const res = await fetch(`${base}${path}`, { method });
    assert.equal(res.status, 401, `${method} ${path}`);
  }
});

test('spaced repetition grows intervals for good answers and resets on again', () => {
  const now = new Date('2026-01-01T00:00:00Z');
  let card = {};
  const intervals = [];
  for (let i = 0; i < 4; i++) {
    card = scheduleReview(card, 'good', now);
    intervals.push(card.intervalDays);
  }
  assert.deepEqual(intervals, [1, 3, 8, 20]);
  const lapsed = scheduleReview(card, 'again', now);
  assert.equal(lapsed.intervalDays, 0);
  assert.equal(lapsed.lapses, 1);
  assert.equal(lapsed.dueAt.getTime() - now.getTime(), 10 * 60 * 1000);
});

test('spaced repetition keeps ease and interval within limits', () => {
  let card = {};
  for (let i = 0; i < 20; i++) card = scheduleReview(card, 'again');
  assert.equal(card.ease, MIN_EASE);
  for (let i = 0; i < 20; i++) card = scheduleReview(card, 'easy');
  assert.equal(card.intervalDays, 365);
  assert.equal(cardStage(card), 'mastered');
  assert.equal(cardStage({}), 'new');
  assert.throws(() => scheduleReview({}, 'nope'), RangeError);
});

test('streak counts consecutive days and survives until the day is over', () => {
  const days = ['2026-03-01', '2026-03-02', '2026-03-03', '2026-02-20'];
  assert.deepEqual(computeStreaks(days, '2026-03-03'), { current: 3, longest: 3, studiedToday: true });
  assert.deepEqual(computeStreaks(days, '2026-03-04'), { current: 3, longest: 3, studiedToday: false });
  assert.equal(computeStreaks(days, '2026-03-05').current, 0);
});

test('days follow the user time zone', () => {
  const lateEvening = new Date('2026-03-01T20:00:00Z');
  assert.equal(dayKeyFormatter('UTC')(lateEvening), '2026-03-01');
  assert.equal(dayKeyFormatter('Asia/Kolkata')(lateEvening), '2026-03-02');
  assert.equal(safeTimeZone('Not/AZone'), 'UTC');
});

test('buildStats summarises activity, mastery and scores from stored data', () => {
  const now = new Date('2026-03-10T12:00:00Z');
  const stats = buildStats({
    activities: [
      { type: 'flashcard_reviewed', count: 7, occurredAt: now },
      { type: 'quiz_submitted', count: 1, occurredAt: new Date('2026-03-09T12:00:00Z') },
    ],
    cards: [
      { deck: id, dueAt: null },
      { deck: id, dueAt: new Date('2026-04-01'), intervalDays: 30, lastReviewedAt: now },
    ],
    quizzes: [{ deck: id, score: 3, totalQuestions: 4 }, { deck: id, score: 1, totalQuestions: 4 }],
    deckCount: 1,
    noteCounts: [{ _id: id, count: 2 }],
    goal: { flashcards: 20, quizzes: 1 },
    timeZone: 'UTC',
    now,
  });
  assert.equal(stats.totals.averageScore, 50);
  assert.equal(stats.totals.cardsReviewed, 7);
  assert.equal(stats.today.flashcards, 7);
  assert.equal(stats.streak.current, 2);
  assert.equal(stats.due, 1);
  assert.deepEqual(stats.mastery, { new: 1, learning: 0, mastered: 1 });
  assert.equal(stats.daily.length, 14);
  assert.equal(stats.decks[String(id)].notes, 2);
});

test('reviewing a card saves the new schedule and logs it, scoped to the owner', async () => {
  login();
  let filter;
  let saved = false;
  let logged;
  const card = { deck: id, save: async () => { saved = true; } };
  Flashcard.findOne = async (f) => { filter = f; return card; };
  Deck.findOne = () => ({ select: async () => ({ title: 'Biology' }) });
  StudyActivity.updateOne = async (f, update) => { logged = { f, update }; };

  const res = await send('POST', `/api/flashcards/${id}/review`, { rating: 'good' });
  assert.equal(res.status, 200);
  assert.equal(String(filter.owner), String(userId));
  assert.ok(saved);
  assert.equal(card.intervalDays, 1);
  assert.equal(logged.update.$inc.count, 1);
  assert.equal(logged.f.type, 'flashcard_reviewed');
});

test('review and bookmark reject bad input and other users cards', async () => {
  login();
  assert.equal((await send('POST', `/api/flashcards/${id}/review`, { rating: 'great' })).status, 400);
  assert.equal((await send('PATCH', `/api/flashcards/${id}`, { bookmarked: 'yes' })).status, 400);
  Flashcard.findOne = async () => null;
  Flashcard.findOneAndUpdate = async () => null;
  assert.equal((await send('POST', `/api/flashcards/${id}/review`, { rating: 'good' })).status, 404);
  assert.equal((await send('PATCH', `/api/flashcards/${id}`, { bookmarked: true })).status, 404);
});

test('daily goal is validated before saving', async () => {
  login();
  let update;
  User.updateOne = async (_f, u) => { update = u; };
  for (const body of [{ flashcards: -1, quizzes: 1 }, { flashcards: 1.5, quizzes: 1 }, { flashcards: 0, quizzes: 0 }]) {
    assert.equal((await send('PUT', '/api/stats/goal', body)).status, 400);
  }
  assert.equal(update, undefined);
  assert.equal((await send('PUT', '/api/stats/goal', { flashcards: 30, quizzes: 2 })).status, 200);
  assert.deepEqual(update.$set.dailyGoal, { flashcards: 30, quizzes: 2 });
});

test('an unsubmitted quiz cannot be read back, so answers stay hidden', async () => {
  login();
  Quiz.findOne = async () => ({ submittedAt: null, toResultJSON: () => { throw new Error('leak'); } });
  assert.equal((await send('GET', `/api/quizzes/${id}`)).status, 404);
});

test('activity history drops links to quizzes that were deleted', async () => {
  login();
  const kept = new mongoose.Types.ObjectId();
  const gone = new mongoose.Types.ObjectId();
  const entry = (quiz) => new StudyActivity({ owner: userId, type: 'quiz_submitted', quiz });
  StudyActivity.find = () => ({ sort: () => ({ limit: async () => [entry(kept), entry(gone)] }) });
  Quiz.find = () => ({ select: async () => [{ _id: kept }] });
  const { activity } = await (await send('GET', '/api/activity')).json();
  assert.deepEqual(activity.map((a) => a.quizId), [String(kept), null]);
});
