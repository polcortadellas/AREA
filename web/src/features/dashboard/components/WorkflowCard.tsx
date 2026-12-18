import { useEffect, useRef, useState } from 'react';
import { History, Loader2, Pause, Pencil, Play, Trash2 } from 'lucide-react';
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
        'flex overflow-hidden rounded-[16px] border-2 border-ink-strong',
        paused ? 'bg-muted' : 'bg-card',
      )}
    >
      {/* Colour stripe: lime when active, yellow when paused. */}
      <div
        aria-hidden="true"
        className={cn(
          'w-3.5 shrink-0 border-r-2 border-ink-strong',
          paused ? 'bg-m-yellow' : 'bg-m-lime',
        )}
      />
      <div className="min-w-0 flex-1 px-5 py-[18px]">
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0 flex-1 space-y-1.5">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
              <h2 className="font-display text-[22px] leading-7 font-extrabold tracking-[-0.01em] [overflow-wrap:anywhere]">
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

            <p className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[13px] text-muted-foreground">
              {updatedLabel && (
                <span>
                  {t('dashboard.card.updatedAt', { date: updatedLabel })}
                </span>
              )}
              {updatedLabel && createdLabel && (
                <span aria-hidden="true">·</span>
              )}
              {createdLabel && (
                <span>
                  {t('dashboard.card.createdAt', { date: createdLabel })}
                </span>
              )}
              {paused && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1">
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

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t pt-3">
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" asChild>
              <Link to={`/workflows/${workflow.id}/runs`}>
                <History aria-hidden="true" />
                {t('dashboard.card.history')}
              </Link>
            </Button>

            {paused ? (
              // Paused: Run now gives way to Resume, which turns it back on.
              <Button
                type="button"
                size="sm"
                className="font-bold"
                disabled={isToggling || isDeleting}
                aria-busy={isToggling || undefined}
                onClick={() => onToggle(workflow)}
              >
                {isToggling ? (
                  <Loader2 aria-hidden="true" className="animate-spin" />
                ) : (
                  <Play aria-hidden="true" />
                )}
                {isToggling
                  ? t('dashboard.card.resuming')
                  : t('dashboard.card.resume')}
              </Button>
            ) : (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={isTriggering || isDeleting}
                aria-busy={isTriggering || undefined}
                onClick={() => onTrigger(workflow)}
              >
                <Play aria-hidden="true" />
                {isTriggering
                  ? t('dashboard.card.running')
                  : t('dashboard.card.runNow')}
              </Button>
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
              className="text-destructive hover:bg-muted hover:text-destructive"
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
      </div>
    </article>
  );
}
