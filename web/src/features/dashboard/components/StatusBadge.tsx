import {
  CircleCheck,
  CircleMinus,
  CirclePause,
  CircleX,
  Clock,
  Loader2,
  OctagonX,
  type LucideIcon,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';

import type { RunStatus, RunStepStatus } from '@area/shared';
import { cn } from '@/shared/lib/utils';

type WorkflowStatus = 'active' | 'paused';

type StatusBadgeProps = { size?: 'sm' | 'md' } & (
  | { kind: 'workflow'; status: WorkflowStatus }
  | { kind: 'run'; status: RunStatus }
  | { kind: 'step'; status: RunStepStatus }
);

// Solid fills with status-foreground: no tints. Every status also has an icon
// and a label, so it never depends on colour alone.
const SUCCESS = 'border-transparent bg-success text-status-foreground';

const STYLES: Record<
  WorkflowStatus | RunStatus | RunStepStatus,
  { icon: LucideIcon; tone: string; spin?: boolean }
> = {
  active: { icon: CircleCheck, tone: SUCCESS },
  paused: {
    icon: CirclePause,
    tone: 'border-transparent bg-warning text-status-foreground',
  },
  PENDING: {
    icon: Clock,
    tone: 'border-transparent bg-skipped text-status-foreground',
  },
  RUNNING: {
    icon: Loader2,
    tone: 'border-transparent bg-info text-status-foreground',
    spin: true,
  },
  SUCCEEDED: { icon: CircleCheck, tone: SUCCESS },
  FAILED: {
    icon: CircleX,
    tone: 'border-transparent bg-destructive text-status-foreground',
  },
  // Dead-lettered: the same solid danger, plus a hard ink edge.
  DEAD: {
    icon: OctagonX,
    tone: 'border-ink-strong bg-destructive text-status-foreground font-semibold',
  },
  SKIPPED: {
    icon: CircleMinus,
    tone: 'border-dashed border-input bg-transparent text-skipped',
  },
};

export function StatusBadge({ size = 'sm', ...badge }: StatusBadgeProps) {
  const { t } = useTranslation();
  const { icon: Icon, tone, spin } = STYLES[badge.status];
  const label =
    badge.kind === 'workflow'
      ? t(`dashboard.status.${badge.status}`)
      : badge.kind === 'run'
        ? t(`dashboard.history.runStatus.${badge.status}`)
        : t(`dashboard.history.stepStatus.${badge.status}`);

  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center gap-1.5 rounded-full border font-medium whitespace-nowrap',
        size === 'sm' ? 'h-6 px-2 text-xs' : 'h-7 px-2.5 text-[13px]',
        tone,
      )}
    >
      <Icon
        aria-hidden="true"
        className={cn(
          'size-3.5',
          spin && 'animate-spin [animation-duration:1.2s]',
        )}
      />
      {label}
    </span>
  );
}
