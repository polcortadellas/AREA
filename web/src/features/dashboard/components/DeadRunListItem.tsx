import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';

import { formatDateTime, shortId, type DeadRun } from '@area/shared';
import { cn } from '@/shared/lib/utils';

interface DeadRunListItemProps {
  run: DeadRun;
  isSelected: boolean;
}

export function DeadRunListItem({ run, isSelected }: DeadRunListItemProps) {
  const { t, i18n } = useTranslation();
  const created = formatDateTime(run.created_at, i18n.language);

  return (
    <li>
      <Link
        to={`/runs/dead/${run.id}`}
        aria-current={isSelected ? 'page' : undefined}
        className={cn(
          'block rounded-lg border p-3.5 transition-colors outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50',
          isSelected
            ? 'border-primary bg-accent/60 shadow-xs'
            : 'bg-card hover:bg-accent/40',
        )}
      >
        <div className="flex items-center justify-between gap-2">
          <span className="truncate text-sm font-medium">
            {run.workflow_name}
          </span>
          <code className="text-xs text-muted-foreground">
            #{shortId(run.id)}
          </code>
        </div>

        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
          <span>{created ?? t('dashboard.history.notAvailable')}</span>
          <span>{t('dashboard.dead.attempts', { count: run.attempts })}</span>
        </div>

        {run.failed_node_id && (
          <p className="mt-1.5 text-xs text-muted-foreground">
            {t('dashboard.dead.failedStep')}:{' '}
            <code className="text-foreground">{run.failed_node_id}</code>
          </p>
        )}
        {run.failed_error && (
          <p className="mt-1 truncate text-xs text-destructive">
            {run.failed_error}
          </p>
        )}
      </Link>
    </li>
  );
}
