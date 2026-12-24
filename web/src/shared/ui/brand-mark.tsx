import { useTranslation } from 'react-i18next';
import { cn } from '@/shared/lib/utils';

/**
 * The AREA mark: a black tile with a lime trigger dot, a white chevron and a
 * blue reaction square tilted 14°. The same in both themes.
 */
export function BrandMark({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 32 32"
      aria-hidden="true"
      focusable="false"
      className={cn('size-8 shrink-0', className)}
    >
      <rect
        x="0.75"
        y="0.75"
        width="30.5"
        height="30.5"
        rx="8"
        strokeWidth="1.5"
        className="fill-m-ink stroke-m-ink dark:stroke-ink"
      />
      <circle cx="9" cy="16" r="4" className="fill-m-lime" />
      <path
        d="M14.6 12.6 18 16l-3.4 3.4"
        fill="none"
        strokeWidth="2.25"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="stroke-m-paper"
      />
      <rect
        x="19.5"
        y="12.5"
        width="7"
        height="7"
        rx="1"
        transform="rotate(14 23 16)"
        className="fill-m-blue"
      />
    </svg>
  );
}

/** Mark plus wordmark, used in the header. */
export function BrandLogo({ className }: { className?: string }) {
  const { t } = useTranslation();
  return (
    <span className={cn('inline-flex items-center gap-2.5', className)}>
      <BrandMark className="size-[30px]" />
      <span className="font-display text-xl leading-none font-extrabold">
        {t('appName')}
      </span>
    </span>
  );
}
