import type { GameTheme } from './types';

// Drafting paper: indigo ink with orange.
export const spatialNetTheme = {
  isDark: false,
  colors: {
    bg: '#EEF2FF', surface: '#FFFFFF', sunken: '#E0E7FF', border: '#C7D2FE',
    text: '#1E1B4B', muted: '#4F4685',
    primary: '#4338CA', onPrimary: '#FFFFFF', primaryText: '#3730A3',
    secondary: '#C2410C', onSecondary: '#FFFFFF', secondaryText: '#B13C0B',
    accent: '#F59E0B', onAccent: '#1E1B4B',
    success: '#065F46', danger: '#C81E1E', focus: '#4338CA',
  },
  board: {
    cubeTop: '#A5B4FC', cubeLeft: '#6366F1', cubeRight: '#4338CA', edge: '#1E1B4B',
    cell: '#4338CA', cellOff: '#E0E7FF', cellEdge: '#C7D2FE', mirror: '#C2410C', paper: '#F8FAFF',
  },
} satisfies GameTheme;
