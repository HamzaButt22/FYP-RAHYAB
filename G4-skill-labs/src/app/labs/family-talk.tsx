import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { ActionButton, BodyText, Card, FeedbackBanner, HeadingText, LabScreen, MeterBar } from '@/components/LabUI';
import {
  FAMILY_TALK_SCENES,
  type FamilyChoice,
  initialFamilyState,
  stepFamilyTalk,
} from '@/engine/lifeSkills';
import { t } from '@/i18n';
import { useDemo } from '@/state/DemoStore';
import { useTheme } from '@/theme/ThemeProvider';
import { radius, space, touchMin } from '@/theme/tokens';

export default function FamilyTalkScreen() {
  const { colors } = useTheme();
  const { completeLab } = useDemo();
  const [state, setState] = useState(initialFamilyState);
  const currentScene = FAMILY_TALK_SCENES[state.turn];

  const onChoose = (choice: FamilyChoice) => {
    const next = stepFamilyTalk(state, choice);
    setState(next);
    if (next.outcome === 'strong') {
      completeLab('familyTalk', { readiness: 16 }, 'town_council');
    }
  };

  return (
    <LabScreen title={t('familyTalk.title')} badge={t('familyTalk.badge')}>
      <Card>
        <BodyText muted>{t('familyTalk.intro')}</BodyText>
        <MeterBar label={t('familyTalk.trust')} value={state.trust} tone="secondary" />
        <MeterBar label={t('familyTalk.clarity')} value={state.clarity} tone="primary" />
      </Card>

      {state.lastReply ? (
        <Card tone="sunken">
          <BodyText>{state.lastReply}</BodyText>
        </Card>
      ) : null}

      {state.outcome === 'ongoing' && currentScene ? (
        <Card>
          <Text style={[styles.speaker, { color: colors.primaryText }]}>{currentScene.speaker}</Text>
          <HeadingText>{currentScene.line}</HeadingText>
          <View style={styles.choices}>
            {currentScene.choices.map((ch) => (
              <Pressable
                key={ch.id}
                accessibilityRole="button"
                accessibilityLabel={ch.text}
                onPress={() => onChoose(ch)}
                style={({ pressed }) => [
                  styles.choiceCard,
                  {
                    backgroundColor: pressed ? colors.sunken : colors.surface,
                    borderColor: colors.secondary,
                  },
                ]}
              >
                <BodyText>{ch.text}</BodyText>
              </Pressable>
            ))}
          </View>
        </Card>
      ) : null}

      {state.outcome !== 'ongoing' ? (
        <>
          <FeedbackBanner
            kind={state.outcome === 'strong' ? 'success' : 'danger'}
            message={state.outcome === 'strong' ? t('familyTalk.win') : t('familyTalk.retry')}
            onContinue={state.outcome === 'strong' ? () => router.back() : undefined}
          />
          <ActionButton
            label={t('app.tryAgain')}
            kind="outline"
            onPress={() => setState(initialFamilyState())}
          />
        </>
      ) : null}
    </LabScreen>
  );
}

const styles = StyleSheet.create({
  speaker: { fontSize: 13, fontWeight: '800', textTransform: 'uppercase' },
  choices: { gap: space[2], marginTop: space[2] },
  choiceCard: {
    minHeight: touchMin,
    padding: space[3],
    borderRadius: radius.md,
    borderWidth: 1,
  },
});
