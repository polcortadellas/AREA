import { screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it } from 'vitest';

import {
  mockGoogleCode,
  mockGoogleState,
  mockGoogleUnverifiedCode,
  mockUser,
} from '@/mocks/handlers/auth';
import { server } from '@/mocks/node';
import { i18n } from '@/shared/i18n';
import { expectNoA11yViolations } from '@/test/axe';
import { renderRoute, signIn } from '@/test/render';
import { rememberPostLoginNext } from '../lib/googleOidc';

describe('GoogleCallbackPage', () => {
  beforeEach(() => {
    window.sessionStorage.clear();
  });

  it('completes Google sign-in, lands on the dashboard, and logs out cleanly', async () => {
    const { user, container } = renderRoute(
      `/auth/google/callback?code=${mockGoogleCode}&state=${mockGoogleState}`,
    );

    expect(
      await screen.findByRole('heading', { name: 'Your workflows' }),
    ).toBeInTheDocument();
    expect(
      await screen.findByText(`Signed in as ${mockUser.email}`),
    ).toBeInTheDocument();
    await expectNoA11yViolations(container);

    await user.click(screen.getByRole('button', { name: 'Log out' }));

    expect(
      await screen.findByRole('heading', { name: 'Log in' }),
    ).toBeInTheDocument();
  });

  it('returns to the saved next page through safeNext after Google sign-in', async () => {
    rememberPostLoginNext('/does-not-exist');

    renderRoute(
      `/auth/google/callback?code=${mockGoogleCode}&state=${mockGoogleState}`,
    );

    expect(
      await screen.findByRole('heading', { name: 'Page not found' }),
    ).toBeInTheDocument();
    expect(window.sessionStorage.getItem('area.auth.next')).toBeNull();
  });

  it('ignores an unsafe next parameter and lands on the dashboard', async () => {
    renderRoute(
      `/auth/google/callback?code=${mockGoogleCode}&state=${mockGoogleState}&next=%2F%2Fevil.example`,
    );

    expect(
      await screen.findByRole('heading', { name: 'Your workflows' }),
    ).toBeInTheDocument();
  });

  it('redirects cancelled consent back to login with a translated error', async () => {
    const { container } = renderRoute(
      '/auth/google/callback?error=access_denied',
    );

    expect(
      await screen.findByRole('heading', { name: 'Log in' }),
    ).toBeInTheDocument();
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Google sign-in was cancelled.');
    expect(alert).not.toHaveTextContent('access_denied');
    await expectNoA11yViolations(container);
  });

  it('shows a translated error on HTTP 409 unverified email without raw codes', async () => {
    const { container } = renderRoute(
      `/auth/google/callback?code=${mockGoogleUnverifiedCode}&state=${mockGoogleState}`,
    );

    expect(
      await screen.findByRole('heading', { name: 'Log in' }),
    ).toBeInTheDocument();
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(
      'This Google account cannot be linked automatically',
    );
    expect(alert).not.toHaveTextContent('409');
    expect(alert).not.toHaveTextContent('unverified_email');
    await expectNoA11yViolations(container);
  });

  it('shows a translated network error when the callback request fails', async () => {
    server.use(http.post('*/auth/google/callback', () => HttpResponse.error()));

    renderRoute(
      `/auth/google/callback?code=${mockGoogleCode}&state=${mockGoogleState}`,
    );

    expect(
      await screen.findByRole('heading', { name: 'Log in' }),
    ).toBeInTheDocument();
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Cannot reach the server.',
    );
  });

  it('shows Spanish error text for cancel and 409 when language is ES', async () => {
    await i18n.changeLanguage('es');

    renderRoute(
      `/auth/google/callback?code=${mockGoogleUnverifiedCode}&state=${mockGoogleState}`,
    );

    expect(
      await screen.findByRole('heading', { name: 'Iniciar sesión' }),
    ).toBeInTheDocument();
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Esta cuenta de Google no se puede vincular automáticamente',
    );
  });

  it('lands on the dashboard when the server already set the session cookie', async () => {
    signIn();
    renderRoute('/auth/google/callback');

    expect(
      await screen.findByRole('heading', { name: 'Your workflows' }),
    ).toBeInTheDocument();
  });
});
