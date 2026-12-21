import { ApiError } from '../../../api/client';
import { jsonResponse } from '../../../testUtils';
import {
  beginGoogleSignIn,
  codeChallenge,
  completeGoogleSignIn,
  GOOGLE_REDIRECT_URI,
  GoogleSignInError,
  googleErrorKey,
  type PendingGoogleSignIn,
} from './googleFlow';

const SERVER_URL = 'http://10.0.2.2:8080';
const TOKEN = {
  access_token: 'jwt-google',
  token_type: 'Bearer',
  expires_in: 3600,
};

const pending: PendingGoogleSignIn = {
  clientId: 'android-client.apps.googleusercontent.com',
  state: 'state-123',
  nonce: 'nonce-456',
  verifier: 'verifier-789',
};

function callback(query: string): string {
  return `${GOOGLE_REDIRECT_URI}?${query}`;
}

function googleAndServer(): jest.Mock {
  return jest.fn(async (url: string) => {
    if (url === 'https://oauth2.googleapis.com/token') {
      return jsonResponse(200, { id_token: 'google-id-token' });
    }
    if (url === `${SERVER_URL}/auth/google/mobile`) {
      return jsonResponse(200, TOKEN);
    }
    return jsonResponse(404, { error: 'not_found' });
  });
}

describe('codeChallenge', () => {
  it('matches the S256 example of RFC 7636', () => {
    expect(codeChallenge('dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk')).toBe(
      'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM',
    );
  });
});

describe('beginGoogleSignIn', () => {
  it('asks Google for a code with PKCE S256, a fresh state and the server nonce', () => {
    const config = { client_id: pending.clientId, nonce: 'server-nonce' };
    const first = beginGoogleSignIn(config);
    const second = beginGoogleSignIn(config);
    const [endpoint, query] = first.url.split('?');

    expect(endpoint).toBe('https://accounts.google.com/o/oauth2/v2/auth');
    expect(Object.fromEntries(new URLSearchParams(query))).toEqual({
      client_id: pending.clientId,
      redirect_uri: GOOGLE_REDIRECT_URI,
      response_type: 'code',
      scope: 'openid email',
      state: first.pending.state,
      nonce: 'server-nonce',
      code_challenge: codeChallenge(first.pending.verifier),
      code_challenge_method: 'S256',
    });
    expect(first.pending.nonce).toBe('server-nonce');
    expect(first.pending.verifier).toMatch(/^[A-Za-z0-9_-]{43,128}$/);
    expect(second.pending.state).not.toBe(first.pending.state);
    expect(second.pending.verifier).not.toBe(first.pending.verifier);
  });
});

describe('completeGoogleSignIn', () => {
  it('exchanges the code with the verifier and returns the session from the server', async () => {
    const fetchImpl = googleAndServer();

    const token = await completeGoogleSignIn(
      callback('state=state-123&code=auth%2Fcode'),
      pending,
      SERVER_URL,
      fetchImpl,
    );

    expect(token).toEqual(TOKEN);
    const [, exchange] = fetchImpl.mock.calls[0];
    expect(exchange.headers['Content-Type']).toBe(
      'application/x-www-form-urlencoded',
    );
    expect(Object.fromEntries(new URLSearchParams(exchange.body))).toEqual({
      grant_type: 'authorization_code',
      code: 'auth/code',
      client_id: pending.clientId,
      redirect_uri: GOOGLE_REDIRECT_URI,
      code_verifier: 'verifier-789',
    });
    expect(fetchImpl).toHaveBeenLastCalledWith(
      `${SERVER_URL}/auth/google/mobile`,
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({
          id_token: 'google-id-token',
          nonce: 'nonce-456',
        }),
      }),
    );
  });

  it('rejects a callback whose state is not the one it sent', async () => {
    const fetchImpl = googleAndServer();

    await expect(
      completeGoogleSignIn(
        callback('state=forged&code=auth-code'),
        pending,
        SERVER_URL,
        fetchImpl,
      ),
    ).rejects.toMatchObject({ reason: 'rejected' });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('rejects a callback when no sign-in holds a verifier', async () => {
    const fetchImpl = googleAndServer();

    for (const flow of [null, { ...pending, verifier: '' }]) {
      await expect(
        completeGoogleSignIn(
          callback('state=state-123&code=auth-code'),
          flow,
          SERVER_URL,
          fetchImpl,
        ),
      ).rejects.toMatchObject({ reason: 'rejected' });
    }
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('rejects a callback without a code', async () => {
    const fetchImpl = googleAndServer();

    await expect(
      completeGoogleSignIn(
        callback('state=state-123'),
        pending,
        SERVER_URL,
        fetchImpl,
      ),
    ).rejects.toMatchObject({ reason: 'rejected' });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('treats access_denied as a cancel', async () => {
    const fetchImpl = googleAndServer();

    await expect(
      completeGoogleSignIn(
        callback('error=access_denied&state=state-123'),
        pending,
        SERVER_URL,
        fetchImpl,
      ),
    ).rejects.toMatchObject({ reason: 'cancelled' });
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});

describe('googleErrorKey', () => {
  it.each([
    [new GoogleSignInError('cancelled'), 'auth.google.cancelled'],
    [new GoogleSignInError('rejected'), 'auth.google.failed'],
    [
      new ApiError(503, { error: 'not_configured' }),
      'auth.google.notConfigured',
    ],
    [
      new ApiError(409, { error: 'unverified_email' }),
      'auth.google.unverified',
    ],
    [new ApiError(401, { error: 'invalid_id_token' }), 'auth.google.failed'],
    [new ApiError(400, { error: 'invalid_grant' }), 'auth.google.failed'],
    [new Error('boom'), 'auth.errors.unknown'],
  ])('maps %p to %s', (error, key) => {
    expect(googleErrorKey(error)).toBe(key);
  });
});
