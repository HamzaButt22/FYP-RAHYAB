// Primary and secondary buttons from design/specs/components.md: at least 48 dp tall, one clear label.
// `text` is the quieter, outlined button: it still looks like a button, never like a web link.

import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { useTheme } from '@/theme/ThemeProvider';
import { radius, space, touchMin } from '@/theme/tokens';
import { AppText } from './AppText';

interface Props {
  label: string;
  onPress: () => void;
  kind?: 'primary' | 'text';
  disabled?: boolean;
  accessibilityHint?: string;
  /** When the visible label alone is not enough, e.g. which item a "Turn off" button is for. */
  accessibilityLabel?: string;
  /** Waiting for the API: shows a small spinner beside the label and blocks a second press. */
  busy?: boolean;
}

export function Button({ label, onPress, kind = 'primary', disabled = false, accessibilityHint, accessibilityLabel, busy = false }: Props) {
  const { colors } = useTheme();
  const primary = kind === 'primary';
  const off = disabled || busy;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: off, busy }}
      accessibilityHint={accessibilityHint}
      accessibilityLabel={accessibilityLabel}
      disabled={off}
      onPress={onPress}
      style={({ pressed }) => [
        styles.base,
        primary
          ? { backgroundColor: colors.primary }
          : { backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1.5 },
        { opacity: busy ? 0.85 : disabled ? 0.5 : pressed ? 0.85 : 1 },
      ]}
    >
      {busy ? (
        <View style={styles.busyRow}>
          <ActivityIndicator size="small" color={primary ? colors.onPrimary : colors.primary} />
          <AppText variant="title" color={primary ? 'onPrimary' : 'primaryText'}>
            {label}
          </AppText>
        </View>
      ) : (
        <AppText variant="title" color={primary ? 'onPrimary' : 'primaryText'} align="center">
          {label}
        </AppText>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    minHeight: touchMin,
    borderRadius: radius.lg,
    paddingVertical: space[3],
    paddingHorizontal: space[5],
    justifyContent: 'center',
    // No alignItems: 'center': the label takes the full width (centred by textAlign), so Android never
    // measures it a little too narrow and clips its last word (seen on "Add your family's OK").
  },
  busyRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space[2] },
});
