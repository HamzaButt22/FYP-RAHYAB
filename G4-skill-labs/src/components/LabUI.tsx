import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View, type TextStyle, type ViewStyle } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ArrowLeft, CheckCircle2, Sparkles } from 'lucide-react-native';

import { t } from '@/i18n';
import { useTheme } from '@/theme/ThemeProvider';
import { radius, space, touchMin } from '@/theme/tokens';

export function LabScreen({
  title,
  badge,
  showBack = true,
  headerRight,
  children,
}: {
  title: string;
  badge?: string;
  showBack?: boolean;
  headerRight?: ReactNode;
  children: ReactNode;
}) {
  const { colors } = useTheme();

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.bg }]}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={styles.inner}>
          <View style={styles.headerRow}>
            {showBack ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('app.backHome')}
                onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
                style={({ pressed }) => [
                  styles.backBtn,
                  {
                    backgroundColor: pressed ? colors.sunken : colors.surface,
                    borderColor: colors.border,
                  },
                ]}
              >
                <ArrowLeft size={18} color={colors.text} />
                <Text style={[styles.labelText, { color: colors.text }]}>{t('app.backHome')}</Text>
              </Pressable>
            ) : (
              <View />
            )}
            {headerRight}
          </View>

          {badge ? (
            <View style={[styles.badgePill, { backgroundColor: colors.sunken, borderColor: colors.border }]}>
              <Text style={[styles.captionText, { color: colors.secondaryText }]}>{badge}</Text>
            </View>
          ) : null}

          <Text accessibilityRole="header" style={[styles.titleText, { color: colors.text }]}>
            {title}
          </Text>

          <View style={styles.contentStack}>{children}</View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

export function Card({
  children,
  tone = 'default',
  style,
}: {
  children: ReactNode;
  tone?: 'default' | 'sunken' | 'success' | 'danger' | 'accent';
  style?: ViewStyle;
}) {
  const { colors } = useTheme();
  const bgMap = {
    default: colors.surface,
    sunken: colors.sunken,
    success: colors.surface,
    danger: colors.surface,
    accent: colors.sunken,
  };
  const borderMap = {
    default: colors.border,
    sunken: colors.border,
    success: colors.success,
    danger: colors.danger,
    accent: colors.accent,
  };

  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: bgMap[tone],
          borderColor: borderMap[tone],
          borderWidth: tone === 'success' || tone === 'danger' || tone === 'accent' ? 2 : 1,
        },
        style,
      ]}
    >
      {children}
    </View>
  );
}

export function ActionButton({
  label,
  onPress,
  kind = 'primary',
  disabled = false,
  accessibilityLabel,
}: {
  label: string;
  onPress: () => void;
  kind?: 'primary' | 'secondary' | 'outline';
  disabled?: boolean;
  accessibilityLabel?: string;
}) {
  const { colors } = useTheme();
  const bg =
    kind === 'primary' ? colors.primary : kind === 'secondary' ? colors.secondary : colors.surface;
  const fg =
    kind === 'primary' ? colors.onPrimary : kind === 'secondary' ? colors.onSecondary : colors.text;
  const border = kind === 'outline' ? colors.border : bg;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.btn,
        {
          backgroundColor: bg,
          borderColor: border,
          opacity: disabled ? 0.45 : pressed ? 0.85 : 1,
        },
      ]}
    >
      <Text style={[styles.btnText, { color: fg }]}>{label}</Text>
    </Pressable>
  );
}

export function MeterBar({
  label,
  value,
  max = 100,
  tone = 'secondary',
  suffix = '%',
}: {
  label: string;
  value: number;
  max?: number;
  tone?: 'primary' | 'secondary' | 'success' | 'accent';
  suffix?: string;
}) {
  const { colors } = useTheme();
  const fill = Math.max(0, Math.min(100, (value / max) * 100));
  const fillColor = colors[tone];

  return (
    <View
      style={styles.meterWrap}
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      accessibilityValue={{ min: 0, max, now: value }}
    >
      <View style={styles.meterHead}>
        <Text style={[styles.labelText, { color: colors.text }]}>{label}</Text>
        <Text style={[styles.captionText, { color: colors.muted }]}>
          {value}
          {suffix}
        </Text>
      </View>
      <View style={[styles.track, { backgroundColor: colors.sunken }]}>
        <View style={[styles.trackFill, { width: `${fill}%`, backgroundColor: fillColor }]} />
      </View>
    </View>
  );
}

export function FeedbackBanner({
  kind,
  message,
  onContinue,
  continueLabel,
}: {
  kind: 'success' | 'danger' | 'info';
  message: string;
  onContinue?: () => void;
  continueLabel?: string;
}) {
  const { colors } = useTheme();
  const toneColor = kind === 'success' ? colors.success : kind === 'danger' ? colors.danger : colors.secondary;

  return (
    <Card tone={kind === 'info' ? 'accent' : kind}>
      <View style={styles.feedbackRow}>
        {kind === 'success' ? (
          <CheckCircle2 size={20} color={toneColor} />
        ) : (
          <Sparkles size={20} color={toneColor} />
        )}
        <Text style={[styles.bodyText, { color: colors.text, flex: 1 }]}>{message}</Text>
      </View>
      {onContinue ? (
        <View style={{ marginTop: space[3] }}>
          <ActionButton
            label={continueLabel ?? t('app.backHome')}
            kind="secondary"
            onPress={onContinue}
          />
        </View>
      ) : null}
    </Card>
  );
}

export function BodyText({ children, muted = false, style }: { children: ReactNode; muted?: boolean; style?: TextStyle }) {
  const { colors } = useTheme();
  return <Text style={[styles.bodyText, { color: muted ? colors.muted : colors.text }, style]}>{children}</Text>;
}

export function HeadingText({ children }: { children: ReactNode }) {
  const { colors } = useTheme();
  return (
    <Text accessibilityRole="header" style={[styles.headingText, { color: colors.text }]}>
      {children}
    </Text>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { padding: space[4], paddingBottom: space[6] },
  inner: { width: '100%', maxWidth: 760, alignSelf: 'center', gap: space[3] },
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  backBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[2],
    minHeight: touchMin,
    paddingHorizontal: space[3],
    borderRadius: radius.pill,
    borderWidth: 1,
  },
  badgePill: {
    alignSelf: 'flex-start',
    paddingHorizontal: space[3],
    paddingVertical: space[1],
    borderRadius: radius.pill,
    borderWidth: 1,
  },
  titleText: { fontSize: 26, fontWeight: '800', letterSpacing: -0.4 },
  headingText: { fontSize: 18, fontWeight: '700' },
  bodyText: { fontSize: 15, lineHeight: 22 },
  labelText: { fontSize: 14, fontWeight: '700' },
  captionText: { fontSize: 12, fontWeight: '700', letterSpacing: 0.3 },
  contentStack: { gap: space[3], marginTop: space[1] },
  card: { padding: space[4], borderRadius: radius.lg, gap: space[2] },
  btn: {
    minHeight: touchMin,
    borderRadius: radius.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: space[4],
    paddingVertical: space[2],
  },
  btnText: { fontSize: 15, fontWeight: '700' },
  meterWrap: { gap: space[1] },
  meterHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  track: { height: 10, borderRadius: radius.pill, overflow: 'hidden' },
  trackFill: { height: 10, borderRadius: radius.pill },
  feedbackRow: { flexDirection: 'row', alignItems: 'flex-start', gap: space[2] },
});
