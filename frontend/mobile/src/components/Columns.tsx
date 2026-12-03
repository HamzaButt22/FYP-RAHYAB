// Lays its children out in equal columns on tablets (rows of `count`, left to right) and stacks them on
// phones. `count` defaults to the size class's columns (1, 2 or 3); `max` caps it for content that only
// splits in two.

import { Children, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { useTheme } from '@/theme/ThemeProvider';
import { space } from '@/theme/tokens';

export function Columns({ children, max }: { children: ReactNode; max?: number }) {
  const { layout } = useTheme();
  const n = Math.min(layout.columns, max ?? layout.columns);
  const items = Children.toArray(children);
  if (n <= 1) return <View style={styles.stack}>{items}</View>;
  const rows: ReactNode[][] = [];
  for (let i = 0; i < items.length; i += n) rows.push(items.slice(i, i + n));
  return (
    <View style={styles.stack}>
      {rows.map((row, r) => (
        <View key={r} style={styles.row}>
          {Array.from({ length: n }, (_, c) => (
            <View key={c} style={styles.cell}>
              {row[c] ?? null}
            </View>
          ))}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  stack: { gap: space[4] },
  row: { flexDirection: 'row', gap: space[4] }, // cells stretch to the row's height; a card with flexGrow fills it
  cell: { flex: 1, minWidth: 0, gap: space[4] },
});
