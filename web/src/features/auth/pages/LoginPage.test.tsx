import { fireEvent, screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  mockPassword,
  mockUnverifiedEmail,
  mockUser,
} from '@/mocks/handlers/auth';
import { server } from '@/mocks/node';
import { i18n } from '@/shared/i18n';
import { expectNoA11yViolations } from '@/test/axe';
import { renderRoute, signIn } from '@/test/render';
import { googleStartUrl } from '../lib/googleOidc';
import { goTo } from '../lib/redirect';

vi.mock('../lib/redirect', () => ({ goTo: vi.fn() }));

async function logIn(
  user: ReturnType<typeof renderRoute>['user'],
  email: string,
  password: string,
) {
  await user.type(await screen.findByLabelText('Email'), email);
  await user.type(screen.getByLabelText('Password'), password);
  await user.click(screen.getByRole('button', { name: 'Log in' }));
}

describe('LoginPage', () => {
  beforeEach(() => {
    window.sessionStorage.clear();
    vi.mocked(goTo).mockClear();
  });

  it('sends a signed-out visitor to log in, then to the dashboard', async () => {
    const { user, container } = renderRoute('/');

    expect(
      await screen.findByRole('heading', { name: 'Log in' }),
    ).toBeInTheDocument();
    await expectNoA11yViolations(container);

    await logIn(user, mockUser.email, mockPassword);

    expect(
      await screen.findByRole('heading', { name: 'Your workflows' }),
    ).toBeInTheDocument();
    expect(
      await screen.findByRole('button', {
        name: `Account menu for ${mockUser.email}`,
      }),
    ).toBeInTheDocument();
  });

  it('validates the form before calling the server', async () => {
    const { user } = renderRoute('/login');

    await user.click(await screen.findByRole('button', { name: 'Log in' }));

    expect(
      await screen.findByText('Enter a valid email address'),
    ).toBeInTheDocument();
    expect(screen.getByText('This field is required')).toBeInTheDocument();
  });

  it('shows wrong credentials', async () => {
    const { user } = renderRoute('/login');

    await logIn(user, mockUser.email, 'wrong-password');

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Wrong email or password.',
    );
  });

  it('explains that the email must be confirmed first', async () => {
    const { user } = renderRoute('/login');

    await logIn(user, mockUnverifiedEmail, mockPassword);

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Confirm your email first',
    );
  });

  it('shows a generic error on HTTP 503 during email login instead of a Google message', async () => {
    server.use(
      http.post('*/auth/login', () =>
        HttpResponse.json({ error: 'service_unavailable' }, { status: 503 }),
      ),
    );
    const { user } = renderRoute('/login');

    await logIn(user, mockUser.email, mockPassword);

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Something went wrong. Try again.');
    expect(alert).not.toHaveTextContent('Google');
  });

  it('asks to wait when the server refuses too many attempts', async () => {
    server.use(
      http.post('*/auth/login', () =>
        HttpResponse.json(
          { error: 'too_many_attempts' },
          { status: 429, headers: { 'Retry-After': '900' } },
        ),
      ),
    );
    const { user } = renderRoute('/login');

    await logIn(user, mockUser.email, mockPassword);

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Too many attempts. Try again later, it can take up to an hour.',
    );
  });

  it('returns to the requested page after logging in', async () => {
    const { user } = renderRoute('/login?next=%2Fdoes-not-exist');

    await logIn(user, mockUser.email, mockPassword);

    expect(
      await screen.findByRole('heading', { name: 'Page not found' }),
    ).toBeInTheDocument();
  });

  it('sends a logged-in user away from the login page', async () => {
    signIn();
    renderRoute('/login');

    expect(
      await screen.findByRole('heading', { name: 'Your workflows' }),
    ).toBeInTheDocument();
  });

  it('navigates to GET /auth/google/start when clicking Sign in with Google', async () => {
    const { user, container } = renderRoute('/login?next=%2Fservices');

    const button = await screen.findByRole('button', {
      name: 'Sign in with Google',
    });
    expect(button).not.toHaveAttribute('aria-disabled');
    await expectNoA11yViolations(container);

    await user.click(button);

    expect(goTo).toHaveBeenCalledWith(googleStartUrl());
    expect(window.sessionStorage.getItem('area.auth.next')).toBe('/services');
  });

  it('re-enables both login buttons when restored from bfcache on pageshow', async () => {
    const { user } = renderRoute('/login');

    const googleButton = await screen.findByRole('button', {
      name: 'Sign in with Google',
    });
    const localButton = screen.getByRole('button', { name: 'Log in' });

    await user.click(googleButton);

    expect(googleButton).toHaveAttribute('aria-disabled', 'true');
    expect(localButton).toHaveAttribute('aria-disabled', 'true');

    fireEvent(window, new Event('pageshow'));

    expect(
      await screen.findByRole('button', { name: 'Sign in with Google' }),
    ).not.toHaveAttribute('aria-disabled');
    expect(screen.getByRole('button', { name: 'Log in' })).not.toHaveAttribute(
      'aria-disabled',
    );
  });

  it.each([
    ['access_denied', 'Google sign-in was cancelled.'],
    ['unverified_email', 'This Google account cannot be linked automatically'],
    ['invalid_state', 'The Google sign-in link expired'],
    ['not_configured', 'Google sign-in is not available'],
    ['oidc_failed', 'Could not sign in with Google.'],
    ['something_unexpected', 'Could not sign in with Google.'],
  ])(
    'shows a translated message for callback error %s without raw codes',
    async (code, expectedMessage) => {
      const { container } = renderRoute(`/login?error=${code}`);

      const alert = await screen.findByRole('alert');
      expect(alert).toHaveTextContent(expectedMessage);
      expect(alert).not.toHaveTextContent(code);
      await expectNoA11yViolations(container);
    },
  );

  it('translates the Google button and callback errors to Spanish', async () => {
    await i18n.changeLanguage('es');
    const { container } = renderRoute('/login?error=access_denied');

    expect(
      await screen.findByRole('button', { name: 'Iniciar sesión con Google' }),
    ).toBeInTheDocument();
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Se canceló el inicio de sesión con Google.',
    );
    await expectNoA11yViolations(container);
  });
});
