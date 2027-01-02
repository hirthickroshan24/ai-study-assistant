import { Link } from 'react-router-dom';
import { plural, timeAgo } from '../lib/format.js';
import Icon from './Icon.jsx';

const KINDS = {
  note_created: ['note', () => 'Added a note'],
  summary_generated: ['sparkle', () => 'Generated a summary'],
  flashcards_generated: ['decks', (a) => `Generated ${plural(a.count, 'flashcard')}`],
  flashcard_reviewed: ['review', (a) => `Reviewed ${plural(a.count, 'card')}`],
  quiz_submitted: ['quiz', (a) => `Scored ${a.score}/${a.total} on a quiz`],
};

export default function ActivityList({ items }) {
  return (
    <ul className="divide-y divide-slate-100">
      {items.map((item) => {
        const [icon, describe] = KINDS[item.type] ?? ['note', () => 'Studied'];
        return (
          <li key={item.id} className="flex items-center gap-3 py-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
              <Icon name={icon} className="h-4 w-4" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium text-slate-900">{describe(item)}</p>
              {item.title && <p className="truncate text-xs text-slate-500">{item.title}</p>}
            </div>
            <div className="shrink-0 text-right">
              <p className="text-xs text-slate-400">{timeAgo(item.occurredAt)}</p>
              {item.quizId && (
                <Link to={`/quizzes/${item.quizId}`} className="tap inline-flex items-center px-1 text-xs font-medium text-indigo-600 hover:text-indigo-700">Results</Link>
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
