import { Router } from 'express';
import { Note } from '../models/Note.js';
import { Deck } from '../models/Deck.js';
import { Flashcard } from '../models/Flashcard.js';
import { Quiz } from '../models/Quiz.js';
import { requireAuth } from '../middleware/auth.js';
import { InputError } from '../lib/noteText.js';
import { GeminiServiceError } from '../services/gemini.js';
import {
  assertNonEmptyNoteText,
  generateNoteFlashcards,
  generateNoteQuiz,
  generateNoteSummary,
} from '../services/aiService.js';

const router = Router();
router.use(requireAuth);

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

// POST /api/ai/notes/:noteId/summary
router.post('/notes/:noteId/summary', async (req, res, next) => {
  try {
    const note = await loadOwnedNote(req.params.noteId, req.user._id);
    if (!note) return res.status(404).json({ error: 'Note not found' });

    assertNonEmptyNoteText(note.content);
    const summary = await generateNoteSummary(note.content);

    note.aiSummary = summary;
    await note.save();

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
    const previousIds = (
      await Flashcard.find({ note: note._id, owner: req.user._id }).select('_id')
    ).map((doc) => doc._id);

    const inserted = await Flashcard.insertMany(docsToInsert);

    if (previousIds.length > 0) {
      await Flashcard.deleteMany({ _id: { $in: previousIds }, owner: req.user._id });
    }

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

export default router;
