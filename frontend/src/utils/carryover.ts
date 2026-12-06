import type { RoutineTask } from '../types/routine';
import { addDays, dateKey, DEFAULT_TASK_DURATION_MINUTES, formatMinutes24, parseTimeMinutes, sleepSpansForDay, type SleepSchedule } from './schedule';

type Slot = { start: number; end: number };
const PRIORITY = { high: 0, medium: 1, low: 3 };

function taskSlot(task: RoutineTask): Slot | null {
  const start = parseTimeMinutes(task.timeStart);
  if (start === null) return null;
  const end = parseTimeMinutes(task.timeEnd) ?? Math.min(start + DEFAULT_TASK_DURATION_MINUTES, 1440);
  return end > start ? { start, end } : null;
}

export function yesterdayLeftovers(tasks: readonly RoutineTask[], today: Date) {
  const yesterday = dateKey(addDays(today, -1));
  return tasks.filter((task) => task.date === yesterday && !task.completed && !task.archived);
}

export function planCarryover(
  tasks: readonly RoutineTask[], selectedIds: readonly string[], now: Date, sleep: SleepSchedule,
  preferredOrder: readonly string[] = [],
) {
  const today = dateKey(now);
  const chosen = new Set(selectedIds);
  const priority = (task: RoutineTask) => task.priority ? PRIORITY[task.priority] ?? 2 : 2;
  const order = new Map(preferredOrder.map((id, index) => [id, index]));
  const leftovers = yesterdayLeftovers(tasks, now).filter((task) => chosen.has(task.id))
    .sort((a, b) => priority(a) - priority(b) ||
      (order.get(a.id) ?? Infinity) - (order.get(b.id) ?? Infinity) || a.rank - b.rank);

  const busy = [...sleepSpansForDay(sleep), ...tasks
    .filter((task) => task.date === today && !task.archived)
    .map(taskSlot).filter((slot) => slot !== null)];
  const first = Math.ceil((now.getHours() * 60 + now.getMinutes() + 5) / 15) * 15;
  const moved = new Map<string, RoutineTask>();
  let noSlot = 0;
  let rank = tasks.reduce((max, task) => task.date === today ? Math.max(max, task.rank) : max, now.getTime());
  for (const task of leftovers) {
    const original = taskSlot(task);
    let timeStart = '';
    let timeEnd = '';
    if (original) {
      const length = task.timeEnd ? original.end - original.start : DEFAULT_TASK_DURATION_MINUTES;
      for (let start = first; start + length < 1440; start += 15) {
        const end = start + length;
        if (busy.some((slot) => start < slot.end && slot.start < end)) continue;
        timeStart = formatMinutes24(start);
        timeEnd = task.timeEnd ? formatMinutes24(end) : '';
        busy.push({ start, end });
        break;
      }
      if (!timeStart) noSlot++;
    }
    moved.set(task.id, { ...task, date: today, rank: ++rank, timeStart, timeEnd });
  }
  return { next: tasks.map((task) => moved.get(task.id) ?? task), moved: moved.size, noSlot };
}
