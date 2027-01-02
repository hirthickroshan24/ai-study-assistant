import { Router } from 'express';
import { Flashcard } from '../models/Flashcard.js';
import { Deck } from '../models/Deck.js';
import { requireAuth } from '../middleware/auth.js';
import { recordActivity } from '../lib/activity.js';
import { RATINGS, scheduleReview } from '../lib/spacedRepetition.js';

const router = Router();
router.use(requireAuth);

const isObjectId = (value) => typeof value === 'string' && /^[a-f\d]{24}$/i.test(value);
const MAX_QUEUE = 100;

/** Adds deck titles to cards so lists can show where each card comes from. */
async function withDeckTitles(cards, owner) {
  const ids = [...new Set(cards.map((c) => c.deck.toString()))];
  const decks = ids.length ? await Deck.find({ _id: { $in: ids }, owner }).select('title') : [];
  const titles = new Map(decks.map((d) => [d._id.toString(), d.title]));
  return cards.map((card) => ({ ...card.toJSON(), deckTitle: titles.get(card.deck.toString()) ?? '' }));
}

/** Builds the base filter: always scoped to the user, optionally to one of their decks. */
function scopedFilter(req, res) {
  const filter = { owner: req.user._id };
  const { deckId } = req.query;
  if (deckId !== undefined) {
    if (!isObjectId(deckId)) {
      res.status(400).json({ error: 'deckId is not valid' });
      return null;
    }
    filter.deck = deckId;
  }
  return filter;
}

// GET /api/flashcards/due?deckId=  (overdue reviews first, then new cards)
router.get('/due', async (req, res, next) => {
  try {
    const filter = scopedFilter(req, res);
    if (!filter) return undefined;
    const due = await Flashcard.find({ ...filter, dueAt: { $ne: null, $lte: new Date() } })
      .sort({ dueAt: 1 })
      .limit(MAX_QUEUE);
    const fresh =
      due.length < MAX_QUEUE
        ? await Flashcard.find({ ...filter, dueAt: null }).sort({ createdAt: 1 }).limit(MAX_QUEUE - due.length)
        : [];
    return res.json({ flashcards: await withDeckTitles([...due, ...fresh], req.user._id) });
  } catch (err) {
    return next(err);
  }
});

// GET /api/flashcards/bookmarked?deckId=
router.get('/bookmarked', async (req, res, next) => {
  try {
    const filter = scopedFilter(req, res);
    if (!filter) return undefined;
    const cards = await Flashcard.find({ ...filter, bookmarked: true }).sort({ updatedAt: -1 }).limit(500);
    return res.json({ flashcards: await withDeckTitles(cards, req.user._id) });
  } catch (err) {
    return next(err);
  }
});

// PATCH /api/flashcards/:id  { bookmarked: boolean }
router.patch('/:id', async (req, res, next) => {
  try {
    if (!isObjectId(req.params.id)) return res.status(404).json({ error: 'Flashcard not found' });
    const { bookmarked } = req.body ?? {};
    if (typeof bookmarked !== 'boolean') {
      return res.status(400).json({ error: 'bookmarked must be true or false' });
    }
    const card = await Flashcard.findOneAndUpdate(
      { _id: req.params.id, owner: req.user._id },
      { $set: { bookmarked } },
      { returnDocument: 'after' }
    );
    if (!card) return res.status(404).json({ error: 'Flashcard not found' });
    return res.json({ flashcard: card });
  } catch (err) {
    return next(err);
  }
});

// POST /api/flashcards/:id/review  { rating: "again" | "hard" | "good" | "easy" }
router.post('/:id/review', async (req, res, next) => {
  try {
    if (!isObjectId(req.params.id)) return res.status(404).json({ error: 'Flashcard not found' });
    const rating = req.body?.rating;
    if (!RATINGS.includes(rating)) {
      return res.status(400).json({ error: `rating must be one of: ${RATINGS.join(', ')}` });
    }
    const card = await Flashcard.findOne({ _id: req.params.id, owner: req.user._id });
    if (!card) return res.status(404).json({ error: 'Flashcard not found' });

    Object.assign(card, scheduleReview(card, rating));
    await card.save();

    const deck = await Deck.findOne({ _id: card.deck, owner: req.user._id }).select('title');
    await recordActivity({
      owner: req.user._id,
      type: 'flashcard_reviewed',
      deck: card.deck,
      title: deck?.title ?? '',
    });
    return res.json({ flashcard: card });
  } catch (err) {
    return next(err);
  }
});

export default router;
