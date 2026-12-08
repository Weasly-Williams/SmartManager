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
