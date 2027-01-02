// S-13 Stream detail (FR-60, FR-65): who a path suits, what it needs first (with each entry rule's source and
// check date), entry tests explained, where it can lead
// (with doors and their state), examples, length and notes when the data has them, and similar paths to
// compare, the jobs it can lead to (FR-61, careers.json) and courses to try (FR-110, courses.json). Only facts in streams.json are shown; what is
// not there yet is named as "being checked". A class 11-12 student is not shown the fields after class 12.

import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { AppText } from '@/components/AppText';
import { CourseList } from '@/components/CourseList';
import { Header } from '@/components/Header';
import { ListenButton } from '@/components/ListenButton';
import { Screen } from '@/components/Screen';
import { TopicList } from '@/components/TopicList';
import { joinList } from '@/i18n/joinList';
import { CAREERS, STREAMS } from '@/library/data';
import {
  careersFor,
  doorsFor,
  findPath,
  gatesFor,
  missingFacts,
  nextSteps,
  showsFields,
  similarPaths,
  subjectsFor,
  type LibraryStudent,
  testsFor,
  topTypes,
  withoutFields,
} from '@/library/library';
import { cachedProfile } from '@/profile/profileApi';
import { useAppState } from '@/state/AppState';
import { getKv } from '@/sync/runtime';
import { useTheme } from '@/theme/ThemeProvider';
import { radius, space } from '@/theme/tokens';

function useTx(): (key: string, options?: Record<string, unknown>) => string {
  const { t } = useTranslation();
  return t as unknown as (key: string, options?: Record<string, unknown>) => string;
}

const goBack = () => (router.canGoBack() ? router.back() : router.replace('/explore'));

