import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { useColorScheme } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { applyColorScheme, colors, type ColorScheme, type Palette } from "@/src/lib/theme";
import { resolveScheme, THEME_PREFERENCES, type ThemePreference } from "@/src/lib/themePreference";

const STORAGE_KEY = "mentorship-plus-appearance-v1";

type ThemeValue = {
  /** What the person chose: follow the phone, or always light / always dark. */
  preference: ThemePreference;
  setPreference: (preference: ThemePreference) => void;
  /** The scheme in use right now. */
  scheme: ColorScheme;
  colors: Palette;
};

const ThemeContext = createContext<ThemeValue>({ preference: "system", setPreference: () => {}, scheme: "light", colors });

/**
 * Light / dark mode. Follows the phone's setting unless the person picks Light or Dark (saved on this phone).
 * The palette is switched before the tree re-renders, and every screen reads `useTheme()` so it re-renders with it.
 */
export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const system = useColorScheme();
  const [preference, setPreferenceState] = useState<ThemePreference>("system");

  useEffect(() => {
    AsyncStorage.getItem(STORAGE_KEY)
      .then((saved) => { if (saved && (THEME_PREFERENCES as readonly string[]).includes(saved)) setPreferenceState(saved as ThemePreference); })
      .catch(() => {});
  }, []);

  const setPreference = useCallback((next: ThemePreference) => {
    setPreferenceState(next);
    AsyncStorage.setItem(STORAGE_KEY, next).catch(() => {});
  }, []);

  const scheme = resolveScheme(preference, system);
  // Swap the palette during this render, before any screen below reads a colour.
  applyColorScheme(scheme);

  const value = useMemo(() => ({ preference, setPreference, scheme, colors }), [preference, setPreference, scheme]);
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

/** Re-renders the calling screen when the scheme changes. Call it at the top of every screen and layout. */
export function useTheme(): ThemeValue {
  return useContext(ThemeContext);
}
