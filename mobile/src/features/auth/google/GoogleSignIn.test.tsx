import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { AppState, Linking } from 'react-native';

import App from '../../../App';
import { i18n } from '../../../i18n';
import CustomTabs from '../../../specs/NativeCustomTabs';
import { clearToken, readToken } from '../../../storage/tokenStorage';
import { jsonResponse } from '../../../testUtils';
import { GOOGLE_REDIRECT_URI } from './googleFlow';

const SERVER_URL = 'http://10.0.2.2:8080';
const CLIENT_ID = 'android-client.apps.googleusercontent.com';
const SERVER_NONCE = 'nonce-from-the-server';

function listenersOf(mock: unknown, type: string): Array<(arg: any) => void> {
  return (mock as jest.Mock).mock.calls
    .filter(([event]) => event === type)
    .map(([, handler]) => handler);
}

async function openGoogle(): Promise<URLSearchParams> {
  await fireEvent.press(
    await screen.findByRole('button', { name: 'Sign in with Google' }),
  );
  const [url] = (CustomTabs.open as jest.Mock).mock.calls[0];
  return new URLSearchParams(url.split('?')[1]);
}

async function redirect(query: string) {
  await act(async () => {
    for (const onUrl of listenersOf(Linking.addEventListener, 'url')) {
      onUrl({ url: `${GOOGLE_REDIRECT_URI}?${query}` });
    }
  });
}

beforeEach(async () => {
  jest.clearAllMocks();
  await AsyncStorage.clear();
  await AsyncStorage.setItem('area.serverUrl', SERVER_URL);
  await clearToken();
  await i18n.changeLanguage('en');
  globalThis.fetch = jest.fn(async (url: string) => {
    if (url === `${SERVER_URL}/auth/google/mobile`) {
      return jsonResponse(200, { client_id: CLIENT_ID, nonce: SERVER_NONCE });
    }
    return jsonResponse(404, { error: 'not_found' });
  }) as jest.Mock;
});

describe('Sign in with Google', () => {
  it('opens Google with PKCE and the server nonce, and signs in when the matching redirect comes back', async () => {
    await render(<App />);
    const sent = await openGoogle();
    expect(sent.get('client_id')).toBe(CLIENT_ID);
    expect(sent.get('code_challenge_method')).toBe('S256');
    expect(sent.get('nonce')).toBe(SERVER_NONCE);

    globalThis.fetch = jest.fn(async (url: string) => {
      if (url === 'https://oauth2.googleapis.com/token') {
        return jsonResponse(200, { id_token: 'google-id-token' });
      }
      if (url === `${SERVER_URL}/auth/google/mobile`) {
        return jsonResponse(200, {
          access_token: 'jwt-google',
          token_type: 'Bearer',
          expires_in: 3600,
        });
      }
      if (url.endsWith('/auth/me')) {
        return jsonResponse(200, { id: 'u1', email: 'alice@example.com' });
      }
      return jsonResponse(200, []);
    }) as jest.Mock;
    await redirect(`state=${sent.get('state')}&code=auth-code`);

    expect(await screen.findByText('Connected')).toBeOnTheScreen();
    await expect(readToken()).resolves.toBe('jwt-google');
    expect(globalThis.fetch).toHaveBeenCalledWith(
      `${SERVER_URL}/auth/google/mobile`,
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({
          id_token: 'google-id-token',
          nonce: SERVER_NONCE,
        }),
      }),
    );
  });

  it('does not open Google when the server gives no nonce', async () => {
    globalThis.fetch = jest.fn(async () =>
      jsonResponse(200, { client_id: CLIENT_ID }),
    ) as jest.Mock;
    await render(<App />);

    await fireEvent.press(
      await screen.findByRole('button', { name: 'Sign in with Google' }),
    );

    expect(
      await screen.findByRole('alert', {
        name: 'Google sign-in failed. Try again.',
      }),
    ).toBeOnTheScreen();
    expect(CustomTabs.open).not.toHaveBeenCalled();
  });

  it('rejects a redirect with another state and stores nothing', async () => {
    await render(<App />);
    await openGoogle();

    await redirect('state=forged&code=auth-code');

    expect(
      await screen.findByRole('alert', {
        name: 'Google sign-in failed. Try again.',
      }),
    ).toBeOnTheScreen();
    expect(globalThis.fetch).not.toHaveBeenCalledWith(
      'https://oauth2.googleapis.com/token',
      expect.anything(),
    );
    await expect(readToken()).resolves.toBeNull();
  });

  it('rejects a replayed redirect once the sign-in is used up', async () => {
    await render(<App />);
    const sent = await openGoogle();
    await redirect(`state=${sent.get('state')}&error=access_denied`);

    await redirect(`state=${sent.get('state')}&code=auth-code`);

    expect(
      await screen.findByRole('alert', {
        name: 'Google sign-in failed. Try again.',
      }),
    ).toBeOnTheScreen();
    await expect(readToken()).resolves.toBeNull();
  });

  it('shows a cancel message when the user declines on Google', async () => {
    await render(<App />);
    const sent = await openGoogle();

    await redirect(`state=${sent.get('state')}&error=access_denied`);

    expect(
      await screen.findByRole('alert', {
        name: 'Google sign-in was cancelled.',
      }),
    ).toBeOnTheScreen();
    await expect(readToken()).resolves.toBeNull();
  });

  it('shows a cancel message when the user closes the browser tab', async () => {
    await render(<App />);
    await openGoogle();

    await act(async () => {
      for (const onChange of listenersOf(AppState.addEventListener, 'change')) {
        onChange('active');
      }
    });

    expect(
      await screen.findByRole(
        'alert',
        { name: 'Google sign-in was cancelled.' },
        { timeout: 3000 },
      ),
    ).toBeOnTheScreen();
  });

  it('says so when the server has no Google client', async () => {
    globalThis.fetch = jest.fn(async () =>
      jsonResponse(503, { error: 'not_configured' }),
    ) as jest.Mock;
    await render(<App />);

    await fireEvent.press(
      await screen.findByRole('button', { name: 'Sign in with Google' }),
    );

    expect(
      await screen.findByRole('alert', {
        name: 'Google sign-in is not set up on this server.',
      }),
    ).toBeOnTheScreen();
    expect(CustomTabs.open).not.toHaveBeenCalled();
  });
});
