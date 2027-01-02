/**
 * <ValleyExplorer adapter={...} /> — the single component RahYaab mounts on its assessment screen.
 *
 * Navigation inside the module is a small state machine (not a router) so the module works under any
 * host navigator (React Navigation, Expo Router, ...) without adding routes to RahYaab.
 */
import React, { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { ActivityIndicator, AppState, BackHandler, Text, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import type { RahYaabHostAdapter } from './adapter.ts';
import type { AssessmentEvent } from './contract/events.ts';
import { valleyFx } from './services/fx.ts';
import { RewardLayer } from './ui/RewardLayer';
import { JOURNEY, type LevelDef } from './core/journey.ts';
import type { PlayableLevelId } from './core/progress.ts';
import { CaravanLevel } from './levels/CaravanLevel';
import { MapRoomLevel } from './levels/MapRoomLevel';
import { OrdersLevel } from './levels/OrdersLevel';
import { ParkLevel } from './levels/ParkLevel';
import { PatternGateLevel } from './levels/PatternGateLevel';
import type { LevelProps } from './levels/types';
import { VaultLocksLevel } from './levels/VaultLocksLevel';
import { WorkshopLevel } from './levels/WorkshopLevel';
import { LevelIntro } from './screens/LevelIntro';
import { Reflection } from './screens/Reflection';
import { ConsentRequiredError, GameSession } from './services/session.ts';
import { Button, Guide, Screen } from './ui/components';
import { AvatarCreator } from './game/AvatarCreator';
import { DEFAULT_LOOK, type AvatarLook } from './game/engine/Avatar';
import type { Dir, Pos } from './game/engine/tilemap.ts';
import { VALLEY_INSIDE, VALLEY_START } from './game/maps.ts';
import { coinsFromEvents } from './game/rewards.ts';
import { ValleyWorld } from './game/ValleyWorld';
import { useGameOrientation, type GameOrientation } from './game/orientation';
import { Journal } from './game/Journal';
import { big5Event, pendingJournalPage, type JournalPage } from './core/bigfive/journal.ts';
import { bigFiveAnswers } from './core/bigfive/scoring.ts';
import { colors, space, type } from './ui/theme';

const LEVEL_SCREENS: Record<Exclude<PlayableLevelId, 'valley_gate'>, React.ComponentType<LevelProps>> = {
  crossroads_caravan: CaravanLevel,
  workshop_orders: OrdersLevel,
  career_workshop: WorkshopLevel,
  map_room: MapRoomLevel,
  pattern_gate: PatternGateLevel,
  park_mission: ParkLevel,
  vault_locks: VaultLocksLevel,
};

/** the only stop finished inside the valley itself is the gate; its message is shown after the journal page */
const GATE_OPEN_TEXT = 'The gate is open! Tap “Take me there” at the top to go to your next stop.';

type View_ =
  | { name: 'loading' }
  | { name: 'blocked'; message: string }
  | { name: 'error'; message: string }
  | { name: 'map'; welcome?: string; start: Pos; facing: Dir; visit: number }
  | { name: 'creator'; first: boolean }
  | { name: 'journal'; page: JournalPage; welcome?: string }
  | { name: 'intro'; level: LevelDef; resuming: boolean }
  | { name: 'level'; level: LevelDef }
  | { name: 'reflection' }
  /** this week's goal is reached: the app is told once, then takes over */
  | { name: 'handoff' };

export function ValleyExplorer({ adapter }: { adapter: RahYaabHostAdapter }) {
  // Every recorded event also plays its sound and reward animation (game/cues.ts). The app still receives
  // each event first and unchanged; the feedback never alters what is recorded.
  const withFx = useMemo<RahYaabHostAdapter>(() => {
    valleyFx.configure({ sound: adapter.sound, haptics: adapter.haptics, reducedMotion: adapter.reducedMotion });
    return {
      ...adapter,
      onEvent: (e) => {
        adapter.onEvent?.(e);
        valleyFx.onEvent(e);
      },
    };
  }, [adapter]);
  // Soft music while the game is open, quiet when the app is not in front.
  useEffect(() => {
    valleyFx.startMusic();
    const sub = AppState.addEventListener('change', (st) => valleyFx.suspend(st !== 'active'));
    return () => { sub.remove(); valleyFx.dispose(); };
  }, []);
  return (
    <SafeAreaProvider>
      {/* A full-screen landscape game, like Apna Mela (G07-G12): the clock sat on top of the task header */}
      <StatusBar hidden />
      <View style={{ flex: 1 }}>
        <ValleyExplorerInner adapter={withFx} />
        <RewardLayer />
      </View>
    </SafeAreaProvider>
  );
}

function ValleyExplorerInner({ adapter }: { adapter: RahYaabHostAdapter }) {
  const [view, setView] = useState<View_>({ name: 'loading' });
  const [session, setSession] = useState<GameSession | null>(null);
  const [, rerender] = useReducer((x: number) => x + 1, 0);
  const viewRef = useRef(view);
  useEffect(() => { viewRef.current = view; }, [view]);
  // A finished stop's celebration waits until the student has left it (journal page, valley or hand-off).
  useEffect(() => { if (view.name !== 'level' && view.name !== 'intro') valleyFx.flushCelebration(); }, [view]);

  const [attempt, setAttempt] = useState(0);
  const [look, setLook] = useState<AvatarLook>(DEFAULT_LOOK);
  const [coins, setCoins] = useState(0);
  const where = useRef<{ pos: Pos | null; facing: Dir }>({ pos: null, facing: 'up' });

  /** Big Five journal statements already answered or skipped (from stored events; updated as the student answers) */
  const seen = useRef<Set<string>>(new Set());

  const visits = useRef(0);
  /** Build the valley view — or the journal page still owed for a finished stop. Reads refs only in handlers. */
  const mapView = useCallback((s: GameSession | null, welcome?: string): View_ => {
    const page = s ? pendingJournalPage(s.journey.completed, seen.current) : null;
    if (page) return { name: 'journal', page, welcome };
    return {
      name: 'map', welcome, visit: ++visits.current, facing: where.current.facing,
      start: where.current.pos ?? (s?.journey.completed.includes('valley_gate') ? VALLEY_INSIDE : VALLEY_START),
    };
  }, []);

  /** The week's goal (the app's week plan): this many stops finished, or the closing reflection. */
  const stopReached = useCallback(
    (s: GameSession | null) => !!s && adapter.stopAfterLevel !== undefined && s.journey.completed.length >= adapter.stopAfterLevel,
    [adapter.stopAfterLevel],
  );
  /** Where to go after a stop or a journal page: the valley, or, when the week's goal is reached and no journal
   * page is owed, back to the app. */
  const nextView = useCallback(
    (s: GameSession | null, welcome?: string): View_ =>
      stopReached(s) && !(s && pendingJournalPage(s.journey.completed, seen.current)) ? { name: 'handoff' } : mapView(s, welcome),
    [stopReached, mapView],
  );
  const handedOff = useRef(false);
  /** work that waits until the app has saved its place (so a crash in between can never replay the journey) */
  const afterHandoff = useRef<(() => void) | null>(null);
  useEffect(() => {
    if (view.name !== 'handoff' || handedOff.current) return;
    handedOff.current = true;
    adapter.onStepComplete?.();
    afterHandoff.current?.();
  }, [view.name, adapter]);

  /** the events the coin count is worked out from: loaded from storage, then kept up to date as events happen */
  const coinEvents = useRef<AssessmentEvent[]>([]);
  const refreshCoins = useCallback(async (s: GameSession) => {
    try {
      coinEvents.current = [...await s.events()];
      setCoins(coinsFromEvents(coinEvents.current));
    } catch { /* the coin count is decoration: keep the last one */ }
  }, []);
  useEffect(() => valleyFx.onCoinEvent((e) => {
    if (coinEvents.current.some((x) => x.event_id === e.event_id)) return;
    coinEvents.current = [...coinEvents.current, e];
    setCoins(coinsFromEvents(coinEvents.current));
  }), []);
  const [orientation, setOrientation] = useState<GameOrientation>('landscape');
  const orientRef = useRef<GameOrientation>('landscape');
  useGameOrientation(orientation);
  const savePrefs = useCallback((s: GameSession, l: AvatarLook) => s.store.setPrefs(adapter.studentId, { look: l, pos: where.current.pos, facing: where.current.facing, orientation: orientRef.current }), [adapter.studentId]);

  // Open (or resume) the session. Cancelled if the module unmounts before storage answers.
  useEffect(() => {
    let alive = true;
    const open = async () => {
        const { session: s } = await GameSession.open(adapter);
        if (!alive) { s.sync.stop(); return; }
        const prefs = await s.store.getPrefs<{ look: AvatarLook; pos: Pos | null; facing: Dir; orientation?: GameOrientation }>(adapter.studentId);
        if (!alive) { s.sync.stop(); return; }
        if (prefs?.look) setLook(prefs.look);
        seen.current = new Set(bigFiveAnswers(await s.events()).keys());
        where.current = { pos: prefs?.pos ?? null, facing: prefs?.facing ?? 'up' };
        if (prefs?.orientation) { orientRef.current = prefs.orientation; setOrientation(prefs.orientation); }
        setSession(s);
        void refreshCoins(s);
        const active = s.journey.activeLevel && s.journey.activeLevel !== 'valley_gate' ? JOURNEY.find((l) => l.id === s.journey.activeLevel) : undefined;
        setView(!prefs?.look ? { name: 'creator', first: true } : active ? { name: 'intro', level: active, resuming: true } : nextView(s));
    };
    open().catch((e) => {
        if (!alive) return;
        if (e instanceof ConsentRequiredError) setView({ name: 'blocked', message: 'Please finish the consent step in RahYaab first. Nothing has been recorded.' });
        else { console.error('the valley did not open', e); setView({ name: 'error', message: 'The valley did not open. Your saved place is safe. Tap Try again.' }); }
    });
    return () => { alive = false; };
  }, [adapter, attempt, refreshCoins, nextView]);

  // Re-render on every commit; when a stop is finished inside the valley (the gate), open its journal page.
  useEffect(() => (session ? session.subscribe(() => {
    rerender();
    if (viewRef.current.name === 'map' && (pendingJournalPage(session.journey.completed, seen.current) || stopReached(session))) setView(nextView(session, GATE_OPEN_TEXT));
  }) : undefined), [session, mapView, nextView, stopReached]);
  useEffect(() => () => session?.sync.stop(), [session]);

  // background / foreground: stop the clock, persist, try to upload
  useEffect(() => {
    if (!session) return;
    const sub = AppState.addEventListener('change', (st) => {
      if (st === 'active') void session.resume('foreground');
      else void session.pause(st);
    });
    return () => sub.remove();
  }, [session]);

  const toMap = useCallback(async () => {
    if (session?.journey.activeLevel) {
      await session.commit({ events: [{ level: session.journey.activeLevel, type: 'LEVEL_EXIT', data: { reason: 'back_to_map' } }], actions: [{ type: 'CLOSE_LEVEL' }] });
    }
    if (session) void refreshCoins(session);
    setView(nextView(session));
  }, [session, refreshCoins, nextView]);

  // Android hardware back button
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      const v = viewRef.current;
      if (v.name === 'level' || v.name === 'intro' || v.name === 'reflection' || (v.name === 'creator' && !v.first)) { void toMap(); return true; }
      if (v.name === 'journal') return true; // finish (or skip) the page with the on-screen buttons
      if (v.name === 'map' || v.name === 'blocked' || v.name === 'error') { adapter.onExit(); return true; }
      return true; // swallow while loading
    });
    return () => sub.remove();
  }, [adapter, toMap]);

  if (view.name === 'loading' || (!session && view.name !== 'blocked' && view.name !== 'error')) {
    return <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.parchment }}><ActivityIndicator size="large" color={colors.primary} /><Text style={[type.small, { marginTop: space.md }]}>Opening the valley…</Text></View>;
  }
  if (view.name === 'blocked' || view.name === 'error') {
    return (
      <Screen footer={<>{view.name === 'error' ? <Button label="Try again" onPress={() => { setView({ name: 'loading' }); setAttempt((n) => n + 1); }} /> : null}<Button label="Back to RahYaab" variant="secondary" onPress={adapter.onExit} /></>}>
        <View style={{ height: space.xl }} />
        <Guide>{view.message}</Guide>
      </Screen>
    );
  }
  const s = session!;

  switch (view.name) {
    case 'journal': {
      const page = view.page;
      return <Journal key={page.level} items={page.items} first={page.first}
        onAnswer={async (id, answer, ms) => { seen.current.add(id); await s.commit({ events: [big5Event(page.level, id, answer, ms)] }); }}
        onDone={() => setView(nextView(s, view.welcome))} />;
    }
    case 'creator':
      return <AvatarCreator first={view.first} initial={look} stopsDone={s.journey.completed.length}
        onDone={(l) => { setLook(l); void savePrefs(s, l); setView(mapView(s)); }} />;
    case 'map': {
      return <ValleyWorld key={`visit-${view.visit}`} session={s} look={look} coins={coins} start={view.start} startFacing={view.facing}
        welcome={view.welcome} storageWarning={!!s.storageError}
        onMove={(p, f) => { where.current = { pos: p, facing: f }; }}
        onEnterStop={(l) => { void savePrefs(s, look); setView({ name: 'intro', level: l, resuming: s.journey.levelStates[l.id] !== undefined }); }}
        onReflection={() => setView({ name: 'reflection' })} onWardrobe={() => setView({ name: 'creator', first: false })}
        onRotate={() => { const o: GameOrientation = orientRef.current === 'landscape' ? 'portrait' : 'landscape'; orientRef.current = o; setOrientation(o); void savePrefs(s, look); }}
        onExit={() => { void savePrefs(s, look); adapter.onExit(); }} />;
    }
    case 'intro':
      return <LevelIntro level={view.level} resuming={view.resuming} onBack={toMap} onStart={() => setView({ name: 'level', level: view.level })} />;
    case 'level': {
      const LevelScreen = LEVEL_SCREENS[view.level.id as Exclude<PlayableLevelId, 'valley_gate'>];
      return <LevelScreen key={view.level.id} session={s} look={look} coins={coins} onBack={toMap}
        onComplete={() => { void refreshCoins(s); setView(nextView(s, `★ You finished ${view.level.title}! New stamp and +20 coins. ${s.journey.completed.length === JOURNEY.length ? 'You have done every stop! Tap “Take me there” to talk to me.' : 'Tap “Take me there” at the top to go to the next one.'}`)); }} />;
    }
    case 'reflection':
      return <Reflection onDone={async ({ favourite, feeling }) => {
        await s.commit({
          events: [
            { level: 'journey', type: 'REFLECTION_RESPONSE', data: { question_id: 'favourite_activity', answer: favourite, scored: false } },
            { level: 'journey', type: 'REFLECTION_RESPONSE', data: { question_id: 'journey_feeling', answer: feeling, scored: false } },
          ],
          actions: [{ type: 'COMPLETE_REFLECTION' }],
        });
        // The game's own summary of the student's interests is not shown: the app's results screen (computed
        // on the server from the choices the app has already received) replaces it. Its local copy of the
        // event log is no longer needed once the journey is finished, so it is removed (data minimisation).
        // Its summary is not used, so a fault in it must not keep the student on this page.
        try { await s.finish(); } catch (e) { console.error('journey summary failed', e); }
        afterHandoff.current = () => { void s.purgeIfDelivered(); };
        setView({ name: 'handoff' });
      }} />;
    case 'handoff':
      return <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.parchment }}><ActivityIndicator size="large" color={colors.primary} /><Text style={[type.small, { marginTop: space.md }]}>Saving your place…</Text></View>;
  }
}
