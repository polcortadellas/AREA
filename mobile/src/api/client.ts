import { ApiError, parseJsonOrText } from '@area/shared';

export { ApiError };

export const API_TIMEOUT_MS = 10_000;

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

export function encodeQuery(params: Record<string, string>): string {
  return Object.entries(params)
    .map(
      ([key, value]) =>
        `${encodeURIComponent(key)}=${encodeURIComponent(value)}`,
    )
    .join('&');
}

export type ApiRequestOptions = {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  /** Serialised as JSON with `Content-Type: application/json`. */
  body?: unknown;
  /** Sent as `application/x-www-form-urlencoded` instead of `body`. */
  form?: Record<string, string>;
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
    form,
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
  let payload: string | undefined;
  if (form !== undefined) {
    headers['Content-Type'] = 'application/x-www-form-urlencoded';
    payload = encodeQuery(form);
  } else if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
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
      body: payload,
      signal: controller.signal,
    });
  } catch {
    throw new NetworkError(controller.signal.aborted ? 'timeout' : 'network');
  } finally {
    clearTimeout(timer);
  }

  const text = await response.text();
  const parsed = parseJsonOrText(text);

  if (!response.ok) {
    if (response.status === 401 && onUnauthorized) {
      await onUnauthorized();
    }
    throw new ApiError(response.status, parsed);
  }

  return parsed as T;
}
