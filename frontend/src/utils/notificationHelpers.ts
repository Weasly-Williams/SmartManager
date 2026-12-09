import type { RoutineTask } from '../types/routine';
import { parseTimeMinutes } from './schedule';

export function isValidReminderOffset(offset: number): boolean {
  return Number.isInteger(offset) && offset >= 0 && offset <= 1440;
}

export function computeReminderDate(
  dateStr: string,
  timeStart: string,
  reminderOffset: number
): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr) || !timeStart || !isValidReminderOffset(reminderOffset)) {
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
  const startsAt = new Date(year, month - 1, day, hours, minutes, 0, 0);
  if (startsAt.getFullYear() !== year || startsAt.getMonth() !== month - 1 || startsAt.getDate() !== day ||
    startsAt.getHours() !== hours || startsAt.getMinutes() !== minutes) return null;

  return new Date(startsAt.getTime() - reminderOffset * 60000);
}

export function isReminderEligible(
  task: Pick<RoutineTask, 'completed' | 'archived' | 'reminderOffset' | 'timeStart'>
): boolean {
  return (
    !task.completed &&
    !task.archived &&
    task.reminderOffset !== undefined &&
    isValidReminderOffset(task.reminderOffset) &&
    Boolean(task.timeStart)
  );
}

export function didReminderScheduleChange(
  prev: Pick<
    RoutineTask,
    'date' | 'timeStart' | 'title' | 'reminderOffset' | 'completed' | 'archived'
  >,
  next: Pick<
    RoutineTask,
    'date' | 'timeStart' | 'title' | 'reminderOffset' | 'completed' | 'archived'
  >
): boolean {
  return (
    prev.date !== next.date ||
    prev.timeStart !== next.timeStart ||
    prev.title !== next.title ||
    prev.reminderOffset !== next.reminderOffset ||
    prev.completed !== next.completed ||
    prev.archived !== next.archived
  );
}
