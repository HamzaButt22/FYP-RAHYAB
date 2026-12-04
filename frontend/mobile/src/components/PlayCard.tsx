// Home's "Play this week" card (S-07): a banner picture and the name of the game this step plays, where the
// student is in the week, and one Play/Continue button. The game comes from the week plan's current step.

import { useState } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { useTheme } from '@/theme/ThemeProvider';
import { radius, space } from '@/theme/tokens';
import { AppText } from './AppText';
import { Button } from './Button';
import { SheharBanner } from './SheharBanner';
import { ValleyBanner } from './ValleyBanner';

const MELA_BANNER = require('../../assets/mela/images/backgrounds/bg_menu_dusk.webp');
const HUDHUD = {
  light: require('../../assets/brand/hudhud-messenger.png'),
  dark: require('../../assets/brand/hudhud-messenger-dark.png'),
};
// The banner grows with the card on tablets: 150 on a phone, at most 240.
const bannerHeight = (width: number) => Math.round(Math.min(Math.max(width * 0.42, 150), 240));

export type Game = 'valley' | 'mela' | 'shehar' | 'practice';
const GAMES: Record<string, Game> = { 'valley-explorer': 'valley', 'apna-mela': 'mela', 'naya-shehar': 'shehar' };
export const gameOf = (module: string): Game => GAMES[module] ?? 'practice';

interface Props {
  /** The step's module id from the week plan. */
  module: string;
  /** "Week 2" or "Practice week". */
  weekLabel: string;
  step: number;
  steps: number;
  minutesLeft: number;
  started: boolean;
  onPress: () => void;
}

export function PlayCard({ module, weekLabel, step, steps, minutesLeft, started, onPress }: Props) {
  const { t } = useTranslation();
  const { colors, scheme } = useTheme();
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
        {game === 'valley' ? <ValleyBanner /> : null}
        {game === 'shehar' ? <SheharBanner /> : null}
        {game === 'mela' ? <Image source={MELA_BANNER} style={styles.fill} resizeMode="cover" /> : null}
        {game === 'practice' ? (
          <Image source={scheme === 'dark' ? HUDHUD.dark : HUDHUD.light} style={styles.mascot} resizeMode="contain" />
        ) : null}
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
          label={started ? t('home.continue') : t('home.start')}
          accessibilityLabel={t(started ? 'home.continueGame' : 'home.startGame', { name })}
          onPress={onPress}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: radius.xl, overflow: 'hidden' },
  banner: { alignItems: 'center', justifyContent: 'center' },
  fill: { ...StyleSheet.absoluteFill, width: '100%', height: '100%' },
  mascot: { width: 160, height: 116 },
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
