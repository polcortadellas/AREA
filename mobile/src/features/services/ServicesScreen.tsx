import {
  formatDateTime,
  type AboutNode,
  type AboutService,
  type LinkedService,
} from '@area/shared';
import { useCallback, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { requestFailureMessage } from '../../api';
import { Badge } from '../../components/Badge';
import { Button } from '../../components/Button';
import { Screen } from '../../components/Screen';
import { StatusMessage } from '../../components/StatusMessage';
import { Body, Heading } from '../../components/Typography';
import { fontFamily, fontSize, spacing, useTheme } from '../../theme/theme';
import { useServicesCatalog } from './useServices';

export function ServicesScreen() {
  const { t, i18n } = useTranslation();
  const { about, linkedServices, reload } = useServicesCatalog();
  const [refreshing, setRefreshing] = useState(false);

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await reload({ silent: true });
    } finally {
      setRefreshing(false);
    }
  }, [reload]);

  const linkedByService = new Map<string, LinkedService>(
    linkedServices.status === 'loaded'
      ? linkedServices.data.map(item => [item.service, item])
      : [],
  );

  const services =
    about.status === 'loaded' ? (about.data.server?.services ?? []) : [];

  return (
    <Screen
      testID="services-screen"
      refreshing={refreshing}
      onRefresh={handleRefresh}
    >
      <View style={styles.header}>
        <Heading>{t('services.title')}</Heading>
        <Body muted>{t('services.subtitle')}</Body>
      </View>

      {about.status === 'loading' ? (
        <StatusMessage
          testID="services-loading"
          tone="info"
          message={t('services.loading')}
        />
      ) : about.status === 'error' ? (
        <View style={styles.section}>
          <StatusMessage
            testID="services-error"
            tone="error"
            message={`${t('services.loadFailed')} ${requestFailureMessage(t, about.failure)}`}
          />
          <Button
            variant="secondary"
            label={t('services.retry')}
            onPress={() => reload()}
          />
        </View>
      ) : services.length === 0 ? (
        <Body muted testID="services-empty">
          {t('services.empty')}
        </Body>
      ) : (
        <View
          testID="services-list"
          accessibilityRole="list"
          style={styles.list}
        >
          {services.map(service => (
            <ServiceCard
              key={service.name}
              service={service}
              link={linkedByService.get(service.name)}
              locale={i18n.language}
            />
          ))}
        </View>
      )}
    </Screen>
  );
}

function ServiceCard({
  service,
  link,
  locale,
}: {
  service: AboutService;
  link: LinkedService | undefined;
  locale: string;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const linkedDate = link ? formatDateTime(link.linked_at, locale) : null;
  const actions = service.actions ?? [];
  const reactions = service.reactions ?? [];

  return (
    <View
      testID={`service-${service.name}`}
      style={[
        styles.card,
        { backgroundColor: colors.surface, borderColor: colors.cardBorder },
      ]}
    >
      <View style={styles.cardHeader}>
        <Heading style={styles.serviceName}>{service.name}</Heading>
        <View style={styles.badges}>
          {service.oauth2 ? (
            <Badge label={t('services.oauth2Badge')} tone="info" />
          ) : null}
          {service.oauth2 ? (
            link ? (
              <Badge
                testID={`service-status-${service.name}`}
                label={t('services.linked')}
                tone="success"
              />
            ) : (
              <Badge
                testID={`service-status-${service.name}`}
                label={t('services.notLinked')}
                tone="warning"
              />
            )
          ) : (
            <Badge
              testID={`service-status-${service.name}`}
              label={t('services.noAuthNeeded')}
              tone="muted"
            />
          )}
        </View>
      </View>

      {service.description ? <Body muted>{service.description}</Body> : null}

      {service.oauth2 ? (
        link ? (
          <View style={styles.metaGroup}>
            {linkedDate ? (
              <Text style={[styles.metaText, { color: colors.textMuted }]}>
                {t('services.linkedOn', { date: linkedDate })}
              </Text>
            ) : null}
            {link.scopes ? (
              <Text style={[styles.metaText, { color: colors.textMuted }]}>
                {t('services.scopes', { scopes: link.scopes })}
              </Text>
            ) : null}
          </View>
        ) : (
          <Text style={[styles.metaText, { color: colors.textMuted }]}>
            {t('services.linkOnWebHint')}
          </Text>
        )
      ) : null}

      <NodeGroup
        heading={t('services.actionsHeading')}
        emptyLabel={t('services.noActions')}
        nodes={actions}
      />
      <NodeGroup
        heading={t('services.reactionsHeading')}
        emptyLabel={t('services.noReactions')}
        nodes={reactions}
      />
    </View>
  );
}

function NodeGroup({
  heading,
  emptyLabel,
  nodes,
}: {
  heading: string;
  emptyLabel: string;
  nodes: ReadonlyArray<AboutNode>;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();

  return (
    <View style={styles.nodeGroup}>
      <Text
        accessibilityRole="header"
        style={[styles.groupHeading, { color: colors.text }]}
      >
        {heading}
      </Text>
      {nodes.length === 0 ? (
        <Text style={[styles.metaText, { color: colors.textMuted }]}>
          {emptyLabel}
        </Text>
      ) : (
        <View style={styles.nodeList}>
          {nodes.map(node => (
            <View
              key={node.type}
              testID={`service-node-${node.type}`}
              style={[
                styles.nodeRow,
                {
                  backgroundColor: colors.surfaceMuted,
                  borderColor: colors.cardBorder,
                },
              ]}
            >
              <View style={styles.nodeTitleRow}>
                <Text style={[styles.nodeName, { color: colors.text }]}>
                  {node.name}
                </Text>
                <Text style={[styles.nodeType, { color: colors.textMuted }]}>
                  {node.type}
                </Text>
              </View>
              {node.description ? (
                <Text style={[styles.metaText, { color: colors.textMuted }]}>
                  {node.description}
                </Text>
              ) : null}
              {node.inputs && node.inputs.length > 0 ? (
                <Text style={[styles.metaText, { color: colors.textMuted }]}>
                  {t('services.inputsCount', { count: node.inputs.length })}:{' '}
                  {node.inputs.map(input => input.key).join(', ')}
                </Text>
              ) : null}
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  header: { gap: spacing.xs },
  section: { gap: spacing.md },
  list: { gap: spacing.md },
  card: {
    borderWidth: 1,
    borderRadius: 10,
    padding: spacing.md,
    gap: spacing.sm,
  },
  cardHeader: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  serviceName: { textTransform: 'capitalize' },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  metaGroup: { gap: spacing.xs },
  metaText: { fontSize: fontSize.small, fontFamily: fontFamily.regular },
  nodeGroup: { gap: spacing.xs, paddingTop: spacing.xs },
  groupHeading: { fontSize: fontSize.small, fontFamily: fontFamily.semibold },
  nodeList: { gap: spacing.xs },
  nodeRow: {
    borderWidth: 1,
    borderRadius: 8,
    padding: spacing.sm,
    gap: spacing.xs,
  },
  nodeTitleRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: spacing.xs,
  },
  nodeName: { fontSize: fontSize.small, fontFamily: fontFamily.semibold },
  nodeType: { fontSize: fontSize.small, fontFamily: fontFamily.mono },
});
