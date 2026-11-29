import { ApiError, NetworkError, apiFetch } from './client';

function jsonResponse(status: number, body: unknown): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    text: () => Promise.resolve(body === undefined ? '' : JSON.stringify(body)),
  } as Response;
}

describe('apiFetch', () => {
  it('sends Authorization: Bearer <token> and Content-Type: application/json when provided', async () => {
    const fetchImpl = jest
      .fn()
      .mockResolvedValue(jsonResponse(200, { ok: true }));

    const result = await apiFetch<{ ok: boolean }>(
      'http://10.0.2.2:8080',
      '/workflows',
      {
        method: 'POST',
        body: { name: 'My flow' },
        token: 'jwt-123',
        fetchImpl,
      },
    );

    expect(result).toEqual({ ok: true });
    expect(fetchImpl).toHaveBeenCalledWith(
      'http://10.0.2.2:8080/workflows',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ name: 'My flow' }),
        headers: expect.objectContaining({
          Accept: 'application/json',
          'Content-Type': 'application/json',
          Authorization: 'Bearer jwt-123',
        }),
      }),
    );
  });

  it('invokes onUnauthorized and throws ApiError on HTTP 401', async () => {
    const onUnauthorized = jest.fn().mockResolvedValue(undefined);
    const fetchImpl = jest
      .fn()
      .mockResolvedValue(jsonResponse(401, { error: 'unauthorized' }));

    await expect(
      apiFetch('http://10.0.2.2:8080', '/auth/me', {
        token: 'expired-jwt',
        onUnauthorized,
        fetchImpl,
      }),
    ).rejects.toMatchObject({
      name: 'ApiError',
      status: 401,
      code: 'unauthorized',
    });

    expect(onUnauthorized).toHaveBeenCalledTimes(1);
  });

  it('does not invoke onUnauthorized on non-401 errors', async () => {
    const onUnauthorized = jest.fn();
    const fetchImpl = jest
      .fn()
      .mockResolvedValue(jsonResponse(403, { error: 'email_not_verified' }));

    await expect(
      apiFetch('http://10.0.2.2:8080', '/auth/login', {
        method: 'POST',
        body: { email: 'a@b.com', password: 'secret' },
        onUnauthorized,
        fetchImpl,
      }),
    ).rejects.toBeInstanceOf(ApiError);

    expect(onUnauthorized).not.toHaveBeenCalled();
  });

  it('throws NetworkError on network failure or timeout', async () => {
    const fetchImpl = jest
      .fn()
      .mockRejectedValue(new TypeError('Network request failed'));

    await expect(
      apiFetch('http://10.0.2.2:8080', '/auth/me', { fetchImpl }),
    ).rejects.toMatchObject({
      name: 'NetworkError',
      reason: 'network',
    });

    const slowFetch = jest.fn(
      (_input: RequestInfo, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () =>
            reject(new Error('Aborted')),
          );
        }),
    );

    await expect(
      apiFetch('http://10.0.2.2:8080', '/auth/me', {
        timeoutMs: 10,
        fetchImpl: slowFetch,
      }),
    ).rejects.toEqual(new NetworkError('timeout'));
  });
});
