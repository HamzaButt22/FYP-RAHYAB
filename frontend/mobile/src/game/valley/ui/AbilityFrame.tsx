/**
 * Shared game shell for the four puzzle levels: themed scene, HUD, one optional hint, skip, a themed
 * "try it" button and kind feedback. Feedback never says "wrong" or "fail"; skipping is a normal option.
 */
import React from 'react';
import { Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { AbilityState } from '../core/levels/abilityLevel';
import { Hud } from '../game/Hud';
import { Banner, Button, Card, Pill, Sheet } from './components';
import { MoreScroll } from './MoreScroll';
import { Say } from './Say';
import { BulbIcon, UstadMehr } from './icons';
import { colors, space, type, useContentWidth, useLandscape } from './theme';

export function AbilityFrame({ title, state, scoredCount, practice, hint, intro, canSubmit, onSubmit, onHint, onSkip, onNext, onRetry, onBack, explanation, children, scene = colors.parchment, submitLabel = 'Check answer', waitLabel = 'Choose your answer first', coins, solvedArt }: {
  title: string; state: AbilityState; scoredCount: number; practice: boolean; hint: string; intro?: string; canSubmit: boolean;
  onSubmit: () => void; onHint: () => void; onSkip: () => void; onNext: () => void; onRetry: () => void; onBack: () => void;
  explanation: string; children: React.ReactNode; scene?: string; submitLabel?: string; /** what the big button says while it cannot be used: what is missing */ waitLabel?: string; coins?: number; solvedArt?: React.ReactNode;
}) {
  const insets = useSafeAreaInsets();
  const maxWidth = useContentWidth();
  const landscape = useLandscape();
  const label = practice ? 'Practice puzzle (not counted)' : `Puzzle ${state.index} of ${scoredCount} · ${state.index === scoredCount ? 'last one' : `${scoredCount - state.index} more after this`}`;
  const fb = state.phase === 'feedback';
  const isLast = state.index === scoredCount;

  let fbTitle = 'Answer saved';
  let fbText = explanation;
  if (state.lastSkipped) { fbTitle = 'Skipped — no problem'; fbText = `Here is how it works: ${explanation}`; }
  else if (state.lastCorrect) fbTitle = practice ? 'That’s it!' : 'Solved!';
  else if (practice) { fbTitle = 'Not quite — have another go'; fbText = 'Practice puzzles can be tried again. Use the hint if you like.'; }
  else { fbTitle = 'Not this one'; fbText = `Here is how it works: ${explanation}`; }

  const hintText = <Banner tone="info" text={`Hint: ${hint}`} />;

  return (
    <View style={{ flex: 1, backgroundColor: scene, paddingTop: insets.top }}>
      <Hud title={title} sub={label} coins={coins} onBack={onBack} backLabel="Back to the valley (progress saved)" right={practice ? <Pill text="PRACTICE" tone="accent" /> : undefined} />
      <MoreScroll contentContainerStyle={{ padding: landscape ? space.md : space.lg, gap: space.md, alignItems: 'center' }}>
        <View style={{ width: '100%', maxWidth, gap: space.md }}>
          {intro && !(landscape && state.hints > 0) ? (
            // On every puzzle, not only the practice one: what to do is always in sight. It reads itself once.
            <Card style={[{ flexDirection: 'row', gap: space.md, alignItems: 'center' }, landscape && { paddingVertical: space.sm }]}><UstadMehr size={44} /><Text style={[type.body, { flex: 1 }]}>{intro}</Text><Say text={intro} auto={practice} /></Card>
          ) : null}
          {landscape && state.hints > 0 ? hintText : null}
          {children}
          {landscape ? null : state.hints > 0 ? hintText : (
            <Button label="Show a hint" variant="ghost" icon={<BulbIcon />} onPress={onHint} disabled={fb} testID="item-hint" />
          )}
        </View>
      </MoreScroll>
      <View style={{ flexDirection: 'row', gap: space.sm, padding: space.md, paddingBottom: Math.max(insets.bottom, space.md), backgroundColor: colors.parchment, borderTopWidth: 1, borderTopColor: colors.border }}>
        <Button label="Skip" variant="secondary" onPress={onSkip} disabled={fb} style={{ flex: 1 }} testID="item-skip" />
        {landscape ? <Button label="Show a hint" variant="secondary" icon={<BulbIcon />} onPress={onHint} disabled={fb || state.hints > 0} style={{ flex: 1 }} testID="item-hint" /> : null}
        <Button label={canSubmit || fb ? submitLabel : waitLabel} variant="accent" onPress={onSubmit} disabled={!canSubmit || fb} style={{ flex: 2 }} testID="item-submit" />
      </View>
      <Sheet visible={fb} title={fbTitle} actions={
        practice && !state.lastCorrect && !state.lastSkipped
          ? <Button label="Try again" onPress={onRetry} testID="item-retry" />
          : <Button label={isLast ? 'Finish' : practice ? 'Start the real puzzles' : 'Next puzzle'} onPress={onNext} testID="item-next" />
      }>
        {state.lastCorrect && solvedArt ? <View style={{ alignItems: 'center', marginBottom: space.sm }}>{solvedArt}</View> : null}
        <View style={{ flexDirection: 'row', gap: space.md, alignItems: 'center' }}>
          <Text style={[type.body, { flex: 1 }]}>{fbText}</Text>
          <Say text={`${fbTitle}. ${fbText}`} />
        </View>
      </Sheet>
    </View>
  );
}
