import { useState } from 'react';
import ActivityList from '../components/ActivityList.jsx';
import QuizHistoryPanel from '../components/QuizHistoryPanel.jsx';
import { Alert, Button, Card, EmptyState, Loading, PageHeader, Tabs, inputClass } from '../components/ui.jsx';
import { useApi } from '../hooks/useApi.js';
import { apiRequest } from '../lib/api.js';

const TYPES = [
  ['', 'All activity'],
  ['flashcard_reviewed', 'Card reviews'],
  ['quiz_submitted', 'Quizzes'],
  ['note_created', 'Notes added'],
  ['summary_generated', 'Summaries'],
  ['flashcards_generated', 'Flashcards generated'],
];

function Feed({ type }) {
  const base = `/api/activity${type ? `?type=${type}` : ''}`;
  const { data, loading, error: loadError, reload, setData } = useApi(base);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function loadMore() {
    setBusy(true);
    setError('');
    try {
      const next = await apiRequest(`${base}${type ? '&' : '?'}before=${encodeURIComponent(data.nextBefore)}`);
      setData((prev) => ({ activity: [...prev.activity, ...next.activity], nextBefore: next.nextBefore }));
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Alert className="mb-3" onRetry={loadError ? reload : undefined}>{error || loadError}</Alert>
      {!data ? (
        loading && <Loading label="Loading activity..." />
      ) : data.activity.length === 0 ? (
        <EmptyState icon="history" title="No activity yet">Activity is recorded from now on as you study.</EmptyState>
      ) : (
        <>
          <ActivityList items={data.activity} />
          {data.nextBefore && <Button variant="secondary" size="sm" loading={busy} onClick={loadMore} className="mt-3 w-full">Load more</Button>}
        </>
      )}
    </>
  );
}

export default function HistoryPage() {
  const [tab, setTab] = useState('quizzes');
  const [type, setType] = useState('');
  return (
    <>
      <PageHeader title="History" subtitle="Past quiz attempts and study activity." />
      <div className="mb-4">
        <Tabs label="History type" value={tab} onChange={setTab} tabs={[['quizzes', 'Quiz results'], ['activity', 'Study activity']]} />
      </div>
      {tab === 'quizzes' ? (
        <QuizHistoryPanel />
      ) : (
        <Card>
          <select value={type} onChange={(e) => setType(e.target.value)} aria-label="Filter activity" className={`${inputClass} mb-3 sm:w-64`}>
            {TYPES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
          <Feed key={type} type={type} />
        </Card>
      )}
    </>
  );
}
