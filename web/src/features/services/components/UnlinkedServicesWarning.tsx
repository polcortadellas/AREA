import { TriangleAlert } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';

import { cn } from '@/shared/lib/utils';

function formatServiceList(
  services: ReadonlyArray<string>,
  conjunction: string,
): string {
  if (services.length <= 1) {
    return services[0] ?? '';
  }
  return `${services.slice(0, -1).join(', ')} ${conjunction} ${services[services.length - 1]}`;
}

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
        'flex flex-wrap items-start justify-between gap-2 rounded-md border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-sm text-amber-950 dark:border-amber-800/60 dark:bg-amber-950/40 dark:text-amber-200',
        className,
      )}
    >
      <div className="flex items-start gap-2">
        <TriangleAlert
          aria-hidden="true"
          className="mt-0.5 size-4 shrink-0 text-amber-700 dark:text-amber-400"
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
        className="shrink-0 font-medium underline underline-offset-4 hover:text-amber-900 focus-visible:rounded-xs focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring dark:hover:text-amber-100"
      >
        {t('services.unlinkedWarning.link')}
      </Link>
    </div>
  );
}
