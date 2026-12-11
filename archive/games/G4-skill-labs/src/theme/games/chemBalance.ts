import type { GameTheme } from './types';

// Clean lab green with atom colours close to the usual chemistry model kit.
export const chemBalanceTheme = {
  isDark: false,
  colors: {
    bg: '#ECFDF5', surface: '#FFFFFF', sunken: '#D1FAE5', border: '#A7F3D0',
    text: '#064E3B', muted: '#2C6E58',
    primary: '#047857', onPrimary: '#FFFFFF', primaryText: '#04694C',
    secondary: '#1D4ED8', onSecondary: '#FFFFFF', secondaryText: '#1D4ED8',
    accent: '#7C3AED', onAccent: '#FFFFFF',
    success: '#166534', danger: '#B91C1C', focus: '#1D4ED8',
  },
  board: {
    tray: '#F0FDF9', trayEdge: '#A7F3D0', bond: '#64748B',
    H: '#F8FAFC', H_text: '#0F172A', O: '#DC2626', O_text: '#FFFFFF', C: '#1F2937', C_text: '#FFFFFF',
    N: '#2563EB', N_text: '#FFFFFF', Na: '#7C3AED', Na_text: '#FFFFFF', Cl: '#15803D', Cl_text: '#FFFFFF',
    Mg: '#CA8A04', Mg_text: '#1F1408', Fe: '#C2410C', Fe_text: '#FFFFFF', atomEdge: '#334155',
  },
} satisfies GameTheme;
