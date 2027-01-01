import { useState } from 'react';
import { useApi } from '../hooks/useApi.js';
import { apiRequest } from '../lib/api.js';
import BookmarkButton from './BookmarkButton.jsx';
import FlipCard from './FlipCard.jsx';
import { Alert, Button, EmptyState, Loading, SectionTitle } from './ui.jsx';

export default function FlashcardPanel({ note }) {
  const { data, loading, error: loadError, reload, setData } = useApi(`/api/ai/notes/${note.id}/flashcards`);
  const [generating, setGenerating] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState('');
  const [index, setIndex] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [onlyBookmarked, setOnlyBookmarked] = useState(false);

  const all = data?.flashcards ?? [];
  const cards = onlyBookmarked ? all.filter((c) => c.bookmarked) : all;
  const position = Math.min(index, Math.max(0, cards.length - 1));
  const card = cards[position];
  const hasProgress = all.some((c) => c.bookmarked || c.lastReviewedAt);

  async function generate() {
    setConfirming(false);
    setGenerating(true);
    setError('');
    try {
      const result = await apiRequest(`/api/ai/notes/${note.id}/flashcards`, { method: 'POST' });
      setData({ flashcards: result.flashcards });
      setIndex(0);
      setRevealed(false);
      setOnlyBookmarked(false);
    } catch (err) {
      setError(err.message);
    } finally {
      setGenerating(false);
    }
  }

  function move(step) {
    setIndex(position + step);
    setRevealed(false);
  }

  return (
    <div className="space-y-4">
      <SectionTitle
        title="Flashcards"
        hint={`Browse the cards here. Use Review to rate them and schedule the next repeat.${note.content.length > 30000 ? ' Long note: cards are made from the first 30,000 characters.' : ''}`}
        action={
          all.length > 0 && (
            <div className="flex flex-wrap gap-2">
              <Button size="sm" icon="review" to={`/review?deck=${note.deckId}`}>Review deck</Button>
              <Button variant="secondary" size="sm" icon="sparkle" loading={generating} onClick={() => (hasProgress ? setConfirming(true) : generate())}>
                Regenerate
              </Button>
            </div>
          )
        }
      />
      {confirming && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <span>New cards replace these. Bookmarks and review progress are kept only for questions that stay the same.</span>
          <span className="flex gap-2">
            <Button variant="secondary" size="sm" onClick={() => setConfirming(false)}>Cancel</Button>
            <Button size="sm" onClick={generate}>Regenerate anyway</Button>
          </span>
        </div>
      )}
      <Alert onRetry={loadError ? reload : undefined}>{error || loadError}</Alert>

      {loading && !data ? (
        <Loading label="Loading saved flashcards..." rows={2} />
      ) : all.length === 0 ? (
        generating ? (
          <Loading label="Generating flashcards with Gemini AI..." rows={2} />
        ) : (
          !loadError && (
            <EmptyState icon="decks" title="No flashcards for this note yet" action={<Button icon="sparkle" onClick={generate}>Generate flashcards</Button>}>
              Create 10–15 study cards from this note.
            </EmptyState>
          )
        )
      ) : (
        <div className="space-y-4">
          <label className="flex w-fit items-center gap-2 text-sm text-slate-600">
            <input
              type="checkbox"
              checked={onlyBookmarked}
              onChange={(e) => {
                setOnlyBookmarked(e.target.checked);
                setIndex(0);
                setRevealed(false);
              }}
              className="h-4 w-4 accent-indigo-600"
            />
            Bookmarked only
          </label>
          {!card ? (
            <EmptyState icon="bookmark" title="No bookmarked cards">Turn off the filter and bookmark the cards you want to keep close.</EmptyState>
          ) : (
            <>
              <div className="relative">
                <FlipCard card={card} revealed={revealed} onFlip={() => setRevealed((r) => !r)} />
                <div className="absolute right-3 top-3">
                  <BookmarkButton
                    key={card.id}
                    card={card}
                    onError={setError}
                    onChange={(updated) => setData((d) => ({ flashcards: d.flashcards.map((c) => (c.id === updated.id ? updated : c)) }))}
                  />
                </div>
              </div>
              <div className="flex items-center justify-between gap-3">
                <Button variant="secondary" size="sm" icon="arrowLeft" disabled={position === 0} onClick={() => move(-1)}>Previous</Button>
                <span className="text-sm font-medium text-slate-600">Card {position + 1} of {cards.length}</span>
                <Button variant="secondary" size="sm" disabled={position >= cards.length - 1} onClick={() => move(1)}>Next</Button>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
