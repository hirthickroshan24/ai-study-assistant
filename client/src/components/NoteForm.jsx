import { useRef, useState } from 'react';
import { apiRequest } from '../lib/api.js';
import { formatBytes } from '../lib/format.js';
import Icon from './Icon.jsx';
import { Alert, Button, Card, Field, SectionTitle, Tabs, inputClass } from './ui.jsx';

const EXTENSIONS = ['.pdf', '.docx', '.pptx', '.txt', '.md'];
const FORMAT_LIST = `${EXTENSIONS.slice(0, -1).join(', ')} or ${EXTENSIONS.at(-1)}`;
const ACCEPT = [
  ...EXTENSIONS,
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'text/plain',
  'text/markdown',
].join(',');

/** Returns why a file can't be uploaded, or '' if it can. The server checks again. */
function fileProblem(file) {
  const extension = file.name.slice(file.name.lastIndexOf('.')).toLowerCase();
  if (extension === '.doc' || extension === '.ppt') {
    return `Old ${extension} files are not supported. Save the file as ${extension}x and try again.`;
  }
  if (!EXTENSIONS.includes(extension)) return `Unsupported file type. Choose a ${FORMAT_LIST} file.`;
  const limitMb = extension === '.txt' || extension === '.md' ? 1 : 10;
  return file.size > limitMb * 1024 * 1024 ? `${extension} files must be ${limitMb} MB or smaller.` : '';
}

/** Paste text or upload a file as a new note. */
export default function NoteForm({ deckId, onAdded }) {
  const fileInput = useRef(null);
  const [mode, setMode] = useState('paste');
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [file, setFile] = useState(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  function chooseFile(next) {
    const problem = next ? fileProblem(next) : '';
    setError(problem);
    setFile(problem ? null : next);
    if (problem && fileInput.current) fileInput.current.value = '';
  }

  async function submit(e) {
    e.preventDefault();
    if (saving) return;
    if (mode === 'upload' && !file) {
      setError(`Please choose a ${FORMAT_LIST} file first.`);
      return;
    }
    setSaving(true);
    setError('');
    try {
      let body = { title, content };
      if (mode === 'upload') {
        body = new FormData();
        body.append('file', file);
      }
      const data = await apiRequest(`/api/decks/${deckId}/notes`, { method: 'POST', body });
      if (mode === 'upload') {
        setFile(null);
        if (fileInput.current) fileInput.current.value = '';
      } else {
        setTitle('');
        setContent('');
      }
      onAdded(data.note);
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card>
      <SectionTitle
        title="Add a study note"
        action={<Tabs label="Note source" value={mode} onChange={(m) => { setMode(m); setError(''); setFile(null); }} tabs={[['paste', 'Paste text'], ['upload', 'Upload file']]} />}
      />
      <Alert className="mb-4">{error}</Alert>
      <form onSubmit={submit} className="space-y-4">
        {mode === 'paste' ? (
          <>
            <Field label="Title" id="note-title" hint="(optional)">
              <input id="note-title" maxLength={120} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Chapter 3: Cell Division" className={inputClass} />
            </Field>
            <Field label="Content" id="note-content">
              <textarea id="note-content" rows={6} required value={content} onChange={(e) => setContent(e.target.value)} placeholder="Paste your lecture notes or key concepts here..." className={inputClass} />
            </Field>
          </>
        ) : (
          <label className="flex flex-col items-center rounded-2xl border-2 border-dashed border-slate-300 px-4 py-8 text-center transition focus-within:border-indigo-500 hover:border-indigo-400 hover:bg-indigo-50/30">
            <Icon name="upload" className="h-8 w-8 text-indigo-500" />
            <span className="mt-2 text-sm font-semibold text-slate-800">{file ? file.name : 'Choose a file'}</span>
            <span className="mt-1 text-xs text-slate-500">
              {file ? formatBytes(file.size) : 'PDF, Word (.docx) and PowerPoint (.pptx) up to 10 MB, .txt and .md up to 1 MB'}
            </span>
            <input ref={fileInput} type="file" accept={ACCEPT} onChange={(e) => chooseFile(e.target.files?.[0] || null)} className="sr-only" />
          </label>
        )}
        <Button type="submit" loading={saving} disabled={mode === 'upload' && !file}>
          {mode === 'paste' ? (saving ? 'Saving note...' : 'Save note') : saving ? 'Extracting text...' : 'Upload note'}
        </Button>
      </form>
    </Card>
  );
}
