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
import { useServerMessage } from '@/shared/i18n/useServerMessage';

interface RunListItemProps {
  workflowId: string;
  run: Run;
  isSelected: boolean;
}

export function RunListItem({ workflowId, run, isSelected }: RunListItemProps) {
  const { t, i18n } = useTranslation();
  const serverMessage = useServerMessage();
  const created = formatDateTime(run.created_at, i18n.language);
  const duration = formatDuration(
    run.started_at,
    run.finished_at,
    i18n.language,
  );

  return (
    <li>
      <Link
        to={`/workflows/${workflowId}/runs/${run.id}`}
        aria-current={isSelected ? 'page' : undefined}
        className={cn(
          'block rounded-[10px] bg-card transition-colors',
          // Selected: a 3px blue edge and a hard 4px blue shadow.
          isSelected
            ? 'border-[3px] border-link px-3 py-2.5 shadow-card shadow-link'
            : 'border border-border px-3.5 py-3 hover:bg-muted',
        )}
      >
        <div className="flex items-center justify-between gap-2">
          <StatusBadge kind="run" status={run.status} />
          <code className="font-mono text-[13px] font-medium text-foreground">
            #{shortId(run.id)}
          </code>
        </div>

        <p className="mt-2 text-xs text-muted-foreground tabular-nums">
          {created ?? t('dashboard.history.notAvailable')}
          {duration && <> · {duration}</>}
        </p>

        {run.error && (
          <p className="mt-1 truncate font-mono text-xs text-destructive">
            {serverMessage(run.error)}
          </p>
        )}
      </Link>
    </li>
  );
}
