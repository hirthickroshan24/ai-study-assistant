import { test, before, after, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { createApp } from '../src/app.js';
import { signToken } from '../src/middleware/auth.js';
import { User } from '../src/models/User.js';
import { Deck } from '../src/models/Deck.js';
import { Note } from '../src/models/Note.js';
import { Flashcard } from '../src/models/Flashcard.js';
import { Quiz } from '../src/models/Quiz.js';
import { resetGeminiClientFactory, setGeminiClientFactory } from '../src/services/gemini.js';
import {
  scoreQuizAttempt,
  validateFlashcardsPayload,
  validateQuizPayload,
  validateSummaryPayload,
} from '../src/services/aiService.js';
import { AiUsage } from '../src/models/AiUsage.js';

// Usage limits have their own tests in usageLimits.test.js.
AiUsage.updateOne = async () => ({ modifiedCount: 1 });
process.env.AI_REQUESTS_PER_MINUTE = '1000';

process.env.JWT_SECRET ??= 'test-secret';
process.env.GEMINI_API_KEY ??= 'test-gemini-key';

let server;
let base;
let token;
const userId = new mongoose.Types.ObjectId();
const deckId = new mongoose.Types.ObjectId();
const noteId = new mongoose.Types.ObjectId();
const quizId = new mongoose.Types.ObjectId();

const mockUser = { _id: userId, id: userId.toString(), name: 'Tester', email: 't@example.com' };

const originals = {
  userFindById: User.findById,
  noteFindOne: Note.findOne,
  deckExists: Deck.exists,
  flashcardFind: Flashcard.find,
  flashcardInsertMany: Flashcard.insertMany,
  flashcardDeleteMany: Flashcard.deleteMany,
  quizCreate: Quiz.create,
  quizFindOne: Quiz.findOne,
  quizFind: Quiz.find,
};

before(async () => {
  token = signToken(userId.toString());
  server = createApp().listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
});

afterEach(() => {
  resetGeminiClientFactory();
  User.findById = originals.userFindById;
  Note.findOne = originals.noteFindOne;
  Deck.exists = originals.deckExists;
  Flashcard.find = originals.flashcardFind;
  Flashcard.insertMany = originals.flashcardInsertMany;
  Flashcard.deleteMany = originals.flashcardDeleteMany;
  Quiz.create = originals.quizCreate;
  Quiz.findOne = originals.quizFindOne;
  Quiz.find = originals.quizFind;
});

after(() => new Promise((r) => server.close(r)));

function stubAuthAndNote(noteDoc) {
  User.findById = async (id) => (String(id) === userId.toString() ? mockUser : null);
  Note.findOne = async (filter) => {
    if (noteDoc && String(filter._id) === String(noteDoc._id) && String(filter.owner) === userId.toString()) {
      return noteDoc;
    }
    return null;
  };
  Deck.exists = async (filter) =>
    noteDoc && String(filter._id) === String(noteDoc.deck) && String(filter.owner) === userId.toString();
}

function makeFakeSummary() {
  return {
    overview: 'Cells are the basic unit of life.',
    mainConcepts: ['Cell theory', 'Organelles'],
    importantPoints: ['Mitochondria produce ATP'],
    keyDefinitions: [
      { term: 'ATP', definition: 'Energy currency of the cell' },
      { term: 'atp', definition: 'Duplicate should be removed' },
    ],
    importantFacts: ['Eukaryotes have a nucleus'],
  };
}

function makeFakeFlashcards() {
  return {
    flashcards: [
      { question: 'What is ATP?', answer: 'Energy currency of the cell.' },
      { question: 'what is  atp?', answer: 'Duplicate question.' },
      { question: 'What does the nucleus do?', answer: 'Stores genetic material.' },
    ],
  };
}

function makeFakeQuiz() {
  return {
    questions: [
      {
        question: 'Which organelle makes ATP?',
        options: ['Nucleus', 'Mitochondria', 'Ribosome', 'Lysosome'],
        correctIndex: 1,
        explanation: 'Mitochondria generate cellular ATP.',
      },
      {
        question: 'What stores DNA in eukaryotes?',
        options: ['Nucleus', 'Vacuole', 'Golgi', 'Membrane'],
        correctIndex: 0,
        explanation: 'The nucleus houses eukaryotic DNA.',
      },
    ],
  };
}

test('all AI and quiz routes require authentication', async () => {
  const endpoints = [
    ['POST', `/api/ai/notes/${noteId}/summary`],
    ['POST', `/api/ai/notes/${noteId}/flashcards`],
    ['GET', `/api/ai/notes/${noteId}/flashcards`],
    ['POST', `/api/ai/notes/${noteId}/quizzes`],
    ['POST', `/api/quizzes/${quizId}/submit`],
    ['GET', '/api/quizzes/history'],
  ];

  for (const [method, path] of endpoints) {
    const res = await fetch(`${base}${path}`, { method });
    assert.equal(res.status, 401, `${method} ${path} should return 401`);
  }
});

test('validators deduplicate summaries/flashcards and reject malformed quiz questions', () => {
  const summary = validateSummaryPayload(makeFakeSummary());
  assert.equal(summary.keyDefinitions.length, 1);

  const cards = validateFlashcardsPayload(makeFakeFlashcards());
  assert.equal(cards.length, 2);

  const questions = validateQuizPayload(makeFakeQuiz());
  assert.equal(questions.length, 2);

  assert.throws(() =>
    validateQuizPayload({
      questions: [{ question: 'Bad?', options: ['A', 'B'], correctIndex: 0, explanation: 'Too few' }],
    })
  );
  assert.throws(() =>
    validateQuizPayload({
      questions: [{ question: 'Bad?', options: ['A', 'B', 'C', 'D'], correctIndex: 9, explanation: 'Out of range' }],
    })
  );
});

test('invalid note IDs and cross-user notes return 404 without calling Gemini', async () => {
  let geminiCalled = false;
  setGeminiClientFactory(() => ({
    models: {
      generateContent: async () => {
        geminiCalled = true;
        return { text: '{}' };
      },
    },
  }));

  stubAuthAndNote(null);

  const badIdRes = await fetch(`${base}/api/ai/notes/not-an-id/summary`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
  });
  assert.equal(badIdRes.status, 404);

  const otherUserRes = await fetch(`${base}/api/ai/notes/${noteId}/summary`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
  });
  assert.equal(otherUserRes.status, 404);
  assert.equal(geminiCalled, false);
});

