import { Router } from 'express';
import { ACTIVITY_TYPES, StudyActivity } from '../models/StudyActivity.js';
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
    return res.json({
      activity: page,
      nextBefore: found.length > PAGE_SIZE ? page[page.length - 1].occurredAt : null,
    });
  } catch (err) {
    return next(err);
  }
});

export default router;
