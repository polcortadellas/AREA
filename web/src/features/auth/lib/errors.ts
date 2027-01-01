import { ApiError } from '@/shared/api/http';

function errorCodeFrom(error: ApiError): string | undefined {
  const code = (error.body as { error?: unknown } | undefined)?.error;
  return typeof code === 'string' ? code : undefined;
}

export function authErrorKey(error: unknown) {
  if (!(error instanceof ApiError)) {
    return error instanceof TypeError
      ? ('auth.errors.network' as const)
      : ('auth.errors.unknown' as const);
  }
  const code = errorCodeFrom(error);
  switch (code) {
    case 'invalid_credentials':
      return 'auth.errors.invalidCredentials' as const;
    case 'email_not_verified':
      return 'auth.errors.emailNotVerified' as const;
    case 'invalid_token':
      return 'auth.errors.invalidToken' as const;
    case 'invalid_email':
      return 'auth.errors.invalidEmail' as const;
    case 'weak_password':
      return 'auth.errors.weakPassword' as const;
    case 'too_many_attempts':
      return 'auth.errors.tooManyAttempts' as const;
    default:
      return 'auth.errors.unknown' as const;
  }
}

export function googleCallbackErrorKey(code: string) {
  switch (code) {
    case 'access_denied':
      return 'auth.errors.googleCancelled' as const;
    case 'unverified_email':
      return 'auth.errors.googleUnverifiedEmail' as const;
    case 'invalid_state':
      return 'auth.errors.googleInvalidState' as const;
    case 'not_configured':
      return 'auth.errors.googleNotConfigured' as const;
    case 'network':
      return 'auth.errors.network' as const;
    default:
      return 'auth.errors.googleFailed' as const;
  }
}

export function googleErrorCode(error: unknown): string {
  if (error instanceof TypeError) {
    return 'network';
  }
  return 'oidc_failed';
}
