import type { GameTheme } from './types';

// Warm evening: lamp light on a dusky room.
export const familyTalkTheme = {
  isDark: true,
  colors: {
    bg: '#24161B', surface: '#352129', sunken: '#452C34', border: '#6B4249',
    text: '#FFF4E6', muted: '#E5C9B6',
    primary: '#F4A259', onPrimary: '#24161B', primaryText: '#F8BC7E',
    secondary: '#E8927C', onSecondary: '#24161B', secondaryText: '#F2B2A0',
    accent: '#F6C35B', onAccent: '#24161B',
    success: '#86EFAC', danger: '#FDA4AF', focus: '#F6C35B',
  },
  board: {
    wall: '#3A2229', lamp: '#F6C35B', glow: '#5A3A2A', table: '#7A4B2A', tableEdge: '#4A2C18',
    skinA: '#C68A5B', skinB: '#A86F45', skinC: '#D9A57A', hair: '#2B1A12', grey: '#B8B2AA',
    dupatta: '#B85C8A', cap: '#E8E2D5', eye: '#24161B', mouth: '#5A1E1E', cup: '#F3E6CC',
  },
} satisfies GameTheme;
