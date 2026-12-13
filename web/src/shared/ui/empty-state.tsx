import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';

import { cn } from '@/shared/lib/utils';

/** Icon, title, one line and at most one action. */
export function EmptyState({
  icon: Icon,
  title,
  text,
  action,
  tone = 'neutral',
  className,
  headingLevel = 2,
}: {
  icon: LucideIcon;
  title: string;
  text?: string;
  action?: ReactNode;
  tone?: 'neutral' | 'danger';
  className?: string;
  headingLevel?: 2 | 3;
}) {
  const Heading = headingLevel === 2 ? 'h2' : 'h3';
  return (
    <div
      className={cn(
        'flex flex-col items-center gap-3 rounded-lg border border-dashed px-6 py-12 text-center',
        className,
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          'flex size-12 items-center justify-center rounded-lg',
          tone === 'danger'
            ? 'bg-destructive-soft text-destructive'
            : 'bg-muted text-muted-foreground',
        )}
      >
        <Icon className="size-6" />
      </span>
      <div className="space-y-1">
        <Heading className="text-base font-semibold">{title}</Heading>
        {text && (
          <p className="mx-auto max-w-[360px] text-sm text-muted-foreground">
            {text}
          </p>
        )}
      </div>
      {action && <div className="mt-1">{action}</div>}
    </div>
  );
}
