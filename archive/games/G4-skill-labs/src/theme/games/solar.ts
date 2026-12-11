import type { GameTheme } from './types';

// Blueprint navy with electric amber.
export const solarTheme = {
  isDark: true,
  colors: {
    bg: '#0B1324', surface: '#142038', sunken: '#1C2D4D', border: '#2B416D',
    text: '#F1F5F9', muted: '#A5B4CB',
    primary: '#F59E0B', onPrimary: '#0B1324', primaryText: '#FBBF24',
    secondary: '#38BDF8', onSecondary: '#0B1324', secondaryText: '#7DD3FC',
    accent: '#FBBF24', onAccent: '#0B1324',
    success: '#34D399', danger: '#F87171', focus: '#7DD3FC',
  },
  board: {
    paper: '#0E1A33', gridLine: '#1E3358', wireOff: '#3B5683', wireOn: '#FBBF24',
    bus: '#7DD3FC', source: '#38BDF8', load: '#142038', loadOn: '#F59E0B',
    gaugeSafe: '#34D399', gaugeWarn: '#FBBF24', gaugeDanger: '#F87171', needle: '#F1F5F9', label: '#F1F5F9',
  },
} satisfies GameTheme;
