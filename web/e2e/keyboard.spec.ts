import { expect, test, type Locator, type Page } from '@playwright/test';

import { openScene, scenes, WORKFLOW_ID } from './scenes';

const button = (page: Page, name: string | RegExp) =>
  page.getByRole('button', { name }).first();
const main = (page: Page) => page.locator('#main');

/** Presses Tab until `target` has the focus. Each stop must show its focus. */
async function tabTo(page: Page, target: Locator, key = 'Tab') {
  await target.waitFor();
  for (let presses = 0; presses < 80; presses += 1) {
    if (await target.evaluate(el => el === document.activeElement)) return;
    await page.keyboard.press(key);
    const stop = await page.evaluate(() => {
      const element = document.activeElement as HTMLElement;
      const { outlineStyle, outlineWidth } = getComputedStyle(element);
      return {
        html: element.outerHTML.slice(0, 120),
        onPage:
          element.closest('#root') !== null &&
          // The query devtools exist only in `npm run dev`.
          !element.closest('.tsqd-parent-container'),
        visible: outlineStyle !== 'none' && parseFloat(outlineWidth) >= 2,
      };
    });
    if (stop.onPage) expect(stop.visible, stop.html).toBe(true);
  }
  throw new Error(`${String(target)} cannot be reached with ${key}`);
}

async function press(page: Page, target: Locator, key = 'Enter') {
  await tabTo(page, target);
  await page.keyboard.press(key);
}

async function type(page: Page, label: string, text: string) {
  await tabTo(page, page.getByLabel(label, { exact: true }));
  await page.keyboard.type(text);
}

test('sign up, log in, link, build, view history and replay by keyboard', async ({
  page,
}) => {
  test.slow();
  await page.goto('/register');

  await type(page, 'Email', 'ada@example.com');
  await type(page, 'Password', 'correct-horse');
  await type(page, 'Confirm password', 'correct-horse');
  await page.keyboard.press('Enter');
  await expect(
    page.getByRole('heading', { name: 'Check your email' }),
  ).toBeFocused();

  await press(page, main(page).getByRole('link', { name: 'Log in' }));
  await expect(page).toHaveTitle('Log in · AREA');
  await expect(page.getByRole('heading', { name: 'Log in' })).toBeFocused();
  await type(page, 'Email', 'ada@example.com');
  await type(page, 'Password', 'correct-horse');
  await page.keyboard.press('Enter');
  await expect(page).toHaveTitle('Your workflows · AREA');
  await expect(
    page.getByRole('heading', { name: 'Your workflows' }),
  ).toBeFocused();

  // The navigation is above the content: go back to it with Shift+Tab.
  const nav = page.getByRole('navigation', { name: 'Main' });
  await tabTo(page, nav.getByRole('link', { name: 'Services' }), 'Shift+Tab');
  await page.keyboard.press('Enter');
  await expect(page).toHaveTitle('Linked services · AREA');
  await press(page, button(page, 'Link GitHub'));
  await expect(
    page.getByRole('status').filter({ hasText: 'GitHub' }),
  ).toBeFocused();

  await tabTo(page, nav.getByRole('link', { name: 'Workflows' }), 'Shift+Tab');
  await page.keyboard.press('Enter');
  await press(page, page.getByRole('link', { name: 'Create workflow' }));
  await expect(page).toHaveTitle('Create workflow · AREA');
  await type(page, 'Workflow name', 'By keyboard');
  const message = page.getByRole('textbox', { name: 'Message' });
  await tabTo(page, message);
  await page.keyboard.type('Count: ');
  await press(page, button(page, 'Insert variable into Message'));
  await page.keyboard.press('Enter');
  await expect(message).toHaveValue('Count: {{ trigger.count }}');
  await tabTo(page, button(page, 'Save workflow'), 'Shift+Tab');
  await page.keyboard.press('Enter');
  await expect(page).toHaveTitle('Edit workflow · AREA');
  await expect(button(page, 'Save workflow')).toBeFocused();
  await expect(button(page, 'Save workflow')).toHaveAccessibleDescription(
    'Saved',
  );

  await tabTo(
    page,
    page.getByRole('link', { name: 'Back' }).first(),
    'Shift+Tab',
  );
  await page.keyboard.press('Enter');
  await expect(page).toHaveTitle('History of By keyboard · AREA');
  await press(page, button(page, 'Run now'));
  await expect(page.getByText('Trigger payload')).toBeVisible();

  await tabTo(
    page,
    nav.getByRole('link', { name: 'Failed runs' }),
    'Shift+Tab',
  );
  await page.keyboard.press('Enter');
  await press(page, button(page, 'Replay'));
  await expect(
    page.getByText('Replay succeeded: the run finished.'),
  ).toBeVisible();
  await expect(button(page, 'Replay')).toBeFocused();
});

