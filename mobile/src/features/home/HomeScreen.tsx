import { useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { ApiError, NetworkError, useApi } from '../../api';
import { Button } from '../../components/Button';
import { Screen } from '../../components/Screen';
import { StatusMessage } from '../../components/StatusMessage';
import { Body, Heading } from '../../components/Typography';
import type { RootScreenProps } from '../../navigation/types';
import { spacing } from '../../theme/theme';
import { useAuth, type CurrentUser } from '../auth';
import { useServerConfig } from '../server';

type AccountState =
  | { status: 'loading' }
  | { status: 'loaded'; user: CurrentUser }
  | { status: 'error'; reason: 'timeout' | 'network' }
  | { status: 'error'; reason: 'http'; httpStatus: number };

export function HomeScreen({ navigation }: RootScreenProps<'Home'>) {
  const { t } = useTranslation();
  const { serverUrl } = useServerConfig();
  const { logout } = useAuth();
  const api = useApi();
  const [account, setAccount] = useState<AccountState>({ status: 'loading' });
  const latest = useRef(0);

  const loadAccount = useCallback(async () => {
    const id = ++latest.current;
    setAccount({ status: 'loading' });
    try {
      const user = await api<CurrentUser>('/auth/me');
      if (id === latest.current) {
        setAccount({ status: 'loaded', user });
      }
    } catch (error) {
      if (id !== latest.current) {
        return;
      }
      if (error instanceof NetworkError) {
        setAccount({ status: 'error', reason: error.reason });
      } else if (error instanceof ApiError) {
        setAccount({
          status: 'error',
          reason: 'http',
          httpStatus: error.status,
        });
      } else {
        setAccount({ status: 'error', reason: 'network' });
      }
    }
  }, [api]);

  useEffect(() => {
    loadAccount();
  }, [loadAccount]);

  useEffect(
    () => () => {
      latest.current = -1;
    },
    [],
  );

  const statusMessage =
    account.status === 'loading'
      ? { tone: 'info' as const, message: t('connection.checking') }
      : account.status === 'loaded'
        ? { tone: 'success' as const, message: t('connection.ok') }
        : {
            tone: 'error' as const,
            message:
              account.reason === 'http'
                ? t('connection.http', { status: account.httpStatus })
                : t(`connection.${account.reason}`),
          };

  return (
    <Screen>
      <View style={styles.section}>
        <Heading>{t('home.serverLabel')}</Heading>
        <Body testID="home-server-url" selectable>
          {serverUrl}
        </Body>
        {account.status === 'loaded' ? (
          <Body testID="home-user-email">
            {t('auth.signedInAs', { email: account.user.email })}
          </Body>
        ) : null}
        <StatusMessage
          testID="home-status"
          tone={statusMessage.tone}
          message={statusMessage.message}
        />
        {account.status === 'error' ? (
          <Button
            variant="secondary"
            label={t('home.retry')}
            onPress={() => loadAccount()}
          />
        ) : null}
        <View style={styles.actions}>
          <Button
            testID="home-open-settings"
            label={t('home.openSettings')}
            onPress={() => navigation.navigate('Settings')}
          />
          <Button
            testID="home-logout"
            variant="secondary"
            label={t('auth.logout')}
            onPress={() => logout()}
          />
        </View>
      </View>
      <Body muted>{t('home.workflowsPlaceholder')}</Body>
    </Screen>
  );
}

const styles = StyleSheet.create({
  section: { gap: spacing.md },
  actions: { gap: spacing.sm },
});
