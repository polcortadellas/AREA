import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { Button } from '../../components/Button';
import { Screen } from '../../components/Screen';
import { StatusMessage } from '../../components/StatusMessage';
import { TextField } from '../../components/TextField';
import { Body, Heading } from '../../components/Typography';
import type { RootScreenProps } from '../../navigation/types';
import { spacing } from '../../theme/theme';
import { useServerConfig } from '../server';
import { useAuth } from './AuthContext';
import { loginErrorKey, SIMPLE_EMAIL, type AuthErrorKey } from './authApi';
import { useGoogleSignIn } from './google/useGoogleSignIn';

type EmailFieldError = 'auth.validation.email' | null;
type PasswordFieldError = 'auth.validation.passwordRequired' | null;

export function LoginScreen({ navigation }: RootScreenProps<'Login'>) {
  const { t } = useTranslation();
  const { serverUrl } = useServerConfig();
  const { login, sessionExpired } = useAuth();
  const google = useGoogleSignIn();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [emailError, setEmailError] = useState<EmailFieldError>(null);
  const [passwordError, setPasswordError] = useState<PasswordFieldError>(null);
  const [apiError, setApiError] = useState<AuthErrorKey | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const onEmailChange = (value: string) => {
    setEmail(value);
    setEmailError(null);
    setApiError(null);
  };

  const onPasswordChange = (value: string) => {
    setPassword(value);
    setPasswordError(null);
    setApiError(null);
  };

  const onSubmit = async () => {
    // The keyboard's "Done" still works while the button is busy.
    if (submitting) return;

    const trimmedEmail = email.trim();
    const nextEmailError: EmailFieldError = SIMPLE_EMAIL.test(trimmedEmail)
      ? null
      : 'auth.validation.email';
    const nextPasswordError: PasswordFieldError =
      password.length > 0 ? null : 'auth.validation.passwordRequired';

    setEmailError(nextEmailError);
    setPasswordError(nextPasswordError);
    setApiError(null);

    if (nextEmailError || nextPasswordError) {
      return;
    }

    // The fields stay enabled: disabling the one in use would move TalkBack away.
    setSubmitting(true);
    try {
      await login(trimmedEmail, password);
    } catch (error) {
      setApiError(loginErrorKey(error));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Screen>
      <View style={styles.section}>
        <Heading>{t('auth.login.title')}</Heading>
        {serverUrl ? (
          <Body muted testID="login-server-url">
            {t('auth.login.serverNotice', { url: serverUrl })}
          </Body>
        ) : null}

        {sessionExpired && !apiError ? (
          <StatusMessage
            testID="login-session-expired"
            tone="info"
            message={t('auth.errors.sessionExpired')}
          />
        ) : null}

        <TextField
          testID="login-email"
          label={t('auth.email')}
          error={emailError ? t(emailError) : null}
          value={email}
          onChangeText={onEmailChange}
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="email"
          keyboardType="email-address"
          inputMode="email"
          textContentType="emailAddress"
          returnKeyType="next"
        />

        <TextField
          testID="login-password"
          label={t('auth.password')}
          error={passwordError ? t(passwordError) : null}
          value={password}
          onChangeText={onPasswordChange}
          secureTextEntry
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="current-password"
          textContentType="password"
          returnKeyType="done"
          onSubmitEditing={() => {
            onSubmit();
          }}
        />

        {apiError ? (
          <StatusMessage
            testID="login-error"
            tone="error"
            message={t(apiError)}
          />
        ) : null}

        {google.error ? (
          <StatusMessage
            testID="login-google-error"
            tone="error"
            message={t(google.error)}
          />
        ) : null}

        <View style={styles.actions}>
          <Button
            testID="login-submit"
            label={
              submitting ? t('auth.login.submitting') : t('auth.login.submit')
            }
            busy={submitting}
            onPress={() => onSubmit()}
          />
          <Button
            testID="login-google"
            variant="secondary"
            label={t('auth.google.signIn')}
            accessibilityHint={t('auth.google.signInHint')}
            busy={google.busy}
            disabled={submitting}
            onPress={() => google.signIn()}
          />
          <Button
            testID="login-open-register"
            variant="secondary"
            label={t('auth.login.register')}
            onPress={() => navigation.navigate('Register')}
          />
          <Button
            testID="login-open-settings"
            variant="secondary"
            label={t('home.openSettings')}
            onPress={() => navigation.navigate('Settings')}
          />
        </View>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  section: { gap: spacing.md },
  actions: { gap: spacing.sm },
});
