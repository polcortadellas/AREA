import { ChevronRight } from 'lucide-react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { cn } from '@/shared/lib/utils';
import { ConditionBadge, ServiceBadge } from '@/shared/ui/service-badge';

export type StepTone = 'trigger' | 'true' | 'false' | 'neutral' | 'condition';

const PILL_TONES: Record<StepTone, string> = {
  trigger: 'bg-info-soft text-info',
  true: 'bg-success-soft text-success',
  false: 'bg-branch-false-soft text-branch-false',
  neutral: 'bg-muted text-foreground',
  condition: 'bg-skipped-soft text-skipped',
};

/**
 * The shell every builder step shares: a bar that opens and closes the step,
 * and a body with its fields. A closed body stays mounted (hidden), so the
 * form keeps its state and its ids.
 */
export function StepCard({
  nodeId,
  title,
  tone,
  service,
  summary,
  preview,
  problemCount = 0,
  expanded,
  onToggle,
  actions,
  children,
}: {
  nodeId: string;
  /** Step label, e.g. "1 · Trigger" or "True branch · Reaction 1": the heading. */
  title: string;
  tone: StepTone;
  /** Service key for the badge; undefined for a condition. */
  service?: string;
  /** "GitHub · New issue", or the rule of a condition. */
  summary?: string;
  /** One-line config preview, shown only while the step is closed. */
  preview?: string;
  problemCount?: number;
  expanded: boolean;
  onToggle: () => void;
  actions?: ReactNode;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const headingId = `heading-${nodeId}`;
  const bodyId = `body-${nodeId}`;
  const hasProblems = problemCount > 0;

  return (
    <section
      aria-labelledby={headingId}
      data-testid={`step-${nodeId}`}
      data-node-id={nodeId}
      className={cn(
        'scroll-mt-36 rounded-lg border bg-card shadow-xs',
        hasProblems && 'border-destructive',
      )}
    >
      <div className="flex items-center gap-2 py-2 pr-2 pl-2">
        <button
          type="button"
          aria-expanded={expanded}
          aria-controls={bodyId}
          aria-labelledby={headingId}
          onClick={onToggle}
          className="inline-flex size-8 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
        >
          <ChevronRight
            aria-hidden="true"
            className={cn(
              'size-4 transition-transform',
              expanded && 'rotate-90',
            )}
          />
        </button>

        <div
          className="flex min-w-0 flex-1 cursor-pointer flex-wrap items-center gap-x-2.5 gap-y-1 py-1"
          onClick={onToggle}
        >
          <h3 id={headingId} className="contents">
            <span
              className={cn(
                'inline-flex h-6 shrink-0 items-center rounded-full px-2.5 text-xs font-semibold',
                PILL_TONES[tone],
              )}
            >
              {title}
            </span>
          </h3>
          {service ? (
            <ServiceBadge service={service} />
          ) : tone === 'condition' ? (
            <ConditionBadge />
          ) : null}
          {summary && (
            <span className="text-sm font-medium [overflow-wrap:anywhere]">
              {summary}
            </span>
          )}
          {!expanded && preview && (
            <span className="min-w-0 flex-1 truncate font-mono text-xs text-muted-foreground">
              {preview}
            </span>
          )}
          {hasProblems && (
            <span className="inline-flex h-6 items-center rounded-full bg-destructive-soft px-2.5 text-xs font-medium text-destructive">
              {t('builder.step.problems', { count: problemCount })}
            </span>
          )}
        </div>

        {actions && (
          <div className="flex shrink-0 flex-wrap items-center justify-end gap-0.5">
            {actions}
          </div>
        )}
      </div>

      <div
        id={bodyId}
        hidden={!expanded}
        className="space-y-4 border-t px-5 pt-4 pb-5"
      >
        {children}
      </div>
    </section>
  );
}

/** 32px icon button with a tooltip, for the step bar. */
export function StepIconButton({
  label,
  onClick,
  disabled,
  danger,
  children,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  danger?: boolean;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        'inline-flex size-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:pointer-events-none disabled:opacity-45 [&_svg]:size-4',
        danger && 'hover:bg-destructive-soft hover:text-destructive',
      )}
    >
      {children}
    </button>
  );
}
