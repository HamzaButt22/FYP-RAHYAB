import type { GameTheme } from './types';

// Wood and brass.
export const algebraScaleTheme = {
  isDark: false,
  colors: {
    bg: '#F3E6CC', surface: '#FCF6EA', sunken: '#EBD9B6', border: '#C9A978',
    text: '#33200D', muted: '#6B4E2E',
    primary: '#7C4A1E', onPrimary: '#FFFFFF', primaryText: '#6E4019',
    secondary: '#0F766E', onSecondary: '#FFFFFF', secondaryText: '#0E6B64',
    accent: '#B8892E', onAccent: '#1F1408',
    success: '#166534', danger: '#A61B1B', focus: '#0F766E',
  },
  board: {
    wood: '#9A6332', woodDark: '#6B4220', brass: '#C9A227', brassDark: '#8A6D12',
    xBox: '#7C4A1E', xText: '#FFFFFF', unit: '#0F766E', unitText: '#FFFFFF', negUnit: '#FDE7E7', negText: '#A61B1B',
  },
} satisfies GameTheme;
