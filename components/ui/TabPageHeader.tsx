import { type ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { useLayout } from '@/src/hooks/useLayout';
import { useColors } from '@/src/theme/ThemeProvider';

/** Shared tab-root header: accent kicker + title (+ optional hint / trailing). */
export function TabPageHeader({
  kicker,
  title,
  hint,
  trailing,
  titleLines = 2,
  hintLines = 2,
}: {
  kicker?: string;
  title: string;
  hint?: string;
  trailing?: ReactNode;
  /** Set to 0 to show the full line. */
  titleLines?: number;
  hintLines?: number;
}) {
  const { rtlText, row } = useLayout();
  const colors = useColors();

  return (
    <View style={[styles.top, row]}>
      <View style={styles.copy}>
        {kicker ? (
          <Text style={[styles.kicker, rtlText, { color: colors.accent }]}>
            {kicker}
          </Text>
        ) : null}
        <Text style={[styles.title, rtlText, { color: colors.text }]} numberOfLines={titleLines || undefined}>
          {title}
        </Text>
        {hint ? (
          <Text style={[styles.hint, rtlText, { color: colors.textMuted }]} numberOfLines={hintLines || undefined}>
            {hint}
          </Text>
        ) : null}
      </View>
      {trailing}
    </View>
  );
}

const styles = StyleSheet.create({
  top: { alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 },
  copy: { flex: 1, minWidth: 0, gap: 2 },
  kicker: { fontSize: 13, fontWeight: '800', fontFamily: 'Cairo_800ExtraBold', lineHeight: 24 },
  title: { fontSize: 22, fontWeight: '800', fontFamily: 'Cairo_800ExtraBold', lineHeight: 34 },
  hint: { fontSize: 13, fontFamily: 'Cairo_400Regular', lineHeight: 22, marginTop: 2 },
});
