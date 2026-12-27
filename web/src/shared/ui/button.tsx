import * as React from 'react';
import { Slot } from '@radix-ui/react-slot';
import { cva, type VariantProps } from 'class-variance-authority';

import { cn } from '@/shared/lib/utils';

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md border-2 text-sm font-medium aria-disabled:cursor-not-allowed aria-disabled:opacity-50 [&_svg]:pointer-events-none [&_svg:not([class*='size-'])]:size-4 shrink-0 [&_svg]:shrink-0 aria-invalid:border-destructive",
  {
    variants: {
      variant: {
        // Lime is a fill only, always with primary-foreground on it.
        default:
          'border-primary-edge bg-primary font-semibold text-primary-foreground shadow-press hover:bg-primary-hover',
        destructive:
          'border-destructive bg-destructive font-semibold text-status-foreground shadow-press hover:brightness-110',
        outline:
          'border-ink-strong bg-card text-foreground hover:bg-accent hover:text-accent-foreground',
        'outline-destructive':
          'border-destructive bg-card text-destructive hover:bg-accent',
        secondary:
          'border-secondary bg-secondary text-secondary-foreground hover:border-input',
        ghost:
          'border-transparent text-foreground hover:bg-accent hover:text-accent-foreground',
        link: 'h-auto border-transparent px-0 text-link underline underline-offset-3 hover:text-foreground has-[>svg]:px-0',
      },
      size: {
        default: 'min-h-10 px-4 py-1 has-[>svg]:px-3',
        sm: 'min-h-8 gap-1.5 px-3 text-[13px] has-[>svg]:px-2.5',
        lg: 'min-h-12 px-5 text-[15px] has-[>svg]:px-4',
        icon: 'size-10 text-muted-foreground hover:text-foreground',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  },
);

/**
 * `disabled` becomes aria-disabled and clicks are ignored. A native disabled
 * button loses the keyboard focus, which would send a keyboard or screen
 * reader user back to the top of the page each time a button waits for the API.
 */
function Button({
  className,
  variant,
  size,
  asChild = false,
  disabled = false,
  onClick,
  ...props
}: React.ComponentProps<'button'> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean;
  }) {
  const Comp = asChild ? Slot : 'button';

  return (
    <Comp
      data-slot="button"
      className={cn(buttonVariants({ variant, size, className }))}
      aria-disabled={disabled || undefined}
      onClick={
        disabled
          ? (event: React.MouseEvent<HTMLButtonElement>) =>
              // Also stops a submit button from sending its form again.
              event.preventDefault()
          : onClick
      }
      {...props}
    />
  );
}

export { Button, buttonVariants };
