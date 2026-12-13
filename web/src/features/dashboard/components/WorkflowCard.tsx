import { useEffect, useId, useRef, useState } from 'react';
import { History, Pause, Pencil, Play, Trash2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';

import { UnlinkedServicesWarning } from '@/features/services';
import { formatDateTime, type WorkflowSummary } from '@area/shared';
import { cn } from '@/shared/lib/utils';
import { Button } from '@/shared/ui/button';
import { ConfirmDelete } from '@/shared/ui/confirm-delete';
import { ToggleSwitch } from '@/shared/ui/toggle-switch';
import { StatusBadge } from './StatusBadge';

interface WorkflowCardProps {
  workflow: WorkflowSummary;
  unlinkedServices?: ReadonlyArray<string>;
  isToggling: boolean;
  isDeleting: boolean;
  isTriggering: boolean;
  onToggle: (workflow: WorkflowSummary) => void;
  onDelete: (workflow: WorkflowSummary) => void;
  onTrigger: (workflow: WorkflowSummary) => void;
}

export function WorkflowCard({
  workflow,
  unlinkedServices = [],
  isToggling,
  isDeleting,
  isTriggering,
  onToggle,
  onDelete,
  onTrigger,
}: WorkflowCardProps) {
  const { t, i18n } = useTranslation();
  const hintId = useId();
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const deleteButtonRef = useRef<HTMLButtonElement>(null);
  const [refocusDelete, setRefocusDelete] = useState(false);

  // The Delete button is unmounted while confirming: focus it again on cancel.
  useEffect(() => {
    if (refocusDelete && !confirmingDelete) {
      deleteButtonRef.current?.focus();
      setRefocusDelete(false);
    }
  }, [refocusDelete, confirmingDelete]);

  const updatedLabel = formatDateTime(workflow.updated_at, i18n.language);
  const createdLabel = formatDateTime(workflow.created_at, i18n.language);
  const paused = !workflow.enabled;

  return (
    <article
      className={cn(
        'rounded-lg border px-5 py-[18px] transition-colors',
        paused ? 'bg-muted' : 'bg-card shadow-xs',
      )}
    >
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
            <h2 className="text-lg font-semibold [overflow-wrap:anywhere]">
              <Link
                to={`/workflows/${workflow.id}/runs`}
                className="rounded-xs underline-offset-4 hover:underline"
              >
                {workflow.name}
              </Link>
            </h2>
            <StatusBadge
              kind="workflow"
              status={workflow.enabled ? 'active' : 'paused'}
            />
          </div>

          <p className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs text-muted-foreground">
            {updatedLabel && (
              <span>
                {t('dashboard.card.updatedAt', { date: updatedLabel })}
              </span>
            )}
            {updatedLabel && createdLabel && <span aria-hidden="true">·</span>}
            {createdLabel && (
              <span>
                {t('dashboard.card.createdAt', { date: createdLabel })}
              </span>
            )}
            {paused && (
              <>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1 font-medium text-warning">
                  <Pause aria-hidden="true" className="size-3.5" />
                  {t('dashboard.card.pollingPaused')}
                </span>
              </>
            )}
          </p>
        </div>

        <ToggleSwitch
          checked={workflow.enabled}
          onCheckedChange={() => onToggle(workflow)}
          label={t('dashboard.card.toggleLabel', { name: workflow.name })}
          pending={isToggling}
          disabled={isDeleting}
        />
      </div>

      <UnlinkedServicesWarning
        variant="compact"
        services={unlinkedServices}
        className="mt-3"
      />

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t pt-3.5">
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" asChild>
            <Link to={`/workflows/${workflow.id}/runs`}>
              <History aria-hidden="true" />
              {t('dashboard.card.history')}
            </Link>
          </Button>

          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={paused || isTriggering || isDeleting}
            aria-busy={isTriggering || undefined}
            aria-describedby={paused ? hintId : undefined}
            title={
              paused ? t('dashboard.card.runNowDisabledPaused') : undefined
            }
            onClick={() => onTrigger(workflow)}
          >
            <Play aria-hidden="true" />
            {isTriggering
              ? t('dashboard.card.running')
              : t('dashboard.card.runNow')}
          </Button>
          {paused && (
            <span id={hintId} className="text-xs text-muted-foreground">
              {t('dashboard.card.resumeToRun')}
            </span>
          )}

          <Button variant="ghost" size="sm" asChild>
            <Link to={`/workflows/${workflow.id}/edit`}>
              <Pencil aria-hidden="true" />
              {t('dashboard.card.edit')}
            </Link>
          </Button>
        </div>

        {!confirmingDelete && (
          <Button
            ref={deleteButtonRef}
            type="button"
            variant="ghost"
            size="sm"
            disabled={isDeleting}
            className="text-destructive hover:bg-destructive-soft hover:text-destructive"
            onClick={() => setConfirmingDelete(true)}
          >
            <Trash2 aria-hidden="true" />
            {t('dashboard.card.delete')}
          </Button>
        )}
      </div>

      {confirmingDelete && (
        <ConfirmDelete
          variant="inline"
          workflowName={workflow.name}
          deleting={isDeleting}
          onConfirm={() => onDelete(workflow)}
          onCancel={() => {
            setConfirmingDelete(false);
            setRefocusDelete(true);
          }}
          className="mt-3"
        />
      )}
    </article>
  );
}
