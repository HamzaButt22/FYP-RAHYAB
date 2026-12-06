// S-19 "Who's playing?" (FR-07, ADR-0011): the students who share this phone, each opened with their own
// 4-digit PIN. Ten wrong tries lock a profile; only a teacher's re-link code (S-29, FR-12) opens it again.

import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { PinPad } from '@/components/PinPad';
import { Screen } from '@/components/Screen';
import { cachedProfile } from '@/profile/profileApi';
import { useAppState } from '@/state/AppState';
import { PIN_LENGTH } from '@/state/pin';
import { getKv } from '@/sync/runtime';
import { useTheme } from '@/theme/ThemeProvider';
import { radius, space, touchMin } from '@/theme/tokens';

export default function ProfilesScreen() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const { profiles, pins, unlock } = useAppState();
  const [chosen, setChosen] = useState<string | null>(profiles.length === 1 ? profiles[0].studentId : null);
  const [pin, setPin] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [names, setNames] = useState<Record<string, string>>({});

  // Profiles from before shared phones have no nickname in the list yet; the saved profile has it.
  useEffect(() => {
    void getKv()
      .then((kv) =>
        setNames(
          Object.fromEntries(
            profiles.map((p) => [p.studentId, p.nickname || cachedProfile(kv, p.studentId)?.nickname || t('profiles.unnamed')]),
          ),
        ),
      )
      .catch(() => undefined);
  }, [profiles, t]);

  const nameOf = (id: string) => names[id] ?? t('profiles.unnamed');
  const status = chosen ? pins[chosen] : undefined;

  const choose = (id: string) => {
    setChosen(id);
    setPin('');
    setMessage('');
  };

  const open = async (id: string, typed: string) => {
    setBusy(true);
    const result = await unlock(id, typed);
    if (result.ok) return; // the navigation follows the new state (index.tsx)
    setBusy(false);
    setPin('');
    setMessage(result.locked ? t('profiles.locked') : t('profiles.wrong', { count: result.triesLeft }));
  };

  const type = (next: string) => {
    setPin(next);
    if (chosen && next.length === PIN_LENGTH) void open(chosen, next);
  };

  return (
    <Screen footer={<Button kind="text" label={t('profiles.add')} onPress={() => router.push('/welcome')} />}>
      <AppText variant="displayL" accessibilityRole="header">
        {t('profiles.title')}
      </AppText>
      <View style={styles.row} accessibilityRole="radiogroup">
        {profiles.map((p) => {
          const on = p.studentId === chosen;
          const name = nameOf(p.studentId);
          return (
            <Pressable
              key={p.studentId}
              onPress={() => choose(p.studentId)}
              accessibilityRole="radio"
              accessibilityState={{ checked: on }}
              accessibilityLabel={pins[p.studentId] === 'locked' ? `${name}, ${t('profiles.lockedBadge')}` : name}
              style={[
                styles.chip,
                { borderColor: on ? colors.accent : colors.border, backgroundColor: on ? colors.sunken : colors.surface },
              ]}
            >
              <View style={[styles.avatar, { backgroundColor: colors.accent }]}>
                <AppText variant="title" color="onAccent">
                  {name.charAt(0).toUpperCase()}
                </AppText>
              </View>
              <AppText variant="title">{name}</AppText>
              {pins[p.studentId] === 'locked' ? (
                <AppText variant="caption" color="muted">
                  {t('profiles.lockedBadge')}
                </AppText>
              ) : null}
            </Pressable>
          );
        })}
      </View>

      {chosen && status === 'set' ? (
        <>
          <AppText variant="bodyL" align="center">
            {t('profiles.enterPin', { name: nameOf(chosen) })}
          </AppText>
          <PinPad value={pin} onChange={type} disabled={busy} />
        </>
      ) : null}
      {chosen && status === 'none' ? (
        <Button label={t('profiles.play', { name: nameOf(chosen) })} onPress={() => void open(chosen, '')} disabled={busy} />
      ) : null}
      {message || status === 'locked' ? (
        <AppText variant="body" align="center" accessibilityLiveRegion="assertive">
          {status === 'locked' ? t('profiles.locked') : message}
        </AppText>
      ) : null}
      {status === 'set' || status === 'locked' ? (
        <AppText variant="label" color="muted" align="center">
          {t('profiles.forgot')}
        </AppText>
      ) : null}
      {status === 'set' || status === 'locked' ? (
        <Button kind="text" label={t('relink.useCode')} onPress={() => router.push('/relink')} />
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: space[3] },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[2],
    minHeight: touchMin,
    paddingVertical: space[2],
    paddingHorizontal: space[3],
    borderRadius: radius.pill,
    borderWidth: 2,
  },
  avatar: { width: 36, height: 36, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
});
