// "You in your class" on Your details (FR-116): the name, roll number, class, school and teacher, as the
// teacher sees them. A student who joined before names were asked can add the missing ones once; after that
// only the teacher changes them. Shows nothing for a student with no class.

import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { cleanName, cleanRoll, nameProblem, NAME_MAX, ROLL_MAX, rollProblem } from '@/join/rules';
import type { Profile } from '@/profile/profile';
import { saveDetails } from '@/profile/profileApi';
import { getKv } from '@/sync/runtime';
import { useTheme } from '@/theme/ThemeProvider';
import { radius, space } from '@/theme/tokens';
import { AppText } from './AppText';
import { Button } from './Button';
import { Field } from './Field';
import { Notice } from './Notice';
import { TextInputBox } from './TextInputBox';

const ERRORS = {
  name: { required: 'nameRequired', contains_phone: 'namePhone' } as Record<string, 'nameRequired' | 'namePhone'>,
  roll: { required: 'rollRequired', taken: 'rollTaken' } as Record<string, 'rollRequired' | 'rollTaken'>,
};

interface Props {
  profile: Profile;
  studentId: string;
  onSaved: (profile: Profile) => void;
}

export function IdentityCard({ profile, studentId, onSaved }: Props) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const [name, setName] = useState('');
  const [roll, setRoll] = useState('');
  const [errors, setErrors] = useState<{ name?: string; roll?: string }>({});
  const [notice, setNotice] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  if (!profile.class_name) return null;
  const missing = { name: !profile.name, roll: !profile.roll_number };

  async function save() {
    const found = {
      name: missing.name ? (nameProblem(cleanName(name)) ?? undefined) : undefined,
      roll: missing.roll ? (rollProblem(cleanRoll(roll)) ?? undefined) : undefined,
    };
    setErrors(found);
    setNotice(null);
    if (found.name || found.roll) return;
    setSaving(true);
    try {
      const r = await saveDetails(await getKv(), studentId, {
        ...(missing.name ? { name: cleanName(name) } : {}),
        ...(missing.roll ? { roll_number: cleanRoll(roll) } : {}),
      });
      if (r.kind === 'ready') onSaved(r.profile);
      else if (r.kind === 'invalid' && r.code === 'ask_teacher') setNotice(t('profile.identity.askTeacher'));
      else if (r.kind === 'invalid') setErrors(r.field === 'name' ? { name: r.code } : { roll: r.code });
      else setNotice(t(r.kind === 'offline' ? 'profile.offline' : 'profile.problem'));
    } finally {
      setSaving(false);
    }
  }

  const error = (text: string) => ({ tone: 'error' as const, text });
  return (
    <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      <AppText variant="title" accessibilityRole="header">
        {t('profile.identity.title')}
      </AppText>
      {profile.name ? <AppText>{t('profile.identity.name', { name: profile.name })}</AppText> : null}
      {profile.roll_number ? <AppText>{t('profile.identity.roll', { roll: profile.roll_number })}</AppText> : null}
      <AppText>{t('profile.identity.class', { class: profile.class_name, school: profile.school ?? '' })}</AppText>
      {profile.teachers?.length ? <AppText>{t('profile.identity.teacher', { names: profile.teachers.join(', ') })}</AppText> : null}

      {missing.name || missing.roll ? (
        <>
          <AppText color="muted">{t('profile.identity.missing')}</AppText>
          {missing.name ? (
            <Field
              label={t('onboarding.join.nameLabel')}
              hint={t('onboarding.join.nameHint')}
              message={errors.name ? error(t(`onboarding.join.errors.${ERRORS.name[errors.name] ?? 'nameFormat'}`)) : null}
            >
              <TextInputBox
                value={name}
                onChangeText={setName}
                autoCorrect={false}
                autoComplete="off"
                autoCapitalize="words"
                maxLength={NAME_MAX + 10}
                invalid={!!errors.name}
                accessibilityLabel={t('onboarding.join.nameLabel')}
              />
            </Field>
          ) : null}
          {missing.roll ? (
            <Field
              label={t('onboarding.join.rollLabel')}
              hint={t('onboarding.join.rollHint')}
              message={errors.roll ? error(t(`onboarding.join.errors.${ERRORS.roll[errors.roll] ?? 'rollFormat'}`)) : null}
            >
              <TextInputBox
                value={roll}
                onChangeText={setRoll}
                autoCorrect={false}
                autoComplete="off"
                autoCapitalize="characters"
                maxLength={ROLL_MAX + 6}
                invalid={!!errors.roll}
                accessibilityLabel={t('onboarding.join.rollLabel')}
              />
            </Field>
          ) : null}
          {notice ? <Notice text={notice} /> : null}
          <Button label={saving ? t('profile.identity.saving') : t('profile.identity.save')} onPress={save} busy={saving} />
        </>
      ) : (
        <AppText color="muted">{t('profile.identity.change')}</AppText>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: radius.xl, padding: space[4], gap: space[2] },
});
