import {
  ACTIVE_RUN_POLL_INTERVAL_MS,
  WORKFLOWS_POLL_INTERVAL_MS,
  isActiveRunStatus,
  type WorkflowSummary,
} from '@area/shared';

import { useQueryClient } from '@tanstack/react-query';

import {
  getGetRunQueryKey,
  getListDeadRunsQueryKey,
  useGetRun,
  useListDeadRuns,
  useListRuns,
  useReplayRun,
} from '@/shared/api/generated/runs/runs';
import {
  useGetWorkflow,
  useListWorkflows,
} from '@/shared/api/generated/workflows/workflows';

/** Polls faster while a replayed run is active. Always fetches on mount: the dashboard caches this list too. */
export function useDeadRuns(replayActive: boolean) {
  return useListDeadRuns({
    query: {
      refetchInterval: replayActive
        ? ACTIVE_RUN_POLL_INTERVAL_MS
        : WORKFLOWS_POLL_INTERVAL_MS,
      refetchOnMount: 'always',
    },
  });
}

export function useReplayRunAction() {
  const queryClient = useQueryClient();

  return useReplayRun({
    mutation: {
      // Awaited so the button stays disabled until the run shows as PENDING.
      onSuccess: (_data, { runId }) =>
        Promise.all([
          queryClient.invalidateQueries({ queryKey: getGetRunQueryKey(runId) }),
          queryClient.invalidateQueries({
            queryKey: getListDeadRunsQueryKey(),
          }),
        ]),
    },
  });
}

export function useWorkflowRuns(workflowId: string, limit: number) {
  return useListRuns(
    workflowId,
    { limit },
    {
      query: {
        enabled: Boolean(workflowId),
        refetchInterval: query => {
          const runs = query.state.data;
          if (!runs) return false;
          return runs.some(r => isActiveRunStatus(r.status))
            ? ACTIVE_RUN_POLL_INTERVAL_MS
            : false;
        },
      },
    },
  );
}

export function useRunDetail(runId: string | undefined) {
  return useGetRun(runId ?? '', {
    query: {
      enabled: Boolean(runId),
      refetchInterval: query => {
        const run = query.state.data;
        if (!run) return false;
        return isActiveRunStatus(run.status)
          ? ACTIVE_RUN_POLL_INTERVAL_MS
          : false;
      },
    },
  });
}

/**
 * Resolves the workflow header and optional node metadata for the history view.
 * Falls back gracefully to the workflow summary list if GET /workflows/:id is unavailable.
 */
export function useWorkflowContext(workflowId: string) {
  const detailQuery = useGetWorkflow(workflowId, {
    query: {
      enabled: Boolean(workflowId),
      retry: false,
      refetchInterval: WORKFLOWS_POLL_INTERVAL_MS,
      refetchOnWindowFocus: 'always',
    },
  });
  const listQuery = useListWorkflows({
    query: {
      refetchInterval: WORKFLOWS_POLL_INTERVAL_MS,
      refetchOnWindowFocus: 'always',
    },
  });

  const summary: WorkflowSummary | undefined =
    detailQuery.data ?? listQuery.data?.find(w => w.id === workflowId);

  return {
    workflow: detailQuery.data ?? null,
    summary: summary ?? null,
    isLoading: detailQuery.isLoading && listQuery.isLoading,
  };
}
