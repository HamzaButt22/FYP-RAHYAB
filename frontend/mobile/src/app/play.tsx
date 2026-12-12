// The week player (FR-14-17): plays the next step of the week plan as a real run. Events go to the
// encrypted outbox; the prologue is practice (FR-14). After each finished step the place is saved (FR-15)
// and the next step starts; after a week's last step the week is recorded (week_complete) and the Sunday
// diary (S-09) opens. Scored choices are also written to the student's journal on this phone, for the diary
// and the letter. "Take a break" leaves at any time and keeps the place; "?" re-opens the help (FR-16).
// There is no timer and no right or wrong anywhere (FR-17). Before the first game with puzzles in a sitting,
// a 20-second tapping warm-up records the phone's input baseline (FR-21); it is never scored. Before a scored
// week's last game, that week's value moment asks its dilemmas (FR-92), until each has an answer.

import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { Header } from '@/components/Header';
import { Screen } from '@/components/Screen';
import { journalingSink } from '@/diary/store';
import { needsCalibration } from '@/game/calibration';
import { CONTENT_VERSION } from '@/game/content';
import type { GameModule, GameResult, JsonObject } from '@/game/contract';
import { GameScreen } from '@/game/GameScreen';
import { scopeFor } from '@/game/localStore';
import { ACTIVE_PLAN, loadProgress, moduleStore, saveProgress } from '@/game/progress';
import { puzzleSink } from '@/results/local';
import { calibrationBlock } from '@/game/modules/calibrationBlock';
import { valueMoment } from '@/game/modules/valueMoment';
import { findModule } from '@/game/registry';
import { createRun, type Run } from '@/game/run';
import { loadValuePicks, pendingDilemmas, valueSink, type WorkValuesData } from '@/game/values';
import { advance, currentStep, type Progress, type Week } from '@/game/weekLoop';
import workValues from '@/game/work_values.json';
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

const WORK_VALUES = workValues as unknown as WorkValuesData;

/** The warm-up ran in this sitting (one app launch, like SESSION_ID). */
let warmedUp = false;

const goHome = () => (router.canGoBack() ? router.back() : router.replace('/home'));

export default function PlayScreen() {
  const { t } = useTranslation();
  const { session } = useAppState();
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
  const reducedMotion = useRef(false); // read when a step starts, without restarting play
  useEffect(() => {
    reducedMotion.current = effective.reduceMotion;
  }, [effective.reduceMotion]);
  const consented = useRef(false);
  useEffect(() => {
    consented.current = session?.consentState === 'granted'; // read when a step ends, without restarting play
  }, [session?.consentState]);
  const [view, setView] = useState<Shown>({ kind: 'loading' });
  const progressRef = useRef<Progress | null>(null);

  useEffect(() => {
    let cancelled = false;

    const startNext = async () => {
      const [kv, outbox] = await Promise.all([getKv(), getOutbox()]);
      const progress = progressRef.current ?? loadProgress(kv, studentId);
      progressRef.current = progress;
      const here = currentStep(ACTIVE_PLAN, progress);
      const module = here ? findModule(here.step.module) : undefined;
      if (!here) {
        if (!cancelled) goHome(); // every week played
        return;
      }
      if (!module) {
        if (!cancelled) setView({ kind: 'problem' }); // the plan names a module this build does not have
        return;
      }
      // FR-21: the warm-up first, as its own run; FR-92: then the week's value moment before its last game;
      // then this same step starts.
      const warmUp = needsCalibration(module, warmedUp);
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
            if (!cancelled) void startNext();
            return;
          }
          if (!result.completed) {
            // Left or crashed: the place stays at this step. A full-screen game that the student left on
            // purpose (its own pause menu) asks to go home; a crash keeps its calm message on screen.
            if (result.leave && !cancelled) goHome();
            return;
          }
          const next = advance(ACTIVE_PLAN, progressRef.current ?? progress);
          if (next.weekDone) ended.recordWeekComplete();
          progressRef.current = next.progress;
          saveProgress(kv, studentId, next.progress);
          // Upload when possible; the outbox keeps the events otherwise. Before consent nothing is sent (FR-05).
          if (consented.current) void syncNow().catch(() => undefined);
          if (cancelled) return;
          // The week ends on its Sunday diary (S-09), which leads home or, after the last week, to the letter.
          if (next.weekDone) router.replace({ pathname: '/week/[n]/diary', params: { n: String(next.weekDone.week) } });
          else void startNext();
        },
      });
      const shown = before ?? module;
      if (!cancelled) setView({ kind: 'playing', playing: { run, module: shown, week: here.week, params: stepParams, step: progress.stepIndex + 1 } });
    };

    void startNext().catch(() => !cancelled && setView({ kind: 'problem' }));
    return () => {
      cancelled = true;
    };
  }, [studentId]);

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
          crashMessage={t('play.problem')}
        />
      </View>
    );
  }

  return (
    <Screen>
      <Header title={title} onBack={goHome} help={t('play.help')} />
      {view.kind === 'loading' ? <AppText color="muted">{t('play.loading')}</AppText> : null}
      {view.kind === 'problem' ? (
        <View style={styles.column}>
          <AppText variant="title">{t('play.problem')}</AppText>
          <Button label={t('play.backHome')} onPress={goHome} />
        </View>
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
            crashMessage={t('play.problem')}
          />
          <Button
            kind="text"
            label={t('play.takeBreak')}
            onPress={() => {
              view.playing.run.abandon();
              goHome();
            }}
          />
        </View>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({ column: { gap: space[4] }, fill: { flex: 1 } });
