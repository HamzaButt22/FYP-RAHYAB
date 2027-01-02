// Below the result cards: what the student's class is shown besides them (results/stages.ts): related interests,
// courses by topic, other directions to check first, and what changed since earlier classes. A section with
// nothing in it is not shown. Courses open on their own website; nothing about the student is sent.

import { router } from 'expo-router';
import { Linking, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { joinList } from '@/i18n/joinList';
import { COURSES, STAGES, STREAMS } from '@/library/data';
import { pathName } from '@/library/library';
import { progressPhrases, reasonPhrase, stagePhrases, type Phrase } from '@/results/format';
import { stageName, type Guidance, type StageItem, type TopicPick } from '@/results/stages';
import { useTheme } from '@/theme/ThemeProvider';
import { radius, space } from '@/theme/tokens';
import { AppText } from './AppText';
import { Button } from './Button';
import { SaveButton } from './CourseList';
import { ListenButton } from './ListenButton';

type Tx = (key: string, options?: Record<string, unknown>) => string;

const nameOf = (id: string) => pathName(STREAMS, id) ?? stageName(STAGES, id) ?? id;

function useWords() {
  const { t } = useTranslation();
  const tx = t as unknown as Tx; // keys from codes: format.test.ts checks every one
  const say = (p: Phrase) => {
    const lists: Record<string, string> = {};
    for (const [name, keys] of Object.entries(p.lists ?? {})) lists[name] = joinList(keys.map((k) => tx(k)), tx('results.and'));
    for (const [name, ids] of Object.entries(p.paths ?? {})) lists[name] = joinList(ids.map(nameOf), tx('results.and'));
    return tx(p.key, { ...p.params, ...lists });
  };
  return { tx, say };
}

/** A details gap the result could use, and the way to fill it. */
export function MissingDetails({ missing }: { missing: string[] }) {
  const { tx } = useWords();
  const known = missing.filter((m) => ['board', 'current_group', 'previous_group'].includes(m));
  if (!known.length) return null;
  return (
    <View style={styles.section}>
      <AppText color="secondaryText">
        {tx('stage.missing.body', { list: joinList(known.map((m) => tx(`stage.missing.${m}`)), tx('results.and')) })}
      </AppText>
      <Button kind="text" label={tx('stage.missing.action')} onPress={() => router.push('/profile')} />
    </View>
  );
}

export function StageSections({ guidance: g }: { guidance: Guidance }) {
  const { tx, say } = useWords();
  const lines = (item: StageItem) =>
    [...item.reasons.map((r) => reasonPhrase(r as Parameters<typeof reasonPhrase>[0], item.kind)), ...stagePhrases(item)].flatMap((p) =>
      p ? [say(p)] : [],
    );
  const progress = g.progress ? progressPhrases(g.progress).map(say) : [];
  return (
    <>
      <ItemSection id="related" title={tx(`stage.related.${g.stage}`)} items={g.related} lines={lines} />
      <CourseSection picks={g.courses} />
      <ItemSection id="other" title={tx('stage.alternatives')} items={g.alternatives} lines={lines} />
      {progress.length ? (
        <Section id="progress" title={tx('stage.progress.title')} spoken={progress}>
          {progress.map((line) => (
            <AppText key={line}>{line}</AppText>
          ))}
        </Section>
      ) : null}
    </>
  );
}

function Section({ id, title, spoken, children }: { id: string; title: string; spoken: string[]; children: React.ReactNode }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      <View style={styles.row}>
        <AppText variant="heading" accessibilityRole="header" style={styles.grow}>
          {title}
        </AppText>
        <ListenButton id={`stage:${id}`} text={[`${title}.`, ...spoken].join(' ')} />
      </View>
      {children}
    </View>
  );
}

function ItemSection({ id, title, items, lines }: { id: string; title: string; items: StageItem[]; lines: (i: StageItem) => string[] }) {
  if (!items.length) return null;
  const about = (i: StageItem) => STAGES.bridges.flatMap((b) => b.fields).find((f) => f.id === i.stream_id)?.about;
  const shown = items.map((i) => ({ id: i.stream_id, name: nameOf(i.stream_id), lines: [...(about(i) ? [about(i)!] : []), ...lines(i)] }));
  return (
    <Section id={id} title={title} spoken={shown.flatMap((s) => [`${s.name}.`, ...s.lines])}>
      {shown.map((s) => (
        <View key={s.id} style={styles.item}>
          <AppText variant="title">{s.name}</AppText>
          {s.lines.map((line) => (
            <AppText key={line} color="secondaryText">
              {line}
            </AppText>
          ))}
        </View>
      ))}
    </Section>
  );
}

function CourseSection({ picks }: { picks: TopicPick[] }) {
  const { tx } = useWords();
  const topics = new Map(STAGES.topics.map((t) => [t.id, t.name]));
  const byId = new Map(COURSES.courses.map((c) => [c.id, c]));
  const known = picks.filter((p) => topics.has(p.topic));
  if (!known.length) return null;
  const heading = (p: TopicPick) => tx(`stage.level.${p.level}`, { topic: topics.get(p.topic) });
  const title = tx('stage.courses');
  return (
    <Section id="courses" title={title} spoken={known.map((p) => `${heading(p)}.`)}>
      {known.map((p) => {
        const courses = p.courses.flatMap((c) => (byId.has(c.id) ? [{ ...byId.get(c.id)!, when: c.when }] : []));
        return (
          <View key={p.topic} style={styles.item}>
            <AppText variant="title">{heading(p)}</AppText>
            {courses.length ? null : <AppText color="secondaryText">{tx('stage.noCourse')}</AppText>}
            {courses.map((c) => (
              <View key={c.id}>
                <AppText>{c.title}</AppText>
                <AppText color="secondaryText">
                  {[tx(`courses.cost.${c.cost}`, { note: c.cost_note }), c.when === 'later' ? tx('stage.later') : null].filter(Boolean).join(' · ')}
                </AppText>
                <View style={styles.actions}>
                  <Button
                    kind="text"
                    label={tx('courses.open')}
                    accessibilityLabel={tx('courses.openLabel', { title: c.title })}
                    accessibilityHint={tx('courses.openHint')}
                    onPress={() => void Linking.openURL(c.url).catch(() => undefined)}
                  />
                  <SaveButton id={c.id} title={c.title} />
                </View>
              </View>
            ))}
          </View>
        );
      })}
    </Section>
  );
}

const styles = StyleSheet.create({
  section: { gap: space[2] },
  card: { borderWidth: 1, borderRadius: radius.lg, padding: space[4], gap: space[3] },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: space[3] },
  grow: { flex: 1 },
  item: { gap: space[1] },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2], alignItems: 'center' },
});
