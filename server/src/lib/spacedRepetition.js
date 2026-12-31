/**
 * A small SM-2 style scheduler.
 * "again" brings the card back in 10 minutes; the other ratings schedule it days ahead.
 */
export const RATINGS = ['again', 'hard', 'good', 'easy'];
export const MIN_EASE = 1.3;
export const DEFAULT_EASE = 2.5;
export const MAX_INTERVAL_DAYS = 365;
export const MASTERED_INTERVAL_DAYS = 21;
const AGAIN_DELAY_MS = 10 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

export function scheduleReview(card, rating, now = new Date()) {
  if (!RATINGS.includes(rating)) throw new RangeError(`Unknown rating: ${rating}`);

  let ease = card.ease ?? DEFAULT_EASE;
  const previous = card.intervalDays ?? 0;
  const repetitions = card.repetitions ?? 0;
  const lapses = card.lapses ?? 0;

  if (rating === 'again') {
    return {
      ease: Math.max(MIN_EASE, ease - 0.2),
      intervalDays: 0,
      repetitions: 0,
      lapses: lapses + 1,
      dueAt: new Date(now.getTime() + AGAIN_DELAY_MS),
      lastReviewedAt: now,
    };
  }

  let interval;
  if (rating === 'hard') {
    ease = Math.max(MIN_EASE, ease - 0.15);
    interval = previous === 0 ? 1 : Math.max(previous + 1, previous * 1.2);
  } else if (rating === 'good') {
    interval = repetitions === 0 ? 1 : repetitions === 1 ? 3 : Math.max(previous + 1, previous * ease);
  } else {
    ease += 0.15;
    interval = previous === 0 ? 4 : Math.max(previous + 2, previous * ease * 1.3);
  }
  interval = Math.min(MAX_INTERVAL_DAYS, Math.round(interval));

  return {
    ease: Math.round(ease * 100) / 100,
    intervalDays: interval,
    repetitions: repetitions + 1,
    lapses,
    dueAt: new Date(now.getTime() + interval * DAY_MS),
    lastReviewedAt: now,
  };
}

/** "new" (never reviewed), "learning", or "mastered". */
export function cardStage(card) {
  if (!card.lastReviewedAt) return 'new';
  return (card.intervalDays ?? 0) >= MASTERED_INTERVAL_DAYS ? 'mastered' : 'learning';
}
