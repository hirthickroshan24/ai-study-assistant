import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { apiRequest } from '../lib/api.js';

export default function QuizHistoryPanel() {
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadHistory = useCallback(async () => {
    setError('');
    try {
      const data = await apiRequest('/api/quizzes/history');
      setHistory(data.history || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  return (
    <section className="mt-10 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
      <div className="mb-4 flex items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Quiz History</h2>
          <p className="text-xs text-slate-500">Your recent submitted quiz attempts.</p>
        </div>
      </div>

      {error && (
        <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700">
          {error}
        </div>
      )}

      {loading ? (
        <p className="text-sm text-slate-500">Loading quiz history...</p>
      ) : history.length === 0 ? (
        <p className="text-sm text-slate-500">
          No submitted quizzes yet. Open a deck, pick a note, and start your first quiz.
        </p>
      ) : (
        <div className="divide-y divide-slate-100">
          {history.map((item) => (
            <div
              key={item.id}
              className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm"
            >
              <div>
                <Link
                  to={`/decks/${item.deckId}`}
                  className="font-medium text-slate-900 hover:text-indigo-600"
                >
                  {item.title}
                </Link>
                <p className="text-xs text-slate-400">
                  {new Date(item.submittedAt).toLocaleString()}
                </p>
              </div>
              <div className="flex items-center gap-3">
                <span className="font-semibold text-slate-800">
                  {item.score} / {item.totalQuestions}
                </span>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                    item.percentage >= 70
                      ? 'bg-emerald-50 text-emerald-700'
                      : 'bg-amber-50 text-amber-700'
                  }`}
                >
                  {item.percentage}%
                </span>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
