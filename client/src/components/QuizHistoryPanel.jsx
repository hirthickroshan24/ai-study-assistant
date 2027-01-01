import { Link } from 'react-router-dom';
import { useApi } from '../hooks/useApi.js';
import { formatDateTime } from '../lib/format.js';
import { Alert, Badge, EmptyState, Loading, SectionTitle, Card, scoreTone } from './ui.jsx';

export default function QuizHistoryPanel() {
  const { data, loading, error, reload } = useApi('/api/quizzes/history');
  const history = data?.history ?? [];

  return (
    <Card>
      <SectionTitle title="Quiz history" hint="Your 50 most recent submitted attempts." />
      <Alert className="mb-3" onRetry={reload}>{error}</Alert>
      {!data ? (
        loading && <Loading label="Loading quiz history..." />
      ) : history.length === 0 ? (
        <EmptyState icon="quiz" title="No submitted quizzes yet">Open a deck, pick a note and start your first quiz.</EmptyState>
      ) : (
        <ul className="divide-y divide-slate-100">
          {history.map((item) => (
            <li key={item.id}>
              <Link to={`/quizzes/${item.id}`} className="-mx-2 flex flex-wrap items-center justify-between gap-3 rounded-xl px-2 py-3 transition hover:bg-slate-50">
                <span className="min-w-0">
                  <span className="block break-words text-sm font-semibold text-slate-900">{item.title}</span>
                  <span className="block text-xs text-slate-400">{formatDateTime(item.submittedAt)}</span>
                </span>
                <span className="flex items-center gap-3 text-sm font-semibold text-slate-800">
                  {item.score} / {item.totalQuestions}
                  <Badge tone={scoreTone(item.percentage)}>{item.percentage}%</Badge>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
