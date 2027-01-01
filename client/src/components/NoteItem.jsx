import { useState } from 'react';
import { Alert, Badge, Button, ConfirmButton, inputClass } from './ui.jsx';

export default function NoteItem({ note, selected, onStudy, onSave, onDelete }) {
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [saving, setSaving] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [error, setError] = useState('');
  const long = note.content.length > 280 || note.content.split('\n').length > 4;

  async function save(e) {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      await onSave(note.id, { title, content });
      setEditing(false);
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <article className={`rounded-2xl border bg-white p-5 shadow-card transition ${selected ? 'border-indigo-300 ring-2 ring-indigo-100' : 'border-slate-200'}`}>
      <Alert className="mb-3">{error}</Alert>
      {editing ? (
        <form onSubmit={save} className="space-y-3">
          <input required maxLength={120} value={title} onChange={(e) => setTitle(e.target.value)} aria-label="Edit note title" className={inputClass} />
          <textarea rows={8} required value={content} onChange={(e) => setContent(e.target.value)} aria-label="Edit note content" className={inputClass} />
          <div className="flex gap-2">
            <Button type="submit" size="sm" loading={saving}>Save</Button>
            <Button variant="secondary" size="sm" onClick={() => setEditing(false)}>Cancel</Button>
          </div>
        </form>
      ) : (
        <>
          <h3 className="break-words text-base font-semibold text-slate-900">{note.title}</h3>
          <div className="mt-2 flex flex-wrap gap-1.5">
            <Badge className="max-w-full break-all">{note.source === 'upload' && note.fileName ? `Uploaded: ${note.fileName}` : 'Pasted note'}</Badge>
            {note.aiSummary && <Badge tone="emerald">Summary saved</Badge>}
          </div>
          <p className={`mt-3 whitespace-pre-wrap break-words text-sm leading-relaxed text-slate-600 ${long && !expanded ? 'line-clamp-4' : ''}`}>{note.content}</p>
          {long && (
            <button type="button" onClick={() => setExpanded(!expanded)} className="mt-1 text-xs font-semibold text-indigo-600">
              {expanded ? 'Show less' : 'Show full note'}
            </button>
          )}
          <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
            <Button size="sm" icon="sparkle" onClick={() => onStudy(note.id)}>Study with AI</Button>
            <Button variant="ghost" size="sm" icon="edit" onClick={() => { setTitle(note.title); setContent(note.content); setEditing(true); }}>Edit</Button>
            <ConfirmButton label="Delete" question="Delete note and its AI data?" onConfirm={() => onDelete(note.id)} />
          </div>
        </>
      )}
    </article>
  );
}
