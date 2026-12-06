// A game's banner picture (Home's Play card and the "This week" list): Valley Explorer and Naya Shehar are
// drawn (ValleyBanner, SheharBanner), Apna Mela uses its menu background, and the practice story shows Hudhud.
// It fills the box it is put in; the parent sets the size and hides it from screen readers (it is decoration).

import { Image, StyleSheet } from 'react-native';

import { useTheme } from '@/theme/ThemeProvider';
import { SheharBanner } from './SheharBanner';
import { ValleyBanner } from './ValleyBanner';

const MELA_BANNER = require('../../assets/mela/images/backgrounds/bg_menu_dusk.webp');
const HUDHUD = {
  light: require('../../assets/brand/hudhud-messenger.png'),
  dark: require('../../assets/brand/hudhud-messenger-dark.png'),
};

export type Game = 'valley' | 'mela' | 'shehar' | 'practice';
const GAMES: Record<string, Game> = { 'valley-explorer': 'valley', 'apna-mela': 'mela', 'naya-shehar': 'shehar' };
/** The game a week-plan module id plays; anything else (the ink story) is practice. */
export const gameOf = (module: string): Game => GAMES[module] ?? 'practice';

export function GameBanner({ game }: { game: Game }) {
  const { scheme } = useTheme();
  if (game === 'valley') return <ValleyBanner />;
  if (game === 'shehar') return <SheharBanner />;
  if (game === 'mela') return <Image source={MELA_BANNER} style={styles.fill} resizeMode="cover" />;
  return <Image source={scheme === 'dark' ? HUDHUD.dark : HUDHUD.light} style={styles.mascot} resizeMode="contain" />;
}

const styles = StyleSheet.create({
  fill: { ...StyleSheet.absoluteFill, width: '100%', height: '100%' },
  mascot: { width: '80%', height: '80%', maxWidth: 160, maxHeight: 116 },
});
