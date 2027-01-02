// Home's "Play this week" card (S-07): a banner picture and the name of the game this step plays, where the
// student is in the week, and one Play/Continue button. The game comes from the week plan's current step.

import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { useTheme } from '@/theme/ThemeProvider';
import { radius, space } from '@/theme/tokens';
import { AppText } from './AppText';
import { Button } from './Button';
import { GameBanner, gameOf } from './GameBanner';

// The banner grows with the card on tablets: 150 on a phone, at most 240.
const bannerHeight = (width: number) => Math.round(Math.min(Math.max(width * 0.42, 150), 240));

interface Props {
  /** The step's module id from the week plan. */
  module: string;
  /** "Week 2" or "Practice week". */
  weekLabel: string;
  step: number;
  steps: number;
  minutesLeft: number;
  /** This game was begun before: the card offers Resume and Restart. */
  started: boolean;
  onPress: () => void;
  onRestart?: () => void;
  onSkip?: () => void;
  onHowTo?: () => void;
}

export function PlayCard({ module, weekLabel, step, steps, minutesLeft, started, onPress, onRestart, onSkip, onHowTo }: Props) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const [width, setWidth] = useState(0);
  const game = gameOf(module);
  const name = t(`home.games.${game}.name`);

  return (
    <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      <View
        style={[styles.banner, { backgroundColor: colors.sunken, height: bannerHeight(width) }]}
        onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        <GameBanner game={game} />
        <View style={[styles.chip, { backgroundColor: colors.accent }]}>
          <AppText variant="caption" color="onAccent">
            {t('home.playTitle')}
          </AppText>
        </View>
      </View>

      <View style={styles.body}>
        <AppText variant="heading" accessibilityRole="header">
          {name}
        </AppText>
        <AppText color="muted">{t(`home.games.${game}.about`)}</AppText>
        <AppText variant="label" color="secondaryText">
          {t('home.playMeta', { week: weekLabel, n: step, total: steps, min: minutesLeft })}
        </AppText>
        <Button
          label={started ? t('games.resume') : t('home.start')}
          accessibilityLabel={t(started ? 'games.resumeName' : 'home.startGame', { name })}
          onPress={onPress}
        />
        {onHowTo ? <Button kind="text" label={t('howTo.title')} accessibilityLabel={t('howTo.titleName', { name })} onPress={onHowTo} /> : null}
        {started && onRestart ? (
          <Button kind="text" label={t('games.restart')} accessibilityLabel={t('games.restartName', { name })} onPress={onRestart} />
        ) : null}
        {onSkip ? (
          <Button
            kind="text"
            label={t('games.skip')}
            accessibilityLabel={t('games.skipName', { name })}
            accessibilityHint={t('games.skipHint')}
            onPress={onSkip}
          />
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: radius.xl, overflow: 'hidden' },
  banner: { alignItems: 'center', justifyContent: 'center' },
  chip: {
    position: 'absolute',
    top: space[3],
    left: space[3],
    paddingHorizontal: space[3],
    paddingVertical: space[1],
    borderRadius: radius.pill,
  },
  body: { padding: space[4], gap: space[2] },
});
