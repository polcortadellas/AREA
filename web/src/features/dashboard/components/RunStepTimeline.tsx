import {
  Check,
  CircleMinus,
  Clock,
  Copy,
  Loader2,
  X,
  type LucideIcon,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import {
  formatDateTime,
  formatDuration,
  hasRecordEntries,
  nodeTitle,
  orderRunSteps,
  orderWorkflowNodes,
  type RunDetail,
  type RunStep,
  type RunStepStatus,
  type Workflow,
  type WorkflowNode,
} from '@area/shared';
import { useGetAbout } from '@/shared/api/generated/system/system';
import { cn } from '@/shared/lib/utils';
import { CodeJsonBlock } from '@/shared/ui/code-json-block';
import { ConditionBadge, ServiceBadge } from '@/shared/ui/service-badge';
import { StatusBadge } from './StatusBadge';

interface RunStepTimelineProps {
  run: RunDetail;
  workflow?: Workflow | null;
}

const NODES: Record<
  RunStepStatus,
  { icon: LucideIcon; className: string; spin?: boolean }
> = {
  SUCCEEDED: { icon: Check, className: 'border-success bg-success text-card' },
  FAILED: {
    icon: X,
    className: 'border-destructive bg-destructive text-destructive-foreground',
  },
  RUNNING: {
    icon: Loader2,
    className: 'border-info bg-info-soft text-info',
    spin: true,
  },
  PENDING: {
    icon: Clock,
    className: 'border-dashed border-input bg-card text-skipped',
  },
  SKIPPED: {
    icon: CircleMinus,
    className: 'border-dashed border-input bg-card text-skipped',
  },
};

/** Which branch each node sits in, from the workflow's edges. */
function branchesOf(workflow?: Workflow | null) {
  const map = new Map<string, 'true' | 'false'>();
  if (!workflow) return map;
  for (const { node, branch } of orderWorkflowNodes(
    workflow.nodes,
    workflow.edges,
  )) {
    if (branch) map.set(node.id, branch);
  }
  return map;
}

function CopyRunId({ id }: { id: string }) {
  const { t } = useTranslation();
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 2000);
    return () => window.clearTimeout(timer);
  }, [copied]);

  return (
    <button
      type="button"
      title={t('dashboard.history.copyRunId')}
      onClick={() => {
        void navigator.clipboard
          .writeText(id)
          .then(() => setCopied(true))
          .catch(() => {});
      }}
      className="group inline-flex max-w-full items-center gap-2 rounded-md text-left font-mono text-[13px] [overflow-wrap:anywhere] hover:text-primary"
    >
      <span className="sr-only">{t('dashboard.history.runId')}: </span>
      {id}
      <Copy
        aria-hidden="true"
        className="size-3.5 shrink-0 text-muted-foreground group-hover:text-primary"
      />
      <span aria-live="polite" className="font-sans text-xs text-success">
        {copied ? t('dashboard.history.copied') : ''}
      </span>
    </button>
  );
}

