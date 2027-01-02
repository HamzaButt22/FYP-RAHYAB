// One press of a speaker button, in the app or in a game: read, stop, or say plainly why nothing can be heard and
// open the phone's own speech settings (FR-96).

import { useCallback } from 'react';
import { Linking } from 'react-native';
import { useTranslation } from 'react-i18next';

import { showDialog } from '@/components/dialog';
import { toggleReading } from './reader';

export function useReadAloud(id: string, text: string): () => void {
  const { t } = useTranslation();
  return useCallback(() => {
    void toggleReading(id, text).then((result) => {
      if (result !== 'no_voice' && result !== 'no_audio') return;
      showDialog(t('listen.noVoiceTitle'), t('listen.noVoice'), [
        { text: t('common.close'), style: 'cancel' },
        {
          text: t('listen.openSettings'),
          onPress: () => void Linking.sendIntent('com.android.settings.TTS_SETTINGS').catch(() => Linking.openSettings()),
        },
      ]);
    });
  }, [id, text, t]);
}
