import {
  formatDateTime,
  fieldLabel,
  nodeDisplayName,
  serviceDisplayName,
  type AboutNode,
  type AboutService,
  type LinkedService,
} from '@area/shared';
import { useCallback, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { requestFailureMessage } from '../../api';
import { Button } from '../../components/Button';
import { ServiceGlyph, serviceFill } from '../../components/ServiceBadge';
import { Screen } from '../../components/Screen';
import { StatusMessage } from '../../components/StatusMessage';
import { Body, Heading } from '../../components/Typography';
import {
  fontFamily,
  fontSize,
  memphis,
  radius,
  spacing,
  useTheme,
} from '../../theme/theme';
import { useServicesCatalog } from './useServices';
import { useLanguage } from '../../i18n';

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
  const accounts = services.filter(service => service.oauth2);
  const builtIn = services.filter(service => !service.oauth2);
  const linkedCount = accounts.filter(service =>
    linkedByService.has(service.name),
  ).length;

  const renderCards = (list: ReadonlyArray<AboutService>) =>
    list.map(service => (
      <ServiceCard
        key={service.name}
        service={service}
        link={linkedByService.get(service.name)}
        locale={i18n.language}
      />
    ));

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
        <View testID="services-list" style={styles.list}>
          {accounts.length > 0 ? (
            <View style={styles.section}>
              <View style={styles.sectionHeading}>
                <Heading style={styles.sectionTitle}>
                  {t('services.accountsHeading')}
                </Heading>
                <Text style={styles.countSticker}>
                  {t('services.linkedCount', {
                    linked: linkedCount,
                    total: accounts.length,
                  })}
                </Text>
              </View>
              <View accessibilityRole="list" style={styles.list}>
                {renderCards(accounts)}
              </View>
            </View>
          ) : null}
          {builtIn.length > 0 ? (
            <View style={styles.section}>
              <Heading style={styles.sectionTitle}>
                {t('services.builtInHeading')}
              </Heading>
              <View accessibilityRole="list" style={styles.list}>
                {renderCards(builtIn)}
              </View>
            </View>
          ) : null}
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
  const language = useLanguage();
  const { colors } = useTheme();
  const linkedDate = link ? formatDateTime(link.linked_at, locale) : null;
  const actions = service.actions ?? [];
  const reactions = service.reactions ?? [];

  const status = service.oauth2
    ? link
      ? t('services.linked')
      : t('services.notLinked')
    : t('services.noAuthNeeded');

  return (
    <View
      testID={`service-${service.name}`}
      style={[
        styles.card,
        { backgroundColor: colors.surface, borderColor: colors.inkStrong },
      ]}
    >
      {/* Band in the service's bright: m-ink on it in both themes. */}
      <View
        style={[styles.band, { backgroundColor: serviceFill(service.name) }]}
      >
        <View
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={styles.bandTile}
        >
          <ServiceGlyph service={service.name} size={22} />
        </View>
        <View style={styles.bandText}>
          <Text accessibilityRole="header" style={styles.serviceName}>
            {serviceDisplayName(service.name, language)}
          </Text>
          {service.description ? (
            <Text style={styles.bandDescription}>{service.description}</Text>
          ) : null}
        </View>
        <Text
          testID={`service-status-${service.name}`}
          style={[
            styles.statusSticker,
            service.oauth2 && link
              ? styles.stickerLinked
              : service.oauth2
                ? styles.stickerNotLinked
                : styles.stickerReady,
          ]}
        >
          {status}
        </Text>
      </View>

      <View style={styles.cardBody}>
        {service.oauth2 ? (
          link ? (
            <View style={styles.metaGroup}>
              {linkedDate ? (
                <Text style={[styles.metaText, { color: colors.textMuted }]}>
                  {t('services.linkedOn', { date: linkedDate })}
                </Text>
              ) : null}
              {link.scopes ? (
                <View
                  accessible
                  accessibilityLabel={t('services.scopes', {
                    scopes: link.scopes,
                  })}
                  style={styles.scopes}
                >
                  {link.scopes
                    .split(/[\s,]+/)
                    .filter(Boolean)
                    .map(scope => (
                      <Text
                        key={scope}
                        style={[
                          styles.scope,
                          {
                            backgroundColor: colors.surfaceMuted,
                            borderColor: colors.border,
                            color: colors.text,
                          },
                        ]}
                      >
                        {scope}
                      </Text>
                    ))}
                </View>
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
  const language = useLanguage();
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
                  {nodeDisplayName(node, language)}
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
                  {node.inputs
                    .map(input => fieldLabel(input.key, language))
                    .join(', ')}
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
  sectionHeading: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: spacing.sm,
  },
  sectionTitle: { fontSize: 20, lineHeight: 26 },
  countSticker: {
    minHeight: 24,
    paddingHorizontal: spacing.sm,
    borderRadius: radius.full,
    borderWidth: 2,
    borderColor: memphis.ink,
    backgroundColor: memphis.yellow,
    color: memphis.ink,
    fontFamily: fontFamily.mono,
    fontSize: 12,
    lineHeight: 20,
    transform: [{ rotate: '-4deg' }],
  },
  card: {
    borderWidth: 2,
    borderRadius: 18,
    overflow: 'hidden',
  },
  band: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderBottomWidth: 2,
    borderBottomColor: memphis.ink,
  },
  bandTile: {
    width: 44,
    height: 44,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: memphis.ink,
    backgroundColor: memphis.paper,
    alignItems: 'center',
    justifyContent: 'center',
    transform: [{ rotate: '-4deg' }],
  },
  bandText: { flex: 1, minWidth: 120 },
  serviceName: {
    fontSize: 20,
    lineHeight: 24,
    fontFamily: fontFamily.display,
    color: memphis.ink,
  },
  bandDescription: {
    fontSize: 13,
    lineHeight: 18,
    fontFamily: fontFamily.medium,
    color: memphis.ink,
  },
  statusSticker: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radius.full,
    borderWidth: 2,
    borderColor: memphis.ink,
    fontSize: 12,
    fontFamily: fontFamily.semibold,
    overflow: 'hidden',
  },
  stickerLinked: {
    backgroundColor: memphis.ink,
    color: memphis.lime,
    transform: [{ rotate: '3deg' }],
  },
  stickerNotLinked: {
    backgroundColor: memphis.paper,
    color: memphis.ink,
    borderStyle: 'dashed',
  },
  stickerReady: { backgroundColor: memphis.paper, color: memphis.ink },
  cardBody: { padding: 14, gap: spacing.sm + 2 },
  scopes: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  scope: {
    paddingHorizontal: spacing.sm,
    paddingVertical: 3,
    borderRadius: 6,
    borderWidth: 1,
    fontSize: 12,
    fontFamily: fontFamily.mono,
  },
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
