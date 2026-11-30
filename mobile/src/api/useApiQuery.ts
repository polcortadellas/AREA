import { useCallback, useEffect, useRef, useState } from 'react';
import type { TFunction } from 'i18next';

import { ApiError, NetworkError } from './client';
import { useApi } from './useApi';

export type RequestFailure =
  { reason: 'timeout' | 'network' } | { reason: 'http'; status: number };

export type QueryState<T> =
  | { status: 'loading' }
  | { status: 'loaded'; data: T }
  | { status: 'error'; failure: RequestFailure };

function toRequestFailure(error: unknown): RequestFailure {
  if (error instanceof NetworkError) {
    return { reason: error.reason };
  }
  if (error instanceof ApiError) {
    return { reason: 'http', status: error.status };
  }
  return { reason: 'network' };
}

/** Localised, user-facing description of why a request failed. */
export function requestFailureMessage(
  t: TFunction,
  failure: RequestFailure,
): string {
  return failure.reason === 'http'
    ? t('connection.http', { status: failure.status })
    : t(`connection.${failure.reason}`);
}

export type ReloadOptions = {
  /** Keep current UI visible instead of switching to the loading state. */
  silent?: boolean;
  /** Keep already loaded data if a background refresh fails. */
  keepDataOnError?: boolean;
  /** Skip this reload if another request is already in flight. */
  skipIfLoading?: boolean;
};

/**
 * Loads an authenticated GET endpoint on mount and exposes `reload`. Responses
 * from superseded or unmounted requests are ignored.
 */
export function useApiQuery<T>(path: string) {
  const api = useApi();
  const [state, setState] = useState<QueryState<T>>({ status: 'loading' });
  const latest = useRef(0);
  const inFlight = useRef(false);

  const reload = useCallback(
    async (options?: ReloadOptions) => {
      if (options?.skipIfLoading && inFlight.current) {
        return;
      }
      const id = ++latest.current;
      inFlight.current = true;
      if (!options?.silent) {
        setState({ status: 'loading' });
      }
      try {
        const data = await api<T>(path);
        if (id === latest.current) {
          setState({ status: 'loaded', data });
        }
      } catch (error) {
        if (id === latest.current) {
          const failure = toRequestFailure(error);
          setState(prev =>
            options?.keepDataOnError && prev.status === 'loaded'
              ? prev
              : { status: 'error', failure },
          );
        }
      } finally {
        if (id === latest.current) {
          inFlight.current = false;
        }
      }
    },
    [api, path],
  );

  const setData = useCallback((updater: (prev: T) => T) => {
    setState(prev =>
      prev.status === 'loaded'
        ? { status: 'loaded', data: updater(prev.data) }
        : prev,
    );
  }, []);

  useEffect(() => {
    reload();
  }, [reload]);

  useEffect(
    () => () => {
      latest.current = -1;
      inFlight.current = false;
    },
    [],
  );

  return { state, reload, setData };
}
