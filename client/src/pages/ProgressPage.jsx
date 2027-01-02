import { Link } from 'react-router-dom';
import ActivityChart from '../components/ActivityChart.jsx';
import { Alert, Button, Card, EmptyState, Loading, PageHeader, ProgressBar, SectionTitle, StatCard } from '../components/ui.jsx';
import { useApi } from '../hooks/useApi.js';
import { plural } from '../lib/format.js';

export default function ProgressPage() {
  const stats = useApi('/api/stats');
  const decks = useApi('/api/decks');
  const data = stats.data;

  return (
    <>
      <PageHeader title="Progress" subtitle="Calculated from your saved study activity." />
      <Alert className="mb-4" onRetry={() => { stats.reload(); decks.reload(); }}>{stats.error || decks.error}</Alert>
      {!data ? (
        stats.loading && <Loading label="Loading your progress..." />
      ) : (
        <div className="space-y-5">
          <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-4">
            <StatCard icon="flame" label="Current streak" value={plural(data.streak.current, 'day')} />
            <StatCard icon="target" label="Longest streak" value={plural(data.streak.longest, 'day')} />
            <StatCard icon="review" label="Card reviews" value={data.totals.cardsReviewed} hint="all time" />
            <StatCard icon="quiz" label="Average score" value={data.totals.averageScore === null ? '—' : `${data.totals.averageScore}%`} hint={plural(data.totals.quizzesTaken, 'quiz', 'quizzes')} />
          </div>
          <Card>
            <SectionTitle title="Cards reviewed, last 14 days" />
            <ActivityChart daily={data.daily} />
          </Card>
          <Card>
            <SectionTitle title="Card mastery" hint="Mastered means the next review is 3 weeks or more away." />
            <div className="space-y-4">
              {[['New', data.mastery.new], ['Learning', data.mastery.learning], ['Mastered', data.mastery.mastered]].map(([label, count]) => (
                <div key={label}>
                  <div className="mb-1.5 flex justify-between text-sm">
                    <span className="text-slate-600">{label}</span>
                    <span className="font-semibold text-slate-900">{count}</span>
                  </div>
                  <ProgressBar value={count} max={data.totals.flashcards} label={label} markComplete={label === 'Mastered'} />
                </div>
              ))}
            </div>
          </Card>
          <Card>
            <SectionTitle title="By deck" />
            {!decks.data?.decks.length ? (
              <EmptyState icon="decks" title="No decks yet" action={<Button size="sm" to="/decks?new=1">Create a deck</Button>} />
            ) : (
              <ul className="divide-y divide-slate-100">
                {decks.data.decks.map((deck) => {
                  const d = data.decks[deck.id] ?? { cards: 0, mastered: 0, due: 0, quizzes: 0, averageScore: null };
                  return (
                    <li key={deck.id} className="py-3">
                      <div className="mb-1.5 flex flex-wrap justify-between gap-2 text-sm">
                        <Link to={`/decks/${deck.id}`} className="tap inline-block content-center font-semibold text-slate-900 hover:text-indigo-600">{deck.title}</Link>
                        <span className="text-xs text-slate-500">
                          {d.mastered}/{d.cards} mastered · {d.due} due · {d.averageScore === null ? 'no quizzes' : `${d.averageScore}% quiz average`}
                        </span>
                      </div>
                      <ProgressBar value={d.mastered} max={d.cards} label={`${deck.title} mastery`} />
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>
        </div>
      )}
    </>
  );
}
