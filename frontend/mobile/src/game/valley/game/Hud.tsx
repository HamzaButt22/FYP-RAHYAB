/** Top bar used by every game scene: back, title, coins, stamps, and optional extra info. */
import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { Animated, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useReducedMotion } from '../ui/RewardLayer';
import { Tap } from '../ui/components';
import { BackIcon, CoinIcon, HomeIcon, MenuIcon, StarIcon } from '../ui/icons';
import { colors, radius, space } from '../ui/theme';

/** RahYaab: the app's Home button and game menu, when the app gives them (contract 2.3.0). */
export const HostMenuContext = createContext<{ home(): void; open(): void } | null>(null);

export function Hud({ title, sub, coins, stamps, onBack, backLabel = 'Back', onHome, right }: {
  title: string; sub?: string; coins?: number; stamps?: string; onBack?: () => void; backLabel?: string;
  /** Leaving from here needs more than the app's own Home button (the map keeps the student's place on it). */
  onHome?: () => void; right?: React.ReactNode;
}) {
  const { width: w, height: h } = useWindowDimensions();
  const compact = w > h; // landscape: thinner bar so the world gets the height
  const menu = useContext(HostMenuContext);
  // On an upright phone the buttons get their own row, so the title, stamps and coins keep their room.
  const twoRows = !compact && !!right && !!menu;
  const buttons = menu ? (
    <>
      {right}
      <Tap onPress={onHome ?? menu.home} style={st.back} accessibilityLabel="Home. Your progress is saved." testID="hud-home"><HomeIcon color="#FFFFFF" /></Tap>
      <Tap onPress={menu.open} style={st.back} accessibilityLabel="Game menu: restart or skip this game" testID="hud-menu"><MenuIcon color="#FFFFFF" /></Tap>
    </>
  ) : right;
  return (
    <View style={st.wrap}>
    <View style={[st.bar, compact && st.compact]}>
      {onBack ? (
        <Tap onPress={onBack} accessibilityLabel={backLabel} style={st.back} testID="hud-back"><BackIcon color="#FFFFFF" /></Tap>
      ) : null}
      <View style={{ flex: 1 }}>
        <Text style={[st.title, compact && { fontSize: 16 }]} numberOfLines={1} accessibilityRole="header">{title}{compact && sub ? <Text style={st.sub}>{'   '}{sub}</Text> : null}</Text>
        {sub && !compact ? <Text style={st.sub} numberOfLines={1}>{sub}</Text> : null}
      </View>
      {stamps ? <View style={st.chip}><StarIcon size={16} color="#F3C34D" /><Text style={st.chipText}>{stamps}</Text></View> : null}
      {coins !== undefined ? <CoinChip coins={coins} /> : null}
      {twoRows ? null : buttons}
    </View>
    {twoRows ? <View style={st.buttons}>{buttons}</View> : null}
    </View>
  );
}

/** The coin count. When it goes up, the chip bounces and a "+n" floats up from it. */
function CoinChip({ coins }: { coins: number }) {
  const still = useReducedMotion();
  const prev = useRef(coins);
  const [gain, setGain] = useState<{ n: number; key: number } | null>(null);
  const bump = useState(() => new Animated.Value(0))[0];
  const rise = useState(() => new Animated.Value(0))[0];
  useEffect(() => {
    const d = coins - prev.current;
    prev.current = coins;
    if (d <= 0) return;
    setGain((g) => ({ n: d, key: (g?.key ?? 0) + 1 }));
    if (still) return;
    bump.setValue(0);
    rise.setValue(0);
    Animated.parallel([
      Animated.sequence([
        Animated.timing(bump, { toValue: 1, duration: 140, useNativeDriver: true }),
        Animated.spring(bump, { toValue: 0, friction: 3, tension: 120, useNativeDriver: true }),
      ]),
      Animated.timing(rise, { toValue: 1, duration: 900, useNativeDriver: true }),
    ]).start(({ finished }) => { if (finished) setGain(null); });
  }, [coins, still, bump, rise]);
  useEffect(() => {
    if (!still || !gain) return;
    const t = setTimeout(() => setGain(null), 1200);
    return () => clearTimeout(t);
  }, [still, gain]);
  return (
    <View accessibilityLabel={`${coins} coins`}>
      <Animated.View style={[st.chip, { transform: [{ scale: bump.interpolate({ inputRange: [0, 1], outputRange: [1, 1.25] }) }] }]}>
        <CoinIcon size={16} /><Text style={st.chipText}>{coins}</Text>
      </Animated.View>
      {gain ? (
        <Animated.Text key={gain.key} pointerEvents="none" style={[st.gain, still ? null : {
          opacity: rise.interpolate({ inputRange: [0, 0.2, 0.8, 1], outputRange: [0, 1, 1, 0] }),
          transform: [{ translateY: rise.interpolate({ inputRange: [0, 1], outputRange: [6, 26] }) }],
        }]}>+{gain.n}</Animated.Text>
      ) : null}
    </View>
  );
}

/** The app's Home and game menu buttons, for the pages without the top bar (traveller, stop intro, journal, last questions). */
export function HostButtons() {
  const menu = useContext(HostMenuContext);
  if (!menu) return null;
  return (
    <View style={st.pageButtons}>
      <Tap onPress={menu.home} style={st.pageBtn} accessibilityLabel="Home. Your progress is saved." testID="page-home"><HomeIcon color="#FFFFFF" /></Tap>
      <Tap onPress={menu.open} style={st.pageBtn} accessibilityLabel="Game menu: restart or skip this game" testID="page-menu"><MenuIcon color="#FFFFFF" /></Tap>
    </View>
  );
}

export function HudButton({ label, onPress, testID }: { label: string; onPress: () => void; testID?: string }) {
  return <Tap onPress={onPress} style={st.hudBtn} accessibilityLabel={label === '⟳' ? 'Rotate the screen' : label} testID={testID}><Text style={st.chipText}>{label}</Text></Tap>;
}

const st = StyleSheet.create({
  wrap: { backgroundColor: '#2E4A3A' },
  buttons: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: space.sm, paddingHorizontal: space.md, paddingBottom: space.sm },
  bar: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.md, paddingVertical: space.sm, backgroundColor: '#2E4A3A' },
  compact: { paddingVertical: 4 },
  pageButtons: { flexDirection: 'row', gap: space.sm, marginTop: space.sm },
  pageBtn: { width: 48, height: 48, borderRadius: 24, backgroundColor: '#2E4A3A', alignItems: 'center', justifyContent: 'center' },
  back: { width: 44, height: 44, borderRadius: 22, backgroundColor: 'rgba(255,255,255,0.15)', alignItems: 'center', justifyContent: 'center' },
  title: { color: '#FFFFFF', fontSize: 18, fontWeight: '800' },
  sub: { color: '#CFE3D6', fontSize: 13, fontWeight: '600' },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: 'rgba(255,255,255,0.15)', borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 6 },
  chipText: { color: '#FFFFFF', fontWeight: '800', fontSize: 14 },
  gain: { position: 'absolute', right: 6, top: 24, color: '#F3C34D', fontWeight: '900', fontSize: 15, textShadowColor: 'rgba(0,0,0,0.5)', textShadowRadius: 3 },
  hudBtn: { minHeight: 40, justifyContent: 'center', backgroundColor: colors.accent, borderRadius: radius.pill, paddingHorizontal: 12 },
});
