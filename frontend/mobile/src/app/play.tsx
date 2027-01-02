// The week player (FR-14-17): plays the next step of the week plan as a real run. Events go to the
// encrypted outbox; the prologue is practice (FR-14). After each finished step the place is saved (FR-15)
// and the next step starts; after a week's last step the week is recorded (week_complete) and the Sunday
// diary (S-09) opens. Scored choices are also written to the student's journal on this phone, for the diary
// and the letter. "Take a break" leaves at any time and keeps the place; "?" re-opens the help (FR-16).
// A student can also play one game they chose, restart it or skip it (FR-117, FR-118), from the menu inside
// the game. There is no timer and no right or wrong anywhere (FR-17). Before the first game with puzzles in a sitting,
// a 20-second tapping warm-up records the phone's input baseline (FR-21); it is never scored. Before a scored
// week's last game, that week's value moment asks its dilemmas (FR-92), until each has an answer.

import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { confirmRestart } from '@/components/confirmRestart';
import { showDialog } from '@/components/dialog';
import { gameOf } from '@/components/GameBanner';
import { EmptyState } from '@/components/EmptyState';
import { GameMenuSheet } from '@/components/GameMenuSheet';
import { HowToPlay, useFirstHowTo } from '@/components/HowToPlay';
import { Header } from '@/components/Header';
import { Screen } from '@/components/Screen';
import { journalingSink } from '@/diary/store';
import { needsCalibration } from '@/game/calibration';
import { CONTENT_VERSION } from '@/game/content';
import type { GameModule, GameResult, JsonObject } from '@/game/contract';
import { restart } from '@/game/gameActions';
import { syncGames } from '@/game/gameApi';
import { GameScreen } from '@/game/GameScreen';
import { scopeFor } from '@/game/localStore';
import { ACTIVE_PLAN, loadProgress, moduleStore, saveProgress } from '@/game/progress';
import { puzzleSink } from '@/results/local';
import { calibrationBlock } from '@/game/modules/calibrationBlock';
import { valueMoment } from '@/game/modules/valueMoment';
import { findModule } from '@/game/registry';
import { createRun, type Run } from '@/game/run';
import { loadValuePicks, pendingDilemmas, valueSink, type WorkValuesData } from '@/game/values';
import { GAME_IDS, gameState, isGame, type GameId } from '@/game/status';
import { advance, currentStep, gameDone, gamesClosed, skipGame, unskipGame, type Week } from '@/game/weekLoop';
import workValues from '@/game/work_values.json';
import { calledName } from '@/profile/profile';
import { cachedProfile } from '@/profile/profileApi';
import { useSettings } from '@/settings/SettingsProvider';
import { useAppState } from '@/state/AppState';
import { getKv, getOutbox, outboxSink, SESSION_ID, syncNow } from '@/sync/runtime';
import { space } from '@/theme/tokens';

type Playing = {
  run: Run;
  module: GameModule;
  week: Week;
  params: JsonObject | undefined;
  /** 1-based step number in this week, so the student can see where the week ends. */
  step: number;
};
type Shown =
  | { kind: 'loading' }
  | { kind: 'playing'; playing: Playing }
  | { kind: 'problem' };

/** Long enough for a closing game to write its last save, so a restart never brings the old place back. */
const CLOSING_MS = 400;

const WORK_VALUES = workValues as unknown as WorkValuesData;

/** The warm-up ran in this sitting (one app launch, like SESSION_ID). */
let warmedUp = false;

const goHome = () => (router.canGoBack() ? router.back() : router.replace('/home'));

