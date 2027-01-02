import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { Button } from './ui.jsx';

/**
 * Redirects unauthenticated visitors to /login.
 * Shows a brief loading state while checking an existing session token.
 */
export default function ProtectedRoute({ children }) {
  const { user, loading, offline, endReason, retry, logout } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50">
        <p role="status" className="animate-pulse text-sm text-slate-500">Checking your session...</p>
      </div>
    );
  }

  if (!user && offline) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-slate-50 px-6 text-center">
        <p role="alert" className="text-sm text-slate-600">
          Can&apos;t reach the server right now. You are still signed in.
        </p>
        <Button onClick={retry}>Try again</Button>
        <button type="button" onClick={logout} className="text-sm text-slate-500 underline">
          Sign out
        </button>
      </div>
    );
  }

  if (!user) {
    // Remember the page, so signing in again returns to it. Not after a deliberate sign out.
    const from = endReason === 'signedOut' ? undefined : location.pathname + location.search;
    return <Navigate to="/login" replace state={{ from }} />;
  }

  return children;
}
