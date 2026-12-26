import { ChevronDown, LogOut } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';

import { cn } from '@/shared/lib/utils';
import { Button } from '@/shared/ui/button';
import { useCurrentUser } from '../hooks/useCurrentUser';
import { useEndSession } from '../hooks/useSessionActions';

export function AccountMenu() {
  const { t } = useTranslation();
  const { data: user, isPending } = useCurrentUser();
  const endSession = useEndSession();
  const [open, setOpen] = useState(false);
  const menuId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const firstItemRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    firstItemRef.current?.focus();
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [open]);

  if (isPending) return null;

  if (!user) {
    return (
      <div className="flex items-center gap-2">
        <Button asChild variant="ghost" size="sm">
          <Link to="/login">{t('nav.login')}</Link>
        </Button>
        <Button asChild size="sm">
          <Link to="/register">{t('nav.register')}</Link>
        </Button>
      </div>
    );
  }

  const close = () => {
    setOpen(false);
    buttonRef.current?.focus();
  };

  return (
    <div
      ref={rootRef}
      className="relative"
      onKeyDown={event => {
        if (event.key === 'Escape' && open) {
          event.stopPropagation();
          close();
        }
      }}
    >
      <button
        ref={buttonRef}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        aria-label={t('layout.accountMenu', { email: user.email })}
        onClick={() => setOpen(value => !value)}
        className="inline-flex h-10 max-w-64 items-center gap-2 rounded-full border-2 border-ink-strong bg-card py-1 pr-2 pl-1 text-[13px] font-medium hover:bg-muted"
      >
        <span
          aria-hidden="true"
          // Drawn with CSS: a decorative letter, not text missing from the name.
          data-initial={user.email.charAt(0)}
          className="flex size-[30px] shrink-0 items-center justify-center rounded-full bg-primary font-display text-sm font-extrabold text-primary-foreground uppercase before:content-[attr(data-initial)]"
        />
        <span className="hidden truncate sm:inline">{user.email}</span>
        <ChevronDown
          aria-hidden="true"
          className={cn(
            'size-4 shrink-0 text-muted-foreground transition-transform',
            open && 'rotate-180',
          )}
        />
      </button>

      {open && (
        <div className="absolute top-full right-0 z-40 mt-2 w-64 rounded-lg border-2 border-ink-strong bg-card p-1.5 shadow-card">
          <p className="truncate px-2.5 py-2 text-xs text-muted-foreground">
            {t('auth.signedInAs', { email: user.email })}
          </p>
          <div
            id={menuId}
            role="menu"
            aria-label={t('layout.accountMenu', { email: user.email })}
          >
            <button
              ref={firstItemRef}
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                endSession();
              }}
              className="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-sm hover:bg-muted focus-visible:bg-muted"
            >
              <LogOut aria-hidden="true" className="size-4" />
              {t('nav.logout')}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
