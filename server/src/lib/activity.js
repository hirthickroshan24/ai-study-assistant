import { StudyActivity } from '../models/StudyActivity.js';

export const REVIEW_BUCKET_MS = 15 * 60 * 1000;

/**
 * Records a study event. Best-effort: a logging failure never fails the user's request.
 */
export async function recordActivity({ owner, type, deck = null, quiz = null, title = '', score = null, total = null, count = 1 }) {
  try {
    const now = new Date();
    if (type === 'flashcard_reviewed') {
      // Every time zone offset is a multiple of 15 minutes, so buckets never straddle a local day.
      const bucket = Math.floor(now.getTime() / REVIEW_BUCKET_MS);
      await StudyActivity.updateOne(
        { owner, type, deck, bucket },
        { $inc: { count }, $set: { title, occurredAt: now } },
        { upsert: true }
      );
      return;
    }
    await StudyActivity.create({ owner, type, deck, quiz, title: title.slice(0, 200), score, total, count, occurredAt: now });
  } catch (err) {
    console.error('Could not record study activity:', err.message);
  }
}