export default function PlayScreen() {
  const { t } = useTranslation();
  const { session, profiles } = useAppState();
  const studentId = session?.studentId ?? '';
  const { settings, effective } = useSettings();
  // FR-97: what the student set under You, for the games (contract 2.2.0).
  const shared = {
    reducedMotion: effective.reduceMotion,
    haptics: effective.haptics,
    sound: effective.sound,
    textScale: settings.textScale,
    highContrast: settings.highContrast,
  };
  // The name in the student's profile now, or the one this phone keeps for them. null until it is known.
  const entry = profiles.find((p) => p.studentId === studentId);
  const onPhone = entry?.nickname || entry?.name || '';
  const [playerName, setPlayerName] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    void getKv()
      .then((kv) => {
        const p = cachedProfile(kv, studentId);
        if (live) setPlayerName((p && calledName(p)) || onPhone);
      })
      .catch(() => live && setPlayerName(onPhone));
    return () => {
      live = false;
    };
  }, [studentId, onPhone]);
  const reducedMotion = useRef(false); // read when a step starts, without restarting play
  useEffect(() => {
    reducedMotion.current = effective.reduceMotion;
  }, [effective.reduceMotion]);
  const consented = useRef(false);
  useEffect(() => {
    consented.current = session?.consentState === 'granted'; // read when a step ends, without restarting play
  }, [session?.consentState]);
  const [view, setView] = useState<Shown>({ kind: 'loading' });
  // The game the student chose on Home (`/play?game=apna-mela`), or none: the next step in order.
  const asked = useLocalSearchParams<{ game?: string }>().game;
  const [turn, setTurn] = useState<{ game: GameId | undefined; n: number }>({ game: isGame(asked) ? asked : undefined, n: 0 });
  const [menuOpen, setMenuOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const failed = () => {
      if (!cancelled) setView({ kind: 'problem' });
    };

    const startNext = async () => {
      const [kv, outbox] = await Promise.all([getKv(), getOutbox()]);
      if (cancelled) return;
      let progress = loadProgress(kv, studentId);
      const chosen = turn.game && !gameDone(ACTIVE_PLAN, progress, turn.game) ? turn.game : undefined;
      if (chosen && progress.skipped?.includes(chosen)) {
        progress = unskipGame(ACTIVE_PLAN, progress, chosen); // choosing a skipped game resumes it (FR-118)
        saveProgress(kv, studentId, progress);
      }
      const here = currentStep(ACTIVE_PLAN, progress, chosen);
      const module = here ? findModule(here.step.module) : undefined;
      if (!here) {
        if (!cancelled) router.replace('/activities'); // every game finished or skipped (FR-119)
        return;
      }
      if (!module) {
        if (!cancelled) setView({ kind: 'problem' }); // the plan names a module this build does not have
        return;
      }
      // FR-21: the warm-up first, as its own run; FR-92: then the week's value moment before its last game;
      // then this same step starts.
      const game = here.step.module;
      const resuming = isGame(game) && gameState(kv, studentId, ACTIVE_PLAN, progress, game).begun;
      const warmUp = needsCalibration(module, warmedUp, resuming);
      const dilemmas =
        here.isLast && !here.week.practice ? pendingDilemmas(WORK_VALUES, here.week.week, loadValuePicks(kv, studentId)) : [];
      const before = warmUp ? calibrationBlock : dilemmas.length ? valueMoment : null;
      // The run and the screen must get the same params: the value moment needs its dilemmas (AUDIT-5A-001).
      const stepParams = before === valueMoment ? { dilemmas: dilemmas as unknown as JsonObject[] } : here.step.params;
      const run = createRun({
        module: before ?? module,
        context: {
          week: here.week.week,
          practice: here.week.practice,
          a11yMode: false,
          reducedMotion: reducedMotion.current,
          params: stepParams,
          scope: scopeFor(studentId),
        },
        sessionId: SESSION_ID,
        contentVersion: CONTENT_VERSION,
        // the diary and the letter read the choices; the offline result reads them and the puzzles (FR-49)
        sink: valueSink(journalingSink(puzzleSink(outboxSink(outbox), kv, studentId), kv, studentId), kv, studentId),
        store: moduleStore(kv, studentId),
        saveKey: before ? before.id : here.step.id,
        strict: __DEV__,
        monotonic: () => performance.now(),
        wallClock: () => Date.now(),
        onFinish: (result: GameResult, ended: Run) => {
          if (before && result.completed) {
            if (warmUp) warmedUp = true;
            if (!cancelled) startNext().catch(failed);
            return;
          }
          if (!result.completed) {
            // Left or crashed: the place stays at this step. A full-screen game that the student left on
            // purpose (its own pause menu) asks to go home; a crash keeps its calm message on screen.
            void syncGames(studentId, consented.current);
            if (result.leave && !cancelled) goHome();
            return;
          }
          const next = advance(ACTIVE_PLAN, loadProgress(kv, studentId), here.step.id);
          try {
            saveProgress(kv, studentId, next.progress);
          } catch {
            failed(); // e.g. the phone is full: the step stays open, and its game still has the answers
            return;
          }
          if (next.weekDone) ended.recordWeekComplete();
          // Upload when possible; the outbox keeps the events otherwise. Before consent nothing is sent (FR-05).
          if (consented.current) void syncNow().catch(() => undefined);
          void syncGames(studentId, consented.current);
          if (cancelled) return;
          // The week ends on its Sunday diary (S-09), which leads home or, after the last week, to the letter.
          if (next.weekDone) router.replace({ pathname: '/week/[n]/diary', params: { n: String(next.weekDone.week) } });
          else if (isGame(here.step.module) && gamesClosed(ACTIVE_PLAN, next.progress, GAME_IDS)) router.replace('/activities');
          else startNext().catch(failed);
        },
      });
      const shown = before ?? module;
      if (!cancelled) setView({ kind: 'playing', playing: { run, module: shown, week: here.week, params: stepParams, step: here.place } });
    };

    startNext().catch(failed);
    return () => {
      cancelled = true;
    };
  }, [studentId, turn]);

  const playing = view.kind === 'playing' ? view.playing : null;
  const game = playing && isGame(playing.module.id) ? playing.module.id : null;

  /** Closes the running game, waits for its last writes, changes the saved progress, then plays on. */
  const leaveAndThen = useCallback(
    (change: (kv: Awaited<ReturnType<typeof getKv>>) => void, next: GameId | 'home') => {
      setMenuOpen(false);
      playing?.run.abandon();
      setView({ kind: 'loading' });
      const run = async () => {
        await new Promise((done) => setTimeout(done, CLOSING_MS));
        change(await getKv());
        void syncGames(studentId, consented.current);
        if (next === 'home') return goHome();
        setTurn((now) => ({ game: next, n: now.n + 1 }));
      };
      void run().catch(() => setView({ kind: 'problem' }));
    },
    [playing, studentId],
  );
  const restartThis = useCallback(() => {
    if (!game) return;
    confirmRestart(t, game, () =>
      leaveAndThen((kv) => restart(kv, studentId, ACTIVE_PLAN, loadProgress(kv, studentId), game, Date.now()), game),
    );
  }, [game, leaveAndThen, studentId, t]);
  /** FR-118: skipping goes back to Home, never into another game. */
  const skipThis = useCallback(() => {
    if (!game) return;
    leaveAndThen((kv) => saveProgress(kv, studentId, skipGame(ACTIVE_PLAN, loadProgress(kv, studentId), game)), 'home');
    showDialog(t('games.skippedTitle', { name: t(`home.games.${gameOf(game)}.name`) }), t('games.skippedBody'));
  }, [game, leaveAndThen, studentId, t]);
  const leave = useCallback(() => {
    setMenuOpen(false);
    playing?.run.abandon(); // every game saves after each answer, so the place is already kept (FR-15)
    void syncGames(studentId, consented.current);
    goHome();
  }, [playing, studentId]);
  /** After a crash: the same step again from its saved place, or home. Never a dead end. */
  const tryAgain = useCallback(() => {
    setView({ kind: 'loading' });
    setTurn((now) => ({ ...now, n: now.n + 1 }));
  }, []);
  const crashActions = useMemo(
    () => [
      { label: t('play.again'), onPress: tryAgain },
      { label: t('play.backHome'), onPress: leave },
    ],
    [t, tryAgain, leave],
  );
  const menu = useMemo(
    () => ({ home: leave, open: () => setMenuOpen(true), skip: skipThis, restart: restartThis, help: () => setHelpOpen(true) }),
    [leave, skipThis, restartThis],
  );
  const howTo = useFirstHowTo(studentId, game);

  const scope = scopeFor(studentId);
  const title =
    view.kind === 'playing'
      ? view.playing.week.week === 0
        ? t('home.prologue')
        : t('home.weekTitle', { n: view.playing.week.week })
      : t('play.title');

  // The two full games (contract 2.1.0 `immersive`) are drawn for a wide phone and bring their own pause and
  // exit, so they get the whole screen: no header, step counter or break button around them.
  if (view.kind === 'playing' && view.playing.module.immersive) {
    return (
      <View style={styles.fill}>
        {howTo.first ? <HowToPlay game={view.playing.module.id as GameId} onClose={howTo.read} closeLabel={t('howTo.start')} /> : null}
        {howTo.first === false && playerName !== null ? <GameScreen
          key={view.playing.run.runId}
          run={view.playing.run}
          module={view.playing.module}
          context={{
            week: view.playing.week.week,
            practice: view.playing.week.practice,
            a11yMode: false,
            ...shared,
            playerName: playerName || undefined,
            params: view.playing.params,
            scope,
          }}
          crashMessage={t('play.crashed')}
          crashActions={crashActions}
          menu={menu}
        /> : null}
        {game && helpOpen ? <HowToPlay game={game} onClose={() => setHelpOpen(false)} /> : null}
        {game && menuOpen ? (
          <GameMenuSheet
            game={game}
            read={async () => gameState(await getKv(), studentId, ACTIVE_PLAN, loadProgress(await getKv(), studentId), game)}
            onResume={() => setMenuOpen(false)}
            onHome={leave}
            onHelp={() => {
              setMenuOpen(false);
              setHelpOpen(true);
            }}
            onRestart={restartThis}
            onSkip={skipThis}
          />
        ) : null}
      </View>
    );
  }

  return (
    <Screen>
      <Header title={title} onBack={goHome} help={t('play.help')} />
      {view.kind === 'loading' ? <AppText color="muted">{t('play.loading')}</AppText> : null}
      {view.kind === 'problem' ? (
        <EmptyState
          title={t('play.problemTitle')}
          body={t('play.problem')}
          action={{ label: t('play.again'), onPress: tryAgain }}
          second={{ label: t('play.backHome'), onPress: goHome }}
        />
      ) : null}
      {view.kind === 'playing' ? (
        <View style={styles.column}>
          <AppText variant="label" color="muted">
            {t('home.stepOf', { n: view.playing.step, total: view.playing.week.steps.length })}
          </AppText>
          <GameScreen
            key={view.playing.run.runId}
            run={view.playing.run}
            module={view.playing.module}
            context={{
              week: view.playing.week.week,
              practice: view.playing.week.practice,
              a11yMode: false,
              ...shared,
              params: view.playing.params,
              scope,
            }}
            crashMessage={t('play.crashed')}
            crashActions={crashActions}
          />
          <Button kind="text" label={t('play.home')} accessibilityHint={t('play.homeHint')} onPress={leave} />
        </View>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({ column: { gap: space[4] }, fill: { flex: 1 } });
