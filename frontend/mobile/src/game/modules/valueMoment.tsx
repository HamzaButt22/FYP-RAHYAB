// The value moment (FR-92): the week's small dilemmas between two work values (work_values.json), one at a
// time, before the week's last game (play.tsx passes the ones still unanswered as params.dilemmas). Each pick
// sends one `value_choice` event; the two options appear in a random order so the side never decides. No
// right or wrong, no timer; "Take a break" keeps the place, and the unanswered ones come back next time.

import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { AppText } from '@/components/AppText';
import { ListenButton } from '@/components/ListenButton';
import { useTheme } from '@/theme/ThemeProvider';
import { radius, space, touchMin } from '@/theme/tokens';
import { CONTRACT_VERSION, type GameModule, type GameModuleProps } from '../contract.ts';
import type { Dilemma } from '../values.ts';

// A module brings its own words.
const TEXT = {
  title: 'What matters to you?',
  body: 'Pick the one you would choose. There is no right answer.',
  progress: (n: number, total: number) => `Question ${n} of ${total}`,
} as const;

/** Milliseconds since `t` (called from a tap, never while drawing). */
const since = (t: number) => Date.now() - t;

const isDilemma = (d: unknown): d is Dilemma =>
  typeof d === 'object' && d !== null && ['id', 'a', 'b', 'a_text', 'b_text'].every((k) => typeof (d as Record<string, unknown>)[k] === 'string');

function ValueMoment({ context, host }: GameModuleProps) {
  const { colors } = useTheme();
  const [dilemmas] = useState<Dilemma[]>(() => {
    const raw = context.params?.dilemmas;
    return Array.isArray(raw) ? (raw as unknown[]).filter(isDilemma) : [];
  });
  const [index, setIndex] = useState(0);
  const [flipped] = useState(() => dilemmas.map(() => Math.random() < 0.5));
  const shownAt = useRef(0);
  const d = dilemmas[index];

  useEffect(() => {
    if (!d) host.finish({ completed: true }); // nothing to ask (the game lab without params)
    else shownAt.current = Date.now();
  }, [d, host]);
  if (!d) return null;

  const options = flipped[index]
    ? [{ value: d.b, text: d.b_text }, { value: d.a, text: d.a_text }]
    : [{ value: d.a, text: d.a_text }, { value: d.b, text: d.b_text }];

  const pick = (value: string, side: 'left' | 'right') => {
    host.emit({
      type: 'value_choice',
      itemId: d.id,
      data: { dilemma_id: d.id, picked: value, side, dwell_ms: since(shownAt.current) },
    });
    if (index + 1 < dilemmas.length) setIndex(index + 1);
    else host.finish({ completed: true });
  };

  return (
    <View style={styles.column}>
      <View style={styles.row}>
        <View style={styles.grow}>
          <AppText color="muted">{TEXT.progress(index + 1, dilemmas.length)}</AppText>
          <AppText variant="heading" accessibilityRole="header">
            {TEXT.title}
          </AppText>
        </View>
        <ListenButton auto id={`value:${d.id}`} text={`${TEXT.title} ${TEXT.body} ${options[0].text}. ${options[1].text}.`} />
      </View>
      <AppText color="secondaryText">{TEXT.body}</AppText>
      {options.map((o, i) => (
        <Pressable
          key={o.value}
          accessibilityRole="button"
          accessibilityLabel={o.text}
          onPress={() => pick(o.value, i === 0 ? 'left' : 'right')}
          style={({ pressed }) => [
            styles.option,
            { backgroundColor: pressed ? colors.sunken : colors.surface, borderColor: colors.border },
          ]}
        >
          <AppText>{o.text}</AppText>
        </Pressable>
      ))}
    </View>
  );
}

export const valueMoment: GameModule = {
  id: 'value-moment',
  version: '1.0.0',
  kind: 'other',
  measures: ['values'],
  title: 'Value moment (work values)',
  contract: CONTRACT_VERSION,
  Screen: ValueMoment,
};

const styles = StyleSheet.create({
  column: { gap: space[3] },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: space[3] },
  grow: { flex: 1 },
  option: { minHeight: touchMin, borderWidth: 1, borderRadius: radius.lg, padding: space[4], justifyContent: 'center' },
});
