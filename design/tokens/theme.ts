// Rahyaab design tokens for React Native (Expo). Source of truth: design/tokens/tokens.json.
// Self-contained (no imports) so it can be copied to src/theme/ as is.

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
    logoTwig: '#8A5A3A',
    logoLeaf: '#3E8A5A',
    mascotBody: '#B54A2F',
    mascotInk: '#1F2326',
    mascotLight: '#F6EFE3',
    mascotOutline: '#F6EFE3',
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
    logoTwig: '#FBF3E6',
    logoLeaf: '#6FCF97',
    mascotBody: '#D9643F',
    mascotInk: '#1F2326',
    mascotLight: '#F6EFE3',
    mascotOutline: '#F3ECE1',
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
    logoTwig: '#8A5A3A',
    logoLeaf: '#3E8A5A',
    mascotBody: '#B54A2F',
    mascotInk: '#1F2326',
    mascotLight: '#F6EFE3',
    mascotOutline: '#F6EFE3',
  },
} as const;

export type ThemeColors = { [K in keyof (typeof colors)['light']]: string };

export const space = { 1: 4, 2: 8, 3: 12, 4: 16, 5: 24, 6: 32 } as const;
export const radius = { sm: 10, md: 14, lg: 20, xl: 28, pill: 999 } as const;
export const touchMin = 48;

// Font names as registered by @expo-google-fonts packages.
export const fontFamily = {
  display: 'BricolageGrotesque_800ExtraBold',
  sans: 'PlusJakartaSans_500Medium',
  sansSemibold: 'PlusJakartaSans_600SemiBold',
  sansBold: 'PlusJakartaSans_700Bold',
  reading: 'AtkinsonHyperlegible_400Regular',
} as const;

export const typography = {
  displayXl: { fontFamily: fontFamily.display, fontSize: 40, lineHeight: 44, letterSpacing: -0.8 },
  displayL: { fontFamily: fontFamily.display, fontSize: 32, lineHeight: 36, letterSpacing: -0.6 },
  heading: { fontFamily: fontFamily.display, fontSize: 24, lineHeight: 30, letterSpacing: -0.3 },
  title: { fontFamily: fontFamily.sansBold, fontSize: 18, lineHeight: 24 },
  bodyL: { fontFamily: fontFamily.sans, fontSize: 17, lineHeight: 26 },
  body: { fontFamily: fontFamily.sans, fontSize: 15, lineHeight: 22 },
  label: { fontFamily: fontFamily.sansBold, fontSize: 14, lineHeight: 20 },
  caption: { fontFamily: fontFamily.sansSemibold, fontSize: 12, lineHeight: 16, letterSpacing: 0.4 },
  readingBody: { fontFamily: fontFamily.reading, fontSize: 17, lineHeight: 26 },
} as const;

// Five mobile tiers (dp on Android, pt on iOS); phones and tablets only, no desktop. A device is a tablet only
// when its shortest side is 600 or more, so a phone turned sideways never gets the tablet layout.
//   compactPhone  360 x 800 baseline (and anything narrower)    one column, no horizontal scrolling
//   phone         390-411 (390 x 844 to 402 x 874)               one column
//   largePhone    412-599 (412 x 915 to 440 x 956)               one column, a little more gutter
//   compactTablet 600-819 (600 x 960 to 744 x 1133, foldables)   two columns, bottom tab bar
//   tablet        820 and up (820 x 1180 to 1024 x 1366)         sidebar navigation, two or three columns
// Plus phoneLandscape: a phone on its side (600 or wider, under 600 tall). Two columns, reading text capped at
// 600, and a slim bottom tab bar instead of the sidebar, because height is short.
export const breakpoints = { compactPhone: 0, phone: 390, largePhone: 412, compactTablet: 600, tablet: 820 } as const;
export type SizeClass = keyof typeof breakpoints | 'phoneLandscape';

export interface Layout {
  sizeClass: SizeClass;
  gutter: number;
  /** Widest the content of a list or dashboard screen gets (tabs, results). */
  contentMaxWidth: number;
  /** Widest a reading or form screen gets (consent, details, stream page): long lines are hard to read. */
  readingMaxWidth: number;
  /** Card columns for grids: 1 on phones, 2 on tablets, 3 on the widest tablets. */
  columns: number;
  /** Navigation in a sidebar on the left instead of a bottom tab bar. */
  sidebar: boolean;
  displayScale: number;
}

// Pass the window size (from useWindowDimensions) to get layout rules for that screen.
export function getLayout(width: number, height: number = width): Layout {
  if (Math.min(width, height) >= breakpoints.compactTablet) {
    if (width >= breakpoints.tablet)
      return { sizeClass: 'tablet', gutter: 32, contentMaxWidth: 1120, readingMaxWidth: 720, columns: width >= 1024 ? 3 : 2, sidebar: true, displayScale: 1 };
    return { sizeClass: 'compactTablet', gutter: 24, contentMaxWidth: 840, readingMaxWidth: 640, columns: 2, sidebar: false, displayScale: 1 };
  }
  if (width >= breakpoints.compactTablet)
    return { sizeClass: 'phoneLandscape', gutter: 24, contentMaxWidth: width, readingMaxWidth: 600, columns: 2, sidebar: false, displayScale: 1 };
  const phone = { contentMaxWidth: width, readingMaxWidth: width, columns: 1, sidebar: false };
  if (width >= breakpoints.largePhone) return { sizeClass: 'largePhone', gutter: 20, displayScale: 1, ...phone };
  if (width >= breakpoints.phone) return { sizeClass: 'phone', gutter: 16, displayScale: 1, ...phone };
  return { sizeClass: 'compactPhone', gutter: 16, displayScale: width < 360 ? 0.85 : 1, ...phone };
}

export function getColors(scheme: ColorScheme | null | undefined): ThemeColors {
  if (scheme === 'contrast') return colors.contrast;
  return scheme === 'dark' ? colors.dark : colors.light;
}

// Brand files by theme, relative to the project root.
export const brandAssets = {
  logo: { light: 'design/brand/logo/svg/branch-light.svg', dark: 'design/brand/logo/svg/branch-dark.svg' },
  mascot: { light: 'design/brand/mascot/svg/hudhud.svg', dark: 'design/brand/mascot/svg/hudhud-dark.svg' },
} as const;
