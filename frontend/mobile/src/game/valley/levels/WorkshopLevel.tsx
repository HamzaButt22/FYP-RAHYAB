/** Level 4 — The Makers' Workshop. Walk around the room; spend 10 time blocks at the benches you like. */
import { useMemo, useRef, useState } from 'react';
import { Text } from 'react-native';
import { canCloseDay, canPick, careerWorkshop, totalRounds, WORKSHOP_BLOCKS, WORKSHOP_MAX_ROUNDS, WORKSHOP_MIN_ROUNDS } from '../core/levels/interestLevels';
import { ALL_TASKS, WORKSHOP_TASKS } from '../core/tasks';
import type { Dir, Pos } from '../game/engine/tilemap';
import { World, type WorldMessage } from '../game/engine/World';
import { Hud } from '../game/Hud';
import { workshopMap, WORKSHOP_START } from '../game/maps';
import { MiniGameStage } from '../game/minigames/MiniGameStage';
import { Button, Sheet } from '../ui/components';
import type { Task } from '../ui/TaskBar';
import { type } from '../ui/theme';
import { useLevel } from '../ui/useLevel';
import type { LevelProps } from './types';

export function WorkshopLevel({ session, onComplete, onBack, look, coins }: LevelProps) {
  const { state, dispatch, resumed } = useLevel(session, careerWorkshop, onComplete);
  const [message, setMessage] = useState<WorldMessage | null | undefined>(undefined);
  const last = useRef<{ p: Pos; f: Dir }>({ p: WORKSHOP_START, f: 'up' });
  const [spawn, setSpawn] = useState<{ p: Pos; k: number }>({ p: WORKSHOP_START, k: 0 });
  const setStart = (p: Pos) => setSpawn((sp) => ({ p, k: sp.k + 1 }));
  const map = useMemo(() => state ? workshopMap(state.rounds, (id) => canPick(state, id), canCloseDay(state)) : null, [state]);
  if (!state || !map) return null;
  // One job takes two of the ten time blocks (start and finish), so the player is told jobs, not blocks.
  const jobs = (blocks: number) => Math.floor(blocks / 2);
  const more = jobs(state.blocks);
  const did = totalRounds(state);
  const jobsLeft = more === 1 ? 'Time for 1 more job' : `Time for ${more} more jobs`;

  if (state.job) {
    return (
      <>
        <MiniGameStage task={ALL_TASKS[state.job.taskId]} job={state.job} sub="The Makers’ Workshop" coins={coins}
          onStep={(id) => dispatch({ type: 'STEP', stepId: id })} onFinish={() => { dispatch({ type: 'FINISH_JOB' }); setStart({ ...last.current.p }); }}
          onLeave={() => { dispatch({ type: 'LEAVE_JOB' }); setStart({ ...last.current.p }); }} />
        <Sheet visible={state.bonusOffer} title="Great work!" actions={<>
          <Button label="Yes, keep working here" variant="accent" onPress={() => { dispatch({ type: 'BONUS', take: true }); setStart({ ...last.current.p }); }} testID="bonus-yes" />
          <Button label="No, I am done here" variant="secondary" onPress={() => { dispatch({ type: 'BONUS', take: false }); setStart({ ...last.current.p }); }} testID="bonus-no" />
        </>}>
          <Text style={type.body}>Do you want to stay and make it even better? You can say no.{jobs(state.blocks - 1) < more ? ` If you stay, you will have time for ${jobs(state.blocks - 1)} more ${jobs(state.blocks - 1) === 1 ? 'job' : 'jobs'}, not ${more}.` : ''}</Text>
        </Sheet>
      </>
    );
  }

  const intro: WorldMessage | null = message === undefined && totalRounds(state) === 0 && !resumed
    ? { speaker: 'mehr', text: `Tap “Choose a job” at the top to see all ${WORKSHOP_TASKS.length} jobs. Pick one you like. Do at least ${WORKSHOP_MIN_ROUNDS} jobs. You have time for ${jobs(WORKSHOP_BLOCKS)}. You can do the same job again. No choice is wrong.` }
    : message ?? null;

  const task: Task = {
    now: more === 0 ? 'You are done. Go to the exit' : did === 0 ? 'Choose a job you would like to do' : canCloseDay(state) ? 'Choose another job, or leave' : 'Choose your next job',
    left: did < WORKSHOP_MIN_ROUNDS ? `${did} done · do at least ${WORKSHOP_MIN_ROUNDS - did} more` : `${did} done · ${more === 0 ? 'no time left' : jobsLeft.toLowerCase()}`,
    go: canCloseDay(state) ? 'Leave' : undefined,
    jobs: more === 0 ? undefined : WORKSHOP_TASKS.map((t) => {
      const n = state.rounds[t.id] ?? 0;
      return { id: `bench:${t.id}`, label: t.job, glyph: t.glyph, tint: t.tint, full: !canPick(state, t.id), note: n === 0 ? undefined : `Done ${n} ${n === 1 ? 'time' : 'times'}` };
    }),
    list: [
      ...WORKSHOP_TASKS.map((t) => {
        const n = state.rounds[t.id] ?? 0;
        return { label: t.job, state: n > 0 ? 'done' as const : 'later' as const, note: n === 0 ? 'Not tried' : n === 1 ? 'Done 1 time' : `Done ${n} times` };
      }),
      { label: 'Leave by the exit', state: more === 0 ? 'now' : 'later', note: canCloseDay(state) ? 'You can leave now' : `After ${WORKSHOP_MIN_ROUNDS} jobs` },
    ],
  };

  return (
    <World task={task} key={`spawn-${spawn.k}`} map={map} start={spawn.p} look={look} message={intro} onDismiss={() => setMessage(null)}
      onMove={(p, f) => { last.current = { p, f }; }}
      onAction={(o) => {
        if (o.id === 'door') {
          if (canCloseDay(state)) dispatch({ type: 'CLOSE_DAY' });
          else setMessage({ text: `Do at least ${WORKSHOP_MIN_ROUNDS} jobs before you leave. You have done ${did}.` });
          return;
        }
        const id = o.id.slice('bench:'.length);
        if (canPick(state, id)) dispatch({ type: 'PICK', taskId: id });
        else setMessage({ text: state.blocks < 2 ? 'There is no time left for another job. Tap “Leave” at the top.' : `You have done this ${WORKSHOP_MAX_ROUNDS} times. Try another job!` });
      }}
      hud={<Hud title="The Makers’ Workshop" coins={coins} onBack={onBack} backLabel="Back to the valley (progress saved)" />} />
  );
}
