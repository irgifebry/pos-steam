export const palette = {
  bg: '#f0f9ff',
  surface: '#ffffff',
  surfaceSoft: '#e0f2fe',
  line: '#bae6fd',
  lineMuted: '#e2e8f0',
  inputBorder: '#cbd5e1',
  brand: '#0ea5e9',
  brandDark: '#0284c7',
  accent: '#22d3ee',
  brandSoft: '#e0f2fe',
  ink: '#0f172a',
  muted: '#475569',
  lightMuted: '#94a3b8',
  danger: '#ef4444',
  dangerSoft: '#fee2e2',
  dangerDark: '#b91c1c',
  success: '#16a34a',
  successSoft: '#dcfce7',
  successDark: '#15803d',
  warning: '#d97706',
  warningSoft: '#fef3c7',
  warningDark: '#92400e',
  night: '#04182b',
  nightMid: '#0a3a61',
  nightSoft: '#0e5c8f',
  brandDeep: '#0369a1',
  /** Teks/ikon di atas latar brand: putih gagal kontras (~2,8:1), night lolos. */
  onBrand: '#04182b',
  /** Latar gelap transparan di belakang modal/sheet. */
  scrim: 'rgba(15,23,42,0.5)',
  brandPressed: '#075985',
  field: '#f8fafc',
  headerBg: '#ffffff',
  tabBarBg: '#ffffff',
} as const;

export type Palette = { [K in keyof typeof palette]: string };

/** Skala radius bersama agar komponen tidak menulis angka radius berulang. */
export const radii = {
  xs: 3,
  sm: 5,
  md: 6,
  lg: 9,
  xl: 14,
  pill: 999,
} as const;
