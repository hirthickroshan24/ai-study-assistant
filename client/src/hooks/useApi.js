import { useCallback, useEffect, useRef, useState } from 'react';
import { apiRequest } from '../lib/api.js';

/** GET a path with loading and error state. Responses for an outdated path are ignored. */
export function useApi(path) {
  const [state, setState] = useState({ path, data: null, loading: true, error: '' });
  const latest = useRef(0);

  const reload = useCallback(async () => {
    const request = ++latest.current;
    setState((prev) => ({
      path,
      data: prev.path === path ? prev.data : null,
      loading: true,
      error: '',
    }));
    try {
      const data = await apiRequest(path);
      if (request === latest.current) setState({ path, data, loading: false, error: '' });
    } catch (err) {
      if (request === latest.current) setState((prev) => ({ ...prev, loading: false, error: err.message }));
    }
  }, [path]);

  useEffect(() => {
    reload();
    return () => {
      latest.current += 1;
    };
  }, [reload]);

  const setData = useCallback(
    (update) => setState((prev) => ({ ...prev, data: typeof update === 'function' ? update(prev.data) : update })),
    []
  );

  const current = state.path === path;
  return {
    data: current ? state.data : null,
    loading: !current || state.loading,
    error: current ? state.error : '',
    reload,
    setData,
  };
}
