import { useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { authenticate } from '../services/authApi';
import type { AppSession } from '../storage/authSession';
import { useTheme, useThemeStyles } from '../theme/ThemeContext';
import type { ThemeColors } from '../theme/colors';

type AuthMode = 'login' | 'register';

export function AuthScreen({ onComplete, onContinueGuest }: {
  onComplete: (session: AppSession) => Promise<void>;
  onContinueGuest: () => Promise<void>;
}) {
  const { colors } = useTheme();
  const styles = useThemeStyles(createStyles);
  const [mode, setMode] = useState<AuthMode>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit() {
    setError(null);
    const cleanEmail = email.trim();
    if (mode === 'register' && !name.trim()) {
      setError('Enter your name.');
      return;
    }
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setError('Enter a valid email address.');
      return;
    }
    if (!password) {
      setError('Enter your password.');
      return;
    }
    if (mode === 'register' && password.length < 8) {
      setError('Use a password with at least 8 characters.');
      return;
    }
    if (mode === 'register' && password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    setBusy(true);
    try {
      const session = await authenticate(mode, {
        email: cleanEmail,
        password,
        ...(mode === 'register' ? { name: name.trim() } : {}),
      });
      await onComplete(session);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not sign in. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  async function continueGuest() {
    setError(null);
    setBusy(true);
    try {
      await onContinueGuest();
    } catch {
      setError('Could not save your guest session. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  function changeMode(next: AuthMode) {
    setMode(next);
    setError(null);
    setPassword('');
    setConfirmPassword('');
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.card}>
            <View style={styles.brandMark}><Text style={styles.brandMarkText}>S</Text></View>
            <Text accessibilityRole="header" style={styles.title}>
              {mode === 'login' ? 'Welcome back' : 'Create your account'}
            </Text>
            <Text style={styles.subtitle}>
              {mode === 'login' ? 'Sign in to Smart Manager' : 'Get started with Smart Manager'}
            </Text>

            {mode === 'register' && (
              <View style={styles.fieldGroup}>
                <Text style={styles.fieldLabel}>Name</Text>
                <TextInput
                  accessibilityLabel="Name"
                  autoComplete="name"
                  autoCapitalize="words"
                  value={name}
                  onChangeText={setName}
                  maxLength={80}
                  placeholder="Your name"
                  placeholderTextColor={colors.placeholder}
                  style={styles.input}
                  returnKeyType="next"
                />
              </View>
            )}
            <View style={styles.fieldGroup}>
              <Text style={styles.fieldLabel}>Email</Text>
              <TextInput
                accessibilityLabel="Email"
                autoComplete="email"
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="email-address"
                value={email}
                onChangeText={setEmail}
                maxLength={254}
                placeholder="you@example.com"
                placeholderTextColor={colors.placeholder}
                style={styles.input}
                returnKeyType="next"
              />
            </View>
            <View style={styles.fieldGroup}>
              <Text style={styles.fieldLabel}>Password</Text>
              <TextInput
                accessibilityLabel="Password"
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                secureTextEntry
                value={password}
                onChangeText={setPassword}
                maxLength={128}
                placeholder="Enter your password"
                placeholderTextColor={colors.placeholder}
                style={styles.input}
                returnKeyType={mode === 'register' ? 'next' : 'go'}
                onSubmitEditing={() => { if (mode === 'login') void submit(); }}
              />
            </View>
            {mode === 'register' && (
              <View style={styles.fieldGroup}>
                <Text style={styles.fieldLabel}>Confirm Password</Text>
                <TextInput
                  accessibilityLabel="Confirm Password"
                  autoComplete="new-password"
                  secureTextEntry
                  value={confirmPassword}
                  onChangeText={setConfirmPassword}
                  maxLength={128}
                  placeholder="Re-enter your password"
                  placeholderTextColor={colors.placeholder}
                  style={styles.input}
                  returnKeyType="go"
                  onSubmitEditing={() => void submit()}
                />
              </View>
            )}

            {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
            <Pressable
              accessibilityRole="button"
              disabled={busy}
              onPress={() => void submit()}
              style={({ pressed }) => [styles.primaryButton, busy && styles.disabled, pressed && styles.pressed]}
            >
              <Text style={styles.primaryButtonText}>
                {busy ? 'Please wait…' : mode === 'login' ? 'Login' : 'Create Account'}
              </Text>
            </Pressable>

            {mode === 'login' ? (
              <>
                <View style={styles.separator}><View style={styles.rule} /><Text style={styles.orText}>OR</Text><View style={styles.rule} /></View>
                <Pressable
                  accessibilityRole="button"
                  disabled={busy}
                  onPress={() => void continueGuest()}
                  style={({ pressed }) => [styles.secondaryButton, pressed && styles.pressed]}
                >
                  <Text style={styles.secondaryButtonText}>Continue as Guest</Text>
                </Pressable>
                <View style={styles.footerRow}>
                  <Text style={styles.footerText}>Don’t have an account?</Text>
                  <Pressable accessibilityRole="button" onPress={() => changeMode('register')}>
                    <Text style={styles.link}>Register</Text>
                  </Pressable>
                </View>
              </>
            ) : (
              <View style={styles.footerRow}>
                <Text style={styles.footerText}>Already have an account?</Text>
                <Pressable accessibilityRole="button" onPress={() => changeMode('login')}>
                  <Text style={styles.link}>Return to Login</Text>
                </Pressable>
              </View>
            )}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: colors.bg },
  flex: { flex: 1 },
  scrollContent: { flexGrow: 1, justifyContent: 'center', padding: 22 },
  card: {
    width: '100%',
    maxWidth: 430,
    alignSelf: 'center',
    padding: 24,
    borderRadius: 22,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.cardBorder,
    gap: 16,
  },
  brandMark: {
    width: 52,
    height: 52,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 16,
    backgroundColor: colors.accent,
    alignSelf: 'center',
  },
  brandMarkText: { color: colors.white, fontSize: 28, fontWeight: '800' },
  title: { color: colors.ink, fontSize: 25, fontWeight: '800', textAlign: 'center', letterSpacing: -0.5 },
  subtitle: { color: colors.muted, fontSize: 14, textAlign: 'center', marginTop: -10, marginBottom: 4 },
  fieldGroup: { gap: 7 },
  fieldLabel: { color: colors.ink, fontSize: 13, fontWeight: '700' },
  input: {
    height: 48,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 11,
    paddingHorizontal: 13,
    color: colors.ink,
    fontSize: 15,
    backgroundColor: colors.surfaceMuted,
  },
  error: { color: colors.error, fontSize: 13 },
  primaryButton: {
    height: 48,
    borderRadius: 11,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  primaryButtonText: { color: colors.white, fontSize: 15, fontWeight: '800' },
  disabled: { opacity: 0.6 },
  separator: { flexDirection: 'row', alignItems: 'center', gap: 12, marginVertical: -2 },
  rule: { flex: 1, height: 1, backgroundColor: colors.line },
  orText: { color: colors.kicker, fontSize: 11, fontWeight: '700' },
  secondaryButton: {
    height: 46,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.line,
  },
  secondaryButtonText: { color: colors.ink, fontSize: 14, fontWeight: '700' },
  footerRow: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 6 },
  footerText: { color: colors.muted, fontSize: 13 },
  link: { color: colors.accent, fontSize: 13, fontWeight: '800' },
  pressed: { opacity: 0.76 },
});
