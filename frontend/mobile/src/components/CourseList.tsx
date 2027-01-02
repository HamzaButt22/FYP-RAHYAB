// "Courses to try" (FR-109, FR-110; RFC-0006): real courses for the given paths, ranked on this phone for this
// student (library/courses.ts) from the class, the last result's interest types and values, and the student's
// own "Free only" / "Online only" choices. Works offline (bundled courses.json). A course opens on its own
// website in the browser; nothing about the student is sent (plain links, ADR-0007).

import { useEffect, useMemo, useState } from 'react';
import { Linking, Pressable, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { joinList } from '@/i18n/joinList';
import {
  courseFacts,
  loadCourseInputs,
  loadCoursePrefs,
  saveCoursePrefs,
  suggestCourses,
  type CourseInputs,
  type CoursePrefs,
  type CourseReason,
  type Suggestion,
} from '@/library/courses';
import { COURSES, STREAMS } from '@/library/data';
import { pathName } from '@/library/library';
import { cachedProfile } from '@/profile/profileApi';
import { useAppState } from '@/state/AppState';
import { setStatus } from '@/library/myCourses';
import { loadMyCourses, saveMyCourses, syncMyCourses } from '@/library/myCoursesApi';
import { type SchoolCourse, forPath } from '@/library/schoolCourses';
import { cachedSchoolCourses, refreshSchoolCourses } from '@/library/schoolCoursesApi';
import { getKv } from '@/sync/runtime';
import { useTheme } from '@/theme/ThemeProvider';
import { radius, space, touchMin } from '@/theme/tokens';
import { AppText } from './AppText';
import { Button } from './Button';
import { ListenButton } from './ListenButton';

type Tx = (key: string, options?: Record<string, unknown>) => string;

// shortcut: class 10 is assumed when the profile is not on the phone yet (it is cached after the first load
// of Home); upgrade if courses are ever shown before sign-in.
const DEFAULT_GRADE = 10;

interface Loaded {
  grade: number;
  inputs: CourseInputs | null;
  prefs: CoursePrefs;
}

/** The student's class, last result and filters from the phone, plus a setter that saves the filters.
 * `inputs` overrides the saved result (the Blueprint has the new result before it is saved). */
export function useCourseSuggestions(paths: string[], opts: { limit?: { now: number; later: number }; inputs?: CourseInputs } = {}) {
  const { limit, inputs: given } = opts;
  const { session } = useAppState();
  const studentId = session?.studentId ?? '';
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  useEffect(() => {
    let live = true;
    void getKv()
      .then((kv) => {
        if (!live) return;
        setLoaded({
          grade: cachedProfile(kv, studentId)?.grade ?? DEFAULT_GRADE,
          inputs: studentId ? loadCourseInputs(kv, studentId) : null,
          prefs: studentId ? loadCoursePrefs(kv, studentId) : {},
        });
      })
      .catch(() => live && setLoaded({ grade: DEFAULT_GRADE, inputs: null, prefs: {} }));
    return () => {
      live = false;
    };
  }, [studentId]);

  const key = paths.join(',');
  const result = useMemo(() => {
    if (!loaded) return null;
    const { grade, prefs } = loaded;
    const inputs = given ?? loaded.inputs;
    return suggestCourses(
      COURSES,
      { paths: key ? key.split(',') : [], grade, interests: inputs?.interests, values: inputs?.values, prefs },
      limit,
    );
  }, [loaded, key, limit, given]);

  const setPrefs = (prefs: CoursePrefs) => {
    setLoaded((l) => (l ? { ...l, prefs } : l));
    if (studentId) void getKv().then((kv) => saveCoursePrefs(kv, studentId, prefs)).catch(() => undefined);
  };
  return { result, grade: loaded?.grade ?? DEFAULT_GRADE, personal: Boolean(given ?? loaded?.inputs), prefs: loaded?.prefs ?? {}, setPrefs };
}

/** Why this course: the path, a "next step", interest types and values (the cost is in the facts). */
export function whyLine(tx: Tx, s: Suggestion): string {
  const and = tx('results.and');
  const part = (r: CourseReason): string | null => {
    switch (r.kind) {
      case 'path':
        return tx('courses.why.path', { path: pathName(STREAMS, r.path) ?? r.path });
      case 'next_after':
        return tx('courses.why.next', { course: COURSES.courses.find((c) => c.id === r.course)?.title ?? r.course });
      case 'interest':
        return tx('courses.why.interest', { types: joinList(r.types.map((x) => tx(`results.type.${x}`)), and) });
      case 'value':
        return tx('courses.why.value', { value: tx(`results.value.${r.value}`) });
      default:
        return null;
    }
  };
  return s.reasons.map(part).filter(Boolean).join(' · ');
}

function Toggle({ label, on, onChange }: { label: string; on: boolean; onChange: (on: boolean) => void }) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityState={{ checked: on }}
      accessibilityLabel={label}
      onPress={() => onChange(!on)}
      style={[
        styles.toggle,
        { borderColor: on ? colors.text : colors.border, backgroundColor: on ? colors.surface : colors.sunken },
        on && styles.toggleOn,
      ]}
    >
      <AppText>{`${on ? '✓ ' : ''}${label}`}</AppText>
    </Pressable>
  );
}

