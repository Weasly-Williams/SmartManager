import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

const STORAGE_KEY = '@smart_manager/auth_session_v1';

async function getStoredSession(): Promise<string | null> {
  if (Platform.OS === 'web') return AsyncStorage.getItem(STORAGE_KEY);
  try {
    const secureSession = await SecureStore.getItemAsync(STORAGE_KEY);
    if (secureSession) return secureSession;
  } catch {
    // SecureStore may be missing from the installed native binary; guest mode can use local storage.
  }
  return AsyncStorage.getItem(STORAGE_KEY);
}

async function setStoredSession(value: string, session: AppSession): Promise<boolean> {
  if (Platform.OS === 'web') {
    try {
      await AsyncStorage.setItem(STORAGE_KEY, value);
      return true;
    } catch (error) {
      if (session.kind === 'account') return false;
      throw error;
    }
  }
  try {
    // Account tokens are stored only in native secure storage; guests have no credential to protect.
    await SecureStore.setItemAsync(STORAGE_KEY, value);
    return true;
  } catch {
    if (session.kind === 'account') {
      // Never downgrade an account token to unencrypted AsyncStorage; the caller keeps it in memory instead.
      return false;
    }
    await AsyncStorage.setItem(STORAGE_KEY, value);
    return true;
  }
}

async function removeStoredSession(): Promise<void> {
  if (Platform.OS === 'web') {
    await AsyncStorage.removeItem(STORAGE_KEY);
    return;
  }
  try {
    await SecureStore.deleteItemAsync(STORAGE_KEY);
  } catch {
    // Remove any guest or migrated session stored in the fallback.
  }
  await AsyncStorage.removeItem(STORAGE_KEY);
}

export interface AuthUser {
  id: string;
  name: string;
  email: string;
}

export type AppSession =
  | { kind: 'guest' }
  | { kind: 'account'; token: string; expiresAt: string; user: AuthUser };

function isAuthUser(value: unknown): value is AuthUser {
  if (!value || typeof value !== 'object') return false;
  const record = value as Record<string, unknown>;
  return typeof record.id === 'string' && typeof record.name === 'string' &&
    typeof record.email === 'string';
}

function isAppSession(value: unknown): value is AppSession {
  if (!value || typeof value !== 'object') return false;
  const record = value as Record<string, unknown>;
  if (record.kind === 'guest') return true;
  return record.kind === 'account' && typeof record.token === 'string' &&
    typeof record.expiresAt === 'string' && Number.isFinite(Date.parse(record.expiresAt)) &&
    isAuthUser(record.user);
}

export async function loadAppSession(): Promise<AppSession | null> {
  const raw = await getStoredSession();
  if (!raw) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    await removeStoredSession();
    return null;
  }
  if (!isAppSession(parsed)) {
    await removeStoredSession();
    return null;
  }
  if (parsed.kind === 'account' && Date.parse(parsed.expiresAt) <= Date.now()) {
    await removeStoredSession();
    return null;
  }
  return parsed;
}

export async function saveAppSession(session: AppSession): Promise<boolean> {
  return setStoredSession(JSON.stringify(session), session);
}

export async function clearAppSession(): Promise<void> {
  await removeStoredSession();
}
