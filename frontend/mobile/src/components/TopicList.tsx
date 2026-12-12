// "What you will learn" on a path page (FR-114): the path's main topics from the topic map, each with a
// "Check yourself" quiz where one exists (FR-112) and the Skill Labs that practise it (FR-113).

import { router, type Href } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { CHECK_TOPICS } from '@/checks/packs';
import { SKILL_LABS } from '@/labs/flag';
import { TOPIC_MAP } from '@/library/data';
import { topicsForPath } from '@/library/topics';
import { useTheme } from '@/theme/ThemeProvider';
import { radius, space } from '@/theme/tokens';

/** Lab id to its route: solar -> /labs/solar, bugHunter -> /labs/bug-hunter. */
export const labRoute = (lab: string) => `/labs/${lab.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}` as Href;

export function TopicList({ pathId }: { pathId: string }) {
  const { t } = useTranslation();
  const tx = t as unknown as (key: string, options?: Record<string, unknown>) => string;
  const { colors } = useTheme();
  const topics = topicsForPath(TOPIC_MAP, pathId);
  if (!topics.length) return null;
  const unchecked = topics.some((tp) => tp.verification === 'reported');

  return (
    <View style={styles.section}>
      <AppText variant="label" color="secondaryText" accessibilityRole="header">
        {tx('topics.learnTitle')}
      </AppText>
      <AppText color="muted">{tx('topics.learnBody')}</AppText>
      {topics.map((tp) => (
        <View key={tp.id} style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <AppText variant="title">{tp.title}</AppText>
          <AppText>{tp.summary}</AppText>
          {CHECK_TOPICS.has(tp.id) ? (
            <Button
              label={tx('topics.checkYourself')}
              accessibilityLabel={tx('topics.checkA11y', { topic: tp.title })}
              onPress={() => router.push({ pathname: '/check/[topic]', params: { topic: tp.id } })}
            />
          ) : null}
          {(SKILL_LABS ? tp.labs : []).map((lab) => {
            const name = tx(`labs.${lab}.title`);
            return (
              <Button
                key={lab}
                kind="text"
                label={tx('topics.practise', { lab: name })}
                accessibilityLabel={tx('topics.practiseA11y', { topic: tp.title, lab: name })}
                onPress={() => router.push(labRoute(lab))}
              />
            );
          })}
        </View>
      ))}
      {unchecked ? (
        <AppText variant="caption" color="muted">
          {tx('topics.notChecked')}
        </AppText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: space[2] },
  card: { borderWidth: 1, borderRadius: radius.lg, padding: space[3], gap: space[2] },
});
