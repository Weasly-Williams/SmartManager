import { createContext, useContext, useMemo, type ReactNode } from 'react';
import type { ThemeColors } from './colors';
import { COLORS, DARK_COLORS } from './colors';

export type ThemeMode = 'light' | 'dark';

interface ThemeContextValue {
  mode: ThemeMode;
  colors: ThemeColors;
}

const ThemeContext = createContext<ThemeContextValue>({
  mode: 'light',
  colors: COLORS,
});

export function ThemeProvider({ mode, children }: {
  mode: ThemeMode;
  children: ReactNode;
}) {
  const value = useMemo<ThemeContextValue>(() => ({
    mode,
    colors: mode === 'dark' ? DARK_COLORS : COLORS,
  }), [mode]);
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  return useContext(ThemeContext);
}

// Rebuild each component's styles only when its palette changes; keep the factory stable for memoization.
export function useThemeStyles<T>(createStyles: (colors: ThemeColors) => T): T {
  const { colors } = useTheme();
  return useMemo(() => createStyles(colors), [colors, createStyles]);
}
