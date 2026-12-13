import { useMemo, useState } from 'react';
import {
  ChevronRight,
  CircleCheck,
  CircleX,
  Loader2,
  OctagonX,
  Plus,
  RefreshCw,
  Search,
  SearchX,
  TriangleAlert,
  Workflow,
  X,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';

import {
  computeWorkflowStats,
  filterWorkflows,
  type WorkflowStatusFilter,
  type WorkflowSummary,
} from '@area/shared';
import { cn } from '@/shared/lib/utils';
import { Button } from '@/shared/ui/button';
import { EmptyState } from '@/shared/ui/empty-state';
import { Input } from '@/shared/ui/input';
import { Label } from '@/shared/ui/label';
import { WorkflowCard } from '../components/WorkflowCard';
import {
  useDeleteWorkflowAction,
  useToggleWorkflowStatus,
  useTriggerWorkflowAction,
  useUnlinkedServicesByWorkflow,
  useWorkflowsList,
} from '../hooks/useWorkflowDashboard';
import { useDeadRuns } from '../hooks/useWorkflowHistory';
import { dashboardErrorKey } from '../lib/errors';

export function DashboardPage() {
  const { t } = useTranslation();
  const [filter, setFilter] = useState<WorkflowStatusFilter>('all');
  const [search, setSearch] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [triggeringId, setTriggeringId] = useState<string | null>(null);

  const workflowsQuery = useWorkflowsList();
  const toggleMutation = useToggleWorkflowStatus();
  const deleteMutation = useDeleteWorkflowAction();
  const triggerMutation = useTriggerWorkflowAction();
  const deadRunsQuery = useDeadRuns(false);

  const workflows = useMemo(
    () => workflowsQuery.data ?? [],
    [workflowsQuery.data],
  );
  const { unlinkedByWorkflowId, refetch: refetchUnlinked } =
    useUnlinkedServicesByWorkflow(workflows);

  const stats = useMemo(() => computeWorkflowStats(workflows), [workflows]);

  const filteredWorkflows = useMemo(
    () => filterWorkflows(workflows, { status: filter, query: search }),
    [workflows, filter, search],
  );

  const handleToggle = (workflow: WorkflowSummary) => {
    setFeedback(null);
    setActionError(null);
    setTogglingId(workflow.id);
    const nextEnabled = !workflow.enabled;

    toggleMutation.mutate(
      { workflowId: workflow.id, data: { enabled: nextEnabled } },
      {
        onSuccess: () => {
          setFeedback(
            t(
              nextEnabled
                ? 'dashboard.feedback.resumed'
                : 'dashboard.feedback.paused',
              { name: workflow.name },
            ),
          );
        },
        onError: err => {
          setActionError(t(dashboardErrorKey(err)));
        },
        onSettled: () => {
          setTogglingId(current => (current === workflow.id ? null : current));
        },
      },
    );
  };

  const handleDelete = (workflow: WorkflowSummary) => {
    setFeedback(null);
    setActionError(null);
    setDeletingId(workflow.id);

    deleteMutation.mutate(
      { workflowId: workflow.id },
      {
        onSuccess: () => {
          setFeedback(t('dashboard.feedback.deleted', { name: workflow.name }));
        },
        onError: err => {
          setActionError(t(dashboardErrorKey(err)));
        },
        onSettled: () => {
          setDeletingId(current => (current === workflow.id ? null : current));
        },
      },
    );
  };

  const handleTrigger = (workflow: WorkflowSummary) => {
    if (!workflow.enabled) return;
    setFeedback(null);
    setActionError(null);
    setTriggeringId(workflow.id);

    triggerMutation.mutate(
      { workflowId: workflow.id },
      {
        onSuccess: () => {
          setFeedback(
            t('dashboard.feedback.triggered', { name: workflow.name }),
          );
        },
        onError: err => {
          setActionError(t(dashboardErrorKey(err)));
        },
        onSettled: () => {
          setTriggeringId(current =>
            current === workflow.id ? null : current,
          );
        },
      },
    );
  };

  const hasFilters = filter !== 'all' || search.trim() !== '';
  const deadCount = deadRunsQuery.data?.length ?? 0;
  const ready = !workflowsQuery.isLoading && !workflowsQuery.isError;
  const clearFilters = () => {
    setFilter('all');
    setSearch('');
  };

  const STAT_OPTIONS = [
    {
      key: 'all',
      label: t('dashboard.stats.total'),
      value: stats.total,
      dot: 'bg-primary',
    },
    {
      key: 'active',
      label: t('dashboard.stats.active'),
      value: stats.active,
      dot: 'bg-success',
    },
    {
      key: 'paused',
      label: t('dashboard.stats.paused'),
      value: stats.paused,
      dot: 'bg-warning',
    },
  ] as const;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-[28px] leading-9 font-semibold tracking-tight">
            {t('dashboard.title')}
          </h1>
          <p className="text-sm text-muted-foreground">
            {t('dashboard.subtitle')}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            aria-busy={workflowsQuery.isFetching || undefined}
            disabled={workflowsQuery.isFetching}
            onClick={() => {
              void workflowsQuery.refetch();
              void deadRunsQuery.refetch();
              refetchUnlinked();
            }}
          >
            <RefreshCw
              aria-hidden="true"
              className={workflowsQuery.isFetching ? 'animate-spin' : undefined}
            />
            {t('dashboard.refresh')}
          </Button>
          <Button asChild>
            <Link to="/workflows/new">
              <Plus aria-hidden="true" />
              {t('dashboard.newWorkflow')}
            </Link>
          </Button>
        </div>
      </div>

      {deadCount > 0 && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-md border border-destructive/30 bg-destructive-soft px-4 py-2.5 text-sm">
          <OctagonX
            aria-hidden="true"
            className="size-4 shrink-0 text-destructive"
          />
          <p className="min-w-0 flex-1 text-foreground">
            {t('dashboard.dlq.text', { count: deadCount })}
          </p>
          <Link
            to="/runs/dead"
            className="inline-flex items-center gap-0.5 font-medium text-destructive underline-offset-4 hover:underline"
          >
            {t('dashboard.dlq.link')}
            <ChevronRight aria-hidden="true" className="size-4" />
          </Link>
        </div>
      )}

      {ready && (
        <section aria-label={t('dashboard.stats.summary')}>
          <div className="grid grid-cols-3 gap-3">
            {STAT_OPTIONS.map(option => {
              const selected = filter === option.key;
              return (
                <button
                  key={option.key}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => setFilter(option.key)}
                  className={cn(
                    'rounded-lg border bg-card px-4 py-3 text-left transition-colors hover:bg-muted',
                    selected && 'border-2 border-primary px-[15px] py-[11px]',
                  )}
                >
                  <span className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
                    <span
                      aria-hidden="true"
                      className={cn('size-2 rounded-full', option.dot)}
                    />
                    {option.label}
                  </span>
                  <span className="mt-1 block text-2xl font-semibold tabular-nums">
                    {option.value}
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {feedback && (
        <div
          role="status"
          className="flex items-start gap-3 rounded-md border border-success/30 bg-success-soft px-4 py-2.5 text-sm"
        >
          <CircleCheck
            aria-hidden="true"
            className="mt-0.5 size-4 shrink-0 text-success"
          />
          <p className="min-w-0 flex-1 text-foreground">{feedback}</p>
          <button
            type="button"
            aria-label={t('dashboard.feedback.dismiss')}
            title={t('dashboard.feedback.dismiss')}
            onClick={() => setFeedback(null)}
            className="-my-1 -mr-2 inline-flex size-7 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-success/10 hover:text-foreground"
          >
            <X aria-hidden="true" className="size-4" />
          </button>
        </div>
      )}

      {actionError && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-md border border-destructive/40 bg-destructive-soft px-4 py-2.5 text-sm text-destructive"
        >
          <CircleX aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          <p>{actionError}</p>
        </div>
      )}

      {ready && workflows.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="relative min-w-[14rem] flex-1 sm:max-w-sm">
            <Label htmlFor="workflow-search" className="sr-only">
              {t('dashboard.filters.searchLabel')}
            </Label>
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
            />
            <Input
              id="workflow-search"
              type="search"
              value={search}
              onChange={event => setSearch(event.target.value)}
              onKeyDown={event => {
                if (event.key === 'Escape') setSearch('');
              }}
              placeholder={t('dashboard.filters.searchPlaceholder')}
              className="pr-10 pl-9 [&::-webkit-search-cancel-button]:hidden"
            />
            {search !== '' && (
              <button
                type="button"
                aria-label={t('dashboard.filters.clearSearch')}
                title={t('dashboard.filters.clearSearch')}
                onClick={() => setSearch('')}
                className="absolute top-1/2 right-1.5 inline-flex size-7 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <X aria-hidden="true" className="size-4" />
              </button>
            )}
          </div>

          <div
            role="group"
            aria-label={t('dashboard.filters.label')}
            className="inline-flex flex-wrap items-center gap-0.5 rounded-md border bg-muted p-0.5"
          >
            {(['all', 'active', 'paused'] as const).map(option => (
              <button
                key={option}
                type="button"
                aria-pressed={filter === option}
                onClick={() => setFilter(option)}
                className={cn(
                  'h-[34px] rounded-[6px] px-3.5 text-sm font-medium transition-colors',
                  filter === option
                    ? 'bg-card text-foreground shadow-xs'
                    : 'text-muted-foreground hover:text-foreground',
                )}
              >
                {t(`dashboard.filters.${option}`)}
              </button>
            ))}
          </div>
        </div>
      )}

      {workflowsQuery.isLoading ? (
        <p
          role="status"
          className="flex items-center justify-center gap-2 rounded-lg border p-8 text-sm text-muted-foreground"
        >
          <Loader2 aria-hidden="true" className="size-4 animate-spin" />
          {t('dashboard.loading')}
        </p>
      ) : workflowsQuery.isError ? (
        <div role="alert">
          <EmptyState
            icon={TriangleAlert}
            tone="danger"
            title={t('dashboard.errors.loadFailed')}
            text={t(dashboardErrorKey(workflowsQuery.error))}
            action={
              <Button
                type="button"
                variant="outline"
                onClick={() => void workflowsQuery.refetch()}
              >
                <RefreshCw aria-hidden="true" />
                {t('dashboard.errors.retry')}
              </Button>
            }
          />
        </div>
      ) : workflows.length === 0 ? (
        <EmptyState
          icon={Workflow}
          title={t('dashboard.empty.title')}
          text={t('dashboard.empty.description')}
          action={
            <Button asChild>
              <Link to="/workflows/new">
                <Plus aria-hidden="true" />
                {t('dashboard.newWorkflow')}
              </Link>
            </Button>
          }
        />
      ) : filteredWorkflows.length === 0 ? (
        <EmptyState
          icon={SearchX}
          title={t('dashboard.empty.filteredTitle')}
          text={t('dashboard.empty.filteredDescription')}
          action={
            hasFilters && (
              <Button type="button" variant="outline" onClick={clearFilters}>
                {t('dashboard.filters.clear')}
              </Button>
            )
          }
        />
      ) : (
        <ul className="space-y-3">
          {filteredWorkflows.map(workflow => (
            <li key={workflow.id}>
              <WorkflowCard
                workflow={workflow}
                unlinkedServices={unlinkedByWorkflowId.get(workflow.id)}
                isToggling={togglingId === workflow.id}
                isDeleting={deletingId === workflow.id}
                isTriggering={triggeringId === workflow.id}
                onToggle={handleToggle}
                onDelete={handleDelete}
                onTrigger={handleTrigger}
              />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
