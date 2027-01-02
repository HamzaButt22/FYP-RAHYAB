// S-18 You: "Your details", and You → Accessibility (FR-97, design/specs/accessibility.md §1). Every change
// applies at once, without a restart, and is saved for this student on this phone.

import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Switch, View } from 'react-native';
import { ChevronRight } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';

import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { Columns } from '@/components/Columns';
import { showDialog } from '@/components/dialog';
import { PageTitle } from '@/components/PageTitle';
import { ReadableText } from '@/components/ReadableText';
import { Screen } from '@/components/Screen';
import { calledName, type Profile } from '@/profile/profile';
import { cachedProfile } from '@/profile/profileApi';
import { READING_SPEEDS, TEXT_SCALES, type Settings } from '@/settings/settings';
import { useSettings } from '@/settings/SettingsProvider';
import { useAppState } from '@/state/AppState';
import { getKv } from '@/sync/runtime';
import { useTheme } from '@/theme/ThemeProvider';
import { radius, space, touchMin } from '@/theme/tokens';

/** Keys built at run time (speeds, sizes); settings.test.ts checks every one exists. */
function useTx(): (key: string, options?: Record<string, unknown>) => string {
  const { t } = useTranslation();
  return t as unknown as (key: string, options?: Record<string, unknown>) => string;
}

const key = (n: number) => String(n).replace('.', '_');

export default function YouScreen() {
  const tx = useTx();
  const { session, resetOnboarding, profiles, pins, lock, removeFromPhone } = useAppState();
  const studentId = session?.studentId ?? '';
  const [profile, setProfile] = useState<Profile | null>(null);
  useFocusEffect(
    useCallback(() => {
      let live = true;
      void getKv()
        .then((kv) => live && setProfile(cachedProfile(kv, studentId)))
        .catch(() => undefined);
      return () => {
        live = false;
      };
    }, [studentId]),
  );
  const { settings, effective, update } = useSettings();
  const problem = () => showDialog(tx('crash.title'), tx('crash.body'));
  const talkBackBlocksAutoRead = settings.readAloud && settings.autoRead && !effective.autoRead;

  return (
    <Screen edges={['top']} wide>
      <PageTitle title={tx('you.title')} />
      <DetailsRow profile={profile} />
      <Button
        kind="text"
        label={tx('myCourses.title')}
        accessibilityLabel={tx('myCourses.open')}
        onPress={() => router.push('/my-courses')}
      />

      <AppText variant="heading" accessibilityRole="header">
        {tx('settings.title')}
      </AppText>

      <Columns max={2}>
        <View style={styles.group}>
          <Toggle
            label={tx('settings.readAloud')}
            hint={tx('settings.readAloudHint')}
            value={settings.readAloud}
            onChange={(readAloud) => update({ readAloud })}
          />
          {settings.readAloud ? (
            <>
              <ReadableText id="settings-sample" text={tx('settings.readSample')} />
              <Toggle
                label={tx('settings.autoRead')}
                hint={talkBackBlocksAutoRead ? tx('settings.autoReadTalkBack') : tx('settings.autoReadHint')}
                value={settings.autoRead}
                onChange={(autoRead) => update({ autoRead })}
              />
              <Options
                label={tx('settings.readingSpeed')}
                options={READING_SPEEDS.map((s) => ({ value: s, label: tx(`settings.speeds.${key(s)}`) }))}
                value={settings.readingSpeed}
                onChange={(readingSpeed) => update({ readingSpeed: readingSpeed as Settings['readingSpeed'] })}
              />
            </>
          ) : null}
        </View>
        <View style={styles.group}>
          <Options
            label={tx('settings.textSize')}
            hint={tx('settings.textSizeHint')}
            options={TEXT_SCALES.map((s) => ({ value: s, label: tx(`settings.sizes.${key(s)}`) }))}
            value={settings.textScale}
            onChange={(textScale) => update({ textScale: textScale as Settings['textScale'] })}
          />
          <AppText color="muted">{tx('settings.sample')}</AppText>

          <Toggle
            label={tx('settings.readingFont')}
            hint={tx('settings.readingFontHint')}
            value={settings.readingFont}
            onChange={(readingFont) => update({ readingFont })}
          />
          <Toggle
            label={tx('settings.highContrast')}
            hint={tx('settings.highContrastHint')}
            value={settings.highContrast}
            onChange={(highContrast) => update({ highContrast })}
          />
          <Toggle
            label={tx('settings.reduceMotion')}
            hint={tx('settings.reduceMotionHint')}
            value={effective.reduceMotion}
            onChange={(on) => update({ reduceMotion: on ? 'on' : 'system' })}
          />
          <Toggle
            label={tx('settings.haptics')}
            hint={tx('settings.hapticsHint')}
            value={settings.haptics}
            onChange={(haptics) => update({ haptics })}
          />
          <Toggle
            label={tx('settings.sound')}
            hint={tx('settings.soundHint')}
            value={settings.sound}
            onChange={(sound) => update({ sound })}
          />
        </View>
      </Columns>

      <AppText variant="heading" accessibilityRole="header">
        {tx('profiles.phoneTitle')}
      </AppText>
      <View style={styles.group}>
        <Button
          kind="text"
          label={pins[studentId] === 'set' ? tx('profiles.change') : tx('profiles.set')}
          onPress={() => router.push('/pin?then=back')}
        />
        {profiles.length >= 2 ? (
          <Button
            kind="text"
            label={tx('profiles.switch')}
            onPress={() => void lock().then(() => router.replace('/profiles')).catch(problem)}
          />
        ) : null}
        <Button
          kind="text"
          label={tx('profiles.add')}
          onPress={() =>
            pins[studentId] === 'set'
              ? void lock().then(() => router.replace('/welcome')).catch(problem)
              : router.push('/pin?then=add')
          }
        />
        <Button
          kind="text"
          label={tx('profiles.signOut')}
          accessibilityHint={tx('profiles.signOutHint')}
          onPress={() =>
            // The PIN is what brings the student back, so there must be one before they leave.
            pins[studentId] === 'set'
              ? void lock().then(() => router.replace('/profiles')).catch(problem)
              : router.push('/pin?then=out')
          }
        />
        <AppText variant="label" color="muted">
          {tx('profiles.signOutHint')}
        </AppText>
        <Button kind="text" label={tx('profiles.remove')} onPress={() => confirmRemove(tx, removeFromPhone)} />
      </View>

      {__DEV__ ? <Button kind="text" label={tx('you.devReset')} onPress={resetOnboarding} /> : null}
    </Screen>
  );
}

