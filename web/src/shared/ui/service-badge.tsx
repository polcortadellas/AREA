import {
  FlaskConical,
  GitBranch,
  Mail,
  MessageSquare,
  Split,
  Timer,
  type LucideIcon,
} from 'lucide-react';

import { serviceDisplayName, serviceMonogram } from '@area/shared';
import { cn } from '@/shared/lib/utils';

// Generic glyphs, not third-party logos. A service missing here gets a monogram.
const SERVICE_ICONS: Partial<Record<string, LucideIcon>> = {
  discord: MessageSquare,
  dummy: FlaskConical,
  email: Mail,
  github: GitBranch,
  timer: Timer,
};

const TILE_SIZES = {
  22: 'size-[22px] rounded-sm text-[10px] [&_svg]:size-3.5',
  24: 'size-6 rounded-sm text-[11px] [&_svg]:size-4',
  40: 'size-10 rounded-md text-sm [&_svg]:size-5',
} as const;

export function ServiceBadge({
  service,
  size = 22,
  showName = false,
  className,
}: {
  service: string;
  size?: keyof typeof TILE_SIZES;
  showName?: boolean;
  className?: string;
}) {
  const Icon = SERVICE_ICONS[service];

  return (
    <span className={cn('inline-flex items-center gap-2', className)}>
      <span
        aria-hidden="true"
        className={cn(
          'inline-flex shrink-0 items-center justify-center border font-semibold',
          TILE_SIZES[size],
          Icon ? 'bg-muted text-foreground' : 'bg-accent text-primary',
        )}
      >
        {Icon ? <Icon /> : serviceMonogram(service)}
      </span>
      {showName && (
        <span className="text-sm font-semibold">
          {serviceDisplayName(service)}
        </span>
      )}
    </span>
  );
}

/** Same tile as a ServiceBadge, for the condition steps. */
export function ConditionBadge() {
  return (
    <span
      aria-hidden="true"
      className="inline-flex size-[22px] shrink-0 items-center justify-center rounded-sm border bg-muted"
    >
      <Split className="size-3.5" />
    </span>
  );
}
