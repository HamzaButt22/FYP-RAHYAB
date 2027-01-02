// Valley Explorer (G1) as a game module: a walk through a valley with eight stops (roads, workshops, puzzles
// and a park day) and a journal. The week plan gives each step how far to play, either
//   { stopAfterLevel: n }   this many stops finished in all (the valley gate counts as the first), or
//   { untilReflection: true }  the whole journey, ending with the closing reflection.
// The game keeps its place after every stop (encrypted, per student), so a later step carries on where the
// last one stopped.
//
// What reaches the result system: the interest choices and the puzzle answers (valleyBridge.ts). The Big Five
// journal answers stay on the phone and are deleted when the journey ends; the game's own results screen is
// not used.

import { useCallback, useEffect, useMemo, useRef } from 'react';

import { ValleyExplorer, type AssessmentEvent, type RahYaabHostAdapter } from '../valley/index.ts';
import { valleyToGameEvents } from '../valleyBridge.ts';
import { gamePrefix, stringStore, type LocalKv } from '../localStore.ts';
import { CONTRACT_VERSION, type GameModule, type GameModuleProps } from '../contract.ts';
import { HostMenuContext } from '../valley/game/Hud.tsx';
import { WithLocalKv } from './localKvGate.tsx';

const STOPS = 9; // the valley gate and the eight stops

function stopAfter(params: GameModuleProps['context']['params']): number | undefined {
  const n = params?.stopAfterLevel;
  return typeof n === 'number' && Number.isInteger(n) && n >= 1 && n <= STOPS ? n : undefined;
}

function ValleyModule({ context, host, menu }: GameModuleProps) {
  const finished = useRef(false);
  const hostRef = useRef(host);
  useEffect(() => {
    hostRef.current = host;
  }, [host]);
  const finish = useCallback((completed: boolean) => {
    if (finished.current) return;
    finished.current = true;
    hostRef.current.finish(completed ? { completed: true } : { completed: false, leave: true });
  }, []);
  const onEvent = useCallback((e: AssessmentEvent) => {
    for (const ev of valleyToGameEvents(e)) hostRef.current.emit(ev);
  }, []);

  const scope = context.scope ?? 'default';
  const stop = stopAfter(context.params);
  const untilReflection = context.params?.untilReflection === true;

  return (
    <HostMenuContext.Provider value={menu ?? null}>
    <WithLocalKv background="#F4E9D2">
      {(kv) => (
        <Inner
          key={`${scope}:${stop ?? 'all'}`}
          kv={kv}
          scope={scope}
          stop={untilReflection ? undefined : stop}
          untilReflection={untilReflection}
          onEvent={onEvent}
          finish={finish}
          sound={context.sound}
          haptics={context.haptics}
          reducedMotion={context.reducedMotion}
        />
      )}
    </WithLocalKv>
    </HostMenuContext.Provider>
  );
}

// The game opens its session when it gets an adapter, so the adapter is built once per mount.
function Inner(p: {
  kv: LocalKv; scope: string; stop: number | undefined; untilReflection: boolean;
  onEvent: (e: AssessmentEvent) => void; finish: (completed: boolean) => void;
  sound?: boolean; haptics?: boolean; reducedMotion?: boolean;
}) {
  const adapter = useMemo<RahYaabHostAdapter>(() => ({
    studentId: p.scope,
    consentGranted: true, // the app's own consent screens come first (FR-83)
    language: 'en',
    mode: 'student',
    // The game's copy of its event log stays on the phone; the app takes every event through onEvent.
    eventSink: { send: async () => undefined },
    storage: stringStore(p.kv, gamePrefix('valley', p.scope)),
    onComplete: () => undefined,
    onExit: () => p.finish(false),
    onEvent: p.onEvent,
    stopAfterLevel: p.stop,
    untilReflection: p.untilReflection,
    onStepComplete: () => p.finish(true),
    sound: p.sound,
    haptics: p.haptics,
    reducedMotion: p.reducedMotion,
  }), []); // eslint-disable-line react-hooks/exhaustive-deps
  return <ValleyExplorer adapter={adapter} />;
}

export const valleyExplorer: GameModule = {
  id: 'valley-explorer',
  version: '1.0.0',
  kind: 'scene',
  measures: ['interests', 'aptitude:PLN', 'aptitude:SPA', 'aptitude:ABS', 'aptitude:LOG'],
  title: 'Valley Explorer',
  contract: CONTRACT_VERSION,
  immersive: true,
  Screen: ValleyModule,
};
