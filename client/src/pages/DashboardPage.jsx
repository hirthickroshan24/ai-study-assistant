import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import Navbar from '../components/Navbar.jsx';
import QuizHistoryPanel from '../components/QuizHistoryPanel.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { apiRequest } from '../lib/api.js';

export default function DashboardPage() {
  const { user } = useAuth();
  const [decks, setDecks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Create deck form state
  const [showCreate, setShowCreate] = useState(false);
  const [title, setTitle] = useState('');
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');
  const [creating, setCreating] = useState(false);

  // Inline edit state
  const [editingId, setEditingId] = useState(null);
  const [editTitle, setEditTitle] = useState('');
  const [editSubject, setEditSubject] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [savingId, setSavingId] = useState(null);

  // Inline delete confirmation state
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);
  const [deletingId, setDeletingId] = useState(null);

  const loadDecks = useCallback(async () => {
    setError('');
    try {
      const data = await apiRequest('/api/decks');
      setDecks(data.decks || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDecks();
  }, [loadDecks]);

  async function handleCreateDeck(e) {
    e.preventDefault();
    setError('');
    setCreating(true);
    try {
      const data = await apiRequest('/api/decks', {
        method: 'POST',
        body: { title, subject, description },
      });
      setDecks((prev) => [data.deck, ...prev]);
      setTitle('');
      setSubject('');
      setDescription('');
      setShowCreate(false);
    } catch (err) {
      setError(err.message);
    } finally {
      setCreating(false);
    }
  }

  function startEdit(deck) {
    setConfirmDeleteId(null);
    setEditingId(deck.id);
    setEditTitle(deck.title);
    setEditSubject(deck.subject || '');
    setEditDescription(deck.description || '');
  }

  async function handleSaveEdit(e, deckId) {
    e.preventDefault();
    setError('');
    setSavingId(deckId);
    try {
      const data = await apiRequest(`/api/decks/${deckId}`, {
        method: 'PATCH',
        body: { title: editTitle, subject: editSubject, description: editDescription },
      });
      setDecks((prev) => prev.map((d) => (d.id === deckId ? data.deck : d)));
      setEditingId(null);
    } catch (err) {
      setError(err.message);
    } finally {
      setSavingId(null);
    }
  }

  async function handleDeleteDeck(deckId) {
    setError('');
    setDeletingId(deckId);
    try {
      await apiRequest(`/api/decks/${deckId}`, { method: 'DELETE' });
      setDecks((prev) => prev.filter((d) => d.id !== deckId));
      setConfirmDeleteId(null);
    } catch (err) {
      setError(err.message);
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <Navbar />

      <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
        <div className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">Your Study Decks</h1>
            <p className="mt-1 text-sm text-slate-500">
              Welcome, {user?.name}. Create decks to organize notes and prepare for AI summaries.
            </p>
          </div>

          <button
            type="button"
            onClick={() => setShowCreate((prev) => !prev)}
            className="inline-flex items-center justify-center rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-indigo-700"
          >
            {showCreate ? 'Close form' : '+ New Deck'}
          </button>
        </div>

        {error && (
          <div className="mb-6 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            {error}
          </div>
        )}

        {showCreate && (
          <form
            onSubmit={handleCreateDeck}
            className="mb-8 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"
          >
            <h2 className="mb-4 text-base font-semibold text-slate-900">Create a new study deck</h2>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="deck-title" className="mb-1 block text-sm font-medium text-slate-700">
                  Title *
                </label>
                <input
                  id="deck-title"
                  type="text"
                  required
                  maxLength={120}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Biology Midterm"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-100"
                />
              </div>
              <div>
                <label htmlFor="deck-subject" className="mb-1 block text-sm font-medium text-slate-700">
                  Subject
                </label>
                <input
                  id="deck-subject"
                  type="text"
                  maxLength={80}
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder="e.g. Science"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-100"
                />
              </div>
            </div>

            <div className="mt-4">
              <label htmlFor="deck-desc" className="mb-1 block text-sm font-medium text-slate-700">
                Description
              </label>
              <textarea
                id="deck-desc"
                rows={2}
                maxLength={500}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="What topics does this deck cover?"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-100"
              />
            </div>

            <div className="mt-4 flex items-center gap-3">
              <button
                type="submit"
                disabled={creating}
                className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-indigo-700 disabled:opacity-60"
              >
                {creating ? 'Creating...' : 'Create deck'}
              </button>
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
              >
                Cancel
              </button>
            </div>
          </form>
        )}

        {loading ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
            Loading your decks...
          </div>
        ) : decks.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center">
            <h2 className="text-base font-semibold text-slate-900">No study decks yet</h2>
            <p className="mt-1 text-sm text-slate-500">
              Create your first deck to start pasting or uploading study notes.
            </p>
            <button
              type="button"
              onClick={() => setShowCreate(true)}
              className="mt-4 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-indigo-700"
            >
              + Create your first deck
            </button>
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {decks.map((deck) => (
              <div
                key={deck.id}
                className="flex flex-col rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-indigo-200"
              >
                {editingId === deck.id ? (
                  <form onSubmit={(e) => handleSaveEdit(e, deck.id)} className="space-y-3">
                    <input
                      type="text"
                      required
                      maxLength={120}
                      value={editTitle}
                      onChange={(e) => setEditTitle(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm font-medium focus:border-indigo-500 focus:outline-none"
                      aria-label="Edit deck title"
                    />
                    <input
                      type="text"
                      maxLength={80}
                      value={editSubject}
                      onChange={(e) => setEditSubject(e.target.value)}
                      placeholder="Subject (optional)"
                      className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs focus:border-indigo-500 focus:outline-none"
                      aria-label="Edit deck subject"
                    />
                    <textarea
                      rows={2}
                      maxLength={500}
                      value={editDescription}
                      onChange={(e) => setEditDescription(e.target.value)}
                      placeholder="Description (optional)"
                      className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs focus:border-indigo-500 focus:outline-none"
                      aria-label="Edit deck description"
                    />
                    <div className="flex items-center gap-2 pt-1">
                      <button
                        type="submit"
                        disabled={savingId === deck.id}
                        className="rounded-md bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-700 disabled:opacity-60"
                      >
                        {savingId === deck.id ? 'Saving...' : 'Save'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        className="rounded-md border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
                      >
                        Cancel
                      </button>
                    </div>
                  </form>
                ) : (
                  <>
                    <div className="flex-1">
                      {deck.subject && (
                        <span className="mb-2 inline-block rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-medium text-indigo-700">
                          {deck.subject}
                        </span>
                      )}
                      <Link
                        to={`/decks/${deck.id}`}
                        className="block text-base font-semibold text-slate-900 hover:text-indigo-600"
                      >
                        {deck.title}
                      </Link>
                      <p className="mt-1.5 line-clamp-2 text-sm text-slate-500">
                        {deck.description || 'No description yet.'}
                      </p>
                    </div>

                    <div className="mt-5 border-t border-slate-100 pt-3">
                      {confirmDeleteId === deck.id ? (
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-xs font-medium text-red-700">Delete deck &amp; notes?</span>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50"
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              disabled={deletingId === deck.id}
                              onClick={() => handleDeleteDeck(deck.id)}
                              className="rounded-md bg-red-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-red-700 disabled:opacity-60"
                            >
                              {deletingId === deck.id ? 'Deleting...' : 'Confirm Delete'}
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="flex items-center justify-between">
                          <Link
                            to={`/decks/${deck.id}`}
                            className="text-xs font-medium text-indigo-600 hover:text-indigo-700"
                          >
                            Open deck →
                          </Link>
                          <div className="flex items-center gap-3">
                            <button
                              type="button"
                              onClick={() => startEdit(deck)}
                              className="text-xs font-medium text-slate-500 hover:text-slate-800"
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(deck.id)}
                              className="text-xs font-medium text-red-600 hover:text-red-700"
                            >
                              Delete
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  </>
                )}
              </div>
            ))}
          </div>
        )}

        <QuizHistoryPanel />
      </main>
    </div>
  );
}
