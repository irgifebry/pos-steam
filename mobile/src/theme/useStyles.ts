import { useMemo } from 'react';
import { useTheme } from './ThemeContext';
import type { Palette } from './palettes';

/**
 * Bangun StyleSheet dari palette aktif. Aplikasi hanya memakai tema terang,
 * jadi style dibangun sekali per palette dan dipakai ulang antar render.
 */
export function useStyles<T>(build: (colors: Palette) => T): T {
  const { colors } = useTheme();
  return useMemo(() => build(colors), [build, colors]);
}