/** "Save to My courses" (FR-111): saved on the phone at once, sent when online and consented. */
export function SaveButton({ id, title }: { id: string; title: string }) {
  const { t } = useTranslation();
  const tx = t as unknown as Tx;
  const { session } = useAppState();
  const studentId = session?.studentId ?? '';
  const [inList, setInList] = useState(false);
  useEffect(() => {
    if (!studentId) return;
    getKv().then((kv) => {
      const c = loadMyCourses(kv, studentId)[id];
      setInList(Boolean(c && !c.removed));
    }).catch(() => undefined);
  }, [studentId, id]);
  if (!studentId) return null;
  if (inList) return <AppText color="secondaryText">{tx('myCourses.inList')}</AppText>;
  return (
    <Button
      kind="text"
      label={tx('myCourses.save')}
      accessibilityLabel={tx('myCourses.markA11y', { action: tx('myCourses.save'), course: title })}
      onPress={() => {
        setInList(true);
        getKv().then((kv) => {
          saveMyCourses(kv, studentId, setStatus(loadMyCourses(kv, studentId), id, 'saved', new Date().toISOString(), title));
          return syncMyCourses(kv, studentId).catch(() => undefined); // saved on the phone; sent later
        }).catch(() => setInList(false)); // not saved: the button comes back
      }}
    />
  );
}

function CourseCard({ s, grade }: { s: Suggestion; grade: number }) {
  const { t } = useTranslation();
  const tx = t as unknown as Tx;
  const { colors } = useTheme();
  const c = s.course;
  const facts = courseFacts(s, grade)
    .map((f) => tx(f.key, f.params))
    .join(' · ');
  const why = whyLine(tx, s);
  const spoken = [c.title, tx('courses.provider', { provider: c.provider }), c.summary, facts, why, c.check_with]
    .filter(Boolean)
    .join('. ');
  return (
    <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      <View style={styles.row}>
        <View style={styles.grow}>
          <AppText variant="heading" accessibilityRole="header">
            {c.title}
          </AppText>
          <AppText color="muted">{tx('courses.provider', { provider: c.provider })}</AppText>
        </View>
        <ListenButton id={`course:${c.id}`} text={spoken} />
      </View>
      <AppText>{c.summary}</AppText>
      <AppText color="secondaryText">{facts}</AppText>
      {why ? <AppText color="primaryText">{why}</AppText> : null}
      {c.check_with ? <AppText color="muted">{tx('courses.ask', { text: c.check_with })}</AppText> : null}
      <Button
        kind="text"
        label={tx('courses.open')}
        accessibilityLabel={tx('courses.openLabel', { title: c.title })}
        accessibilityHint={tx('courses.openHint')}
        onPress={() => void Linking.openURL(c.url).catch(() => undefined)}
      />
      <SaveButton id={c.id} title={c.title} />
    </View>
  );
}