test('empty note is rejected with 400 before calling Gemini', async () => {
  let geminiCalled = false;
  setGeminiClientFactory(() => ({
    models: {
      generateContent: async () => {
        geminiCalled = true;
        return { text: '{}' };
      },
    },
  }));

  const emptyNote = new Note({ _id: noteId, deck: deckId, owner: userId, title: 'Empty', content: '   ' });
  stubAuthAndNote(emptyNote);

  const res = await fetch(`${base}/api/ai/notes/${noteId}/summary`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
  });
  assert.equal(res.status, 400);
  assert.equal(geminiCalled, false);
});

test('POST /api/ai/notes/:noteId/summary saves and regenerates summary', async () => {
  let saves = 0;
  const noteDoc = new Note({
    _id: noteId,
    deck: deckId,
    owner: userId,
    title: 'Biology',
    content: 'Mitochondria make ATP and the nucleus stores DNA.',
  });
  noteDoc.save = async () => {
    saves += 1;
    return noteDoc;
  };
  stubAuthAndNote(noteDoc);

  setGeminiClientFactory(() => ({
    models: {
      generateContent: async () => ({ text: JSON.stringify(makeFakeSummary()) }),
    },
  }));

  const first = await fetch(`${base}/api/ai/notes/${noteId}/summary`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
  });
  assert.equal(first.status, 200);
  const firstBody = await first.json();
  assert.equal(firstBody.summary.overview, 'Cells are the basic unit of life.');
  assert.equal(firstBody.summary.keyDefinitions.length, 1);

  const second = await fetch(`${base}/api/ai/notes/${noteId}/summary`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
  });
  assert.equal(second.status, 200);
  assert.equal(saves, 2);
});

test('flashcard regeneration preserves old cards when Gemini fails, replaces when it succeeds', async () => {
  const noteDoc = new Note({
    _id: noteId,
    deck: deckId,
    owner: userId,
    title: 'Biology',
    content: 'ATP is energy. Nucleus holds DNA.',
  });
  stubAuthAndNote(noteDoc);

  const oldCardId = new mongoose.Types.ObjectId();
  let deletedFilter = null;
  let insertedDocs = null;

  Flashcard.find = () => ({
    select: async () => [{ _id: oldCardId }],
    sort: async () => [{ id: oldCardId.toString(), question: 'Old?', answer: 'Yes.' }],
  });
  Flashcard.insertMany = async (docs) => {
    insertedDocs = docs;
    return docs.map((d) => new Flashcard(d));
  };
  Flashcard.deleteMany = async (filter) => {
    deletedFilter = filter;
    return { deletedCount: 1 };
  };

  // Failure case: must NOT delete old flashcards.
  setGeminiClientFactory(() => ({
    models: {
      generateContent: async () => {
        const err = new Error('RESOURCE_EXHAUSTED');
        err.status = 429;
        throw err;
      },
    },
  }));

  const failRes = await fetch(`${base}/api/ai/notes/${noteId}/flashcards`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
  });
  assert.equal(failRes.status, 429);
  assert.equal(deletedFilter, null);

  // Success case: inserts deduplicated cards then deletes previous ids.
  setGeminiClientFactory(() => ({
    models: {
      generateContent: async () => ({ text: JSON.stringify(makeFakeFlashcards()) }),
    },
  }));

  const okRes = await fetch(`${base}/api/ai/notes/${noteId}/flashcards`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
  });
  assert.equal(okRes.status, 201);
  const okBody = await okRes.json();
  assert.equal(okBody.flashcards.length, 2);
  assert.equal(insertedDocs.length, 2);
  assert.deepEqual(deletedFilter._id.$in, [oldCardId]);

  const getRes = await fetch(`${base}/api/ai/notes/${noteId}/flashcards`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  assert.equal(getRes.status, 200);
});

