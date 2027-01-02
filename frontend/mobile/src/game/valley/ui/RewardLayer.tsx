/**
 * After a job: a star jumps up with "+3 coins". It never blocks a tap.
 * The "stop finished" celebration: confetti falls, a stamp springs in, sparkles burst out and "+20 coins" floats up.
 * Shown over whatever screen is open, for a moment; a tap closes it early. With "reduce motion" it is a
 * still card that simply appears. It only decorates: nothing here is recorded.
 */
import { useEffect, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { JOURNEY } from '../core/journey.ts';
import { COIN_RULES } from '../game/rewards.ts';
import { LAST_STOP, valleyFx, type Celebration } from '../services/fx.ts';
import { CoinIcon, StarIcon } from './icons';
import { colors, radius, shadow } from './theme';

const SHOW_MS = 3400;
const JOB_MS = 1500;
const CONFETTI = 36;
const SPARKS = 12;
const SPARK_COLORS = ['#F3C34D', '#D9822B', '#1F7A6D', '#6FB3D2', '#E36D6D'];

export function useReducedMotion(): boolean {
  const [system, setSystem] = useState(false);
  useEffect(() => {
    let alive = true;
    AccessibilityInfo.isReduceMotionEnabled().then((v) => { if (alive) setSystem(v); }).catch(() => undefined);
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setSystem);
    return () => { alive = false; sub.remove(); };
  }, []);
  return system || valleyFx.reducedMotion;
}

export function RewardLayer() {
  const [cel, setCel] = useState<Celebration | null>(null);
  useEffect(() => valleyFx.onCelebrate(setCel), []);
  useEffect(() => {
    if (!cel) return;
    const t = setTimeout(() => setCel(null), SHOW_MS);
    return () => clearTimeout(t);
  }, [cel]);
  const [job, setJob] = useState(0);
  useEffect(() => valleyFx.onJobEnd(setJob), []);
  useEffect(() => {
    if (!job) return;
    const t = setTimeout(() => setJob(0), JOB_MS);
    return () => clearTimeout(t);
  }, [job]);
  if (!cel) return job ? <JobStar key={job} /> : null;
  return <Burst key={cel.key} levelId={cel.levelId} onClose={() => setCel(null)} />;
}

function JobStar() {
  const still = useReducedMotion();
  const [v] = useState(() => new Animated.Value(still ? 1 : 0));
  useEffect(() => {
    if (still) return;
    Animated.spring(v, { toValue: 1, friction: 4, tension: 70, useNativeDriver: true }).start();
  }, [still, v]);
  return (
    <View style={[StyleSheet.absoluteFill, st.jobLayer]} pointerEvents="none">
      <Animated.View style={[st.jobStar, {
        opacity: v.interpolate({ inputRange: [0, 0.3, 1], outputRange: [0, 1, 1], extrapolate: 'clamp' }),
        transform: [
          { translateY: v.interpolate({ inputRange: [0, 1], outputRange: [90, 0] }) },
          { scale: v.interpolate({ inputRange: [0, 1], outputRange: [0.3, 1] }) },
          { rotate: v.interpolate({ inputRange: [0, 1], outputRange: ['-40deg', '0deg'] }) },
        ],
      }]}>
        <StarIcon size={56} color="#F3C34D" />
        <View style={st.row}><CoinIcon size={20} /><Text style={st.coinText}>+{COIN_RULES.activityEnded}</Text></View>
      </Animated.View>
    </View>
  );
}

/** Paper falling over the whole screen. Each piece has its own place, speed and turn, worked out from its number. */
function Confetti() {
  const { width, height } = useWindowDimensions();
  const [v] = useState(() => new Animated.Value(0));
  useEffect(() => { Animated.timing(v, { toValue: 1, duration: SHOW_MS - 200, easing: Easing.linear, useNativeDriver: true }).start(); }, [v]);
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      {Array.from({ length: CONFETTI }, (_, i) => {
        const start = ((i * 37) % 100) / 100;
        const speed = 1.2 + ((i * 53) % 10) / 10;
        return (
          <Animated.View key={i} style={[st.paper, {
            left: start * width, width: 8 + (i % 3) * 3, backgroundColor: SPARK_COLORS[i % SPARK_COLORS.length],
            transform: [
              { translateY: v.interpolate({ inputRange: [0, 1], outputRange: [-20 - ((i * 29) % 100) * 3, height * speed] }) },
              { translateX: v.interpolate({ inputRange: [0, 0.25, 0.5, 0.75, 1], outputRange: [0, 18, -14, 16, 0] }) },
              { rotate: v.interpolate({ inputRange: [0, 1], outputRange: ['0deg', `${(i % 2 ? 1 : -1) * (360 + i * 20)}deg`] }) },
            ],
          }]} />
        );
      })}
    </View>
  );
}

