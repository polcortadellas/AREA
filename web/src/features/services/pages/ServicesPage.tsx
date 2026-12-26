import { useEffect, useRef, useState } from 'react';
import { Check, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router';

import { serviceDisplayName } from '@area/shared';
import { useListServices } from '@/shared/api/generated/services/services';
import { useAbout } from '@/shared/api/useAbout';
import { focusMain } from '@/shared/a11y/focusMain';
import { usePageTitle } from '@/shared/a11y/usePageTitle';
import { Alert } from '@/shared/ui/alert';
import { ServiceBadge } from '@/shared/ui/service-badge';
import { ServiceCard } from '../components/ServiceCard';
import { callbackErrorKey } from '../lib/errors';
import { useLanguage } from '@/shared/i18n/useLanguage';

/**
 * The OAuth callback redirects here with ?linked=<service> or ?error=<code>.
 * The result is kept in state and removed from the URL, so a reload does not
 * show it again.
 */
function useCallbackResult() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [result] = useState(() => ({
    linked: searchParams.get('linked'),
    error: searchParams.get('error'),
  }));

  useEffect(() => {
    if (searchParams.has('linked') || searchParams.has('error')) {
      setSearchParams({}, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  return result;
}

export function ServicesPage() {
  const { t } = useTranslation();
  usePageTitle(t('services.title'));
  const language = useLanguage();
  const about = useAbout();
  const linked = useListServices();
  const result = useCallbackResult();
  const [showLinked, setShowLinked] = useState(true);

  // The page has just loaded with the result, so no live region can announce it.
  const resultRef = useRef<HTMLDivElement>(null);
  useEffect(() => resultRef.current?.focus(), []);

  const all = about.data?.server.services ?? [];
  // Only services that act on a user's own account need linking.
  const services = all.filter(s => s.oauth2);
  const builtIn = all.filter(s => !s.oauth2);
  const linkedCount = linked.data
    ? services.filter(s => linked.data.some(l => l.service === s.name)).length
    : 0;

  let content;
  if (about.isPending || linked.isPending) {
    content = (
      <p
        role="status"
        className="rounded-lg border-2 border-ink bg-card p-8 text-center text-sm text-muted-foreground"
      >
        {t('layout.loading')}
      </p>
    );
  } else if (about.isError || linked.isError) {
    content = <Alert tone="danger">{t('services.loadError')}</Alert>;
  } else {
    content = (
      <>
        <section
          aria-labelledby="accounts-heading"
          className="flex flex-col gap-3.5"
        >
          <div className="flex flex-wrap items-center gap-2.5">
            <h2
              id="accounts-heading"
              className="font-display text-2xl leading-[30px] font-extrabold"
            >
              {t('services.accountsHeading')}
            </h2>
            {services.length > 0 && (
              <span className="inline-flex h-[26px] -rotate-4 items-center rounded-full border-2 border-m-ink bg-m-yellow px-2.5 font-mono text-[13px] font-bold text-m-ink">
                {t('services.linkedCount', {
                  linked: linkedCount,
                  total: services.length,
                })}
              </span>
            )}
          </div>
          {services.length === 0 ? (
            <p className="text-muted-foreground">{t('services.empty')}</p>
          ) : (
            <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,340px),1fr))] gap-6">
              {services.map(service => (
                <ServiceCard
                  key={service.name}
                  service={service}
                  link={linked.data.find(l => l.service === service.name)}
                />
              ))}
            </ul>
          )}
        </section>

        {builtIn.length > 0 && (
          <section
            aria-labelledby="builtin-heading"
            className="flex flex-col gap-3 pt-2"
          >
            <div className="flex flex-col gap-0.5">
              <h2
                id="builtin-heading"
                className="font-display text-2xl leading-[30px] font-extrabold"
              >
                {t('services.builtInHeading')}
              </h2>
              <p className="text-sm text-muted-foreground">
                {t('services.builtInText')}
              </p>
            </div>
            <ul className="flex flex-wrap gap-3">
              {builtIn.map(service => (
                <li
                  key={service.name}
                  className="inline-flex items-center gap-2.5 rounded-full border-2 border-ink-strong bg-card py-2 pr-3.5 pl-2"
                >
                  <ServiceBadge service={service.name} size={24} />
                  <span className="text-sm font-bold">
                    {serviceDisplayName(service.name, language)}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}
      </>
    );
  }

  return (
    <div className="flex flex-col gap-7">
      <div className="flex max-w-[720px] flex-col gap-2">
        <h1 className="font-display text-[40px] leading-none font-extrabold tracking-[-0.03em] lg:text-[52px]">
          {t('services.title')}
        </h1>
        <p className="text-base text-muted-foreground">
          {t('services.description')}
        </p>
      </div>

      {result.linked && showLinked && (
        // Solid lime banner: lime is a fill, with m-ink on it.
        <div
          ref={resultRef}
          tabIndex={-1}
          role="status"
          className="flex items-center gap-3.5 rounded-lg border-2 border-m-ink bg-m-lime py-3 pr-2.5 pl-3.5 text-m-ink shadow-card"
        >
          <span
            aria-hidden="true"
            className="flex size-9 shrink-0 items-center justify-center rounded-full bg-m-ink text-m-lime"
          >
            <Check className="size-5" />
          </span>
          <p className="min-w-0 flex-1 text-[15px] font-bold">
            {t('services.callback.linked', {
              service: serviceDisplayName(result.linked, language),
            })}
          </p>
          <button
            type="button"
            aria-label={t('services.dismiss')}
            title={t('services.dismiss')}
            onClick={() => {
              setShowLinked(false);
              focusMain();
            }}
            className="inline-flex size-9 shrink-0 items-center justify-center rounded-md hover:bg-m-ink hover:text-m-lime"
          >
            <X aria-hidden="true" className="size-4" />
          </button>
        </div>
      )}
      {result.error && (
        <div ref={resultRef} tabIndex={-1}>
          <Alert tone="danger">{t(callbackErrorKey(result.error))}</Alert>
        </div>
      )}

      {content}
    </div>
  );
}
