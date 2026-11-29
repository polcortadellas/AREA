import { useCallback } from 'react';

import { useAuth } from '../features/auth';
import { useServerConfig } from '../features/server';
import { apiFetch, type ApiRequestOptions } from './client';

export type AuthenticatedRequestOptions = Omit<
  ApiRequestOptions,
  'token' | 'onUnauthorized'
>;

/**
 * Returns a request helper bound to the saved server URL and Keystore Bearer
 * token. Any HTTP 401 response deletes the token and returns to the login screen.
 */
export function useApi() {
  const { serverUrl } = useServerConfig();
  const { token, handleUnauthorized } = useAuth();

  return useCallback(
    <T>(path: string, options?: AuthenticatedRequestOptions): Promise<T> => {
      if (!serverUrl) {
        return Promise.reject(new Error('Server URL is not configured'));
      }
      return apiFetch<T>(serverUrl, path, {
        ...options,
        token,
        onUnauthorized: handleUnauthorized,
      });
    },
    [serverUrl, token, handleUnauthorized],
  );
}