function Burst({ levelId, onClose }: { levelId: string; onClose: () => void }) {
  const still = useReducedMotion();
  const title = JOURNEY.find((l) => l.id === levelId)?.title ?? 'This stop';
  const end = levelId === LAST_STOP;
  const fade = useState(() => new Animated.Value(still ? 1 : 0))[0];
  const stamp = useState(() => new Animated.Value(still ? 1 : 0))[0];
  const burst = useState(() => new Animated.Value(still ? 1 : 0))[0];
  const float = useState(() => new Animated.Value(still ? 1 : 0))[0];

  useEffect(() => {
    AccessibilityInfo.announceForAccessibility?.(`Stop finished: ${title}. New stamp and ${COIN_RULES.stopCompleted} coins.`);
    if (still) return;
    Animated.parallel([
      Animated.timing(fade, { toValue: 1, duration: 180, useNativeDriver: true }),
      Animated.spring(stamp, { toValue: 1, friction: 4, tension: 80, useNativeDriver: true }),
      Animated.timing(burst, { toValue: 1, duration: 900, delay: 120, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
      Animated.timing(float, { toValue: 1, duration: 700, delay: 350, easing: Easing.out(Easing.back(1.6)), useNativeDriver: true }),
    ]).start();
  }, [still, title, fade, stamp, burst, float]);

  const stampStyle = {
    transform: [
      { scale: stamp.interpolate({ inputRange: [0, 1], outputRange: [0.2, 1] }) },
      { rotate: stamp.interpolate({ inputRange: [0, 1], outputRange: ['-25deg', '0deg'] }) },
    ],
  };

  return (
    <Animated.View style={[StyleSheet.absoluteFill, st.backdrop, { opacity: fade }]} pointerEvents="box-none">
      <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityRole="button" accessibilityLabel="Close the celebration" />
      {still ? null : <Confetti />}
      <View style={st.card} pointerEvents="none" accessibilityLiveRegion="polite">
        <View style={st.stampWrap}>
          {still ? null : Array.from({ length: SPARKS }, (_, i) => {
            const a = (i / SPARKS) * Math.PI * 2;
            const dist = 70 + (i % 3) * 14;
            return (
              <Animated.View key={i} style={[st.spark, {
                backgroundColor: SPARK_COLORS[i % SPARK_COLORS.length],
                opacity: burst.interpolate({ inputRange: [0, 0.15, 0.8, 1], outputRange: [0, 1, 1, 0] }),
                transform: [
                  { translateX: burst.interpolate({ inputRange: [0, 1], outputRange: [0, Math.cos(a) * dist] }) },
                  { translateY: burst.interpolate({ inputRange: [0, 1], outputRange: [0, Math.sin(a) * dist] }) },
                  { scale: burst.interpolate({ inputRange: [0, 1], outputRange: [1.2, 0.5] }) },
                ],
              }]} />
            );
          })}
          <Animated.View style={[st.stamp, stampStyle]}>
            <StarIcon size={64} color="#F3C34D" />
          </Animated.View>
        </View>
        <Text style={st.heading}>{end ? 'You finished the whole journey!' : 'Stop finished!'}</Text>
        <Text style={st.sub} numberOfLines={2}>{title}</Text>
        <Animated.View style={[st.coins, {
          opacity: float,
          transform: [{ translateY: float.interpolate({ inputRange: [0, 1], outputRange: [16, 0] }) }],
        }]}>
          <CoinIcon size={22} />
          <Text style={st.coinText}>+{COIN_RULES.stopCompleted} coins</Text>
        </Animated.View>
      </View>
    </Animated.View>
  );
}

const st = StyleSheet.create({
  backdrop: { backgroundColor: 'rgba(20, 40, 34, 0.45)', alignItems: 'center', justifyContent: 'center', zIndex: 50, elevation: 50 },
  card: { alignItems: 'center', backgroundColor: colors.surface, borderRadius: radius.lg, paddingHorizontal: 32, paddingVertical: 24, minWidth: 240, maxWidth: 340, ...(shadow ?? {}) },
  stampWrap: { width: 120, height: 120, alignItems: 'center', justifyContent: 'center', marginBottom: 8 },
  stamp: { width: 104, height: 104, borderRadius: 52, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center', borderWidth: 4, borderColor: '#F3C34D' },
  spark: { position: 'absolute', width: 10, height: 10, borderRadius: 5 },
  jobLayer: { alignItems: 'center', justifyContent: 'center', zIndex: 40, elevation: 40 },
  jobStar: { alignItems: 'center', gap: 4, backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 3, borderColor: '#F3C34D', paddingHorizontal: 22, paddingVertical: 12, ...(shadow ?? {}) },
  row: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  paper: { position: 'absolute', top: 0, height: 14, borderRadius: 2 },
  heading: { textAlign: 'center', fontSize: 24, fontWeight: '800', color: colors.primaryDark },
  sub: { fontSize: 16, fontWeight: '600', color: colors.inkMuted, marginTop: 2, textAlign: 'center' },
  coins: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 12, backgroundColor: '#FFF4D6', borderRadius: 999, paddingHorizontal: 14, paddingVertical: 6 },
  coinText: { fontSize: 18, fontWeight: '800', color: '#8A5A00' },
});
