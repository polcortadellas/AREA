import { cn } from '@/shared/lib/utils';

/** The AREA mark: a trigger dot, an arrow and a reaction square. */
export function BrandMark({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 32 32"
      aria-hidden="true"
      focusable="false"
      className={cn('size-8 shrink-0', className)}
    >
      <rect width="32" height="32" rx="8" className="fill-primary" />
      <circle cx="9" cy="16" r="3.5" className="fill-primary-foreground" />
      <path
        d="M14.5 12.5 18 16l-3.5 3.5"
        fill="none"
        strokeWidth="2.25"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="stroke-primary-foreground"
      />
      <rect
        x="19.5"
        y="12.5"
        width="7"
        height="7"
        rx="1.5"
        className="fill-primary-foreground"
      />
    </svg>
  );
}

/** Mark plus wordmark, used in the header. */
export function BrandLogo({ className }: { className?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-2.5', className)}>
      <BrandMark />
      <span className="text-[17px] font-semibold tracking-[0.06em]">AREA</span>
    </span>
  );
}
