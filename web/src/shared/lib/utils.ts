import { clsx, type ClassValue } from 'clsx';
import { extendTailwindMerge } from 'tailwind-merge';

// Teach tailwind-merge the theme's own names, so `shadow-card shadow-success`
// keeps both (size + colour) and `text-sm text-status-foreground` keeps both.
const twMerge = extendTailwindMerge({
  extend: {
    theme: {
      shadow: ['press', 'card', 'hero'],
      color: [
        'ink',
        'ink-strong',
        'link',
        'link-soft',
        'status-foreground',
        'success',
        'warning',
        'info',
        'skipped',
        'branch-true',
        'branch-false',
        'primary-hover',
        'primary-soft',
        'primary-edge',
        'primary-ink',
        'squiggle',
        'm-lime',
        'm-blue',
        'm-pink',
        'm-yellow',
        'm-orange',
        'm-violet',
        'm-grey',
        'm-ink',
        'm-paper',
      ],
      font: ['display'],
    },
  },
});

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
