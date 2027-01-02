import { formatDay, plural } from '../lib/format.js';

/** Cards reviewed per day. One series, so the title names it and no legend is needed. */
export default function ActivityChart({ daily }) {
  const max = Math.max(1, ...daily.map((d) => d.reviews));
  return (
    <figure>
      <p className="mb-1 text-right text-xs text-slate-400">Peak: {Math.max(0, ...daily.map((d) => d.reviews))}</p>
      <div className="flex h-40 items-end gap-0.5 border-b border-slate-200 sm:gap-1.5">
        {daily.map((day) => (
          <div
            key={day.date}
            tabIndex={0}
            aria-label={`${formatDay(day.date)}: ${plural(day.reviews, 'card')} reviewed, ${plural(day.quizzes, 'quiz', 'quizzes')}`}
            className="group relative flex h-full flex-1 items-end justify-center"
          >
            <div
              className="w-full max-w-6 rounded-t bg-indigo-500 transition-colors group-hover:bg-indigo-700 group-focus:bg-indigo-700"
              style={{ height: `${(day.reviews / max) * 100}%` }}
            />
            <div className="pointer-events-none absolute bottom-full z-10 mb-1 hidden whitespace-nowrap rounded-lg bg-slate-900 px-2.5 py-1.5 text-xs text-white group-first:left-0 group-last:right-0 group-hover:block group-focus:block">
              {formatDay(day.date)}: {plural(day.reviews, 'card')}, {plural(day.quizzes, 'quiz', 'quizzes')}
            </div>
          </div>
        ))}
      </div>
      <div className="mt-1.5 flex justify-between text-xs text-slate-400">
        <span>{formatDay(daily[0].date)}</span>
        <span>Today</span>
      </div>
      <details className="mt-3 text-xs text-slate-600">
        <summary className="content-center font-medium text-indigo-600">View as table</summary>
        <table className="mt-2 w-full text-left">
          <thead>
            <tr className="text-slate-400">
              <th className="py-1 font-medium">Day</th>
              <th className="font-medium">Cards reviewed</th>
              <th className="font-medium">Quizzes</th>
            </tr>
          </thead>
          <tbody>
            {daily.map((day) => (
              <tr key={day.date} className="border-t border-slate-100">
                <td className="py-1">{formatDay(day.date)}</td>
                <td>{day.reviews}</td>
                <td>{day.quizzes}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}
