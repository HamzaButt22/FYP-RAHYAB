import type { GameTheme } from './types';

// Terminal slate with mint.
export const bugHunterTheme = {
  isDark: true,
  colors: {
    bg: '#0D1117', surface: '#161B22', sunken: '#21262D', border: '#30363D',
    text: '#E6EDF3', muted: '#9DA7B3',
    primary: '#34D399', onPrimary: '#042F2E', primaryText: '#6EE7B7',
    secondary: '#60A5FA', onSecondary: '#0B1324', secondaryText: '#93C5FD',
    accent: '#F59E0B', onAccent: '#0D1117',
    success: '#3FB950', danger: '#FF7B72', focus: '#6EE7B7',
  },
  board: {
    screen: '#0A0F14', scanline: '#13201B', prompt: '#6EE7B7',
    gateMain: '#34D399', gateOffice: '#60A5FA', gateBlocked: '#FF7B72', gateText: '#0A0F14',
    student: '#FCD34D', teacher: '#C4B5FD', guest: '#F9A8D4', parent: '#93C5FD', badgeText: '#0A0F14',
  },
} satisfies GameTheme;
