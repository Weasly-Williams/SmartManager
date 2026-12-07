import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import type { RoutineTask } from '../types/routine';
import { parseTimeMinutes } from './schedule';

if (Platform.OS !== 'web') {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowAlert: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
      shouldShowBanner: true,
      shouldShowList: true,
    }),
  });
}

export function isValidReminderOffset(offset: number): boolean {
  return Number.isInteger(offset) && offset >= 0 && offset <= 1440;
}

export function computeReminderDate(
  dateStr: string,
  timeStart: string,
  reminderOffset: number
): Date | null {
  if (!dateStr || !timeStart || !isValidReminderOffset(reminderOffset)) {
    return null;
  }

  const [yearStr, monthStr, dayStr] = dateStr.split('-');
  const year = Number(yearStr);
  const month = Number(monthStr);
  const day = Number(dayStr);
  const startMinutes = parseTimeMinutes(timeStart);

  if (!year || !month || !day || startMinutes === null) {
    return null;
  }

  const hours = Math.floor(startMinutes / 60);
  const minutes = startMinutes % 60;
  const triggerDate = new Date(year, month - 1, day, hours, minutes - reminderOffset, 0, 0);

  return Number.isFinite(triggerDate.getTime()) ? triggerDate : null;
}

export async function requestNotificationPermission(): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  try {
    const { status: existing } = await Notifications.getPermissionsAsync();
    if (existing === 'granted') return true;
    const { status } = await Notifications.requestPermissionsAsync();
    return status === 'granted';
  } catch {
    return false;
  }
}

export interface ScheduleResult {
  id?: string;
  reason?: string;
}

export async function scheduleTaskNotification(
  task: Pick<RoutineTask, 'title' | 'date' | 'timeStart' | 'reminderOffset'>
): Promise<ScheduleResult> {
  if (Platform.OS === 'web') return { reason: 'not supported on web' };
  if (task.reminderOffset === undefined) return {};

  const triggerDate = computeReminderDate(task.date, task.timeStart, task.reminderOffset);
  if (!triggerDate) {
    return { reason: 'invalid task time' };
  }
  if (triggerDate.getTime() <= Date.now()) {
    return { reason: 'reminder time already passed' };
  }

  const granted = await requestNotificationPermission();
  if (!granted) {
    return { reason: 'notification permission denied' };
  }

  try {
    const id = await Notifications.scheduleNotificationAsync({
      content: {
        title: 'Smart Manager Reminder',
        body:
          task.reminderOffset === 0
            ? `Starting now: ${task.title}`
            : `${task.title} starts in ${task.reminderOffset} min`,
        sound: true,
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DATE,
        date: triggerDate,
      },
    });
    return { id };
  } catch (error) {
    return {
      reason: error instanceof Error ? error.message : 'failed to schedule alert',
    };
  }
}

export async function cancelTaskNotification(notificationId?: string): Promise<void> {
  if (Platform.OS === 'web' || !notificationId) return;
  try {
    await Notifications.cancelScheduledNotificationAsync(notificationId);
  } catch {
    // Ignore if already fired or cleared
  }
}

export async function syncTaskNotifications(
  before: readonly RoutineTask[],
  next: readonly RoutineTask[]
): Promise<RoutineTask[]> {
  const beforeMap = new Map(before.map((task) => [task.id, task]));
  const nextIds = new Set(next.map((task) => task.id));

  for (const prevTask of before) {
    if (!nextIds.has(prevTask.id) && prevTask.notificationId) {
      await cancelTaskNotification(prevTask.notificationId);
    }
  }

  return Promise.all(
    next.map(async (task) => {
      const prev = beforeMap.get(task.id);
      const isEligible =
        !task.completed &&
        !task.archived &&
        task.reminderOffset !== undefined &&
        Boolean(task.timeStart);

      if (!prev) {
        if (!isEligible) return task;
        const { id: notificationId } = await scheduleTaskNotification(task);
        return { ...task, notificationId };
      }

      const scheduleChanged =
        prev.date !== task.date ||
        prev.timeStart !== task.timeStart ||
        prev.title !== task.title ||
        prev.reminderOffset !== task.reminderOffset ||
        prev.completed !== task.completed ||
        prev.archived !== task.archived;

      if (!scheduleChanged) {
        return task;
      }

      if (prev.notificationId) {
        await cancelTaskNotification(prev.notificationId);
      }

      if (!isEligible) {
        return { ...task, notificationId: undefined };
      }

      const { id: notificationId } = await scheduleTaskNotification(task);
      return { ...task, notificationId };
    })
  );
}
