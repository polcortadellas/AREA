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
import { useAbout } from '@/shared/api/useAbout';
import { cn } from '@/shared/lib/utils';
import { CodeJsonBlock } from '@/shared/ui/code-json-block';
import { ConditionBadge, ServiceBadge } from '@/shared/ui/service-badge';
import { StatusBadge } from './StatusBadge';
import { useLanguage } from '@/shared/i18n/useLanguage';
import { useServerMessage } from '@/shared/i18n/useServerMessage';

interface RunStepTimelineProps {
  run: RunDetail;
  workflow?: Workflow | null;
}

const NODES: Record<
  RunStepStatus,
  { icon: LucideIcon; className: string; spin?: boolean }
> = {
  // Status-filled nodes; pending and skipped are dashed and empty.
  SUCCEEDED: {
    icon: Check,
    className: 'border-success bg-success text-status-foreground',
  },
  FAILED: {
    icon: X,
    className: 'border-destructive bg-destructive text-status-foreground',
  },
  RUNNING: {
    icon: Loader2,
    className: 'border-info bg-info text-status-foreground',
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
      className="group inline-flex min-h-8 max-w-full items-center gap-2 rounded-sm border border-border bg-muted px-2.5 py-1 text-left font-mono text-xs [overflow-wrap:anywhere] hover:border-input"
    >
      <span className="sr-only">{t('dashboard.history.runId')}: </span>
      {id}
      <Copy
        aria-hidden="true"
        className="size-3.5 shrink-0 text-muted-foreground group-hover:text-foreground"
      />
      <span aria-live="polite" className="font-sans text-xs text-success">
        {copied ? t('dashboard.history.copied') : ''}
      </span>
    </button>
  );
}

export function RunStepTimeline({ run, workflow }: RunStepTimelineProps) {
  const { t, i18n } = useTranslation();
  const serverMessage = useServerMessage();
  const language = useLanguage();
  const about = useAbout().data;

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
    [
      'duration',
      formatDuration(run.started_at, run.finished_at, i18n.language),
    ],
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
      <section className="overflow-hidden rounded-[16px] border-2 border-ink-strong bg-card shadow-hero">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2.5 px-5 py-4">
          <h2 className="font-display text-lg leading-6 font-extrabold">
            {t('dashboard.history.runHeading')}
          </h2>
          <StatusBadge kind="run" status={run.status} size="md" />
          <span className="flex-1" />
          <CopyRunId id={run.id} />
        </div>

        {/* 4-column timing strip; 2 columns when narrow. */}
        <dl className="grid grid-cols-2 border-t bg-muted sm:grid-cols-4">
          {timings.map(([key, value]) => (
            <div key={key} className="min-w-0 px-4 py-3">
              <dt className="text-xs font-medium text-muted-foreground">
                {t(`dashboard.history.${key}`)}
              </dt>
              <dd className="mt-1 text-sm font-medium tabular-nums">
                {value ?? na}
              </dd>
            </div>
          ))}
        </dl>

        {run.error && (
          <div className="px-5 pt-4">
            <div
              role="alert"
              className="flex gap-2.5 rounded-md border-2 border-destructive bg-card px-3.5 py-3 text-sm shadow-card shadow-destructive"
            >
              <X
                aria-hidden="true"
                className="mt-0.5 size-4 shrink-0 text-destructive"
              />
              <div className="min-w-0">
                <p className="font-semibold">
                  {t('dashboard.history.runError')}
                </p>
                <p className="mt-0.5 font-mono text-[13px] [overflow-wrap:anywhere]">
                  {serverMessage(run.error)}
                </p>
              </div>
            </div>
          </div>
        )}

        <div className="px-5 pt-4 pb-5">
          <CodeJsonBlock
            title={t('dashboard.history.triggerPayload')}
            data={
              hasRecordEntries(run.trigger_payload) ? run.trigger_payload : null
            }
            emptyText={t('dashboard.history.emptyPayload')}
          />
        </div>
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
          <div className="rounded-lg border border-dashed border-input p-6 text-center text-sm text-muted-foreground">
            {t('dashboard.history.emptySteps')}
          </div>
        ) : (
          // Calm zone: hairline spine, no hard shadows except on a failed step.
          <ol className="relative space-y-3 before:absolute before:top-4 before:bottom-4 before:left-[13px] before:w-0.5 before:bg-border">
            {orderedSteps.map((step, index) => {
              const nodeMeta = nodeIndex.get(step.node_id);
              const title = nodeMeta
                ? nodeTitle(about, nodeMeta, language)
                : undefined;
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
                i18n.language,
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
                      'min-w-0 flex-1 rounded-[12px] border px-4 py-3.5',
                      skipped
                        ? 'border-dashed border-input bg-transparent'
                        : 'bg-card',
                      failed &&
                        'border-destructive shadow-card shadow-destructive',
                    )}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="inline-flex h-[22px] items-center rounded-sm bg-muted px-2 text-xs font-semibold text-muted-foreground">
                            {t('dashboard.history.stepNumber', {
                              index: index + 1,
                            })}
                          </span>
                          {nodeMeta && (
                            <span
                              className={cn(
                                'inline-flex h-[22px] items-center rounded-sm px-2 text-xs font-bold text-status-foreground',
                                nodeMeta.kind === 'trigger'
                                  ? 'bg-info'
                                  : 'bg-skipped',
                              )}
                            >
                              {t(`dashboard.history.nodeKind.${nodeMeta.kind}`)}
                            </span>
                          )}
                          {branch && (
                            <span
                              className={cn(
                                'inline-flex h-[22px] items-center rounded-sm px-2 text-xs font-bold text-status-foreground',
                                branch === 'true'
                                  ? 'bg-success'
                                  : 'bg-branch-false',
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
                            <span className="text-sm font-semibold">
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
                      <p className="mt-2 text-[13px] font-medium text-success">
                        {routed}
                      </p>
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
                        className="mt-3 flex gap-2.5 rounded-md border-2 border-destructive bg-card px-3 py-2.5 text-sm"
                      >
                        <X
                          aria-hidden="true"
                          className="mt-0.5 size-4 shrink-0 text-destructive"
                        />
                        <div className="min-w-0">
                          <p className="font-semibold">
                            {t('dashboard.history.stepError')}
                          </p>
                          <p className="mt-1 font-mono text-xs [overflow-wrap:anywhere]">
                            {serverMessage(step.error)}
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
