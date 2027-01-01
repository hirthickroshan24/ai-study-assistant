import { useParams } from 'react-router-dom';
import QuizResultView from '../components/QuizResultView.jsx';
import { Alert, Button, Loading, PageHeader } from '../components/ui.jsx';
import { useApi } from '../hooks/useApi.js';
import { formatDateTime } from '../lib/format.js';

export default function QuizResultPage() {
  const { quizId } = useParams();
  const { data, loading, error, reload } = useApi(`/api/quizzes/${encodeURIComponent(quizId)}`);
  const result = data?.result;

  return (
    <>
      <Button variant="ghost" size="sm" icon="arrowLeft" to="/history" className="mb-3">Back to history</Button>
      <PageHeader title={result?.title ?? 'Quiz results'} subtitle={result && `Submitted ${formatDateTime(result.submittedAt)}`} />
      <Alert onRetry={reload}>{error}</Alert>
      {result ? (
        <QuizResultView result={result} actions={<Button to={`/decks/${result.deckId}`}>Study this deck</Button>} />
      ) : (
        loading && <Loading label="Loading results..." />
      )}
    </>
  );
}
