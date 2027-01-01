import { useState } from 'react';
import { apiRequest } from '../lib/api.js';
import QuizResultView from './QuizResultView.jsx';
import { Alert, Button, EmptyState, Loading, ProgressBar, SectionTitle } from './ui.jsx';

export default function QuizPanel({ note, onQuizSubmitted }) {
  const [quiz, setQuiz] = useState(null);
  const [answers, setAnswers] = useState([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [result, setResult] = useState(null);
  const [generating, setGenerating] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  async function handleStartQuiz() {
    if (generating) return;
    setGenerating(true);
    setError('');
    try {
      const data = await apiRequest(`/api/ai/notes/${note.id}/quizzes`, { method: 'POST' });
      setResult(null);
      setQuiz(data.quiz);
      setAnswers(Array(data.quiz.questions.length).fill(null));
      setCurrentIndex(0);
    } catch (err) {
      setError(err.message);
    } finally {
      setGenerating(false);
    }
  }

  async function handleSubmitQuiz() {
    if (submitting || !quiz || result) return;
    setSubmitting(true);
    setError('');
    try {
      const data = await apiRequest(`/api/quizzes/${quiz.id}/submit`, { method: 'POST', body: { answers } });
      setResult(data.result);
      onQuizSubmitted?.(data.result);
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  function reset() {
    setQuiz(null);
    setResult(null);
    setAnswers([]);
    setCurrentIndex(0);
    setError('');
  }

  const unanswered = answers.filter((a) => a === null).length;
  const question = quiz?.questions?.[currentIndex];
  const last = quiz ? quiz.questions.length - 1 : 0;

  return (
    <div className="space-y-4">
      <SectionTitle
        title="Multiple-choice quiz"
        hint={`Answers and explanations stay on the server until you submit.${note.content.length > 30000 ? ' Long note: questions cover the first 30,000 characters.' : ''}`}
      />
      <Alert>{error}</Alert>

      {generating && <Loading label="Building your quiz with Gemini AI..." rows={2} />}

      {!generating && !quiz && (
        <EmptyState icon="quiz" title="Test your understanding" action={<Button icon="sparkle" onClick={handleStartQuiz}>Start quiz</Button>}>
          Gemini writes multiple-choice questions from this note.
        </EmptyState>
      )}

      {!generating && quiz && !result && question && (
        <div className="space-y-5 rounded-2xl border border-slate-200 p-4 sm:p-5">
          <div className="space-y-2">
            <div className="flex flex-wrap justify-between gap-2 text-xs text-slate-600">
              <span className="font-semibold text-slate-800">Question {currentIndex + 1} of {quiz.totalQuestions}</span>
              <span>{unanswered === 0 ? 'All questions answered' : `${unanswered} unanswered`}</span>
            </div>
            <ProgressBar value={answers.length - unanswered} max={answers.length} label="Questions answered" />
          </div>

          <div className="flex flex-wrap gap-1.5">
            {quiz.questions.map((q, idx) => (
              <button
                key={q.index ?? idx}
                type="button"
                onClick={() => setCurrentIndex(idx)}
                aria-label={`Question ${idx + 1}${answers[idx] !== null ? ', answered' : ''}`}
                aria-current={idx === currentIndex}
                className={`h-8 w-8 rounded-lg text-xs font-semibold transition ${
                  idx === currentIndex
                    ? 'bg-indigo-600 text-white'
                    : answers[idx] !== null
                      ? 'bg-indigo-100 text-indigo-800'
                      : 'bg-white text-slate-500 ring-1 ring-slate-200 hover:bg-slate-50'
                }`}
              >
                {idx + 1}
              </button>
            ))}
          </div>

          <fieldset key={currentIndex} className="animate-fade">
            <legend className="text-base font-semibold text-slate-900">{question.question}</legend>
            <div className="mt-4 space-y-2.5">
              {question.options.map((option, optIdx) => {
                const selected = answers[currentIndex] === optIdx;
                return (
                  <button
                    key={optIdx}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => setAnswers((prev) => prev.map((v, i) => (i === currentIndex ? optIdx : v)))}
                    className={`flex w-full items-center gap-3 rounded-xl border px-4 py-3 text-left text-sm transition ${
                      selected ? 'border-indigo-500 bg-indigo-50 font-medium text-indigo-900' : 'border-slate-200 text-slate-700 hover:border-indigo-200 hover:bg-slate-50'
                    }`}
                  >
                    <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-xs font-bold ${selected ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-600'}`}>
                      {String.fromCharCode(65 + optIdx)}
                    </span>
                    <span>{option}</span>
                  </button>
                );
              })}
            </div>
          </fieldset>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
            <div className="flex gap-2">
              <Button variant="secondary" size="sm" icon="arrowLeft" disabled={currentIndex === 0} onClick={() => setCurrentIndex((i) => i - 1)}>Previous</Button>
              <Button variant="secondary" size="sm" disabled={currentIndex >= last} onClick={() => setCurrentIndex((i) => i + 1)}>Next</Button>
            </div>
            <Button variant="success" icon="check" loading={submitting} onClick={handleSubmitQuiz}>
              {submitting ? 'Submitting...' : 'Submit quiz'}
            </Button>
          </div>
        </div>
      )}

      {!generating && result && (
        <QuizResultView
          result={result}
          actions={
            <>
              <Button variant="secondary" onClick={reset}>Back to note</Button>
              <Button icon="sparkle" onClick={handleStartQuiz}>New quiz</Button>
            </>
          }
        />
      )}
    </div>
  );
}
