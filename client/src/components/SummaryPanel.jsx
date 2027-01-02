import { Suspense, lazy, useEffect, useRef, useState } from 'react';
import { useApi } from '../hooks/useApi.js';
import { apiRequest } from '../lib/api.js';
import { formatDateTime } from '../lib/format.js';
import { ranges, sourceSections } from '../lib/sourceSections.js';
import Icon from './Icon.jsx';
import { Alert, Button, EmptyState, Loading, ProgressBar, SectionTitle, Spinner } from './ui.jsx';

// Loaded only when long notes are shown, to keep the first page load small.
const Markdown = lazy(() => import('./Markdown.jsx'));

const MODES = [
  ['quick', 'Quick Overview', 'sparkle', 'Short summary: main concepts, definitions and key takeaways.'],
  ['detailed', 'Detailed Explanation', 'note', 'Every topic explained in order, including code line by line.'],
  ['exam', 'Exam Preparation', 'quiz', 'Definitions, questions with answers and a revision checklist.'],
];
const MAX_RETRIES = 4;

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

function QuickOverview({ summary }) {
  return (
    <div className="space-y-4">
      <div className="rounded-2xl bg-indigo-50/70 p-4 sm:p-5">
        <h4 className="text-xs font-semibold uppercase tracking-wide text-indigo-600">Overview</h4>
        <p className="mt-2 text-sm leading-relaxed text-slate-800">{summary.overview}</p>
      </div>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <ListBlock title="Main concepts" items={summary.mainConcepts} />
        <ListBlock title="Important topics" items={summary.importantTopics} />
        <ListBlock title="Key takeaways" items={summary.importantPoints} />
        <ListBlock title="Facts to remember" items={summary.importantFacts} />
      </div>
      {summary.keyDefinitions?.length > 0 && (
        <div>
          <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-indigo-600">Important definitions</h4>
          <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {summary.keyDefinitions.map((def, idx) => (
              <div key={idx} className="rounded-xl border border-slate-200 p-3.5">
                <dt className="text-sm font-semibold text-slate-900">{def.term}</dt>
                <dd className="mt-1 text-sm text-slate-600">{def.definition}</dd>
              </div>
            ))}
          </dl>
        </div>
      )}
    </div>
  );
}

function Coverage({ coverage, checked }) {
  const { kind, total, totalKnown, readable, noText, notMentioned } = coverage;
  const gaps = noText.length > 0 || notMentioned?.length > 0;
  return (
    <div className={`rounded-xl border px-4 py-3 text-sm ${gaps ? 'border-amber-200 bg-amber-50 text-amber-900' : 'border-slate-200 text-slate-600'}`}>
      <p>
        Text read from {kind.toLowerCase()}s {ranges(readable)}
        {totalKnown ? ` (${readable.length} of ${total} in the file)` : ''}.
      </p>
      {noText.length > 0 && (
        <p className="mt-1">No readable text, so not explained: {kind.toLowerCase()} {ranges(noText)}. Text inside images is not read.</p>
      )}
      {!totalKnown && <p className="mt-1">To check for unread {kind.toLowerCase()}s at the end, upload the file again as a new note.</p>}
      {checked && notMentioned &&
        (notMentioned.length ? (
          <p className="mt-1">Not mentioned in these notes: {kind.toLowerCase()} {ranges(notMentioned)}.</p>
        ) : (
          <p className="mt-1">Every {kind.toLowerCase()} with text is mentioned in these notes.</p>
        ))}
    </div>
  );
}

function OriginalText({ content }) {
  const [open, setOpen] = useState(false);
  return (
    <details className="rounded-xl border border-slate-200 px-4" onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary className="py-3 text-sm font-semibold text-slate-900">Original document text (no AI changes)</summary>
      {open && (
        <div className="space-y-4 pb-4">
          {sourceSections(content).map((section, i) => (
            <div key={i}>
              {section.title && <h4 className="text-xs font-semibold uppercase tracking-wide text-indigo-600">{section.title}</h4>}
              <p className="mt-1 whitespace-pre-wrap text-sm text-slate-700">{section.text}</p>
            </div>
          ))}
        </div>
      )}
    </details>
  );
}

