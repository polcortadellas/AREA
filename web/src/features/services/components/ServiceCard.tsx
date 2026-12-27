import { useQueryClient } from '@tanstack/react-query';
import { Check, CircleAlert, Link2, Loader2, Unlink } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import {
  serviceDisplayName,
  type AboutService,
  type LinkedService,
} from '@area/shared';
import {
  getListServicesQueryKey,
  useAuthorizeService,
  useUnlinkService,
} from '@/shared/api/generated/services/services';
import { serviceFillClass } from '@/shared/lib/serviceColor';
import { cn } from '@/shared/lib/utils';
import { Button } from '@/shared/ui/button';
import { ServiceGlyph } from '@/shared/ui/service-badge';
import { serviceErrorKey } from '../lib/errors';
import { goTo } from '../lib/redirect';
import { useLanguage } from '@/shared/i18n/useLanguage';

/** Scopes come as one string; show each as its own mono chip. */
function splitScopes(scopes: string) {
  return scopes.split(/[\s,]+/).filter(Boolean);
}

export function ServiceCard({
  service,
  link,
}: {
  service: AboutService;
  link?: LinkedService;
}) {
  const { t, i18n } = useTranslation();
  const queryClient = useQueryClient();
  const language = useLanguage();
  const name = serviceDisplayName(service.name, language);
  const [confirming, setConfirming] = useState(false);
  const keepRef = useRef<HTMLButtonElement>(null);
  const actionRef = useRef<HTMLButtonElement>(null);
  const wasConfirming = useRef(false);

  const refresh = () =>
    queryClient.invalidateQueries({ queryKey: getListServicesQueryKey() });
  const authorize = useAuthorizeService({
    mutation: { onSuccess: ({ url }) => goTo(url) },
  });
  const unlink = useUnlinkService({
    mutation: { onSettled: refresh, onSuccess: () => setConfirming(false) },
  });

  // Focus starts on the safe choice, and goes back to the card's button after.
  useEffect(() => {
    if (confirming) keepRef.current?.focus();
    else if (wasConfirming.current) actionRef.current?.focus();
    wasConfirming.current = confirming;
  }, [confirming]);

  const error = authorize.error
    ? serviceErrorKey(authorize.error, 'link')
    : unlink.error && serviceErrorKey(unlink.error, 'unlink');

  return (
    <li
      className={cn(
        'flex flex-col overflow-hidden rounded-xl border-2 border-ink-strong bg-card',
        link ? 'shadow-hero' : 'shadow-card',
      )}
    >
      {/* Header band in the service's colour; m-ink on it in both themes. */}
      <div
        className={cn(
          'flex flex-wrap items-center gap-3.5 border-b-2 border-m-ink px-[18px] py-4 text-m-ink',
          serviceFillClass(service.name),
        )}
      >
        <span
          aria-hidden="true"
          className="flex size-[52px] shrink-0 -rotate-4 items-center justify-center rounded-[14px] border-2 border-m-ink bg-m-paper"
        >
          <ServiceGlyph service={service.name} />
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <h2 className="font-display text-[26px] leading-[30px] font-extrabold tracking-[-0.02em] [overflow-wrap:anywhere]">
            {name}
          </h2>
          <p className="text-sm font-medium">{service.description}</p>
        </div>
        {link ? (
          <span className="inline-flex h-[30px] rotate-3 items-center gap-1.5 rounded-full bg-m-ink px-3 text-[13px] font-bold whitespace-nowrap text-m-lime">
            <Check aria-hidden="true" className="size-3.5" />
            {t('services.linkedBadge')}
          </span>
        ) : (
          <span className="inline-flex h-[30px] items-center rounded-full border-2 border-dashed border-m-ink bg-m-paper px-3 text-[13px] font-bold whitespace-nowrap">
            {t('services.notLinked')}
          </span>
        )}
      </div>

      <div className="flex flex-1 flex-col gap-3.5 p-[18px]">
        {link ? (
          <div className="space-y-2 text-sm">
            <p className="font-medium">
              {t('services.linkedOn', {
                date: new Date(link.linked_at).toLocaleDateString(
                  i18n.language,
                  { dateStyle: 'medium' },
                ),
              })}
            </p>
            {link.scopes && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="mr-0.5 text-[13px] font-medium text-muted-foreground">
                  {t('services.permissions')}
                </span>
                {splitScopes(link.scopes).map(scope => (
                  <span
                    key={scope}
                    className="inline-flex h-6 items-center rounded-sm border border-border bg-muted px-2 font-mono text-xs font-medium [overflow-wrap:anywhere]"
                  >
                    {scope}
                  </span>
                ))}
              </div>
            )}
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">
            {t('services.notLinkedHint', { service: name })}
          </p>
        )}

        {error && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-[10px] border-2 border-destructive bg-card px-3 py-2.5 text-sm font-medium shadow-card shadow-destructive"
          >
            <CircleAlert
              aria-hidden="true"
              className="mt-0.5 size-4 shrink-0 text-destructive"
            />
            {t(error)}
          </div>
        )}

        {confirming && link && (
          <div
            role="alertdialog"
            aria-label={t('services.unlink', { service: name })}
            onKeyDown={event => {
              if (event.key === 'Escape') setConfirming(false);
            }}
            className="flex flex-col gap-2.5 rounded-xl border-2 border-warning bg-card px-3.5 py-3 text-sm font-medium shadow-card shadow-warning"
          >
            <p>{t('services.unlinkConfirm', { service: name })}</p>
            <div className="flex flex-wrap gap-2">
              <Button
                ref={keepRef}
                type="button"
                variant="ghost"
                disabled={unlink.isPending}
                onClick={() => setConfirming(false)}
              >
                {t('services.keepLinked')}
              </Button>
              <Button
                type="button"
                variant="destructive"
                disabled={unlink.isPending}
                aria-busy={unlink.isPending || undefined}
                onClick={() => unlink.mutate({ service: service.name })}
              >
                {unlink.isPending && (
                  <Loader2 aria-hidden="true" className="animate-spin" />
                )}
                {unlink.isPending
                  ? t('services.unlinking')
                  : t('services.unlink', { service: name })}
              </Button>
            </div>
          </div>
        )}

        <div className="mt-auto flex flex-wrap gap-2 pt-1">
          {link ? (
            !confirming && (
              <Button
                ref={actionRef}
                variant="outline"
                size="lg"
                className="min-h-11"
                onClick={() => setConfirming(true)}
              >
                <Unlink aria-hidden="true" />
                {t('services.unlink', { service: name })}
              </Button>
            )
          ) : (
            <Button
              ref={actionRef}
              size="lg"
              className="min-h-11 font-bold"
              onClick={() => authorize.mutate({ service: service.name })}
              disabled={authorize.isPending}
              aria-busy={authorize.isPending || undefined}
            >
              {authorize.isPending ? (
                <Loader2 aria-hidden="true" className="animate-spin" />
              ) : (
                <Link2 aria-hidden="true" />
              )}
              {authorize.isPending
                ? t('services.linking', { service: name })
                : t('services.link', { service: name })}
            </Button>
          )}
        </div>
      </div>
    </li>
  );
}
