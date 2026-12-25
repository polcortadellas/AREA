import { Blocks, OctagonX, Plug, type LucideIcon } from 'lucide-react';
import { NavLink, Outlet, useLocation } from 'react-router';
import { useTranslation } from 'react-i18next';

import { AccountMenu, useCurrentUser } from '@/features/auth';
import { RouteFocus } from '@/shared/a11y/RouteFocus';
import { LanguageSwitcher } from '@/shared/i18n';
import { cn } from '@/shared/lib/utils';
import { ThemeToggle } from '@/shared/theme';
import { BrandLogo } from '@/shared/ui/brand-mark';

const NAV_ITEMS: ReadonlyArray<{
  to: string;
  label: 'nav.dashboard' | 'nav.services' | 'nav.failedRuns';
  icon: LucideIcon;
  end?: boolean;
}> = [
  // "Create workflow" is a button on the Workflows page, not a nav item.
  { to: '/', label: 'nav.dashboard', icon: Blocks, end: true },
  { to: '/services', label: 'nav.services', icon: Plug },
  { to: '/runs/dead', label: 'nav.failedRuns', icon: OctagonX },
];

/** Builder and history pages get more room than the dashboard. */
function contentWidth(pathname: string) {
  if (/\/runs(\/|$)/.test(pathname)) return 'max-w-[1304px]';
  if (/^\/workflows\/(new|[^/]+\/edit)$/.test(pathname)) {
    return 'max-w-[1184px]';
  }
  return 'max-w-[1104px]';
}

export function RootLayout() {
  const { t } = useTranslation();
  const { data: user } = useCurrentUser();
  const { pathname } = useLocation();
  const width = contentWidth(pathname);

  return (
    <div className="flex min-h-svh flex-col">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50 focus:rounded-md focus:bg-background focus:px-3 focus:py-2"
      >
        {t('layout.skipToContent')}
      </a>

      <header className="z-30 roomy:sticky roomy:top-0 border-b-2 border-ink-strong bg-card">
        <div
          className={cn(
            'mx-auto flex min-h-[60px] flex-wrap items-center gap-x-6 gap-y-2 px-4 py-2.5 sm:px-8',
            width,
          )}
        >
          <NavLink to="/" aria-label={t('layout.home')} className="rounded-md">
            <BrandLogo />
          </NavLink>
          {user && (
            <nav
              aria-label={t('layout.mainNav')}
              className="order-last w-full lg:order-none lg:w-auto"
            >
              <ul className="flex flex-wrap gap-1">
                {NAV_ITEMS.map(({ to, label, icon: Icon, end }) => (
                  <li key={to}>
                    <NavLink
                      to={to}
                      end={end}
                      className={({ isActive }) =>
                        cn(
                          'inline-flex h-9 items-center gap-2 rounded-md border-2 px-3 text-sm font-semibold whitespace-nowrap transition-colors',
                          isActive
                            ? 'border-primary-edge bg-primary text-primary-foreground'
                            : 'border-transparent text-muted-foreground hover:bg-muted hover:text-foreground',
                        )
                      }
                    >
                      <Icon aria-hidden="true" className="size-4" />
                      {t(label)}
                    </NavLink>
                  </li>
                ))}
              </ul>
            </nav>
          )}
          <div className="ml-auto flex flex-wrap items-center gap-2">
            <LanguageSwitcher />
            <ThemeToggle />
            <AccountMenu />
          </div>
        </div>
      </header>

      <main
        id="main"
        tabIndex={-1}
        className={cn(
          'mx-auto w-full flex-1 px-4 py-8 outline-none sm:px-8',
          width,
        )}
      >
        <Outlet />
      </main>
      {/* After <main>, so the page has set its title when this moves the focus. */}
      <RouteFocus />

      <footer className="border-t-2 border-ink-strong">
        <div
          className={cn(
            'mx-auto flex flex-wrap items-center justify-between gap-2 px-4 py-4 text-sm text-muted-foreground sm:px-8',
            width,
          )}
        >
          <span>{t('layout.tagline')}</span>
          <a
            href="/AREA.apk"
            download
            className="py-1 font-medium text-link underline underline-offset-3 hover:text-foreground"
          >
            {t('layout.downloadApk')}
          </a>
        </div>
      </footer>
    </div>
  );
}
