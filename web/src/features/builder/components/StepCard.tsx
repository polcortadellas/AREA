import { ChevronRight } from 'lucide-react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { cn } from '@/shared/lib/utils';
import { stepFillClass, type StepTone } from '@/shared/lib/serviceColor';
import { ConditionBadge, ServiceBadge } from '@/shared/ui/service-badge';

export type { StepTone };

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
        'scroll-mt-36 rounded-[16px] bg-card',
        hasProblems
          ? 'border-[3px] border-destructive'
          : 'border-2 border-ink-strong',
        expanded && 'shadow-[5px_5px_0_var(--shadow)]',
      )}
    >
      {/* Loud header band in the step's colour; m-ink on it in both themes. */}
      <div
        className={cn(
          // Wraps when narrow: a 320px screen must not scroll sideways.
          'flex flex-wrap items-center gap-1 p-1.5 text-m-ink sm:flex-nowrap',
          stepFillClass(tone, service),
          expanded
            ? 'rounded-t-[13px] border-b-2 border-m-ink'
            : 'rounded-[13px]',
        )}
      >
        <button
          type="button"
          aria-expanded={expanded}
          aria-controls={bodyId}
          aria-labelledby={headingId}
          onClick={onToggle}
          className="inline-flex size-8 shrink-0 items-center justify-center rounded-md hover:bg-m-ink hover:text-m-paper"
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
          className="flex min-h-11 min-w-0 flex-1 cursor-pointer flex-wrap items-center gap-x-2.5 gap-y-1 py-1"
          onClick={onToggle}
        >
          <h3 id={headingId} className="contents">
            <span className="inline-flex min-h-6 min-w-0 items-center rounded-sm bg-m-ink px-[9px] font-mono text-xs font-semibold text-m-paper">
              {title}
            </span>
          </h3>
          {service ? (
            <ServiceBadge service={service} size={24} />
          ) : tone === 'condition' ? (
            <ConditionBadge />
          ) : null}
          {summary && (
            <span className="font-display text-[17px] leading-[22px] font-extrabold [overflow-wrap:anywhere]">
              {summary}
            </span>
          )}
          {!expanded && preview && (
            <span className="max-w-60 min-w-0 flex-1 truncate font-mono text-xs font-medium">
              {preview}
            </span>
          )}
          {hasProblems && (
            <span className="inline-flex h-6 items-center rounded-full bg-m-ink px-[9px] text-xs font-semibold text-m-pink">
              {t('builder.step.problems', { count: problemCount })}
            </span>
          )}
        </div>

        {actions && (
          <div className="ml-auto flex max-w-full flex-wrap items-center justify-end gap-0.5 sm:shrink-0">
            {actions}
          </div>
        )}
      </div>

      <div id={bodyId} hidden={!expanded} className="space-y-4 px-5 pt-4 pb-5">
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
      // Not `disabled`: moving a step to the end must not lose the focus.
      aria-disabled={disabled || undefined}
      onClick={disabled ? undefined : onClick}
      className={cn(
        // Sits on the coloured band: m-ink on the bright, inverted on hover.
        'inline-flex size-8 items-center justify-center rounded-md text-m-ink [&_svg]:size-4',
        disabled
          ? 'cursor-not-allowed opacity-45'
          : 'hover:bg-m-ink hover:text-m-paper',
        danger &&
          !disabled &&
          'hover:bg-destructive hover:text-status-foreground',
      )}
    >
      {children}
    </button>
  );
}

/**
 * One row of the vertical spine: a dot filled with the step's colour, a line
 * down to the next step, and the step itself. `dot={false}` only carries the
 * line past something that is not a step (the "Add reaction" bar).
 */
export function SpineRow({
  fill,
  size = 'md',
  dot = true,
  last = false,
  children,
}: {
  fill?: string;
  size?: 'md' | 'sm';
  dot?: boolean;
  last?: boolean;
  children: ReactNode;
}) {
  const md = size === 'md';
  return (
    <div className="flex gap-3.5">
      <div
        aria-hidden="true"
        className={cn(
          'flex shrink-0 flex-col items-center',
          md ? 'w-8' : 'w-7',
          dot && 'pt-3',
        )}
      >
        {dot && (
          <span
            className={cn(
              'shrink-0 rounded-full border-2 border-ink-strong',
              md ? 'size-8' : 'size-7',
              fill,
            )}
          />
        )}
        {!last && <span className="min-h-3 w-0.5 flex-1 bg-ink-strong" />}
      </div>
      <div className={cn('min-w-0 flex-1', !last && 'pb-[18px]')}>
        {children}
      </div>
    </div>
  );
}
