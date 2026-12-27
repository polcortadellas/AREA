import axe from 'axe-core';
import { expect } from 'vitest';

import { WCAG_TAGS } from '@/shared/a11y/wcagTags';

/**
 * Fails the test if axe-core finds WCAG A/AA violations in `container`.
 * color-contrast is skipped: jsdom does not compute styles. e2e/ checks it in a browser.
 */
export async function expectNoA11yViolations(container: Element) {
  const { violations } = await axe.run(container, {
    runOnly: { type: 'tag', values: WCAG_TAGS },
    rules: { 'color-contrast': { enabled: false } },
  });
  const summary = violations.map(
    v =>
      `${v.id}: ${v.help} (${v.nodes.map(n => n.target.join(' ')).join(', ')})`,
  );
  expect(summary).toEqual([]);
}
