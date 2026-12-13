import { formatServiceList, serviceDisplayName } from '@area/shared';
import { ChevronRight, TriangleAlert } from 'lucide-react';
import { Trans, useTranslation } from 'react-i18next';
import { Link } from 'react-router';

import { cn } from '@/shared/lib/utils';
import { Button } from '@/shared/ui/button';

/**
 * Names the OAuth2 services a workflow needs but the user has not linked.
 * `compact` sits inside a card; `full` heads a page.
 */
export function UnlinkedServicesWarning({
  services,
  variant = 'full',
  className,
}: {
  services: ReadonlyArray<string>;
  variant?: 'compact' | 'full';
  className?: string;
}) {
  const { t } = useTranslation();

  if (services.length === 0) {
    return null;
  }

  const names = formatServiceList(
    services.map(serviceDisplayName),
    t('services.unlinkedWarning.conjunction'),
  );
  const count = services.length;

  if (variant === 'compact') {
    return (
      <div
        role="status"
        data-testid="unlinked-services-warning"
        className={cn(
          'flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-md bg-warning-soft px-3 py-2 text-[13px] text-warning',
          className,
        )}
      >
        <TriangleAlert aria-hidden="true" className="size-4 shrink-0" />
        <p className="min-w-0 flex-1 text-foreground">
          <Trans
            i18nKey="services.unlinkedWarning.compact"
            count={count}
            values={{ services: names }}
            components={[<strong key="names" className="font-semibold" />]}
          />
        </p>
        <Link
          to="/services"
          className="inline-flex shrink-0 items-center gap-0.5 font-medium text-warning underline-offset-4 hover:underline"
        >
          {t('services.unlinkedWarning.link')}
          <ChevronRight aria-hidden="true" className="size-3.5" />
        </Link>
      </div>
    );
  }

  return (
    <div
      role="status"
      data-testid="unlinked-services-warning"
      className={cn(
        'flex flex-wrap items-start gap-3 rounded-[10px] border border-warning/30 bg-warning-soft p-4',
        className,
      )}
    >
      <TriangleAlert
        aria-hidden="true"
        className="mt-0.5 size-5 shrink-0 text-warning"
      />
      <div className="min-w-0 flex-1 space-y-0.5 text-sm">
        <p className="font-semibold text-foreground">
          {t('services.unlinkedWarning.title', { count, services: names })}
        </p>
        <p className="text-muted-foreground">
          {t('services.unlinkedWarning.text', { count })}
        </p>
      </div>
      <Button variant="outline" size="sm" asChild className="shrink-0">
        <Link to="/services">{t('services.unlinkedWarning.link')}</Link>
      </Button>
    </div>
  );
}
