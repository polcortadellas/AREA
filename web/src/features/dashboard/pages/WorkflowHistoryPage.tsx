import { useMemo, useState } from 'react';
import { ArrowLeft, Pause, Pencil, Play, RefreshCw } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate, useParams } from 'react-router';

import { Button } from '@/shared/ui/button';
import { ToggleSwitch } from '@/shared/ui/toggle-switch';
import { DeadRunBanner } from '../components/DeadRunBanner';
import { RunListItem } from '../components/RunListItem';
import { RunStepTimeline } from '../components/RunStepTimeline';
import { StatusBadge } from '../components/StatusBadge';
import {
  useToggleWorkflowStatus,
  useTriggerWorkflowAction,
} from '../hooks/useWorkflowDashboard';
import {
  useReplayRunAction,
  useRunDetail,
  useWorkflowContext,
  useWorkflowRuns,
} from '../hooks/useWorkflowHistory';
import { dashboardErrorKey } from '../lib/errors';

const LIMIT_OPTIONS = [20, 50, 100] as const;

export function WorkflowHistoryPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { workflowId = '', runId } = useParams();

  const [limit, setLimit] = useState<number>(20);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const { workflow, summary } = useWorkflowContext(workflowId);
  const runsQuery = useWorkflowRuns(workflowId, limit);
  const runs = useMemo(() => runsQuery.data ?? [], [runsQuery.data]);

  const selectedRunId = runId ?? runs[0]?.id;
  const runDetailQuery = useRunDetail(selectedRunId);

  const toggleMutation = useToggleWorkflowStatus();
  const triggerMutation = useTriggerWorkflowAction();
  const replay = useReplayRunAction();

  const workflowName = summary?.name ?? t('dashboard.history.fallbackName');
  const isPaused = summary ? !summary.enabled : false;

  const handleToggle = () => {
    if (!summary) return;
    setFeedback(null);
    setActionError(null);
    const nextEnabled = !summary.enabled;

    toggleMutation.mutate(
      { workflowId: summary.id, data: { enabled: nextEnabled } },
      {
        onSuccess: () => {
          setFeedback(
            t(
              nextEnabled
                ? 'dashboard.feedback.resumed'
                : 'dashboard.feedback.paused',
              { name: summary.name },
            ),
          );
        },
        onError: err => {
          setActionError(t(dashboardErrorKey(err)));
        },
      },
    );
  };

  const handleTrigger = () => {
    if (!workflowId || isPaused) return;
    setFeedback(null);
    setActionError(null);

    triggerMutation.mutate(
      { workflowId },
      {
        onSuccess: accepted => {
          setFeedback(
            t('dashboard.feedback.triggered', { name: workflowName }),
          );
          if (accepted?.id) {
            void navigate(`/workflows/${workflowId}/runs/${accepted.id}`);
          }
        },
        onError: err => {
          setActionError(t(dashboardErrorKey(err)));
        },
      },
    );
  };

  const handleRefresh = () => {
    void runsQuery.refetch();
    if (selectedRunId) {
      void runDetailQuery.refetch();
    }
  };

  return (
    <div className="space-y-6">
      <div className="space-y-3">
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground hover:underline"
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
          {t('dashboard.history.backToDashboard')}
        </Link>

        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex min-w-0 flex-wrap items-center gap-3">
            <h1 className="text-[26px] leading-[34px] font-semibold [overflow-wrap:anywhere]">
              {workflowName}
            </h1>
            {summary && (
              <>
                <StatusBadge
                  kind="workflow"
                  status={summary.enabled ? 'active' : 'paused'}
                />
                <ToggleSwitch
                  checked={summary.enabled}
                  onCheckedChange={handleToggle}
                  label={t('dashboard.card.toggleLabel', {
                    name: summary.name,
                  })}
                  pending={toggleMutation.isPending}
                />
              </>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              disabled={isPaused || triggerMutation.isPending}
              aria-busy={triggerMutation.isPending || undefined}
              title={
                isPaused ? t('dashboard.card.runNowDisabledPaused') : undefined
              }
              onClick={handleTrigger}
            >
              <Play aria-hidden="true" />
              {triggerMutation.isPending
                ? t('dashboard.card.running')
                : t('dashboard.card.runNow')}
            </Button>

            <Button
              type="button"
              variant="outline"
              disabled={runsQuery.isFetching || runDetailQuery.isFetching}
              aria-busy={
                runsQuery.isFetching || runDetailQuery.isFetching || undefined
              }
              onClick={handleRefresh}
            >
              <RefreshCw
                aria-hidden="true"
                className={
                  runsQuery.isFetching || runDetailQuery.isFetching
                    ? 'animate-spin'
                    : undefined
                }
              />
              {t('dashboard.refresh')}
            </Button>

            <Button variant="ghost" asChild>
              <Link to={`/workflows/${workflowId}/edit`}>
                <Pencil aria-hidden="true" />
                {t('dashboard.card.edit')}
              </Link>
            </Button>
          </div>
        </div>
      </div>

      {isPaused && (
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <Pause aria-hidden="true" className="size-4 text-warning" />
          {t('dashboard.history.pausedNotice')}
        </p>
      )}

      {feedback && (
        <div
          role="status"
          aria-live="polite"
          className="rounded-md border border-success/30 bg-success-soft px-4 py-2.5 text-sm text-success"
        >
          {feedback}
        </div>
      )}

      {actionError && (
        <div
          role="alert"
          className="rounded-md border border-destructive/40 bg-destructive-soft px-4 py-2.5 text-sm text-destructive"
        >
          {actionError}
        </div>
      )}

      {runsQuery.isLoading ? (
        <p
          role="status"
          className="rounded-lg border p-8 text-center text-sm text-muted-foreground"
        >
          {t('dashboard.history.loadingRuns')}
        </p>
      ) : runsQuery.isError ? (
        <div
          role="alert"
          className="space-y-3 rounded-lg border border-destructive/40 bg-destructive-soft p-6 text-sm text-destructive"
        >
          <p className="font-medium">{t('dashboard.history.loadRunsError')}</p>
          <p>{t(dashboardErrorKey(runsQuery.error))}</p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void runsQuery.refetch()}
          >
            {t('dashboard.errors.retry')}
          </Button>
        </div>
      ) : runs.length === 0 ? (
        <div className="space-y-3 rounded-lg border border-dashed p-10 text-center">
          <p className="text-base font-medium">
            {t('dashboard.history.emptyRunsTitle')}
          </p>
          <p className="text-sm text-muted-foreground">
            {t('dashboard.history.emptyRunsDescription')}
          </p>
        </div>
      ) : (
        <div className="flex flex-wrap items-start gap-6">
          <section className="max-w-full min-w-0 flex-[1_1_300px] space-y-3 min-[900px]:max-w-[340px]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-baseline gap-2">
                <h2 className="text-base font-semibold">
                  {t('dashboard.history.runsHeading')}
                </h2>
                <span className="text-xs text-muted-foreground">
                  {t('dashboard.history.runsCount', { count: runs.length })}
                </span>
              </div>

              <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <span className="sr-only">
                  {t('dashboard.history.limitLabel')}
                </span>
                <select
                  aria-label={t('dashboard.history.limitLabel')}
                  value={limit}
                  onChange={event => setLimit(Number(event.target.value))}
                  className="h-8 rounded-md border border-input bg-card px-2 text-xs text-foreground"
                >
                  {LIMIT_OPTIONS.map(option => (
                    <option key={option} value={option}>
                      {option}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <ul className="space-y-2">
              {runs.map(run => (
                <RunListItem
                  key={run.id}
                  workflowId={workflowId}
                  run={run}
                  isSelected={run.id === selectedRunId}
                />
              ))}
            </ul>
          </section>

          <section
            aria-label={t('dashboard.history.runHeading')}
            className="min-w-0 flex-[999_1_560px] space-y-4"
          >
            {!selectedRunId ? (
              <div className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">
                {t('dashboard.history.selectRunPrompt')}
              </div>
            ) : runDetailQuery.isLoading ? (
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
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => void runDetailQuery.refetch()}
                >
                  {t('dashboard.errors.retry')}
                </Button>
              </div>
            ) : runDetailQuery.data ? (
              <>
                {runDetailQuery.data.status === 'DEAD' && (
                  <DeadRunBanner
                    run={runDetailQuery.data}
                    workflow={workflow}
                    actionLabel={t('dashboard.history.replayFailedSteps')}
                    replaying={replay.isPending}
                    onReplay={() =>
                      replay.mutate(
                        { runId: runDetailQuery.data!.id },
                        {
                          onSuccess: () => {
                            setFeedback(t('dashboard.dead.replayPending'));
                            void runsQuery.refetch();
                          },
                          onError: err =>
                            setActionError(t(dashboardErrorKey(err))),
                        },
                      )
                    }
                  />
                )}
                <RunStepTimeline
                  run={runDetailQuery.data}
                  workflow={workflow}
                />
              </>
            ) : null}
          </section>
        </div>
      )}
    </div>
  );
}
