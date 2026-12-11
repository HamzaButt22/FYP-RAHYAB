import type { GameTheme } from './types';

// Night vault: deep violet with gold.
export const logicGridTheme = {
  isDark: true,
  colors: {
    bg: '#16141F', surface: '#211E2F', sunken: '#2C2840', border: '#433D5E',
    text: '#F5F3FF', muted: '#B9B3CF',
    primary: '#EAB308', onPrimary: '#16141F', primaryText: '#FDE047',
    secondary: '#A78BFA', onSecondary: '#16141F', secondaryText: '#C4B5FD',
    accent: '#FDE047', onAccent: '#16141F',
    success: '#4ADE80', danger: '#FB7185', focus: '#FDE047',
  },
  board: {
    door: '#2C2840', doorEdge: '#EAB308', bolt: '#433D5E', boltOpen: '#4ADE80', boltShut: '#FB7185',
    dial: '#16141F', dialMark: '#FDE047',
  },
} satisfies GameTheme;
