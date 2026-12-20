import { StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { useApiQuery } from '../../api';
import { Button } from '../../components/Button';
import { Heading } from '../../components/Typography';
import {
  fontFamily,
  fontSize,
  radius,
  spacing,
  useTheme,
} from '../../theme/theme';
import { useAuth, type CurrentUser } from '../auth';
import { ServerSettingsScreen } from '../server';

/** Settings tab once signed in: the account and Log out, then the server and language. */
export function SettingsScreen() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const { logout } = useAuth();
  const { state: account } = useApiQuery<CurrentUser>('/auth/me');
  const email = account.status === 'loaded' ? account.data.email : null;

  return (
    <ServerSettingsScreen>
      <View style={styles.section}>
        <Heading>{t('settings.accountSection')}</Heading>
        <View
          style={[
            styles.card,
            { backgroundColor: colors.surface, borderColor: colors.inkStrong },
          ]}
        >
          {email ? (
            <View style={styles.account}>
              <View
                importantForAccessibility="no-hide-descendants"
                style={[
                  styles.avatar,
                  {
                    backgroundColor: colors.primary,
                    borderColor: colors.primaryEdge,
                  },
                ]}
              >
                <Text style={[styles.avatarText, { color: colors.onPrimary }]}>
                  {email.charAt(0).toUpperCase()}
                </Text>
              </View>
              <Text
                testID="settings-email"
                numberOfLines={1}
                style={[styles.email, { color: colors.text }]}
              >
                {t('auth.signedInAs', { email })}
              </Text>
            </View>
          ) : null}
          <Button
            testID="settings-logout"
            variant="secondary"
            tone="danger"
            label={t('auth.logout')}
            onPress={() => logout()}
          />
        </View>
      </View>
    </ServerSettingsScreen>
  );
}

const styles = StyleSheet.create({
  section: { gap: spacing.md },
  card: {
    borderWidth: 2,
    borderRadius: radius.xl,
    padding: spacing.md,
    gap: spacing.md,
  },
  account: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm + 2 },
  avatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { fontSize: fontSize.body, fontFamily: fontFamily.display },
  email: { flex: 1, fontSize: fontSize.body, fontFamily: fontFamily.medium },
});
