import { expect, test, type Page } from '@playwright/test';

import { openScene, scenes } from './scenes';

/** Controls smaller than 24 × 24 px, except links inside a line of text. */
const smallTargets = (page: Page) =>
  page.evaluate(() =>
    Array.from(
      document.querySelectorAll<HTMLElement>(
        'button, input, select, textarea, a',
      ),
    )
      .filter(element => {
        const { width, height } = element.getBoundingClientRect();
        const inline = getComputedStyle(element).display === 'inline';
        const hidden = width <= 1 || height <= 1;
        return !hidden && !inline && (width < 24 || height < 24);
      })
      .map(element => element.outerHTML.slice(0, 120)),
  );

for (const scene of scenes) {
  test(`${scene.name}: fits 320 px and has targets of 24 px`, async ({
    page,
  }) => {
    await openScene(page, scene);
    expect(await smallTargets(page)).toEqual([]);

    // 1280 px at 400% zoom (WCAG 1.4.10).
    await page.setViewportSize({ width: 320, height: 256 });
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
      .toBeLessThanOrEqual(320);
  });
}

test('at 400% zoom no bar stays over the page', async ({ page }) => {
  const builder = scenes.find(s => s.name === 'edit workflow, all steps open')!;
  await openScene(page, builder);
  await page.setViewportSize({ width: 320, height: 256 });
  await page.evaluate(() => window.scrollTo(0, 1500));
  await expect(page.getByRole('banner')).not.toBeInViewport();
  await expect(page.getByLabel('Workflow name')).not.toBeInViewport();
});
