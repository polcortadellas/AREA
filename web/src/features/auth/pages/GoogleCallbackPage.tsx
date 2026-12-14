import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useSearchParams } from 'react-router';

import { AuthCard } from '../components/AuthCard';
import { useStartSession } from '../hooks/useSessionActions';
import { googleErrorCode } from '../lib/errors';
import { consumePostLoginNext } from '../lib/googleOidc';

function loginErrorUrl(errorCode: string, next: string): string {
  const params = new URLSearchParams({ error: errorCode });
  if (next !== '/') {
    params.set('next', next);
  }
  return `/login?${params.toString()}`;
}

/**
 * Handles the return from server-side Google OIDC sign-in (/auth/google/callback).
 * The server validates the callback, sets the HttpOnly session cookie (or
 * redirects with ?error=...), and sends the browser here.
 */
export function GoogleCallbackPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const startSession = useStartSession();
  const startedRef = useRef(false);

  useEffect(() => {
    if (startedRef.current) return;
    startedRef.current = true;

    const providerError = searchParams.get('error');
    const destination = consumePostLoginNext(searchParams.get('next'));

    if (providerError) {
      void navigate(loginErrorUrl(providerError, destination), {
        replace: true,
      });
      return;
    }

    const finish = async () => {
      try {
        const user = await startSession();
        if (user) {
          await navigate(destination, { replace: true });
        } else {
          await navigate(loginErrorUrl('oidc_failed', destination), {
            replace: true,
          });
        }
      } catch (error) {
        await navigate(loginErrorUrl(googleErrorCode(error), destination), {
          replace: true,
        });
      }
    };

    void finish();
  }, [navigate, searchParams, startSession]);

  return (
    <AuthCard title={t('auth.google.callbackTitle')}>
      <p role="status" className="text-muted-foreground text-sm">
        {t('auth.google.completing')}
      </p>
    </AuthCard>
  );
}