test('POST /api/ai/notes/:noteId/quizzes hides correctIndex and explanation before submission', async () => {
  const noteDoc = new Note({
    _id: noteId,
    deck: deckId,
    owner: userId,
    title: 'Biology',
    content: 'Mitochondria produce ATP. Nucleus stores DNA.',
  });
  stubAuthAndNote(noteDoc);

  Quiz.create = async (data) => new Quiz({ _id: quizId, ...data });

  setGeminiClientFactory(() => ({
    models: {
      generateContent: async () => ({ text: JSON.stringify(makeFakeQuiz()) }),
    },
  }));

  const res = await fetch(`${base}/api/ai/notes/${noteId}/quizzes`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
  });
  assert.equal(res.status, 201);
  const { quiz } = await res.json();
  assert.equal(quiz.questions.length, 2);
  for (const q of quiz.questions) {
    assert.equal('correctIndex' in q, false);
    assert.equal('explanation' in q, false);
  }
});

test('scoreQuizAttempt handles full, incomplete, and invalid submissions', () => {
  const questions = makeFakeQuiz().questions;
  assert.deepEqual(scoreQuizAttempt(questions, [1, 0]), { normalizedAnswers: [1, 0], score: 2 });
  assert.deepEqual(scoreQuizAttempt(questions, [1]), { normalizedAnswers: [1, null], score: 1 });
  assert.throws(() => scoreQuizAttempt(questions, 'not-an-array'), (err) => err.status === 400);
  assert.throws(() => scoreQuizAttempt(questions, [5, 0]), (err) => err.status === 400);
  assert.throws(() => scoreQuizAttempt(questions, [0, 0, 0]), (err) => err.status === 400);
});

test('quiz submit enforces ownership, computes score, prevents resubmission, and reveals explanations', async () => {
  const quizDoc = new Quiz({
    _id: quizId,
    owner: userId,
    deck: deckId,
    note: noteId,
    title: 'Biology Quiz',
    questions: makeFakeQuiz().questions,
    totalQuestions: 2,
  });
  quizDoc.save = async () => quizDoc;

  User.findById = async () => mockUser;
  Quiz.findOne = async (filter) =>
    String(filter._id) === quizId.toString() && String(filter.owner) === userId.toString()
      ? quizDoc
      : null;

  // Submit with 1 correct, 1 unanswered
  const submitRes = await fetch(`${base}/api/quizzes/${quizId}/submit`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ answers: [1] }),
  });
  assert.equal(submitRes.status, 200);
  const { result } = await submitRes.json();
  assert.equal(result.score, 1);
  assert.equal(result.totalQuestions, 2);
  assert.equal(result.percentage, 50);
  assert.equal(result.questions[0].correctIndex, 1);
  assert.ok(result.questions[0].explanation);
  assert.equal(result.questions[1].selectedIndex, null);
  assert.equal(result.questions[1].isCorrect, false);

  // Repeated submission rejected with 409
  const repeatRes = await fetch(`${base}/api/quizzes/${quizId}/submit`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ answers: [1, 0] }),
  });
  assert.equal(repeatRes.status, 409);

  // Invalid quiz ID returns 404
  const badRes = await fetch(`${base}/api/quizzes/bad-id/submit`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ answers: [0, 0] }),
  });
  assert.equal(badRes.status, 404);
});

test('GET /api/quizzes/history returns user-scoped submitted quizzes', async () => {
  User.findById = async () => mockUser;
  let capturedFilter = null;
  Quiz.find = (filter) => {
    capturedFilter = filter;
    return {
      sort: () => ({
        limit: async () => [
          {
            _id: quizId,
            deck: deckId,
            note: noteId,
            title: 'Biology Quiz',
            score: 2,
            totalQuestions: 2,
            submittedAt: new Date('2026-12-31T00:00:00Z'),
          },
        ],
      }),
    };
  };

  const res = await fetch(`${base}/api/quizzes/history`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  assert.equal(res.status, 200);
  const { history } = await res.json();
  assert.equal(String(capturedFilter.owner), userId.toString());
  assert.deepEqual(capturedFilter.submittedAt, { $ne: null });
  assert.equal(history.length, 1);
  assert.equal(history[0].percentage, 100);
});
