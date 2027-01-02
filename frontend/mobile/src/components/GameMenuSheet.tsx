// The app's menu inside a full-screen game (FR-117, FR-118): how far the student is, then Resume, Home,
// Restart and Skip. Opened by the game's own menu button (contract 2.3.0 GameMenu).

import { useEffect, useRef, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import type { GameId, GameState } from '@/game/status';
import { useTheme } from '@/theme/ThemeProvider';
import { radius, space } from '@/theme/tokens';
import { AppText } from './AppText';
import { Button } from './Button';
import { GameBanner, gameOf } from './GameBanner';
import { ReadabilityBar } from './ReadabilityBar';

interface Props {
  game: GameId;
  read: () => Promise<GameState>;
  onResume: () => void;
  onHome: () => void;
  onHelp: () => void;
  onRestart: () => void;
  onSkip: () => void;
}

export function GameMenuSheet({ game, read, onResume, onHome, onHelp, onRestart, onSkip }: Props) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const { width, height } = useWindowDimensions();
  const wide = width > height; // a phone held sideways: no picture, and the buttons side by side
  const [state, setState] = useState<GameState | null>(null);
  const first = useRef(read);
  useEffect(() => {
    let live = true;
    void first.current().then((s) => live && setState(s), () => undefined);
    return () => {
      live = false;
    };
  }, []);
  return (
    <Modal transparent visible animationType="fade" onRequestClose={onResume} supportedOrientations={['portrait', 'landscape']}>
      <View style={styles.fill}>
        <Pressable
          style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(0,0,0,0.4)' }]}
          accessibilityRole="button"
          accessibilityLabel={t('games.resume')}
          onPress={onResume}
        />
        <View style={[styles.card, wide && styles.cardWide, { backgroundColor: colors.surface, borderColor: colors.border }]} accessibilityViewIsModal>
          <ScrollView contentContainerStyle={styles.body}>
            {wide ? null : (
              <View style={styles.banner} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
                <GameBanner game={gameOf(game)} />
              </View>
            )}
            <AppText variant="heading" accessibilityRole="header">
              {t(`home.games.${gameOf(game)}.name`)}
            </AppText>
            {state ? <ReadabilityBar share={state.percent / 100} label={t('games.percentDone', { pct: state.percent })} /> : null}
            <View style={[styles.buttons, wide && styles.wide]}>
              {[
                { label: t('games.resume'), onPress: onResume, main: true },
                { label: t('howTo.title'), onPress: onHelp },
                { label: t('play.home'), onPress: onHome, hint: t('play.homeHint') },
                ...(state && state.status !== 'completed'
                  ? [
                      { label: t('games.skip'), onPress: onSkip, hint: t('games.skipHint') },
                      { label: t('games.restart'), onPress: onRestart },
                    ]
                  : []),
              ].map((b) => (
                <View key={b.label} style={wide && styles.half}>
                  <Button kind={'main' in b ? 'primary' : 'text'} label={b.label} accessibilityHint={'hint' in b ? b.hint : undefined} onPress={b.onPress} />
                </View>
              ))}
            </View>
            {state && state.status !== 'completed' ? (
              <AppText variant="label" color="muted">
                {t('games.skipHint')}
              </AppText>
            ) : null}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: space[4] },
  card: { width: '100%', maxWidth: 420, maxHeight: '100%', borderWidth: 1, borderRadius: radius.xl },
  cardWide: { maxWidth: 600 },
  buttons: { gap: space[3] },
  wide: { flexDirection: 'row', flexWrap: 'wrap' },
  half: { flexBasis: '45%', flexGrow: 1 },
  body: { padding: space[5], gap: space[3] },
  banner: { height: 96, borderRadius: radius.lg, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
});
