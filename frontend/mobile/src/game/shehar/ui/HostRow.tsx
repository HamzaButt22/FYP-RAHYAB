// Rahyaab: the app's Home, How to play and Skip, for the screens before the week starts (no top bar there).
import { View } from 'react-native';
import { useRouter } from '../nav.tsx';
import { GameButton, IconButton } from './Button.tsx';
import { space } from './tokens.ts';

export function HostRow({ children }: { children?: React.ReactNode }) {
  const router = useRouter();
  const menu = router.appMenu;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
      <IconButton icon="home" label="Home. Your progress is saved." onPress={() => router.replace('/exit')} testID="home" />
      <View style={{ flex: 1 }} />
      {menu ? <GameButton size="sm" variant="ghost" label="How to play" onPress={menu.help} testID="how-to" /> : null}
      {menu ? <GameButton size="sm" variant="ghost" label="Skip game" onPress={menu.skip} testID="skip-game" /> : null}
      {children}
    </View>
  );
}
