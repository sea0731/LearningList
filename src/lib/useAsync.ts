import { useEffect, useState, type DependencyList } from "react";

export interface AsyncState<T> {
  data: T | undefined;
  error: unknown;
  loading: boolean;
  /** Loads again (e.g. after a change). The old data stays visible meanwhile. */
  reload: () => void;
}

/**
 * Runs `load` when the component appears and whenever `deps` change, and keeps the result.
 * Like a FutureBuilder in Flutter.
 */
export function useAsync<T>(load: () => Promise<T>, deps: DependencyList): AsyncState<T> {
  const [state, setState] = useState<{ data?: T; error?: unknown; loading: boolean }>({
    loading: true,
  });
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let current = true;
    load().then(
      (data) => current && setState({ data, loading: false }),
      (error: unknown) => current && setState((old) => ({ ...old, error, loading: false })),
    );
    return () => {
      current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `deps` decides when to reload
  }, [...deps, reloadKey]);

  return {
    data: state.data,
    error: state.error,
    loading: state.loading,
    reload: () => setReloadKey((k) => k + 1),
  };
}
