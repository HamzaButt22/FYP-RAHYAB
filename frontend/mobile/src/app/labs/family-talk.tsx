import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Ellipse, G, Path, Rect, Text as SvgText } from 'react-native-svg';

import {
  ActionButton,
  Board,
  BodyText,
  Card,
  FeedbackBanner,
  HeadingText,
  LabScreen,
  LevelPicker,
  MeterBar,
  Tap,
  WinBanner,
  useLabLevels,
} from '@/labs/components/LabUI';
import {
  FAMILY_TALK_SCENARIOS,
  type FamilyChoice,
  type Speaker,
  choiceTone,
  initialFamilyState,
  meterBand,
  stepFamilyTalk,
} from '@/labs/engine/lifeSkills';
import { t } from '@/labs/t';
import { familyTalkTheme } from '@/labs/theme/games/familyTalk';
import { radius, space, touchMin } from '@/labs/theme/tokens';

const B = familyTalkTheme.board;
type Mood = 'happy' | 'calm' | 'worried';

const LOOK: Record<Speaker, { skin: string; hair: string; cover?: string; mustache?: boolean }> = {
  Abbu: { skin: B.skinA, hair: B.hair, mustache: true },
  Ammi: { skin: B.skinC, hair: B.hair, cover: B.dupatta },
  Dadi: { skin: B.skinB, hair: B.grey, cover: B.cap },
  Bhai: { skin: B.skinA, hair: B.hair },
  Phuppo: { skin: B.skinC, hair: B.hair, cover: B.lamp },
};

/** Simple drawn face: head covering, hair, eyes and a mouth that follows the mood. */
function Face({ who, mood, x, y, r }: { who: Speaker; mood: Mood; x: number; y: number; r: number }) {
  const look = LOOK[who];
  const s = r / 40;
  const mouth = mood === 'happy' ? 'M -12 14 Q 0 26 12 14' : mood === 'calm' ? 'M -11 17 L 11 17' : 'M -12 21 Q 0 11 12 21';
  return (
    <G transform={`translate(${x}, ${y}) scale(${s})`}>
      {look.cover ? <Path d="M -50 55 Q -54 -52 0 -54 Q 54 -52 50 55 Z" fill={look.cover} /> : null}
      <Circle cx={0} cy={0} r={40} fill={look.skin} />
      {look.cover ? (
        <Path d="M -42 -6 Q -40 -48 0 -48 Q 40 -48 42 -6 Q 30 -30 0 -30 Q -30 -30 -42 -6 Z" fill={look.cover} />
      ) : (
        <Path d="M -40 -8 Q -38 -46 0 -46 Q 38 -46 40 -8 Q 30 -26 0 -26 Q -30 -26 -40 -8 Z" fill={look.hair} />
      )}
      <Ellipse cx={-14} cy={-2} rx={4} ry={mood === 'worried' ? 3 : 5} fill={B.eye} />
      <Ellipse cx={14} cy={-2} rx={4} ry={mood === 'worried' ? 3 : 5} fill={B.eye} />
      {mood === 'worried' ? (
        <>
          <Path d="M -22 -14 L -8 -10" stroke={B.eye} strokeWidth={3} />
          <Path d="M 22 -14 L 8 -10" stroke={B.eye} strokeWidth={3} />
        </>
      ) : null}
      {look.mustache ? <Path d="M -14 10 Q 0 4 14 10 Q 0 14 -14 10 Z" fill={look.hair} /> : null}
      <Path d={mouth} stroke={B.mouth} strokeWidth={3.5} fill="none" strokeLinecap="round" />
    </G>
  );
}

/** Evening dinner table, lamp glowing, the person speaking in the middle. */
function TableScene({ who, mood }: { who: Speaker; mood: Mood }) {
  const W = 340;
  return (
    <Svg width="100%" height={200} viewBox={`0 0 ${W} 200`}>
      <Rect x={0} y={0} width={W} height={200} fill={B.wall} />
      <Circle cx={280} cy={40} r={60} fill={B.glow} />
      <Path d="M 262 20 L 298 20 L 290 46 L 270 46 Z" fill={B.lamp} />
      <Face who={who} mood={mood} x={W / 2} y={92} r={44} />
      <Rect x={20} y={148} width={W - 40} height={18} rx={6} fill={B.table} />
      <Rect x={40} y={166} width={14} height={34} fill={B.tableEdge} />
      <Rect x={W - 54} y={166} width={14} height={34} fill={B.tableEdge} />
      <Rect x={70} y={134} width={16} height={14} rx={3} fill={B.cup} />
      <Rect x={250} y={134} width={16} height={14} rx={3} fill={B.cup} />
      <SvgText x={W / 2} y={190} fontSize={14} fontWeight="bold" fill={B.lamp} textAnchor="middle">
        {who}
      </SvgText>
    </Svg>
  );
}

