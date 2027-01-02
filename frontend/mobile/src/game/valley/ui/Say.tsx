/** RahYaab: the app's read-aloud (FR-96, FR-97) as a round button in the valley's colours. */
import { useId } from 'react';
import { ListenButton } from '@/components/ListenButton';
import { colors } from './theme';

export function Say({ text, size = 44, auto = true }: { text: string; size?: number; auto?: boolean }) {
  const id = useId();
  return <ListenButton id={`valley:${id}`} text={text} auto={auto} size={size} look={{ bg: colors.primarySoft, fg: colors.ink, activeBg: colors.primary, activeFg: '#FFFFFF' }} />;
}
