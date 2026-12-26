import type { Page } from '@playwright/test';
import axe from 'axe-core';

import { WCAG_TAGS } from '../src/shared/a11y/wcagTags';

/** WCAG A/AA violations on the page, one line each. Any impact counts. */
export async function axeViolations(page: Page) {
  // Entrance animations fade the text, which axe would read as low contrast.
  await page.evaluate(() =>
    Promise.all(document.getAnimations().map(a => a.finished.catch(() => {}))),
  );
  await page.addScriptTag({ content: axe.source });
  return page.evaluate(async tags => {
    const { axe: runner } = window as unknown as {
      axe: typeof import('axe-core');
    };
    const { violations } = await runner.run(document, {
      runOnly: { type: 'tag', values: tags },
    });
    return violations.flatMap(v =>
      v.nodes.map(
        node =>
          `${v.impact} ${v.id}: ${node.target.join(' ')} (${node.any[0]?.message ?? v.help})`,
      ),
    );
  }, WCAG_TAGS);
}