export default function FamilyTalkScreen() {
  const { colors } = familyTalkTheme; // the screen sits outside its own GameThemeScope
  const levels = useLabLevels('familyTalk', FAMILY_TALK_SCENARIOS.length);
  const scenario = FAMILY_TALK_SCENARIOS[levels.index];
  const [state, setState] = useState(initialFamilyState);
  const scene = scenario.scenes[Math.min(state.turn, scenario.scenes.length - 1)];
  const shown = state.outcome === 'ongoing' ? scene.speaker : scenario.scenes[state.turn - 1].speaker;
  const mood: Mood = state.trust >= 65 ? 'happy' : state.trust >= 40 ? 'calm' : 'worried';

  const pick = (i: number) => {
    levels.setIndex(i);
    setState(initialFamilyState());
  };

  const onChoose = (choice: FamilyChoice) => {
    const next = stepFamilyTalk(state, choice, scenario.scenes.length);
    setState(next);
    if (next.outcome === 'strong') levels.win({ readiness: 4 }, 'town_council');
  };

  return (
    <LabScreen labId="familyTalk" title={t('familyTalk.title')} badge={t('familyTalk.badge')}>
      <LevelPicker levels={levels} onPick={pick} titles={FAMILY_TALK_SCENARIOS.map((s) => s.title)} />

      <Card>
        <HeadingText>{scenario.title}</HeadingText>
        <BodyText muted>{scenario.setup}</BodyText>
        <MeterBar label={t('familyTalk.trust')} value={state.trust} tone="secondary" valueText={t(`familyTalk.bands.${meterBand(state.trust)}`)} />
        <MeterBar label={t('familyTalk.clarity')} value={state.clarity} tone="primary" valueText={t(`familyTalk.bands.${meterBand(state.clarity)}`)} />
      </Card>

      <Board label={t('familyTalk.boardA11y', { who: shown, mood: t(`familyTalk.moods.${mood}`) })}>
        <TableScene who={shown} mood={mood} />
      </Board>

      {state.lastReply ? (
        <Card tone="sunken">
          <BodyText>{state.lastReply}</BodyText>
        </Card>
      ) : null}

      {state.outcome === 'ongoing' ? (
        <Card>
          <Text style={[styles.speaker, { color: colors.primaryText }]}>
            {t('familyTalk.turn', { n: state.turn + 1, total: scenario.scenes.length })} • {scene.speaker}
          </Text>
          <HeadingText>{scene.line}</HeadingText>
          <View style={styles.choices}>
            {scene.choices.map((ch) => (
              <Tap
                key={ch.id}
                accessibilityRole="button"
                accessibilityLabel={ch.text}
                onPress={() => onChoose(ch)}
                style={({ pressed }) => [
                  styles.choiceCard,
                  { backgroundColor: pressed ? colors.sunken : colors.surface, borderColor: colors.secondary },
                ]}
              >
                <BodyText>{ch.text}</BodyText>
              </Tap>
            ))}
          </View>
        </Card>
      ) : (
        <Card tone="accent">
          <HeadingText>{t('familyTalk.takeaway')}</HeadingText>
          {scenario.takeaway.map((line) => (
            <BodyText key={line}>• {line}</BodyText>
          ))}
          <Text style={[styles.speaker, { color: colors.primaryText, marginTop: space[2] }]}>{t('familyTalk.yourAnswers')}</Text>
          {state.picks.map((p, i) => {
            const tone = choiceTone(p);
            return (
              <View key={i} style={styles.pickRow}>
                <Text style={[styles.toneTag, { color: tone === 'helped' ? colors.success : tone === 'hurt' ? colors.danger : colors.muted }]}>
                  {t(`familyTalk.tone.${tone}`)}
                </Text>
                <BodyText style={{ flex: 1 }}>{p.text}</BodyText>
              </View>
            );
          })}
        </Card>
      )}

      {state.outcome === 'strong' ? (
        <WinBanner message={t('familyTalk.win')} levels={levels} onNext={() => pick(levels.index + 1)} />
      ) : null}
      {state.outcome === 'stalled' ? (
        <>
          <FeedbackBanner kind="danger" message={t('familyTalk.retry')} />
          <ActionButton label={t('app.tryAgain')} kind="outline" onPress={() => setState(initialFamilyState())} />
        </>
      ) : null}
    </LabScreen>
  );
}

const styles = StyleSheet.create({
  speaker: { fontSize: 13, fontWeight: '800', textTransform: 'uppercase' },
  choices: { gap: space[2], marginTop: space[2] },
  choiceCard: { minHeight: touchMin, padding: space[3], borderRadius: radius.md, borderWidth: 1 },
  pickRow: { flexDirection: 'row', gap: space[2], alignItems: 'flex-start' },
  toneTag: { fontSize: 12, fontWeight: '800', width: 64, paddingTop: 3 },
});
