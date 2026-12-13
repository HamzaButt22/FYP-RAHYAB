// Page frame: safe areas, the theme background, the size-class gutter, and scrolling so nothing is cut off
// at 200% text. The content is locked to the window width (it only scrolls up and down); on tablets it stays at
// a readable width, or the wider list width with `wide` (design/specs/responsive.md). Left and right safe areas
// always apply, for notches and rounded corners in landscape.

import type { ReactNode } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView, type Edge } from 'react-native-safe-area-context';

import { useTheme } from '@/theme/ThemeProvider';
import { space } from '@/theme/tokens';

interface Props {
  children: ReactNode;
  /** Pinned to the bottom, e.g. the main button. */
  footer?: ReactNode;
  centered?: boolean;
  /** Top and bottom safe areas this screen handles itself (a tab screen leaves the bottom to the tab bar). */
  edges?: Edge[];
  /** A list or card screen: grows to the wider tablet width for two or three columns. */
  wide?: boolean;
}

export function Screen({ children, footer, centered = false, edges = ['top', 'bottom'], wide = false }: Props) {
  const { colors, layout } = useTheme();
  const maxWidth = wide ? layout.contentMaxWidth : layout.readingMaxWidth;
  const frame = { paddingHorizontal: layout.gutter, maxWidth, width: '100%' as const };
  return (
    <SafeAreaView edges={[...edges, 'left', 'right']} style={[styles.fill, { backgroundColor: colors.bg }]}>
      <ScrollView
        contentContainerStyle={[styles.scroll, centered && styles.centered]}
        keyboardShouldPersistTaps="handled"
      >
        <View style={[frame, styles.column, !centered && styles.grow]}>{children}</View>
      </ScrollView>
      {/* the line shows the page scrolls under a pinned button, not behind it (Audit 07: M09, M61) */}
      {footer ? (
        <View style={[styles.footerBar, { borderTopColor: colors.border }]}>
          <View style={[frame, styles.column, styles.footer]}>{footer}</View>
        </View>
      ) : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  scroll: { flexGrow: 1, alignItems: 'center', paddingVertical: space[5] },
  centered: { justifyContent: 'center' },
  column: { alignSelf: 'center', gap: space[4] },
  grow: { flexGrow: 1 }, // lets a screen centre a message in the space left (Middle, below)
  footer: { paddingBottom: space[4], paddingTop: space[3] },
  footerBar: { borderTopWidth: StyleSheet.hairlineWidth },
});
