// S-19 "Make a PIN" (FR-07): typed twice, then kept only as a salted hash on this phone. Required as soon as two
// students share the phone (index.tsx sends them here); also opened from You to change it, or before adding
// a student (`then=add`), so the next student cannot open this profile.

import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { PinPad } from '@/components/PinPad';
import { Screen } from '@/components/Screen';
import { useAppState } from '@/state/AppState';
import { PIN_LENGTH } from '@/state/pin';

export default function PinScreen() {
  const { t } = useTranslation();
  const { then } = useLocalSearchParams<{ then?: 'add' | 'back' }>();
  const { setPin, lock, needsPin } = useAppState();
  const [first, setFirst] = useState<string | null>(null);
  const [typed, setTyped] = useState('');
  const [message, setMessage] = useState(then === 'add' ? t('profiles.needPinFirst') : '');

  const type = async (next: string) => {
    setTyped(next);
    if (next.length < PIN_LENGTH) return;
    if (first === null) {
      setFirst(next);
      setTyped('');
      setMessage('');
      return;
    }
    if (next !== first) {
      setFirst(null);
      setTyped('');
      setMessage(t('profiles.mismatch'));
      return;
    }
    await setPin(next);
    if (then === 'add') {
      await lock();
      router.replace('/welcome'); // the new student joins
    } else if (then === 'back') router.back();
    else router.replace('/');
  };

  return (
    <Screen
      footer={needsPin ? null : <Button kind="text" label={t('profiles.cancel')} onPress={() => router.back()} />}
    >
      <AppText variant="displayL" accessibilityRole="header">
        {first === null ? t('profiles.setTitle') : t('profiles.confirm')}
      </AppText>
      <AppText variant="bodyL" color="muted">
        {t('profiles.setBody')}
      </AppText>
      <PinPad value={typed} onChange={(next) => void type(next)} />
      {message ? (
        <AppText variant="body" align="center" accessibilityLiveRegion="assertive">
          {message}
        </AppText>
      ) : null}
    </Screen>
  );
}
