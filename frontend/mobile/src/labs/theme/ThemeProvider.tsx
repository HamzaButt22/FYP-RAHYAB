// The labs' own colour context. Its mode follows the app's (light, dark or high contrast, FR-97).
import { createContext, useContext, type ReactNode } from 'react';

import { useTheme as useAppTheme } from '@/theme/ThemeProvider';

import type { GameTheme } from './games/types';
import { colors, type ColorScheme, type ThemeColors } from './tokens';

interface ThemeValue {
  scheme: ColorScheme;
  colors: ThemeColors;
}

const ThemeContext = createContext<ThemeValue | null>(null);

export function ThemeProvider({ children }: { children: ReactNode }) {
  const scheme: ColorScheme = useAppTheme().scheme;
  return (
    <ThemeContext.Provider value={{ scheme, colors: colors[scheme] }}>
      {children}
    </ThemeContext.Provider>
  );
}

/** Gives everything inside one game's own colours; the app theme switch does not change a game's look. */
export function GameThemeScope({ theme, children }: { theme: GameTheme; children: ReactNode }) {
  return (
    <ThemeContext.Provider value={{ scheme: theme.isDark ? 'dark' : 'light', colors: theme.colors }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme(): ThemeValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme must be used inside ThemeProvider');
  return ctx;
}
