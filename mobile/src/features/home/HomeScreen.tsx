import { useCallback, useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { requestFailureMessage, useApiQuery } from '../../api';
import { Badge } from '../../components/Badge';
import { Button } from '../../components/Button';
import { Screen } from '../../components/Screen';
import { StatusMessage } from '../../components/StatusMessage';
import { Body } from '../../components/Typography';
import type { RootScreenProps } from '../../navigation/types';
import { fontSize, spacing, useTheme } from '../../theme/theme';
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
  const { colors } = useTheme();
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

  return (
    <Screen
      testID="home-screen"
      refreshing={refreshing}
      onRefresh={handleRefresh}
    >
      <View
        style={[
          styles.headerCard,
          { backgroundColor: colors.surface, borderColor: colors.border },
        ]}
      >
        <View style={styles.identityRow}>
          <View style={styles.identityText}>
            {account.status === 'loaded' ? (
              <Body testID="home-user-email" style={styles.email}>
                {t('auth.signedInAs', { email: account.data.email })}
              </Body>
            ) : null}
            <Text
              testID="home-server-url"
              selectable
              style={[styles.serverUrl, { color: colors.textMuted }]}
            >
              {serverUrl}
            </Text>
          </View>
          {account.status !== 'error' ? (
            <Badge
              testID="home-status"
              tone={account.status === 'loaded' ? 'success' : 'muted'}
              label={
                account.status === 'loaded'
                  ? t('connection.ok')
                  : t('connection.checking')
              }
            />
          ) : null}
        </View>

        {account.status === 'error' ? (
          <View style={styles.errorBlock}>
            <StatusMessage
              testID="home-status"
              tone="error"
              message={requestFailureMessage(t, account.failure)}
            />
            <Button
              compact
              variant="secondary"
              label={t('home.retry')}
              onPress={() => reloadAccount()}
            />
          </View>
        ) : null}

        <View style={[styles.actions, { borderTopColor: colors.border }]}>
          <Button
            compact
            testID="home-open-services"
            label={t('home.openServices')}
            onPress={() => navigation.navigate('Services')}
          />
          <Button
            compact
            testID="home-open-settings"
            variant="secondary"
            label={t('home.openSettings')}
            onPress={() => navigation.navigate('Settings')}
          />
          <Button
            compact
            testID="home-logout"
            variant="secondary"
            tone="danger"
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
  headerCard: {
    borderWidth: 1,
    borderRadius: 12,
    padding: spacing.md,
    gap: spacing.sm,
  },
  identityRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  identityText: { flexShrink: 1, gap: 2 },
  email: { fontWeight: '600' },
  serverUrl: { fontSize: fontSize.small, fontFamily: 'monospace' },
  errorBlock: { gap: spacing.sm },
  actions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
    paddingTop: spacing.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
});
