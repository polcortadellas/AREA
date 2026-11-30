import { useCallback, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { requestFailureMessage, useApiQuery } from '../../api';
import { Button } from '../../components/Button';
import { Screen } from '../../components/Screen';
import { StatusMessage } from '../../components/StatusMessage';
import { Body, Heading } from '../../components/Typography';
import type { RootScreenProps } from '../../navigation/types';
import { spacing } from '../../theme/theme';
import { useAuth, type CurrentUser } from '../auth';
import { useServerConfig } from '../server';
import { useServicesCatalog } from '../services';
import {
  useUnlinkedServicesByWorkflow,
  useWorkflows,
  WorkflowList,
} from '../workflows';

export function HomeScreen({ navigation }: RootScreenProps<'Home'>) {
  const { t } = useTranslation();
  const { serverUrl } = useServerConfig();
  const { logout } = useAuth();
  const { state: account, reload: reloadAccount } =
    useApiQuery<CurrentUser>('/auth/me');
  const {
    state: workflows,
    reload: reloadWorkflows,
    toggleWorkflow,
  } = useWorkflows();
  const {
    about,
    linkedServices,
    reload: reloadServices,
  } = useServicesCatalog();
  const workflowItems = useMemo(
    () => (workflows.status === 'loaded' ? workflows.data : []),
    [workflows],
  );
  const { unlinkedByWorkflowId, reload: reloadUnlinked } =
    useUnlinkedServicesByWorkflow(
      workflowItems,
      about.status === 'loaded' ? about.data : undefined,
      linkedServices.status === 'loaded' ? linkedServices.data : undefined,
    );
  const [refreshing, setRefreshing] = useState(false);

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await Promise.all([
        reloadAccount({ silent: true }),
        reloadWorkflows({ silent: true }),
        reloadServices({ silent: true }),
        reloadUnlinked(),
      ]);
    } finally {
      setRefreshing(false);
    }
  }, [reloadAccount, reloadWorkflows, reloadServices, reloadUnlinked]);

  const statusMessage =
    account.status === 'loading'
      ? { tone: 'info' as const, message: t('connection.checking') }
      : account.status === 'loaded'
        ? { tone: 'success' as const, message: t('connection.ok') }
        : {
            tone: 'error' as const,
            message: requestFailureMessage(t, account.failure),
          };

  return (
    <Screen
      testID="home-screen"
      refreshing={refreshing}
      onRefresh={handleRefresh}
    >
      <View style={styles.section}>
        <Heading>{t('home.serverLabel')}</Heading>
        <Body testID="home-server-url" selectable>
          {serverUrl}
        </Body>
        {account.status === 'loaded' ? (
          <Body testID="home-user-email">
            {t('auth.signedInAs', { email: account.data.email })}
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
            onPress={() => reloadAccount()}
          />
        ) : null}
        <View style={styles.actions}>
          <Button
            testID="home-open-services"
            label={t('home.openServices')}
            onPress={() => navigation.navigate('Services')}
          />
          <Button
            testID="home-open-settings"
            variant="secondary"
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
      <WorkflowList
        state={workflows}
        onRetry={() => reloadWorkflows()}
        onToggle={toggleWorkflow}
        onSelectWorkflow={workflow =>
          navigation.navigate('WorkflowDetail', {
            workflowId: workflow.id,
            workflowName: workflow.name,
          })
        }
        onOpenServices={() => navigation.navigate('Services')}
        unlinkedByWorkflowId={unlinkedByWorkflowId}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  section: { gap: spacing.md },
  actions: { gap: spacing.sm },
});
