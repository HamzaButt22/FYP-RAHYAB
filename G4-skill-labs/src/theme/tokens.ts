// Rahyaab design tokens copied from design/tokens/theme.ts (no hard-coded hex values in UI).

export type ColorScheme = 'light' | 'dark' | 'contrast';

export const colors = {
  light: {
    bg: '#F6EFE3',
    surface: '#FFFFFF',
    sunken: '#EDE3D3',
    border: '#DDD0BC',
    text: '#1F2326',
    muted: '#5A5650',
    primary: '#B54A2F',
    onPrimary: '#FFFFFF',
    primaryText: '#A2401F',
    secondary: '#1F7A7A',
    onSecondary: '#FFFFFF',
    secondaryText: '#17696A',
    accent: '#F2B33D',
    onAccent: '#1F2326',
    success: '#2E7A52',
    danger: '#B42318',
    focus: '#1F7A7A',
  },
  dark: {
    bg: '#121B1B',
    surface: '#1B2626',
    sunken: '#233131',
    border: '#2F3E3E',
    text: '#F3ECE1',
    muted: '#A9B3AE',
    primary: '#E07A5C',
    onPrimary: '#121B1B',
    primaryText: '#F0957A',
    secondary: '#4FB3AE',
    onSecondary: '#121B1B',
    secondaryText: '#6FCBC5',
    accent: '#F2B33D',
    onAccent: '#121B1B',
    success: '#6FCF97',
    danger: '#FF8A80',
    focus: '#6FCBC5',
  },
  contrast: {
    bg: '#FFFFFF',
    surface: '#FFFFFF',
    sunken: '#F0F0F0',
    border: '#4D4D4D',
    text: '#000000',
    muted: '#2B2B2B',
    primary: '#8A2A12',
    onPrimary: '#FFFFFF',
    primaryText: '#7A2410',
    secondary: '#0A4D4D',
    onSecondary: '#FFFFFF',
    secondaryText: '#0A4D4D',
    accent: '#F2B33D',
    onAccent: '#000000',
    success: '#145232',
    danger: '#8A1A10',
    focus: '#0A4D4D',
  },
} as const;

export type ThemeColors = { [K in keyof (typeof colors)['light']]: string };

export const space = { 1: 4, 2: 8, 3: 12, 4: 16, 5: 24, 6: 32 } as const;
export const radius = { sm: 10, md: 14, lg: 20, xl: 28, pill: 999 } as const;
export const touchMin = 48;
