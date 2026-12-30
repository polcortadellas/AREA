import { ApiError, NetworkError } from '../../api/client';
import { jsonResponse } from '../../testUtils';
import {
  isPasswordLengthValid,
  registerErrorKey,
  registerRequest,
} from './authApi';

describe('registerRequest', () => {
  it('posts the credentials as JSON', async () => {
    const fetchImpl = jest
      .fn()
      .mockResolvedValue(
        jsonResponse(202, { status: 'verification_email_sent' }),
      );

    await expect(
      registerRequest(
        'http://10.0.2.2:8080',
        'new@example.com',
        'long-enough',
        fetchImpl,
      ),
    ).resolves.toEqual({ status: 'verification_email_sent' });
    expect(fetchImpl).toHaveBeenCalledWith(
      'http://10.0.2.2:8080/auth/register',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({
          email: 'new@example.com',
          password: 'long-enough',
        }),
      }),
    );
  });
});

describe('registerErrorKey', () => {
  it.each([
    [new ApiError(400, { error: 'invalid_email' }), 'auth.validation.email'],
    [
      new ApiError(400, { error: 'weak_password' }),
      'auth.validation.passwordLength',
    ],
    [
      new ApiError(429, { error: 'too_many_attempts' }),
      'auth.errors.tooManyAttempts',
    ],
    [new ApiError(500, { error: 'internal_error' }), 'auth.errors.unknown'],
    [new NetworkError('timeout'), 'auth.errors.timeout'],
    [new NetworkError('network'), 'auth.errors.network'],
  ])('maps %s to %s', (error, key) => {
    expect(registerErrorKey(error)).toBe(key);
  });
});

describe('isPasswordLengthValid', () => {
  it('accepts 8 to 128 characters', () => {
    expect(isPasswordLengthValid('a'.repeat(7))).toBe(false);
    expect(isPasswordLengthValid('a'.repeat(8))).toBe(true);
    expect(isPasswordLengthValid('a'.repeat(128))).toBe(true);
    expect(isPasswordLengthValid('a'.repeat(129))).toBe(false);
  });

  it('counts an emoji as one character, like the server', () => {
    expect(isPasswordLengthValid('🔑'.repeat(7))).toBe(false);
    expect(isPasswordLengthValid('🔑'.repeat(128))).toBe(true);
  });
});
