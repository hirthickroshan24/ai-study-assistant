import { Badge, Card, scoreTone } from './ui.jsx';

/** Shows a submitted quiz. Data comes from the server, which only sends answers after submission. */
export default function QuizResultView({ result, actions }) {
  const unanswered = result.questions.filter((q) => q.selectedIndex === null).length;
  return (
    <div className="animate-rise space-y-4">
      <Card as="div" className="text-center">
        <p className="text-xs font-semibold uppercase tracking-wide text-indigo-600">Final score</p>
        <p className="mt-2 text-5xl font-bold tracking-tight text-slate-900">
          {result.score}
          <span className="text-2xl text-slate-400"> / {result.totalQuestions}</span>
        </p>
        <div className="mt-3 flex flex-wrap justify-center gap-2">
          <Badge tone={scoreTone(result.percentage)}>{result.percentage}% correct</Badge>
          {unanswered > 0 && <Badge>{unanswered} unanswered</Badge>}
        </div>
        {actions && <div className="mt-5 flex flex-wrap justify-center gap-3">{actions}</div>}
      </Card>

      {result.questions.map((q, idx) => (
        <article
          key={q.index ?? idx}
          className={`rounded-2xl border bg-white p-5 ${q.isCorrect ? 'border-emerald-200' : 'border-red-200'}`}
        >
          <div className="flex items-start justify-between gap-3">
            <h3 className="text-sm font-semibold text-slate-900">
              {idx + 1}. {q.question}
            </h3>
            <Badge tone={q.isCorrect ? 'emerald' : 'red'}>
              {q.isCorrect ? 'Correct' : q.selectedIndex === null ? 'Unanswered' : 'Incorrect'}
            </Badge>
          </div>
          <ul className="mt-3 space-y-1.5 text-sm">
            {q.options.map((option, optIdx) => {
              const correct = optIdx === q.correctIndex;
              const chosen = optIdx === q.selectedIndex;
              return (
                <li
                  key={optIdx}
                  className={`rounded-xl px-3 py-2 ${
                    correct ? 'bg-emerald-50 font-medium text-emerald-900' : chosen ? 'bg-red-50 text-red-900' : 'text-slate-600'
                  }`}
                >
                  <span className="mr-2 font-semibold">{String.fromCharCode(65 + optIdx)}.</span>
                  {option}
                  {correct && <span className="ml-2 text-xs">(Correct answer)</span>}
                  {chosen && !correct && <span className="ml-2 text-xs">(Your answer)</span>}
                </li>
              );
            })}
          </ul>
          <p className="mt-3 rounded-xl bg-slate-50 px-3 py-2 text-xs leading-relaxed text-slate-700">
            <span className="font-semibold text-slate-900">Explanation:</span> {q.explanation}
          </p>
        </article>
      ))}
    </div>
  );
}
