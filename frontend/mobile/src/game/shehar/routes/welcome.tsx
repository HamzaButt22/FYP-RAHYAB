import { View } from 'react-native';
import { useRouter } from '../nav.tsx';
import { Emblem } from '../art/Logo.tsx';
import { Screen, Appear, Panel } from '../ui/Layout.tsx';
import { GText } from '../ui/Text.tsx';
import { GameButton } from '../ui/Button.tsx';
import { HostRow } from '../ui/HostRow.tsx';
import { Icon } from '../ui/Icon.tsx';
import { SpeakButton } from '../ui/Speak.tsx';
import { useTheme } from '../state/GameProvider.tsx';
import { space } from '../ui/tokens.ts';

const TEXT = 'Welcome to Naya Shehar! A flood broke this small town. Help people build it again. Choose the jobs you like, solve puzzles and get ready for a big mela. Your place is saved by itself.';

export default function Welcome() {
  const router = useRouter();
  const { c } = useTheme();
  return (
    <Screen footer={<GameButton label="Begin the story" icon="play" size="lg" onPress={() => router.push('/intro')} testID="welcome-start" />}>
      <HostRow>
        <SpeakButton text={TEXT} auto />
      </HostRow>
      <Appear style={{ alignItems: 'center', gap: space.sm }}>
        <Emblem size={170} />
        <GText variant="hero" center>Naya Shehar</GText>
        <GText variant="sub" center soft>Build your town. Shape your future.</GText>
      </Appear>
      <Appear delay={200}>
        <Panel>
          {[
            ['home', 'Help build the town again after a flood.'],
            ['hands', 'Choose the jobs you like.'],
            ['sparkle', 'Solve puzzles. There is no clock.'],
            ['calendar', 'Play 4 weeks. Each week is a new season.'],
            ['check', 'Your place is saved by itself.'],
          ].map(([i, t]) => (
            <View key={t} style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: 4 }}>
              <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: c.bgAlt, alignItems: 'center', justifyContent: 'center' }}><Icon name={i as 'home'} color={c.primaryDeep} /></View>
              <GText style={{ flex: 1 }}>{t}</GText>
            </View>
          ))}
        </Panel>
      </Appear>
    </Screen>
  );
}
