import { router, type Href } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState, type ReactNode } from 'react';
import {
  AccessibilityInfo,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type PressableProps,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ArrowLeft, Award, CheckCircle2, Lock, Sparkles } from 'lucide-react-native';

import { type LabId, type RadarKey, type TownUpgradeId, badgeTier, isLevelOpen } from '@/labs/engine/progression';
import { t } from '@/labs/t';
import { hapticError, hapticSuccess, hapticTap } from '@/labs/services/feedback';
import { useLabs } from '@/labs/state/LabStore';
import { GAME_THEMES } from '@/labs/theme/games';
import { GameThemeScope, useTheme } from '@/labs/theme/ThemeProvider';
import { radius, space, touchMin } from '@/labs/theme/tokens';

/** Pressable that gives a light haptic tick (if the student has vibration on). */
export function Tap({ onPress, ...rest }: PressableProps) {
  return (
    <Pressable
      {...rest}
      onPress={(e) => {
        hapticTap();
        onPress?.(e);
      }}
    />
  );
}

export function LabScreen({ labId, ...props }: LabScreenProps & { labId?: LabId }) {
  const theme = labId ? GAME_THEMES[labId] : undefined;
  if (!theme) return <LabScreenBody {...props} />;
  return (
    <GameThemeScope theme={theme}>
      <LabScreenBody {...props} />
    </GameThemeScope>
  );
}

interface LabScreenProps {
  title: string;
  badge?: string;
  showBack?: boolean;
  /** The hub: the back button leaves Skill Labs instead of going to the hub. */
  exit?: boolean;
  headerRight?: ReactNode;
  children: ReactNode;
}

function LabScreenBody({ title, badge, showBack = true, exit = false, headerRight, children }: LabScreenProps) {
  const { colors, scheme } = useTheme();
  const backLabel = t(exit ? 'app.back' : 'app.backHome');
  const fallback = (exit ? '/explore' : '/labs') as Href; // '/labs/index' in Windows-made route types

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.bg }]}>
      <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={styles.inner}>
          <View style={styles.headerRow}>
            {showBack ? (
              <Tap
                accessibilityRole="button"
                accessibilityLabel={backLabel}
                onPress={() => (router.canGoBack() ? router.back() : router.replace(fallback))}
                style={({ pressed }) => [
                  styles.backBtn,
                  { backgroundColor: pressed ? colors.sunken : colors.surface, borderColor: colors.border },
                ]}
              >
                <ArrowLeft size={18} color={colors.text} />
                <Text style={[styles.labelText, { color: colors.text }]}>{backLabel}</Text>
              </Tap>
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
  const bg = kind === 'primary' ? colors.primary : kind === 'secondary' ? colors.secondary : colors.surface;
  const fg = kind === 'primary' ? colors.onPrimary : kind === 'secondary' ? colors.onSecondary : colors.text;
  const border = kind === 'outline' ? colors.border : bg;

  return (
    <Tap
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.btn,
        { backgroundColor: bg, borderColor: border, opacity: disabled ? 0.45 : pressed ? 0.85 : 1 },
      ]}
    >
      <Text style={[styles.btnText, { color: fg }]}>{label}</Text>
    </Tap>
  );
}

