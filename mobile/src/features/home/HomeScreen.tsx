import { ChevronRight } from 'lucide-react-native';
import { useCallback, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { requestFailureMessage, useApiQuery } from '../../api';
import { Button } from '../../components/Button';
import { Screen } from '../../components/Screen';
import { StatusMessage } from '../../components/StatusMessage';
import type { MainTabScreenProps } from '../../navigation/types';
import {
  fontFamily,
  fontSize,
  minTouchTarget,
  radius,
  spacing,
  useTheme,
} from '../../theme/theme';
import type { CurrentUser } from '../auth';
import { useServerConfig } from '../server';
import { useServicesCatalog } from '../services';
import {
  useUnlinkedServicesByWorkflow,
  useWorkflows,
  WorkflowList,
} from '../workflows';
import { SelectableText } from '../../components/SelectableText';

/** Workflows tab: connection row, then the searchable, filterable list. */
export function HomeScreen({ navigation }: MainTabScreenProps<'Workflows'>) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const { serverUrl } = useServerConfig();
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

  const connected = account.status === 'loaded';
  const statusLabel = connected
    ? t('home.connected')
    : t('connection.checking');

  return (
    <Screen
      testID="home-screen"
      refreshing={refreshing}
      onRefresh={handleRefresh}
    >
      {account.status === 'error' ? (
        <View style={styles.errorBlock}>
          <SelectableText
            testID="home-server-url"
            numberOfLines={1}
            style={[styles.caption, { color: colors.textMuted }]}
          >
            {serverUrl}
          </SelectableText>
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
      ) : (
        <Pressable
          testID="home-connection"
          onPress={() => navigation.navigate('Settings')}
          accessibilityRole="button"
          accessibilityLabel={`${statusLabel}, ${serverUrl ?? ''}`}
          accessibilityHint={t('home.openSettings')}
          style={({ pressed }) => [
            styles.connection,
            { backgroundColor: colors.surface, borderColor: colors.cardBorder },
            pressed && styles.pressed,
          ]}
        >
          <View
            testID="home-status-dot"
            style={[
              styles.statusDot,
              {
                backgroundColor: connected ? colors.success : colors.textMuted,
                borderColor: colors.inkStrong,
              },
            ]}
          />
          <Text
            testID="home-status"
            style={[styles.status, { color: colors.text }]}
          >
            {statusLabel}
          </Text>
          <Text
            testID="home-server-url"
            numberOfLines={1}
            style={[
              styles.caption,
              styles.serverUrl,
              { color: colors.textMuted },
            ]}
          >
            {serverUrl}
          </Text>
          <ChevronRight size={20} color={colors.textMuted} />
        </Pressable>
      )}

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
  connection: {
    minHeight: minTouchTarget,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    borderWidth: 1,
    borderRadius: radius.full,
  },
  statusDot: { width: 10, height: 10, borderRadius: 5, borderWidth: 1.5 },
  status: { fontSize: fontSize.small, fontFamily: fontFamily.medium },
  caption: { fontSize: fontSize.small, fontFamily: fontFamily.regular },
  serverUrl: { flex: 1 },
  errorBlock: { gap: spacing.sm },
  pressed: { opacity: 0.7 },
});
