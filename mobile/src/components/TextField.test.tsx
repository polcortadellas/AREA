import { act, fireEvent, render, screen } from '@testing-library/react-native';

import { i18n } from '../i18n';
import { TextField } from './TextField';

beforeEach(() => i18n.changeLanguage('en'));

describe('TextField', () => {
  it('shows and hides a password, in the chosen language', async () => {
    await render(
      <TextField testID="field" label="Password" secureTextEntry value="abc" />,
    );
    const field = screen.getByTestId('field');
    expect(field).toHaveProp('secureTextEntry', true);

    await fireEvent.press(
      screen.getByRole('button', { name: 'Show password' }),
    );
    expect(field).toHaveProp('secureTextEntry', false);
    expect(field).toHaveDisplayValue('abc');

    await fireEvent.press(
      screen.getByRole('button', { name: 'Hide password' }),
    );
    expect(field).toHaveProp('secureTextEntry', true);

    await act(() => i18n.changeLanguage('es'));
    expect(
      await screen.findByRole('button', { name: 'Mostrar contraseña' }),
    ).toBeOnTheScreen();
  });

  it('has no such button on other fields', async () => {
    await render(<TextField label="Email" value="" />);
    expect(screen.queryByRole('button')).toBeNull();
  });
});
