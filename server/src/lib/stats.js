import { computeStreaks, dayKeyFormatter, shiftDay } from './dates.js';
import { cardStage } from './spacedRepetition.js';

export const CHART_DAYS = 14;

/** Turns raw documents into the dashboard numbers. Pure, so it is easy to test. */
export function buildStats({ activities, cards, quizzes, deckCount, noteCounts, goal, timeZone, now = new Date() }) {
  const dayKey = dayKeyFormatter(timeZone);
  const today = dayKey(now);

  const perDay = new Map();
  let cardsReviewed = 0;
  for (const item of activities) {
    const key = dayKey(item.occurredAt);
    const day = perDay.get(key) ?? { reviews: 0, quizzes: 0, other: 0 };
    if (item.type === 'flashcard_reviewed') {
      day.reviews += item.count;
      cardsReviewed += item.count;
    } else if (item.type === 'quiz_submitted') {
      day.quizzes += 1;
    } else {
      day.other += 1;
    }
    perDay.set(key, day);
  }

  const daily = [];
  for (let offset = CHART_DAYS - 1; offset >= 0; offset--) {
    const date = shiftDay(today, -offset);
    daily.push({ date, ...(perDay.get(date) ?? { reviews: 0, quizzes: 0, other: 0 }) });
  }

  const mastery = { new: 0, learning: 0, mastered: 0 };
  const decks = {};
  const deckEntry = (id) =>
    (decks[id] ??= { notes: 0, cards: 0, due: 0, mastered: 0, quizzes: 0, averageScore: null });
  for (const { _id, count } of noteCounts) deckEntry(String(_id)).notes = count;

  let due = 0;
  for (const card of cards) {
    const stage = cardStage(card);
    mastery[stage] += 1;
    const entry = deckEntry(String(card.deck));
    entry.cards += 1;
    if (stage === 'mastered') entry.mastered += 1;
    if (!card.dueAt || card.dueAt <= now) {
      entry.due += 1;
      due += 1;
    }
  }

  const percent = (q) => (q.totalQuestions > 0 ? (q.score / q.totalQuestions) * 100 : 0);
  const average = (list) =>
    list.length ? Math.round(list.reduce((sum, q) => sum + percent(q), 0) / list.length) : null;
  const byDeck = new Map();
  for (const quiz of quizzes) {
    const id = String(quiz.deck);
    byDeck.set(id, [...(byDeck.get(id) ?? []), quiz]);
  }
  for (const [id, list] of byDeck) {
    Object.assign(deckEntry(id), { quizzes: list.length, averageScore: average(list) });
  }

  const todayCounts = perDay.get(today) ?? { reviews: 0, quizzes: 0 };

  return {
    totals: {
      decks: deckCount,
      notes: noteCounts.reduce((sum, n) => sum + n.count, 0),
      flashcards: cards.length,
      quizzesTaken: quizzes.length,
      averageScore: average(quizzes),
      cardsReviewed,
    },
    due,
    mastery,
    streak: computeStreaks(perDay.keys(), today),
    goal,
    today: { date: today, flashcards: todayCounts.reviews, quizzes: todayCounts.quizzes },
    daily,
    decks,
  };
}
