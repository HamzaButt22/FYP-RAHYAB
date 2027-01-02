// S-19 "Make a PIN" (FR-07): typed twice, then kept only as a salted hash on this phone. Required as soon as two
// students share the phone (index.tsx sends them here); also opened from You to change it, or before adding
// a student (`then=add`), so the next student cannot open this profile, and before signing out (`then=out`), because
// the PIN is how the student comes back.

import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { PinPad } from '@/components/PinPad';
import { Screen } from '@/components/Screen';
import { useAppState } from '@/state/AppState';

export default function PinScreen() {
  const { t } = useTranslation();
  const { then } = useLocalSearchParams<{ then?: 'add' | 'back' | 'out' }>();
  const { setPin, lock, needsPin } = useAppState();
  const [first, setFirst] = useState<string | null>(null);
  const [message, setMessage] = useState(then === 'add' ? t('profiles.needPinFirst') : then === 'out' ? t('profiles.needPinToReturn') : '');

  const typed = async (next: string) => {
    if (first === null) {
      setFirst(next);
      setMessage('');
      return;
    }
    if (next !== first) {
      setFirst(null);
      setMessage(t('profiles.mismatch'));
      return;
    }
    try {
      await setPin(next);
      if (then === 'add' || then === 'out') await lock();
    } catch {
      setFirst(null); // not saved: type it twice again
      setMessage(t('crash.title'));
      return;
    }
    if (then === 'add') {
      router.replace('/welcome'); // the new student joins
    } else if (then === 'out') {
      router.replace('/profiles');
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
      <PinPad onDone={(pin) => void typed(pin)} />
      {message ? (
        <AppText variant="body" align="center" accessibilityLiveRegion="assertive">
          {message}
        </AppText>
      ) : null}
    </Screen>
  );
}
