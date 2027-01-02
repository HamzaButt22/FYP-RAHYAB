/**
 * The valley: Level 1 (Valley Gate) and the journey hub in one walkable world.
 * Level 1 evidence is unchanged: reading signs = EXPLORATION (context, unscored); opening the gate = LEVEL_COMPLETE.
 */
import { useEffect, useMemo, useRef, useState, useContext } from 'react';
import { JOURNEY, type LevelDef } from '../core/journey';
import { valleyGate, VALLEY_AREAS, type GateState } from '../core/levels/interestLevels';
import { LevelRunner } from '../core/levels/runner';
import type { GameSession } from '../services/session';
import type { AvatarLook } from './engine/Avatar';
import type { Dir, Pos, WorldObject } from './engine/tilemap';
import { World, type WorldMessage } from './engine/World';
import { HostMenuContext, Hud, HudButton } from './Hud';
import { valleyMap } from './maps';
import type { Task } from '../ui/TaskBar';
import { useLandscape } from '../ui/theme';

export function ValleyWorld({ session, look, coins, start, startFacing, onMove, onEnterStop, onReflection, onExit, onWardrobe, onRotate, storageWarning, welcome }: {
  welcome?: string | null; onRotate?: () => void;
  session: GameSession; look: AvatarLook; coins: number; start: Pos; startFacing: Dir; onMove: (p: Pos, f: Dir) => void;
  onEnterStop: (l: LevelDef) => void; onReflection: () => void; onExit: () => void; onWardrobe: () => void; storageWarning: boolean;
}) {
  const landscape = useLandscape();
  const j = session.journey;
  const gateOpen = j.completed.includes('valley_gate');
  const runner = useRef<LevelRunner<GateState, any> | null>(null);
  const hosted = useContext(HostMenuContext) !== null; // the app's Home button replaces the back arrow
  const [gate, setGate] = useState<GateState>({ visited: [] });
  const [message, setMessage] = useState<WorldMessage | null>(welcome ? { speaker: 'mehr', text: welcome } : null);
  const [, force] = useState(0);
  const after = useRef<(() => void) | null>(null);

  // Level 1 runs while the gate is still closed
  useEffect(() => {
    if (gateOpen) return;
    const r = new LevelRunner<GateState, any>(session, valleyGate);
    runner.current = r;
    let alive = true;
    r.open().then(({ state, resumed }) => {
      if (!alive) return;
      setGate(state);
      if (!resumed) setMessage({ speaker: 'mehr', text: 'Assalam-o-alaikum! I am Ustad Mehr. The white bar at the top always tells you what to do. Tap the orange button “Take me there” and you will walk to the big gate.' });
    }).catch((e) => console.error('the gate could not open its place', e)); // the valley itself still works
    return () => { alive = false; };
  }, [gateOpen, session]);

  const map = useMemo(() => valleyMap(j, gate.visited), [j, gate.visited]);
  const done = j.completed.length;
  const next = JOURNEY.find((l) => l.index === j.currentIndex);

  const say = (text: string, speaker: WorldMessage['speaker'] = 'none', then?: () => void) => { after.current = then ?? null; setMessage({ text, speaker }); };

  const onAction = (o: WorldObject) => {
    if (o.id === 'mehr') {
      if (done === JOURNEY.length) return say('You have visited every place in the valley! Come, tell me what you enjoyed.', 'mehr', onReflection);
      if (!gateOpen) return say('Tap “Take me there” at the top to go to the big gate. You can also tap the signs to read them.', 'mehr');
      return say(`Your next stop is ${next?.title}. Tap “Take me there” at the top and you will walk there.`, 'mehr');
    }
    if (o.id.startsWith('sign:') && runner.current) {
      const area = VALLEY_AREAS.find((a) => a.id === o.id.slice(5))!;
      const r = runner.current.dispatch({ type: 'VISIT', area: area.id });
      setGate(r.state);
      return say(`${area.title}: ${area.text}`);
    }
    if (o.id === 'gate' && runner.current) {
      const r = runner.current.dispatch({ type: 'ENTER' });
      void r.done.then(() => force((n) => n + 1));
      return say('The gate is open! Tap “Take me there” at the top to go to your next stop.', 'mehr');
    }
    if (o.id.startsWith('stop:')) {
      const l = JOURNEY.find((x) => x.id === o.id.slice(5))!;
      if (o.done) return say(`You have finished ${l.title}. ★`);
      if (o.locked) return say(`${l.title} is locked. Finish stop ${j.currentIndex} first.`);
      return onEnterStop(l);
    }
  };

  const task: Task = {
    now: done === JOURNEY.length ? 'Talk to Ustad Mehr to finish' : gateOpen ? `Go to stop ${next?.index}: ${next?.title}` : 'Go to the big gate and open it',
    left: done === JOURNEY.length ? 'All stops done' : `${done} of ${JOURNEY.length} stops done · ${JOURNEY.length - done} left`,
    go: 'Take me there',
    list: JOURNEY.map((l) => ({ label: `${l.index}. ${l.title}`, state: j.completed.includes(l.id) ? 'done' : l.index === j.currentIndex ? 'now' : 'later' })),
  };

  return (
    <World map={map} task={task} start={start} startFacing={startFacing} look={look} onAction={onAction} onMove={onMove} message={message}
      onDismiss={() => { setMessage(null); const f = after.current; after.current = null; f?.(); }}
      hud={<Hud title="Valley" sub={storageWarning ? 'Could not save. Free some space' : undefined}
        coins={coins} stamps={`${done}/8`} onBack={hosted ? undefined : onExit} backLabel="Leave the game (progress is saved)" onHome={onExit} right={<>{onRotate ? <HudButton label={landscape ? '⟳ Rotate' : '⟳'} onPress={onRotate} testID="hud-rotate" /> : null}<HudButton label="Look" onPress={onWardrobe} testID="hud-wardrobe" /></>} />} />
  );
}