export default function SummaryPanel({ note, onSummaryUpdated }) {
  const { data, loading, error: loadError, reload, setData } = useApi(`/api/ai/notes/${note.id}/materials`);
  const [mode, setMode] = useState('quick');
  const [showPrevious, setShowPrevious] = useState(false);
  const [job, setJob] = useState(null); // { mode, completed, total, wait }
  const [failure, setFailure] = useState(null); // { mode, message }
  const active = useRef(true);
  const stopped = useRef(false);
  const loadedContent = useRef(note.content);

  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);

  // An edited note makes saved material outdated, so ask the server again.
  useEffect(() => {
    if (loadedContent.current === note.content) return;
    loadedContent.current = note.content;
    reload();
  }, [note.content, reload]);

  const running = () => active.current && !stopped.current;

  async function countdown(seconds, target) {
    for (let left = seconds; left > 0 && running(); left--) {
      setJob((j) => ({ ...j, mode: target, wait: left }));
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }
  }

  /** Asks for one part at a time until the server says it is finished. */
  async function generate(target, restart) {
    stopped.current = false;
    setFailure(null);
    setJob({ mode: target, ...(!restart && data?.materials[target].progress) });
    let startOver = restart;
    let retries = 0;
    while (running()) {
      try {
        const result = await apiRequest(`/api/ai/notes/${note.id}/materials/${target}`, {
          method: 'POST',
          body: { restart: startOver },
        });
        startOver = false;
        retries = 0;
        if (result.done) {
          setData((d) => ({ materials: { ...d.materials, [target]: result.material } }));
          if (result.note) onSummaryUpdated?.(result.note);
          break;
        }
        setJob({ mode: target, ...result.progress });
      } catch (err) {
        if (err.retryable && retries < MAX_RETRIES) {
          retries += 1;
          await countdown((err.retryAfter ?? 5) * retries, target);
          setJob((j) => ({ ...j, wait: 0 }));
        } else {
          if (active.current) {
            setFailure({ mode: target, message: err.message });
            reload();
          }
          break;
        }
      }
    }
    if (active.current) {
      setJob(null);
      if (stopped.current) reload();
    }
  }

  const [, label, icon, description] = MODES.find(([key]) => key === mode);
  const material = data?.materials[mode];
  const summary = mode === 'quick' ? material?.summary : null;
  const hasResult = Boolean(mode === 'quick' ? summary : material?.content);
  const working = job?.mode === mode;
  const resumable = !job && material?.progress;
  const generatedAt = mode === 'quick' ? summary?.generatedAt : material?.generatedAt;

  return (
    <div className="space-y-4">
      <SectionTitle title="AI study notes" hint={`Generated from "${note.title}". Each mode is saved separately.`} />

      <div role="radiogroup" aria-label="Generation mode" className="grid grid-cols-1 gap-3 md:grid-cols-3">
        {MODES.map(([key, title, modeIcon, text]) => (
          <button
            key={key}
            type="button"
            role="radio"
            aria-checked={mode === key}
            onClick={() => setMode(key)}
            className={`rounded-2xl border p-4 text-left transition ${
              mode === key ? 'border-indigo-500 bg-indigo-50/60 ring-2 ring-indigo-100' : 'border-slate-200 hover:border-indigo-200 hover:bg-slate-50'
            }`}
          >
            <span className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <Icon name={modeIcon} className="h-4 w-4 text-indigo-600" />
              {title}
              {data && (key === 'quick' ? data.materials.quick.summary : data.materials[key].content) && (
                <Icon name="check" className="ml-auto h-4 w-4 text-emerald-600" />
              )}
              {job?.mode === key && <Spinner className="ml-auto h-4 w-4 text-indigo-600" />}
            </span>
            <span className="mt-1.5 block text-xs leading-relaxed text-slate-500">{text}</span>
          </button>
        ))}
      </div>

      <Alert onRetry={loadError ? reload : undefined}>{loadError}</Alert>
      {failure?.mode === mode && (
        <Alert>
          {failure.message} {material?.progress ? 'Finished parts are saved, so you can resume.' : ''}
        </Alert>
      )}

      {working && (
        <div role="status" className="space-y-2 rounded-2xl border border-indigo-200 bg-indigo-50/50 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <span className="font-semibold text-slate-900">
              {job.wait
                ? `AI is busy. Trying again in ${job.wait}s...`
                : job.total
                  ? `Writing part ${Math.min(job.completed + 1, job.total)} of ${job.total}...`
                  : 'Reading your note...'}
            </span>
            <Button variant="secondary" size="sm" onClick={() => { stopped.current = true; }}>Stop</Button>
          </div>
          {job.total > 1 && <ProgressBar value={job.completed} max={job.total} label="Generation progress" />}
          <p className="text-xs text-slate-500">Long documents take a few minutes. Keep this note open.</p>
        </div>
      )}

      {data && !working && (
        <div className="flex flex-wrap items-center gap-2">
          {resumable && (
            <Button icon="review" onClick={() => generate(mode, false)}>
              Resume ({resumable.completed} of {resumable.total} parts done)
            </Button>
          )}
          {(hasResult || resumable) && (
            <Button variant="secondary" icon="sparkle" disabled={Boolean(job)} onClick={() => generate(mode, true)}>
              {hasResult ? `Regenerate ${label}` : 'Start over'}
            </Button>
          )}
          {job && <span className="text-xs text-slate-500">Another mode is generating.</span>}
        </div>
      )}

      {material?.outdated && (
        <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          The note changed after this was generated. Regenerate to include the changes.
        </p>
      )}
      {material?.missing?.length > 0 && (
        <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          The AI may have skipped {material.missing.join(', ')}. Check these in your original document.
        </p>
      )}

      {mode !== 'quick' && material?.coverage && (
        <Coverage coverage={material.coverage} checked={mode === 'detailed' && hasResult && !material.outdated} />
      )}
      {mode !== 'quick' && <OriginalText content={note.content} />}

      {!data ? (
        loading && <Loading label="Loading saved study notes..." />
      ) : hasResult ? (
        <div className="animate-rise space-y-3">
          {mode !== 'quick' ? (
            <>
              <p className="text-xs text-slate-500">
                AI-written from your document. Boxes marked “Added by AI” go beyond it; check the original text when in doubt.
                Notes generated before this update have no boxes.
              </p>
              {material.previous && (
                <Button variant="secondary" size="sm" onClick={() => setShowPrevious((v) => !v)}>
                  {showPrevious ? 'Show latest version' : 'Show previous version'}
                </Button>
              )}
              <article className="border-t border-slate-200 pt-4 sm:rounded-2xl sm:border sm:p-6">
                <Suspense fallback={<Loading label="Loading notes..." />}>
                  <Markdown>{showPrevious && material.previous ? material.previous.content : material.content}</Markdown>
                </Suspense>
              </article>
            </>
          ) : (
            <QuickOverview summary={summary} />
          )}
          {generatedAt && <p className="text-xs text-slate-400">{label}, generated {formatDateTime(generatedAt)}</p>}
        </div>
      ) : (
        !working &&
        !resumable && (
          <EmptyState icon={icon} title={`${label} not generated yet`} action={<Button icon="sparkle" disabled={Boolean(job)} onClick={() => generate(mode, true)}>Generate</Button>}>
            {description}
          </EmptyState>
        )
      )}
    </div>
  );
}
