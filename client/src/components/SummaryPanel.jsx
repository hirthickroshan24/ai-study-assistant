import { useState } from 'react';
import { apiRequest } from '../lib/api.js';

export default function SummaryPanel({ note, onSummaryUpdated }) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const summary = note?.aiSummary || null;

  async function handleGenerate() {
    if (loading || !note) return;
    setError('');
    setLoading(true);
    try {
      const data = await apiRequest(`/api/ai/notes/${note.id}/summary`, {
        method: 'POST',
      });
      onSummaryUpdated?.(data.note, data.summary);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold text-slate-900">AI Summary</h3>
          <p className="text-xs text-slate-500">
            Structured study guide generated from &ldquo;{note.title}&rdquo;.
          </p>
        </div>

        <button
          type="button"
          onClick={handleGenerate}
          disabled={loading}
          className="rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-medium text-white transition hover:bg-indigo-700 disabled:opacity-60"
        >
          {loading
            ? 'Generating...'
            : summary
              ? 'Regenerate summary'
              : 'Generate AI Summary'}
        </button>
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700">
          {error}
        </div>
      )}

      {loading && !summary && (
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-6 text-center text-sm text-slate-500">
          Analyzing your note with Gemini AI...
        </div>
      )}

      {!loading && !summary && (
        <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-6 text-center">
          <p className="text-sm text-slate-600">No summary generated for this note yet.</p>
          <p className="mt-1 text-xs text-slate-500">
            Click &ldquo;Generate AI Summary&rdquo; to extract key concepts, definitions, and facts.
          </p>
        </div>
      )}

      {summary && (
        <div className="space-y-4 rounded-xl border border-slate-200 bg-slate-50/70 p-5">
          <div>
            <h4 className="text-xs font-semibold uppercase tracking-wide text-indigo-700">Overview</h4>
            <p className="mt-1 text-sm leading-relaxed text-slate-800">{summary.overview}</p>
          </div>

          {summary.mainConcepts?.length > 0 && (
            <div>
              <h4 className="text-xs font-semibold uppercase tracking-wide text-indigo-700">
                Main Concepts
              </h4>
              <ul className="mt-1.5 list-inside list-disc space-y-1 text-sm text-slate-700">
                {summary.mainConcepts.map((item, idx) => (
                  <li key={idx}>{item}</li>
                ))}
              </ul>
            </div>
          )}

          {summary.importantPoints?.length > 0 && (
            <div>
              <h4 className="text-xs font-semibold uppercase tracking-wide text-indigo-700">
                Important Points
              </h4>
              <ul className="mt-1.5 list-inside list-disc space-y-1 text-sm text-slate-700">
                {summary.importantPoints.map((item, idx) => (
                  <li key={idx}>{item}</li>
                ))}
              </ul>
            </div>
          )}

          {summary.keyDefinitions?.length > 0 && (
            <div>
              <h4 className="text-xs font-semibold uppercase tracking-wide text-indigo-700">
                Key Definitions
              </h4>
              <dl className="mt-1.5 space-y-2">
                {summary.keyDefinitions.map((def, idx) => (
                  <div key={idx} className="rounded-lg bg-white px-3 py-2 ring-1 ring-slate-200">
                    <dt className="text-sm font-semibold text-slate-900">{def.term}</dt>
                    <dd className="mt-0.5 text-sm text-slate-600">{def.definition}</dd>
                  </div>
                ))}
              </dl>
            </div>
          )}

          {summary.importantFacts?.length > 0 && (
            <div>
              <h4 className="text-xs font-semibold uppercase tracking-wide text-indigo-700">
                Important Facts to Remember
              </h4>
              <ul className="mt-1.5 list-inside list-disc space-y-1 text-sm text-slate-700">
                {summary.importantFacts.map((fact, idx) => (
                  <li key={idx}>{fact}</li>
                ))}
              </ul>
            </div>
          )}

          {summary.generatedAt && (
            <p className="border-t border-slate-200 pt-2 text-[11px] text-slate-400">
              Last generated {new Date(summary.generatedAt).toLocaleString()}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
