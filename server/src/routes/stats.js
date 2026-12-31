import { Router } from 'express';
import { Deck } from '../models/Deck.js';
import { Note } from '../models/Note.js';
import { Flashcard } from '../models/Flashcard.js';
import { Quiz } from '../models/Quiz.js';
import { StudyActivity } from '../models/StudyActivity.js';
import { User } from '../models/User.js';
import { requireAuth } from '../middleware/auth.js';
import { safeTimeZone } from '../lib/dates.js';
import { buildStats } from '../lib/stats.js';

const router = Router();
router.use(requireAuth);

const goalOf = (user) => ({
  flashcards: user.dailyGoal?.flashcards ?? 20,
  quizzes: user.dailyGoal?.quizzes ?? 1,
});

// GET /api/stats  (send X-Timezone so "today" matches the user's clock)
router.get('/', async (req, res, next) => {
  try {
    const owner = req.user._id;
    const [activities, cards, quizzes, deckCount, noteCounts] = await Promise.all([
      StudyActivity.find({ owner }).select('type count occurredAt').lean(),
      Flashcard.find({ owner }).select('deck dueAt intervalDays lastReviewedAt').lean(),
      Quiz.find({ owner, submittedAt: { $ne: null } }).select('deck score totalQuestions').lean(),
      Deck.countDocuments({ owner }),
      Note.aggregate([{ $match: { owner } }, { $group: { _id: '$deck', count: { $sum: 1 } } }]),
    ]);
    return res.json(
      buildStats({
        activities,
        cards,
        quizzes,
        deckCount,
        noteCounts,
        goal: goalOf(req.user),
        timeZone: safeTimeZone(req.get('x-timezone')),
      })
    );
  } catch (err) {
    return next(err);
  }
});

// PUT /api/stats/goal  { flashcards: 0-500, quizzes: 0-50 }
router.put('/goal', async (req, res, next) => {
  try {
    const { flashcards, quizzes } = req.body ?? {};
    const valid = (value, max) => Number.isInteger(value) && value >= 0 && value <= max;
    if (!valid(flashcards, 500) || !valid(quizzes, 50)) {
      return res.status(400).json({ error: 'flashcards must be 0-500 and quizzes 0-50 (whole numbers)' });
    }
    if (flashcards === 0 && quizzes === 0) {
      return res.status(400).json({ error: 'Set at least one goal above zero' });
    }
    await User.updateOne({ _id: req.user._id }, { $set: { dailyGoal: { flashcards, quizzes } } });
    return res.json({ goal: { flashcards, quizzes } });
  } catch (err) {
    return next(err);
  }
});

export default router;
