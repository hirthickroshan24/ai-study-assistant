import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import FlashcardPanel from '../components/FlashcardPanel.jsx';
import NoteForm from '../components/NoteForm.jsx';
import NoteItem from '../components/NoteItem.jsx';
import QuizPanel from '../components/QuizPanel.jsx';
import SummaryPanel from '../components/SummaryPanel.jsx';
import { Alert, Badge, Button, Card, ConfirmButton, EmptyState, Loading, PageHeader, Tabs, inputClass } from '../components/ui.jsx';
import { useApi } from '../hooks/useApi.js';
import { apiRequest } from '../lib/api.js';
import { plural } from '../lib/format.js';

function DeckView({ deckId }) {
  const navigate = useNavigate();
  const { data, loading, error: loadError, reload, setData } = useApi(`/api/decks/${deckId}`);
  const [view, setView] = useState('study');
  const [selectedId, setSelectedId] = useState(null);
  const [aiTab, setAiTab] = useState('summary');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const back = <Button variant="ghost" size="sm" icon="arrowLeft" to="/decks" className="mb-3">Back to decks</Button>;
  if (!data) {
    return (
      <>
        {back}
        {loading ? <Loading label="Loading deck..." /> : <Alert onRetry={reload}>{loadError}</Alert>}
      </>
    );
  }

  const { deck, notes } = data;
  const selected = notes.find((n) => n.id === selectedId) ?? notes[0] ?? null;
  const replaceNote = (note) => setData((d) => ({ ...d, notes: d.notes.map((n) => (n.id === note.id ? note : n)) }));

  function addNote(note) {
    setData((d) => ({ ...d, notes: [...d.notes, note] }));
    setSelectedId(note.id);
    setMessage(note.fileName ? `Uploaded "${note.fileName}" successfully.` : 'Note saved successfully.');
  }

  async function saveNote(noteId, body) {
    setMessage('');
    const result = await apiRequest(`/api/decks/${deckId}/notes/${noteId}`, { method: 'PATCH', body });
    replaceNote(result.note);
    setMessage('Note updated.');
  }

  async function deleteNote(noteId) {
    setMessage('');
    setError('');
    try {
      await apiRequest(`/api/decks/${deckId}/notes/${noteId}`, { method: 'DELETE' });
      setData((d) => ({ ...d, notes: d.notes.filter((n) => n.id !== noteId) }));
      setMessage('Note and its AI study data were deleted.');
    } catch (err) {
      setError(err.message);
    }
  }

  async function deleteDeck() {
    setError('');
    try {
      await apiRequest(`/api/decks/${deckId}`, { method: 'DELETE' });
      navigate('/decks');
    } catch (err) {
      setError(err.message);
    }
  }

  function study(noteId) {
    setSelectedId(noteId);
    setView('study');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  return (
    <>
      {back}
      <PageHeader
        title={<span className="break-words">{deck.title}</span>}
        subtitle={
          <>
            {deck.subject && <Badge tone="indigo" className="mr-2">{deck.subject}</Badge>}
            {plural(notes.length, 'note')}
            {deck.description && <span className="mt-2 block text-slate-600">{deck.description}</span>}
          </>
        }
        actions={<ConfirmButton label="Delete deck" question="Delete this deck?" onConfirm={deleteDeck} />}
      />
      <div className="space-y-4">
        <Alert>{error}</Alert>
        <Alert kind="success">{message}</Alert>
        <Tabs label="Deck sections" value={view} onChange={(next) => { setView(next); setMessage(''); }} tabs={[['study', 'Study'], ['notes', `Notes (${notes.length})`], ['add', 'Add note']]} />

        {/* Panels stay mounted so a quiz in progress or a draft note survives switching tabs. */}
        <div hidden={view !== 'study'}>
          {!selected ? (
            <EmptyState title="Add a note to start studying" action={<Button icon="plus" onClick={() => setView('add')}>Add note</Button>}>
              Summaries, flashcards and quizzes are generated from your notes.
            </EmptyState>
          ) : (
            <Card className="space-y-5">
              <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                <Tabs label="AI tools" value={aiTab} onChange={setAiTab} tabs={[['summary', 'Summary'], ['flashcards', 'Flashcards'], ['quiz', 'Quiz']]} />
                <select value={selected.id} onChange={(e) => setSelectedId(e.target.value)} aria-label="Select a note for AI tools" className={`${inputClass} lg:w-72`}>
                  {notes.map((n) => <option key={n.id} value={n.id}>{n.title}</option>)}
                </select>
              </div>
              <div hidden={aiTab !== 'summary'}>
                <SummaryPanel key={selected.id} note={selected} onSummaryUpdated={replaceNote} />
              </div>
              {aiTab === 'flashcards' && <FlashcardPanel key={selected.id} note={selected} />}
              <div hidden={aiTab !== 'quiz'}>
                <QuizPanel key={selected.id} note={selected} />
              </div>
            </Card>
          )}
        </div>

        <div hidden={view !== 'notes'} className="space-y-4">
          {notes.length === 0 ? (
            <EmptyState title="No notes yet" action={<Button icon="plus" onClick={() => setView('add')}>Add note</Button>}>
              Paste text or upload a PDF, Word, PowerPoint, .txt or .md file.
            </EmptyState>
          ) : (
            notes.map((note) => (
              <NoteItem key={note.id} note={note} selected={note.id === selected?.id} onStudy={study} onSave={saveNote} onDelete={deleteNote} />
            ))
          )}
        </div>

        <div hidden={view !== 'add'}>
          <NoteForm deckId={deckId} onAdded={(note) => { addNote(note); setView('notes'); }} />
        </div>
      </div>
    </>
  );
}

export default function DeckDetailPage() {
  const { deckId } = useParams();
  return <DeckView key={deckId} deckId={deckId} />;
}
