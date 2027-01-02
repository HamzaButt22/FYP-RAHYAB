/** Rahyaab: the app's read-aloud (FR-96, FR-97) as a round button in the mela's look. */
import { View } from 'react-native';
import { ListenButton } from '@/components/ListenButton';
import { useL } from './layout';
import { c, CREAM, INK, WHITE } from './theme';

export function Say({ id, text, x, y, d = 76 }: { id: string; text: string; x: number; y: number; d?: number }) {
  const L = useL();
  return (
    <View style={L.box(x, y, d, d)}>
      <ListenButton id={`mela:${id}`} text={text} auto size={d * L.s} look={{ bg: CREAM, fg: INK, activeBg: c('teal'), activeFg: WHITE }} style={{ borderWidth: 3 * L.s, borderColor: INK }} />
    </View>
  );
}
