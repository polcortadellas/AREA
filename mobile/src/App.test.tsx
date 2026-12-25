import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react-native';

import App from './App';
import { i18n } from './i18n';
import { clearToken, readToken, writeToken } from './storage/tokenStorage';
import { jsonResponse } from './testUtils';

const SERVER_URL = 'http://10.0.2.2:8080';

async function submitLogin(email: string, password: string) {
  await fireEvent.changeText(await screen.findByLabelText('Email'), email);
  await fireEvent.changeText(screen.getByLabelText('Password'), password);
  await fireEvent.press(screen.getByRole('button', { name: 'Log in' }));
}

beforeEach(async () => {
  jest.clearAllMocks();
  await AsyncStorage.clear();
  await clearToken();
  await i18n.changeLanguage('en');
  globalThis.fetch = jest.fn(async (url: string) => {
    if (url.endsWith('/workflows')) {
      return jsonResponse(200, []);
    }
    if (url.endsWith('/about.json')) {
      return jsonResponse(200, {
        client: { host: '10.0.2.2' },
        server: { schema_version: 1, current_time: 0, services: [] },
      });
    }
    if (url.endsWith('/services')) {
      return jsonResponse(200, []);
    }
    return jsonResponse(200, { id: 'user-1', email: 'alice@example.com' });
  }) as jest.Mock;
});

