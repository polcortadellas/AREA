import { useEffect, useRef, type ReactNode } from 'react';

import { usePageTitle } from '@/shared/a11y/usePageTitle';

export function AuthCard({
  title,
  focusTitle = false,
  children,
}: {
  title: string;
  /** Moves the focus to the title, when the card replaces the one in use. */
  focusTitle?: boolean;
  children: ReactNode;
}) {
  const titleRef = useRef<HTMLHeadingElement>(null);
  usePageTitle(title);

  useEffect(() => {
    if (focusTitle) titleRef.current?.focus();
  }, [focusTitle]);

  return (
    <section className="mx-auto w-full max-w-sm space-y-6 py-8">
      <h1
        ref={titleRef}
        tabIndex={-1}
        className="text-2xl font-semibold outline-none"
      >
        {title}
      </h1>
      {children}
    </section>
  );
}

export function FormAlert({ children }: { children?: ReactNode }) {
  if (!children) return null;
  return (
    <p role="alert" className="text-destructive text-sm">
      {children}
    </p>
  );
}
