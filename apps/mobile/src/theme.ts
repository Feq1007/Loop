import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useColorScheme } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { DarkTheme, LightTheme, ModuleHues, type LoopTheme } from './themeTokens';

export { DarkTheme, LightTheme, ModuleHues, type LoopTheme };

export type ThemePreference = 'system' | 'light' | 'dark';

const THEME_PREF_KEY = 'wp_v3_theme_pref';

interface LoopThemeContextValue {
  theme: LoopTheme;
  colors: LoopTheme;
  preference: ThemePreference;
  resolvedScheme: 'light' | 'dark';
  setPreference: (pref: ThemePreference) => Promise<void>;
}

const LoopThemeContext = createContext<LoopThemeContextValue>({
  theme: LightTheme,
  colors: LightTheme,
  preference: 'system',
  resolvedScheme: 'light',
  setPreference: async () => {},
});

export function LoopThemeProvider({ children }: { children: React.ReactNode }) {
  const systemScheme = useColorScheme();
  const [preference, setPreferenceState] = useState<ThemePreference>('system');

  useEffect(() => {
    let active = true;
    void AsyncStorage.getItem(THEME_PREF_KEY)
      .then((saved) => {
        if (!active) return;
        if (saved === 'light' || saved === 'dark' || saved === 'system') {
          setPreferenceState(saved);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const setPreference = useCallback(async (pref: ThemePreference) => {
    setPreferenceState(pref);
    await AsyncStorage.setItem(THEME_PREF_KEY, pref);
  }, []);

  const resolvedScheme: 'light' | 'dark' =
    preference === 'system' ? (systemScheme === 'dark' ? 'dark' : 'light') : preference;

  const value = useMemo<LoopThemeContextValue>(() => {
    const theme = resolvedScheme === 'dark' ? DarkTheme : LightTheme;
    return {
      theme,
      colors: theme,
      preference,
      resolvedScheme,
      setPreference,
    };
  }, [preference, resolvedScheme, setPreference]);

  return React.createElement(LoopThemeContext.Provider, { value }, children);
}

export function useLoopTheme(): LoopThemeContextValue {
  return useContext(LoopThemeContext);
}

// Temporary compatibility export until Slice 5.3 rewrites all screens to useLoopTheme()
export const Colors = LightTheme;
