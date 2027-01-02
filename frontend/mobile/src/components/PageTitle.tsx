// A tab's title with its speaker button: reads the title and what the page is for, by itself when auto-read is on.

import { StyleSheet, View } from 'react-native';

import { space } from '@/theme/tokens';
import { AppText } from './AppText';
import { ListenButton } from './ListenButton';

export function PageTitle({ title, read = '' }: { title: string; read?: string }) {
  return (
    <View style={styles.row}>
      <AppText variant="displayL" accessibilityRole="header" style={styles.grow}>
        {title}
      </AppText>
      <ListenButton id={`page:${title}`} text={`${title}${/[.!?]$/.test(title) ? '' : '.'} ${read}`} auto />
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space[3] },
  grow: { flex: 1 },
});
