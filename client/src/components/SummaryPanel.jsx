import { useState } from 'react';
import { apiRequest } from '../lib/api.js';
import { formatDateTime } from '../lib/format.js';
import { Alert, Button, EmptyState, Loading, SectionTitle } from './ui.jsx';

function ListBlock({ title, items }) {
  if (!items?.length) return null;
  return (
    <div className="rounded-2xl border border-slate-200 p-4 sm:p-5">
      <h4 className="text-xs font-semibold uppercase tracking-wide text-indigo-600">{title}</h4>
      <ul className="mt-3 space-y-2 text-sm leading-relaxed text-slate-700">
        {items.map((item, idx) => (
          <li key={idx} className="flex gap-2.5">
            <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-indigo-400" />
            <span>{item}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export default function SummaryPanel({ note, onSummaryUpdated }) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const summary = note.aiSummary || null;

  async function handleGenerate() {
    if (loading) return;
    setError('');
    setLoading(true);
    try {
      const data = await apiRequest(`/api/ai/notes/${note.id}/summary`, { method: 'POST' });
      onSummaryUpdated?.(data.note, data.summary);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-4">
      <SectionTitle
        title="AI summary"
        hint={`A study guide generated from "${note.title}".`}
        action={summary && <Button variant="secondary" size="sm" icon="sparkle" loading={loading} onClick={handleGenerate}>Regenerate summary</Button>}
      />
      <Alert>{error}</Alert>

      {!summary &&
        (loading ? (
          <Loading label="Analyzing your note with Gemini AI..." />
        ) : (
          <EmptyState icon="sparkle" title="No summary yet" action={<Button icon="sparkle" onClick={handleGenerate}>Generate AI summary</Button>}>
            Extract the key concepts, definitions and facts from this note.
          </EmptyState>
        ))}

      {summary && (
        <div className="animate-rise space-y-4">
          <div className="rounded-2xl bg-indigo-50/70 p-4 sm:p-5">
            <h4 className="text-xs font-semibold uppercase tracking-wide text-indigo-600">Overview</h4>
            <p className="mt-2 text-sm leading-relaxed text-slate-800">{summary.overview}</p>
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            <ListBlock title="Main concepts" items={summary.mainConcepts} />
            <ListBlock title="Important points" items={summary.importantPoints} />
          </div>
          {summary.keyDefinitions?.length > 0 && (
            <div>
              <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-indigo-600">Key definitions</h4>
              <dl className="grid gap-3 sm:grid-cols-2">
                {summary.keyDefinitions.map((def, idx) => (
                  <div key={idx} className="rounded-xl border border-slate-200 p-3.5">
                    <dt className="text-sm font-semibold text-slate-900">{def.term}</dt>
                    <dd className="mt-1 text-sm text-slate-600">{def.definition}</dd>
                  </div>
                ))}
              </dl>
            </div>
          )}
          <ListBlock title="Important facts to remember" items={summary.importantFacts} />
          {summary.generatedAt && <p className="text-xs text-slate-400">Last generated {formatDateTime(summary.generatedAt)}</p>}
        </div>
      )}
    </div>
  );
}
