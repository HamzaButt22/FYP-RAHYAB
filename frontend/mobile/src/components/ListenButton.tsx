// The speaker button for read-aloud (FR-96, design/specs/accessibility.md §2): tap to hear the text with the
// phone's own English voice, tap again to stop. With `auto`, the text also reads itself when auto-read is on
// (FR-97). `size` and `colors` let the games draw it in their own look.

import { CircleStop, Volume2 } from 'lucide-react-native';
import { Pressable, StyleSheet, type StyleProp, type ViewStyle } from 'react-native';
import { useTranslation } from 'react-i18next';

import { useSettings } from '@/settings/SettingsProvider';
import { useReading } from '@/speech/reader';
import { useAutoRead } from '@/speech/useAutoRead';
import { useReadAloud } from '@/speech/useReadAloud';
import { useTheme } from '@/theme/ThemeProvider';
import { radius, touchMin } from '@/theme/tokens';

interface Props {
  /** Unique for this text on screen; the same id stops a reading that is going. */
  id: string;
  text: string;
  auto?: boolean;
  size?: number;
  look?: { bg: string; fg: string; activeBg: string; activeFg: string };
  style?: StyleProp<ViewStyle>;
}

export function ListenButton({ id, text, auto = false, size = touchMin, look, style }: Props) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const reading = useReading(id) >= 0;
  const { effective } = useSettings();
  useAutoRead(id, text, auto);
  const press = useReadAloud(id, text);

  if (!effective.readAloud) return null; // the student turned speaker buttons off (FR-97)
  const c = look ?? { bg: colors.sunken, fg: colors.text, activeBg: colors.secondary, activeFg: colors.onSecondary };
  const Icon = reading ? CircleStop : Volume2;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={reading ? t('listen.stop') : t('listen.start')}
      accessibilityState={{ selected: reading }}
      hitSlop={Math.max(0, (touchMin - size) / 2)}
      onPress={press}
      style={[styles.button, { width: size, height: size, backgroundColor: reading ? c.activeBg : c.bg }, style]}
    >
      <Icon color={reading ? c.activeFg : c.fg} size={size * 0.5} accessibilityElementsHidden importantForAccessibility="no" />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: { borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
});
