import { useId } from 'react';
import { ListenButton } from '@/components/ListenButton';
import { useTheme } from '../state/GameProvider.tsx';
import { MIN_TOUCH } from './tokens.ts';

/** Rahyaab: the app's own read-aloud (FR-96) in this game's colours, so the student's settings decide everything.
 * With `auto` the text reads itself when auto-read is on. */
export function SpeakButton({ text, size = MIN_TOUCH, tone = 'surface', auto = false }: { text: string; size?: number; tone?: 'surface' | 'clear'; auto?: boolean }) {
  const id = useId();
  const { c } = useTheme();
  return (
    <ListenButton id={`shehar:${id}`} text={text} auto={auto} size={size}
      look={{ bg: tone === 'clear' ? 'transparent' : c.surfaceRaised, fg: c.text, activeBg: c.secondary, activeFg: '#FFFFFF' }}
      style={tone === 'clear' ? undefined : { borderWidth: 2, borderColor: c.border }} />
  );
}
