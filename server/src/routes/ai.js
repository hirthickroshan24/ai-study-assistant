import { Router } from 'express';
import { Note } from '../models/Note.js';
import { Deck } from '../models/Deck.js';
import { Flashcard } from '../models/Flashcard.js';
import { Quiz } from '../models/Quiz.js';
import { requireAuth } from '../middleware/auth.js';
import { InputError } from '../lib/noteText.js';
import { recordActivity } from '../lib/activity.js';
import { GeminiServiceError } from '../services/gemini.js';
import {
  assertNonEmptyNoteText,
  generateNoteFlashcards,
  generateNoteQuiz,
} from '../services/aiService.js';
import { generateQuickSummary } from '../services/studyService.js';
import { runAsAiUser } from '../services/aiUsage.js';
import { materialRoutes } from './materials.js';

const router = Router();
router.use(requireAuth);
// Only POST requests call Gemini: limit them per minute and count their calls per day.
router.use((req, res, next) => {
  if (req.method !== 'POST') return next();
  return req.app.locals.aiRateLimit(req, res, (err) => (err ? next(err) : runAsAiUser(req.user.id, next)));
});

const isObjectId = (value) => /^[a-f\d]{24}$/i.test(value);

function handleKnownError(err, res, next) {
  if (err instanceof InputError || err instanceof GeminiServiceError) {
    return res.status(err.status).json({ error: err.message });
  }
  if (err?.name === 'ValidationError') {
    return res.status(400).json({ error: err.message });
  }
  return next(err);
}

/** Loads a note strictly scoped to the authenticated user and verifies deck ownership. */
async function loadOwnedNote(noteId, userId) {
  if (!isObjectId(noteId)) return null;
  const note = await Note.findOne({ _id: noteId, owner: userId });
  if (!note) return null;
  const deckExists = await Deck.exists({ _id: note.deck, owner: userId });
  if (!deckExists) return null;
  return note;
}

const PROGRESS_FIELDS = ['bookmarked', 'ease', 'intervalDays', 'repetitions', 'lapses', 'dueAt', 'lastReviewedAt'];
const questionKey = (text) => String(text ?? '').toLowerCase().replace(/\s+/g, ' ').trim();

/** Keeps bookmarks and review schedule for regenerated cards whose question is unchanged. */
function carryOverProgress(newCards, oldCards) {
  const byQuestion = new Map(oldCards.map((card) => [questionKey(card.question), card]));
  for (const card of newCards) {
    const old = byQuestion.get(questionKey(card.question));
    if (!old) continue;
    for (const field of PROGRESS_FIELDS) {
      if (old[field] !== undefined) card[field] = old[field];
    }
  }
}

// POST /api/ai/notes/:noteId/summary
router.post('/notes/:noteId/summary', async (req, res, next) => {
  try {
    const note = await loadOwnedNote(req.params.noteId, req.user._id);
    if (!note) return res.status(404).json({ error: 'Note not found' });

    assertNonEmptyNoteText(note.content);
    const summary = await generateQuickSummary(note.content);

    note.aiSummary = summary;
    await note.save();
    await recordActivity({ owner: req.user._id, type: 'summary_generated', deck: note.deck, title: note.title });

    return res.json({ summary: note.aiSummary, note });
  } catch (err) {
    return handleKnownError(err, res, next);
  }
});

// POST /api/ai/notes/:noteId/flashcards
// Generates & validates ALL new flashcards BEFORE deleting previous ones (safe regeneration).
router.post('/notes/:noteId/flashcards', async (req, res, next) => {
  try {
    const note = await loadOwnedNote(req.params.noteId, req.user._id);
    if (!note) return res.status(404).json({ error: 'Note not found' });

    assertNonEmptyNoteText(note.content);
    const generated = await generateNoteFlashcards(note.content);

    const docsToInsert = generated.map((card) => ({
      owner: req.user._id,
      deck: note.deck,
      note: note._id,
      question: card.question,
      answer: card.answer,
    }));

    // Safe swap: insert new cards only after generation & validation succeeded.
    const previous = await Flashcard.find({ note: note._id, owner: req.user._id }).select(
      '_id question bookmarked ease intervalDays repetitions lapses dueAt lastReviewedAt'
    );
    const previousIds = previous.map((doc) => doc._id);
    carryOverProgress(docsToInsert, previous);

    const inserted = await Flashcard.insertMany(docsToInsert);

    if (previousIds.length > 0) {
      await Flashcard.deleteMany({ _id: { $in: previousIds }, owner: req.user._id });
    }

    await recordActivity({
      owner: req.user._id,
      type: 'flashcards_generated',
      deck: note.deck,
      title: note.title,
      count: inserted.length,
    });

    return res.status(201).json({ flashcards: inserted });
  } catch (err) {
    return handleKnownError(err, res, next);
  }
});

// GET /api/ai/notes/:noteId/flashcards
router.get('/notes/:noteId/flashcards', async (req, res, next) => {
  try {
    const note = await loadOwnedNote(req.params.noteId, req.user._id);
    if (!note) return res.status(404).json({ error: 'Note not found' });

    const flashcards = await Flashcard.find({ note: note._id, owner: req.user._id }).sort({
      createdAt: 1,
    });
    return res.json({ flashcards });
  } catch (err) {
    return handleKnownError(err, res, next);
  }
});

// POST /api/ai/notes/:noteId/quizzes
// Returns public quiz JSON WITHOUT correctIndex or explanation.
router.post('/notes/:noteId/quizzes', async (req, res, next) => {
  try {
    const note = await loadOwnedNote(req.params.noteId, req.user._id);
    if (!note) return res.status(404).json({ error: 'Note not found' });

    assertNonEmptyNoteText(note.content);
    const questions = await generateNoteQuiz(note.content);

    const quiz = await Quiz.create({
      owner: req.user._id,
      deck: note.deck,
      note: note._id,
      title: `${note.title} Quiz`.slice(0, 160),
      questions,
      totalQuestions: questions.length,
    });

    return res.status(201).json({ quiz: quiz.toPublicJSON() });
  } catch (err) {
    return handleKnownError(err, res, next);
  }
});

materialRoutes(router, loadOwnedNote, handleKnownError);

export default router;
