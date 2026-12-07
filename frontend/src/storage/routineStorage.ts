import AsyncStorage from '@react-native-async-storage/async-storage';
import type { RoutineTask } from '../types/routine';
import { routineStorageKey, type RoutineStorageScope } from './routineStorageKey';

const LEGACY_STORAGE_KEY = '@smart_manager/routines_v1';

function isValidRoutineTask(value: unknown): value is RoutineTask {
  if (!value || typeof value !== 'object') return false;
  const record = value as Record<string, unknown>;
  return (
    typeof record.id === 'string' &&
    typeof record.title === 'string' &&
    typeof record.date === 'string' &&
    typeof record.completed === 'boolean' &&
    typeof record.createdAt === 'string' &&
    typeof record.rank === 'number' &&
    Number.isFinite(record.rank) &&
    typeof record.timeStart === 'string' &&
    typeof record.timeEnd === 'string'
  );
}

export async function loadRoutines(scope: RoutineStorageScope = 'guest'): Promise<RoutineTask[]> {
  const storageKey = routineStorageKey(scope);
  let raw = await AsyncStorage.getItem(storageKey);
  if (raw === null && scope === 'guest') {
    // Pre-authentication tasks have no owner, so migrate them to guest rather than exposing them to an account.
    raw = await AsyncStorage.getItem(LEGACY_STORAGE_KEY);
    if (raw !== null) {
      await AsyncStorage.setItem(storageKey, raw);
      await AsyncStorage.removeItem(LEGACY_STORAGE_KEY);
    }
  }
  if (!raw) return [];
  const parsed: unknown = JSON.parse(raw);
  if (!Array.isArray(parsed)) return [];
  return parsed.filter(isValidRoutineTask);
}

export async function saveRoutines(
  tasks: readonly RoutineTask[],
  scope: RoutineStorageScope = 'guest',
): Promise<void> {
  await AsyncStorage.setItem(routineStorageKey(scope), JSON.stringify(tasks));
}
