import {
  LayoutDashboard,
  OctagonX,
  Plug,
  Plus,
  type LucideIcon,
} from 'lucide-react';
import { NavLink, Outlet, useLocation } from 'react-router';
import { useTranslation } from 'react-i18next';

import { AccountMenu, useCurrentUser } from '@/features/auth';
import { LanguageSwitcher } from '@/shared/i18n';
import { cn } from '@/shared/lib/utils';
import { ThemeToggle } from '@/shared/theme';
import { BrandLogo } from '@/shared/ui/brand-mark';

const NAV_ITEMS: ReadonlyArray<{
  to: string;
  label: 'nav.dashboard' | 'nav.builder' | 'nav.services' | 'nav.failedRuns';
  icon: LucideIcon;
  end?: boolean;
}> = [
  { to: '/', label: 'nav.dashboard', icon: LayoutDashboard, end: true },
  { to: '/workflows/new', label: 'nav.builder', icon: Plus },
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

      <header className="sticky top-0 z-30 border-b bg-card">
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
                          'inline-flex h-9 items-center gap-2 rounded-md px-3 text-sm font-medium transition-colors',
                          isActive
                            ? 'bg-muted text-foreground'
                            : 'text-muted-foreground hover:bg-muted hover:text-foreground',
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

      <footer className="border-t">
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
            className="font-medium text-primary underline-offset-4 hover:underline"
          >
            {t('layout.downloadApk')}
          </a>
        </div>
      </footer>
    </div>
  );
}
