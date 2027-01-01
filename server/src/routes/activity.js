import { Router } from 'express';
import { ACTIVITY_TYPES, StudyActivity } from '../models/StudyActivity.js';
import { Quiz } from '../models/Quiz.js';
import { requireAuth } from '../middleware/auth.js';

const router = Router();
router.use(requireAuth);

const PAGE_SIZE = 30;

// GET /api/activity?type=&before=<ISO date>
router.get('/', async (req, res, next) => {
  try {
    const filter = { owner: req.user._id };
    const { type, before } = req.query;
    if (type !== undefined) {
      if (!ACTIVITY_TYPES.includes(type)) return res.status(400).json({ error: 'Unknown activity type' });
      filter.type = type;
    }
    if (before !== undefined) {
      const date = new Date(String(before));
      if (Number.isNaN(date.getTime())) return res.status(400).json({ error: 'before must be a date' });
      filter.occurredAt = { $lt: date };
    }
    const found = await StudyActivity.find(filter).sort({ occurredAt: -1 }).limit(PAGE_SIZE + 1);
    const page = found.slice(0, PAGE_SIZE);
    // A quiz is removed with its deck or note. History stays, but must not link to it.
    const quizIds = page.filter((item) => item.quiz).map((item) => item.quiz);
    const existing = quizIds.length
      ? await Quiz.find({ _id: { $in: quizIds }, owner: req.user._id }).select('_id')
      : [];
    const alive = new Set(existing.map((q) => q._id.toString()));
    return res.json({
      activity: page.map((item) => {
        const json = item.toJSON();
        return { ...json, quizId: alive.has(json.quizId) ? json.quizId : null };
      }),
      nextBefore: found.length > PAGE_SIZE ? page[page.length - 1].occurredAt : null,
    });
  } catch (err) {
    return next(err);
  }
});

export default router;
