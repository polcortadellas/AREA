import { ApiError } from '@/shared/api/http';

export function dashboardErrorKey(error: unknown) {
  if (!(error instanceof ApiError)) {
    return error instanceof TypeError
      ? ('dashboard.errors.network' as const)
      : ('dashboard.errors.unknown' as const);
  }
  if (error.status === 401) return 'dashboard.errors.unauthorized' as const;
  if (error.status === 404) return 'dashboard.errors.notFound' as const;
  // Only POST /runs/{runId}/replay answers 409 here (run_not_replayable).
  if (error.status === 409) return 'dashboard.errors.notReplayable' as const;
  return 'dashboard.errors.unknown' as const;
}
