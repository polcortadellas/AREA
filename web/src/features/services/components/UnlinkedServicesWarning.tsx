import { formatServiceList, serviceDisplayName } from '@area/shared';
import { ChevronRight, TriangleAlert } from 'lucide-react';
import { Trans, useTranslation } from 'react-i18next';
import { Link } from 'react-router';

import { cn } from '@/shared/lib/utils';
import { Alert } from '@/shared/ui/alert';
import { Button } from '@/shared/ui/button';
import { useLanguage } from '@/shared/i18n/useLanguage';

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
  const language = useLanguage();

  if (services.length === 0) {
    return null;
  }

  const names = formatServiceList(
    services.map(service => serviceDisplayName(service, language)),
    t('services.unlinkedWarning.conjunction'),
  );
  const count = services.length;

  const link = (
    <Link
      to="/services"
      className="inline-flex min-h-8 shrink-0 items-center gap-1 px-2 font-semibold text-warning underline-offset-4 hover:underline"
    >
      {t('services.unlinkedWarning.link')}
      <ChevronRight aria-hidden="true" className="size-3.5" />
    </Link>
  );

  if (variant === 'compact') {
    return (
      <Alert
        tone="warning"
        size="sm"
        icon={TriangleAlert}
        data-testid="unlinked-services-warning"
        action={link}
        className={cn('py-1.5 pr-1.5', className)}
      >
        <Trans
          i18nKey="services.unlinkedWarning.compact"
          count={count}
          values={{ services: names }}
          components={[<strong key="names" className="font-semibold" />]}
        />
      </Alert>
    );
  }

  return (
    <Alert
      tone="warning"
      icon={TriangleAlert}
      data-testid="unlinked-services-warning"
      title={t('services.unlinkedWarning.title', { count, services: names })}
      action={
        <Button variant="outline" size="sm" asChild>
          <Link to="/services">{t('services.unlinkedWarning.link')}</Link>
        </Button>
      }
      className={className}
    >
      {t('services.unlinkedWarning.text', { count })}
    </Alert>
  );
}
