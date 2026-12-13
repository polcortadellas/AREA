import {
  AlertOctagon,
  CheckCircle2,
  Clock,
  Loader2,
  PauseCircle,
  SkipForward,
  XCircle,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';

import type { RunStatus, RunStepStatus } from '@area/shared';
import { cn } from '@/shared/lib/utils';

const badgeBase =
  'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium';

export function WorkflowStatusBadge({ enabled }: { enabled: boolean }) {
  const { t } = useTranslation();

  return (
    <span
      className={cn(
        badgeBase,
        enabled
          ? 'border-success/30 bg-success-soft text-success'
          : 'border-warning/30 bg-warning-soft text-warning',
      )}
    >
      {enabled ? (
        <CheckCircle2 className="size-3.5" aria-hidden="true" />
      ) : (
        <PauseCircle className="size-3.5" aria-hidden="true" />
      )}
      {enabled ? t('dashboard.status.active') : t('dashboard.status.paused')}
    </span>
  );
}

const runStatusClasses: Record<RunStatus, string> = {
  PENDING: 'border-skipped/30 bg-skipped-soft text-skipped',
  RUNNING: 'border-info/30 bg-info-soft text-info',
  SUCCEEDED: 'border-success/30 bg-success-soft text-success',
  FAILED: 'border-destructive/30 bg-destructive-soft text-destructive',
  DEAD: 'border-destructive/30 bg-destructive-soft text-destructive',
};

export function RunStatusBadge({ status }: { status: RunStatus }) {
  const { t } = useTranslation();

  return (
    <span className={cn(badgeBase, runStatusClasses[status])}>
      {status === 'PENDING' && (
        <Clock className="size-3.5" aria-hidden="true" />
      )}
      {status === 'RUNNING' && (
        <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
      )}
      {status === 'SUCCEEDED' && (
        <CheckCircle2 className="size-3.5" aria-hidden="true" />
      )}
      {status === 'FAILED' && (
        <XCircle className="size-3.5" aria-hidden="true" />
      )}
      {status === 'DEAD' && (
        <AlertOctagon className="size-3.5" aria-hidden="true" />
      )}
      {t(`dashboard.history.runStatus.${status}`)}
    </span>
  );
}

const stepStatusClasses: Record<RunStepStatus, string> = {
  PENDING: 'border-skipped/30 bg-skipped-soft text-skipped',
  RUNNING: 'border-info/30 bg-info-soft text-info',
  SUCCEEDED: 'border-success/30 bg-success-soft text-success',
  FAILED: 'border-destructive/30 bg-destructive-soft text-destructive',
  SKIPPED: 'border-skipped/30 bg-skipped-soft text-skipped',
};

export function StepStatusBadge({ status }: { status: RunStepStatus }) {
  const { t } = useTranslation();

  return (
    <span className={cn(badgeBase, stepStatusClasses[status])}>
      {status === 'PENDING' && (
        <Clock className="size-3.5" aria-hidden="true" />
      )}
      {status === 'RUNNING' && (
        <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
      )}
      {status === 'SUCCEEDED' && (
        <CheckCircle2 className="size-3.5" aria-hidden="true" />
      )}
      {status === 'FAILED' && (
        <XCircle className="size-3.5" aria-hidden="true" />
      )}
      {status === 'SKIPPED' && (
        <SkipForward className="size-3.5" aria-hidden="true" />
      )}
      {t(`dashboard.history.stepStatus.${status}`)}
    </span>
  );
}
