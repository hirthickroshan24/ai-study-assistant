import { useState } from 'react';
import { apiRequest } from '../lib/api.js';

export default function QuizPanel({ note, onQuizSubmitted }) {
  const [quiz, setQuiz] = useState(null);
  const [answers, setAnswers] = useState([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [result, setResult] = useState(null);
  const [generating, setGenerating] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  async function handleStartQuiz() {
    if (generating || !note) return;
    setGenerating(true);
    setError('');
    setResult(null);
    try {
      const data = await apiRequest(`/api/ai/notes/${note.id}/quizzes`, {
        method: 'POST',
      });
      setQuiz(data.quiz);
      setAnswers(Array(data.quiz.questions.length).fill(null));
      setCurrentIndex(0);
    } catch (err) {
      setError(err.message);
    } finally {
      setGenerating(false);
    }
  }

  function handleSelectOption(questionIndex, optionIndex) {
    setAnswers((prev) => prev.map((val, idx) => (idx === questionIndex ? optionIndex : val)));
  }

  async function handleSubmitQuiz() {
    if (submitting || !quiz || result) return;
    setSubmitting(true);
    setError('');
    try {
      const data = await apiRequest(`/api/quizzes/${quiz.id}/submit`, {
        method: 'POST',
        body: { answers },
      });
      setResult(data.result);
      onQuizSubmitted?.(data.result);
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  function resetToStart() {
    setQuiz(null);
    setResult(null);
    setAnswers([]);
    setCurrentIndex(0);
    setError('');
  }

  const unansweredCount = answers.filter((a) => a === null).length;
  const activeQuestion = quiz?.questions?.[currentIndex];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold text-slate-900">Multiple-Choice Quiz</h3>
          <p className="text-xs text-slate-500">
            Scores and explanations are calculated securely on the server after submission.
          </p>
        </div>

        {!quiz && !result && (
          <button
            type="button"
            onClick={handleStartQuiz}
            disabled={generating}
            className="rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-medium text-white transition hover:bg-indigo-700 disabled:opacity-60"
          >
            {generating ? 'Generating quiz...' : 'Start Quiz'}
          </button>
        )}
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700">
          {error}
        </div>
      )}

      {generating && (
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-6 text-center text-sm text-slate-500">
          Building your quiz questions with Gemini AI...
        </div>
      )}

      {!generating && !quiz && !result && (
        <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-6 text-center">
          <p className="text-sm text-slate-600">Test your understanding of this note.</p>
          <p className="mt-1 text-xs text-slate-500">
            Click &ldquo;Start Quiz&rdquo; to generate multiple-choice questions.
          </p>
        </div>
      )}

      {/* Active quiz view (no correctIndex or explanation exists here) */}
      {quiz && !result && activeQuestion && (
        <div className="space-y-5 rounded-xl border border-slate-200 bg-slate-50/60 p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
            <span className="font-semibold text-slate-800">
              Question {currentIndex + 1} of {quiz.totalQuestions}
            </span>
            <span>
              {unansweredCount === 0
                ? 'All questions answered'
                : `${unansweredCount} unanswered`}
            </span>
          </div>

          {/* Question jump pills */}
          <div className="flex flex-wrap gap-1.5">
            {quiz.questions.map((q, idx) => {
              const answered = answers[idx] !== null;
              const isCurrent = idx === currentIndex;
              return (
                <button
                  key={q.index ?? idx}
                  type="button"
                  onClick={() => setCurrentIndex(idx)}
                  className={`h-7 w-7 rounded-md text-xs font-medium transition ${
                    isCurrent
                      ? 'bg-indigo-600 text-white'
                      : answered
                        ? 'bg-indigo-100 text-indigo-800'
                        : 'bg-white text-slate-500 ring-1 ring-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {idx + 1}
                </button>
              );
            })}
          </div>

          <div>
            <p className="text-base font-medium text-slate-900">{activeQuestion.question}</p>
            <div className="mt-4 space-y-2.5">
              {activeQuestion.options.map((option, optIdx) => {
                const selected = answers[currentIndex] === optIdx;
                return (
                  <button
                    key={optIdx}
                    type="button"
                    onClick={() => handleSelectOption(currentIndex, optIdx)}
                    className={`flex w-full items-center gap-3 rounded-xl border px-4 py-3 text-left text-sm transition ${
                      selected
                        ? 'border-indigo-500 bg-indigo-50 font-medium text-indigo-900'
                        : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
                    }`}
                  >
                    <span
                      className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${
                        selected ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {String.fromCharCode(65 + optIdx)}
                    </span>
                    <span>{option}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setCurrentIndex((i) => Math.max(0, i - 1))}
                disabled={currentIndex === 0}
                className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
              >
                ← Previous
              </button>
              <button
                type="button"
                onClick={() => setCurrentIndex((i) => Math.min(quiz.questions.length - 1, i + 1))}
                disabled={currentIndex >= quiz.questions.length - 1}
                className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
              >
                Next →
              </button>
            </div>

            <button
              type="button"
              onClick={handleSubmitQuiz}
              disabled={submitting}
              className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-medium text-white transition hover:bg-emerald-700 disabled:opacity-60"
            >
              {submitting ? 'Submitting...' : 'Submit Quiz'}
            </button>
          </div>
        </div>
      )}

      {/* Results view (source of truth from backend response) */}
      {result && (
        <div className="space-y-5">
          <div className="rounded-xl border border-indigo-200 bg-indigo-50 p-5 text-center">
            <p className="text-xs font-semibold uppercase tracking-wide text-indigo-700">
              Final Score
            </p>
            <p className="mt-1 text-3xl font-bold text-indigo-900">
              {result.score} / {result.totalQuestions}
            </p>
            <p className="mt-1 text-sm text-indigo-700">{result.percentage}% correct</p>

            <div className="mt-4 flex flex-wrap justify-center gap-3">
              <button
                type="button"
                onClick={resetToStart}
                className="rounded-lg border border-indigo-200 bg-white px-4 py-2 text-xs font-medium text-indigo-700 hover:bg-indigo-100"
              >
                Back to note
              </button>
              <button
                type="button"
                onClick={handleStartQuiz}
                disabled={generating}
                className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-medium text-white hover:bg-indigo-700 disabled:opacity-60"
              >
                {generating ? 'Generating...' : 'New Quiz'}
              </button>
            </div>
          </div>

          <div className="space-y-3">
            {result.questions.map((q, idx) => (
              <div
                key={q.index ?? idx}
                className={`rounded-xl border p-4 ${
                  q.isCorrect
                    ? 'border-emerald-200 bg-emerald-50/40'
                    : 'border-red-200 bg-red-50/40'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <p className="text-sm font-semibold text-slate-900">
                    {idx + 1}. {q.question}
                  </p>
                  <span
                    className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                      q.isCorrect
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-red-100 text-red-800'
                    }`}
                  >
                    {q.isCorrect ? 'Correct' : q.selectedIndex === null ? 'Unanswered' : 'Incorrect'}
                  </span>
                </div>

                <ul className="mt-3 space-y-1.5 text-sm">
                  {q.options.map((opt, optIdx) => {
                    const isCorrectOpt = optIdx === q.correctIndex;
                    const isSelectedOpt = optIdx === q.selectedIndex;
                    return (
                      <li
                        key={optIdx}
                        className={`rounded-lg px-3 py-1.5 ${
                          isCorrectOpt
                            ? 'bg-emerald-100 font-medium text-emerald-900'
                            : isSelectedOpt
                              ? 'bg-red-100 text-red-900'
                              : 'text-slate-600'
                        }`}
                      >
                        <span className="mr-2 font-semibold">
                          {String.fromCharCode(65 + optIdx)}.
                        </span>
                        {opt}
                        {isCorrectOpt && <span className="ml-2 text-xs">(Correct answer)</span>}
                        {isSelectedOpt && !isCorrectOpt && (
                          <span className="ml-2 text-xs">(Your answer)</span>
                        )}
                      </li>
                    );
                  })}
                </ul>

                <p className="mt-3 rounded-lg bg-white/80 px-3 py-2 text-xs text-slate-700 ring-1 ring-slate-200">
                  <span className="font-semibold text-slate-900">Explanation:</span>{' '}
                  {q.explanation}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
