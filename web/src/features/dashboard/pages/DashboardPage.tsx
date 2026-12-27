import { useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronRight,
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
import { focusMain } from '@/shared/a11y/focusMain';
import { usePageTitle } from '@/shared/a11y/usePageTitle';
import { cn } from '@/shared/lib/utils';
import { Alert } from '@/shared/ui/alert';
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
import type { ActionErrorKey, Feedback } from '../lib/feedback';

export function DashboardPage() {
  const { t } = useTranslation();
  usePageTitle(t('dashboard.title'));
  const [filter, setFilter] = useState<WorkflowStatusFilter>('all');
  const [search, setSearch] = useState('');
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [actionError, setActionError] = useState<ActionErrorKey | null>(null);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [triggeringId, setTriggeringId] = useState<string | null>(null);

  const searchRef = useRef<HTMLInputElement>(null);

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
          setFeedback({
            key: nextEnabled
              ? 'dashboard.feedback.resumed'
              : 'dashboard.feedback.paused',
            name: workflow.name,
          });
        },
        onError: err => {
          setActionError(dashboardErrorKey(err));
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
          setFeedback({
            key: 'dashboard.feedback.deleted',
            name: workflow.name,
          });
          // The card is gone, and the focus with it.
          focusMain();
        },
        onError: err => {
          setActionError(dashboardErrorKey(err));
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
          setFeedback({
            key: 'dashboard.feedback.triggered',
            name: workflow.name,
          });
        },
        onError: err => {
          setActionError(dashboardErrorKey(err));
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
    // The button that was pressed goes away with the filters.
    searchRef.current?.focus();
  };

  // Stat cards are the status filter: solid Memphis blocks, m-ink text on all
  // three in both themes.
  const STAT_OPTIONS = [
    {
      key: 'all',
      label: t('dashboard.stats.total'),
      value: stats.total,
      fill: 'bg-m-pink',
    },
    {
      key: 'active',
      label: t('dashboard.stats.active'),
      value: stats.active,
      fill: 'bg-m-lime',
    },
    {
      key: 'paused',
      label: t('dashboard.stats.paused'),
      value: stats.paused,
      fill: 'bg-m-yellow',
    },
  ] as const;

  return (
    <div className="space-y-5">
      <section className="flex flex-wrap items-end gap-x-6 gap-y-4 py-1">
        <div className="flex max-w-[620px] min-w-0 flex-[1_1_420px] flex-col gap-2.5">
          {ready && (
            <span className="inline-flex h-7 -rotate-3 items-center self-start rounded-full border-2 border-primary-edge bg-primary px-3 font-mono text-xs font-semibold text-primary-foreground">
              {t('dashboard.countSticker', {
                count: stats.total,
                active: stats.active,
              })}
            </span>
          )}
          <h1 className="font-display text-[40px] leading-none font-extrabold tracking-[-0.03em] lg:text-[52px]">
            {t('dashboard.title')}
          </h1>
          <p className="text-base font-medium text-muted-foreground">
            {t('dashboard.subtitle')}
          </p>
          <div className="flex flex-wrap gap-3 pt-2.5">
            <Button asChild className="min-h-11 shadow-card">
              <Link to="/workflows/new">
                <Plus aria-hidden="true" />
                {t('dashboard.newWorkflow')}
              </Link>
            </Button>
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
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
                className={
                  workflowsQuery.isFetching ? 'animate-spin' : undefined
                }
              />
              {t('dashboard.refresh')}
            </Button>
          </div>
        </div>
      </section>

      {deadCount > 0 && (
        <Alert
          tone="danger"
          role="status"
          icon={OctagonX}
          iconStyle="tile"
          className="rounded-lg border-ink-strong"
          action={
            <Button asChild variant="destructive">
              <Link to="/runs/dead">
                {t('dashboard.dlq.link')}
                <ChevronRight aria-hidden="true" />
              </Link>
            </Button>
          }
        >
          {t('dashboard.dlq.text', { count: deadCount })}
        </Alert>
      )}

      {/* Always on the page: screen readers miss regions added with their text. */}
      <div role="status" className="empty:sr-only">
        {feedback && (
          <Alert
            tone="success"
            role="presentation"
            className="py-2 pr-2"
            action={
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="size-8"
                aria-label={t('dashboard.feedback.dismiss')}
                title={t('dashboard.feedback.dismiss')}
                onClick={() => {
                  setFeedback(null);
                  focusMain();
                }}
              >
                <X aria-hidden="true" />
              </Button>
            }
          >
            {t(feedback.key, { name: feedback.name })}
          </Alert>
        )}
      </div>

      {actionError && <Alert tone="danger">{t(actionError)}</Alert>}

      {ready && (
        <section aria-label={t('dashboard.stats.summary')}>
          <div
            role="group"
            aria-label={t('dashboard.filters.label')}
            className="grid grid-cols-1 gap-5 sm:grid-cols-3"
          >
            {STAT_OPTIONS.map(option => {
              const selected = filter === option.key;
              return (
                <button
                  key={option.key}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => setFilter(option.key)}
                  className={cn(
                    'flex min-h-28 items-end justify-between gap-3 rounded-[16px] border-m-ink px-5 py-[18px] text-left text-m-ink shadow-card',
                    option.fill,
                    selected
                      ? '-translate-x-0.5 -translate-y-0.5 border-[3px] shadow-[7px_7px_0_var(--shadow)]'
                      : 'border-2 hover:-translate-y-px',
                  )}
                >
                  <span className="flex flex-col gap-1">
                    <span className="text-sm leading-[18px] font-semibold">
                      {option.label}
                    </span>
                    <span className="font-display text-[52px] leading-[48px] font-extrabold tracking-[-0.03em] tabular-nums">
                      {option.value}
                    </span>
                  </span>
                  {selected && (
                    <span className="inline-flex h-7 items-center gap-1.5 rounded-full bg-m-ink px-2.5 text-xs font-semibold text-m-paper">
                      <Check aria-hidden="true" className="size-3.5" />
                      {t('dashboard.stats.filtering')}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </section>
      )}

      {ready && workflows.length > 0 && (
        <div className="relative w-full max-w-[420px]">
          <Label htmlFor="workflow-search" className="sr-only">
            {t('dashboard.filters.searchLabel')}
          </Label>
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 left-4 size-[18px] -translate-y-1/2 text-muted-foreground"
          />
          <Input
            ref={searchRef}
            id="workflow-search"
            type="search"
            value={search}
            onChange={event => setSearch(event.target.value)}
            onKeyDown={event => {
              if (event.key === 'Escape') setSearch('');
            }}
            placeholder={t('dashboard.filters.searchPlaceholder')}
            className="h-12 rounded-full border-2 border-ink-strong pr-12 pl-11 text-[15px] md:text-[15px] [&::-webkit-search-cancel-button]:hidden"
          />
          {search !== '' && (
            <button
              type="button"
              aria-label={t('dashboard.filters.clearSearch')}
              title={t('dashboard.filters.clearSearch')}
              onClick={() => {
                setSearch('');
                searchRef.current?.focus();
              }}
              className="absolute top-1/2 right-1.5 inline-flex size-9 -translate-y-1/2 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              <X aria-hidden="true" className="size-4" />
            </button>
          )}
        </div>
      )}

      {workflowsQuery.isLoading ? (
        <p
          role="status"
          className="flex items-center justify-center gap-2 rounded-lg border-2 border-ink bg-card p-8 text-sm text-muted-foreground"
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
