import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { SESSION_EXPIRED_EVENT, apiRequest, getToken, setToken } from '../lib/api.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(() => Boolean(getToken()));

  // Why there is no user: 'expired' or 'signedOut'. Empty for a first visit.
  const [endReason, setEndReason] = useState('');
  const [offline, setOffline] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const expire = () => {
      setEndReason('expired');
      setUser(null);
    };
    window.addEventListener(SESSION_EXPIRED_EVENT, expire);
    return () => window.removeEventListener(SESSION_EXPIRED_EVENT, expire);
  }, []);

  // Restore session on page refresh if a token exists in localStorage.
  useEffect(() => {
    if (!getToken()) {
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setOffline(false);
    apiRequest('/api/auth/me')
      .then((data) => {
        if (!cancelled) setUser(data.user);
      })
      .catch((err) => {
        // A 401 is handled by the listener above. Anything else (server asleep, database
        // down, no network) keeps the token, so the user can simply try again.
        if (!cancelled && err.status !== 401) setOffline(true);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [attempt]);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);

  const login = useCallback(async (email, password) => {
    const data = await apiRequest('/api/auth/login', {
      method: 'POST',
      body: { email, password },
    });
    setToken(data.token);
    setEndReason('');
    setOffline(false);
    setUser(data.user);
    return data.user;
  }, []);

  const register = useCallback(async (name, email, password, inviteCode) => {
    const data = await apiRequest('/api/auth/register', {
      method: 'POST',
      body: { name, email, password, inviteCode },
    });
    setToken(data.token);
    setEndReason('');
    setOffline(false);
    setUser(data.user);
    return data.user;
  }, []);

  const logout = useCallback(() => {
    setToken(null);
    setEndReason('signedOut');
    setOffline(false);
    setUser(null);
  }, []);

  return (
    <AuthContext.Provider value={{ user, loading, offline, endReason, retry, login, register, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
