// Naya Shehar (G3) as a game module: rebuild a flood-hit town over a prologue and four weeks. The week plan
// gives each step `{ week: n }` (0 = the game's prologue, played as practice). One step plays that week of the
// game: its dialogue, planner, forced choices, puzzles, a building and a letter. The game saves after every
// action (encrypted, per student), so leaving mid-week and coming back carries on where it stopped.
//
// What reaches the result system: forced choices, the planner ranking, reactions and puzzle results
// (sheharBridge.ts). The game's own join, class sync, settings, results and "start over" screens are not used:
// the app does those. Inside the app a week opens when the app's week loop gets there, not 7 days later.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BackHandler, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { sheharSettings } from '../appSettings.ts';
import { CONTRACT_VERSION, type GameMenu, type GameModule, type GameModuleProps } from '../contract.ts';
import { gamePrefix, sheharStore, type LocalKv } from '../localStore.ts';
import { backAction } from '../sheharBack.ts';
import { sheharToGameEvents } from '../sheharBridge.ts';
import { useGameOrientation } from '../valley/game/orientation.ts';
import { GameEngine } from '../shehar/game/engine/GameEngine.ts';
import { type Week } from '../shehar/assessment/types.ts';
import { GameProvider, useGame, useTheme } from '../shehar/state/GameProvider.tsx';
import { NavContext, type Nav, type Route } from '../shehar/nav.tsx';
import { audio } from '../shehar/services/audio.ts';
import Welcome from '../shehar/routes/welcome.tsx';
import Intro from '../shehar/routes/intro.tsx';
import AvatarScreen from '../shehar/routes/avatar.tsx';
import Play from '../shehar/routes/play.tsx';
import Pause from '../shehar/routes/pause.tsx';
import { WithLocalKv } from './localKvGate.tsx';

const HOSTED = ['/welcome', '/intro', '/avatar', '/play', '/pause'];
/** The game's own end-of-week screens: inside the app they mean "this week's step is done". */
const WEEK_DONE = ['/town', '/reveal', '/results', '/summary'];

const clock = () => Date.now();

/** The game week this step plays; without `params.week` (the game lab) it plays the next unplayed week. */
function targetWeek(context: GameModuleProps['context']): Week {
  const w = context.params?.week;
  return (typeof w === 'number' && Number.isInteger(w) && w >= 0 && w <= 4 ? w : 4) as Week;
}

function SheharModule({ context, host, menu }: GameModuleProps) {
  useGameOrientation('portrait');
  const hostRef = useRef(host);
  useEffect(() => {
    hostRef.current = host;
  }, [host]);
  const finished = useRef(false);
  const finish = useCallback((completed: boolean) => {
    if (finished.current) return;
    finished.current = true;
    hostRef.current.finish(completed ? { completed: true } : { completed: false, leave: true });
  }, []);
  useEffect(() => {
    void audio.init(); // the provider releases it when the game closes
  }, []);
  return (
    <WithLocalKv background="#FFF6E5">
      {(kv) => <Inner kv={kv} context={context} host={host} finish={finish} hostRef={hostRef} appMenu={menu} />}
    </WithLocalKv>
  );
}

