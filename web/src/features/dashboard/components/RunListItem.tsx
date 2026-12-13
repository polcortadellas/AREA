import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';

import {
  formatDateTime,
  formatDuration,
  shortId,
  type Run,
} from '@area/shared';
import { cn } from '@/shared/lib/utils';
import { StatusBadge } from './StatusBadge';

interface RunListItemProps {
  workflowId: string;
  run: Run;
  isSelected: boolean;
}

export function RunListItem({ workflowId, run, isSelected }: RunListItemProps) {
  const { t, i18n } = useTranslation();
  const created = formatDateTime(run.created_at, i18n.language);
  const duration = formatDuration(run.started_at, run.finished_at);

  return (
    <li>
      <Link
        to={`/workflows/${workflowId}/runs/${run.id}`}
        aria-current={isSelected ? 'page' : undefined}
        className={cn(
          'block rounded-lg border p-3 transition-colors',
          isSelected
            ? 'border-2 border-primary bg-accent p-[11px]'
            : 'bg-card hover:bg-muted',
        )}
      >
        <div className="flex items-center justify-between gap-2">
          <StatusBadge kind="run" status={run.status} />
          <code className="font-mono text-xs text-muted-foreground">
            #{shortId(run.id)}
          </code>
        </div>

        <p className="mt-2 text-xs text-muted-foreground tabular-nums">
          {created ?? t('dashboard.history.notAvailable')}
          {duration && <> · {duration}</>}
        </p>

        {run.error && (
          <p className="mt-1 truncate text-xs text-destructive">{run.error}</p>
        )}
      </Link>
    </li>
  );
}
