import {
  ACTIVE_RUN_POLL_INTERVAL_MS,
  WORKFLOWS_POLL_INTERVAL_MS,
  isActiveRunStatus,
  type About,
  type LinkedService,
  type Run,
  type RunAccepted,
  type RunDetail,
  type Workflow,
} from '@area/shared';
import { useCallback, useMemo } from 'react';

import {
  useApi,
  useApiQuery,
  useAutoRefresh,
  type ReloadOptions,
} from '../../api';

export function useWorkflowDetail(workflowId: string) {
  const api = useApi();
  const {
    state: workflow,
    reload: reloadWorkflow,
    setData: setWorkflowData,
  } = useApiQuery<Workflow>(`/workflows/${workflowId}`);
  const { state: runs, reload: reloadRuns } = useApiQuery<Run[]>(
    `/workflows/${workflowId}/runs?limit=20`,
  );
  const { state: about, reload: reloadAbout } =
    useApiQuery<About>('/about.json');
  const { state: linkedServices, reload: reloadLinked } =
    useApiQuery<LinkedService[]>('/services');

  const hasActiveRuns = useMemo(
    () =>
      runs.status === 'loaded' &&
      runs.data.some(run => isActiveRunStatus(run.status)),
    [runs],
  );

  const refreshWorkflow = useCallback(() => {
    reloadWorkflow({
      silent: true,
      keepDataOnError: true,
      skipIfLoading: true,
    });
  }, [reloadWorkflow]);

  const refreshRuns = useCallback(() => {
    reloadRuns({ silent: true, keepDataOnError: true, skipIfLoading: true });
  }, [reloadRuns]);

  useAutoRefresh(refreshWorkflow, WORKFLOWS_POLL_INTERVAL_MS);
  useAutoRefresh(
    refreshRuns,
    hasActiveRuns ? ACTIVE_RUN_POLL_INTERVAL_MS : WORKFLOWS_POLL_INTERVAL_MS,
  );

  const reloadAll = useCallback(
    async (options?: ReloadOptions) => {
      await Promise.all([
        reloadWorkflow(options),
        reloadRuns(options),
        reloadAbout(options),
        reloadLinked(options),
      ]);
    },
    [reloadWorkflow, reloadRuns, reloadAbout, reloadLinked],
  );

  const toggleEnabled = useCallback(async (): Promise<boolean> => {
    if (workflow.status !== 'loaded') {
      return false;
    }
    const previous = workflow.data.enabled;
    const nextEnabled = !previous;
    setWorkflowData(current => ({ ...current, enabled: nextEnabled }));
    try {
      const updated = await api<Workflow>(`/workflows/${workflowId}`, {
        method: 'PATCH',
        body: { enabled: nextEnabled },
      });
      setWorkflowData(() => updated);
      return true;
    } catch {
      setWorkflowData(current => ({ ...current, enabled: previous }));
      return false;
    }
  }, [api, setWorkflowData, workflow, workflowId]);

  const triggerRun = useCallback(async (): Promise<RunAccepted | null> => {
    try {
      const accepted = await api<RunAccepted>(
        `/workflows/${workflowId}/trigger`,
        { method: 'POST' },
      );
      await reloadRuns({ silent: true, keepDataOnError: true });
      return accepted;
    } catch {
      return null;
    }
  }, [api, reloadRuns, workflowId]);

  return {
    workflow,
    runs,
    about,
    linkedServices,
    reloadAll,
    reloadRuns,
    toggleEnabled,
    triggerRun,
  };
}

export function useRunDetail(workflowId: string, runId: string) {
  const { state: run, reload: reloadRun } = useApiQuery<RunDetail>(
    `/runs/${runId}`,
  );
  const { state: workflow, reload: reloadWorkflow } = useApiQuery<Workflow>(
    `/workflows/${workflowId}`,
  );
  const { state: about, reload: reloadAbout } =
    useApiQuery<About>('/about.json');

  const isRunning = useMemo(
    () => run.status === 'loaded' && isActiveRunStatus(run.data.status),
    [run],
  );

  const refreshRun = useCallback(() => {
    reloadRun({ silent: true, keepDataOnError: true, skipIfLoading: true });
  }, [reloadRun]);

  useAutoRefresh(refreshRun, isRunning ? ACTIVE_RUN_POLL_INTERVAL_MS : 0);

  const reloadAll = useCallback(
    async (options?: ReloadOptions) => {
      await Promise.all([
        reloadRun(options),
        reloadWorkflow(options),
        reloadAbout(options),
      ]);
    },
    [reloadRun, reloadWorkflow, reloadAbout],
  );

  return { run, workflow, about, reloadAll, reloadRun };
}
