import { formatJson, summarizeRecord } from '@area/shared';
import { ChevronDown, ChevronRight } from 'lucide-react-native';
import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import {
  fontFamily,
  fontSize,
  minTouchTarget,
  radius,
  spacing,
  useTheme,
} from '../theme/theme';
import { SelectableText } from './SelectableText';

type CollapsibleProps = {
  title: string;
  /** Short text beside the title, such as "3 fields". */
  meta?: string;
  /** Tells apart headers with the same title, for screen readers only. */
  context?: string;
  /** One line shown under the header while closed. */
  preview?: string;
  defaultOpen?: boolean;
  testID?: string;
  children: ReactNode;
};

/**
 * A box with a 48dp header that shows or hides its content. The content is one
 * stop for TalkBack, after the header: loose text would be read before it, as
 * the text of the whole box, and be missed when the box is opened.
 */
export function Collapsible({
  title,
  meta,
  context,
  preview,
  defaultOpen = false,
  testID,
  children,
}: CollapsibleProps) {
  const { colors } = useTheme();
  const [open, setOpen] = useState(defaultOpen);
  const Chevron = open ? ChevronDown : ChevronRight;

  return (
    <View
      testID={testID}
      style={[
        styles.box,
        { borderColor: colors.cardBorder, backgroundColor: colors.surface },
      ]}
    >
      <Pressable
        testID={testID ? `${testID}-toggle` : undefined}
        onPress={() => setOpen(value => !value)}
        accessibilityRole="button"
        accessibilityLabel={[title, meta, context].filter(Boolean).join(', ')}
        accessibilityState={{ expanded: open }}
        style={({ pressed }) => [styles.header, pressed && styles.pressed]}
      >
        <Chevron size={18} color={colors.textMuted} />
        <Text style={[styles.title, { color: colors.text }]}>{title}</Text>
        {meta ? (
          <Text style={[styles.meta, { color: colors.textMuted }]}>{meta}</Text>
        ) : null}
      </Pressable>

      {open ? (
        <View
          accessible
          testID={testID ? `${testID}-body` : undefined}
          style={[
            styles.body,
            {
              backgroundColor: colors.surfaceMuted,
              borderTopColor: colors.cardBorder,
            },
          ]}
        >
          {children}
        </View>
      ) : preview ? (
        <Text
          accessible
          numberOfLines={1}
          style={[
            styles.preview,
            {
              color: colors.textMuted,
              backgroundColor: colors.surfaceMuted,
              borderTopColor: colors.cardBorder,
            },
          ]}
        >
          {preview}
        </Text>
      ) : null}
    </View>
  );
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** Collapsed JSON with a field count and a one-line preview; selectable when open. */
export function JsonBlock({
  title,
  context,
  data,
  emptyText,
  testID,
}: {
  title: string;
  context?: string;
  data: unknown;
  emptyText: string;
  testID?: string;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const empty =
    data === null ||
    data === undefined ||
    (isRecord(data) && Object.keys(data).length === 0);

  if (empty) {
    return (
      <View
        testID={testID}
        style={[styles.emptyRow, { borderColor: colors.cardBorder }]}
      >
        <Text style={[styles.title, { color: colors.text }]}>{title}</Text>
        <Text style={[styles.meta, { color: colors.textMuted }]}>
          {emptyText}
        </Text>
      </View>
    );
  }

  const meta = isRecord(data)
    ? t('common.fieldCount', { count: Object.keys(data).length })
    : undefined;
  const preview = isRecord(data)
    ? summarizeRecord(data)
    : (JSON.stringify(data) ?? '');

  return (
    <Collapsible
      testID={testID}
      title={title}
      context={context}
      meta={meta}
      preview={preview}
    >
      <SelectableText style={[styles.code, { color: colors.text }]}>
        {formatJson(data)}
      </SelectableText>
    </Collapsible>
  );
}

const styles = StyleSheet.create({
  box: { borderWidth: 1, borderRadius: radius.lg, overflow: 'hidden' },
  header: {
    minHeight: minTouchTarget,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.sm + 4,
  },
  title: { fontSize: fontSize.small, fontFamily: fontFamily.semibold },
  meta: { fontSize: fontSize.caption, fontFamily: fontFamily.mono },
  body: {
    borderTopWidth: 1,
    padding: spacing.sm + 4,
    gap: spacing.xs,
  },
  preview: {
    borderTopWidth: 1,
    paddingHorizontal: spacing.sm + 4,
    paddingVertical: spacing.sm,
    fontSize: fontSize.caption,
    fontFamily: fontFamily.mono,
  },
  code: { fontSize: fontSize.caption + 1, fontFamily: fontFamily.mono },
  emptyRow: {
    minHeight: minTouchTarget,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderRadius: radius.lg,
    paddingHorizontal: spacing.sm + 4,
    paddingVertical: spacing.sm,
    justifyContent: 'center',
    gap: 2,
  },
  pressed: { opacity: 0.7 },
});
