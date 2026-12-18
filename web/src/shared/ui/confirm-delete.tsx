import { Loader2, Trash2 } from 'lucide-react';
import { useEffect, useId, useRef, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';

import { cn } from '@/shared/lib/utils';
import { Button } from '@/shared/ui/button';

type ConfirmDeleteProps = {
  variant: 'dialog' | 'inline';
  workflowName: string;
  deleting?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
  className?: string;
};

const FOCUSABLE =
  'button:not([disabled]), [href], input:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Asks before deleting a workflow. Focus starts on Cancel, Esc cancels, and
 * focus goes back to what had it when the confirmation closes.
 */
export function ConfirmDelete({
  variant,
  workflowName,
  deleting = false,
  onConfirm,
  onCancel,
  className,
}: ConfirmDeleteProps) {
  const { t } = useTranslation();
  const titleId = useId();
  const textId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    cancelRef.current?.focus();
    return () => {
      if (previous && previous.isConnected) previous.focus();
    };
  }, []);

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      event.stopPropagation();
      if (!deleting) onCancel();
      return;
    }
    if (event.key !== 'Tab' || variant !== 'dialog') return;
    // Keep Tab inside the dialog.
    const items = Array.from(
      rootRef.current?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? [],
    );
    if (items.length === 0) {
      event.preventDefault();
      return;
    }
    const first = items[0];
    const last = items[items.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  };

  const actions = (
    <div className="flex flex-wrap items-center justify-end gap-2">
      <Button
        ref={cancelRef}
        type="button"
        variant={variant === 'dialog' ? 'outline' : 'ghost'}
        size={variant === 'dialog' ? 'default' : 'sm'}
        disabled={deleting}
        onClick={onCancel}
      >
        {t('ui.confirmDelete.cancel')}
      </Button>
      <Button
        type="button"
        variant="destructive"
        size={variant === 'dialog' ? 'default' : 'sm'}
        disabled={deleting}
        aria-busy={deleting || undefined}
        onClick={onConfirm}
      >
        {deleting ? (
          <Loader2 aria-hidden="true" className="animate-spin" />
        ) : (
          <Trash2 aria-hidden="true" />
        )}
        {deleting
          ? t('ui.confirmDelete.deleting')
          : t('ui.confirmDelete.confirm')}
      </Button>
    </div>
  );

  if (variant === 'inline') {
    return (
      <div
        ref={rootRef}
        role="alertdialog"
        aria-labelledby={titleId}
        onKeyDown={handleKeyDown}
        className={cn(
          'flex flex-wrap items-center justify-between gap-3 rounded-[10px] border-2 border-destructive bg-card py-2.5 pr-2.5 pl-3.5 shadow-card shadow-destructive',
          className,
        )}
      >
        <Trash2
          aria-hidden="true"
          className="size-4 shrink-0 text-destructive"
        />
        <p
          id={titleId}
          className="min-w-[min(100%,220px)] flex-1 text-sm text-foreground"
        >
          {t('ui.confirmDelete.inlineText', { name: workflowName })}
        </p>
        {actions}
      </div>
    );
  }

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/40 p-4"
      onMouseDown={event => {
        if (event.target === event.currentTarget && !deleting) onCancel();
      }}
    >
      <div
        ref={rootRef}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={textId}
        onKeyDown={handleKeyDown}
        className={cn(
          'w-full max-w-md space-y-4 rounded-xl border-2 border-ink-strong bg-card p-6 shadow-hero',
          className,
        )}
      >
        <div className="flex items-start gap-4">
          <span
            aria-hidden="true"
            className="flex size-10 shrink-0 -rotate-6 items-center justify-center rounded-[10px] border-2 border-m-ink bg-destructive text-status-foreground"
          >
            <Trash2 className="size-5" />
          </span>
          <div className="min-w-0 space-y-1.5">
            <h2
              id={titleId}
              className="font-display text-xl font-extrabold [overflow-wrap:anywhere]"
            >
              {t('ui.confirmDelete.dialogTitle', { name: workflowName })}
            </h2>
            <p id={textId} className="text-sm text-muted-foreground">
              {t('ui.confirmDelete.dialogText')}
            </p>
          </div>
        </div>
        {actions}
      </div>
    </div>,
    document.body,
  );
}
