import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';

import { formatDateTime, shortId, type DeadRun } from '@area/shared';
import { cn } from '@/shared/lib/utils';
import { StatusBadge } from './StatusBadge';
import { useServerMessage } from '@/shared/i18n/useServerMessage';

interface DeadRunListItemProps {
  run: DeadRun;
  isSelected: boolean;
}

export function DeadRunListItem({ run, isSelected }: DeadRunListItemProps) {
  const { t, i18n } = useTranslation();
  const serverMessage = useServerMessage();
  const created = formatDateTime(run.created_at, i18n.language);

  return (
    <li>
      <Link
        to={`/runs/dead/${run.id}`}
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
          <span className="min-w-0 truncate text-sm font-medium">
            {run.workflow_name}
          </span>
          <code className="shrink-0 font-mono text-xs text-muted-foreground">
            #{shortId(run.id)}
          </code>
        </div>

        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground tabular-nums">
          <StatusBadge kind="run" status={run.status} />
          <span>{created ?? t('dashboard.history.notAvailable')}</span>
          <span>{t('dashboard.dead.attempts', { count: run.attempts })}</span>
        </div>

        {run.failed_node_id && (
          <p className="mt-1.5 text-xs text-muted-foreground">
            {t('dashboard.dead.failedStep')}:{' '}
            <code className="font-mono text-foreground">
              {run.failed_node_id}
            </code>
          </p>
        )}
        {run.failed_error && (
          <p className="mt-1 truncate font-mono text-xs text-destructive">
            {serverMessage(run.failed_error)}
          </p>
        )}
      </Link>
    </li>
  );
}
