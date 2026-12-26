import type { Page } from '@playwright/test';

export const WORKFLOW_ID = '11111111-1111-4111-8111-111111111111';
const DEAD_RUN_ID = 'aaaa3333-3333-4333-8333-333333333333';
const PAUSED_WORKFLOW_ID = '22222222-2222-4222-8222-222222222222';

export type Scene = {
  name: string;
  path: string;
  guest?: boolean;
  /** Brings the page to the state to check; also waits for its content. */
  arrange: (page: Page) => Promise<void>;
};

const heading = (page: Page, name: string | RegExp) =>
  page.getByRole('heading', { name, level: 1 }).waitFor();

/** Every web page, plus the states that show other components. */
export const scenes: Scene[] = [
  {
    name: 'log in',
    path: '/login',
    guest: true,
    arrange: page => heading(page, 'Log in'),
  },
  {
    name: 'log in with errors',
    path: '/login',
    guest: true,
    arrange: async page => {
      await page.getByRole('button', { name: 'Log in' }).click();
      await page.getByRole('alert').first().waitFor();
    },
  },
  {
    name: 'log in rejected',
    path: '/login',
    guest: true,
    arrange: async page => {
      await page.getByLabel('Email').fill('a@example.com');
      await page.getByLabel('Password').fill('wrong-password');
      await page.getByRole('button', { name: 'Log in' }).click();
      await page.getByText('Wrong email or password.').waitFor();
    },
  },
  {
    name: 'sign up',
    path: '/register',
    guest: true,
    arrange: page => heading(page, /./),
  },
  {
    name: 'sign up done',
    path: '/register',
    guest: true,
    arrange: async page => {
      await page.getByLabel('Email').fill('a@example.com');
      await page.getByLabel('Password', { exact: true }).fill('long-password');
      await page.getByLabel('Confirm password').fill('long-password');
      await page.locator('form button[type=submit]').click();
      await heading(page, 'Check your email');
    },
  },
  {
    name: 'confirm email',
    path: '/verify-email?token=abc',
    guest: true,
    arrange: page => heading(page, /./),
  },
  {
    name: 'confirm email without a token',
    path: '/verify-email',
    guest: true,
    arrange: page => page.getByRole('alert').waitFor(),
  },
  {
    name: 'dashboard',
    path: '/',
    arrange: page =>
      page.getByRole('switch').first().waitFor({ state: 'visible' }),
  },
  {
    name: 'dashboard, deleting a workflow',
    path: '/',
    arrange: async page => {
      await page.getByRole('button', { name: 'Delete' }).first().click();
      await page.getByRole('alertdialog').waitFor();
    },
  },
  {
    name: 'dashboard after pausing, account menu open',
    path: '/',
    arrange: async page => {
      await page.getByRole('switch').first().click();
      await page.getByRole('button', { name: 'Dismiss' }).waitFor();
      await page.getByRole('button', { name: /^Account menu/ }).click();
      await page.getByRole('menuitem').waitFor();
    },
  },
  {
    name: 'dashboard without results',
    path: '/',
    arrange: async page => {
      await page.getByRole('searchbox').fill('nothing matches this');
      await page.getByRole('heading', { level: 2 }).waitFor();
    },
  },
  {
    name: 'services',
    path: '/services',
    arrange: page => page.getByRole('heading', { level: 2 }).first().waitFor(),
  },
  {
    name: 'new workflow',
    path: '/workflows/new',
    arrange: page => page.getByLabel('Workflow name').waitFor(),
  },
  {
    name: 'new workflow rejected',
    path: '/workflows/new',
    arrange: async page => {
      await page.getByLabel('Workflow name').fill('Demo');
      await page.getByRole('button', { name: 'Save workflow' }).click();
      await page.getByRole('alert').first().waitFor();
    },
  },
  {
    name: 'edit workflow, all steps open',
    path: `/workflows/${WORKFLOW_ID}/edit`,
    arrange: async page => {
      await page.getByTestId('branch-true').waitFor();
      const closed = page.locator('main section button[aria-expanded=false]');
      while (await closed.filter({ hasNotText: /./ }).first().isVisible()) {
        await closed.filter({ hasNotText: /./ }).first().click();
      }
    },
  },
  {
    name: 'edit workflow, inserting a variable',
    path: `/workflows/${WORKFLOW_ID}/edit`,
    arrange: async page => {
      await page
        .getByTestId('step-is_bug')
        .locator('button[aria-expanded]')
        .first()
        .click();
      await page
        .getByRole('button', { name: /^Insert variable/ })
        .first()
        .click();
      await page.getByRole('listbox').waitFor();
    },
  },
  {
    name: 'history of a workflow',
    path: `/workflows/${WORKFLOW_ID}/runs`,
    arrange: page => page.getByText('Trigger payload').waitFor(),
  },
  {
    name: 'history of a paused workflow',
    path: `/workflows/${PAUSED_WORKFLOW_ID}/runs`,
    arrange: page => page.getByText('Trigger payload').waitFor(),
  },
  {
    name: 'dead run in the history',
    path: `/workflows/${WORKFLOW_ID}/runs/${DEAD_RUN_ID}`,
    arrange: page => page.getByText('Trigger payload').waitFor(),
  },
  {
    name: 'failed runs',
    path: '/runs/dead',
    arrange: page => page.getByText('Trigger payload').waitFor(),
  },
  {
    name: 'failed run replayed',
    path: '/runs/dead',
    arrange: async page => {
      await page.getByRole('button', { name: 'Replay' }).click();
      await page
        .getByText(/succeeded/i)
        .first()
        .waitFor();
    },
  },
  {
    name: 'page not found',
    path: '/does-not-exist',
    arrange: page => heading(page, /./),
  },
];

export async function openScene(
  page: Page,
  scene: Scene,
  { theme = 'light', lang = 'en' }: { theme?: string; lang?: string } = {},
) {
  await page.addInitScript(
    ([signedIn, themeValue, langValue]) => {
      if (signedIn) window.sessionStorage.setItem('area.mock.session', '1');
      window.localStorage.setItem('area.theme', themeValue as string);
      window.localStorage.setItem('area.lang', langValue as string);
    },
    [!scene.guest, theme, lang] as const,
  );
  await page.goto(scene.path);
  await scene.arrange(page);
}
