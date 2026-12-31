import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import Navbar from '../components/Navbar.jsx';
import SummaryPanel from '../components/SummaryPanel.jsx';
import FlashcardPanel from '../components/FlashcardPanel.jsx';
import QuizPanel from '../components/QuizPanel.jsx';
import { apiRequest } from '../lib/api.js';

function formatBytes(bytes) {
  if (!Number.isFinite(bytes)) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export default function DeckDetailPage() {
  const { deckId } = useParams();
  const navigate = useNavigate();
  const fileInputRef = useRef(null);

  const [deck, setDeck] = useState(null);
  const [notes, setNotes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');

  // Add note tabs: "paste" | "upload"
  const [noteMode, setNoteMode] = useState('paste');
  const [noteTitle, setNoteTitle] = useState('');
  const [noteContent, setNoteContent] = useState('');
  const [selectedFile, setSelectedFile] = useState(null);
  const [addingNote, setAddingNote] = useState(false);

  // Selected note & AI Studio tab
  const [selectedNoteId, setSelectedNoteId] = useState(null);
  const [aiTab, setAiTab] = useState('summary'); // "summary" | "flashcards" | "quiz"

  // Edit note state
  const [editingNoteId, setEditingNoteId] = useState(null);
  const [editNoteTitle, setEditNoteTitle] = useState('');
  const [editNoteContent, setEditNoteContent] = useState('');
  const [savingNoteId, setSavingNoteId] = useState(null);

  // Inline delete confirmation states
  const [confirmDeleteDeck, setConfirmDeleteDeck] = useState(false);
  const [deletingDeck, setDeletingDeck] = useState(false);
  const [confirmDeleteNoteId, setConfirmDeleteNoteId] = useState(null);
  const [deletingNoteId, setDeletingNoteId] = useState(null);

  const loadDeck = useCallback(async () => {
    setError('');
    try {
      const data = await apiRequest(`/api/decks/${deckId}`);
      const loadedNotes = data.notes || [];
      setDeck(data.deck);
      setNotes(loadedNotes);
      setSelectedNoteId((prev) =>
        prev && loadedNotes.some((n) => n.id === prev) ? prev : loadedNotes[0]?.id || null
      );
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [deckId]);

  useEffect(() => {
    loadDeck();
  }, [loadDeck]);

  const selectedNote = notes.find((n) => n.id === selectedNoteId) || null;

  async function handleAddPasteNote(e) {
    e.preventDefault();
    if (addingNote) return;
    setError('');
    setSuccessMessage('');
    setAddingNote(true);
    try {
      const data = await apiRequest(`/api/decks/${deckId}/notes`, {
        method: 'POST',
        body: { title: noteTitle, content: noteContent },
      });
      setNotes((prev) => [...prev, data.note]);
      setSelectedNoteId(data.note.id);
      setNoteTitle('');
      setNoteContent('');
      setSuccessMessage('Note saved successfully.');
    } catch (err) {
      setError(err.message);
    } finally {
      setAddingNote(false);
    }
  }

  async function handleUploadNote(e) {
    e.preventDefault();
    if (addingNote) return;
    if (!selectedFile) {
      setError('Please choose a .txt, .md, or .pdf file first.');
      return;
    }
    setError('');
    setSuccessMessage('');
    setAddingNote(true);
    try {
      const formData = new FormData();
      formData.append('file', selectedFile);
      const data = await apiRequest(`/api/decks/${deckId}/notes`, {
        method: 'POST',
        body: formData,
      });
      setNotes((prev) => [...prev, data.note]);
      setSelectedNoteId(data.note.id);
      setSuccessMessage(`Uploaded "${data.note.fileName || data.note.title}" successfully.`);
      setSelectedFile(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
    } catch (err) {
      setError(err.message);
    } finally {
      setAddingNote(false);
    }
  }

  function startEditNote(note) {
    setConfirmDeleteNoteId(null);
    setEditingNoteId(note.id);
    setEditNoteTitle(note.title);
    setEditNoteContent(note.content);
  }

  async function handleSaveNote(e, noteId) {
    e.preventDefault();
    setError('');
    setSuccessMessage('');
    setSavingNoteId(noteId);
    try {
      const data = await apiRequest(`/api/decks/${deckId}/notes/${noteId}`, {
        method: 'PATCH',
        body: { title: editNoteTitle, content: editNoteContent },
      });
      setNotes((prev) => prev.map((n) => (n.id === noteId ? data.note : n)));
      setEditingNoteId(null);
      setSuccessMessage('Note updated.');
    } catch (err) {
      setError(err.message);
    } finally {
      setSavingNoteId(null);
    }
  }

  async function handleDeleteNote(noteId) {
    setError('');
    setSuccessMessage('');
    setDeletingNoteId(noteId);
    try {
      await apiRequest(`/api/decks/${deckId}/notes/${noteId}`, { method: 'DELETE' });
      setNotes((prev) => {
        const remaining = prev.filter((n) => n.id !== noteId);
        if (selectedNoteId === noteId) {
          setSelectedNoteId(remaining[0]?.id || null);
        }
        return remaining;
      });
      setConfirmDeleteNoteId(null);
      setSuccessMessage('Note and its AI study data were deleted.');
    } catch (err) {
      setError(err.message);
    } finally {
      setDeletingNoteId(null);
    }
  }

  async function handleDeleteDeck() {
    setError('');
    setDeletingDeck(true);
    try {
      await apiRequest(`/api/decks/${deckId}`, { method: 'DELETE' });
      navigate('/');
    } catch (err) {
      setError(err.message);
      setDeletingDeck(false);
    }
  }

  function handleSummaryUpdated(updatedNote) {
    setNotes((prev) => prev.map((n) => (n.id === updatedNote.id ? updatedNote : n)));
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <Navbar />

      <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
        <div className="mb-5">
          <Link to="/" className="text-sm font-medium text-indigo-600 hover:text-indigo-700">
            ← Back to decks
          </Link>
        </div>

        {error && (
          <div className="mb-6 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            {error}
          </div>
        )}

        {successMessage && (
          <div className="mb-6 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
            {successMessage}
          </div>
        )}

        {loading ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
            Loading deck...
          </div>
        ) : !deck ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center">
            <p className="text-sm text-slate-600">Deck not found.</p>
            <Link
              to="/"
              className="mt-4 inline-block rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700"
            >
              Return to dashboard
            </Link>
          </div>
        ) : (
          <div className="space-y-8">
            {/* Deck header */}
            <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
              <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                <div>
                  {deck.subject && (
                    <span className="mb-2 inline-block rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-medium text-indigo-700">
                      {deck.subject}
                    </span>
                  )}
                  <h1 className="text-2xl font-bold text-slate-900">{deck.title}</h1>
                  {deck.description && (
                    <p className="mt-1.5 text-sm text-slate-600">{deck.description}</p>
                  )}
                  <p className="mt-2 text-xs text-slate-400">
                    {notes.length} {notes.length === 1 ? 'note' : 'notes'}
                  </p>
                </div>

                <div>
                  {confirmDeleteDeck ? (
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-medium text-red-700">Delete this deck?</span>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteDeck(false)}
                        className="rounded-md border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={deletingDeck}
                        onClick={handleDeleteDeck}
                        className="rounded-md bg-red-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-red-700 disabled:opacity-60"
                      >
                        {deletingDeck ? 'Deleting...' : 'Confirm Delete'}
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteDeck(true)}
                      className="rounded-lg border border-red-200 px-3 py-1.5 text-xs font-medium text-red-600 transition hover:bg-red-50"
                    >
                      Delete deck
                    </button>
                  )}
                </div>
              </div>
            </section>

            {/* Add note section */}
            <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-base font-semibold text-slate-900">Add a study note</h2>
                <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-xs font-medium">
                  <button
                    type="button"
                    onClick={() => setNoteMode('paste')}
                    className={`rounded-md px-3 py-1.5 transition ${
                      noteMode === 'paste'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Paste text
                  </button>
                  <button
                    type="button"
                    onClick={() => setNoteMode('upload')}
                    className={`rounded-md px-3 py-1.5 transition ${
                      noteMode === 'upload'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Upload .txt / .md / .pdf
                  </button>
                </div>
              </div>

              {noteMode === 'paste' ? (
                <form onSubmit={handleAddPasteNote} className="space-y-4">
                  <div>
                    <label htmlFor="note-title" className="mb-1 block text-sm font-medium text-slate-700">
                      Title <span className="font-normal text-slate-400">(optional)</span>
                    </label>
                    <input
                      id="note-title"
                      type="text"
                      maxLength={120}
                      value={noteTitle}
                      onChange={(e) => setNoteTitle(e.target.value)}
                      placeholder="e.g. Chapter 3: Cell Division"
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-100"
                    />
                  </div>
                  <div>
                    <label htmlFor="note-content" className="mb-1 block text-sm font-medium text-slate-700">
                      Content *
                    </label>
                    <textarea
                      id="note-content"
                      rows={5}
                      required
                      value={noteContent}
                      onChange={(e) => setNoteContent(e.target.value)}
                      placeholder="Paste your lecture notes, textbook summary, or key concepts here..."
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-100"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={addingNote}
                    className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-indigo-700 disabled:opacity-60"
                  >
                    {addingNote ? 'Saving note...' : 'Save note'}
                  </button>
                </form>
              ) : (
                <form onSubmit={handleUploadNote} className="space-y-4">
                  <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-6 text-center">
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept=".txt,.md,.pdf,text/plain,text/markdown,application/pdf"
                      onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
                      className="mx-auto block text-sm text-slate-600 file:mr-4 file:rounded-lg file:border-0 file:bg-indigo-50 file:px-4 file:py-2 file:text-sm file:font-medium file:text-indigo-700 hover:file:bg-indigo-100"
                    />
                    <p className="mt-2 text-xs text-slate-500">
                      Supports <code>.txt</code> and <code>.md</code> (max 1 MB) and text-based{' '}
                      <code>.pdf</code> files (max 10 MB).
                    </p>
                    {selectedFile && (
                      <div className="mx-auto mt-3 inline-flex flex-wrap items-center gap-2 rounded-lg bg-white px-3 py-1.5 text-xs text-slate-700 ring-1 ring-slate-200">
                        <span className="font-medium">{selectedFile.name}</span>
                        <span className="text-slate-400">•</span>
                        <span>{selectedFile.type || 'Unknown type'}</span>
                        <span className="text-slate-400">•</span>
                        <span>{formatBytes(selectedFile.size)}</span>
                      </div>
                    )}
                  </div>
                  <button
                    type="submit"
                    disabled={addingNote || !selectedFile}
                    className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-indigo-700 disabled:opacity-60"
                  >
                    {addingNote ? 'Uploading & extracting text...' : 'Upload note'}
                  </button>
                </form>
              )}
            </section>

            {/* AI Study Studio */}
            <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
              <div className="mb-5 flex flex-col gap-3 border-b border-slate-100 pb-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h2 className="text-lg font-semibold text-slate-900">AI Study Studio</h2>
                  <p className="text-xs text-slate-500">
                    Generate summaries, flashcards, and quizzes from any saved note.
                  </p>
                </div>

                {notes.length > 0 && (
                  <select
                    value={selectedNoteId || ''}
                    onChange={(e) => setSelectedNoteId(e.target.value)}
                    aria-label="Select a note for AI tools"
                    className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-100"
                  >
                    {notes.map((n) => (
                      <option key={n.id} value={n.id}>
                        {n.title}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              {!selectedNote ? (
                <p className="text-sm text-slate-500">
                  Add a study note above to unlock AI summaries, flashcards, and quizzes.
                </p>
              ) : (
                <div className="space-y-5">
                  <div className="inline-flex flex-wrap gap-1 rounded-xl border border-slate-200 bg-slate-50 p-1 text-xs font-medium">
                    {[
                      ['summary', 'Summary'],
                      ['flashcards', 'Flashcards'],
                      ['quiz', 'Quiz'],
                    ].map(([key, label]) => (
                      <button
                        key={key}
                        type="button"
                        onClick={() => setAiTab(key)}
                        className={`rounded-lg px-3.5 py-2 transition ${
                          aiTab === key
                            ? 'bg-white text-indigo-700 shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>

                  {aiTab === 'summary' && (
                    <SummaryPanel note={selectedNote} onSummaryUpdated={handleSummaryUpdated} />
                  )}
                  {aiTab === 'flashcards' && <FlashcardPanel note={selectedNote} />}
                  {aiTab === 'quiz' && <QuizPanel note={selectedNote} />}
                </div>
              )}
            </section>

            {/* Notes list */}
            <section className="space-y-4">
              <h2 className="text-lg font-semibold text-slate-900">Notes in this deck</h2>

              {notes.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500">
                  No notes yet. Paste text or upload a <code>.txt</code>, <code>.md</code>, or{' '}
                  <code>.pdf</code> file above.
                </div>
              ) : (
                notes.map((note) => {
                  const isSelected = note.id === selectedNoteId;
                  return (
                    <article
                      key={note.id}
                      className={`rounded-2xl border bg-white p-5 shadow-sm transition ${
                        isSelected ? 'border-indigo-300 ring-1 ring-indigo-100' : 'border-slate-200'
                      }`}
                    >
                      {editingNoteId === note.id ? (
                        <form onSubmit={(e) => handleSaveNote(e, note.id)} className="space-y-3">
                          <input
                            type="text"
                            required
                            maxLength={120}
                            value={editNoteTitle}
                            onChange={(e) => setEditNoteTitle(e.target.value)}
                            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium focus:border-indigo-500 focus:outline-none"
                            aria-label="Edit note title"
                          />
                          <textarea
                            rows={5}
                            required
                            value={editNoteContent}
                            onChange={(e) => setEditNoteContent(e.target.value)}
                            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                            aria-label="Edit note content"
                          />
                          <div className="flex items-center gap-2">
                            <button
                              type="submit"
                              disabled={savingNoteId === note.id}
                              className="rounded-md bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-700 disabled:opacity-60"
                            >
                              {savingNoteId === note.id ? 'Saving...' : 'Save'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingNoteId(null)}
                              className="rounded-md border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
                            >
                              Cancel
                            </button>
                          </div>
                        </form>
                      ) : (
                        <>
                          <div className="mb-2 flex flex-wrap items-start justify-between gap-3">
                            <div>
                              <h3 className="text-base font-semibold text-slate-900">{note.title}</h3>
                              <div className="mt-1 flex flex-wrap items-center gap-2">
                                <span className="inline-block rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600">
                                  {note.source === 'upload' && note.fileName
                                    ? `Uploaded: ${note.fileName}`
                                    : 'Pasted note'}
                                </span>
                                {note.aiSummary && (
                                  <span className="inline-block rounded-full bg-emerald-50 px-2 py-0.5 text-xs text-emerald-700">
                                    Summary saved
                                  </span>
                                )}
                              </div>
                            </div>

                            {confirmDeleteNoteId === note.id ? (
                              <div className="flex items-center gap-2">
                                <span className="text-xs font-medium text-red-700">Delete note?</span>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteNoteId(null)}
                                  className="rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50"
                                >
                                  Cancel
                                </button>
                                <button
                                  type="button"
                                  disabled={deletingNoteId === note.id}
                                  onClick={() => handleDeleteNote(note.id)}
                                  className="rounded-md bg-red-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-red-700 disabled:opacity-60"
                                >
                                  {deletingNoteId === note.id ? 'Deleting...' : 'Confirm Delete'}
                                </button>
                              </div>
                            ) : (
                              <div className="flex items-center gap-3">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSelectedNoteId(note.id);
                                    window.scrollTo({ top: 0, behavior: 'smooth' });
                                  }}
                                  className="text-xs font-medium text-indigo-600 hover:text-indigo-700"
                                >
                                  {isSelected ? 'Selected for AI' : 'Use in AI Studio'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => startEditNote(note)}
                                  className="text-xs font-medium text-slate-500 hover:text-slate-800"
                                >
                                  Edit
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteNoteId(note.id)}
                                  className="text-xs font-medium text-red-600 hover:text-red-700"
                                >
                                  Delete
                                </button>
                              </div>
                            )}
                          </div>

                          <p className="mt-3 whitespace-pre-wrap text-sm leading-relaxed text-slate-700">
                            {note.content}
                          </p>
                        </>
                      )}
                    </article>
                  );
                })
              )}
            </section>
          </div>
        )}
      </main>
    </div>
  );
}
