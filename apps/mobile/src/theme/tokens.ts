/**
 * Same design tokens as the web app (apps/web/src/styles/index.css), converted
 * from OKLCH: a darkroom. Warm print-black ground, fibre-paper light theme,
 * square covers, FEO yellow as the single light.
 */
export const palettes = {
  light: {
    bg: '#e7e2da',
    surface: '#f2eee7',
    surface2: '#eae5de',
    surface3: '#dfdad2',
    fg: '#0b0807',
    fg2: '#47413e',
    fg3: '#5d5753',
    line: 'rgba(11,8,7,0.1)',
    lineStrong: '#c4bcb4',
    overlay: 'rgba(11,8,7,0.06)',
    overlayStrong: 'rgba(11,8,7,0.12)',
    accent: '#f8d02e',
    accentFg: '#7d5800',
    onAccent: '#121212',
    danger: '#c62828',
    scrim: 'rgba(0,0,0,0.45)',
  },
  dark: {
    bg: '#050302',
    surface: '#090604',
    surface2: '#100c0a',
    surface3: '#1b1613',
    fg: '#e9e4dc',
    fg2: '#c2bdb5',
    fg3: '#918b85',
    line: 'rgba(233,228,220,0.08)',
    lineStrong: '#2f2a27',
    overlay: 'rgba(233,228,220,0.07)',
    overlayStrong: 'rgba(233,228,220,0.13)',
    accent: '#f8d02e',
    accentFg: '#f8d02e',
    onAccent: '#121212',
    danger: '#ff6b5e',
    scrim: 'rgba(0,0,0,0.7)',
  },
};

export type Palette = typeof palettes.light;
export type ThemeName = keyof typeof palettes;

/** Covers, cards and panels are square, like prints; `full` stays for round play buttons. */
export const radius = { sm: 0, md: 0, lg: 0, xl: 0, full: 999 };
export const space = (n: number) => n * 4;

export const font = {
  /** Heads: condensed capitals (loaded in App.tsx); everything else stays in the system face. */
  display: { fontFamily: 'SofiaSansExtraCondensed', fontWeight: '400' as const, textTransform: 'uppercase' as const, letterSpacing: 0 },
  /** The wordmark keeps its heavy system weight. */
  logo: { fontWeight: '900' as const, letterSpacing: -0.8 },
  title: { fontWeight: '800' as const, letterSpacing: -0.4 },
  bold: { fontWeight: '700' as const },
  semibold: { fontWeight: '600' as const },
};
