import { formatJson, summarizeRecord } from '@area/shared';
import { Check, ChevronRight, Copy } from 'lucide-react';
import { useEffect, useId, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { cn } from '@/shared/lib/utils';
import { Button } from '@/shared/ui/button';

function fieldCount(data: unknown): number {
  if (data === null || data === undefined) return 0;
  if (Array.isArray(data)) return data.length;
  if (typeof data === 'object') return Object.keys(data).length;
  return 1;
}

function summarize(data: unknown): string {
  if (data !== null && typeof data === 'object' && !Array.isArray(data)) {
    return summarizeRecord(data as Record<string, unknown>);
  }
  return formatJson(data);
}

/**
 * A trigger payload or step output: collapsed to one line by default, with a
 * Copy button. Empty data shows `emptyText` and nothing to expand or copy.
 */
export function CodeJsonBlock({
  title,
  data,
  emptyText,
  defaultOpen = false,
  className,
}: {
  title: string;
  data: unknown;
  emptyText: string;
  defaultOpen?: boolean;
  className?: string;
}) {
  const { t } = useTranslation();
  const bodyId = useId();
  const [open, setOpen] = useState(defaultOpen);
  const [copy, setCopy] = useState<'idle' | 'copied' | 'failed'>('idle');
  const count = fieldCount(data);
  const empty = count === 0;

  useEffect(() => {
    if (copy === 'idle') return;
    const timer = window.setTimeout(() => setCopy('idle'), 2000);
    return () => window.clearTimeout(timer);
  }, [copy]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(formatJson(data));
      setCopy('copied');
    } catch {
      setCopy('failed');
    }
  };

  return (
    <div className={cn('overflow-hidden rounded-md border', className)}>
      <div className="flex items-center gap-2 bg-card pr-1.5">
        <button
          type="button"
          aria-expanded={empty ? undefined : open}
          aria-controls={empty ? undefined : bodyId}
          disabled={empty}
          onClick={() => setOpen(value => !value)}
          className="flex min-h-10 min-w-0 flex-1 items-center gap-2 px-3 text-left text-sm font-medium disabled:cursor-default"
        >
          <ChevronRight
            aria-hidden="true"
            className={cn(
              'size-4 shrink-0 text-muted-foreground transition-transform',
              open && !empty && 'rotate-90',
              empty && 'opacity-40',
            )}
          />
          <span>{title}</span>
          <span className="font-mono text-xs font-normal text-muted-foreground">
            {empty
              ? t('ui.codeBlock.empty')
              : t('ui.codeBlock.fieldCount', { count })}
          </span>
        </button>
        {!empty && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            aria-label={t('ui.codeBlock.copyLabel', { title })}
            onClick={handleCopy}
          >
            {copy === 'copied' ? (
              <Check aria-hidden="true" />
            ) : (
              <Copy aria-hidden="true" />
            )}
            <span>
              {copy === 'copied'
                ? t('ui.codeBlock.copied')
                : copy === 'failed'
                  ? t('ui.codeBlock.copyFailed')
                  : t('ui.codeBlock.copy')}
            </span>
          </Button>
        )}
        {/* Only the result: with the label in it, it would say "Copy" on load. */}
        <span role="status" className="sr-only">
          {copy === 'copied' && t('ui.codeBlock.copied')}
          {copy === 'failed' && t('ui.codeBlock.copyFailed')}
        </span>
      </div>
      {empty ? (
        <p className="border-t bg-muted px-3 py-2 text-sm text-muted-foreground">
          {emptyText}
        </p>
      ) : open ? (
        <pre
          id={bodyId}
          tabIndex={0}
          className="overflow-x-auto border-t bg-muted px-3 py-2.5 font-mono text-[13px] leading-5 whitespace-pre"
        >
          {formatJson(data)}
        </pre>
      ) : (
        <p
          id={bodyId}
          className="truncate border-t bg-muted px-3 py-2 font-mono text-xs text-muted-foreground"
        >
          {summarize(data)}
        </p>
      )}
    </div>
  );
}
