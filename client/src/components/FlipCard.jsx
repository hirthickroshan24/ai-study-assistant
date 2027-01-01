/** A question card that turns over to show the answer. */
export default function FlipCard({ card, revealed, onFlip }) {
  return (
    <button
      type="button"
      onClick={onFlip}
      aria-live="polite"
      className={`flex min-h-64 w-full flex-col items-center justify-center rounded-3xl border p-6 text-center shadow-card transition hover:shadow-lift sm:p-10 ${
        revealed ? 'border-indigo-200 bg-indigo-50/60' : 'border-slate-200 bg-white'
      }`}
    >
      <span key={String(revealed)} className="animate-rise">
        <span className="text-xs font-semibold uppercase tracking-wide text-indigo-600">{revealed ? 'Answer' : 'Question'}</span>
        <span className="mt-4 block break-words text-lg font-medium leading-relaxed text-slate-900 sm:text-xl">
          {revealed ? card.answer : card.question}
        </span>
      </span>
      <span className="mt-6 text-xs text-slate-400">{revealed ? 'Click to show question' : 'Click to reveal answer'}</span>
    </button>
  );
}