describe('App', () => {
  it('asks for the server address on first launch, then opens Login', async () => {
    await render(<App />);

    const input = await screen.findByLabelText('Server address');
    expect(screen.getByRole('header', { name: 'Server' })).toBeOnTheScreen();

    await fireEvent.changeText(input, 'not a host!');
    await fireEvent.press(screen.getByRole('button', { name: 'Save' }));
    expect(
      await screen.findByText('Enter a valid host name or IP address.'),
    ).toBeOnTheScreen();

    await fireEvent.changeText(input, '192.168.1.20:8080');
    await fireEvent.press(screen.getByRole('button', { name: 'Save' }));

    expect(
      await screen.findByRole('header', { name: 'Log in' }),
    ).toBeOnTheScreen();
    expect(
      screen.getByText('Signing in to http://192.168.1.20:8080'),
    ).toBeOnTheScreen();
    await expect(AsyncStorage.getItem('area.serverUrl')).resolves.toBe(
      'http://192.168.1.20:8080',
    );
  });

  it('logs in, stores the token in Keystore (never AsyncStorage), and sends Bearer auth', async () => {
    await AsyncStorage.setItem('area.serverUrl', SERVER_URL);
    globalThis.fetch = jest.fn((url: string) => {
      if (url.endsWith('/auth/login')) {
        return jsonResponse(200, {
          access_token: 'jwt-abc-123',
          token_type: 'Bearer',
          expires_in: 3600,
        });
      }
      if (url.endsWith('/auth/me')) {
        return jsonResponse(200, { id: 'u1', email: 'alice@example.com' });
      }
      return jsonResponse(404, { error: 'not_found' });
    }) as jest.Mock;

    await render(<App />);

    await submitLogin('alice@example.com', 'correct-password');

    expect(await screen.findByText('Connected')).toBeOnTheScreen();
    expect(screen.getByText(SERVER_URL)).toBeOnTheScreen();

    // Verify POST /auth/login used Content-Type: application/json.
    expect(globalThis.fetch).toHaveBeenCalledWith(
      `${SERVER_URL}/auth/login`,
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({
          email: 'alice@example.com',
          password: 'correct-password',
        }),
        headers: expect.objectContaining({
          'Content-Type': 'application/json',
        }),
      }),
    );

    // Verify subsequent API calls send Authorization: Bearer <token>.
    expect(globalThis.fetch).toHaveBeenCalledWith(
      `${SERVER_URL}/auth/me`,
      expect.objectContaining({
        headers: expect.objectContaining({
          Authorization: 'Bearer jwt-abc-123',
        }),
      }),
    );

    // Token is in the Keystore and never in AsyncStorage.
    await expect(readToken()).resolves.toBe('jwt-abc-123');
    const asyncKeys = await AsyncStorage.getAllKeys();
    const asyncValues = await Promise.all(
      asyncKeys.map(k => AsyncStorage.getItem(k)),
    );
    expect(asyncValues).not.toContain('jwt-abc-123');
  });

  it('shows API errors on rejected login (invalid_credentials and email_not_verified)', async () => {
    await AsyncStorage.setItem('area.serverUrl', SERVER_URL);
    globalThis.fetch = jest
      .fn()
      .mockResolvedValueOnce(
        jsonResponse(401, { error: 'invalid_credentials' }),
      )
      .mockResolvedValueOnce(
        jsonResponse(403, { error: 'email_not_verified' }),
      ) as jest.Mock;

    await render(<App />);

    await submitLogin('alice@example.com', 'wrong-password');
    expect(
      await screen.findByRole('alert', { name: 'Wrong email or password.' }),
    ).toBeOnTheScreen();
    await expect(readToken()).resolves.toBeNull();

    await submitLogin('unverified@example.com', 'secret123');
    expect(
      await screen.findByRole('alert', {
        name: 'Confirm your email first with the link we sent you.',
      }),
    ).toBeOnTheScreen();
    await expect(readToken()).resolves.toBeNull();
  });

  it('sends one login when "Done" is pressed twice, and allows a new try after it fails', async () => {
    await AsyncStorage.setItem('area.serverUrl', SERVER_URL);
    let answer: (response: unknown) => void = () => {};
    globalThis.fetch = jest.fn(
      () =>
        new Promise(resolve => {
          answer = resolve;
        }),
    ) as jest.Mock;

    await render(<App />);
    await fireEvent.changeText(
      await screen.findByLabelText('Email'),
      'alice@example.com',
    );
    const password = screen.getByLabelText('Password');
    await fireEvent.changeText(password, 'wrong-password');

    await fireEvent(password, 'submitEditing');
    await fireEvent(password, 'submitEditing');
    expect(globalThis.fetch).toHaveBeenCalledTimes(1);

    answer(await jsonResponse(401, { error: 'invalid_credentials' }));
    await screen.findByRole('alert', { name: 'Wrong email or password.' });

    await fireEvent(password, 'submitEditing');
    expect(globalThis.fetch).toHaveBeenCalledTimes(2);
    answer(await jsonResponse(401, { error: 'invalid_credentials' }));
    await screen.findByRole('alert', { name: 'Wrong email or password.' });
  });

  it('validates login fields before calling the API', async () => {
    await AsyncStorage.setItem('area.serverUrl', SERVER_URL);
    await render(<App />);

    await fireEvent.press(
      await screen.findByRole('button', { name: 'Log in' }),
    );

    expect(
      await screen.findByText('Enter a valid email address.'),
    ).toBeOnTheScreen();
    expect(screen.getByText('Enter your password.')).toBeOnTheScreen();
    expect(globalThis.fetch).not.toHaveBeenCalled();
  });

  it('deletes the token and returns to Login on HTTP 401 from an API call', async () => {
    await AsyncStorage.setItem('area.serverUrl', SERVER_URL);
    await writeToken('expired-jwt');
    globalThis.fetch = jest.fn(() =>
      jsonResponse(401, { error: 'unauthorized' }),
    ) as jest.Mock;

    await render(<App />);

    expect(
      await screen.findByRole('header', { name: 'Log in' }),
    ).toBeOnTheScreen();
    expect(
      await screen.findByText('Your session expired. Log in again.'),
    ).toBeOnTheScreen();
    await expect(readToken()).resolves.toBeNull();
  });

  it('deletes the token and returns to Login when tapping Log out', async () => {
    await AsyncStorage.setItem('area.serverUrl', SERVER_URL);
    await writeToken('active-jwt');

    await render(<App />);

    expect(await screen.findByText('Connected')).toBeOnTheScreen();

    // Log out lives in the Settings tab.
    await fireEvent.press(screen.getByTestId('tab-settings'));
    expect(
      await screen.findByText('Signed in as alice@example.com'),
    ).toBeOnTheScreen();

    const callsBeforeLogout = (globalThis.fetch as jest.Mock).mock.calls.length;
    await fireEvent.press(screen.getByRole('button', { name: 'Log out' }));

    expect(
      await screen.findByRole('header', { name: 'Log in' }),
    ).toBeOnTheScreen();
    await expect(readToken()).resolves.toBeNull();
    // Stateless JWT: logout only deletes the token on the device.
    expect((globalThis.fetch as jest.Mock).mock.calls.length).toBe(
      callsBeforeLogout,
    );
  });

  it('opens Home directly when signed in and reports an unreachable server without logging out', async () => {
    await AsyncStorage.setItem('area.serverUrl', SERVER_URL);
    await writeToken('valid-jwt');
    globalThis.fetch = jest
      .fn()
      .mockRejectedValue(new TypeError('Network request failed'));

    await render(<App />);

    expect(await screen.findByText(SERVER_URL)).toBeOnTheScreen();
    expect(
      await screen.findByText(
        'Could not reach the server. Check the address and that the server is running.',
      ),
    ).toBeOnTheScreen();
    expect(
      screen.getByRole('button', { name: 'Check again' }),
    ).toBeOnTheScreen();
    await expect(readToken()).resolves.toBe('valid-jwt');
  });

  it('switches to Spanish and remembers the choice', async () => {
    await render(<App />);

    const spanish = await screen.findByRole('radio', { name: 'Español' });
    expect(spanish).not.toBeChecked();
    await fireEvent.press(spanish);

    expect(
      await screen.findByLabelText('Dirección del servidor'),
    ).toBeOnTheScreen();
    expect(screen.getByRole('radio', { name: 'Español' })).toBeChecked();
    await expect(AsyncStorage.getItem('area.lang')).resolves.toBe('es');

    // Save a server URL and verify the Login screen is also in Spanish.
    await fireEvent.changeText(
      screen.getByLabelText('Dirección del servidor'),
      '10.0.2.2:8080',
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Guardar' }));

    await waitFor(() =>
      expect(screen.getByLabelText('Correo electrónico')).toBeOnTheScreen(),
    );
    expect(screen.getByLabelText('Contraseña')).toBeOnTheScreen();
    expect(
      screen.getByRole('button', { name: 'Iniciar sesión' }),
    ).toBeOnTheScreen();
  });
});
