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
  if (error.status === 409) {
    return 'auth.errors.googleUnverifiedEmail' as const;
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
    case 'access_denied':
      return 'auth.errors.googleCancelled' as const;
    case 'unverified_email':
    case 'oidc_email_not_verified':
      return 'auth.errors.googleUnverifiedEmail' as const;
    case 'invalid_state':
      return 'auth.errors.googleInvalidState' as const;
    case 'oidc_not_configured':
      return 'auth.errors.googleNotConfigured' as const;
    case 'oidc_failed':
      return 'auth.errors.googleFailed' as const;
    default:
      if (error.status === 404 || error.status === 503) {
        return 'auth.errors.googleNotConfigured' as const;
      }
      return 'auth.errors.unknown' as const;
  }
}

export function googleCallbackErrorKey(code: string) {
  switch (code) {
    case 'access_denied':
    case 'cancelled':
      return 'auth.errors.googleCancelled' as const;
    case 'unverified_email':
    case 'email_not_verified':
    case 'oidc_email_not_verified':
    case '409':
      return 'auth.errors.googleUnverifiedEmail' as const;
    case 'invalid_state':
      return 'auth.errors.googleInvalidState' as const;
    case 'network':
      return 'auth.errors.network' as const;
    case 'not_configured':
    case 'oidc_not_configured':
      return 'auth.errors.googleNotConfigured' as const;
    default:
      return 'auth.errors.googleFailed' as const;
  }
}

export function googleErrorCode(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 409) return 'unverified_email';
    const code = errorCodeFrom(error);
    switch (code) {
      case 'access_denied':
        return 'access_denied';
      case 'invalid_state':
        return 'invalid_state';
      case 'unverified_email':
      case 'email_not_verified':
      case 'oidc_email_not_verified':
        return 'unverified_email';
      case 'oidc_not_configured':
        return 'not_configured';
      default:
        if (error.status === 404 || error.status === 503) {
          return 'not_configured';
        }
        return 'oidc_failed';
    }
  }
  if (error instanceof TypeError) {
    return 'network';
  }
  return 'oidc_failed';
}
