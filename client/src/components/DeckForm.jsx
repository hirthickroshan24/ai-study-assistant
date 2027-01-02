import { useState } from 'react';
import { Button, Field, inputClass } from './ui.jsx';

/** Create or edit a deck. onSubmit should throw to keep the form open. */
export default function DeckForm({ initial = {}, submitLabel, onSubmit, onCancel, idPrefix = 'deck' }) {
  const [title, setTitle] = useState(initial.title ?? '');
  const [subject, setSubject] = useState(initial.subject ?? '');
  const [description, setDescription] = useState(initial.description ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  async function handle(e) {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      await onSubmit({ title, subject, description });
    } catch (err) {
      setError(err.message);
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handle} className="space-y-4">
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Title" id={`${idPrefix}-title`}>
          <input id={`${idPrefix}-title`} required maxLength={120} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Biology Midterm" className={inputClass} />
        </Field>
        <Field label="Subject" id={`${idPrefix}-subject`} hint="(optional)">
          <input id={`${idPrefix}-subject`} maxLength={80} value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="e.g. Science" className={inputClass} />
        </Field>
      </div>
      <Field label="Description" id={`${idPrefix}-desc`} hint="(optional)">
        <textarea id={`${idPrefix}-desc`} rows={2} maxLength={500} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="What topics does this deck cover?" className={inputClass} />
      </Field>
      <div className="flex gap-2">
        <Button type="submit" loading={saving}>{submitLabel}</Button>
        <Button variant="secondary" onClick={onCancel}>Cancel</Button>
      </div>
    </form>
  );
}
