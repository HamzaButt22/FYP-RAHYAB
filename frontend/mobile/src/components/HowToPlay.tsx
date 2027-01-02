// "How to play" (FR-16): what to do in this game in a few short sentences, read aloud on request. Opens by itself
// before a student's first go at a game, and from the game menu and the Home card at any time.

import { useEffect, useState } from 'react';
import { Modal, ScrollView, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import type { GameId } from '@/game/status';
import { getKv } from '@/sync/runtime';
import { useTheme } from '@/theme/ThemeProvider';
import { radius, space } from '@/theme/tokens';
import { AppText } from './AppText';
import { Button } from './Button';
import { GameBanner, gameOf } from './GameBanner';
import { ListenButton } from './ListenButton';

const seenKey = (studentId: string, game: GameId) => `howto_seen:${studentId}:${game}`;

/** null while checking; true until the student has read this game's page once. */
export function useFirstHowTo(studentId: string, game: GameId | null): { first: boolean | null; read: () => void } {
  const [checked, setChecked] = useState<{ game: GameId; first: boolean } | null>(null);
  useEffect(() => {
    if (!game) return;
    let live = true;
    void getKv().then(
      (kv) => live && setChecked({ game, first: kv.get(seenKey(studentId, game)) !== true }),
      () => live && setChecked({ game, first: false }),
    );
    return () => {
      live = false;
    };
  }, [studentId, game]);
  return {
    first: !game ? false : checked?.game === game ? checked.first : null,
    read: () => {
      if (!game) return;
      setChecked({ game, first: false });
      void getKv().then((kv) => kv.set(seenKey(studentId, game), true)).catch(() => undefined);
    },
  };
}

export function HowToPlay({ game, onClose, closeLabel }: { game: GameId; onClose: () => void; closeLabel?: string }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const which = gameOf(game) as 'valley' | 'mela' | 'shehar';
  const goal = t(`howTo.${which}.goal`);
  const steps = t(`howTo.${which}.steps`, { returnObjects: true }) as unknown as string[];
  return (
    <Modal transparent visible animationType="fade" onRequestClose={onClose} supportedOrientations={['portrait', 'landscape']}>
      <View style={styles.fill}>
        <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]} accessibilityViewIsModal>
          <ScrollView contentContainerStyle={styles.body}>
            <View style={styles.banner} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
              <GameBanner game={which} />
            </View>
            <View style={styles.row}>
              <View style={styles.grow}>
                <AppText variant="label" color="secondaryText">
                  {t(`home.games.${which}.name`)}
                </AppText>
                <AppText variant="heading" accessibilityRole="header">
                  {t('howTo.title')}
                </AppText>
              </View>
              <ListenButton id={`howto:${game}`} text={[goal, ...steps].join(' ')} auto />
            </View>
            <AppText variant="title">{goal}</AppText>
            {steps.map((step, i) => (
              <View key={step} style={styles.row}>
                <View style={[styles.number, { backgroundColor: colors.accent }]}>
                  <AppText variant="title" color="onAccent">
                    {String(i + 1)}
                  </AppText>
                </View>
                <AppText style={styles.grow}>{step}</AppText>
              </View>
            ))}
          </ScrollView>
          <View style={styles.footer}>
            <Button label={closeLabel ?? t('howTo.close')} onPress={onClose} />
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: space[4], backgroundColor: 'rgba(0,0,0,0.5)' },
  card: { width: '100%', maxWidth: 520, maxHeight: '100%', borderWidth: 1, borderRadius: radius.xl },
  body: { padding: space[5], gap: space[3] },
  banner: { height: 96, borderRadius: radius.lg, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: space[3] },
  grow: { flex: 1 },
  number: { width: 36, height: 36, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  footer: { paddingHorizontal: space[5], paddingBottom: space[4] },
});
