import AsyncStorage from '@react-native-async-storage/async-storage';
import { fireEvent, render, screen } from '@testing-library/react-native';

import App from '../../App';
import { i18n } from '../../i18n';
import { clearToken, readToken } from '../../storage/tokenStorage';
import { jsonResponse } from '../../testUtils';

const SERVER_URL = 'http://10.0.2.2:8080';
const fetchMock = jest.fn();

async function openRegister(linkName: string) {
  await render(<App />);
  await fireEvent.press(await screen.findByRole('button', { name: linkName }));
  await screen.findByTestId('register-email');
}

async function fill(email: string, password: string, confirmation = password) {
  await fireEvent.changeText(screen.getByTestId('register-email'), email);
  await fireEvent.changeText(screen.getByTestId('register-password'), password);
  await fireEvent.changeText(
    screen.getByTestId('register-confirm-password'),
    confirmation,
  );
}

beforeEach(async () => {
  await AsyncStorage.clear();
  await clearToken();
  await AsyncStorage.setItem('area.serverUrl', SERVER_URL);
  await i18n.changeLanguage('en');
  fetchMock.mockReset();
  fetchMock.mockResolvedValue(
    jsonResponse(202, { status: 'verification_email_sent' }),
  );
  globalThis.fetch = fetchMock as jest.Mock;
});

describe('registration', () => {
  it('creates an account, says an email was sent, and goes back to Login', async () => {
    await openRegister('Create an account');
    await fill(' new@example.com ', 'long-enough');
    await fireEvent.press(screen.getByRole('button', { name: 'Sign up' }));

    expect(
      await screen.findByLabelText(
        'We sent a confirmation link to new@example.com. Open it within 24 hours to activate your account.',
      ),
    ).toBeOnTheScreen();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith(
      `${SERVER_URL}/auth/register`,
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({
          email: 'new@example.com',
          password: 'long-enough',
        }),
      }),
    );
    // Registering does not sign in: the email has to be confirmed first.
    await expect(readToken()).resolves.toBeNull();

    await fireEvent.press(screen.getByRole('button', { name: 'Go to log in' }));
    expect(
      await screen.findByRole('header', { name: 'Log in' }),
    ).toBeOnTheScreen();
  });

  it('is in Spanish from the login screen to the confirmation', async () => {
    await i18n.changeLanguage('es');
    await openRegister('Crear una cuenta');
    expect(
      screen.getByRole('header', { name: 'Crea tu cuenta' }),
    ).toBeOnTheScreen();
    expect(screen.getByText('Entre 8 y 128 caracteres.')).toBeOnTheScreen();

    await fireEvent.press(screen.getByRole('button', { name: 'Registrarse' }));
    expect(
      await screen.findByText('Introduce un correo electrónico válido.'),
    ).toBeOnTheScreen();
    expect(
      screen.getByText('Usa una contraseña de entre 8 y 128 caracteres.'),
    ).toBeOnTheScreen();

    await fill('nueva@example.com', 'contraseña-larga');
    await fireEvent.press(screen.getByRole('button', { name: 'Registrarse' }));
    expect(
      await screen.findByRole('header', { name: 'Revisa tu correo' }),
    ).toBeOnTheScreen();
    expect(
      screen.getByText('Si ya tienes una cuenta, inicia sesión.'),
    ).toBeOnTheScreen();
    expect(
      screen.getByRole('button', { name: 'Ir a iniciar sesión' }),
    ).toBeOnTheScreen();
  });

  it('checks the fields before calling the server', async () => {
    await openRegister('Create an account');
    await fill('not-an-email', 'short');
    await fireEvent.press(screen.getByRole('button', { name: 'Sign up' }));

    expect(
      await screen.findByRole('alert', {
        name: 'Enter a valid email address.',
      }),
    ).toBeOnTheScreen();
    expect(
      screen.getByRole('alert', {
        name: 'Use a password of 8 to 128 characters.',
      }),
    ).toBeOnTheScreen();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('asks for the same password twice', async () => {
    await openRegister('Create an account');
    await fill('new@example.com', 'long-enough', 'long-enougj');
    await fireEvent.press(screen.getByRole('button', { name: 'Sign up' }));
    expect(
      await screen.findByRole('alert', { name: 'Passwords do not match.' }),
    ).toBeOnTheScreen();
    expect(fetchMock).not.toHaveBeenCalled();

    await fill('new@example.com', 'long-enough');
    await fireEvent.press(screen.getByRole('button', { name: 'Sign up' }));
    expect(
      await screen.findByRole('header', { name: 'Check your email' }),
    ).toBeOnTheScreen();
  });

  it('announces server errors translated and lets the user try again', async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse(400, { error: 'weak_password' }),
    );
    fetchMock.mockResolvedValueOnce(
      jsonResponse(500, { error: 'internal_error' }),
    );
    await openRegister('Create an account');
    await fill('new@example.com', 'long-enough');

    await fireEvent.press(screen.getByRole('button', { name: 'Sign up' }));
    expect(
      await screen.findByRole('alert', {
        name: 'Use a password of 8 to 128 characters.',
      }),
    ).toBeOnTheScreen();

    await fireEvent.press(screen.getByRole('button', { name: 'Sign up' }));
    expect(
      await screen.findByRole('alert', {
        name: 'Something went wrong. Try again.',
      }),
    ).toBeOnTheScreen();
    expect(screen.queryByText(/weak_password|internal_error/)).toBeNull();

    await fireEvent.press(screen.getByRole('button', { name: 'Sign up' }));
    expect(
      await screen.findByRole('header', { name: 'Check your email' }),
    ).toBeOnTheScreen();
  });

  it('sends one request when Done is pressed twice', async () => {
    let answer!: (response: Response) => void;
    fetchMock.mockReturnValueOnce(
      new Promise<Response>(resolve => {
        answer = resolve;
      }),
    );
    await openRegister('Create an account');
    await fill('new@example.com', 'long-enough');

    const lastField = screen.getByTestId('register-confirm-password');
    await fireEvent(lastField, 'submitEditing');
    await fireEvent(lastField, 'submitEditing');
    expect(fetchMock).toHaveBeenCalledTimes(1);

    answer(jsonResponse(202, { status: 'verification_email_sent' }));
    expect(
      await screen.findByRole('header', { name: 'Check your email' }),
    ).toBeOnTheScreen();
  });
});
