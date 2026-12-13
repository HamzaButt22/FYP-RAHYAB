// While the app waits for the API: a small spinner with one short line, read out once by a screen reader.
// Used for Results, Profile and the Family tab; buttons show their own spinner through Button's `busy`.

import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { useTheme } from '@/theme/ThemeProvider';
import { space } from '@/theme/tokens';
import { AppText } from './AppText';

export function LoadingNote({ label }: { label: string }) {
  const { colors } = useTheme();
  return (
    <View style={styles.row} accessible accessibilityRole="progressbar" accessibilityLabel={label} accessibilityLiveRegion="polite">
      <ActivityIndicator color={colors.primary} size="small" />
      <AppText color="muted" align="center">
        {label}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space[2], paddingVertical: space[3] },
});
