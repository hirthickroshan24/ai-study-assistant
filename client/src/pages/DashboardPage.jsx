import { Link } from 'react-router-dom';
import ActivityChart from '../components/ActivityChart.jsx';
import ActivityList from '../components/ActivityList.jsx';
import DailyGoalCard from '../components/DailyGoalCard.jsx';
import { Alert, Button, Card, EmptyState, Loading, PageHeader, SectionTitle, StatCard } from '../components/ui.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { useApi } from '../hooks/useApi.js';
import { plural } from '../lib/format.js';

export default function DashboardPage() {
  const { user } = useAuth();
  const stats = useApi('/api/stats');
  const decks = useApi('/api/decks');
  const activity = useApi('/api/activity');
  const data = stats.data;

  return (
    <>
      <PageHeader
        title={`Welcome back, ${user.name.split(' ')[0]}`}
        subtitle="Here is where your studying stands."
        actions={<Button icon="plus" to="/decks?new=1">New deck</Button>}
      />
      <Alert className="mb-4" onRetry={() => { stats.reload(); decks.reload(); activity.reload(); }}>
        {stats.error || decks.error || activity.error}
      </Alert>

      {!data ? (
        stats.loading && <Loading label="Loading your dashboard..." />
      ) : (
        <div className="space-y-5">
          <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-4">
            <StatCard icon="flame" label="Study streak" value={plural(data.streak.current, 'day')} hint={data.streak.studiedToday ? 'Studied today' : data.streak.current ? 'Study today to keep it' : 'Study today to start one'} />
            <StatCard icon="review" label="Cards due" value={data.due} hint={plural(data.totals.flashcards, 'card') + ' in total'} />
            <StatCard icon="quiz" label="Average score" value={data.totals.averageScore === null ? '—' : `${data.totals.averageScore}%`} hint={plural(data.totals.quizzesTaken, 'quiz', 'quizzes') + ' taken'} />
            <StatCard icon="decks" label="Decks" value={data.totals.decks} hint={plural(data.totals.notes, 'note')} />
          </div>

          {data.due > 0 && (
            <div className="flex flex-col gap-3 rounded-2xl bg-gradient-to-r from-indigo-600 to-violet-600 p-5 text-white sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="text-lg font-semibold">{plural(data.due, 'card')} ready to review</p>
                <p className="text-sm text-indigo-100">A short session now helps them stick.</p>
              </div>
              <Button variant="secondary" icon="review" to="/review">Start review</Button>
            </div>
          )}

          <div className="grid grid-cols-1 gap-5 lg:grid-cols-5">
            <div className="lg:col-span-2">
              <DailyGoalCard goal={data.goal} today={data.today} onSaved={stats.reload} />
            </div>
            <Card className="lg:col-span-3">
              <SectionTitle title="Cards reviewed, last 14 days" action={<Button variant="ghost" size="sm" to="/progress">Full progress</Button>} />
              <ActivityChart daily={data.daily} />
            </Card>
          </div>

          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            <Card>
              <SectionTitle title="Recent decks" action={<Button variant="ghost" size="sm" to="/decks">View all</Button>} />
              {!decks.data ? (
                decks.loading && <Loading rows={2} />
              ) : decks.data.decks.length === 0 ? (
                <EmptyState icon="decks" title="No study decks yet" action={<Button size="sm" to="/decks?new=1">Create your first deck</Button>}>
                  Decks hold your notes and everything generated from them.
                </EmptyState>
              ) : (
                <ul className="space-y-2">
                  {decks.data.decks.slice(0, 4).map((deck) => (
                    <li key={deck.id}>
                      <Link to={`/decks/${deck.id}`} className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 px-4 py-3 transition hover:border-indigo-300 hover:bg-indigo-50/40">
                        <span className="min-w-0">
                          <span className="block truncate text-sm font-semibold text-slate-900">{deck.title}</span>
                          <span className="block truncate text-xs text-slate-500">{deck.subject || 'No subject'}</span>
                        </span>
                        <span className="shrink-0 text-xs text-slate-500">{data.decks[deck.id]?.due ?? 0} due</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
            <Card>
              <SectionTitle title="Recent activity" action={<Button variant="ghost" size="sm" to="/history">View all</Button>} />
              {!activity.data ? (
                activity.loading && <Loading rows={2} />
              ) : activity.data.activity.length === 0 ? (
                <EmptyState icon="history" title="Nothing yet">Add a note, review cards or take a quiz and it shows up here.</EmptyState>
              ) : (
                <ActivityList items={activity.data.activity.slice(0, 5)} />
              )}
            </Card>
          </div>
        </div>
      )}
    </>
  );
}
