// S-10b Your paths (FR-46, FR-51, FR-53, FR-56): the top-3 cards with a fit band (dots and words, never
// colour alone), 2-3 reasons, where each path can lead (doors from the rules engine), a Plan B and
// "Why this?". Before enough play it says "one more week?" (FR-51) instead of guessing. No numeric scores.
// A new result first opens as the Blueprint (FR-52, S-10): up to 6 short slides (the 3 best courses for the
// paths among them, FR-110), then these cards. Each class has its own stage (docs/CLASS_WISE_RECOMMENDATIONS.md):
// what the cards are, and the sections below them (StageSections), come from `guidance`. Each card's path page has the full "Courses to try".

import { router } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { AccessibilityInfo, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { LoadingNote } from '@/components/LoadingNote';
import { Columns } from '@/components/Columns';
import { useCourseSuggestions } from '@/components/CourseList';
import { EmptyState } from '@/components/EmptyState';
import { GamesIncomplete } from '@/components/GamesIncomplete';
import { MorePlay } from '@/components/MorePlay';
import { Header } from '@/components/Header';
import { ListenButton } from '@/components/ListenButton';
import { MissingDetails, StageSections } from '@/components/StageSections';
import { joinList } from '@/i18n/joinList';
import { saveCourseInputs, type CourseInputs } from '@/library/courses';
import { COURSES, STAGES, STREAMS } from '@/library/data';
import { cardPreview, decisionFor, findPath, pathName } from '@/library/library';
import { Screen } from '@/components/Screen';
import {
  bandDots,
  blueprintSlides,
  doorPhrases,
  fitView,
  type CurrentFit,
  reasonPhrase,
  stagePhrases,
  type Evidence,
  whyFor,
  type PathCard,
  type Phrase,
  type Recommendation,
  type ResultState,
} from '@/results/format';
import { computeResult, fetchEvidence } from '@/results/resultsApi';
import { stageName } from '@/results/stages';
import { getKv } from '@/sync/runtime';
import { useAppState } from '@/state/AppState';
import { useTheme } from '@/theme/ThemeProvider';
import { radius, space } from '@/theme/tokens';

type Translate = (key: string, options?: Record<string, unknown>) => string;

/** Translation by a key built at run time (server codes, stream ids). format.test.ts checks every such key
 * exists in en.json, which the typed `t` cannot do for keys it does not know in advance. */
function useTx(): Translate {
  const { t } = useTranslation();
  return t as unknown as Translate;
}

/** A path's one name from streams.json, the same the stream page and the parent page show (TC-SHARE-13). */
function usePathLabel() {
  const tx = useTx();
  return useCallback((id: string) => pathName(STREAMS, id) ?? stageName(STAGES, id) ?? tx(`stream.${id}`, { defaultValue: id }), [tx]);
}

function useSay() {
  const tx = useTx();
  const pathLabel = usePathLabel();
  return useCallback(
    (p: Phrase) => {
      const lists: Record<string, string> = {};
      for (const [name, keys] of Object.entries(p.lists ?? {})) lists[name] = joinList(keys.map((k) => tx(k)), tx('results.and'));
      for (const [name, ids] of Object.entries(p.paths ?? {})) lists[name] = joinList(ids.map(pathLabel), tx('results.and'));
      return tx(p.key, { ...p.params, ...lists });
    },
    [tx, pathLabel]
  );
}

export default function ResultsScreen() {
  const { t } = useTranslation();
  const tx = useTx();
  const { session } = useAppState();
  const studentId = session?.studentId ?? '';
  const consented = session?.consentState === 'granted';
  const [state, setState] = useState<ResultState | null>(null);

  const fetchResult = useCallback(() => {
    void computeResult(studentId, consented).then(setState, () => setState({ kind: 'error' }));
  }, [studentId, consented]);
  useEffect(fetchResult, [fetchResult]);
  // The Blueprint slides open once for each new result; after that Results goes straight to the cards.
  const seenKey = `blueprint_seen:${studentId}`;
  const resultId = state?.kind === 'ready' ? state.result.id : null;
  const [checked, setChecked] = useState<{ id: string; slides: boolean } | null>(null);
  useEffect(() => {
    if (!resultId) return;
    const done = (slides: boolean) => setChecked({ id: resultId, slides });
    void getKv().then((kv) => done(kv.get<string>(seenKey) !== resultId), () => done(false));
  }, [resultId, seenKey]);
  // The interest types and values of the newest result, kept so courses are ranked for this student on every
  // page (FR-110), offline too.
  const ready = state?.kind === 'ready' ? state.result : null;
  useEffect(() => {
    if (!ready || !studentId) return;
    const inputs = { interests: ready.top_interests ?? [], values: ready.values ?? [], paths: ready.ranked.map((c) => c.stream_id) };
    void getKv().then((kv) => saveCourseInputs(kv, studentId, inputs)).catch(() => undefined);
  }, [ready, studentId]);
  const slides = checked?.id === resultId ? checked.slides : null; // null while checking, so the cards never flash
  const slidesDone = () => {
    if (resultId) setChecked({ id: resultId, slides: false });
    getKv().then((kv) => kv.set(seenKey, resultId)).catch(() => undefined);
  };
  const retry = () => {
    setState(null);
    fetchResult();
  };

  return (
    <Screen wide>
      <Header title={t('results.title')} onBack={() => (router.canGoBack() ? router.back() : router.replace('/home'))} />
      {state === null ? (
        <View style={styles.middle}>
          <LoadingNote label={t('results.loading')} />
        </View>
      ) : null}
      {state?.kind === 'games_incomplete' ? (
        <GamesIncomplete studentId={studentId} consented={consented} waiting={state.waiting} onRetry={retry} />
      ) : null}
      {state?.kind === 'more_play' ? <MorePlay studentId={studentId} consented={consented} /> : null}
      {state && state.kind !== 'ready' && state.kind !== 'games_incomplete' && state.kind !== 'more_play' ? (
        // No result to show: one message in the middle of the screen, with Hudhud and at most one button.
        <View style={styles.middle}>
          <EmptyState
            title={t(`results.state.${state.kind}`)}
            action={state.kind === 'offline' || state.kind === 'error' ? { label: t('results.retry'), onPress: retry } : undefined}
          />
        </View>
      ) : null}
      {state?.kind === 'ready' && slides ? <Blueprint result={state.result} onDone={slidesDone} /> : null}
      {state?.kind === 'ready' && slides === false ? (
        <View style={styles.column}>
          <Decision result={state.result} />
          {state.result.weeks_played ? (
            <AppText color="muted">{t('results.blueprint.weeks', { weeks: state.result.weeks_played })}</AppText>
          ) : null}
          {state.result.provisional ? <AppText color="secondaryText">{t('results.provisional')}</AppText> : null}
          {state.result.local ? (
            // FR-49: worked out on this phone while offline; the server result replaces it once online.
            <View style={styles.column}>
              <AppText color="secondaryText">{t('results.local')}</AppText>
              <Button kind="text" label={t('results.retry')} onPress={retry} />
            </View>
          ) : null}
          <AppText color="muted">
            {t('results.confidenceLabel', { level: t(`results.confidence.${state.result.confidence}`) })}
          </AppText>
          {state.result.values?.length ? <AppText>{valuesLine(tx, state.result.values)}</AppText> : null}
          {state.result.situation ? <SituationNote situation={state.result.situation} /> : null}
          {state.result.guidance ? <MissingDetails missing={state.result.guidance.missing} /> : null}
          <Columns>
            {state.result.ranked.map((card, i) => (
              <Card
                key={card.stream_id}
                card={card}
                rank={i + 1}
                resultId={state.result.local ? null : state.result.id}
                // From class 11 the path pages look past class 12, which is not what this stage is about.
                linked={card.kind !== 'area' && (state.result.guidance?.grade ?? 0) < 11}
              />
            ))}
          </Columns>
          {state.result.guidance ? <StageSections guidance={state.result.guidance} /> : null}
          {state.result.current_fit ? <FitCheck fit={state.result.current_fit} /> : null}
        </View>
      ) : null}
    </Screen>
  );
}

/** FR-92: the work values picked every time, in words (never a score). */
function valuesLine(tx: Translate, values: string[]): string {
  return tx('results.valuesLine', { values: joinList(values.map((v) => tx(`results.value.${v}`)), tx('results.and')) });
}

const BLUEPRINT_COURSES = { now: 3, later: 0 };

/** The Blueprint (FR-52, S-10): one idea per slide, read-aloud on each, Back / Next, and a way to skip. */
function Blueprint({ result, onDone }: { result: Recommendation; onDone: () => void }) {
  const tx = useTx();
  const pathLabel = usePathLabel();
  const { colors } = useTheme();
  const slides = useMemo(() => blueprintSlides(result), [result]);
  const inputs = useMemo<CourseInputs>(() => ({ interests: result.top_interests ?? [], values: result.values ?? [] }), [result]);
  const courses = useCourseSuggestions(
    result.ranked.map((c) => c.stream_id),
    { limit: BLUEPRINT_COURSES, inputs }
  ).result;
  // With a class stage, the courses are the ones its section lists (the first to start now, one per topic).
  const byId = new Map(COURSES.courses.map((c) => [c.id, c.title]));
  const courseLines = result.guidance
    ? result.guidance.courses
        .flatMap((c) => c.courses.filter((x) => x.when === 'now').slice(0, 1))
        .map((x) => byId.get(x.id))
        .filter((title, n, all): title is string => !!title && all.indexOf(title) === n)
        .slice(0, BLUEPRINT_COURSES.now)
    : (courses?.now ?? []).map((x) => `${x.course.title} (${x.course.provider})`);
  const [i, setI] = useState(0);
  const slide = slides[i];
  const last = i + 1 === slides.length;
  const typeList = (types: string[]) => joinList(types.map((x) => tx(`results.type.${x}`)), tx('results.and'));
  const valueLine = (values: string[]) => (values.length ? [valuesLine(tx, values)] : []);
  const [kicker, title, lines]: [string | null, string, string[]] =
    slide.kind === 'intro'
      ? [
          null,
          tx('results.blueprint.intro'),
          [
            ...(slide.weeks ? [tx('results.blueprint.weeks', { weeks: slide.weeks })] : []),
            tx('results.blueprint.sure', { level: tx(`results.confidence.${slide.confidence}`) }),
          ],
        ]
      : slide.kind === 'who'
        ? [
            tx('results.blueprint.whoTitle'),
            tx(`results.archetype.${slide.types[0]}`),
            [tx('results.blueprint.whoBody', { types: typeList(slide.types) }), ...valueLine(slide.values)],
          ]
        : slide.kind === 'paths'
          ? [null, stageTitle(tx, result) ?? tx('results.blueprint.pathsTitle'), slide.ranked.map((c) => `${pathLabel(c.stream_id)}: ${tx(`results.band.${c.fit_band}`)}`)]
          : slide.kind === 'plan_b'
            ? [null, tx('results.blueprint.planBTitle'), [tx('results.blueprint.planBBody'), ...slide.ids.map(pathLabel)]]
            : slide.kind === 'courses'
              ? [
                  null,
                  tx('results.blueprint.coursesTitle'),
                  [tx('results.blueprint.coursesBody'), ...courseLines],
                ]
              : [null, tx('results.blueprint.nextTitle'), [tx('results.blueprint.nextBody'), tx('results.blueprint.disclaimer')]];
  const spoken = [kicker, title, ...lines].filter(Boolean).join('. ');
  useEffect(() => AccessibilityInfo.announceForAccessibility(spoken), [spoken]); // a screen reader hears each new slide

  return (
    <View style={styles.column}>
      <AppText color="muted">
        {tx('results.blueprint.label')} · {tx('results.blueprint.progress', { n: i + 1, total: slides.length })}
      </AppText>
      <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <View style={styles.titleRow}>
          <View style={styles.grow}>
            {kicker ? <AppText color="secondaryText">{kicker}</AppText> : null}
            <AppText variant="title" accessibilityRole="header">
              {title}
            </AppText>
          </View>
          <ListenButton auto id={`blueprint:${i}`} text={spoken} />
        </View>
        {lines.map((line) => (
          <AppText key={line}>{line}</AppText>
        ))}
      </View>
      <View style={styles.actions}>
        {i > 0 ? <Button kind="text" label={tx('results.blueprint.back')} onPress={() => setI(i - 1)} /> : null}
        <View style={styles.action}>
          <Button label={tx(last ? 'results.blueprint.report' : 'results.blueprint.next')} onPress={() => (last ? onDone() : setI(i + 1))} />
        </View>
      </View>
      {!last ? <Button kind="text" label={tx('results.blueprint.skip')} onPress={onDone} /> : null}
    </View>
  );
}

/** "My situation" (FR-104): one line on what it means for these paths, and who to ask. */
function SituationNote({ situation }: { situation: string }) {
  const tx = useTx();
  return (
    <AppText color="secondaryText">
      {tx(`profile.situationNote.${situation}`, { defaultValue: '' })}
    </AppText>
  );
}

/** What this class's result is about; null on results from before the class stages. */
function stageTitle(tx: Translate, result: Recommendation): string | null {
  if (!result.guidance) return null;
  return tx(result.mode === 'alevel' ? 'results.mode.alevel' : `stage.title.${result.guidance.stage}`);
}

function Decision({ result }: { result: Recommendation }) {
  const tx = useTx();
  const first = result.ranked[0];
  const decision = first ? decisionFor(STREAMS, first.stream_id) : null;
  const title = stageTitle(tx, result) ?? (decision ? tx(`results.mode.${decision}`) : null);
  return title ? <AppText variant="title">{title}</AppText> : null;
}

/** `resultId` is null for the offline result: "Why this?" reads the server's evidence. */
function Card({ card, rank, resultId, linked }: { card: PathCard; rank: number; resultId: string | null; linked: boolean }) {
  const { t } = useTranslation();
  const tx = useTx();
  const say = useSay();
  const pathLabel = usePathLabel();
  const { colors } = useTheme();
  const [why, setWhy] = useState<Evidence | null | 'open'>(null);
  const dots = bandDots(card.fit_band);
  const and = t('results.and');
  // A Matric group: where it leads. Results stored before the class stages can hold a class 11-12 field (FR-50).
  const preview = cardPreview(STREAMS, card.stream_id);
  const area = STAGES.areas.find((a) => a.id === card.stream_id);
  const extras = [
    ...(area ? [area.about] : []),
    ...(area && card.academic?.code === 'explore'
      ? [tx('stage.subjects', { list: joinList(area.subjects, and) }), tx('stage.toTry', { list: area.activities[0] })]
      : []),
    ...stagePhrases(card).map(say),
    preview.leadsTo.length ? t('results.leadsTo', { names: joinList(preview.leadsTo, and) }) : null,
    preview.needs.length ? t('results.needs', { needs: preview.needs.join('; ') }) : null,
    preview.tests.length ? t('results.entryTests', { tests: joinList(preview.tests, and) }) : null,
  ].filter((x): x is string => x !== null);
  // Read aloud (FR-96): the path, its fit, the reasons and the doors, as sentences.
  const spoken = [
    `${rank}. ${pathLabel(card.stream_id)}.`,
    `${t(`results.band.${card.fit_band}`)}.`,
    ...card.reasons.map((r) => reasonPhrase(r, card.kind)).flatMap((p) => (p ? [`${say(p)}.`] : [])),
    ...extras.map((x) => `${x}.`),
    ...card.doors.map((d) => `${pathLabel(d.to)}: ${say(doorPhrases(d)[0])}.`),
    ...card.plan_b.map((id) => `${t('results.planB', { name: pathLabel(id) })}.`),
  ].join(' ');

  const toggleWhy = () => {
    if (why) {
      setWhy(null);
      return;
    }
    if (!resultId) return;
    setWhy('open');
    fetchEvidence(resultId).then((e) => setWhy((w) => (w ? (e ?? 'open') : w))).catch(() => undefined);
  };

  return (
    <View
      style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}
      accessibilityLabel={`${rank}. ${pathLabel(card.stream_id)}, ${t(`results.band.${card.fit_band}`)}`}
    >
      <View style={styles.titleRow}>
        <AppText variant="heading" accessibilityRole="header" style={styles.grow}>
          {pathLabel(card.stream_id)}
        </AppText>
        <ListenButton id={`card:${card.stream_id}`} text={spoken} />
      </View>
      <View style={styles.band} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        {[1, 2, 3].map((n) => (
          <View
            key={n}
            style={[styles.dot, { backgroundColor: n <= dots ? colors.primary : colors.sunken, borderColor: colors.primary }]}
          />
        ))}
        <AppText variant="label" color="primaryText">
          {t(`results.band.${card.fit_band}`)}
        </AppText>
      </View>

      {card.reasons.map((r, i) => {
        const phrase = reasonPhrase(r, card.kind);
        return phrase ? <AppText key={i}>{`• ${say(phrase)}`}</AppText> : null;
      })}

      {extras.map((x) => (
        <AppText key={x} color="secondaryText">
          {x}
        </AppText>
      ))}

      {card.doors.length > 0 ? (
        <View style={styles.column}>
          <AppText variant="label" color="muted">
            {t('results.doorsTitle')}
          </AppText>
          {card.doors.map((d) => {
            const [state, ...more] = doorPhrases(d);
            return (
              <View key={d.to}>
                <AppText>{`${pathLabel(d.to)}: ${say(state)}`}</AppText>
                {more.map((p) => (
                  <AppText key={p.key} variant="caption" color="muted">
                    {say(p)}
                  </AppText>
                ))}
              </View>
            );
          })}
        </View>
      ) : null}

      {card.plan_b.map((id) => (
        <AppText key={id} color="secondaryText">
          {t('results.planB', { name: pathLabel(id) })}
        </AppText>
      ))}

      <View style={styles.actions}>
        {resultId ? (
          <View style={styles.action}>
            <Button kind="text" label={why ? t('results.hideWhy') : t('results.why')} onPress={toggleWhy} />
          </View>
        ) : null}
        {linked ? (
          <View style={styles.action}>
            <Button
              kind="text"
              label={t('results.aboutPath')}
              onPress={() => router.push({ pathname: '/stream/[id]', params: { id: card.stream_id } })}
            />
          </View>
        ) : null}
      </View>
      {why && why !== 'open' ? <WhyPanel evidence={why} streamId={card.stream_id} isArea={card.kind === 'area'} /> : null}
    </View>
  );
}

