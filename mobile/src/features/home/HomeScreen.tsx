import { useCallback, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { requestFailureMessage, useApiQuery } from '../../api';
import { Button } from '../../components/Button';
import { Screen } from '../../components/Screen';
import { StatusMessage } from '../../components/StatusMessage';
import type { RootScreenProps } from '../../navigation/types';
import {
  fontFamily,
  fontSize,
  minTouchTarget,
  spacing,
  useTheme,
} from '../../theme/theme';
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

  const email = account.status === 'loaded' ? account.data.email : null;
  const avatarInitial = email ? email.charAt(0).toUpperCase() : 'A';
  const serviceCount =
    about.status === 'loaded'
      ? (about.data.server?.services?.length ?? 0)
      : null;
  const linkedCount =
    linkedServices.status === 'loaded' ? linkedServices.data.length : null;

  const servicesSubtitle = useMemo(() => {
    if (serviceCount === null) {
      return t('services.loading');
    }
    const base = t('home.servicesSummary', { count: serviceCount });
    if (linkedCount !== null && linkedCount > 0) {
      return `${base} · ${t('home.servicesLinked', { count: linkedCount })}`;
    }
    return base;
  }, [linkedCount, serviceCount, t]);

  return (
    <Screen
      testID="home-screen"
      refreshing={refreshing}
      onRefresh={handleRefresh}
    >
      <View style={styles.accountStrip}>
        <View
          importantForAccessibility="no-hide-descendants"
          style={[styles.avatar, { backgroundColor: colors.primarySoft }]}
        >
          <Text style={[styles.avatarText, { color: colors.primary }]}>
            {avatarInitial}
          </Text>
        </View>

        <View style={styles.accountInfo}>
          {email ? (
            <Text
              testID="home-user-email"
              numberOfLines={1}
              style={[styles.email, { color: colors.text }]}
            >
              {email}
            </Text>
          ) : null}
          <View style={styles.statusRow}>
            {account.status !== 'error' ? (
              <View
                testID="home-status-dot"
                style={[
                  styles.statusDot,
                  {
                    backgroundColor:
                      account.status === 'loaded'
                        ? colors.success
                        : colors.textMuted,
                  },
                ]}
              />
            ) : null}
            {account.status !== 'error' ? (
              <Text
                testID="home-status"
                style={[styles.caption, { color: colors.textMuted }]}
              >
                {account.status === 'loaded'
                  ? t('home.connected')
                  : t('connection.checking')}
              </Text>
            ) : null}
            {account.status !== 'error' && serverUrl ? (
              <Text style={[styles.caption, { color: colors.textMuted }]}>
                ·
              </Text>
            ) : null}
            <Text
              testID="home-server-url"
              selectable
              numberOfLines={1}
              style={[
                styles.caption,
                styles.serverUrl,
                { color: colors.textMuted },
              ]}
            >
              {serverUrl}
            </Text>
          </View>
        </View>

        <Pressable
          testID="home-logout"
          onPress={() => logout()}
          accessibilityRole="button"
          accessibilityLabel={t('auth.logout')}
          style={({ pressed }) => [
            styles.logoutButton,
            pressed && styles.pressed,
          ]}
        >
          <Text style={[styles.logoutText, { color: colors.danger }]}>
            {t('auth.logout')}
          </Text>
        </Pressable>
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

      <Pressable
        testID="home-open-services"
        onPress={() => navigation.navigate('Services')}
        accessibilityRole="button"
        accessibilityLabel={`${t('home.openServices')}, ${servicesSubtitle}`}
        style={({ pressed }) => [
          styles.servicesCard,
          { backgroundColor: colors.surface, borderColor: colors.cardBorder },
          pressed && styles.pressed,
        ]}
      >
        <View style={styles.servicesText}>
          <Text style={[styles.servicesTitle, { color: colors.text }]}>
            {t('home.openServices')}
          </Text>
          <Text style={[styles.caption, { color: colors.textMuted }]}>
            {servicesSubtitle}
          </Text>
        </View>
        <Text style={[styles.browseText, { color: colors.primary }]}>
          {t('home.browseServices')}
        </Text>
      </Pressable>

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
  accountStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm + 2,
  },
  avatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { fontSize: fontSize.body, fontFamily: fontFamily.semibold },
  accountInfo: { flex: 1, gap: 2 },
  email: { fontSize: fontSize.body, fontFamily: fontFamily.semibold },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs + 2,
  },
  statusDot: { width: 8, height: 8, borderRadius: 4 },
  caption: { fontSize: fontSize.small, fontFamily: fontFamily.regular },
  serverUrl: { flexShrink: 1 },
  logoutButton: {
    minHeight: minTouchTarget,
    paddingHorizontal: spacing.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  logoutText: { fontSize: fontSize.small, fontFamily: fontFamily.semibold },
  errorBlock: { gap: spacing.sm },
  servicesCard: {
    minHeight: minTouchTarget,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 4,
    elevation: 1,
  },
  servicesText: { flex: 1, gap: 2 },
  servicesTitle: { fontSize: fontSize.body, fontFamily: fontFamily.semibold },
  browseText: { fontSize: fontSize.small, fontFamily: fontFamily.semibold },
  pressed: { opacity: 0.7 },
});
