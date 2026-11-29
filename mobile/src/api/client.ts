export const API_TIMEOUT_MS = 10_000;

/** Error thrown for any non-2xx HTTP response from the AREA API. */
export class ApiError extends Error {
  readonly status: number;
  /** Machine-readable code from `{ "error": "<code>" }`, when present. */
  readonly code: string | null;
  readonly body: unknown;

  constructor(status: number, body: unknown) {
    const code = extractErrorCode(body);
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

/** Error thrown when the server cannot be reached or times out. */
export class NetworkError extends Error {
  readonly reason: 'timeout' | 'network';

  constructor(reason: 'timeout' | 'network') {
    super(
      reason === 'timeout' ? 'Request timed out' : 'Network request failed',
    );
    this.name = 'NetworkError';
    this.reason = reason;
  }
}

export type ApiRequestOptions = {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  /** Serialised as JSON with `Content-Type: application/json`. */
  body?: unknown;
  /** Sent as `Authorization: Bearer <token>` when provided. */
  token?: string | null;
  /** Invoked before throwing on HTTP 401 so the app can clear the session. */
  onUnauthorized?: () => void | Promise<void>;
  headers?: Record<string, string>;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
};

/**
 * Single HTTP entry point for AREA API calls. Adds Bearer auth when a token is
 * given, encodes JSON bodies, enforces a timeout, and delegates 401 handling
 * to `onUnauthorized`.
 */
export async function apiFetch<T>(
  baseUrl: string,
  path: string,
  options: ApiRequestOptions = {},
): Promise<T> {
  const {
    method = 'GET',
    body,
    token,
    onUnauthorized,
    headers: extraHeaders,
    timeoutMs = API_TIMEOUT_MS,
    fetchImpl = fetch,
  } = options;

  const headers: Record<string, string> = {
    Accept: 'application/json',
    ...extraHeaders,
  };
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  let response: Response;
  try {
    response = await fetchImpl(`${baseUrl}${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });
  } catch {
    throw new NetworkError(controller.signal.aborted ? 'timeout' : 'network');
  } finally {
    clearTimeout(timer);
  }

  const text = await response.text();
  const parsed = parseBody(text);

  if (!response.ok) {
    if (response.status === 401 && onUnauthorized) {
      await onUnauthorized();
    }
    throw new ApiError(response.status, parsed);
  }

  return parsed as T;
}

function parseBody(text: string): unknown {
  if (!text) {
    return undefined;
  }
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

function extractErrorCode(body: unknown): string | null {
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
