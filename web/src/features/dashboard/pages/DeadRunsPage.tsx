import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { RotateCcw } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useParams } from 'react-router';

import { isActiveRunStatus, type RunStatus } from '@area/shared';
import { getListDeadRunsQueryKey } from '@/shared/api/generated/runs/runs';
import { useGetWorkflow } from '@/shared/api/generated/workflows/workflows';
import { Button } from '@/shared/ui/button';
import { DeadRunListItem } from '../components/DeadRunListItem';
import { RunStepTimeline } from '../components/RunStepTimeline';
import {
  useDeadRuns,
  useReplayRunAction,
  useRunDetail,
} from '../hooks/useWorkflowHistory';
import { dashboardErrorKey } from '../lib/errors';

const isReplayable = (status: RunStatus) =>
  status === 'DEAD' || status === 'FAILED';

export function DeadRunsPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { runId } = useParams();

  const replay = useReplayRunAction();
  // Replay keeps the run's ID, so the run being replayed is the mutation's.
  const replayedId = replay.isSuccess ? replay.variables.runId : undefined;
  const replayedStatus = useRunDetail(replayedId).data?.status;
  const replayActive =
    replayedStatus !== undefined && isActiveRunStatus(replayedStatus);

  const deadRunsQuery = useDeadRuns(replayActive);
  const runs = deadRunsQuery.data ?? [];

  const selectedRunId = runId ?? runs[0]?.id;
  const runDetailQuery = useRunDetail(selectedRunId);
  const run = runDetailQuery.data;
  const workflowQuery = useGetWorkflow(run?.workflow_id ?? '', {
    query: { enabled: Boolean(run?.workflow_id) },
  });

  // The list stops polling when the replay ends: read it once more, so a run
  // that died again shows up.
  useEffect(() => {
    if (replayedStatus && !isActiveRunStatus(replayedStatus)) {
      void queryClient.invalidateQueries({
        queryKey: getListDeadRunsQueryKey(),
      });
    }
  }, [replayedStatus, queryClient]);

  const handleReplay = (id: string) => {
    // Pin the run in the URL: it leaves the list as soon as it is PENDING.
    if (!runId) void navigate(`/runs/dead/${id}`, { replace: true });
    replay.mutate({ runId: id });
  };

  const isThisRun = replay.variables?.runId === selectedRunId;
  const replayError =
    isThisRun && replay.isError ? t(dashboardErrorKey(replay.error)) : null;
  let replayFeedback: string | null = null;
  if (isThisRun && replay.isSuccess && run) {
    if (isActiveRunStatus(run.status)) {
      replayFeedback = t('dashboard.dead.replayPending');
    } else if (run.status === 'SUCCEEDED') {
      replayFeedback = t('dashboard.dead.replaySucceeded');
    } else {
      replayFeedback = t('dashboard.dead.replayFailedAgain');
    }
  }
  const isReplaying =
    replay.isPending || (run !== undefined && isActiveRunStatus(run.status));

  const hasContent = runs.length > 0 || runId !== undefined;

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold">{t('dashboard.dead.title')}</h1>
        <p className="text-sm text-muted-foreground">
          {t('dashboard.dead.subtitle')}
        </p>
      </div>

      {deadRunsQuery.isLoading ? (
        <p
          role="status"
          className="rounded-lg border p-8 text-center text-sm text-muted-foreground"
        >
          {t('dashboard.dead.loading')}
        </p>
      ) : deadRunsQuery.isError ? (
        <div
          role="alert"
          className="space-y-3 rounded-lg border border-destructive/40 bg-destructive-soft p-6 text-sm text-destructive"
        >
          <p className="font-medium">{t('dashboard.dead.loadError')}</p>
          <p>{t(dashboardErrorKey(deadRunsQuery.error))}</p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void deadRunsQuery.refetch()}
          >
            {t('dashboard.errors.retry')}
          </Button>
        </div>
      ) : !hasContent ? (
        <div className="space-y-3 rounded-lg border border-dashed p-10 text-center">
          <p className="text-base font-medium">
            {t('dashboard.dead.emptyTitle')}
          </p>
          <p className="text-sm text-muted-foreground">
            {t('dashboard.dead.emptyDescription')}
          </p>
        </div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-[20rem_1fr]">
          <section aria-labelledby="dead-runs-heading" className="space-y-3">
            <h2 id="dead-runs-heading" className="text-base font-semibold">
              {t('dashboard.history.runsHeading')}
            </h2>
            {runs.length === 0 ? (
              <p className="rounded-lg border border-dashed p-4 text-center text-sm text-muted-foreground">
                {t('dashboard.dead.emptyTitle')}
              </p>
            ) : (
              <ul className="space-y-2">
                {runs.map(deadRun => (
                  <DeadRunListItem
                    key={deadRun.id}
                    run={deadRun}
                    isSelected={deadRun.id === selectedRunId}
                  />
                ))}
              </ul>
            )}
          </section>

          <section
            aria-label={t('dashboard.history.runHeading')}
            className="space-y-4"
          >
            {runDetailQuery.isLoading ? (
              <p
                role="status"
                className="rounded-lg border p-8 text-center text-sm text-muted-foreground"
              >
                {t('dashboard.history.loadingRunDetail')}
              </p>
            ) : runDetailQuery.isError ? (
              <div
                role="alert"
                className="space-y-3 rounded-lg border border-destructive/40 bg-destructive-soft p-6 text-sm text-destructive"
              >
                <p className="font-medium">
                  {t('dashboard.history.loadRunDetailError')}
                </p>
                <p>{t(dashboardErrorKey(runDetailQuery.error))}</p>
              </div>
            ) : run ? (
              <>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <p className="text-sm text-muted-foreground">
                    {t('dashboard.dead.replayHint')}
                  </p>
                  <Button
                    type="button"
                    size="sm"
                    disabled={isReplaying || !isReplayable(run.status)}
                    onClick={() => handleReplay(run.id)}
                  >
                    <RotateCcw aria-hidden="true" />
                    {isReplaying
                      ? t('dashboard.dead.replaying')
                      : t('dashboard.dead.replay')}
                  </Button>
                </div>

                <div role="status" aria-live="polite">
                  {replayFeedback && (
                    <p className="rounded-md border px-4 py-2.5 text-sm">
                      {replayFeedback}
                    </p>
                  )}
                </div>
                {replayError && (
                  <div
                    role="alert"
                    className="rounded-md border border-destructive/40 bg-destructive-soft px-4 py-2.5 text-sm text-destructive"
                  >
                    {replayError}
                  </div>
                )}

                <RunStepTimeline run={run} workflow={workflowQuery.data} />
              </>
            ) : null}
          </section>
        </div>
      )}
    </div>
  );
}
