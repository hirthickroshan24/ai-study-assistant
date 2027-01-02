import { useState } from 'react';
import { Link } from 'react-router-dom';
import BookmarkButton from '../components/BookmarkButton.jsx';
import { Alert, Badge, Button, EmptyState, Loading, PageHeader, inputClass } from '../components/ui.jsx';
import { useApi } from '../hooks/useApi.js';

export default function BookmarksPage() {
  const { data, loading, error: loadError, reload, setData } = useApi('/api/flashcards/bookmarked');
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(() => new Set());
  const [error, setError] = useState('');

  const cards = data?.flashcards ?? [];
  const needle = query.trim().toLowerCase();
  const visible = cards.filter((c) => [c.question, c.answer, c.deckTitle].some((t) => t.toLowerCase().includes(needle)));

  function toggle(id) {
    setOpen((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }

  return (
    <>
      <PageHeader title="Bookmarks" subtitle="The flashcards you marked as important." />
      <Alert className="mb-4" onRetry={loadError ? reload : undefined}>{error || loadError}</Alert>
      {!data ? (
        loading && <Loading label="Loading bookmarks..." />
      ) : cards.length === 0 ? (
        <EmptyState icon="bookmark" title="No bookmarks yet" action={<Button variant="secondary" to="/decks">Go to decks</Button>}>
          Tap the bookmark icon on any flashcard to save it here.
        </EmptyState>
      ) : (
        <>
          <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search bookmarks..." aria-label="Search bookmarks" className={`${inputClass} mb-4`} />
          {visible.length === 0 && <EmptyState icon="search" title="No bookmarks match" />}
          <ul className="space-y-3">
            {visible.map((card) => (
              <li key={card.id} className="animate-rise rounded-2xl border border-slate-200 bg-white p-4 shadow-card sm:p-5">
                <div className="flex items-start justify-between gap-3">
                  <p className="min-w-0 break-words text-sm font-semibold text-slate-900">{card.question}</p>
                  <BookmarkButton
                    card={card}
                    onError={setError}
                    onChange={() => setData((d) => ({ flashcards: d.flashcards.filter((c) => c.id !== card.id) }))}
                  />
                </div>
                {open.has(card.id) && <p className="mt-2 animate-fade break-words rounded-xl bg-indigo-50/60 p-3 text-sm text-slate-700">{card.answer}</p>}
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <Button variant="secondary" size="sm" onClick={() => toggle(card.id)} aria-expanded={open.has(card.id)}>
                    {open.has(card.id) ? 'Hide answer' : 'Show answer'}
                  </Button>
                  <Link to={`/decks/${card.deckId}`} className="tap inline-flex items-center"><Badge tone="indigo" className="!rounded-lg">{card.deckTitle || 'Deck'}</Badge></Link>
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  );
}
