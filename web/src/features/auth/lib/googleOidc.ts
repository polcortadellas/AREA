import { apiFetch } from '@/shared/api/http';
import { safeNext } from './next';

export const GOOGLE_AUTHORIZE_PATH = '/auth/google/authorize';
export const GOOGLE_CALLBACK_PATH = '/auth/google/callback';

export interface GoogleAuthorizeResponse {
  url: string;
}

export interface GoogleCallbackResponse {
  access_token: string;
  token_type: string;
  expires_in: number;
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

export function startGoogleOidc() {
  return apiFetch<GoogleAuthorizeResponse>(GOOGLE_AUTHORIZE_PATH, {
    method: 'POST',
  });
}

export function completeGoogleOidc(params: { code: string; state: string }) {
  return apiFetch<GoogleCallbackResponse>(GOOGLE_CALLBACK_PATH, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
}
