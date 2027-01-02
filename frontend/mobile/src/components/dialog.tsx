// The app's own pop-up (never Android's grey box): Hudhud, a title, a sentence and up to three buttons, in the
// student's colours, text size and contrast. `showDialog` has the shape of React Native's Alert.alert, so any
// screen or helper can ask without holding state; DialogHost (app/_layout.tsx) draws it. The back button and a
// tap outside answer with the `cancel` button, so nothing is ever lost by accident.

import { useEffect, useState } from 'react';
import { Image, Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { useTheme } from '@/theme/ThemeProvider';
import { radius, space } from '@/theme/tokens';
import { AppText } from './AppText';
import { Button } from './Button';

export type DialogButton = { text: string; style?: 'default' | 'cancel' | 'destructive'; onPress?: () => void };
type Dialog = { title: string; body?: string; buttons: DialogButton[] };

const HUDHUD = {
  light: require('../../assets/brand/hudhud-messenger.png'),
  dark: require('../../assets/brand/hudhud-messenger-dark.png'),
};

let show: ((d: Dialog) => void) | null = null;

export function showDialog(title: string, body?: string, buttons: DialogButton[] = []): void {
  show?.({ title, body, buttons });
}

export function DialogHost() {
  const { t } = useTranslation();
  const { colors, scheme } = useTheme();
  const [dialog, setDialog] = useState<Dialog | null>(null);
  useEffect(() => {
    show = setDialog;
    return () => {
      show = null;
    };
  }, []);
  if (!dialog) return null;

  const buttons = dialog.buttons.length ? dialog.buttons : [{ text: t('common.ok') }];
  const press = (b: DialogButton | undefined) => {
    setDialog(null);
    b?.onPress?.();
  };
  const dismiss = () => press(buttons.find((b) => b.style === 'cancel'));
  // The button that goes ahead comes first and is filled; the way back is the quiet one below it.
  const ordered = [...buttons.filter((b) => b.style !== 'cancel'), ...buttons.filter((b) => b.style === 'cancel')];
  return (
    <Modal transparent visible animationType="fade" onRequestClose={dismiss} supportedOrientations={['portrait', 'landscape']}>
      <View style={styles.fill}>
        <Pressable
          style={[StyleSheet.absoluteFill, styles.shade]}
          accessibilityRole="button"
          accessibilityLabel={buttons.find((b) => b.style === 'cancel')?.text ?? t('common.close')}
          onPress={dismiss}
        />
        <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]} accessibilityViewIsModal>
          <ScrollView contentContainerStyle={styles.body}>
            <Image
              source={scheme === 'dark' ? HUDHUD.dark : HUDHUD.light}
              style={styles.mascot}
              resizeMode="contain"
              accessibilityElementsHidden
              importantForAccessibility="no"
            />
            <AppText variant="heading" align="center" accessibilityRole="header" accessibilityLiveRegion="assertive">
              {dialog.title}
            </AppText>
            {dialog.body ? (
              <AppText color="muted" align="center">
                {dialog.body}
              </AppText>
            ) : null}
            {ordered.map((b) => (
              <Button key={b.text} kind={b.style === 'cancel' ? 'text' : 'primary'} label={b.text} onPress={() => press(b)} />
            ))}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: space[4] },
  shade: { backgroundColor: 'rgba(0,0,0,0.5)' },
  card: { width: '100%', maxWidth: 420, maxHeight: '100%', borderWidth: 1, borderRadius: radius.xl },
  body: { padding: space[5], gap: space[3] },
  mascot: { width: 96, height: 68, alignSelf: 'center' },
});
