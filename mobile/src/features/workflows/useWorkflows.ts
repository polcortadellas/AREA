import { useCallback } from 'react';

import { useApiQuery, useAutoRefresh } from '../../api';
import type { WorkflowSummary } from './WorkflowList';

/** How often the workflow list polls while Home is visible and active. */
export const WORKFLOWS_POLL_INTERVAL_MS = 5_000;

/**
 * Fetches the user's workflows and keeps them up to date while the screen is
 * visible (on focus, app foreground, and periodic polling).
 */
export function useWorkflows() {
  const { state, reload } = useApiQuery<WorkflowSummary[]>('/workflows');

  const refreshInBackground = useCallback(() => {
    reload({ silent: true, keepDataOnError: true, skipIfLoading: true });
  }, [reload]);

  useAutoRefresh(refreshInBackground, WORKFLOWS_POLL_INTERVAL_MS);

  return { state, reload };
}
