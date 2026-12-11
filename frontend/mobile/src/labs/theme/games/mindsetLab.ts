import type { GameTheme } from './types';

// Night climb: indigo sky with a yellow summit flag.
export const mindsetLabTheme = {
  isDark: true,
  colors: {
    bg: '#1A163D', surface: '#262159', sunken: '#342D75', border: '#4D449C',
    text: '#F8FAFC', muted: '#C7D2FE',
    primary: '#FACC15', onPrimary: '#1A163D', primaryText: '#FDE68A',
    secondary: '#34D399', onSecondary: '#064E3B', secondaryText: '#6EE7B7',
    accent: '#F472B6', onAccent: '#1A163D',
    success: '#4ADE80', danger: '#FDA4AF', focus: '#FDE68A',
  },
  board: {
    sky: '#1A163D', star: '#FDE68A', hill: '#342D75', hillEdge: '#4D449C', path: '#C7D2FE', flag: '#FACC15',
    climber: '#F472B6', done: '#34D399',
  },
} satisfies GameTheme;
