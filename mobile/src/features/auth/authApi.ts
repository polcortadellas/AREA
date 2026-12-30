import type { RegisterAccepted, Token, User } from '@area/shared';

import { ApiError, NetworkError, apiFetch } from '../../api/client';

export type LoginResponse = Token;

export type CurrentUser = User;

/** Catches typos before a request; the server has the final say. */
export const SIMPLE_EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Same limits as the server, which counts characters, not UTF-16 units. */
export function isPasswordLengthValid(password: string): boolean {
  const { length } = Array.from(password);
  return length >= 8 && length <= 128;
}

/** Thrown when the Android Keystore cannot persist the access token. */
export class TokenStorageError extends Error {
  constructor() {
    super('Could not store the access token securely');
    this.name = 'TokenStorageError';
  }
}

type RequestErrorKey =
  | 'auth.errors.timeout'
  | 'auth.errors.network'
  | 'auth.errors.tooManyAttempts'
  | 'auth.errors.unknown';

export type AuthErrorKey =
  | 'auth.errors.invalidCredentials'
  | 'auth.errors.emailNotVerified'
  | 'auth.errors.storageFailed'
  | RequestErrorKey;

export type RegisterErrorKey =
  'auth.validation.email' | 'auth.validation.passwordLength' | RequestErrorKey;

/**
 * Authenticates against `POST /auth/login` with `Content-Type: application/json`.
 * Does not trigger the 401 logout handler because a 401 here means wrong credentials.
 */
export function loginRequest(
  baseUrl: string,
  email: string,
  password: string,
  fetchImpl?: typeof fetch,
): Promise<LoginResponse> {
  return apiFetch<LoginResponse>(baseUrl, '/auth/login', {
    method: 'POST',
    body: { email, password },
    fetchImpl,
  });
}

/**
 * Creates an account with `POST /auth/register`; the server e-mails a
 * confirmation link. It also accepts an address that already has an account, so
 * nobody can use it to find out who is registered.
 */
export function registerRequest(
  baseUrl: string,
  email: string,
  password: string,
  fetchImpl?: typeof fetch,
): Promise<RegisterAccepted> {
  return apiFetch<RegisterAccepted>(baseUrl, '/auth/register', {
    method: 'POST',
    body: { email, password },
    fetchImpl,
  });
}

function requestErrorKey(error: unknown): RequestErrorKey {
  if (error instanceof NetworkError) {
    return error.reason === 'timeout'
      ? 'auth.errors.timeout'
      : 'auth.errors.network';
  }
  if (error instanceof ApiError && error.status === 429) {
    return 'auth.errors.tooManyAttempts';
  }
  return 'auth.errors.unknown';
}

/** Maps a login failure to the i18n key of the message to display. */
export function loginErrorKey(error: unknown): AuthErrorKey {
  if (error instanceof TokenStorageError) {
    return 'auth.errors.storageFailed';
  }
  if (error instanceof ApiError) {
    if (error.code === 'invalid_credentials' || error.status === 401) {
      return 'auth.errors.invalidCredentials';
    }
    if (error.code === 'email_not_verified') {
      return 'auth.errors.emailNotVerified';
    }
  }
  return requestErrorKey(error);
}

/** Maps a registration failure to the i18n key of the message to display. */
export function registerErrorKey(error: unknown): RegisterErrorKey {
  if (error instanceof ApiError) {
    if (error.code === 'invalid_email') {
      return 'auth.validation.email';
    }
    if (error.code === 'weak_password') {
      return 'auth.validation.passwordLength';
    }
  }
  return requestErrorKey(error);
}
