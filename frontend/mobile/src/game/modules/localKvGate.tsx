// Shared by the two full-game modules: they keep their own place and answers in the app's encrypted local
// database, which opens asynchronously. This shows a spinner until it is ready, then renders the game.
import { useEffect, useState, type ReactNode } from 'react';
import { ActivityIndicator, View } from 'react-native';

import { getKv } from '@/sync/runtime';
import type { LocalKv } from '../localStore.ts';

export function WithLocalKv({ children, background }: { children: (kv: LocalKv) => ReactNode; background: string }) {
  const [kv, setKv] = useState<LocalKv | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let alive = true;
    getKv().then(
      (k) => alive && setKv(k),
      () => alive && setFailed(true),
    );
    return () => {
      alive = false;
    };
  }, []);
  if (kv) return <>{children(kv)}</>;
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: background }}>
      {failed ? null : <ActivityIndicator size="large" />}
    </View>
  );
}