/** "Is your group right for you?" (FR-99, S-10c): how well the current group or stream fits, the good paths
 * still open, a better path that is closed (verified rule) or needs checking, and the routes, "stay" first.
 * Costly routes open by themselves only when the anti-push rule holds; otherwise behind "See other routes". */
function FitCheck({ fit }: { fit: CurrentFit }) {
  const { t } = useTranslation();
  const say = useSay();
  const { colors } = useTheme();
  const view = fitView(fit);
  const [open, setOpen] = useState(view.auto);
  // A class 8 path is a Matric group (student in class 9-10); otherwise an Intermediate stream.
  const title = findPath(STREAMS, fit.current_id)?.level === '8' ? t('fit.titleGroup') : t('fit.titleStream');
  const summary = view.summary.map(say);
  const routes = view.routes.map((r) => ({ id: r.id, lines: r.phrases.map(say) }));
  const spoken = [title, ...summary, ...(open ? routes.flatMap((r) => r.lines.map((l) => `${l}.`)) : []), t('fit.talk')]
    .join(' ');

  return (
    <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      <View style={styles.titleRow}>
        <AppText variant="heading" accessibilityRole="header" style={styles.grow}>
          {title}
        </AppText>
        <ListenButton id="fit-check" text={spoken} />
      </View>
      {summary.map((line) => (
        <AppText key={line}>{line}</AppText>
      ))}
      {open ? (
        <View style={styles.column}>
          <AppText variant="label" color="muted">
            {t('fit.routesTitle')}
          </AppText>
          {routes.map((r) => (
            <View key={r.id} style={[styles.why, { backgroundColor: colors.sunken }]}>
              <AppText variant="title">{r.lines[0]}</AppText>
              <AppText variant="caption" color="muted">
                {r.lines.slice(1).join(' ')}
              </AppText>
            </View>
          ))}
          <AppText color="secondaryText">{t('fit.talk')}</AppText>
        </View>
      ) : null}
      <Button kind="text" label={open ? t('fit.hideRoutes') : t('fit.seeRoutes')} onPress={() => setOpen(!open)} />
    </View>
  );
}

