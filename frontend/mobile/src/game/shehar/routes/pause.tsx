import { Pressable, View } from 'react-native';
import { useRouter } from '../nav.tsx';
import { GText } from '../ui/Text.tsx';
import { GameButton } from '../ui/Button.tsx';
import { SpeakButton } from '../ui/Speak.tsx';
import { Appear } from '../ui/Layout.tsx';
import { useTheme } from '../state/GameProvider.tsx';
import { elevation, radius, space } from '../ui/tokens.ts';
import { speech } from '../services/feedback.ts';

/** Pause menu (modal). Progress is already saved, so leaving is always safe. */
export default function Pause() {
  const router = useRouter();
  const { c } = useTheme();
  const close = () => { speech.stop(); router.back(); };
  return (
    <View style={{ flex: 1, backgroundColor: c.overlay, justifyContent: 'center', padding: space.lg }}>
      <Pressable accessibilityLabel="Close pause menu" style={{ position: 'absolute', inset: 0 }} onPress={close} />
      <Appear>
        <View style={[{ backgroundColor: c.surface, borderRadius: radius.xl, padding: space.xl, gap: space.md, borderWidth: 2, borderColor: c.border }, elevation(3)]}>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <GText variant="title" style={{ flex: 1 }} accessibilityRole="header">Paused</GText>
            <SpeakButton text="Paused. Your progress is saved. You can resume, or save and exit." />
          </View>
          <GText soft>Your progress is saved. Take a break whenever you like.</GText>
          <GameButton label="Resume" icon="play" onPress={close} testID="resume" />
          {/* Rahyaab: accessibility and settings are the app's (You tab); leaving keeps the place. */}
          <GameButton label="Save and exit" icon="home" variant="ghost" onPress={() => router.replace('/exit')} testID="save-exit" />
        </View>
      </Appear>
    </View>
  );
}
