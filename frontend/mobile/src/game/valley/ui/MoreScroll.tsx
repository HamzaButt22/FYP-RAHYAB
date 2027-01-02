/**
 * A scrolling area that says so. When something is hidden below the edge, a "More below" button shows, and a tap
 * scrolls down. On a short sideways screen the things to choose can be out of sight, and students did not know.
 */
import { useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View, type ScrollViewInstance, type ScrollViewProps, type StyleProp, type ViewStyle } from 'react-native';
import { colors, radius, shadow, space } from './theme';

const HIDDEN = 24; // less than this is only padding

export function MoreScroll({ children, style, ...rest }: Omit<ScrollViewProps, 'style'> & { style?: StyleProp<ViewStyle> }) {
  const ref = useRef<ScrollViewInstance>(null);
  const [view, setView] = useState(0);
  const [content, setContent] = useState(0);
  const [y, setY] = useState(0);
  const more = view > 0 && content - view - y > HIDDEN;
  return (
    <View style={[{ flexGrow: 1, flexShrink: 1 }, style]}>
      <ScrollView {...rest} ref={ref} onLayout={(e) => setView(e.nativeEvent.layout.height)} onContentSizeChange={(_, h) => setContent(h)}
        onScroll={(e) => setY(e.nativeEvent.contentOffset.y)} scrollEventThrottle={64}>{children}</ScrollView>
      {more ? (
        <Pressable onPress={() => ref.current?.scrollTo({ y: y + view * 0.8, animated: true })} style={st.more} hitSlop={8}
          accessibilityRole="button" accessibilityLabel="More below. Scroll down" testID="more-below">
          <Text style={st.text}>More below ↓</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const st = StyleSheet.create({
  more: { position: 'absolute', bottom: 6, alignSelf: 'center', backgroundColor: colors.ink, borderRadius: radius.pill, paddingHorizontal: space.lg, paddingVertical: 8, ...shadow },
  text: { color: '#FFFFFF', fontWeight: '800', fontSize: 14 },
});
