import { Router } from 'express';
import { Quiz } from '../models/Quiz.js';
import { requireAuth } from '../middleware/auth.js';
import { InputError } from '../lib/noteText.js';
import { recordActivity } from '../lib/activity.js';
import { scoreQuizAttempt } from '../services/aiService.js';

const router = Router();
router.use(requireAuth);

const isObjectId = (value) => /^[a-f\d]{24}$/i.test(value);

// GET /api/quizzes/history
// Returns the authenticated user's submitted quiz attempts (newest first).
router.get('/history', async (req, res, next) => {
  try {
    const quizzes = await Quiz.find({
      owner: req.user._id,
      submittedAt: { $ne: null },
    })
      .sort({ submittedAt: -1 })
      .limit(50);

    const history = quizzes.map((q) => ({
      id: q._id.toString(),
      deckId: q.deck.toString(),
      noteId: q.note.toString(),
      title: q.title,
      score: q.score,
      totalQuestions: q.totalQuestions,
      percentage: q.totalQuestions > 0 ? Math.round((q.score / q.totalQuestions) * 100) : 0,
      submittedAt: q.submittedAt,
    }));

    return res.json({ history });
  } catch (err) {
    return next(err);
  }
});

// GET /api/quizzes/:quizId
// Review a past attempt. Only submitted quizzes are returned, so answers stay hidden before that.
router.get('/:quizId', async (req, res, next) => {
  try {
    if (!isObjectId(req.params.quizId)) return res.status(404).json({ error: 'Quiz not found' });
    const quiz = await Quiz.findOne({ _id: req.params.quizId, owner: req.user._id });
    if (!quiz || !quiz.submittedAt) return res.status(404).json({ error: 'Quiz not found' });
    return res.json({ result: quiz.toResultJSON() });
  } catch (err) {
    return next(err);
  }
});

// POST /api/quizzes/:quizId/submit  { answers: [0..3 | null] }
router.post('/:quizId/submit', async (req, res, next) => {
  try {
    if (!isObjectId(req.params.quizId)) {
      return res.status(404).json({ error: 'Quiz not found' });
    }

    const quiz = await Quiz.findOne({ _id: req.params.quizId, owner: req.user._id });
    if (!quiz) return res.status(404).json({ error: 'Quiz not found' });

    if (quiz.submittedAt) {
      return res.status(409).json({ error: 'This quiz has already been submitted' });
    }

    const { normalizedAnswers, score } = scoreQuizAttempt(quiz.questions, req.body?.answers);

    quiz.answers = normalizedAnswers;
    quiz.score = score;
    quiz.submittedAt = new Date();
    await quiz.save();
    await recordActivity({
      owner: req.user._id,
      type: 'quiz_submitted',
      deck: quiz.deck,
      quiz: quiz._id,
      title: quiz.title,
      score,
      total: quiz.totalQuestions,
    });

    return res.json({ result: quiz.toResultJSON() });
  } catch (err) {
    if (err instanceof InputError) return res.status(err.status).json({ error: err.message });
    if (err?.name === 'ValidationError') return res.status(400).json({ error: err.message });
    return next(err);
  }
});

export default router;
