import { useState } from 'react';
import { apiRequest } from '../lib/api.js';
import Icon from './Icon.jsx';

export default function BookmarkButton({ card, onChange, onError }) {
  const [busy, setBusy] = useState(false);

  async function toggle() {
    setBusy(true);
    try {
      const data = await apiRequest(`/api/flashcards/${card.id}`, { method: 'PATCH', body: { bookmarked: !card.bookmarked } });
      onChange(data.flashcard);
    } catch (err) {
      onError?.(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <button
      type="button"
      onClick={toggle}
      disabled={busy}
      aria-pressed={card.bookmarked}
      aria-label={card.bookmarked ? 'Remove bookmark' : 'Bookmark this card'}
      className={`rounded-lg p-2 transition hover:bg-slate-100 disabled:opacity-50 ${card.bookmarked ? 'text-amber-500' : 'text-slate-400'}`}
    >
      <Icon name="bookmark" filled={card.bookmarked} />
    </button>
  );
}
