/** Level 7 — Riverside Park Day. Talk to Mayor Saima to pick a role, then work at any site for 3 phases × 3 shifts. */
import { useMemo, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { parkMission, PARK_PHASES, PARK_SHIFTS } from '../core/levels/interestLevels';
import { ALL_TASKS, PARK_ROLES, PARK_TASKS } from '../core/tasks';
import type { Pos } from '../game/engine/tilemap';
import { World, type WorldMessage } from '../game/engine/World';
import { Hud } from '../game/Hud';
import { parkMap, PARK_START } from '../game/maps';
import { MiniGameStage } from '../game/minigames/MiniGameStage';
import { Button, Sheet, Tap } from '../ui/components';
import { CheckIcon } from '../ui/icons';
import type { Task } from '../ui/TaskBar';
import { colors, radius, space, TOUCH, type, useLandscape } from '../ui/theme';
import { useLevel } from '../ui/useLevel';
import type { LevelProps } from './types';

export function ParkLevel({ session, onComplete, onBack, look, coins }: LevelProps) {
  const { state, dispatch } = useLevel(session, parkMission, onComplete);
  const [message, setMessage] = useState<WorldMessage | null | undefined>(undefined);
  const landscape = useLandscape();
  const [roles, setRoles] = useState(false);
  const last = useRef<Pos>(PARK_START);
  const [spawn, setSpawn] = useState<{ p: Pos; k: number }>({ p: PARK_START, k: 0 });
  const setStart = (p: Pos) => setSpawn((sp) => ({ p, k: sp.k + 1 }));
  const needMayor = !state || state.role === null || state.phaseBreak;
  const map = useMemo(() => parkMap(needMayor, !!state?.job), [needMayor, state?.job]);
  if (!state) return null;
  const phase = PARK_PHASES[Math.min(state.phase, PARK_PHASES.length - 1)];
  const total = PARK_PHASES.length * PARK_SHIFTS;
  const did = Math.min(state.phase * PARK_SHIFTS + state.shift, total);
  const role = PARK_ROLES.find((r) => r.id === state.role)?.label;
  const sub = `Riverside Park Day · job ${Math.min(did + 1, total)} of ${total}`;

  if (state.job) {
    return <MiniGameStage task={ALL_TASKS[state.job.taskId]} job={state.job} sub={sub} coins={coins}
      onStep={(id) => dispatch({ type: 'STEP', stepId: id })}
      onFinish={() => { dispatch({ type: 'FINISH_JOB' }); setStart({ ...last.current }); }}
      onLeave={() => { dispatch({ type: 'LEAVE_JOB' }); setStart({ ...last.current }); }} finishLabel="Finish" />;
  }

  const intro: WorldMessage | null = message === undefined && state.role === null
    ? { speaker: 'mayor', text: 'Welcome! I am Mayor Saima. We are opening the park again today. Tap “Go to the mayor” at the top to start.' }
    : message === undefined && state.phaseBreak
      ? { speaker: 'mayor', text: `The ${PARK_PHASES[state.phase - 1]} part is done. Thank you! Tap “Go to the mayor” at the top to start the next part.` }
      : message ?? null;

  const task: Task = {
    now: state.role === null ? 'Talk to Mayor Saima and choose who you want to be' : state.phaseBreak ? `Talk to Mayor Saima to start the ${phase} part` : 'Choose a job you would like to do',
    left: `${did} of ${total} jobs done · ${total - did} left${role ? ` · You are a ${role}` : ''}`,
    go: needMayor ? 'Go to the mayor' : undefined,
    jobs: needMayor ? undefined : PARK_TASKS.map((t) => ({ id: `site:${t.id}`, label: t.job, glyph: t.glyph, tint: t.tint })),
    list: PARK_PHASES.map((p, i) => {
      const n = i < state.phase ? PARK_SHIFTS : i === state.phase ? state.shift : 0;
      return { label: `${p} the park`, state: i < state.phase ? 'done' : i === state.phase ? 'now' : 'later', note: `${n} of ${PARK_SHIFTS} jobs done` };
    }),
  };

  return (
    <>
      <World task={task} key={`spawn-${spawn.k}`} map={map} start={spawn.p} look={look} message={intro} onDismiss={() => setMessage(null)} onMove={(p) => { last.current = p; }}
        onAction={(o) => {
          if (o.id === 'mayor') { setMessage(null); setRoles(true); return; }
          if (needMayor) { setMessage({ speaker: 'mayor', text: 'Come and talk to me first. Tap “Go to the mayor” at the top.' }); return; }
          dispatch({ type: 'PICK', taskId: o.id.slice('site:'.length) });
        }}
        hud={<Hud title="Riverside Park Day" coins={coins} onBack={onBack} backLabel="Back to the valley (progress saved)" />} />
      <Sheet visible={roles} title={state.role === null ? 'Who do you want to be today?' : state.phaseBreak ? 'Stay the same, or change?' : 'You are'} onClose={() => setRoles(false)}
        actions={state.role !== null ? (
          <Button label={state.phaseBreak ? `Start the ${phase} part` : 'Back to work'} testID="park-continue"
            onPress={() => { if (state.phaseBreak) dispatch({ type: 'CONTINUE' }); setRoles(false); setMessage({ speaker: 'mayor', text: 'Now tap “Choose a job” at the top.' }); }} />
        ) : <Text style={type.small}>Everyone helps. You can still do any job in the park.</Text>}>
        <View style={[{ gap: space.sm }, landscape && { flexDirection: 'row', flexWrap: 'wrap' }]}>
          {PARK_ROLES.map((r) => {
            const sel = state.role === r.id;
            const canSet = state.role === null || state.phaseBreak;
            return (
              <Tap key={r.id} testID={`role-${r.id}`} disabled={!canSet && !sel} onPress={() => {
                dispatch({ type: 'ROLE', role: r.id });
                if (state.role === null) { setRoles(false); setMessage({ speaker: 'mayor', text: `Great, a ${r.label}! Now tap “Choose a job” at the top. You can do 3 jobs in this part.` }); }
              }} accessibilityState={{ selected: sel }} accessibilityLabel={`${r.label}. ${r.description}`} style={[st.role, landscape && { width: '49%' }, sel && st.roleSel]}>
                <View style={{ flex: 1 }}><Text style={type.subtitle}>{r.label}</Text><Text style={type.small}>{r.description}</Text></View>
                {sel ? <CheckIcon size={22} /> : null}
              </Tap>
            );
          })}
        </View>
      </Sheet>
    </>
  );
}

const st = StyleSheet.create({
  role: { minHeight: TOUCH, flexDirection: 'row', alignItems: 'center', gap: space.md, backgroundColor: colors.surface, borderRadius: radius.md, borderWidth: 2, borderColor: colors.border, paddingHorizontal: space.md, paddingVertical: space.sm },
  roleSel: { borderColor: colors.primary, backgroundColor: colors.primarySoft },
});
