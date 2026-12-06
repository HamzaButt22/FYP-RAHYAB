// The input baseline block (FR-21): 20 seconds of steady tapping on a drum, once per sitting, before the first
// game with puzzles (play.tsx). It sends one `calibration_tap` event with the summary (calibration.ts): never
// used to score, only to flag implausible timing and for research. No right or wrong, and it can be skipped
// (then `calibrated: false`); with TalkBack the taps are not steady, which the summary simply records.

import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { useTheme } from '@/theme/ThemeProvider';
import { radius, space } from '@/theme/tokens';
import { BLOCK_MS, summarise } from '../calibration.ts';
import { CONTRACT_VERSION, type GameModule, type GameModuleProps } from '../contract.ts';

// A module brings its own words.
const TEXT = {
  title: 'Warm up your fingers',
  body: 'Tap the drum at your own steady speed until the bar is full. There is no right speed.',
  drum: 'Drum. Tap it at a steady speed.',
  skip: 'Skip the warm-up',
  progress: 'Warm-up progress',
} as const;

function CalibrationBlock({ host }: GameModuleProps) {
  const { colors } = useTheme();
  const taps = useRef<number[]>([]);
  const frames = useRef<number[]>([]);
  const started = useRef(0);
  const finished = useRef(false);
  const [elapsed, setElapsed] = useState(0);
  const [pressed, setPressed] = useState(false);

  const end = (skipped: boolean) => {
    if (finished.current) return;
    finished.current = true;
    host.emit({ type: 'calibration_tap', data: { ...summarise(taps.current, frames.current), skipped } });
    host.finish({ completed: true });
  };

  useEffect(() => {
    started.current = performance.now();
    let last = started.current;
    let raf = 0;
    const frame = (now: number) => {
      frames.current.push(now - last);
      last = now;
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    const timer = setInterval(() => {
      const ms = performance.now() - started.current;
      setElapsed(ms);
      if (ms >= BLOCK_MS) end(false);
    }, 250);
    return () => {
      cancelAnimationFrame(raf);
      clearInterval(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs once for the block
  }, []);

  const share = Math.min(1, elapsed / BLOCK_MS);
  return (
    <View style={styles.column}>
      <AppText variant="heading" accessibilityRole="header">
        {TEXT.title}
      </AppText>
      <AppText color="muted">{TEXT.body}</AppText>
      <View
        style={[styles.track, { backgroundColor: colors.sunken }]}
        accessibilityRole="progressbar"
        accessibilityLabel={TEXT.progress}
        accessibilityValue={{ min: 0, max: 100, now: Math.round(share * 100) }}
      >
        <View style={[styles.fill, { width: `${share * 100}%`, backgroundColor: colors.secondary }]} />
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={TEXT.drum}
        onPressIn={() => {
          taps.current.push(performance.now());
          setPressed(true);
        }}
        onPressOut={() => setPressed(false)}
        style={[
          styles.drum,
          { backgroundColor: pressed ? colors.primary : colors.accent, transform: [{ scale: pressed ? 0.96 : 1 }] },
        ]}
      />
      <Button kind="text" label={TEXT.skip} onPress={() => end(true)} />
    </View>
  );
}

export const calibrationBlock: GameModule = {
  id: 'calibration-block',
  version: '1.0.0',
  kind: 'other',
  measures: ['none'],
  title: 'Warm-up (input baseline)',
  contract: CONTRACT_VERSION,
  Screen: CalibrationBlock,
};

const styles = StyleSheet.create({
  column: { gap: space[4], alignItems: 'stretch' },
  track: { height: 12, borderRadius: radius.pill, overflow: 'hidden' },
  fill: { height: '100%' },
  drum: { width: 180, height: 180, borderRadius: radius.pill, alignSelf: 'center', marginVertical: space[4] },
});
