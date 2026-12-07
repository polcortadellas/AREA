import { useEffect, useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate, useSearchParams } from 'react-router';

import { useLogin } from '@/shared/api/generated/auth/auth';
import { Button } from '@/shared/ui/button';
import { Form } from '@/shared/ui/form';
import { AuthCard, FormAlert } from '../components/AuthCard';
import { GoogleSignInButton } from '../components/GoogleSignInButton';
import { InputField } from '../components/InputField';
import { useGoogleAuthorize } from '../hooks/useGoogleAuth';
import { useStartSession } from '../hooks/useSessionActions';
import { authErrorKey, googleCallbackErrorKey } from '../lib/errors';
import { safeNext } from '../lib/next';
import { loginSchema, type LoginValues } from '../lib/schemas';

/**
 * The Google OIDC callback may redirect back to /login?error=<code>. Keep the
 * error code in state so switching language re-translates it, and strip it
 * from the URL so a reload does not show it again (while keeping ?next=).
 */
function useCallbackError() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [errorCode, setErrorCode] = useState<string | null>(() =>
    searchParams.get('error'),
  );

  useEffect(() => {
    const paramError = searchParams.get('error');
    if (paramError) {
      setErrorCode(paramError);
      const next = new URLSearchParams(searchParams);
      next.delete('error');
      setSearchParams(next, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  return { errorCode, clear: () => setErrorCode(null) };
}

export function LoginPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const startSession = useStartSession();
  const login = useLogin();
  const googleAuthorize = useGoogleAuthorize();
  const callbackError = useCallbackError();
  const form = useForm<LoginValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: '', password: '' },
  });

  const onSubmit = form.handleSubmit(values => {
    callbackError.clear();
    googleAuthorize.reset();
    login.mutate(
      { data: values },
      {
        onSuccess: async () => {
          await startSession();
          await navigate(safeNext(searchParams.get('next')), { replace: true });
        },
      },
    );
  });

  const onGoogleSignIn = () => {
    callbackError.clear();
    login.reset();
    googleAuthorize.mutate(searchParams.get('next'));
  };

  const localAlert = login.error ? t(authErrorKey(login.error)) : null;
  const googleAlert = googleAuthorize.error
    ? t(authErrorKey(googleAuthorize.error))
    : callbackError.errorCode
      ? t(googleCallbackErrorKey(callbackError.errorCode))
      : null;

  const isBusy = login.isPending || googleAuthorize.isPending;

  return (
    <AuthCard title={t('auth.login.title')}>
      <Form {...form}>
        <form onSubmit={onSubmit} noValidate className="space-y-4">
          <InputField
            control={form.control}
            name="email"
            label={t('auth.email')}
            type="email"
            autoComplete="email"
          />
          <InputField
            control={form.control}
            name="password"
            label={t('auth.password')}
            type="password"
            autoComplete="current-password"
          />
          <FormAlert>{localAlert}</FormAlert>
          <Button type="submit" className="w-full" disabled={isBusy}>
            {login.isPending
              ? t('auth.login.submitting')
              : t('auth.login.submit')}
          </Button>
        </form>
      </Form>

      <div className="relative flex items-center" aria-hidden="true">
        <div className="border-border flex-1 border-t" />
        <span className="text-muted-foreground px-3 text-xs uppercase">
          {t('auth.login.or')}
        </span>
        <div className="border-border flex-1 border-t" />
      </div>

      <div className="space-y-3">
        <FormAlert>{googleAlert}</FormAlert>
        <GoogleSignInButton
          onClick={onGoogleSignIn}
          isPending={googleAuthorize.isPending}
          disabled={isBusy}
        />
      </div>

      <p className="text-muted-foreground text-sm">
        {t('auth.login.noAccount')}{' '}
        <Link to="/register" className="text-foreground underline">
          {t('auth.login.register')}
        </Link>
      </p>
    </AuthCard>
  );
}