/** "Why this?" (FR-56): two plain sentences: how often the student picked their top interests, and what the
 * path suits. */
function WhyPanel({ evidence, streamId, isArea }: { evidence: Evidence; streamId: string; isArea: boolean }) {
  const { t } = useTranslation();
  const tx = useTx();
  const { colors } = useTheme();
  const why = whyFor(evidence, streamId);
  const typeName = (type: string) => tx(`results.type.${type}`);
  const and = tx('results.and');
  const picked = why.counts
    ? t('results.whyChoices', {
        list: joinList(
          why.counts.map((c) =>
            tx('results.whyCount', { type: typeName(c.type), chosen: String(c.chosen), offered: String(c.offered) }),
          ),
          and,
        ),
      })
    : t('results.whyTop', { list: joinList(why.top.map(typeName), and) });

  return (
    <View style={[styles.why, { backgroundColor: colors.sunken }]}>
      <AppText>{picked}</AppText>
      {why.pathTypes.length ? (
        <AppText>{tx(isArea ? 'stage.whyArea' : 'results.whyPath', { list: joinList(why.pathTypes.map(typeName), and) })}</AppText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  column: { gap: space[2] },
  middle: { flexGrow: 1, justifyContent: 'center' },
  titleRow: { flexDirection: 'row', alignItems: 'flex-start', gap: space[3] },
  grow: { flex: 1 },
  card: { flexGrow: 1, borderWidth: 1, borderRadius: radius.lg, padding: space[4], gap: space[2] },
  band: { flexDirection: 'row', alignItems: 'center', gap: space[1] },
  dot: { width: 12, height: 12, borderRadius: 6, borderWidth: 1.5 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2], marginTop: space[2] },
  action: { flexGrow: 1 },
  why: { borderRadius: radius.md, padding: space[3], gap: space[1] },
});