test.describe('keeps the focus', () => {
  const open = (page: Page, name: string) =>
    openScene(
      page,
      scenes.find(scene => scene.name === name)!,
    );

  test('on the button after a rejected log in', async ({ page }) => {
    await open(page, 'log in rejected');
    await button(page, 'Log in').focus();
    await page.keyboard.press('Enter');
    await expect(button(page, 'Log in')).not.toHaveAttribute('aria-disabled');
    await expect(button(page, 'Log in')).toBeFocused();
  });

  test('on the button after a refresh', async ({ page }) => {
    await open(page, 'dashboard');
    await button(page, 'Refresh').focus();
    await page.keyboard.press('Enter');
    await expect(button(page, 'Refresh')).not.toHaveAttribute('aria-disabled');
    await expect(button(page, 'Refresh')).toBeFocused();
  });

  test('when a workflow is deleted, or not', async ({ page }) => {
    await open(page, 'dashboard, deleting a workflow');
    await expect(button(page, 'Cancel')).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(button(page, 'Delete')).toBeFocused();
    await page.keyboard.press('Enter');
    await press(page, page.getByRole('alertdialog').getByRole('button').last());
    await expect(
      page.getByRole('status').filter({ hasText: /deleted/i }),
    ).toBeVisible();
    await expect(main(page)).toBeFocused();
  });

  test('when builder steps are added, moved and removed', async ({ page }) => {
    await open(page, 'new workflow');
    const toggle = (id: string) =>
      page.getByTestId(`step-${id}`).locator('button[aria-expanded]').first();

    await button(page, 'Save workflow').focus();
    await page.keyboard.press('Enter');
    await expect(page.getByLabel('Workflow name')).toBeFocused();

    await press(page, button(page, 'Add reaction'));
    await expect(toggle('reaction_2')).toBeFocused();
    await press(page, button(page, 'Move up Reaction 2'));
    await expect(button(page, 'Move up Reaction 1')).toBeFocused();
    await press(page, button(page, 'Remove reaction Reaction 1'));
    await expect(toggle('start')).toBeFocused();
    await press(page, button(page, /^Add condition/));
    await expect(
      page
        .getByTestId('step-condition')
        .locator('button[aria-expanded]')
        .first(),
    ).toBeFocused();
  });

  test('on the page when a run is replayed from the history', async ({
    page,
  }) => {
    await open(page, 'dead run in the history');
    await press(page, button(page, /^Replay/));
    await expect(
      page.getByRole('status').filter({ hasText: /replay/i }),
    ).toBeVisible();
    await expect(main(page)).toBeFocused();
  });

  test('on the chosen run: it is the same page', async ({ page }) => {
    await open(page, 'history of a workflow');
    const run = page
      .locator(`a[href^="/workflows/${WORKFLOW_ID}/runs/"]`)
      .nth(1);
    await run.focus();
    await page.keyboard.press('Enter');
    await expect(run).toHaveAttribute('aria-current', 'page');
    await expect(run).toBeFocused();
  });
});

test('the skip link goes past the navigation', async ({ page }) => {
  await openScene(
    page,
    scenes.find(scene => scene.name === 'dashboard')!,
  );
  await page.keyboard.press('Tab');
  await expect(
    page.getByRole('link', { name: 'Skip to main content' }),
  ).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(main(page)).toBeFocused();
});
