/** A small pointing hand that shows exactly where to touch next. Still when the student asked for less motion. */
import { useEffect, useState } from 'react';
import { Animated, type StyleProp, type TextStyle } from 'react-native';
import { useReducedMotion } from './RewardLayer';

export function Hand({ style, size = 34 }: { style?: StyleProp<TextStyle>; size?: number }) {
  const still = useReducedMotion();
  const [v] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (still) { v.setValue(0); return; }
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(v, { toValue: -8, duration: 420, useNativeDriver: true }),
      Animated.timing(v, { toValue: 0, duration: 420, useNativeDriver: true }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [still, v]);
  return (
    <Animated.Text pointerEvents="none" accessible={false} importantForAccessibility="no"
      style={[{ position: 'absolute', fontSize: size, lineHeight: size * 1.25, transform: [{ translateY: v }] }, style]}>👆</Animated.Text>
  );
}
