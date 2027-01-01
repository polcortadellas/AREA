import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useNavigate, useParams } from 'react-router';

import { isActiveRunStatus, type RunStatus } from '@area/shared';
import { getListDeadRunsQueryKey } from '@/shared/api/generated/runs/runs';
import { useGetWorkflow } from '@/shared/api/generated/workflows/workflows';
import { CircleCheck } from 'lucide-react';

import { focusMain } from '@/shared/a11y/focusMain';
import { usePageTitle } from '@/shared/a11y/usePageTitle';
import { Alert, type AlertTone } from '@/shared/ui/alert';
import { Button } from '@/shared/ui/button';
import { EmptyState } from '@/shared/ui/empty-state';
import { DeadRunBanner } from '../components/DeadRunBanner';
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
  usePageTitle(t('dashboard.dead.title'));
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

  // Keeps the shown run while it is in the list, so a poll that brings a newer
  // one does not change what Replay acts on.
  const [shownRunId, setShownRunId] = useState<string>();
  const listedRunId =
    runs.find(({ id }) => id === shownRunId)?.id ?? runs[0]?.id;
  if (listedRunId !== shownRunId) setShownRunId(listedRunId);

  const selectedRunId = runId ?? listedRunId;
  const runDetailQuery = useRunDetail(selectedRunId);
  const run = runDetailQuery.data;
  const workflowQuery = useGetWorkflow(run?.workflow_id ?? '', {
    query: { enabled: Boolean(run?.workflow_id) },
  });

  // Reads the list as soon as the replay ends, so a run that died again shows
  // up without waiting for the next poll.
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
    // The banner with the button goes away.
    replay.mutate({ runId: id }, { onSuccess: () => focusMain() });
  };

  const isThisRun = replay.variables?.runId === selectedRunId;
  const replayError =
    isThisRun && replay.isError ? t(dashboardErrorKey(replay.error)) : null;
  let replayFeedback: { tone: AlertTone; text: string } | null = null;
  if (isThisRun && replay.isSuccess && run) {
    if (isActiveRunStatus(run.status)) {
      replayFeedback = {
        tone: 'info',
        text: t('dashboard.dead.replayPending'),
      };
    } else if (run.status === 'SUCCEEDED') {
      replayFeedback = {
        tone: 'success',
        text: t('dashboard.dead.replaySucceeded'),
      };
    } else {
      replayFeedback = {
        tone: 'danger',
        text: t('dashboard.dead.replayFailedAgain'),
      };
    }
  }

  const hasContent = runs.length > 0 || runId !== undefined;

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <h1 className="font-display text-[40px] leading-none font-extrabold tracking-[-0.03em] lg:text-[52px]">
          {t('dashboard.dead.title')}
        </h1>
        <p className="text-base font-medium text-muted-foreground">
          {t('dashboard.dead.subtitle')}
        </p>
      </div>

      {deadRunsQuery.isLoading ? (
        <p
          role="status"
          className="rounded-lg border-2 border-ink bg-card p-8 text-center text-sm text-muted-foreground"
        >
          {t('dashboard.dead.loading')}
        </p>
      ) : deadRunsQuery.isError ? (
        <Alert
          tone="danger"
          title={t('dashboard.dead.loadError')}
          action={
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void deadRunsQuery.refetch()}
            >
              {t('dashboard.errors.retry')}
            </Button>
          }
        >
          {t(dashboardErrorKey(deadRunsQuery.error))}
        </Alert>
      ) : !hasContent ? (
        <EmptyState
          icon={CircleCheck}
          title={t('dashboard.dead.emptyTitle')}
          text={t('dashboard.dead.emptyDescription')}
        />
      ) : (
        <div className="flex flex-wrap items-start gap-6">
          <section
            aria-labelledby="dead-runs-heading"
            className="max-w-full min-w-0 flex-[1_1_300px] overflow-hidden rounded-[16px] border-2 border-ink-strong bg-card shadow-hero shadow-m-yellow min-[900px]:max-w-[340px]"
          >
            <div className="border-b-2 border-ink-strong bg-m-yellow px-3.5 py-3 text-m-ink">
              <h2
                id="dead-runs-heading"
                className="font-display text-xl leading-[26px] font-extrabold tracking-[-0.01em]"
              >
                {t('dashboard.history.runsHeading')}
              </h2>
            </div>
            {runs.length === 0 ? (
              <p className="m-3.5 rounded-lg border border-dashed border-input p-4 text-center text-sm text-muted-foreground">
                {t('dashboard.dead.emptyTitle')}
              </p>
            ) : (
              <ul className="space-y-2.5 pt-3.5 pr-[18px] pb-[18px] pl-3.5">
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
            className="min-w-0 flex-[999_1_560px] space-y-4"
          >
            {runDetailQuery.isLoading ? (
              <p
                role="status"
                className="rounded-lg border-2 border-ink bg-card p-8 text-center text-sm text-muted-foreground"
              >
                {t('dashboard.history.loadingRunDetail')}
              </p>
            ) : runDetailQuery.isError ? (
              <Alert
                tone="danger"
                title={t('dashboard.history.loadRunDetailError')}
              >
                {t(dashboardErrorKey(runDetailQuery.error))}
              </Alert>
            ) : run ? (
              <>
                {isReplayable(run.status) && (
                  <DeadRunBanner
                    run={run}
                    workflow={workflowQuery.data}
                    actionLabel={t('dashboard.dead.replay')}
                    replaying={replay.isPending}
                    onReplay={() => handleReplay(run.id)}
                  />
                )}

                <div role="status" aria-live="polite">
                  {replayFeedback && (
                    <Alert tone={replayFeedback.tone} role="presentation">
                      {replayFeedback.text}
                    </Alert>
                  )}
                </div>
                {replayError && <Alert tone="danger">{replayError}</Alert>}

                <RunStepTimeline run={run} workflow={workflowQuery.data} />
              </>
            ) : null}
          </section>
        </div>
      )}
    </div>
  );
}
