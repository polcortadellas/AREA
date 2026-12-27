import { useRef, useState } from 'react';
import { StyleSheet, View, type TextInputInstance } from 'react-native';
import { useTranslation } from 'react-i18next';

import { Button } from '../../components/Button';
import { Screen } from '../../components/Screen';
import { StatusMessage } from '../../components/StatusMessage';
import { TextField } from '../../components/TextField';
import { Body, Heading } from '../../components/Typography';
import type { RootScreenProps } from '../../navigation/types';
import { spacing } from '../../theme/theme';
import { useServerConfig } from '../server';
import {
  isPasswordLengthValid,
  registerErrorKey,
  registerRequest,
  SIMPLE_EMAIL,
  type RegisterErrorKey,
} from './authApi';

export function RegisterScreen({ navigation }: RootScreenProps<'Register'>) {
  const { t } = useTranslation();
  const { serverUrl } = useServerConfig();
  const passwordRef = useRef<TextInputInstance>(null);
  const confirmRef = useRef<TextInputInstance>(null);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [emailInvalid, setEmailInvalid] = useState(false);
  const [passwordInvalid, setPasswordInvalid] = useState(false);
  const [mismatch, setMismatch] = useState(false);
  const [apiError, setApiError] = useState<RegisterErrorKey | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const onEmailChange = (value: string) => {
    setEmail(value);
    setEmailInvalid(false);
    setApiError(null);
  };

  const onPasswordChange = (value: string) => {
    setPassword(value);
    setPasswordInvalid(false);
    setMismatch(false);
    setApiError(null);
  };

  const onConfirmationChange = (value: string) => {
    setConfirmation(value);
    setMismatch(false);
    setApiError(null);
  };

  const onSubmit = async () => {
    // The keyboard's "Done" still works while the button is busy.
    if (submitting || !serverUrl) {
      return;
    }

    const trimmedEmail = email.trim();
    const emailOk = SIMPLE_EMAIL.test(trimmedEmail);
    const passwordOk = isPasswordLengthValid(password);
    const matches = password === confirmation;
    setEmailInvalid(!emailOk);
    setPasswordInvalid(!passwordOk);
    setMismatch(!matches);
    setApiError(null);
    if (!emailOk || !passwordOk || !matches) {
      return;
    }

    // The fields stay enabled: disabling the one in use would move TalkBack away.
    setSubmitting(true);
    try {
      await registerRequest(serverUrl, trimmedEmail, password);
      // A new screen, so TalkBack reads its title; "back" returns to Login.
      navigation.replace('CheckEmail', { email: trimmedEmail });
    } catch (error) {
      setApiError(registerErrorKey(error));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Screen>
      <View style={styles.section}>
        <Heading>{t('auth.register.title')}</Heading>
        {serverUrl ? (
          <Body muted>
            {t('auth.register.serverNotice', { url: serverUrl })}
          </Body>
        ) : null}

        <TextField
          testID="register-email"
          label={t('auth.email')}
          error={emailInvalid ? t('auth.validation.email') : null}
          value={email}
          onChangeText={onEmailChange}
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="email"
          keyboardType="email-address"
          inputMode="email"
          textContentType="emailAddress"
          returnKeyType="next"
          submitBehavior="submit"
          onSubmitEditing={() => passwordRef.current?.focus()}
        />

        <TextField
          ref={passwordRef}
          testID="register-password"
          label={t('auth.password')}
          hint={t('auth.passwordHint')}
          error={passwordInvalid ? t('auth.validation.passwordLength') : null}
          value={password}
          onChangeText={onPasswordChange}
          secureTextEntry
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="new-password"
          textContentType="newPassword"
          returnKeyType="next"
          submitBehavior="submit"
          onSubmitEditing={() => confirmRef.current?.focus()}
        />

        <TextField
          ref={confirmRef}
          testID="register-confirm-password"
          label={t('auth.confirmPassword')}
          error={mismatch ? t('auth.validation.passwordMismatch') : null}
          value={confirmation}
          onChangeText={onConfirmationChange}
          secureTextEntry
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="new-password"
          textContentType="newPassword"
          returnKeyType="done"
          onSubmitEditing={() => {
            onSubmit();
          }}
        />

        {apiError ? (
          <StatusMessage
            testID="register-error"
            tone="error"
            message={t(apiError)}
          />
        ) : null}

        <Button
          testID="register-submit"
          label={
            submitting
              ? t('auth.register.submitting')
              : t('auth.register.submit')
          }
          busy={submitting}
          onPress={() => onSubmit()}
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  section: { gap: spacing.md },
});
