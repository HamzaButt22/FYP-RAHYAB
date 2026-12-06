import { createContext, useContext, useState, type ReactNode } from 'react';
import { useColorScheme } from 'react-native';

import { colors, type ColorScheme, type ThemeColors } from './tokens';

interface ThemeValue {
  scheme: ColorScheme;
  colors: ThemeColors;
  setScheme: (next: ColorScheme) => void;
}

const ThemeContext = createContext<ThemeValue | null>(null);

export function ThemeProvider({ children }: { children: ReactNode }) {
  const system = useColorScheme();
  const [override, setOverride] = useState<ColorScheme | null>(null);
  const scheme: ColorScheme = override ?? (system === 'dark' ? 'dark' : 'light');

  return (
    <ThemeContext.Provider value={{ scheme, colors: colors[scheme], setScheme: setOverride }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme(): ThemeValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme must be used inside ThemeProvider');
  return ctx;
}
