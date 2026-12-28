import { useEffect, useRef } from 'react';
import { useLocation, useNavigationType } from 'react-router';

import { focusPageTitle } from './focusMain';

/** URLs that show the same page share a key: choosing a run is not a new page. */
function pageKey(pathname: string) {
  return pathname
    .replace(/^(\/workflows\/[^/]+\/runs|\/runs\/dead)\/.*$/, '$1')
    .replace(/^\/workflows\/(new|[^/]+\/edit)$/, '/workflows/builder');
}

/**
 * The browser says nothing when a single-page app changes page, and the link
 * that was used may be gone. After each change this moves the focus to the
 * page's title, which a screen reader then says. A live region would compete
 * with the page's own "Loading…".
 */
export function RouteFocus() {
  const key = pageKey(useLocation().pathname);
  const navigationType = useNavigationType();
  const previous = useRef(key);

  useEffect(() => {
    if (previous.current === key) return;
    previous.current = key;
    // Going back keeps the browser's own scroll position.
    if (navigationType !== 'POP') document.documentElement.scrollTop = 0;
    focusPageTitle();
  }, [key, navigationType]);

  return null;
}
