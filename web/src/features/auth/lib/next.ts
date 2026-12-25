// In-app paths only, so `?next=//evil.example` cannot send the user to another site.
export function safeNext(next: string | null): string {
  if (!next || !next.startsWith('/') || /^\/[/\\]/.test(next)) {
    return '/';
  }
  return next;
}
