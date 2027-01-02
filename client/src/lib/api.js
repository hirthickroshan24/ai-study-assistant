const API_BASE = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '');
const TOKEN_KEY = 'study_assistant_token';

export function getToken() {
  return localStorage.getItem(TOKEN_KEY);
}

export function setToken(token) {
  if (token) {
    localStorage.setItem(TOKEN_KEY, token);
  } else {
    localStorage.removeItem(TOKEN_KEY);
  }
}

export const SESSION_EXPIRED_EVENT = 'study-assistant:session-expired';

/**
 * Shared fetch wrapper for the backend API.
 * Automatically attaches the JWT Bearer token and parses JSON error responses.
 */
export async function apiRequest(path, options = {}) {
  const { body, headers = {}, ...rest } = options;
  const token = getToken();
  const isFormData = body instanceof FormData;

  const finalHeaders = {
    // Lets the server work out "today" for streaks and daily goals.
    'X-Timezone': Intl.DateTimeFormat().resolvedOptions().timeZone,
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(!isFormData && body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    ...headers,
  };

  const res = await fetch(`${API_BASE}${path}`, {
    ...rest,
    headers: finalHeaders,
    body: isFormData ? body : body !== undefined ? JSON.stringify(body) : undefined,
  });

  if (res.status === 204) return null;

  const data = await res.json().catch(() => null);
  if (res.ok && data === null) {
    // For example a hosting page in place of the API, when the API address is wrong.
    throw new Error('The server sent an unexpected reply. Please try again shortly.');
  }
  if (!res.ok) {
    // The server rejected the token we sent. Ignore late replies for an older token.
    if (res.status === 401 && token && token === getToken() && !/^\/api\/auth\/(login|register)/.test(path)) {
      setToken(null);
      window.dispatchEvent(new Event(SESSION_EXPIRED_EVENT));
    }
    const error = new Error(data?.error || `Request failed (${res.status})`);
    error.status = res.status;
    error.retryable = Boolean(data?.retryable);
    error.retryAfter = data?.retryAfter;
    throw error;
  }
  return data;
}