/** FR-115: the school's own courses for these paths (cached list first, then the fresh one when online). */
function useSchoolCourses(paths: string[], grade: number): SchoolCourse[] {
  const { session } = useAppState();
  const studentId = session?.studentId ?? '';
  const [list, setList] = useState<SchoolCourse[]>([]);
  useEffect(() => {
    if (!studentId) return;
    let live = true;
    getKv().then(async (kv) => {
      if (live) setList(cachedSchoolCourses(kv, studentId));
      const fresh = await refreshSchoolCourses(kv, studentId).catch(() => null);
      if (live && fresh) setList(fresh);
    }).catch(() => undefined);
    return () => {
      live = false;
    };
  }, [studentId]);
  const seen = new Set<string>();
  return paths.flatMap((p) => forPath(list, p, grade)).filter((c) => !seen.has(c.id) && seen.add(c.id));
}

function SchoolCourseCard({ c }: { c: SchoolCourse }) {
  const { t } = useTranslation();
  const tx = t as unknown as Tx;
  const { colors } = useTheme();
  const facts = [tx(`schoolCourses.mode.${c.mode}`), tx(`schoolCourses.cost.${c.cost}`)].join(' · ');
  const spoken = [c.title, tx('courses.provider', { provider: c.provider }), c.summary, facts].filter(Boolean).join('. ');
  return (
    <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      <View style={styles.row}>
        <View style={styles.grow}>
          <AppText variant="heading" accessibilityRole="header">
            {c.title}
          </AppText>
          <AppText color="muted">{tx('courses.provider', { provider: c.provider })}</AppText>
        </View>
        <ListenButton id={`course:${c.id}`} text={spoken} />
      </View>
      {c.summary ? <AppText>{c.summary}</AppText> : null}
      <AppText color="secondaryText">{facts}</AppText>
      {c.url ? (
        <Button
          kind="text"
          label={tx('courses.open')}
          accessibilityLabel={tx('courses.openLabel', { title: c.title })}
          accessibilityHint={tx('courses.openHint')}
          onPress={() => void Linking.openURL(c.url!).catch(() => undefined)}
        />
      ) : null}
      <SaveButton id={c.id} title={c.title} />
    </View>
  );
}

/** The "Courses to try" section for one or more paths (best first). */
export function CourseList({ paths }: { paths: string[] }) {
  const { t } = useTranslation();
  const tx = t as unknown as Tx;
  const { result, grade, personal, prefs, setPrefs } = useCourseSuggestions(paths);
  const fromSchool = useSchoolCourses(paths, grade);
  if (!result) return null;
  return (
    <View style={styles.section}>
      {fromSchool.length ? (
        <>
          <AppText variant="label" color="secondaryText" accessibilityRole="header">
            {tx('schoolCourses.title')}
          </AppText>
          <AppText color="secondaryText">{tx('schoolCourses.intro')}</AppText>
          {fromSchool.map((c) => (
            <SchoolCourseCard key={c.id} c={c} />
          ))}
        </>
      ) : null}
      <AppText variant="label" color="secondaryText" accessibilityRole="header">
        {tx('courses.title')}
      </AppText>
      <AppText color="secondaryText">{tx(personal ? 'courses.intro' : 'courses.introNoResult')}</AppText>
      <View style={styles.toggles}>
        <Toggle label={tx('courses.freeOnly')} on={Boolean(prefs.freeOnly)} onChange={(on) => setPrefs({ ...prefs, freeOnly: on })} />
        <Toggle label={tx('courses.onlineOnly')} on={Boolean(prefs.onlineOnly)} onChange={(on) => setPrefs({ ...prefs, onlineOnly: on })} />
      </View>
      {result.now.length === 0 && result.later.length === 0 ? <AppText>{tx('courses.none')}</AppText> : null}
      {result.now.map((s) => (
        <CourseCard key={s.course.id} s={s} grade={grade} />
      ))}
      {result.later.length ? (
        <AppText variant="label" color="secondaryText" accessibilityRole="header">
          {tx('courses.later')}
        </AppText>
      ) : null}
      {result.later.map((s) => (
        <CourseCard key={s.course.id} s={s} grade={grade} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: space[2] },
  card: { borderWidth: 1, borderRadius: radius.lg, padding: space[3], gap: space[1] },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: space[3] },
  grow: { flex: 1 },
  toggles: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2] },
  toggle: { minHeight: touchMin, borderWidth: 1, borderRadius: radius.lg, paddingHorizontal: space[3], justifyContent: 'center' },
  toggleOn: { borderWidth: 2 },
});
