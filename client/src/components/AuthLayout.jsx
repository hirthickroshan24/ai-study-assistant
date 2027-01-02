import Icon from './Icon.jsx';
import Logo from './Logo.jsx';

const FEATURES = [
  ['sparkle', 'AI summaries, flashcards and quizzes from your own notes'],
  ['review', 'Spaced repetition that brings cards back when you need them'],
  ['flame', 'Daily goals and study streaks based on real activity'],
];

export default function AuthLayout({ title, subtitle, children, footer }) {
  return (
    <div className="grid min-h-dvh grid-cols-1 lg:grid-cols-2">
      <aside className="hidden flex-col justify-between bg-gradient-to-br from-indigo-700 via-indigo-600 to-violet-700 p-12 text-white lg:flex">
        <Logo light />
        <div className="max-w-md">
          <h2 className="text-4xl font-bold leading-tight tracking-tight">Turn your notes into knowledge that sticks.</h2>
          <ul className="mt-8 space-y-4">
            {FEATURES.map(([icon, text]) => (
              <li key={icon} className="flex items-center gap-3 text-indigo-50">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white/15">
                  <Icon name={icon} />
                </span>
                {text}
              </li>
            ))}
          </ul>
        </div>
        <p className="text-sm text-indigo-200">Your decks and notes are private to your account.</p>
      </aside>
      <main className="flex items-center justify-center px-4 py-10">
        <div className="w-full max-w-sm animate-rise">
          <div className="mb-8 lg:hidden">
            <Logo />
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">{title}</h1>
          <p className="mb-6 mt-1.5 text-sm text-slate-500">{subtitle}</p>
          {children}
          <p className="mt-6 text-center text-sm text-slate-600">{footer}</p>
        </div>
      </main>
    </div>
  );
}
