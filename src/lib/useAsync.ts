import { useCallback, useEffect, useState } from 'react';
import { ApiError } from '../api';

export interface AsyncState<T> {
  data: T | null;
  loading: boolean;
  error: string | null;
  status: number | undefined;
}

export function useAsync<T>(
  loader: () => Promise<T>,
  deps: readonly unknown[],
): AsyncState<T> & { reload: () => void } {
  const [state, setState] = useState<AsyncState<T>>({ data: null, loading: true, error: null, status: undefined });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    setState((previous) => ({ ...previous, loading: true, error: null }));
    loader().then(
      (data) => {
        if (active) setState({ data, loading: false, error: null, status: undefined });
      },
      (error: unknown) => {
        if (!active) return;
        setState({
          data: null,
          loading: false,
          error: error instanceof Error ? error.message : 'Something went wrong while loading.',
          status: error instanceof ApiError ? error.status : undefined,
        });
      },
    );
    return () => {
      active = false;
    };
    // The caller owns the dependency list on purpose.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, attempt]);

  const reload = useCallback(() => setAttempt((value) => value + 1), []);

  return { ...state, reload };
}
