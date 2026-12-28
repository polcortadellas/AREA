/**
 * Moves the focus to the start of the page content. For when the element that
 * had it goes away and nothing next to it can take over.
 */
export function focusMain() {
  document.getElementById('main')?.focus({ preventScroll: true });
}

/**
 * Moves the focus to the title of a page that has just opened. A page that is
 * still loading may have none: then to the content, named by usePageTitle.
 */
export function focusPageTitle() {
  const heading = document.querySelector<HTMLElement>('#main h1');
  if (!heading) return focusMain();
  heading.tabIndex = -1;
  heading.focus({ preventScroll: true });
}