function Inner(p: {
  kv: LocalKv;
  context: GameModuleProps['context'];
  host: GameModuleProps['host'];
  hostRef: React.RefObject<GameModuleProps['host']>;
  finish: (completed: boolean) => void;
  appMenu?: GameMenu;
}) {
  const engine = useMemo(() => {
    const store = sheharStore(p.kv, gamePrefix('shehar', p.context.scope), (events) => {
      for (const e of events) for (const ev of sheharToGameEvents(e.event)) p.hostRef.current.emit(ev);
    });
    const e = new GameEngine(store, clock, false, undefined, 0);
    // The app's settings decide: accessible task mode (not measured), less motion, vibration, sound, text size.
    e.updateSettings(sheharSettings(p.context));
    e.skipJoin();
    return e;
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <SafeAreaProvider>
      <GameProvider engine={engine} playerName={p.context.playerName}>
        <Host target={targetWeek(p.context)} finish={p.finish} appMenu={p.appMenu} />
      </GameProvider>
    </SafeAreaProvider>
  );
}

/** Which screen shows, and when this step is over. */
function Host({ target, finish, appMenu }: { target: Week; finish: (completed: boolean) => void; appMenu?: GameMenu }) {
  const { engine, act } = useGame();
  const { c } = useTheme();
  const [broken, setBroken] = useState(false);
  if (broken) throw new Error('the week could not start'); // the app shows its message with a way on

  /** Start (or resume) the game week for this step: never ahead of the step, and catching up if behind. */
  const startWeek = useCallback((): boolean => {
    const se = engine.state.session;
    if (se) return se.week <= target;
    const next = engine.currentWeek();
    if (next === null || next > target) return false; // already played
    // Not "already played": saying so would mark an unplayed week as done.
    if (!act((e) => e.startOrResume(next))) queueMicrotask(() => setBroken(true));
    return true;
  }, [engine, act, target]);

  const first = (): Route => {
    if (!engine.state.introSeen) return '/welcome';
    if (!engine.state.avatar) return '/avatar';
    return '/play';
  };
  const [stack, setStack] = useState<Route[]>(() => [first()]);

  const go = useCallback(
    (route: Route, mode: 'push' | 'replace') => {
      if (WEEK_DONE.includes(route)) return finish(true);
      if (route === '/exit' || route === '/menu' || route === '/locked') return finish(false);
      if (route === '/join') {
        act((e) => e.skipJoin());
        route = '/play';
      }
      if (route === '/play' && !startWeek()) return finish(true);
      if (!HOSTED.includes(route)) return; // a screen the app does not host
      // A double tap asks twice for the same screen: it opens once.
      setStack((st) => (mode === 'replace' ? [...st.slice(0, -1), route] : st[st.length - 1] === route ? st : [...st, route]));
    },
    [act, finish, startWeek],
  );

  const nav = useMemo<Nav>(
    () => ({
      push: (r) => go(r, 'push'),
      replace: (r) => go(r, 'replace'),
      back: () => setStack((st) => (st.length > 1 ? st.slice(0, -1) : st)),
      canGoBack: () => stack.length > 1,
      dismissAll: () => setStack((st) => st.slice(0, 1)),
      appMenu,
    }),
    [go, stack.length, appMenu],
  );

  // The phone's back button pauses during play instead of quitting the week (FR-15).
  const stackRef = useRef(stack);
  useEffect(() => {
    stackRef.current = stack;
  }, [stack]);
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      const action = backAction(stackRef.current);
      if (action === 'pause') go('/pause', 'push');
      else if (action === 'back') setStack((st) => st.slice(0, -1));
      else finish(false);
      return true;
    });
    return () => sub.remove();
  }, [go, finish]);

  // Arriving straight on the week (a returning player): make sure it has started.
  useEffect(() => {
    if (stack[0] === '/play' && !startWeek()) finish(true);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const top = stack[stack.length - 1];
  const under = top === '/pause' ? stack[stack.length - 2] : top;
  return (
    <NavContext.Provider value={nav}>
      <View style={{ flex: 1, backgroundColor: c.bg }}>
        <Screen route={under} />
        {top === '/pause' ? (
          <View style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 }}>
            <Pause />
          </View>
        ) : null}
      </View>
    </NavContext.Provider>
  );
}

function Screen({ route }: { route: Route | undefined }) {
  switch (route) {
    case '/welcome':
      return <Welcome />;
    case '/intro':
      return <Intro />;
    case '/avatar':
      return <AvatarScreen />;
    case '/play':
      return <Play />;
    default:
      return null;
  }
}

export const nayaShehar: GameModule = {
  id: 'naya-shehar',
  version: '1.0.0',
  kind: 'scene',
  measures: ['interests', 'aptitude:SPA', 'aptitude:ABS', 'aptitude:NUM', 'aptitude:LOG', 'aptitude:PLN', 'aptitude:VRB'],
  title: 'Naya Shehar',
  contract: CONTRACT_VERSION,
  immersive: true,
  Screen: SheharModule,
};
