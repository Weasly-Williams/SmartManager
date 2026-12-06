import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  CALENDAR_DENSITIES,
  CALENDAR_HOUR_HEIGHTS,
  calendarHourHeight,
  DEFAULT_SLEEP_SCHEDULE,
  sleepDurationMinutes,
  type CalendarDensity,
  type SleepSchedule,
} from '../utils/schedule';

const STORAGE_KEY = '@smart_manager/calendar_preferences_v1';
const ZOOM_KEY = '@smart_manager/calendar_hour_height_v1';
let zoomWrites = Promise.resolve();

export interface CalendarPreferences {
  sleep: SleepSchedule;
  density: CalendarDensity;
}

export const DEFAULT_CALENDAR_PREFERENCES: CalendarPreferences = {
  sleep: DEFAULT_SLEEP_SCHEDULE,
  density: 'Standard',
};

export async function loadCalendarPreferences(): Promise<CalendarPreferences> {
  const raw = await AsyncStorage.getItem(STORAGE_KEY);
  if (!raw) return DEFAULT_CALENDAR_PREFERENCES;

  let parsed: Partial<CalendarPreferences> | null;
  try {
    parsed = JSON.parse(raw) as Partial<CalendarPreferences> | null;
  } catch {
    return DEFAULT_CALENDAR_PREFERENCES;
  }
  const sleep = parsed?.sleep;
  const density = parsed?.density;
  return {
    sleep: sleep && sleepDurationMinutes(sleep) !== null ? sleep : DEFAULT_SLEEP_SCHEDULE,
    density: density && CALENDAR_DENSITIES.includes(density) ? density : 'Standard',
  };
}

export async function loadCalendarHourHeight(density: CalendarDensity): Promise<number> {
  await zoomWrites;
  const raw = await AsyncStorage.getItem(ZOOM_KEY);
  const height = raw?.trim() ? Number(raw) : NaN;
  return calendarHourHeight(Number.isFinite(height) ? height : CALENDAR_HOUR_HEIGHTS[density]);
}

export function saveCalendarHourHeight(height: number): Promise<void> {
  const write = zoomWrites.then(() => AsyncStorage.setItem(ZOOM_KEY, String(height)));
  zoomWrites = write.catch(() => undefined);
  return write;
}

export function saveCalendarPreferences(preferences: CalendarPreferences): Promise<void> {
  return AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(preferences));
}
