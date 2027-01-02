import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { SCRIPTS, fillNick } from '../../game/story/dialogue.ts';
import { SpeechBubble } from '../../ui/Game.tsx';
import { GameButton } from '../../ui/Button.tsx';
import { GText } from '../../ui/Text.tsx';
import { Appear } from '../../ui/Layout.tsx';
import { useGame } from '../../state/GameProvider.tsx';
import { space } from '../../ui/tokens.ts';
import { audio } from '../../services/audio.ts';

/** Story scene: short lines, tap to continue. Earlier lines stay visible like a chat. */
export function DialogueStep({ script, onDone }: { script: string; onDone: () => void }) {
  const { s, act, nick } = useGame();
  const lines = SCRIPTS[script] ?? [];
  const [n, setN] = useState(() => Math.min(Math.max(1, s.session?.stepState?.line ?? 1), Math.max(1, lines.length)));
  const last = n >= lines.length;
  const next = () => { audio.play('page', 0.5); if (last) { onDone(); return; } act((e) => e.showLine(n + 1)); setN(n + 1); };
  return (
    <View style={{ gap: space.md }}>
      <Pressable accessibilityRole="button" accessibilityLabel="Next line" onPress={next} style={{ gap: space.md }}>
        {lines.slice(Math.max(0, n - 3), n).map((l, i, arr) => (
          <Appear key={`${n}-${i}`} delay={i === arr.length - 1 ? 0 : 0} from={i === arr.length - 1 ? 14 : 0}>
            <View style={{ opacity: i === arr.length - 1 ? 1 : 0.55 }}>
              <SpeechBubble speaker={l.speaker} text={fillNick(l.text, nick)} mood={l.mood} compact={i !== arr.length - 1} auto={i === arr.length - 1} />
            </View>
          </Appear>
        ))}
      </Pressable>
      <GText variant="label" center soft>{`${n} / ${lines.length}`}</GText>
      <View style={{ flexDirection: 'row', gap: space.sm }}>
        {!last ? <GameButton style={{ flex: 1 }} variant="quiet" size="sm" label="Skip story" onPress={() => { onDone(); }} sound={null} /> : null}
        <GameButton style={{ flex: 2 }} label={last ? 'Continue' : 'Next'} icon="arrow" onPress={next} sound={null} testID="dialogue-next" />
      </View>
    </View>
  );
}
