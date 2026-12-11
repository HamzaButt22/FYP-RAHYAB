// Turnable controls for the bench instruments. A knob turns when you drag up or down on it (or left and right);
// a rotary switch snaps to the setting you tap or drag to. Both have the adjustable role, so TalkBack users
// swipe up and down to change them.
import { useEffect, useRef, useState } from 'react';
import { PanResponder, Pressable, StyleSheet, View } from 'react-native';
import Svg, { Circle, Line } from 'react-native-svg';

import { AppText } from '@/components/AppText';
import { BOARD_HEX as H } from '@/labs/kit/theme';

const SWEEP = 270; // degrees from the lowest to the highest setting

export function Knob({
  label,
  value,
  min,
  max,
  step,
  display,
  onChange,
  size = 64,
  textColor,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  display: string;
  onChange: (v: number) => void;
  size?: number;
  textColor: string;
}) {
  const live = useRef({ value, onChange });
  useEffect(() => {
    live.current = { value, onChange };
  });
  const start = useRef(value);
  const snap = (v: number) => Math.min(max, Math.max(min, Math.round(v / step) * step));
  // Refs are read only inside gesture callbacks, never during render (lint false positive, as in MiniGameStage).
  // eslint-disable-next-line react-hooks/refs
  const [responder] = useState(() =>
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => (start.current = live.current.value),
      onPanResponderMove: (_e, g) => {
        // 200 points of drag turn the knob from end to end
        const v = snap(start.current + ((g.dx - g.dy) / 200) * (max - min));
        if (v !== live.current.value) live.current.onChange(v);
      },
    }),
  );
  const angle = -SWEEP / 2 + ((value - min) / (max - min)) * SWEEP;
  const r = size / 2;
  const rad = ((angle - 90) * Math.PI) / 180;
  return (
    <View style={styles.knobWrap}>
      <View
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={label}
        accessibilityValue={{ text: display }}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={(e) => onChange(snap(value + (e.nativeEvent.actionName === 'increment' ? step : -step)))}
        style={{ width: size, height: size }}
        {...responder.panHandlers}
      >
        <Svg width={size} height={size}>
          <Circle cx={r} cy={r} r={r - 2} fill={H.knob} stroke={H.chipEdge} strokeWidth={2} />
          <Line x1={r} y1={r} x2={r + Math.cos(rad) * (r - 7)} y2={r + Math.sin(rad) * (r - 7)} stroke={H.knobMark} strokeWidth={4} strokeLinecap="round" />
        </Svg>
      </View>
      <AppText variant="caption" style={{ color: textColor }}>
        {label}
      </AppText>
    </View>
  );
}

/** A rotary switch with its settings printed around it, like a multimeter dial. */
export function Dial<T extends string>({
  label,
  options,
  value,
  text,
  spoken,
  onChange,
  textColor,
}: {
  label: string;
  options: readonly T[];
  value: T;
  /** What is printed next to each setting. */
  text: (o: T) => string;
  spoken: (o: T) => string;
  onChange: (o: T) => void;
  textColor: string;
}) {
  const size = 150;
  const r = 34;
  const c = size / 2;
  const at = (i: number) => -150 + (i * 300) / (options.length - 1); // degrees, 0 = up
  const idx = Math.max(0, options.indexOf(value));
  const rad = ((at(idx) - 90) * Math.PI) / 180;
  const live = useRef({ value, onChange });
  useEffect(() => {
    live.current = { value, onChange };
  });
  // Refs are read only inside gesture callbacks, never during render (lint false positive, as in MiniGameStage).
  // eslint-disable-next-line react-hooks/refs
  const [responder] = useState(() =>
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderMove: (e) => {
        const { locationX: x, locationY: y } = e.nativeEvent;
        const deg = (Math.atan2(x - c, -(y - c)) * 180) / Math.PI;
        let best = 0;
        options.forEach((_, i) => (Math.abs(at(i) - deg) < Math.abs(at(best) - deg) ? (best = i) : null));
        if (options[best] !== live.current.value) live.current.onChange(options[best]);
      },
    }),
  );
  const step = (d: number) => onChange(options[Math.min(options.length - 1, Math.max(0, idx + d))]);
  return (
    <View style={{ width: size, height: size }}>
      <View
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={label}
        accessibilityValue={{ text: spoken(value) }}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={(e) => step(e.nativeEvent.actionName === 'increment' ? 1 : -1)}
        style={[styles.dialCentre, { left: c - r - 6, top: c - r - 6, width: (r + 6) * 2, height: (r + 6) * 2 }]}
        {...responder.panHandlers}
      >
        <Svg width={(r + 6) * 2} height={(r + 6) * 2}>
          <Circle cx={r + 6} cy={r + 6} r={r} fill={H.knob} stroke={H.chipEdge} strokeWidth={3} />
          <Line x1={r + 6} y1={r + 6} x2={r + 6 + Math.cos(rad) * (r - 4)} y2={r + 6 + Math.sin(rad) * (r - 4)} stroke={H.knobMark} strokeWidth={6} strokeLinecap="round" />
        </Svg>
      </View>
      {options.map((o, i) => {
        const a = ((at(i) - 90) * Math.PI) / 180;
        const [x, y] = [c + Math.cos(a) * (r + 26), c + Math.sin(a) * (r + 26)];
        return (
          <Pressable
            key={o}
            accessibilityRole="button"
            accessibilityLabel={`${label}: ${spoken(o)}`}
            accessibilityState={{ selected: o === value }}
            onPress={() => onChange(o)}
            hitSlop={4}
            style={[styles.dialLabel, { left: x - 20, top: y - 12 }]}
          >
            <AppText variant="label" style={{ color: textColor, fontWeight: o === value ? '700' : '400' }}>
              {text(o)}
            </AppText>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  knobWrap: { alignItems: 'center', gap: 2 },
  dialCentre: { position: 'absolute' },
  dialLabel: { position: 'absolute', width: 40, height: 24, alignItems: 'center', justifyContent: 'center' },
});
