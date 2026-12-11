import type { GameTheme } from './types';

// Clinical sky blue and white.
export const triageTheme = {
  isDark: false,
  colors: {
    bg: '#ECF6FF', surface: '#FFFFFF', sunken: '#DCEEFF', border: '#B9DCFA',
    text: '#0F2942', muted: '#3F5F7A',
    primary: '#0369A1', onPrimary: '#FFFFFF', primaryText: '#035A8A',
    secondary: '#0F766E', onSecondary: '#FFFFFF', secondaryText: '#0F6B64',
    accent: '#F59E0B', onAccent: '#0F2942',
    success: '#166534', danger: '#B91C1C', focus: '#0369A1',
  },
  board: {
    monitor: '#0F2942', monitorEdge: '#B9DCFA', ecg: '#4ADE80', screenText: '#E0F2FE',
    warn: '#FCA5A5', ok: '#86EFAC', cross: '#C81E1E', bed: '#DCEEFF',
  },
} satisfies GameTheme;