/** FR-07: removing deletes this student from the phone; their answers must be sent first. */
function confirmRemove(tx: (key: string) => string, remove: () => Promise<'done' | 'offline'>) {
  showDialog(tx('profiles.removeTitle'), tx('profiles.removeBody'), [
    { text: tx('profiles.cancel'), style: 'cancel' },
    {
      text: tx('profiles.removeConfirm'),
      style: 'destructive',
      onPress: () =>
        void remove().then((r) => {
          if (r === 'offline') showDialog(tx('profiles.removeTitle'), tx('profiles.removeOffline'));
        }).catch(() => showDialog(tx('crash.title'), tx('crash.body'))),
    },
  ]);
}

/** S-18's profile row: a letter avatar, the nickname, class and board, and a way into "Your details". */
function DetailsRow({ profile }: { profile: Profile | null }) {
  const tx = useTx();
  const { colors } = useTheme();
  const name = (profile && calledName(profile)) || tx('profile.youLink');
  const line = profile
    ? profile.board
      ? tx('you.classBoard', { n: profile.grade, board: tx(`profile.boards.${profile.board}`) })
      : tx('profile.classValue', { n: profile.grade })
    : tx('you.detailsHint');
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${tx('profile.youLink')}: ${name}, ${line}`}
      accessibilityHint={tx('you.detailsHint')}
      onPress={() => router.push('/profile')}
      style={({ pressed }) => [
        styles.details,
        { backgroundColor: pressed ? colors.sunken : colors.surface, borderColor: colors.border },
      ]}
    >
      <View style={[styles.avatar, { backgroundColor: colors.accent }]}>
        <AppText variant="heading" color="onAccent">
          {name.charAt(0).toUpperCase()}
        </AppText>
      </View>
      <View style={styles.grow}>
        <AppText variant="title">{name}</AppText>
        <AppText variant="label" color="muted">
          {line}
        </AppText>
      </View>
      <ChevronRight color={colors.muted} size={24} accessibilityElementsHidden importantForAccessibility="no" />
    </Pressable>
  );
}

function Toggle({
  label,
  hint,
  value,
  onChange,
}: {
  label: string;
  hint: string;
  value: boolean;
  onChange: (value: boolean) => void;
}) {
  const { colors } = useTheme();
  return (
    <View style={styles.toggle}>
      <View style={styles.grow}>
        <AppText variant="title">{label}</AppText>
        <AppText variant="caption" color="muted">
          {hint}
        </AppText>
      </View>
      <Switch
        accessibilityLabel={label}
        accessibilityHint={hint}
        value={value}
        onValueChange={onChange}
        trackColor={{ true: colors.secondary, false: colors.border }}
        thumbColor={colors.surface}
      />
    </View>
  );
}

function Options({
  label,
  hint,
  options,
  value,
  onChange,
}: {
  label: string;
  hint?: string;
  options: { value: number; label: string }[];
  value: number;
  onChange: (value: number) => void;
}) {
  const { colors } = useTheme();
  return (
    <View style={styles.options}>
      <AppText variant="title">{label}</AppText>
      {hint ? (
        <AppText variant="caption" color="muted">
          {hint}
        </AppText>
      ) : null}
      <View style={styles.chips} accessibilityRole="radiogroup" accessibilityLabel={label}>
        {options.map((o) => {
          const on = o.value === value;
          return (
            <Pressable
              key={o.value}
              accessibilityRole="radio"
              accessibilityState={{ checked: on, selected: on }}
              accessibilityLabel={`${label}: ${o.label}`}
              onPress={() => onChange(o.value)}
              style={[
                styles.chip,
                {
                  backgroundColor: on ? colors.secondary : colors.surface,
                  borderColor: on ? colors.secondary : colors.border,
                },
              ]}
            >
              <AppText variant="label" color={on ? 'onSecondary' : 'text'}>
                {o.label}
              </AppText>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  group: { gap: space[4] },
  details: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[3],
    padding: space[4],
    borderWidth: 1,
    borderRadius: radius.xl,
  },
  avatar: { width: touchMin + space[2], height: touchMin + space[2], borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  toggle: { flexDirection: 'row', alignItems: 'center', gap: space[3], minHeight: touchMin },
  grow: { flex: 1, gap: space[1] },
  options: { gap: space[2] },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2] },
  chip: {
    minHeight: touchMin,
    minWidth: touchMin,
    paddingHorizontal: space[4],
    borderRadius: radius.pill,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
