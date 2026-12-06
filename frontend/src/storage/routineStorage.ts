import AsyncStorage from '@react-native-async-storage/async-storage';
import type { RoutineTask } from '../types/routine';

const STORAGE_KEY = '@smart_manager/routines_v1';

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

export async function loadRoutines(): Promise<RoutineTask[]> {
  const raw = await AsyncStorage.getItem(STORAGE_KEY);
  if (!raw) return [];
  const parsed: unknown = JSON.parse(raw);
  if (!Array.isArray(parsed)) return [];
  return parsed.filter(isValidRoutineTask);
}

export async function saveRoutines(tasks: readonly RoutineTask[]): Promise<void> {
  await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(tasks));
}
