import { ApiError, NetworkError, apiFetch } from '../../api/client';

export type LoginResponse = {
  access_token: string;
  token_type: string;
  expires_in: number;
};

export type CurrentUser = {
  id: string;
  email: string;
};

/** Thrown when the Android Keystore cannot persist the access token. */
export class TokenStorageError extends Error {
  constructor() {
    super('Could not store the access token securely');
    this.name = 'TokenStorageError';
  }
}

export type AuthErrorKey =
  | 'auth.errors.invalidCredentials'
  | 'auth.errors.emailNotVerified'
  | 'auth.errors.storageFailed'
  | 'auth.errors.timeout'
  | 'auth.errors.network'
  | 'auth.errors.unknown';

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

/** Maps a login failure to the i18n key of the message to display. */
export function loginErrorKey(error: unknown): AuthErrorKey {
  if (error instanceof TokenStorageError) {
    return 'auth.errors.storageFailed';
  }
  if (error instanceof NetworkError) {
    return error.reason === 'timeout'
      ? 'auth.errors.timeout'
      : 'auth.errors.network';
  }
  if (error instanceof ApiError) {
    if (error.code === 'invalid_credentials' || error.status === 401) {
      return 'auth.errors.invalidCredentials';
    }
    if (error.code === 'email_not_verified') {
      return 'auth.errors.emailNotVerified';
    }
  }
  return 'auth.errors.unknown';
}
