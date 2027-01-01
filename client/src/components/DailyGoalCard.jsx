import { useState } from 'react';
import { apiRequest } from '../lib/api.js';
import { Alert, Button, Card, Field, ProgressBar, SectionTitle, inputClass } from './ui.jsx';

export default function DailyGoalCard({ goal, today, onSaved }) {
  const [editing, setEditing] = useState(false);
  const [cards, setCards] = useState(goal.flashcards);
  const [quizzes, setQuizzes] = useState(goal.quizzes);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const rows = [
    ['Cards reviewed', today.flashcards, goal.flashcards],
    ['Quizzes taken', today.quizzes, goal.quizzes],
  ].filter(([, , target]) => target > 0);
  const done = rows.every(([, value, target]) => value >= target);

  async function save(e) {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      await apiRequest('/api/stats/goal', { method: 'PUT', body: { flashcards: Number(cards), quizzes: Number(quizzes) } });
      setEditing(false);
      await onSaved();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card>
      <SectionTitle
        title="Today's goal"
        hint={done ? 'Goal reached. Nice work!' : 'Keep going, you have until midnight.'}
        action={
          !editing && (
            <Button variant="ghost" size="sm" icon="edit" onClick={() => { setCards(goal.flashcards); setQuizzes(goal.quizzes); setEditing(true); }}>
              Edit goal
            </Button>
          )
        }
      />
      <Alert className="mb-3">{error}</Alert>
      {editing ? (
        <form onSubmit={save} className="grid grid-cols-2 gap-3">
          <Field label="Cards per day" id="goal-cards">
            <input id="goal-cards" type="number" min="0" max="500" required value={cards} onChange={(e) => setCards(e.target.value)} className={inputClass} />
          </Field>
          <Field label="Quizzes per day" id="goal-quizzes">
            <input id="goal-quizzes" type="number" min="0" max="50" required value={quizzes} onChange={(e) => setQuizzes(e.target.value)} className={inputClass} />
          </Field>
          <div className="col-span-2 flex gap-2">
            <Button type="submit" size="sm" loading={saving}>Save goal</Button>
            <Button variant="secondary" size="sm" onClick={() => setEditing(false)}>Cancel</Button>
          </div>
        </form>
      ) : (
        <div className="space-y-4">
          {rows.map(([label, value, target]) => (
            <div key={label}>
              <div className="mb-1.5 flex justify-between text-sm">
                <span className="text-slate-600">{label}</span>
                <span className="font-semibold text-slate-900">{value} / {target}</span>
              </div>
              <ProgressBar value={value} max={target} label={label} />
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}
