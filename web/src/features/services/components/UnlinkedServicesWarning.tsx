import { formatServiceList } from '@area/shared';
import { TriangleAlert } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';

import { cn } from '@/shared/lib/utils';

export function UnlinkedServicesWarning({
  services,
  className,
}: {
  services: ReadonlyArray<string>;
  className?: string;
}) {
  const { t } = useTranslation();

  if (services.length === 0) {
    return null;
  }

  const formattedServices = formatServiceList(
    services,
    t('services.unlinkedWarning.conjunction'),
  );

  return (
    <div
      data-testid="unlinked-services-warning"
      className={cn(
        'flex flex-wrap items-start justify-between gap-2 rounded-md border border-warning/30 bg-warning-soft px-3.5 py-2.5 text-sm text-warning',
        className,
      )}
    >
      <div className="flex items-start gap-2">
        <TriangleAlert
          aria-hidden="true"
          className="mt-0.5 size-4 shrink-0 text-warning"
        />
        <p>
          {t('services.unlinkedWarning.message', {
            count: services.length,
            services: formattedServices,
          })}
        </p>
      </div>
      <Link
        to="/services"
        className="shrink-0 font-medium underline underline-offset-4 hover:no-underline focus-visible:rounded-xs focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
      >
        {t('services.unlinkedWarning.link')}
      </Link>
    </div>
  );
}
