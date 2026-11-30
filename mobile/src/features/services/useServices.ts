import type { About, LinkedService } from '@area/shared';
import { useCallback } from 'react';

import { useApiQuery, useAutoRefresh, type ReloadOptions } from '../../api';

/** Refresh services catalog when returning to the screen; no aggressive polling needed. */
const SERVICES_POLL_INTERVAL_MS = 30_000;

export function useAbout() {
  return useApiQuery<About>('/about.json');
}

export function useServicesCatalog() {
  const { state: about, reload: reloadAbout } =
    useApiQuery<About>('/about.json');
  const { state: linkedServices, reload: reloadLinked } =
    useApiQuery<LinkedService[]>('/services');

  const reload = useCallback(
    async (options?: ReloadOptions) => {
      await Promise.all([reloadAbout(options), reloadLinked(options)]);
    },
    [reloadAbout, reloadLinked],
  );

  const refreshInBackground = useCallback(() => {
    reload({ silent: true, keepDataOnError: true, skipIfLoading: true });
  }, [reload]);

  useAutoRefresh(refreshInBackground, SERVICES_POLL_INTERVAL_MS);

  return { about, linkedServices, reload };
}
