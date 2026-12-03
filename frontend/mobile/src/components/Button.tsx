// Primary and secondary buttons from design/specs/components.md: at least 48 dp tall, one clear label.
// `text` is the quieter, outlined button: it still looks like a button, never like a web link.

import { Pressable, StyleSheet } from 'react-native';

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
}

export function Button({ label, onPress, kind = 'primary', disabled = false, accessibilityHint, accessibilityLabel }: Props) {
  const { colors } = useTheme();
  const primary = kind === 'primary';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      accessibilityHint={accessibilityHint}
      accessibilityLabel={accessibilityLabel}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.base,
        primary
          ? { backgroundColor: colors.primary }
          : { backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1.5 },
        { opacity: disabled ? 0.5 : pressed ? 0.85 : 1 },
      ]}
    >
      <AppText variant="title" color={primary ? 'onPrimary' : 'primaryText'} align="center">
        {label}
      </AppText>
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
});
