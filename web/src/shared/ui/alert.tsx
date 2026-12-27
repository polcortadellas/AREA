import {
  CircleAlert,
  CircleCheck,
  Info,
  TriangleAlert,
  type LucideIcon,
} from 'lucide-react';
import type { ComponentProps, ReactNode } from 'react';

import { cn } from '@/shared/lib/utils';

export type AlertTone = 'success' | 'warning' | 'danger' | 'info';

// Static class lists so Tailwind can see them. No tints: a surface card with a
// 2px edge and a hard 4px shadow in the tone's colour.
const TONES: Record<
  AlertTone,
  { edge: string; text: string; tile: string; icon: LucideIcon }
> = {
  success: {
    edge: 'border-success shadow-success',
    text: 'text-success',
    tile: 'bg-success',
    icon: CircleCheck,
  },
  warning: {
    edge: 'border-warning shadow-warning',
    text: 'text-warning',
    tile: 'bg-warning',
    icon: TriangleAlert,
  },
  danger: {
    edge: 'border-destructive shadow-destructive',
    text: 'text-destructive',
    tile: 'bg-destructive',
    icon: CircleAlert,
  },
  info: {
    edge: 'border-info shadow-info',
    text: 'text-info',
    tile: 'bg-info',
    icon: Info,
  },
};

type AlertProps = Omit<ComponentProps<'div'>, 'title' | 'role'> & {
  tone: AlertTone;
  /** Bold first line. */
  title?: ReactNode;
  children?: ReactNode;
  /** Buttons or links, placed after the text and wrapped below it when narrow. */
  action?: ReactNode;
  icon?: LucideIcon;
  /**
   * `tile`: the icon sits in a solid, tilted tile (banners, the loud zone).
   * `plain`: just the coloured icon (inline notes next to data).
   */
  iconStyle?: 'tile' | 'plain';
  /**
   * Defaults to `alert` for danger, `status` for the rest. `presentation`:
   * the caller already wraps it in a live region.
   */
  role?: 'alert' | 'status' | 'presentation';
  size?: 'sm' | 'md';
  className?: string;
};

/** The one banner shape: success, warning, danger or info. */
export function Alert({
  tone,
  title,
  children,
  action,
  icon,
  iconStyle = 'plain',
  role,
  size = 'md',
  className,
  ...props
}: AlertProps) {
  const t = TONES[tone];
  const Icon = icon ?? t.icon;
  const sm = size === 'sm';

  return (
    <div
      {...props}
      role={role ?? (tone === 'danger' ? 'alert' : 'status')}
      className={cn(
        'flex flex-wrap items-center gap-x-3 gap-y-2 border-2 bg-card text-foreground shadow-card',
        sm
          ? 'rounded-md px-3 py-2 text-[13px]'
          : 'rounded-[10px] px-4 py-3 text-sm',
        t.edge,
        className,
      )}
    >
      {iconStyle === 'tile' ? (
        <span
          aria-hidden="true"
          className={cn(
            'flex size-10 shrink-0 -rotate-6 items-center justify-center rounded-[10px] border-2 border-m-ink text-status-foreground',
            t.tile,
          )}
        >
          <Icon className="size-5" />
        </span>
      ) : (
        <Icon
          aria-hidden="true"
          className={cn('shrink-0', sm ? 'size-4' : 'size-[18px]', t.text)}
        />
      )}
      <div className="flex min-w-[min(100%,200px)] flex-1 flex-col gap-0.5">
        {title && (
          <p
            className={cn(
              iconStyle === 'tile'
                ? 'font-display text-[17px] leading-[22px] font-extrabold'
                : 'font-semibold',
            )}
          >
            {title}
          </p>
        )}
        {children && (
          <div className={cn(title && 'text-muted-foreground')}>{children}</div>
        )}
      </div>
      {action && (
        <div className="flex flex-wrap items-center gap-2">{action}</div>
      )}
    </div>
  );
}
