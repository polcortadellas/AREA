/**
 * Parses a response body as JSON, falling back to the raw text when the body
 * is not valid JSON (e.g. a reverse proxy's 502 HTML error page).
 */
export function parseJsonOrText(text: string): unknown {
  if (!text) {
    return undefined;
  }
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

/** Extracts the machine-readable `code` from `{ "error": "<code>" }` bodies. */
export function extractApiErrorCode(body: unknown): string | null {
  if (
    typeof body === 'object' &&
    body !== null &&
    'error' in body &&
    typeof (body as { error: unknown }).error === 'string'
  ) {
    return (body as { error: string }).error;
  }
  return null;
}

/** Error thrown for any non-2xx HTTP response from the AREA API. */
export class ApiError<TBody = unknown> extends Error {
  readonly status: number;
  /** Machine-readable code from `{ "error": "<code>" }`, when present. */
  readonly code: string | null;
  readonly body: TBody;

  constructor(status: number, body: TBody) {
    const code = extractApiErrorCode(body);
    super(
      code
        ? `API request failed (${status}: ${code})`
        : `API request failed (${status})`,
    );
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.body = body;
  }
}
