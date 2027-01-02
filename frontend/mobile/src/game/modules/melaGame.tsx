// Apna Mela (G2) as a game module: five festival days of choosing stalls and "what would you do?" cards.
// The week plan gives each step the last day it plays (params { untilDay: 1-5 }); the game saves its place
// after every choice (encrypted, per student) and the next step carries on from the next morning.
//
// What reaches the result system: only the choices (melaBridge.ts turns each into choice_made pairs). The
// game's own reveal and results screens are not used: the app shows the results.

import { useCallback, useEffect, useMemo, useRef } from 'react';

import { MelaGame, type MelaHost } from '../mela/MelaGame.tsx';
import type { SessionEvent } from '../mela/logic/session.ts';
import { melaToGameEvents } from '../melaBridge.ts';
import { gamePrefix, stringStore } from '../localStore.ts';
import { melaSettings } from '../appSettings.ts';
import { CONTRACT_VERSION, type GameModule, type GameModuleProps } from '../contract.ts';
import { WithLocalKv } from './localKvGate.tsx';

const LAST_DAY = 5;

function untilDay(params: GameModuleProps['context']['params']): number {
  const n = params?.untilDay;
  return typeof n === 'number' && Number.isInteger(n) && n >= 1 && n <= LAST_DAY ? n : LAST_DAY;
}

function MelaModule({ context, host, menu }: GameModuleProps) {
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

  const stop = untilDay(context.params);
  const scope = context.scope;
  const onEvent = useCallback((e: SessionEvent) => {
    for (const ev of melaToGameEvents(e)) hostRef.current.emit(ev);
  }, []);

  return (
    <WithLocalKv background="#2C2260">
      {(kv) => (
        <Game
          key={`${scope}:${stop}`}
          host={{
            store: stringStore(kv, gamePrefix('mela', scope)),
            stopAfterDay: stop,
            onEvent,
            onStepComplete: () => finish(true),
            onExit: () => finish(false),
            appSettings: melaSettings(context),
            playerName: context.playerName,
            onMenu: menu?.open,
          }}
        />
      )}
    </WithLocalKv>
  );
}

// The host object is built once per mount: the game reads it through a ref, and a new object per render would
// only be churn.
function Game({ host }: { host: MelaHost }) {
  const stable = useMemo(() => host, []); // eslint-disable-line react-hooks/exhaustive-deps
  return <MelaGame host={stable} />;
}

export const melaGame: GameModule = {
  id: 'apna-mela',
  version: '1.0.0',
  kind: 'scene',
  measures: ['interests'],
  title: 'Apna Mela',
  contract: CONTRACT_VERSION,
  immersive: true,
  Screen: MelaModule,
};
