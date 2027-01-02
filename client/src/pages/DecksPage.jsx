import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import DeckForm from '../components/DeckForm.jsx';
import Icon from '../components/Icon.jsx';
import { Alert, Badge, Button, Card, ConfirmButton, EmptyState, Loading, PageHeader, inputClass } from '../components/ui.jsx';
import { useApi } from '../hooks/useApi.js';
import { apiRequest } from '../lib/api.js';
import { plural, timeAgo } from '../lib/format.js';

const SORTS = {
  recent: ['Recently updated', (a, b) => new Date(b.updatedAt) - new Date(a.updatedAt)],
  title: ['Title A–Z', (a, b) => a.title.localeCompare(b.title)],
  due: ['Most cards due', (a, b, info) => (info[b.id]?.due ?? 0) - (info[a.id]?.due ?? 0)],
};

export default function DecksPage() {
  const list = useApi('/api/decks');
  const stats = useApi('/api/stats');
  const [params, setParams] = useSearchParams();
  const [query, setQuery] = useState('');
  const [subject, setSubject] = useState('');
  const [filter, setFilter] = useState('all');
  const [sort, setSort] = useState('recent');
  const [editingId, setEditingId] = useState(null);
  const [error, setError] = useState('');

  const creating = params.get('new') === '1';
  const setCreating = (open) => setParams(open ? { new: '1' } : {}, { replace: true });

  const decks = list.data?.decks ?? [];
  const info = stats.data?.decks ?? {};
  const subjects = [...new Set(decks.map((d) => d.subject).filter(Boolean))].sort();
  const needle = query.trim().toLowerCase();
  const visible = decks
    .filter((d) => !needle || [d.title, d.description, d.subject].some((t) => t?.toLowerCase().includes(needle)))
    .filter((d) => !subject || d.subject === subject)
    .filter((d) => filter === 'all' || (filter === 'due' ? info[d.id]?.due > 0 : !info[d.id]?.notes))
    .sort((a, b) => SORTS[sort][1](a, b, info));

  async function createDeck(body) {
    const data = await apiRequest('/api/decks', { method: 'POST', body });
    list.setData((prev) => ({ decks: [data.deck, ...(prev?.decks ?? [])] }));
    setCreating(false);
  }

  async function saveDeck(id, body) {
    const data = await apiRequest(`/api/decks/${id}`, { method: 'PATCH', body });
    list.setData((prev) => ({ decks: prev.decks.map((d) => (d.id === id ? data.deck : d)) }));
    setEditingId(null);
  }

  async function deleteDeck(id) {
    setError('');
    try {
      await apiRequest(`/api/decks/${id}`, { method: 'DELETE' });
      list.setData((prev) => ({ decks: prev.decks.filter((d) => d.id !== id) }));
      stats.reload();
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <>
      <PageHeader
        title="Study decks"
        subtitle="Organize your notes by topic or course."
        actions={<Button icon={creating ? 'close' : 'plus'} onClick={() => setCreating(!creating)}>{creating ? 'Close form' : 'New deck'}</Button>}
      />
      <Alert className="mb-4" onRetry={list.error ? list.reload : undefined}>{error || list.error || stats.error}</Alert>

      {creating && (
        <Card className="mb-5 animate-rise">
          <h2 className="mb-4 text-base font-semibold text-slate-900">Create a new study deck</h2>
          <DeckForm submitLabel="Create deck" onSubmit={createDeck} onCancel={() => setCreating(false)} />
        </Card>
      )}

      {decks.length > 0 && (
        <div className="mb-5 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-[1fr_auto_auto_auto]">
          <div className="relative">
            <Icon name="search" className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
            <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search decks..." aria-label="Search decks" className={`${inputClass} pl-9`} />
          </div>
          <select value={subject} onChange={(e) => setSubject(e.target.value)} aria-label="Filter by subject" className={inputClass}>
            <option value="">All subjects</option>
            {subjects.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
          <select value={filter} onChange={(e) => setFilter(e.target.value)} aria-label="Filter by status" className={inputClass}>
            <option value="all">All decks</option>
            <option value="due">Has cards due</option>
            <option value="empty">No notes yet</option>
          </select>
          <select value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Sort decks" className={inputClass}>
            {Object.entries(SORTS).map(([key, [label]]) => <option key={key} value={key}>{label}</option>)}
          </select>
        </div>
      )}

      {!list.data ? (
        list.loading && <Loading label="Loading your decks..." />
      ) : decks.length === 0 ? (
        !creating && (
          <EmptyState icon="decks" title="No study decks yet" action={<Button icon="plus" onClick={() => setCreating(true)}>Create your first deck</Button>}>
            Create a deck, then paste or upload study notes into it.
          </EmptyState>
        )
      ) : visible.length === 0 ? (
        <EmptyState icon="search" title="No decks match" action={<Button variant="secondary" size="sm" onClick={() => { setQuery(''); setSubject(''); setFilter('all'); }}>Clear filters</Button>}>
          Try a different search or filter.
        </EmptyState>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {visible.map((deck) => (
            <article key={deck.id} className={`flex animate-rise flex-col rounded-2xl border border-slate-200 bg-white p-5 shadow-card transition hover:border-indigo-300 hover:shadow-lift ${editingId === deck.id ? 'sm:col-span-2 xl:col-span-3' : ''}`}>
              {editingId === deck.id ? (
                <DeckForm idPrefix={deck.id} initial={deck} submitLabel="Save" onSubmit={(body) => saveDeck(deck.id, body)} onCancel={() => setEditingId(null)} />
              ) : (
                <>
                  <div className="flex-1">
                    <div className="mb-3 flex flex-wrap gap-1.5">
                      {deck.subject && <Badge tone="indigo">{deck.subject}</Badge>}
                      {info[deck.id]?.due > 0 && <Badge tone="amber">{info[deck.id].due} due</Badge>}
                    </div>
                    <Link to={`/decks/${deck.id}`} className="tap block content-center text-base font-semibold text-slate-900 hover:text-indigo-600">{deck.title}</Link>
                    <p className="mt-1.5 line-clamp-2 text-sm text-slate-500">{deck.description || 'No description yet.'}</p>
                    <p className="mt-3 text-xs text-slate-400">
                      {plural(info[deck.id]?.notes ?? 0, 'note')} · {plural(info[deck.id]?.cards ?? 0, 'card')} · updated {timeAgo(deck.updatedAt)}
                    </p>
                  </div>
                  <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
                    <Button size="sm" to={`/decks/${deck.id}`}>Open deck</Button>
                    <div className="flex flex-wrap items-center gap-1">
                      <Button variant="ghost" size="sm" icon="edit" onClick={() => setEditingId(deck.id)} aria-label={`Edit ${deck.title}`} />
                      <ConfirmButton iconOnly label={`Delete ${deck.title}`} question="Delete deck and notes?" onConfirm={() => deleteDeck(deck.id)} />
                    </div>
                  </div>
                </>
              )}
            </article>
          ))}
        </div>
      )}
    </>
  );
}
