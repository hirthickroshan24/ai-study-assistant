import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import BookmarkButton from '../components/BookmarkButton.jsx';
import FlipCard from '../components/FlipCard.jsx';
import { Alert, Badge, Button, EmptyState, Loading, PageHeader, ProgressBar, inputClass } from '../components/ui.jsx';
import { useApi } from '../hooks/useApi.js';
import { apiRequest } from '../lib/api.js';
import { plural } from '../lib/format.js';

const RATINGS = [
  ['again', 'Again', 'Forgot it', 'border-red-200 text-red-700 hover:bg-red-50'],
  ['hard', 'Hard', 'Struggled', 'border-amber-200 text-amber-800 hover:bg-amber-50'],
  ['good', 'Good', 'Recalled it', 'border-indigo-200 text-indigo-700 hover:bg-indigo-50'],
  ['easy', 'Easy', 'Instantly', 'border-emerald-200 text-emerald-700 hover:bg-emerald-50'],
];

function Session({ cards: initial, onRestart }) {
  const [queue, setQueue] = useState(initial);
  const [revealed, setRevealed] = useState(false);
  const [reviews, setReviews] = useState(0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const card = queue[0];
  const remaining = new Set(queue.map((c) => c.id)).size;
  const completed = initial.length - remaining;

  async function rate(rating) {
    if (saving || !card || !revealed) return;
    setSaving(true);
    setError('');
    try {
      const data = await apiRequest(`/api/flashcards/${card.id}/review`, { method: 'POST', body: { rating } });
      const updated = { ...card, ...data.flashcard };
      // "Again" keeps the card in this session.
      setQueue(([, ...rest]) => (rating === 'again' ? [...rest, updated] : rest));
      setReviews((n) => n + 1);
      setRevealed(false);
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  useEffect(() => {
    function onKey(e) {
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey || e.target.closest('input, select, textarea')) return;
      // A focused button or link already handles Space itself.
      if (e.key === ' ' && !e.target.closest('button, a')) {
        e.preventDefault();
        setRevealed((r) => !r);
      }
      const rating = RATINGS[Number(e.key) - 1];
      if (rating) rate(rating[0]);
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  if (!card) {
    return (
      <EmptyState icon="check" title="Session complete" action={<Button variant="secondary" onClick={onRestart}>Check for more cards</Button>}>
        You reviewed {plural(initial.length, 'card')} with {plural(reviews, 'rating')}. Each one is scheduled for later.
      </EmptyState>
    );
  }

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <div className="flex justify-between text-xs font-medium text-slate-500">
        <span>{completed} of {initial.length} done</span>
        <span>{plural(remaining, 'card')} left</span>
      </div>
      <ProgressBar value={completed} max={initial.length} label="Session progress" />
      <Alert>{error}</Alert>
      <div className="flex items-center justify-between gap-3">
        <Badge tone="indigo">{card.deckTitle || 'Deck'}</Badge>
        <BookmarkButton
          key={card.id}
          card={card}
          onError={setError}
          onChange={(u) => setQueue((q) => q.map((c) => (c.id === u.id ? { ...c, bookmarked: u.bookmarked } : c)))}
        />
      </div>
      <FlipCard card={card} revealed={revealed} onFlip={() => setRevealed((r) => !r)} />
      {revealed ? (
        <div className="grid animate-rise grid-cols-2 gap-2 sm:grid-cols-4">
          {RATINGS.map(([key, label, hint, style]) => (
            <button key={key} type="button" disabled={saving} onClick={() => rate(key)} className={`rounded-xl border bg-white px-3 py-3 text-sm font-semibold transition active:scale-[0.98] disabled:opacity-50 ${style}`}>
              {label}
              <span className="block text-xs font-normal opacity-80">{hint}</span>
            </button>
          ))}
        </div>
      ) : (
        <Button size="lg" className="w-full" onClick={() => setRevealed(true)}>Show answer</Button>
      )}
      <p className="hidden text-center text-xs text-slate-400 sm:block">Keyboard: Space flips the card, 1–4 rates it.</p>
    </div>
  );
}

export default function ReviewPage() {
  const [params, setParams] = useSearchParams();
  const deckId = params.get('deck') ?? '';
  const decks = useApi('/api/decks');
  const due = useApi(`/api/flashcards/due${deckId ? `?deckId=${encodeURIComponent(deckId)}` : ''}`);
  const [round, setRound] = useState(0);

  return (
    <>
      <PageHeader
        title="Review"
        subtitle="Spaced repetition: cards you find hard come back sooner."
        actions={
          <select value={deckId} onChange={(e) => setParams(e.target.value ? { deck: e.target.value } : {})} aria-label="Deck to review" className={`${inputClass} sm:w-64`}>
            <option value="">All decks</option>
            {decks.data?.decks.map((d) => <option key={d.id} value={d.id}>{d.title}</option>)}
          </select>
        }
      />
      <Alert className="mb-4" onRetry={due.reload}>{due.error}</Alert>
      {due.loading ? (
        <Loading label="Finding cards to review..." rows={2} />
      ) : due.data?.flashcards.length ? (
        <Session
          key={`${deckId}-${round}`}
          cards={due.data.flashcards}
          onRestart={() => {
            setRound((r) => r + 1);
            due.reload();
          }}
        />
      ) : (
        !due.error && (
          <EmptyState icon="check" title="Nothing due right now" action={<Button variant="secondary" to="/decks">Go to decks</Button>}>
            Generate flashcards from a note, or come back when your next cards are due.
          </EmptyState>
        )
      )}
    </>
  );
}
