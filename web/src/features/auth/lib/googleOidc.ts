import { apiUrl } from '@/shared/api/http';
import { safeNext } from './next';

export const GOOGLE_START_PATH = '/auth/google/start';

export function googleStartUrl() {
  return `${apiUrl}${GOOGLE_START_PATH}`;
}

const nextStorageKey = 'area.auth.next';

/**
 * Remembers the requested in-app destination across the full-page redirect
 * to Google and back. Only safe relative paths are kept.
 */
export function rememberPostLoginNext(next: string | null) {
  const safe = safeNext(next);
  try {
    if (safe === '/') {
      window.sessionStorage.removeItem(nextStorageKey);
    } else {
      window.sessionStorage.setItem(nextStorageKey, safe);
    }
  } catch {
    // Storage unavailable: fall back to the default dashboard after sign-in.
  }
}

/**
 * Reads and clears the post-login destination, preferring an explicit query
 * parameter if present and always passing the result through `safeNext`.
 */
export function consumePostLoginNext(queryNext?: string | null): string {
  let stored: string | null = null;
  try {
    stored = window.sessionStorage.getItem(nextStorageKey);
    window.sessionStorage.removeItem(nextStorageKey);
  } catch {
    // Storage unavailable: rely on query parameter or default.
  }
  return safeNext(queryNext ?? stored);
}
