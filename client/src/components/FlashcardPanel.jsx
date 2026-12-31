import { useCallback, useEffect, useState } from 'react';
import { apiRequest } from '../lib/api.js';

export default function FlashcardPanel({ note }) {
  const [cards, setCards] = useState([]);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState('');
  const [currentIndex, setCurrentIndex] = useState(0);
  const [revealed, setRevealed] = useState(false);

  const loadFlashcards = useCallback(async () => {
    if (!note) return;
    setLoading(true);
    setError('');
    try {
      const data = await apiRequest(`/api/ai/notes/${note.id}/flashcards`);
      setCards(data.flashcards || []);
      setCurrentIndex(0);
      setRevealed(false);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [note]);

  useEffect(() => {
    loadFlashcards();
  }, [loadFlashcards]);

  async function handleGenerate() {
    if (generating || !note) return;
    setGenerating(true);
    setError('');
    try {
      const data = await apiRequest(`/api/ai/notes/${note.id}/flashcards`, {
        method: 'POST',
      });
      setCards(data.flashcards || []);
      setCurrentIndex(0);
      setRevealed(false);
    } catch (err) {
      setError(err.message);
    } finally {
      setGenerating(false);
    }
  }

  function goPrev() {
    setCurrentIndex((i) => Math.max(0, i - 1));
    setRevealed(false);
  }

  function goNext() {
    setCurrentIndex((i) => Math.min(cards.length - 1, i + 1));
    setRevealed(false);
  }

  const currentCard = cards[currentIndex];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold text-slate-900">Flashcards</h3>
          <p className="text-xs text-slate-500">
            Click or tap a card to reveal the answer.
          </p>
        </div>

        <button
          type="button"
          onClick={handleGenerate}
          disabled={generating}
          className="rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-medium text-white transition hover:bg-indigo-700 disabled:opacity-60"
        >
          {generating
            ? 'Generating...'
            : cards.length > 0
              ? 'Regenerate flashcards'
              : 'Generate Flashcards'}
        </button>
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700">
          {error}
        </div>
      )}

      {loading ? (
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-6 text-center text-sm text-slate-500">
          Loading saved flashcards...
        </div>
      ) : generating && cards.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-6 text-center text-sm text-slate-500">
          Generating flashcards with Gemini AI...
        </div>
      ) : cards.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-6 text-center">
          <p className="text-sm text-slate-600">No flashcards for this note yet.</p>
          <p className="mt-1 text-xs text-slate-500">
            Click &ldquo;Generate Flashcards&rdquo; to create 10–15 study cards.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          <button
            type="button"
            onClick={() => setRevealed((r) => !r)}
            className="w-full rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm transition hover:border-indigo-300 focus:outline-none focus:ring-2 focus:ring-indigo-200"
          >
            <span className="inline-block rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-medium text-indigo-700">
              {revealed ? 'Answer' : 'Question'}
            </span>
            <p className="mt-4 text-lg font-medium leading-relaxed text-slate-900">
              {revealed ? currentCard.answer : currentCard.question}
            </p>
            <p className="mt-5 text-xs text-slate-400">
              {revealed ? 'Click to show question' : 'Click to reveal answer'}
            </p>
          </button>

          <div className="flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={goPrev}
              disabled={currentIndex === 0}
              className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-40"
            >
              ← Previous
            </button>

            <span className="text-sm font-medium text-slate-600">
              Card {currentIndex + 1} of {cards.length}
            </span>

            <button
              type="button"
              onClick={goNext}
              disabled={currentIndex >= cards.length - 1}
              className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-40"
            >
              Next →
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
