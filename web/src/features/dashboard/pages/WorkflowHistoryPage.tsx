import { useMemo, useState } from 'react';
import {
  ArrowLeft,
  History,
  Pause,
  Pencil,
  Play,
  RefreshCw,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate, useParams } from 'react-router';

import { focusMain } from '@/shared/a11y/focusMain';
import { usePageTitle } from '@/shared/a11y/usePageTitle';
import { Alert } from '@/shared/ui/alert';
import { Button } from '@/shared/ui/button';
import { EmptyState } from '@/shared/ui/empty-state';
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
import type { ActionErrorKey, Feedback } from '../lib/feedback';

const LIMIT_OPTIONS = [20, 50, 100] as const;

export function WorkflowHistoryPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { workflowId = '', runId } = useParams();

  const [limit, setLimit] = useState<number>(20);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [actionError, setActionError] = useState<ActionErrorKey | null>(null);

  const { workflow, summary } = useWorkflowContext(workflowId);
  const runsQuery = useWorkflowRuns(workflowId, limit);
  const runs = useMemo(() => runsQuery.data ?? [], [runsQuery.data]);

  const selectedRunId = runId ?? runs[0]?.id;
  const runDetailQuery = useRunDetail(selectedRunId);

  const toggleMutation = useToggleWorkflowStatus();
  const triggerMutation = useTriggerWorkflowAction();
  const replay = useReplayRunAction();

  const workflowName = summary?.name ?? t('dashboard.history.fallbackName');
  usePageTitle(t('dashboard.history.pageTitle', { name: workflowName }));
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
          setFeedback({
            key: nextEnabled
              ? 'dashboard.feedback.resumed'
              : 'dashboard.feedback.paused',
            name: summary.name,
          });
        },
        onError: err => {
          setActionError(dashboardErrorKey(err));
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
          setFeedback({
            key: 'dashboard.feedback.triggered',
            name: workflowName,
          });
          if (accepted?.id) {
            void navigate(`/workflows/${workflowId}/runs/${accepted.id}`);
          }
        },
        onError: err => {
          setActionError(dashboardErrorKey(err));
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
          className="inline-flex min-h-8 items-center gap-1.5 self-start text-sm font-medium"
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
          {t('dashboard.history.backToDashboard')}
        </Link>

        {/* Loud header card: Memphis blue, m-ink on it in both themes. */}
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 rounded-[20px] border-2 border-m-ink bg-m-blue px-7 py-6 text-m-ink shadow-hero">
          <div className="flex min-w-0 flex-[1_1_360px] flex-wrap items-center gap-x-3 gap-y-2">
            <h1 className="font-display text-[32px] leading-[38px] font-extrabold tracking-[-0.02em] text-m-ink [overflow-wrap:anywhere]">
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
              className="border-m-ink bg-m-paper text-m-ink shadow-press shadow-m-ink hover:bg-m-paper hover:text-m-ink"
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

            <Button
              variant="outline"
              asChild
              className="border-m-ink bg-transparent text-m-ink hover:bg-m-paper hover:text-m-ink"
            >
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
          <Pause aria-hidden="true" className="size-4" />
          {t('dashboard.history.pausedNotice')}
        </p>
      )}

      {/* Always on the page: screen readers miss regions added with their text. */}
      <div role="status" className="empty:sr-only">
        {feedback && (
          <Alert tone="info" role="presentation">
            {t(feedback.key, { name: feedback.name })}
          </Alert>
        )}
      </div>

      {actionError && <Alert tone="danger">{t(actionError)}</Alert>}

      {runsQuery.isLoading ? (
        <p
          role="status"
          className="rounded-lg border-2 border-ink bg-card p-8 text-center text-sm text-muted-foreground"
        >
          {t('dashboard.history.loadingRuns')}
        </p>
      ) : runsQuery.isError ? (
        <Alert
          tone="danger"
          title={t('dashboard.history.loadRunsError')}
          action={
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void runsQuery.refetch()}
            >
              {t('dashboard.errors.retry')}
            </Button>
          }
        >
          {t(dashboardErrorKey(runsQuery.error))}
        </Alert>
      ) : runs.length === 0 ? (
        <EmptyState
          icon={History}
          title={t('dashboard.history.emptyRunsTitle')}
          text={t('dashboard.history.emptyRunsDescription')}
        />
      ) : (
        <div className="flex flex-wrap items-start gap-6">
          <section className="max-w-full min-w-0 flex-[1_1_300px] overflow-hidden rounded-[16px] border-2 border-ink-strong bg-card shadow-hero shadow-m-yellow min-[900px]:max-w-[340px]">
            {/* Yellow header strip; m-ink on it in both themes. */}
            <div className="flex flex-wrap items-center gap-2.5 border-b-2 border-ink-strong bg-m-yellow px-3.5 py-3 text-m-ink">
              <h2 className="font-display text-xl leading-[26px] font-extrabold tracking-[-0.01em]">
                {t('dashboard.history.runsHeading')}
              </h2>
              <span className="inline-flex h-6 -rotate-3 items-center rounded-full border-2 border-m-ink bg-m-paper px-[9px] font-mono text-xs font-semibold whitespace-nowrap">
                {t('dashboard.history.runsCount', { count: runs.length })}
              </span>
              <span className="flex-1" />
              <label className="flex items-center gap-1.5 text-[13px] font-medium">
                <span className="sr-only">
                  {t('dashboard.history.limitLabel')}
                </span>
                <select
                  aria-label={t('dashboard.history.limitLabel')}
                  value={limit}
                  onChange={event => setLimit(Number(event.target.value))}
                  className="h-8 rounded-md border-2 border-m-ink bg-m-paper px-2 text-[13px] font-medium text-m-ink shadow-[2px_2px_0_var(--m-ink)]"
                >
                  {LIMIT_OPTIONS.map(option => (
                    <option key={option} value={option}>
                      {option}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <ul className="space-y-2.5 pt-3.5 pr-[18px] pb-[18px] pl-3.5">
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
              <div className="rounded-lg border border-dashed border-input p-8 text-center text-sm text-muted-foreground">
                {t('dashboard.history.selectRunPrompt')}
              </div>
            ) : runDetailQuery.isLoading ? (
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
                action={
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => void runDetailQuery.refetch()}
                  >
                    {t('dashboard.errors.retry')}
                  </Button>
                }
              >
                {t(dashboardErrorKey(runDetailQuery.error))}
              </Alert>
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
                            setFeedback({
                              key: 'dashboard.dead.replayPending',
                            });
                            // The banner with the button goes away.
                            focusMain();
                            void runsQuery.refetch();
                          },
                          onError: err =>
                            setActionError(dashboardErrorKey(err)),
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
