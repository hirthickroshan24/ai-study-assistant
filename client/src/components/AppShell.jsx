import { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import Icon from './Icon.jsx';
import Logo from './Logo.jsx';

const LINKS = [
  ['/', 'home', 'Dashboard'],
  ['/decks', 'decks', 'Study decks'],
  ['/review', 'review', 'Review'],
  ['/bookmarks', 'bookmark', 'Bookmarks'],
  ['/progress', 'chart', 'Progress'],
  ['/history', 'history', 'History'],
];

function Sidebar({ onNavigate }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  return (
    <div className="flex h-full flex-col gap-6 p-4">
      <Logo />
      <nav aria-label="Main" className="flex flex-1 flex-col gap-1">
        {LINKS.map(([to, icon, label]) => (
          <NavLink
            key={to}
            to={to}
            end={to === '/'}
            onClick={onNavigate}
            className={({ isActive }) =>
              `flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition ${
                isActive ? 'bg-indigo-50 text-indigo-700' : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`
            }
          >
            <Icon name={icon} />
            {label}
          </NavLink>
        ))}
      </nav>
      <div className="border-t border-slate-200 pt-4">
        <div className="flex items-center gap-3 px-1">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-indigo-100 text-sm font-bold text-indigo-700">
            {user?.name?.[0]?.toUpperCase()}
          </span>
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-slate-900">{user?.name}</p>
            <p className="truncate text-xs text-slate-500">{user?.email}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => {
            logout();
            navigate('/login');
          }}
          className="mt-3 flex w-full items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium text-slate-600 transition hover:bg-slate-100"
        >
          <Icon name="logout" />
          Log out
        </button>
      </div>
    </div>
  );
}

export default function AppShell() {
  const [open, setOpen] = useState(false);
  const { pathname } = useLocation();

  useEffect(() => {
    setOpen(false);
    window.scrollTo(0, 0);
  }, [pathname]);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('keydown', onKey);
    // Keep the page behind the menu still, and close it if the screen becomes wide.
    const desktop = window.matchMedia('(min-width: 1024px)');
    const onWiden = () => desktop.matches && setOpen(false);
    desktop.addEventListener('change', onWiden);
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      desktop.removeEventListener('change', onWiden);
      document.body.style.overflow = '';
    };
  }, [open]);

  return (
    <div className="min-h-dvh">
      <aside className="fixed inset-y-0 left-0 hidden w-64 border-r border-slate-200 bg-white lg:block">
        <Sidebar />
      </aside>

      <header className="sticky top-0 z-20 flex items-center gap-1 border-b border-slate-200 bg-white/90 px-1 py-2 backdrop-blur sm:px-5 lg:hidden">
        <button type="button" onClick={() => setOpen(true)} aria-label="Open menu" aria-expanded={open} className="flex shrink-0 items-center justify-center rounded-lg p-3 text-slate-700 hover:bg-slate-100">
          <Icon name="menu" />
        </button>
        <Logo />
      </header>

      {open && (
        <div className="fixed inset-0 z-30 lg:hidden" role="dialog" aria-modal="true" aria-label="Menu">
          <button type="button" aria-label="Close menu" onClick={() => setOpen(false)} className="absolute inset-0 animate-fade bg-slate-900/40" />
          <aside className="absolute inset-y-0 left-0 w-72 max-w-[85%] animate-fade overflow-y-auto bg-white shadow-xl">
            <Sidebar onNavigate={() => setOpen(false)} />
          </aside>
        </div>
      )}

      <main className="px-4 py-6 sm:px-8 sm:py-8 lg:pl-72">
        <div className="mx-auto max-w-5xl 2xl:max-w-6xl">
          <Outlet />
        </div>
      </main>
    </div>
  );
}
