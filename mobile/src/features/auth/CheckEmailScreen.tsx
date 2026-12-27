import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { Button } from '../../components/Button';
import { Screen } from '../../components/Screen';
import { StatusMessage } from '../../components/StatusMessage';
import { Body, Heading } from '../../components/Typography';
import type { RootScreenProps } from '../../navigation/types';
import { spacing } from '../../theme/theme';

/** Shown after registering: the account works once the e-mail is confirmed. */
export function CheckEmailScreen({
  navigation,
  route,
}: RootScreenProps<'CheckEmail'>) {
  const { t } = useTranslation();

  return (
    <Screen>
      <View style={styles.section}>
        <Heading>{t('auth.checkEmail.title')}</Heading>
        <StatusMessage
          testID="check-email-sent"
          tone="success"
          message={t('auth.checkEmail.description', {
            email: route.params.email,
          })}
        />
        <Body muted>{t('auth.checkEmail.existing')}</Body>
        <Button
          testID="check-email-login"
          label={t('auth.checkEmail.login')}
          onPress={() => navigation.popTo('Login')}
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  section: { gap: spacing.md },
});
