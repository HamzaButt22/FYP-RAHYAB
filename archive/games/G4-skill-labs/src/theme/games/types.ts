import type { ThemeColors } from '../tokens';

/** One game's look: UI colours (same keys as the app theme) plus the colours its SVG board draws with. */
export interface GameTheme<B extends Record<string, string> = Record<string, string>> {
  isDark: boolean;
  colors: ThemeColors;
  board: B;
}
