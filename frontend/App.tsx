import { useEffect, useMemo, useState } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { AuthScreen } from './src/screens/AuthScreen';
import { UpcomingSevenDaysScreen } from './src/screens/UpcomingSevenDaysScreen';
import { ThemeProvider, type ThemeMode } from './src/theme/ThemeContext';
import {
  clearAppSession,
  loadAppSession,
  saveAppSession,
  type AppSession,
} from './src/storage/authSession';
import { loadThemePreference, saveThemePreference } from './src/storage/themePreferences';
import { COLORS, DARK_COLORS } from './src/theme/colors';

export default function App() {
  const [session, setSession] = useState<AppSession | null>(null);
  const [ready, setReady] = useState(false);
  const [startupError, setStartupError] = useState<string | null>(null);
  const [sessionPersistenceUnavailable, setSessionPersistenceUnavailable] = useState(false);
  const [themeMode, setThemeMode] = useState<ThemeMode>('light');
  const colors = themeMode === 'dark' ? DARK_COLORS : COLORS;
  const styles = useMemo(() => StyleSheet.create({
    flex: { flex: 1 },
    loading: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.bg },
    loadingText: { color: colors.ink, fontSize: 20, fontWeight: '800' },
    startupError: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 28, gap: 16, backgroundColor: colors.bg },
    startupErrorText: { color: colors.error, fontSize: 15, textAlign: 'center' },
    retryButton: { backgroundColor: colors.accent, borderRadius: 10, paddingHorizontal: 22, paddingVertical: 12 },
    retryButtonText: { color: colors.white, fontWeight: '800' },
    continueButton: { paddingHorizontal: 12, paddingVertical: 10 },
    continueButtonText: { color: colors.ink, fontWeight: '700' },
  }), [colors]);

  async function restoreSession() {
    setStartupError(null);
    try {
      const restored = await loadAppSession();
      setSession(restored);
      // Guest sessions always use standard mode; signed-in accounts restore their own saved preference.
      if (restored?.kind === 'account') {
        try {
          setThemeMode(await loadThemePreference(restored.user.id));
        } catch (error) {
          console.error('Could not load the account appearance preference:', error);
          setThemeMode('light');
        }
      } else {
        setThemeMode('light');
      }
      setReady(true);
    } catch {
      setStartupError('Could not restore your saved session. Check device storage and try again.');
    }
  }

  useEffect(() => { void restoreSession(); }, []);

  async function enterSession(next: AppSession) {
    if (next.kind === 'account') {
      try {
        setThemeMode(await loadThemePreference(next.user.id));
      } catch (error) {
        console.error('Could not load the account appearance preference:', error);
        setThemeMode('light');
      }
    } else {
      setThemeMode('light');
    }
    if (!sessionPersistenceUnavailable) {
      const persisted = await saveAppSession(next);
      // Keep authenticated access for this run if the installed binary cannot use secure storage.
      if (!persisted) setSessionPersistenceUnavailable(true);
    }
    setSession(next);
  }

  async function leaveSession() {
    if (!sessionPersistenceUnavailable) await clearAppSession();
    setSession(null);
    setThemeMode('light');
  }

  async function changeThemeMode(mode: ThemeMode) {
    if (session?.kind !== 'account') return;
    setThemeMode(mode);
    await saveThemePreference(session.user.id, mode);
  }

  return (
    <GestureHandlerRootView style={styles.flex}>
      <SafeAreaProvider>
        <ThemeProvider mode={themeMode}>
        {!ready ? (
          startupError ? (
            <View style={styles.startupError}>
              <Text accessibilityRole="alert" style={styles.startupErrorText}>{startupError}</Text>
              <Pressable accessibilityRole="button" onPress={() => void restoreSession()} style={styles.retryButton}>
                <Text style={styles.retryButtonText}>Try again</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  setSessionPersistenceUnavailable(true);
                  setReady(true);
                  setStartupError(null);
                }}
                style={styles.continueButton}
              >
                <Text style={styles.continueButtonText}>Continue without saving session</Text>
              </Pressable>
            </View>
          ) : (
            <View style={styles.loading}><Text style={styles.loadingText}>Smart Manager</Text></View>
          )
        ) : session ? (
          <UpcomingSevenDaysScreen
            session={session}
            onSignOut={leaveSession}
            themeMode={themeMode}
            onThemeModeChange={changeThemeMode}
          />
        ) : (
          <AuthScreen onComplete={enterSession} onContinueGuest={() => enterSession({ kind: 'guest' })} />
        )}
        <StatusBar style={themeMode === 'dark' ? 'light' : 'dark'} />
        </ThemeProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
