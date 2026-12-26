import { useTranslation } from 'react-i18next';

import { usePageTitle } from '@/shared/a11y/usePageTitle';
import { Button } from '@/shared/ui/button';

export function RouteErrorPage() {
  const { t } = useTranslation();
  usePageTitle(t('error.title'));

  return (
    <main className="mx-auto max-w-xl space-y-4 p-6">
      <div role="alert" className="space-y-4">
        <h1 className="text-2xl font-semibold">{t('error.title')}</h1>
        <p className="text-muted-foreground">{t('error.description')}</p>
      </div>
      <Button onClick={() => window.location.reload()}>
        {t('error.reload')}
      </Button>
    </main>
  );
}
