import { describe, expect, it } from 'vitest';

import { ApiError, extractApiErrorCode, parseJsonOrText } from './http';

describe('shared HTTP helpers', () => {
  it('parses JSON, returns undefined for empty text, and falls back to raw text', () => {
    expect(parseJsonOrText('')).toBeUndefined();
    expect(parseJsonOrText('{"ok":true}')).toEqual({ ok: true });
    expect(parseJsonOrText('<html>502</html>')).toBe('<html>502</html>');
  });

  it('extracts string error codes when present', () => {
    expect(extractApiErrorCode({ error: 'invalid_credentials' })).toBe(
      'invalid_credentials',
    );
    expect(extractApiErrorCode({ error: 123 })).toBeNull();
    expect(extractApiErrorCode(null)).toBeNull();
    expect(extractApiErrorCode('plain text')).toBeNull();
  });

  it('constructs ApiError with status, code, and body', () => {
    const withCode = new ApiError(401, { error: 'unauthorized' });
    expect(withCode).toBeInstanceOf(Error);
    expect(withCode.name).toBe('ApiError');
    expect(withCode.status).toBe(401);
    expect(withCode.code).toBe('unauthorized');
    expect(withCode.message).toContain('unauthorized');

    const withoutCode = new ApiError(502, 'Bad Gateway');
    expect(withoutCode.code).toBeNull();
    expect(withoutCode.body).toBe('Bad Gateway');
    expect(withoutCode.message).toBe('API request failed (502)');
  });
});
