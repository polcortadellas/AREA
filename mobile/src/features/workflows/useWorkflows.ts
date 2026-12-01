import {
  WORKFLOWS_POLL_INTERVAL_MS,
  findUnlinkedWorkflowServices,
  unlinkedOAuth2Services,
  type About,
  type LinkedService,
  type Workflow,
  type WorkflowSummary,
} from '@area/shared';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { useApi, useApiQuery, useAutoRefresh } from '../../api';

export { WORKFLOWS_POLL_INTERVAL_MS };

/**
 * Fetches the user's workflows, keeps them up to date while the screen is
 * visible, and exposes an optimistic active/pause toggle backed by
 * `PATCH /workflows/:id`.
 */
export function useWorkflows() {
  const api = useApi();
  const { state, reload, setData } =
    useApiQuery<WorkflowSummary[]>('/workflows');

  const refreshInBackground = useCallback(() => {
    reload({ silent: true, keepDataOnError: true, skipIfLoading: true });
  }, [reload]);

  useAutoRefresh(refreshInBackground, WORKFLOWS_POLL_INTERVAL_MS);

  const toggleWorkflow = useCallback(
    async (workflow: WorkflowSummary): Promise<boolean> => {
      const nextEnabled = !workflow.enabled;
      setData(list =>
        list.map(wf =>
          wf.id === workflow.id ? { ...wf, enabled: nextEnabled } : wf,
        ),
      );
      try {
        const updated = await api<Workflow>(`/workflows/${workflow.id}`, {
          method: 'PATCH',
          body: { enabled: nextEnabled },
        });
        setData(list =>
          list.map(wf =>
            wf.id === workflow.id
              ? {
                  ...wf,
                  name: updated.name,
                  enabled: updated.enabled,
                  updated_at: updated.updated_at,
                }
              : wf,
          ),
        );
        return true;
      } catch {
        setData(list =>
          list.map(wf =>
            wf.id === workflow.id ? { ...wf, enabled: workflow.enabled } : wf,
          ),
        );
        return false;
      }
    },
    [api, setData],
  );

  return { state, reload, toggleWorkflow };
}

/**
 * Mirrors Web's `useUnlinkedServicesByWorkflow`: fetches workflow details only
 * when at least one OAuth2 service in `/about.json` is not linked yet.
 */
export function useUnlinkedServicesByWorkflow(
  workflows: ReadonlyArray<WorkflowSummary>,
  about: About | undefined,
  linkedServices: ReadonlyArray<LinkedService> | undefined,
) {
  const api = useApi();
  const [unlinkedByWorkflowId, setUnlinkedByWorkflowId] = useState<
    Map<string, string[]>
  >(() => new Map());
  const latest = useRef(0);

  const hasUnlinkedOAuth2 = useMemo(
    () => unlinkedOAuth2Services(about, linkedServices).size > 0,
    [about, linkedServices],
  );

  const workflowIdsKey = useMemo(
    () => workflows.map(wf => wf.id).join(','),
    [workflows],
  );

  const load = useCallback(async () => {
    const id = ++latest.current;
    if (!hasUnlinkedOAuth2 || !about || !linkedServices || !workflowIdsKey) {
      setUnlinkedByWorkflowId(new Map());
      return;
    }

    const ids = workflowIdsKey.split(',');
    const results = await Promise.all(
      ids.map(async workflowId => {
        try {
          const detail = await api<Workflow>(`/workflows/${workflowId}`);
          return { workflowId, detail };
        } catch {
          return { workflowId, detail: null };
        }
      }),
    );

    if (id !== latest.current) {
      return;
    }

    const next = new Map<string, string[]>();
    for (const { workflowId, detail } of results) {
      if (!detail || !Array.isArray(detail.nodes)) {
        continue;
      }
      const unlinked = findUnlinkedWorkflowServices(
        about,
        linkedServices,
        detail.nodes,
      );
      if (unlinked.length > 0) {
        next.set(workflowId, unlinked);
      }
    }
    setUnlinkedByWorkflowId(next);
  }, [about, api, hasUnlinkedOAuth2, linkedServices, workflowIdsKey]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(
    () => () => {
      latest.current = -1;
    },
    [],
  );

  return { unlinkedByWorkflowId, reload: load };
}
