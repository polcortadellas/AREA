import { useCallback, useEffect, useState } from 'react';

import { googleStartUrl, rememberPostLoginNext } from '../lib/googleOidc';
import { goTo } from '../lib/redirect';

/**
 * Starts the server-handled Google OIDC flow (GET /auth/google/start) after
 * saving the requested post-login destination for the callback page.
 */
export function useGoogleSignIn() {
  const [isPending, setIsPending] = useState(false);

  useEffect(() => {
    const reset = () => setIsPending(false);
    window.addEventListener('pageshow', reset);
    return () => window.removeEventListener('pageshow', reset);
  }, []);

  const start = useCallback((next: string | null) => {
    setIsPending(true);
    rememberPostLoginNext(next);
    goTo(googleStartUrl());
  }, []);

  return { start, isPending };
}
