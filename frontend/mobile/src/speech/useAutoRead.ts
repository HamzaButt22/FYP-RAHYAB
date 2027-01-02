// Auto-read (FR-97): a text reads itself once when its screen opens and again when it changes, if the student turned
// that on under You. Never while TalkBack runs (settings.ts). Leaving the text stops it.

import { useIsFocused } from 'expo-router';
import { useEffect, useRef } from 'react';

import { useSettings } from '@/settings/SettingsProvider';
import { autoRead, leaveReading } from './reader';

export function useAutoRead(id: string, text: string, on = true): void {
  const { effective } = useSettings();
  const focused = useIsFocused();
  const going = on && effective.autoRead && focused && text.trim().length > 0;
  const last = useRef<string | null>(null);
  useEffect(() => {
    if (!effective.autoRead) last.current = null; // turned on again: read again
  }, [effective.autoRead]);
  useEffect(() => {
    if (!going || last.current === text) return;
    last.current = text;
    autoRead(id, text);
  }, [going, id, text]);
  useEffect(() => {
    if (!focused) leaveReading(id);
  }, [focused, id]);
  useEffect(() => () => leaveReading(id), [id]);
}
