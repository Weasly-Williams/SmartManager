import AsyncStorage from '@react-native-async-storage/async-storage';
import type { ThemeMode } from '../theme/ThemeContext';
import { themePreferenceKey } from './themePreferenceKey';

export async function loadThemePreference(userId: string): Promise<ThemeMode> {
  const stored = await AsyncStorage.getItem(themePreferenceKey(userId));
  // Unknown or unset values safely use the standard appearance.
  return stored === 'dark' ? 'dark' : 'light';
}

export function saveThemePreference(userId: string, mode: ThemeMode): Promise<void> {
  return AsyncStorage.setItem(themePreferenceKey(userId), mode);
}
