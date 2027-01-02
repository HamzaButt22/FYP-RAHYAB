import { Text, View } from 'react-native';
import type { LevelDef } from '../core/journey';
import { HostButtons } from '../game/Hud';
import { Button, Card, Guide, LevelHeader, Screen } from '../ui/components';
import { CheckIcon } from '../ui/icons';
import { space, type } from '../ui/theme';

const RULES: Record<LevelDef['kind'], string[]> = {
  context: ['Nothing here is scored.', 'Tap places to look around.'],
  interest: ['There are no right or wrong choices.', 'Pick what you would most like to do.', 'You can leave any activity at any time.', 'No timers.'],
  ability: ['Start with one practice puzzle.', 'You can use one hint per puzzle, or skip.', 'No timers — take your time.', 'Do your best. This is not an exam.'],
};

const GUIDE: Record<LevelDef['kind'], string> = {
  context: 'Let me show you around before we begin.',
  interest: 'Here you choose what you like to do. There is nothing to win or lose.',
  ability: 'Time for some puzzles. Take your time. It is fine if one feels hard.',
};

export function LevelIntro({ level, resuming, onStart, onBack }: { level: LevelDef; resuming: boolean; onStart: () => void; onBack: () => void }) {
  return (
    <Screen footer={<Button label={resuming ? 'Continue where I left off' : 'Let’s go'} onPress={onStart} testID="intro-start" />}>
      <HostButtons />
      <LevelHeader title={`Stop ${level.index}: ${level.title}`} progressText={`About ${level.minutes} minutes`} onBack={onBack} />
      <Guide>{`${GUIDE[level.kind]} ${level.tagline}`}</Guide>
      <Card style={{ gap: space.sm }}>
        {RULES[level.kind].map((r) => (
          <View key={r} style={{ flexDirection: 'row', gap: space.sm, alignItems: 'center' }}>
            <CheckIcon size={18} />
            <Text style={[type.body, { flex: 1 }]}>{r}</Text>
          </View>
        ))}
      </Card>
    </Screen>
  );
}