export default function StreamScreen() {
  const tx = useTx();
  const { colors } = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const found = findPath(STREAMS, String(id ?? ''));
  const { session } = useAppState();
  const studentId = session?.studentId ?? '';
  const [board, setBoard] = useState<string | null>(null);
  const [student, setStudent] = useState<LibraryStudent | null>(null);
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    let live = true;
    void getKv()
      .then((kv) => {
        if (!live) return;
        const profile = cachedProfile(kv, studentId);
        setBoard(profile?.board ?? null);
        setStudent(profile ? { grade: profile.grade, situation: profile.situation, current_group: profile.current_group } : null);
      })
      .catch(() => undefined)
      .finally(() => live && setLoaded(true));
    return () => {
      live = false;
    };
  }, [studentId]);

  const fields = loaded && showsFields(student?.grade); // nothing about fields until the class is known
  if (found?.level === '11-12' && !loaded) return <Screen>{null}</Screen>;
  if (!found || (found.level === '11-12' && !fields)) {
    return (
      <Screen>
        <Header title={tx('library.title')} onBack={goBack} />
        <AppText>{tx('library.notFound')}</AppText>
      </Screen>
    );
  }

  const { path } = found;
  const and = tx('results.and');
  const types = topTypes(path);
  // A library-only path (O Level) has no interest profile: it suits whoever the Matric group it mirrors suits.
  const suits = types.length
    ? tx('library.suits', { list: joinList(types.map((t) => tx(`results.type.${t}`)), and) })
    : tx('library.suitsMirror');
  // A rule that is also about a field after class 12 (such as MBBS), and the notes on degrees, go with the fields.
  const gates = gatesFor(STREAMS, path.id).filter((g) => fields || withoutFields(STREAMS, g.applies_to).length === g.applies_to.length);
  const notes = fields ? path.notes : undefined;
  const tests = testsFor(STREAMS, path);
  // An unverified rule is never stated as a rule (streams.json verification_policy): it says who to ask.
  const ruleText = (g: (typeof gates)[number]) =>
    g.verification === 'unverified' ? tx('library.askAbout', { topic: g.rule, who: g.check_with }) : g.rule;
  const steps = nextSteps(STREAMS, path).filter((s) => fields || (s.kind === 'path' ? findPath(STREAMS, s.id)?.level !== '11-12' : s.key === 'library.next.work'));
  const doors = fields ? doorsFor(STREAMS, path.id) : [];
  const gateNote = fields ? path.gate_note : undefined; // it is about the fields too
  const similar = similarPaths(STREAMS, path.id, 2, student); // no A Level bundles for a Matric student
  const careers = careersFor(CAREERS, path.id);
  const missing = missingFacts(path);
  const subjects = subjectsFor(path, board); // only the student's board when we know it (shorter page)
  const spoken = [
    path.name,
    suits,
    path.requires?.length ? `${tx('library.needsTitle')}: ${path.requires.join(', ')}.` : '',
    ...gates.map(ruleText),
    path.tests?.length ? `${tx('library.testsTitle')}: ${path.tests.join(', ')}.` : '',
    notes ?? '',
  ]
    .filter(Boolean)
    .join(' ');

  const card = { backgroundColor: colors.surface, borderColor: colors.border };
  return (
    <Screen>
      <Header title={tx('library.title')} onBack={goBack} help={tx('library.help')} />

      <View style={styles.row}>
        <AppText variant="displayL" accessibilityRole="header" style={styles.grow}>
          {path.name}
        </AppText>
        <ListenButton auto id={`stream:${path.id}`} text={spoken} />
      </View>

      <Section title={tx('library.whoTitle')}>
        <AppText>{suits}</AppText>
      </Section>

      {path.requires?.length || gates.length ? (
        <Section title={tx('library.needsTitle')}>
          {path.requires?.length ? <AppText>{path.requires.join(', ')}</AppText> : null}
          {gates.map((g) => (
            <View key={g.id} style={[styles.rule, { borderColor: colors.border }]}>
              <AppText>{ruleText(g)}</AppText>
              {g.verification !== 'unverified' ? (
                <AppText variant="caption" color="muted">
                  {tx('library.checked', { date: g.last_verified, source: g.source_name })}
                </AppText>
              ) : null}
            </View>
          ))}
        </Section>
      ) : null}

      {tests.length ? (
        <Section title={tx('library.testsTitle')}>
          {tests.map(({ name, info }) => (
            <View key={name} style={[styles.rule, { borderColor: colors.border }]}>
              <AppText variant="label">{info?.full_name ? `${name} (${info.full_name})` : name}</AppText>
              {info ? (
                <>
                  <AppText>{tx('library.testRunBy', { who: info.run_by, what: info.for })}</AppText>
                  <AppText variant="caption" color="muted">
                    {info.verification === 'unverified'
                      ? tx('library.askWho', { who: info.check_with })
                      : tx('library.checked', { date: info.last_verified, source: info.source_name })}
                  </AppText>
                </>
              ) : null}
            </View>
          ))}
        </Section>
      ) : null}

      {steps.length || doors.length || gateNote ? (
        <Section title={tx('library.leadsTitle')}>
          {steps.map((s) =>
            s.kind === 'path' ? (
              <Pressable
                key={s.id}
                accessibilityRole="link"
                accessibilityLabel={tx('library.openPath', { name: s.name })}
                onPress={() => router.push({ pathname: '/stream/[id]', params: { id: s.id } })}
              >
                <AppText color="primaryText">{`• ${s.name}`}</AppText>
              </Pressable>
            ) : (
              <AppText key={s.key}>{`• ${tx(s.key)}`}</AppText>
            ),
          )}
          {doors.map((d) => (
            <View key={d.to}>
              <AppText>{`${d.name}: ${tx(`results.doorState.${d.state}`)}`}</AppText>
              {d.checkWithSchool ? (
                <AppText variant="caption" color="muted">
                  {tx('results.checkWithBoard')}
                </AppText>
              ) : null}
            </View>
          ))}
          {gateNote ? <AppText color="muted">{gateNote}</AppText> : null}
        </Section>
      ) : null}

      {careers.length ? (
        <Section title={tx('library.careersTitle')}>
          {careers.map((c) => (
            <Pressable
              key={c.code}
              accessibilityRole="button"
              accessibilityLabel={tx('library.openCareer', { name: c.name })}
              onPress={() => router.push({ pathname: '/career/[code]', params: { code: c.code } })}
              style={({ pressed }) => [styles.similar, card, pressed && { backgroundColor: colors.sunken }]}
            >
              <AppText>{c.name}</AppText>
            </Pressable>
          ))}
        </Section>
      ) : null}

      <TopicList pathId={path.id} />
      <CourseList paths={[path.id]} />

      {path.examples?.length ? (
        <Section title={tx('library.examplesTitle')}>
          <AppText>{path.examples.join(', ')}</AppText>
        </Section>
      ) : null}

      {subjects.length ? (
        <Section title={tx('library.subjectsTitle')}>
          {subjects.map(([b, entry]) => (
            <AppText key={b}>{`${tx(`profile.boards.${b}`, { defaultValue: b })}: ${entry.subjects.join(', ')}`}</AppText>
          ))}
        </Section>
      ) : null}

      {path.cost_estimate ? (
        <Section title={tx('library.costTitle')}>
          <AppText>
            {tx(path.cost_estimate.per === 'year' ? 'library.costPerYear' : 'library.costTotal', {
              min: path.cost_estimate.min_pkr.toLocaleString('en-PK'),
              max: path.cost_estimate.max_pkr.toLocaleString('en-PK'),
            })}
          </AppText>
          <AppText variant="caption" color="muted">
            {tx('library.costNote', { date: path.cost_estimate.last_verified })}
          </AppText>
        </Section>
      ) : null}

      {path.duration ? (
        <Section title={tx('library.durationTitle')}>
          <AppText>{path.duration}</AppText>
        </Section>
      ) : null}

      {path.availability || notes ? (
        <Section title={tx('library.notesTitle')}>
          {path.availability ? <AppText>{path.availability}</AppText> : null}
          {notes ? <AppText>{notes}</AppText> : null}
        </Section>
      ) : null}

      {path.verify ? (
        <View style={[styles.note, { backgroundColor: colors.sunken }]}>
          <AppText>{tx('library.verify')}</AppText>
        </View>
      ) : null}
      {missing.length ? (
        <AppText variant="caption" color="muted">
          {tx('library.missing', { list: joinList(missing.map((f) => tx(`library.facts.${f}`)), and) })}
        </AppText>
      ) : null}

      {similar.length ? (
        <Section title={tx('library.similarTitle')}>
          {similar.map((p) => (
            <Pressable
              key={p.id}
              accessibilityRole="button"
              accessibilityLabel={tx('library.openPath', { name: p.name })}
              onPress={() => router.push({ pathname: '/stream/[id]', params: { id: p.id } })}
              style={({ pressed }) => [styles.similar, card, pressed && { backgroundColor: colors.sunken }]}
            >
              <AppText variant="title">{p.name}</AppText>
            </Pressable>
          ))}
        </Section>
      ) : null}

      {types.length ? (
        <AppText variant="caption" color="muted">
          {tx('library.source')}
        </AppText>
      ) : null}
    </Screen>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={styles.section}>
      <AppText variant="label" color="secondaryText" accessibilityRole="header">
        {title}
      </AppText>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: space[3] },
  grow: { flex: 1 },
  section: { gap: space[1] },
  rule: { borderLeftWidth: 2, paddingLeft: space[2], gap: space[1] },
  note: { borderRadius: radius.md, padding: space[3] },
  similar: { borderWidth: 1, borderRadius: radius.lg, padding: space[3] },
});
