import type { Token } from '@area/shared';
import { sha256 } from '@noble/hashes/sha2.js';
import { randomBytes, utf8ToBytes } from '@noble/hashes/utils.js';

import { ApiError, apiFetch, encodeQuery } from '../../../api/client';
import { loginErrorKey, type AuthErrorKey } from '../authApi';

// The package name as a custom scheme, as Google requires for Android clients.
export const GOOGLE_REDIRECT_URI = 'com.areamobile:/oauth2redirect';
export const GOOGLE_MOBILE_PATH = '/auth/google/mobile';

const AUTHORIZE_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN_ORIGIN = 'https://oauth2.googleapis.com';
// 32 bytes give 43 base64url characters, the shortest verifier RFC 7636 allows.
const RANDOM_BYTES = 32;

// The server issues the nonce and accepts it once, so a leaked ID token cannot be replayed.
export type GoogleMobileConfig = { client_id: string; nonce: string };

export type PendingGoogleSignIn = {
  clientId: string;
  state: string;
  nonce: string;
  verifier: string;
};

type GoogleTokenResponse = { id_token?: string };

export class GoogleSignInError extends Error {
  readonly reason: 'cancelled' | 'rejected';

  constructor(reason: 'cancelled' | 'rejected') {
    super(
      reason === 'cancelled'
        ? 'Google sign-in was cancelled'
        : 'Google sign-in callback was rejected',
    );
    this.name = 'GoogleSignInError';
    this.reason = reason;
  }
}

export type GoogleErrorKey =
  | 'auth.google.cancelled'
  | 'auth.google.failed'
  | 'auth.google.notConfigured'
  | 'auth.google.unverified'
  | AuthErrorKey;

const BASE64URL =
  'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

// Unpadded base64url (RFC 4648 §5).
function base64Url(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const group =
      bytes[i] * 65536 + (bytes[i + 1] ?? 0) * 256 + (bytes[i + 2] ?? 0);
    const chars = Math.min(bytes.length - i, 3) + 1;
    for (let c = 0; c < chars; c++) {
      out += BASE64URL[Math.floor(group / 64 ** (3 - c)) % 64];
    }
  }
  return out;
}

function randomToken(): string {
  return base64Url(randomBytes(RANDOM_BYTES));
}

function decode(part: string): string {
  return decodeURIComponent(part.replace(/\+/g, ' '));
}

function callbackParams(url: string): Record<string, string> {
  const query = url.split('#')[0].split('?')[1] ?? '';
  try {
    return Object.fromEntries(
      query
        .split('&')
        .filter(Boolean)
        .map(pair => {
          const [key, value = ''] = pair.split('=');
          return [decode(key), decode(value)];
        }),
    );
  } catch {
    throw new GoogleSignInError('rejected');
  }
}

export function codeChallenge(verifier: string): string {
  return base64Url(sha256(utf8ToBytes(verifier)));
}

export function isGoogleRedirect(url: string): boolean {
  return url.startsWith(GOOGLE_REDIRECT_URI);
}

export function beginGoogleSignIn(config: GoogleMobileConfig): {
  url: string;
  pending: PendingGoogleSignIn;
} {
  const pending = {
    clientId: config.client_id,
    state: randomToken(),
    nonce: config.nonce,
    verifier: randomToken(),
  };
  const query = encodeQuery({
    client_id: pending.clientId,
    redirect_uri: GOOGLE_REDIRECT_URI,
    response_type: 'code',
    scope: 'openid email',
    state: pending.state,
    nonce: pending.nonce,
    code_challenge: codeChallenge(pending.verifier),
    code_challenge_method: 'S256',
  });
  return { url: `${AUTHORIZE_URL}?${query}`, pending };
}

export async function completeGoogleSignIn(
  callbackUrl: string,
  pending: PendingGoogleSignIn | null,
  serverUrl: string,
  fetchImpl?: typeof fetch,
): Promise<Token> {
  if (!pending?.verifier) {
    throw new GoogleSignInError('rejected');
  }
  const params = callbackParams(callbackUrl);
  if (params.state !== pending.state) {
    throw new GoogleSignInError('rejected');
  }
  if (params.error) {
    throw new GoogleSignInError(
      params.error === 'access_denied' ? 'cancelled' : 'rejected',
    );
  }
  if (!params.code) {
    throw new GoogleSignInError('rejected');
  }

  const exchange = await apiFetch<GoogleTokenResponse>(TOKEN_ORIGIN, '/token', {
    method: 'POST',
    form: {
      grant_type: 'authorization_code',
      code: params.code,
      client_id: pending.clientId,
      redirect_uri: GOOGLE_REDIRECT_URI,
      code_verifier: pending.verifier,
    },
    fetchImpl,
  });
  if (!exchange?.id_token) {
    throw new GoogleSignInError('rejected');
  }

  return apiFetch<Token>(serverUrl, GOOGLE_MOBILE_PATH, {
    method: 'POST',
    body: { id_token: exchange.id_token, nonce: pending.nonce },
    fetchImpl,
  });
}

export function googleErrorKey(error: unknown): GoogleErrorKey {
  if (error instanceof GoogleSignInError) {
    return error.reason === 'cancelled'
      ? 'auth.google.cancelled'
      : 'auth.google.failed';
  }
  if (error instanceof ApiError) {
    if (error.code === 'not_configured') {
      return 'auth.google.notConfigured';
    }
    if (error.code === 'unverified_email') {
      return 'auth.google.unverified';
    }
    return 'auth.google.failed';
  }
  return loginErrorKey(error);
}
