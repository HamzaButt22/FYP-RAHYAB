// The 4-digit PIN pad of S-19: four dots that fill as numbers are typed, and a 3-column keypad with a delete key.
// The pad keeps the typed numbers itself and hands over a whole PIN: with the numbers in the page's state, quick
// taps on a slow phone arrived before the page was drawn again and some were lost.
// Each key has its own label for TalkBack; the dots announce how many numbers are typed, never which ones.

import { Delete } from 'lucide-react-native';
import { useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { AppText } from '@/components/AppText';
import { PIN_LENGTH } from '@/state/pin';
import { useTheme } from '@/theme/ThemeProvider';
import { radius, space, touchMin } from '@/theme/tokens';

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'del'] as const;

export function PinPad({ onDone, disabled = false }: { onDone: (pin: string) => void; disabled?: boolean }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const digits = useRef('');
  const [count, setCount] = useState(0);
  const press = (key: string) => {
    const typed = key === 'del' ? digits.current.slice(0, -1) : digits.current + key;
    const whole = typed.length === PIN_LENGTH;
    digits.current = whole ? '' : typed;
    setCount(digits.current.length);
    if (whole) onDone(typed);
  };
  return (
    <View style={styles.wrap}>
      <View
        style={styles.dots}
        accessible
        accessibilityLabel={t('profiles.typed', { count, total: PIN_LENGTH })}
        accessibilityLiveRegion="polite"
      >
        {Array.from({ length: PIN_LENGTH }, (_, i) => (
          <View
            key={i}
            style={[styles.dot, { borderColor: colors.text, backgroundColor: i < count ? colors.text : 'transparent' }]}
          />
        ))}
      </View>
      <View style={styles.grid}>
        {KEYS.map((key, i) =>
          key === '' ? (
            <View key={i} style={styles.blank} />
          ) : (
            <Pressable
              key={i}
              disabled={disabled}
              onPress={() => press(key)}
              accessibilityRole="button"
              accessibilityLabel={key === 'del' ? t('profiles.deleteDigit') : key}
              accessibilityState={{ disabled }}
              style={({ pressed }) => [
                styles.key,
                { backgroundColor: pressed ? colors.sunken : colors.surface, borderColor: colors.border, opacity: disabled ? 0.5 : 1 },
              ]}
            >
              {key === 'del' ? (
                <Delete color={colors.text} size={24} accessibilityElementsHidden importantForAccessibility="no" />
              ) : (
                <AppText variant="heading">{key}</AppText>
              )}
            </Pressable>
          ),
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: 'center', gap: space[5] },
  dots: { flexDirection: 'row', gap: space[4], paddingVertical: space[2] },
  dot: { width: 16, height: 16, borderRadius: radius.pill, borderWidth: 2 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', width: 3 * 76 + 2 * space[3], gap: space[3] },
  blank: { width: 76, height: 64 },
  key: {
    width: 76,
    height: 64,
    minHeight: touchMin,
    borderRadius: radius.lg,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
