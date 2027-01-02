/**
 * Level 2 — Crossroads Caravan. Ten forks: pick the job you like from three cards, open the list of all six, or rest.
 * A student who only likes one kind of job can do that kind ten times: nobody is made to try the others.
 *
 * It used to be a little map to walk on. Ten maps that looked the same, with only place names on them, left
 * players not knowing what to do or how much was left. The three cards and their order are
 * unchanged (core/levels/interestLevels.ts).
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CARAVAN_STOPS } from '../core/caravan';
import { caravan, caravanRoute } from '../core/levels/interestLevels';
import { ALL_TASKS, CARAVAN_TASKS } from '../core/tasks';
import { Avatar, type AvatarLook } from '../game/engine/Avatar';
import { Hud } from '../game/Hud';
import { MiniGameStage } from '../game/minigames/MiniGameStage';
import { Button, Tap } from '../ui/components';
import { CheckIcon, TaskGlyph } from '../ui/icons';
import { JobPicker } from '../ui/JobPicker';
import { MoreScroll } from '../ui/MoreScroll';
import { Say } from '../ui/Say';
import { colors, radius, shadow, space, type, useLandscape } from '../ui/theme';
import { useLevel } from '../ui/useLevel';
import type { LevelProps } from './types';

type Last = 'job' | 'left' | 'rest' | null;

export function CaravanLevel({ session, onComplete, onBack, look, coins }: LevelProps) {
  const { state, dispatch } = useLevel(session, caravan, onComplete);
  const [last, setLast] = useState<Last>(null);
  const stop = Math.min(state?.stop ?? 0, CARAVAN_STOPS - 1);
  const offered = useMemo(() => caravanRoute(session.seed)[stop], [session.seed, stop]);
  if (!state) return null;

  if (state.job) {
    return <MiniGameStage task={ALL_TASKS[state.job.taskId]} job={state.job} sub={`Crossroads Caravan · job ${stop + 1} of ${CARAVAN_STOPS}`} coins={coins}
      onStep={(id) => dispatch({ type: 'STEP', stepId: id })} onFinish={() => { setLast('job'); dispatch({ type: 'FINISH_JOB' }); }}
      onLeave={() => { setLast('left'); dispatch({ type: 'LEAVE_JOB' }); }} />;
  }

  return <Fork key={stop} stop={stop} offered={offered} look={look} coins={coins} last={last} onBack={onBack}
    onPick={(i) => dispatch({ type: 'CHOOSE', position: i })}
    onPickAny={(taskId) => dispatch({ type: 'CHOOSE_ANY', taskId })}
    onRest={() => { setLast('rest'); dispatch({ type: 'CHOOSE', position: 3 }); }} />;
}

function Fork({ stop, offered, look, coins, last, onPick, onPickAny, onRest, onBack }: {
  stop: number; offered: string[]; look: AvatarLook; coins: number; last: Last;
  onPick: (i: 0 | 1 | 2) => void; onPickAny: (taskId: string) => void; onRest: () => void; onBack: () => void;
}) {
  const insets = useSafeAreaInsets();
  const landscape = useLandscape();
  const [all, setAll] = useState(false);
  // The next fork puts its buttons where the last ones were: a double tap must not choose twice.
  const ready = useRef(false);
  useEffect(() => { const t = setTimeout(() => { ready.current = true; }, 500); return () => clearTimeout(t); }, []);
  const once = (f: () => void) => () => { if (ready.current) { ready.current = false; f(); } };

  const left = CARAVAN_STOPS - stop;
  const ask = 'Which job would you like to do? Tap one card.';
  const praise = last === 'job' ? 'Well done! ' : last === 'rest' ? 'You had a rest. ' : last === 'left' ? 'That is fine. ' : '';
  const jobs = offered.map((id) => ALL_TASKS[id].job);
  const spoken = `${praise}${ask} ${jobs.map((j, i) => `${['One', 'Two', 'Three'][i]}: ${j}.`).join(' ')}${stop === 0 ? ' Like something else? Tap “See all 6 jobs”. You can do the same job every time.' : ''}`;

  return (
    <View style={[st.root, { paddingTop: insets.top }]}>
      <Hud title="Crossroads Caravan" coins={coins} onBack={onBack} backLabel="Back to the valley (progress saved)" />
      <MoreScroll contentContainerStyle={[st.body, landscape && { paddingVertical: space.sm, gap: space.sm }, { paddingBottom: space.sm + insets.bottom }]}>
        <View style={st.trail} accessible accessibilityLabel={`${stop} done, ${left} left`} testID="caravan-trail">
          {Array.from({ length: CARAVAN_STOPS }, (_, i) => (
            <View key={i} style={st.trailPart}>
              {i > 0 ? <View style={[st.line, i <= stop && { backgroundColor: colors.success }]} /> : null}
              {i === stop ? <View style={[st.dot, st.here]}><Avatar look={look} size={30} /></View>
                : i < stop ? <View style={[st.dot, st.past]}><CheckIcon size={14} color="#FFFFFF" /></View>
                  : <View style={st.dot}><Text style={st.num}>{i + 1}</Text></View>}
            </View>
          ))}
          <Text style={st.flag}>🏁</Text>
        </View>
        <View style={st.ask}>
          <View style={{ flex: 1 }}>
            <Text style={type.title}>{praise}{ask}</Text>
            <Text style={type.small}>{stop} done · {left} left · You can do the same job every time</Text>
          </View>
          <Say text={spoken} />
        </View>
        <View style={[st.cards, landscape && { flexDirection: 'row' }]}>
          {offered.map((id, i) => {
            const t = ALL_TASKS[id];
            return (
              <Tap key={id} testID={`road-${i}`} onPress={once(() => onPick(i as 0 | 1 | 2))} accessibilityLabel={`${t.job}. ${t.place}`}
                style={[st.card, { borderColor: t.tint }, landscape ? st.tall : st.flat]}>
                <View style={[st.art, { borderColor: t.tint }, landscape && st.artSmall]}><TaskGlyph glyph={t.glyph} size={landscape ? 32 : 40} color={t.tint} /></View>
                <View style={landscape ? { alignItems: 'center' } : { flex: 1 }}>
                  <Text style={[type.subtitle, landscape && { textAlign: 'center' }]}>{t.job}</Text>
                  <Text style={[type.small, landscape && { textAlign: 'center' }]}>{t.place}</Text>
                </View>
              </Tap>
            );
          })}
        </View>
        <View style={st.more}>
          <Button label="See all 6 jobs" variant="accent" onPress={() => setAll(true)} style={{ flex: 1.4 }} testID="caravan-all" />
          <Button label="Rest (no job)" variant="secondary" onPress={once(onRest)} style={{ flex: 1 }} testID="caravan-rest" />
        </View>
      </MoreScroll>
      <JobPicker visible={all} onClose={() => setAll(false)} onPick={(id) => { setAll(false); onPickAny(id); }}
        jobs={CARAVAN_TASKS.map((t) => ({ id: t.id, label: t.job, glyph: t.glyph, tint: t.tint }))} />
    </View>
  );
}

const st = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.path },
  body: { flexGrow: 1, justifyContent: 'center', width: '100%', maxWidth: 820, alignSelf: 'center', padding: space.md, gap: space.md },
  trail: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
  trailPart: { flexDirection: 'row', alignItems: 'center', flexShrink: 1 },
  line: { width: 14, flexShrink: 1, height: 4, backgroundColor: '#FFFFFF' },
  dot: { width: 24, height: 24, borderRadius: 12, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  past: { backgroundColor: colors.success },
  here: { width: 38, height: 38, borderRadius: 19, borderWidth: 3, borderColor: colors.accent },
  num: { fontSize: 12, fontWeight: '700', color: colors.inkMuted },
  flag: { fontSize: 20, marginLeft: 4 },
  ask: { flexDirection: 'row', alignItems: 'center', gap: space.md, backgroundColor: colors.surface, borderRadius: radius.md, paddingHorizontal: space.lg, paddingVertical: space.sm },
  more: { flexDirection: 'row', gap: space.sm },
  cards: { gap: space.md },
  card: { backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 3, padding: space.md, gap: space.sm, alignItems: 'center', ...shadow },
  tall: { flex: 1, minHeight: 120, justifyContent: 'center', padding: space.sm, gap: 4 },
  artSmall: { width: 50, height: 50, borderRadius: 25 },
  flat: { flexDirection: 'row', gap: space.md, minHeight: 92 },
  art: { width: 64, height: 64, borderRadius: 32, borderWidth: 3, backgroundColor: colors.surfaceAlt, alignItems: 'center', justifyContent: 'center' },
});
