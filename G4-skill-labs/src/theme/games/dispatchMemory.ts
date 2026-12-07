import type { GameTheme } from './types';

// Railway station board: charcoal with amber LEDs.
export const dispatchMemoryTheme = {
  isDark: true,
  colors: {
    bg: '#111827', surface: '#1F2937', sunken: '#293548', border: '#3B4961',
    text: '#F9FAFB', muted: '#AEB6C2',
    primary: '#F59E0B', onPrimary: '#111827', primaryText: '#FCD34D',
    secondary: '#2DD4BF', onSecondary: '#111827', secondaryText: '#5EEAD4',
    accent: '#FBBF24', onAccent: '#111827',
    success: '#34D399', danger: '#FB7185', focus: '#FCD34D',
  },
  board: {
    panel: '#0B0F17', frame: '#3B4961', led: '#FCD34D', ledOff: '#2A2416', rail: '#6B7280', sleeper: '#3B4961',
    lamp: '#2DD4BF',
  },
} satisfies GameTheme;
