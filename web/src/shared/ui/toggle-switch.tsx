import { Check, Loader2 } from 'lucide-react';

import { cn } from '@/shared/lib/utils';

interface ToggleSwitchProps extends Omit<
  React.ComponentProps<'button'>,
  'onChange' | 'onClick' | 'type' | 'role'
> {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  /** Accessible name. Leave out when a <label> points at `id`. */
  label?: string;
  /** Locked with a spinner while the change is being saved. */
  pending?: boolean;
  size?: 'md' | 'sm';
}

export function ToggleSwitch({
  checked,
  onCheckedChange,
  label,
  pending = false,
  disabled = false,
  size = 'md',
  className,
  ...props
}: ToggleSwitchProps) {
  const small = size === 'sm';

  return (
    <button
      {...props}
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      aria-busy={pending || undefined}
      // aria-disabled, not disabled: a pending switch must keep the focus.
      aria-disabled={pending || undefined}
      disabled={disabled}
      onClick={() => {
        if (!pending) onCheckedChange(!checked);
      }}
      className={cn(
        'relative inline-flex shrink-0 cursor-pointer items-center rounded-full border-2 transition-colors disabled:cursor-not-allowed disabled:opacity-45',
        small ? 'h-7 w-11' : 'h-8 w-13',
        checked ? 'border-primary-edge bg-primary' : 'border-input bg-card',
        pending && 'cursor-progress',
        className,
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          'pointer-events-none flex translate-x-0.5 items-center justify-center rounded-full transition-transform duration-[120ms] ease-[ease]',
          small ? 'size-5' : 'size-6',
          checked ? 'bg-primary-foreground text-primary' : 'bg-input text-card',
          checked && (small ? 'translate-x-[18px]' : 'translate-x-[22px]'),
        )}
      >
        {pending ? (
          <Loader2 className="size-3.5 animate-spin" />
        ) : (
          checked && <Check className="size-3.5" strokeWidth={3} />
        )}
      </span>
    </button>
  );
}
