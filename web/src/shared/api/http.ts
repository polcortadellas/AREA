import { ApiError, parseJsonOrText } from '@area/shared';

export { ApiError };

export const apiUrl = (import.meta.env.VITE_API_URL ?? '').replace(/\/$/, '');

/**
 * The single place that talks to the server. Orval-generated hooks call it.
 * The session is the server's HttpOnly cookie, which scripts cannot read:
 * `credentials: 'include'` sends it to the API's origin, and X-Requested-With
 * is the CSRF header the API requires with it.
 */
export async function apiFetch<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${apiUrl}${url}`, {
    ...init,
    credentials: 'include',
    headers: {
      Accept: 'application/json',
      'X-Requested-With': 'XMLHttpRequest',
      ...init?.headers,
    },
  });

  const text = await response.text();

  if (!response.ok) {
    throw new ApiError(response.status, parseJsonOrText(text));
  }
  return parseJsonOrText(text) as T;
}

// Orval picks these up so generated hooks type `error` as ApiError.
export type ErrorType<TBody> = ApiError<TBody>;
export type BodyType<TBody> = TBody;
