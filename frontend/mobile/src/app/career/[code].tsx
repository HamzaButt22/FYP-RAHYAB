// S-16 Career detail (FR-61): one O*NET job a path leads to, its description, the interest types it suits, the
// Pakistani paths that lead there (each opens its stream page, with what it needs first and its entry tests),
// courses to try for those paths (FR-110), and O*NET's credit line. Bundled data (careers.json), so it works offline; the app never calls O*NET.

import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { AppText } from '@/components/AppText';
import { CourseList } from '@/components/CourseList';
import { Header } from '@/components/Header';
import { ListenButton } from '@/components/ListenButton';
import { Screen } from '@/components/Screen';
import { joinList } from '@/i18n/joinList';
import { CAREERS, STREAMS } from '@/library/data';
import { findCareer, pathName, showsFields, withoutFields } from '@/library/library';
import { cachedProfile } from '@/profile/profileApi';
import { useAppState } from '@/state/AppState';
import { getKv } from '@/sync/runtime';
import { useTheme } from '@/theme/ThemeProvider';
import { radius, space } from '@/theme/tokens';

const goBack = () => (router.canGoBack() ? router.back() : router.replace('/explore'));

export default function CareerScreen() {
  const { t } = useTranslation();
  const tx = t as unknown as (key: string, options?: Record<string, unknown>) => string;
  const { colors } = useTheme();
  const { code } = useLocalSearchParams<{ code: string }>();
  const career = findCareer(CAREERS, String(code ?? ''));
  const { session } = useAppState();
  const studentId = session?.studentId ?? '';
  // A class 11-12 student is not shown the fields after class 12; until the class is known, nobody is.
  const [fields, setFields] = useState(false);
  useEffect(() => {
    let live = true;
    void getKv()
      .then((kv) => live && setFields(showsFields(cachedProfile(kv, studentId)?.grade)))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [studentId]);

  if (!career) {
    return (
      <Screen>
        <Header title={t('career.title')} onBack={goBack} />
        <AppText>{t('career.notFound')}</AppText>
      </Screen>
    );
  }

  const paths = fields ? career.paths : withoutFields(STREAMS, career.paths);
  const suits = t('career.typesLabel', {
    types: joinList(career.types.map((x) => tx(`results.type.${x}`)), t('results.and')),
  });
  const card = { backgroundColor: colors.surface, borderColor: colors.border };
  return (
    <Screen>
      <Header title={t('career.title')} onBack={goBack} />
      <View style={styles.row}>
        <AppText variant="title" accessibilityRole="header" style={styles.grow}>
          {career.name}
        </AppText>
        <ListenButton auto id={`career:${career.code}`} text={`${career.name}. ${suits} ${career.description}`} />
      </View>
      <AppText variant="caption" color="muted">{t('career.onetTitle', { title: career.title })}</AppText>
      <AppText color="secondaryText">{suits}</AppText>
      <AppText>{career.description}</AppText>

      {paths.length ? (
      <View style={styles.section}>
        <AppText variant="label" color="secondaryText" accessibilityRole="header">
          {t('career.routeTitle')}
        </AppText>
        <AppText>{t('career.routeBody')}</AppText>
        {paths.map((id) => {
          const name = pathName(STREAMS, id) ?? id;
          return (
            <Pressable
              key={id}
              accessibilityRole="button"
              accessibilityLabel={t('library.openPath', { name })}
              onPress={() => router.push({ pathname: '/stream/[id]', params: { id } })}
              style={({ pressed }) => [styles.path, card, pressed && { backgroundColor: colors.sunken }]}
            >
              <AppText>{name}</AppText>
            </Pressable>
          );
        })}
      </View>
      ) : null}

      {paths.length ? <CourseList paths={paths} /> : null}

      {/* O*NET's CC BY 4.0 credit (tools/careers.py), on every career page */}
      <AppText variant="caption" color="muted">
        {CAREERS.attribution}
      </AppText>
      <AppText variant="caption" color="muted" selectable>
        {t('career.license', { url: CAREERS.license_url })}
      </AppText>
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: space[3] },
  grow: { flex: 1 },
  section: { gap: space[1] },
  path: { borderWidth: 1, borderRadius: radius.lg, padding: space[3] },
});
