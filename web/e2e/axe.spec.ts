import { expect, test } from '@playwright/test';

import { axeViolations } from './axe';
import { openScene, scenes } from './scenes';

for (const theme of ['light', 'dark']) {
  test.describe(`axe, ${theme} theme`, () => {
    for (const scene of scenes) {
      test(scene.name, async ({ page }) => {
        await openScene(page, scene, { theme });
        expect(await axeViolations(page)).toEqual([]);
      });
    }
  });
}

test('the check fails on low contrast and on a missing name', async ({
  page,
}) => {
  await openScene(page, scenes[0]);
  await page.evaluate(() => {
    document.querySelector('main')!.innerHTML =
      '<p style="color:#aaa;background:#fff">Faint</p><button></button>';
  });

  const violations = (await axeViolations(page)).join('\n');
  expect(violations).toContain('color-contrast');
  expect(violations).toContain('button-name');
});