/** valueText replaces the number when the value is an ability (bands, never numbers). */
export function MeterBar({
  label,
  value,
  max = 100,
  tone = 'secondary',
  suffix = '%',
  valueText,
}: {
  label: string;
  value: number;
  max?: number;
  tone?: 'primary' | 'secondary' | 'success' | 'accent' | 'danger';
  suffix?: string;
  valueText?: string;
}) {
  const { colors } = useTheme();
  const fill = Math.max(0, Math.min(100, (value / max) * 100));
  const shown = valueText ?? `${value}${suffix}`;

  return (
    <View
      style={styles.meterWrap}
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      accessibilityValue={valueText ? { text: valueText } : { min: 0, max, now: value }}
    >
      <View style={styles.meterHead}>
        <Text style={[styles.labelText, { color: colors.text, flex: 1 }]}>{label}</Text>
        <Text style={[styles.captionText, { color: colors.muted }]}>{shown}</Text>
      </View>
      <View style={[styles.track, { backgroundColor: colors.sunken }]}>
        <View style={[styles.trackFill, { width: `${fill}%`, backgroundColor: colors[tone] }]} />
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

  useEffect(() => {
    if (kind === 'success') hapticSuccess();
    if (kind === 'danger') hapticError();
    AccessibilityInfo.announceForAccessibility(message);
  }, [kind, message]);

  return (
    <Card tone={kind === 'info' ? 'accent' : kind}>
      <View style={styles.feedbackRow} accessibilityLiveRegion="polite">
        {kind === 'success' ? <CheckCircle2 size={20} color={toneColor} /> : <Sparkles size={20} color={toneColor} />}
        <Text style={[styles.bodyText, { color: colors.text, flex: 1 }]}>{message}</Text>
      </View>
      {onContinue ? (
        <View style={{ marginTop: space[3] }}>
          <ActionButton label={continueLabel ?? t('app.backHome')} kind="secondary" onPress={onContinue} />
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

/** Frame for a game's SVG board; the label tells a screen reader what the picture shows. */
export function Board({ label, children }: { label: string; children: ReactNode }) {
  const { colors } = useTheme();
  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={label}
      style={[styles.board, { backgroundColor: colors.sunken, borderColor: colors.border }]}
    >
      {children}
    </View>
  );
}

/** Level state for one lab: which level is showing, which are cleared, and how to record a win. */
export function useLabLevels(labId: LabId, count: number) {
  const { growth, clearLevel } = useLabs();
  const cleared = growth.completedLevels[labId] ?? [];
  const firstOpen = Array.from({ length: count }, (_, i) => i).find((i) => !cleared.includes(i)) ?? 0;
  const [index, setIndex] = useState(firstOpen);
  return {
    index,
    count,
    cleared,
    setIndex,
    isLast: index === count - 1,
    win: (gains: Partial<Record<RadarKey, number>>, upgrade: TownUpgradeId) =>
      clearLevel(labId, index, count, gains, upgrade),
  };
}

export function LevelPicker({
  levels,
  onPick,
  titles,
}: {
  levels: ReturnType<typeof useLabLevels>;
  onPick: (index: number) => void;
  titles?: string[];
}) {
  const { colors } = useTheme();
  const tier = badgeTier(levels.cleared.length, levels.count);

  return (
    <Card>
      <View style={styles.levelHead}>
        <Text style={[styles.labelText, { color: colors.text }]}>
          {t('levels.progress', { done: levels.cleared.length, total: levels.count })}
        </Text>
        {tier !== 'none' ? (
          <View
            accessible
            accessibilityLabel={t('levels.badgeA11y', { badge: t(`levels.badges.${tier}`) })}
            style={[styles.badgeChip, { backgroundColor: colors.accent }]}
          >
            <Award size={14} color={colors.onAccent} />
            <Text style={[styles.captionText, { color: colors.onAccent }]}>{t(`levels.badges.${tier}`)}</Text>
          </View>
        ) : null}
      </View>
      <View style={styles.levelRow}>
        {Array.from({ length: levels.count }, (_, i) => {
          const open = isLevelOpen(levels.cleared, i);
          const done = levels.cleared.includes(i);
          const active = i === levels.index;
          const name = titles?.[i] ? `: ${titles[i]}` : '';
          return (
            <Tap
              key={i}
              accessibilityRole="tab"
              accessibilityLabel={
                open
                  ? `${t('levels.level', { n: i + 1 })}${name}${done ? `, ${t('levels.cleared')}` : ''}`
                  : `${t('levels.level', { n: i + 1 })}, ${t('levels.locked')}`
              }
              accessibilityState={{ selected: active, disabled: !open }}
              disabled={!open}
              onPress={() => onPick(i)}
              style={[
                styles.levelChip,
                {
                  backgroundColor: active ? colors.primary : done ? colors.sunken : colors.surface,
                  borderColor: active ? colors.primary : done ? colors.success : colors.border,
                  opacity: open ? 1 : 0.5,
                },
              ]}
            >
              {open ? (
                <Text style={[styles.levelNum, { color: active ? colors.onPrimary : colors.text }]}>{i + 1}</Text>
              ) : (
                <Lock size={14} color={colors.muted} />
              )}
              {done && !active ? <CheckCircle2 size={12} color={colors.success} /> : null}
            </Tap>
          );
        })}
      </View>
    </Card>
  );
}

/** Shown after a win: next level, or the badge when the last level is done. */
export function WinBanner({
  message,
  levels,
  onNext,
}: {
  message: string;
  levels: ReturnType<typeof useLabLevels>;
  onNext: () => void;
}) {
  const finished = levels.isLast;
  return (
    <FeedbackBanner
      kind="success"
      message={finished ? `${message} ${t('levels.allDone')}` : message}
      onContinue={finished ? () => router.back() : onNext}
      continueLabel={finished ? t('app.backHome') : t('levels.next')}
    />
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
  btnText: { fontSize: 15, fontWeight: '700', textAlign: 'center' },
  meterWrap: { gap: space[1] },
  meterHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: space[2] },
  track: { height: 10, borderRadius: radius.pill, overflow: 'hidden' },
  trackFill: { height: 10, borderRadius: radius.pill },
  feedbackRow: { flexDirection: 'row', alignItems: 'flex-start', gap: space[2] },
  board: { borderRadius: radius.lg, borderWidth: 1, overflow: 'hidden', alignItems: 'center' },
  levelHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: space[2] },
  badgeChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: space[2],
    paddingVertical: 4,
    borderRadius: radius.pill,
  },
  levelRow: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2] },
  levelChip: {
    width: touchMin,
    height: touchMin,
    borderRadius: radius.md,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  levelNum: { fontSize: 17, fontWeight: '800' },
});