export function RunStepTimeline({ run, workflow }: RunStepTimelineProps) {
  const { t, i18n } = useTranslation();
  const about = useGetAbout().data;

  const nodeIndex = new Map<string, WorkflowNode>(
    (workflow?.nodes ?? []).map(node => [node.id, node]),
  );
  const branches = branchesOf(workflow);
  const orderedSteps = orderRunSteps(run.steps, workflow);
  const anyFailed = run.steps.some(step => step.status === 'FAILED');

  const na = t('dashboard.history.notAvailable');
  const timings = [
    ['createdAt', formatDateTime(run.created_at, i18n.language)],
    ['startedAt', formatDateTime(run.started_at, i18n.language)],
    ['finishedAt', formatDateTime(run.finished_at, i18n.language)],
    ['duration', formatDuration(run.started_at, run.finished_at)],
  ] as const;

  const routedNote = (step: RunStep) => {
    const result = (step.output as { result?: unknown } | null)?.result;
    if (typeof result !== 'boolean') return null;
    return t(
      result ? 'dashboard.history.routedTrue' : 'dashboard.history.routedFalse',
    );
  };

  return (
    <div className="space-y-6">
      <section className="space-y-4 rounded-lg border bg-card p-5 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-semibold">
            {t('dashboard.history.runHeading')}
          </h2>
          <StatusBadge kind="run" status={run.status} size="md" />
        </div>

        <CopyRunId id={run.id} />

        <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-md border bg-border sm:grid-cols-4">
          {timings.map(([key, value]) => (
            <div key={key} className="bg-muted px-3 py-2.5">
              <dt className="text-xs font-medium text-muted-foreground">
                {t(`dashboard.history.${key}`)}
              </dt>
              <dd className="mt-0.5 text-sm tabular-nums">{value ?? na}</dd>
            </div>
          ))}
        </dl>

        {run.error && (
          <div
            role="alert"
            className="flex gap-2.5 rounded-md border border-destructive/40 bg-destructive-soft p-3 text-sm text-destructive"
          >
            <X aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
            <div className="min-w-0">
              <p className="font-medium">{t('dashboard.history.runError')}</p>
              <p className="mt-1 font-mono text-xs [overflow-wrap:anywhere]">
                {run.error}
              </p>
            </div>
          </div>
        )}

        <CodeJsonBlock
          title={t('dashboard.history.triggerPayload')}
          data={
            hasRecordEntries(run.trigger_payload) ? run.trigger_payload : null
          }
          emptyText={t('dashboard.history.emptyPayload')}
        />
      </section>

      <section className="space-y-3">
        <div className="flex items-baseline justify-between gap-2">
          <h3 className="text-base font-semibold">
            {t('dashboard.history.stepsHeading')}
          </h3>
          <span className="text-xs text-muted-foreground">
            {t('dashboard.history.stepsCount', { count: orderedSteps.length })}
          </span>
        </div>

        {orderedSteps.length === 0 ? (
          <div className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
            {t('dashboard.history.emptySteps')}
          </div>
        ) : (
          <ol className="relative space-y-3 before:absolute before:top-4 before:bottom-4 before:left-[13px] before:w-0.5 before:bg-border">
            {orderedSteps.map((step, index) => {
              const nodeMeta = nodeIndex.get(step.node_id);
              const title = nodeMeta ? nodeTitle(about, nodeMeta) : undefined;
              const branch = branches.get(step.node_id);
              const node = NODES[step.status];
              const NodeIcon = node.icon;
              const skipped = step.status === 'SKIPPED';
              const failed = step.status === 'FAILED';
              const finalAttempt = failed && run.status === 'DEAD';
              const stepStarted = formatDateTime(
                step.started_at,
                i18n.language,
              );
              const stepFinished = formatDateTime(
                step.finished_at,
                i18n.language,
              );
              const nextRetry = formatDateTime(
                step.next_retry_at,
                i18n.language,
              );
              const stepDuration = formatDuration(
                step.started_at,
                step.finished_at,
              );
              const routed =
                nodeMeta?.kind === 'condition' ? routedNote(step) : null;

              return (
                <li key={step.node_id} className="relative flex gap-3">
                  <span
                    aria-hidden="true"
                    className={cn(
                      'relative z-10 mt-3 flex size-7 shrink-0 items-center justify-center rounded-full border-2',
                      node.className,
                    )}
                  >
                    <NodeIcon
                      className={cn('size-3.5', node.spin && 'animate-spin')}
                    />
                  </span>

                  <div
                    className={cn(
                      'min-w-0 flex-1 rounded-lg border p-4',
                      skipped
                        ? 'border-dashed bg-transparent'
                        : 'bg-card shadow-xs',
                      failed && 'border-destructive',
                    )}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="inline-flex h-6 items-center rounded-full bg-muted px-2.5 text-xs font-medium">
                            {t('dashboard.history.stepNumber', {
                              index: index + 1,
                            })}
                          </span>
                          {nodeMeta && (
                            <span
                              className={cn(
                                'inline-flex h-6 items-center rounded-full px-2.5 text-xs font-medium',
                                nodeMeta.kind === 'trigger'
                                  ? 'bg-info-soft text-info'
                                  : nodeMeta.kind === 'condition'
                                    ? 'bg-skipped-soft text-skipped'
                                    : 'bg-accent text-primary',
                              )}
                            >
                              {t(`dashboard.history.nodeKind.${nodeMeta.kind}`)}
                            </span>
                          )}
                          {branch && (
                            <span
                              className={cn(
                                'inline-flex h-6 items-center rounded-full px-2.5 text-xs font-medium',
                                branch === 'true'
                                  ? 'bg-success-soft text-success'
                                  : 'bg-branch-false-soft text-branch-false',
                              )}
                            >
                              {t(`dashboard.history.branch.${branch}`)}
                            </span>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                          {title?.service ? (
                            <ServiceBadge service={title.service} />
                          ) : nodeMeta?.kind === 'condition' ? (
                            <ConditionBadge />
                          ) : null}
                          {title?.service && (
                            <span className="text-sm font-medium">
                              {title.title}
                            </span>
                          )}
                          <code className="font-mono text-xs text-muted-foreground">
                            {step.node_id}
                          </code>
                        </div>
                      </div>

                      <StatusBadge kind="step" status={step.status} />
                    </div>

                    <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground tabular-nums">
                      <span
                        className={cn(
                          finalAttempt && 'font-medium text-destructive',
                        )}
                      >
                        {step.attempt > 0
                          ? t('dashboard.history.attempt', {
                              count: step.attempt,
                            })
                          : t('dashboard.history.notExecuted')}
                      </span>
                      {nextRetry && (
                        <span>
                          {t('dashboard.history.nextRetryAt')}: {nextRetry}
                        </span>
                      )}
                      {stepStarted && (
                        <span>
                          {t('dashboard.history.startedAt')}: {stepStarted}
                        </span>
                      )}
                      {stepFinished && (
                        <span>
                          {t('dashboard.history.finishedAt')}: {stepFinished}
                        </span>
                      )}
                      {stepDuration && (
                        <span>
                          {t('dashboard.history.duration')}: {stepDuration}
                        </span>
                      )}
                    </div>

                    {routed && (
                      <p className="mt-2 text-sm font-medium">{routed}</p>
                    )}

                    {skipped && (
                      <p className="mt-2 text-sm text-muted-foreground">
                        {t(
                          anyFailed
                            ? 'dashboard.history.skippedFailed'
                            : 'dashboard.history.skippedBranch',
                        )}
                      </p>
                    )}

                    {step.error && (
                      <div
                        role="alert"
                        className="mt-3 flex gap-2.5 rounded-md border border-destructive/40 bg-destructive-soft p-3 text-sm text-destructive"
                      >
                        <X
                          aria-hidden="true"
                          className="mt-0.5 size-4 shrink-0"
                        />
                        <div className="min-w-0">
                          <p className="font-medium">
                            {t('dashboard.history.stepError')}
                          </p>
                          <p className="mt-1 font-mono text-xs [overflow-wrap:anywhere]">
                            {step.error}
                          </p>
                        </div>
                      </div>
                    )}

                    {!skipped && (
                      <CodeJsonBlock
                        className="mt-3"
                        title={t('dashboard.history.output')}
                        data={step.output}
                        emptyText={t('dashboard.history.noOutput')}
                      />
                    )}
                  </div>
                </li>
              );
            })}
          </ol>
        )}
      </section>
    </div>
  );
}
