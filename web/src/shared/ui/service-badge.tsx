import {
  CloudSun,
  FlaskConical,
  GitBranch,
  Mail,
  MessageSquare,
  Music,
  Split,
  Timer,
  type LucideIcon,
} from 'lucide-react';

import { serviceDisplayName, serviceMonogram } from '@area/shared';
import { serviceFillClass } from '@/shared/lib/serviceColor';
import { cn } from '@/shared/lib/utils';
import { useLanguage } from '@/shared/i18n/useLanguage';

// Generic glyphs, not third-party logos. A service missing here gets a monogram.
const SERVICE_ICONS: Partial<Record<string, LucideIcon>> = {
  discord: MessageSquare,
  dummy: FlaskConical,
  email: Mail,
  github: GitBranch,
  openweather: CloudSun,
  spotify: Music,
  timer: Timer,
};

const TILE_SIZES = {
  22: 'size-[22px] rounded-sm border-[1.5px] text-[10px] [&_svg]:size-3.5',
  24: 'size-6 rounded-sm border-[1.5px] text-[11px] [&_svg]:size-4',
  40: 'size-10 rounded-[10px] border-2 text-sm [&_svg]:size-5',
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
  const language = useLanguage();

  return (
    <span className={cn('inline-flex items-center gap-2', className)}>
      <span
        aria-hidden="true"
        className={cn(
          'inline-flex shrink-0 items-center justify-center',
          TILE_SIZES[size],
          Icon
            ? cn(serviceFillClass(service), 'border-m-ink text-m-ink')
            : 'border-primary-edge bg-primary font-display font-extrabold text-primary-foreground',
        )}
      >
        {Icon ? <Icon /> : serviceMonogram(service)}
      </span>
      {showName && (
        <span className="text-sm font-semibold">
          {serviceDisplayName(service, language)}
        </span>
      )}
    </span>
  );
}

/** Just the service's glyph (or monogram), for tiles drawn by the caller. */
export function ServiceGlyph({
  service,
  className,
}: {
  service: string;
  className?: string;
}) {
  const Icon = SERVICE_ICONS[service];
  return Icon ? (
    <Icon aria-hidden="true" className={cn('size-6', className)} />
  ) : (
    <span
      aria-hidden="true"
      className={cn('font-display text-lg font-extrabold', className)}
    >
      {serviceMonogram(service)}
    </span>
  );
}

/** Same tile as a ServiceBadge, for the condition steps: yellow, like the step. */
export function ConditionBadge() {
  return (
    <span
      aria-hidden="true"
      className="inline-flex size-[22px] shrink-0 items-center justify-center rounded-sm border-[1.5px] border-m-ink bg-m-yellow text-m-ink"
    >
      <Split className="size-3.5" />
    </span>
  );
}
