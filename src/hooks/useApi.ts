import { useCallback, useEffect, useRef, useState } from "react";
import type { ApiResult } from "../api/client";

export interface UseApiState<T> {
  data: T | null;
  loading: boolean;
  error: string | null;
  code: string | null;
  reload: () => void;
}

/**
 * Menjalankan fetcher per kombinasi deps. AbortController dibatalkan saat deps
 * berubah atau komponen dilepas, sehingga respons basi tidak pernah menimpa state.
 */
export function useApi<T>(
  fetcher: (signal: AbortSignal) => Promise<ApiResult<T>>,
  deps: unknown[],
  enabled = true,
): UseApiState<T> {
  const [attempt, setAttempt] = useState(0);
  const requestDeps = [...deps, attempt, enabled];
  const [state, setState] = useState<{
    deps: unknown[];
    data: T | null;
    loading: boolean;
    error: string | null;
    code: string | null;
  }>({ deps: [], data: null, loading: true, error: null, code: null });
  const fetcherRef = useRef(fetcher);
  fetcherRef.current = fetcher;

  useEffect(() => {
    if (!enabled) {
      setState({ deps: requestDeps, data: null, loading: false, error: null, code: null });
      return;
    }
    const controller = new AbortController();
    let active = true;
    setState({ deps: requestDeps, data: null, loading: true, error: null, code: null });

    void fetcherRef.current(controller.signal)
      .then((result: ApiResult<T>) => {
        if (!active) return;
        setState({
          deps: requestDeps,
          data: result.ok ? result.data : null,
          loading: false,
          error: result.ok || result.code === "ABORTED" ? null : result.message,
          code: result.ok || result.code === "ABORTED" ? null : result.code,
        });
      })
      .catch(() => {
        if (active) setState({ deps: requestDeps, data: null, loading: false, error: "The request failed.", code: null });
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, requestDeps);

  const reload = useCallback(() => setAttempt((n) => n + 1), []);
  const current = state.deps.length === requestDeps.length && state.deps.every((value, index) => Object.is(value, requestDeps[index]));

  return current
    ? { data: state.data, loading: state.loading, error: state.error, code: state.code, reload }
    : { data: null, loading: enabled, error: null, code: null, reload };
}
