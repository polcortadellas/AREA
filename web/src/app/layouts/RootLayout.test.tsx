import { screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';

import { expectNoA11yViolations } from '@/test/axe';
import { renderRoute, signIn } from '@/test/render';

describe('RootLayout', () => {
  beforeEach(signIn);

  it('renders the dashboard inside the layout', async () => {
    renderRoute('/');

    expect(
      await screen.findByRole('heading', { name: 'Your workflows' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('navigation', { name: 'Main' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: 'Skip to main content' }),
    ).toHaveAttribute('href', '#main');
  });

  it('switches to Spanish without a reload and updates <html lang>', async () => {
    const { user } = renderRoute('/');
    await screen.findByRole('heading', { name: 'Your workflows' });

    await user.selectOptions(screen.getByLabelText('Language'), 'es');

    expect(
      await screen.findByRole('heading', { name: 'Tus flujos de trabajo' }),
    ).toBeInTheDocument();
    expect(document.documentElement.lang).toBe('es');
    expect(window.localStorage.getItem('area.lang')).toBe('es');
  });

  it('links to the Android APK served by the web client', async () => {
    const { user } = renderRoute('/');
    await screen.findByRole('heading', { name: 'Your workflows' });

    const link = screen.getByRole('link', {
      name: 'Download the Android app (APK)',
    });
    expect(link).toHaveAttribute('href', '/AREA.apk');
    expect(link).toHaveAttribute('download');

    await user.selectOptions(screen.getByLabelText('Language'), 'es');

    expect(
      await screen.findByRole('link', {
        name: 'Descargar la app de Android (APK)',
      }),
    ).toHaveAttribute('href', '/AREA.apk');
  });

  it('toggles the dark theme and remembers it', async () => {
    const { user } = renderRoute('/');
    await screen.findByRole('heading', { name: 'Your workflows' });

    await user.click(
      screen.getByRole('button', { name: 'Switch to dark theme' }),
    );
    expect(document.documentElement).toHaveClass('dark');
    expect(window.localStorage.getItem('area.theme')).toBe('dark');

    await user.click(
      screen.getByRole('button', { name: 'Switch to light theme' }),
    );
    expect(document.documentElement).not.toHaveClass('dark');
  });

  it('marks the current page in the nav and closes the account menu on Esc', async () => {
    const { user } = renderRoute('/');
    await screen.findByRole('heading', { name: 'Your workflows' });

    expect(screen.getByRole('link', { name: 'Workflows' })).toHaveAttribute(
      'aria-current',
      'page',
    );

    const account = screen.getByRole('button', { name: /^Account menu for / });
    await user.click(account);
    expect(account).toHaveAttribute('aria-expanded', 'true');
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(account).toHaveFocus();
  });

  it('keeps the same content width when changing tabs', async () => {
    const { user } = renderRoute('/');
    const width = (await screen.findByRole('main')).className;

    for (const name of ['Services', 'Failed runs']) {
      await user.click(await screen.findByRole('link', { name }));
      await waitFor(() =>
        expect(screen.getByRole('link', { name })).toHaveAttribute(
          'aria-current',
          'page',
        ),
      );
      expect(screen.getByRole('main').className).toBe(width);
    }
  });

  it('has no accessibility violations', async () => {
    const { container } = renderRoute('/');
    await screen.findByRole('heading', { name: 'Your workflows' });

    await expectNoA11yViolations(container);
  });
});
