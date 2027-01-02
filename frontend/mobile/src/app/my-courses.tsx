// S-27 My courses (FR-111, RFC-0006 section 3): the courses the student saved, with Started and Finished
// buttons and the teacher's confirmation. Works offline: the list lives on the phone and syncs when it can.
// A finished course offers the learning check for its topics (FR-112, the "after" check).

import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { Header } from '@/components/Header';
import { Screen } from '@/components/Screen';
import { CHECK_TOPICS } from '@/checks/packs';
import { COURSES, TOPIC_MAP } from '@/library/data';
import { type CourseStatus, type MyCourses, checkTopicsFor, pending, removeCourse, setStatus } from '@/library/myCourses';
import { loadMyCourses, saveMyCourses, syncMyCourses } from '@/library/myCoursesApi';
import type { SchoolCourse } from '@/library/schoolCourses';
import { cachedSchoolCourses, refreshSchoolCourses } from '@/library/schoolCoursesApi';
import { useAppState } from '@/state/AppState';
import { getKv } from '@/sync/runtime';
import { useTheme } from '@/theme/ThemeProvider';
import { radius, space } from '@/theme/tokens';

const ORDER: CourseStatus[] = ['started', 'saved', 'finished'];

export default function MyCoursesScreen() {
  const { t } = useTranslation();
  const tx = t as unknown as (key: string, options?: Record<string, unknown>) => string;
  const { colors } = useTheme();
  const { session } = useAppState();
  const studentId = session?.studentId ?? '';
  const [list, setList] = useState<MyCourses>({});
  const [school, setSchool] = useState<SchoolCourse[]>([]);
  const goBack = () => (router.canGoBack() ? router.back() : router.replace('/you'));

  useFocusEffect(
    useCallback(() => {
      let live = true;
      getKv().then(async (kv) => {
        if (live) {
          setList(loadMyCourses(kv, studentId));
          setSchool(cachedSchoolCourses(kv, studentId));
        }
        const fresh = await refreshSchoolCourses(kv, studentId).catch(() => null);
        if (live && fresh) setSchool(fresh);
        const synced = await syncMyCourses(kv, studentId).catch(() => null);
        if (live && synced) setList(synced);
      }).catch(() => undefined);
      return () => {
        live = false;
      };
    }, [studentId]),
  );

  const change = (next: (l: MyCourses) => MyCourses) => {
    getKv().then(async (kv) => {
      const updated = next(loadMyCourses(kv, studentId));
      saveMyCourses(kv, studentId, updated);
      setList(updated);
      setList(await syncMyCourses(kv, studentId).catch(() => updated));
    }).catch(() => undefined);
  };

  const bundled = new Map(COURSES.courses.map((c) => [c.id, c]));
  const fromSchool = new Map(school.map((c) => [c.id, c]));
  // A school course the school removed keeps its saved title (FR-115) and says it is no longer offered.
  const info = (id: string, title?: string) => {
    const c = bundled.get(id) ?? fromSchool.get(id);
    return c ? { title: c.title, url: c.url, gone: false } : title ? { title, url: null, gone: true } : null;
  };
  const shown = Object.values(list)
    .filter((c) => !c.removed && info(c.course_id, c.title))
    .sort((a, b) => ORDER.indexOf(a.status) - ORDER.indexOf(b.status));
  const waiting = pending(list).length > 0;

  return (
    <Screen>
      <Header title={tx('myCourses.title')} onBack={goBack} help={tx('myCourses.help')} />
      <AppText variant="displayL" accessibilityRole="header">
        {tx('myCourses.title')}
      </AppText>
      <AppText color="muted">{tx('myCourses.help')}</AppText>
      {shown.length === 0 ? <AppText>{tx('myCourses.empty')}</AppText> : null}
      {shown.map((c) => {
        const course = info(c.course_id, c.title)!;
        const now = () => new Date().toISOString();
        const checks = c.status === 'finished' ? checkTopicsFor(TOPIC_MAP, c.course_id, CHECK_TOPICS, school) : [];
        return (
          <View key={c.course_id} style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <AppText variant="title">{course.title}</AppText>
            <AppText variant="label" color="secondaryText">
              {tx(`myCourses.${c.status}`)}
            </AppText>
            {c.confirmed_status ? <AppText color="primaryText">{tx('myCourses.confirmed')}</AppText> : null}
            {course.gone ? <AppText color="muted">{tx('schoolCourses.gone')}</AppText> : null}
            {c.status === 'saved' && !course.gone ? (
              <Button
                label={tx('myCourses.markStarted')}
                accessibilityLabel={tx('myCourses.markA11y', { action: tx('myCourses.markStarted'), course: course.title })}
                onPress={() => change((l) => setStatus(l, c.course_id, 'started', now()))}
              />
            ) : null}
            {c.status === 'started' && !course.gone ? (
              <Button
                label={tx('myCourses.markFinished')}
                accessibilityLabel={tx('myCourses.markA11y', { action: tx('myCourses.markFinished'), course: course.title })}
                onPress={() => change((l) => setStatus(l, c.course_id, 'finished', now()))}
              />
            ) : null}
            {checks.map((tp) => (
              <Button
                key={tp.id}
                kind="text"
                label={tx('myCourses.checkAfter', { topic: tp.title })}
                onPress={() => router.push({ pathname: '/check/[topic]', params: { topic: tp.id } })}
              />
            ))}
            {course.url ? (
              <Button
                kind="text"
                label={tx('myCourses.visit')}
                accessibilityLabel={tx('courses.openLabel', { title: course.title })}
                onPress={() => void Linking.openURL(course.url!).catch(() => undefined)}
              />
            ) : null}
            <Button
              kind="text"
              label={tx('myCourses.remove')}
              accessibilityLabel={tx('myCourses.removeA11y', { course: course.title })}
              onPress={() => change((l) => removeCourse(l, c.course_id))}
            />
          </View>
        );
      })}
      {waiting ? (
        <AppText variant="caption" color="muted">
          {tx('myCourses.waiting')}
        </AppText>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: radius.lg, padding: space[3], gap: space[2] },
});
