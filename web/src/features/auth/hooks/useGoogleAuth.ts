import { useCallback, useState } from 'react';

import { googleStartUrl, rememberPostLoginNext } from '../lib/googleOidc';
import { goTo } from '../lib/redirect';

/**
 * Starts the server-handled Google OIDC flow (GET /auth/google/start) after
 * saving the requested post-login destination for the callback page.
 */
export function useGoogleSignIn() {
  const [isPending, setIsPending] = useState(false);

  const start = useCallback((next: string | null) => {
    setIsPending(true);
    rememberPostLoginNext(next);
    goTo(googleStartUrl());
  }, []);

  return { start, isPending };
}
