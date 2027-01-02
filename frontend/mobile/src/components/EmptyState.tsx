// A friendly "nothing here yet" card: Hudhud, a title, one line on what comes next, and at most two buttons.

import { Image, StyleSheet, View } from 'react-native';

import { useTheme } from '@/theme/ThemeProvider';
import { radius, space } from '@/theme/tokens';
import { AppText } from './AppText';
import { Button } from './Button';

const HUDHUD = {
  light: require('../../assets/brand/hudhud-messenger.png'),
  dark: require('../../assets/brand/hudhud-messenger-dark.png'),
};

interface Props {
  title: string;
  body?: string;
  action?: { label: string; onPress: () => void; hint?: string };
  /** A quieter second way on, e.g. back to Home. */
  second?: { label: string; onPress: () => void };
}

export function EmptyState({ title, body, action, second }: Props) {
  const { colors, scheme } = useTheme();
  return (
    <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      <Image
        source={scheme === 'dark' ? HUDHUD.dark : HUDHUD.light}
        style={styles.mascot}
        resizeMode="contain"
        accessibilityElementsHidden
        importantForAccessibility="no"
      />
      <AppText variant="heading" align="center" accessibilityRole="header">
        {title}
      </AppText>
      {body ? (
        <AppText color="muted" align="center">
          {body}
        </AppText>
      ) : null}
      {action ? (
        <View style={styles.action}>
          <Button label={action.label} accessibilityHint={action.hint} onPress={action.onPress} />
        </View>
      ) : null}
      {second ? <Button kind="text" label={second.label} onPress={second.onPress} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: radius.xl, padding: space[5], gap: space[3] },
  mascot: { width: 140, height: 100, alignSelf: 'center' },
  action: { marginTop: space[2] },
});
