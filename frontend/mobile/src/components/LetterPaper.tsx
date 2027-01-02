// The letter from future you (S-21, FR-94) as a sheet of paper. The first line and the sign-off are always
// readable; the rest is smudged word by word, and only `share` of its words can be read (journal.ts
// revealWords: a fixed order, so the ink settles and never jumps about). A smudged word is drawn as a rounded
// ink blot of about the same width; its letters are never put on screen or read aloud, so it cannot leak.
//
// The wording comes from the letter's current top three interest types: the first two each get a line,
// the third a P.S. Read-aloud (FR-96) reads only the readable words, with a pause where the ink is smudged.

import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { revealWords, type LetterWord } from '@/diary/journal';
import type { RiasecCode } from '@/game/picks';
import { useTheme } from '@/theme/ThemeProvider';
import { radius, space } from '@/theme/tokens';
import { AppText } from './AppText';
import { ListenButton } from './ListenButton';

/** A space as wide as a digit: a blot of these is about as wide as the hidden word. */
const FIGURE_SPACE = '\u2007';

type Translate =(key: string, options?: Record<string, unknown>) => string;

interface Props {
  share: number;
  top: readonly RiasecCode[];
}

/** The smudgeable lines, in order. */
export function letterLines(top: readonly RiasecCode[], tx: Translate): string[] {
  const lines = [tx('letter.intro')];
  if (top.length === 0) lines.push(tx('letter.unknown'));
  for (const type of top.slice(0, 2)) lines.push(tx(`letter.line.${type}`));
  lines.push(tx('letter.remember'));
  if (top[2]) lines.push(tx('letter.ps', { type: tx(`results.type.${top[2]}`) }));
  return lines;
}

/** What read-aloud and screen readers get: readable words, and "…" once for each run of smudged words. */
export function spokenLine(words: readonly LetterWord[], smudged: string): string {
  const out: string[] = [];
  for (const w of words) {
    if (w.readable) out.push(w.text);
    else if (out[out.length - 1] !== smudged) out.push(smudged);
  }
  return out.join(' ');
}

export function LetterPaper({ share, top }: Props) {
  const { t } = useTranslation();
  const tx = t as unknown as Translate;
  const { colors } = useTheme();

  const lines = revealWords(letterLines(top, tx), share);
  const smudged = `(${t('letter.smudged')})`;
  const spoken = [t('letter.opening'), ...lines.map((l) => spokenLine(l, '…')), t('letter.signoff')].join('\n');

  return (
    <View style={[styles.paper, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      <View style={styles.top}>
        <AppText variant="bodyL" style={styles.grow}>
          {t('letter.opening')}
        </AppText>
        <ListenButton auto id="letter" text={spoken} />
      </View>
      {lines.map((words, i) =>
        words.every((w) => w.readable) ? (
          // A line with no smudge is ordinary text, so it wraps and spaces like the rest of the letter.
          <AppText key={i} variant="bodyL">
            {words.map((w) => w.text).join(' ')}
          </AppText>
        ) : (
          <View
            key={i}
            style={styles.line}
            accessible
            accessibilityLabel={spokenLine(words, smudged)}
          >
            {words.map((w, j) =>
              w.readable ? (
                <AppText key={j} variant="bodyL">
                  {w.text}
                </AppText>
              ) : (
                <View key={j} style={[styles.blot, { backgroundColor: colors.sunken }]}>
                  <AppText variant="bodyL" style={styles.hidden}>
                    {FIGURE_SPACE.repeat(Math.max(2, w.text.length))}
                  </AppText>
                </View>
              ),
            )}
          </View>
        ),
      )}
      <AppText variant="bodyL" align="right" style={styles.signoff}>
        {t('letter.signoff')}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  paper: { borderWidth: 1, borderRadius: radius.xl, padding: space[5], gap: space[3] },
  top: { flexDirection: 'row', alignItems: 'flex-start', gap: space[2] },
  grow: { flex: 1 },
  // About one space between words, and a little room between rows so the blots do not touch.
  line: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 5, rowGap: space[1] },
  blot: { borderRadius: radius.pill, opacity: 0.9 },
  hidden: { color: 'transparent' },
  signoff: { fontStyle: 'italic' },
});
