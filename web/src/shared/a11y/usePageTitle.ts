import { useEffect } from 'react';

/** Names the browser tab (WCAG 2.4.2) and the content area after the page. */
export function usePageTitle(title: string) {
  useEffect(() => {
    document.title = `${title} · AREA`;
    document.getElementById('main')?.setAttribute('aria-label', title);
  }, [title]);
}
