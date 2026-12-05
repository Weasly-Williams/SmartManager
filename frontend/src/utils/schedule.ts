import type {
  RoutineTask,
  TimeSlotOption,
  TimelineBlock,
  TimelinePeriod,
} from '../types/routine';

export const WEEK_LENGTH = 7;
export const MAX_ROUTINES = 999;
export const MAX_TITLE_LENGTH = 100;
export const HALF_HOUR_MINUTES = 30;
export const DEFAULT_TASK_DURATION_MINUTES = 30;
export const MIN_TIMELINE_BLOCK_MINUTES = 20;

export const TIMELINE_PERIODS: readonly TimelinePeriod[] = [
  { id: 'early', label: '12 AM – 8 AM', startHour: 0, endHour: 8 },
  { id: 'day', label: '8 AM – 4 PM', startHour: 8, endHour: 16 },
  { id: 'evening', label: '4 PM – 12 AM', startHour: 16, endHour: 24 },
];

/** Normalizes a Date to local noon so DST shifts do not alter calendar day math. */
export function normalizeNoon(date: Date): Date {
  const copy = new Date(date.getTime());
  copy.setHours(12, 0, 0, 0);
  return copy;
}

export function addDays(date: Date, days: number): Date {
  const copy = normalizeNoon(date);
  copy.setDate(copy.getDate() + days);
  return copy;
}

export function sameDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

export function dateKey(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getUpcomingDays(weekStart: Date, length: number = WEEK_LENGTH): Date[] {
  return Array.from({ length }, (_, index) => addDays(weekStart, index));
}

export function formatDatePart(
  date: Date,
  options: Intl.DateTimeFormatOptions,
  locale?: string
): string {
  return new Intl.DateTimeFormat(locale, options).format(date);
}

export function formatRangeLabel(weekStart: Date, locale?: string): string {
  const start = normalizeNoon(weekStart);
  const end = addDays(start, WEEK_LENGTH - 1);
  const sameYear = start.getFullYear() === end.getFullYear();
  const sameMonth = sameYear && start.getMonth() === end.getMonth();

  if (sameMonth) {
    const month = formatDatePart(start, { month: 'long' }, locale);
    return `${month} ${start.getDate()}–${end.getDate()}, ${end.getFullYear()}`;
  }

  if (sameYear) {
    const startPart = formatDatePart(start, { month: 'short', day: 'numeric' }, locale);
    const endPart = formatDatePart(end, { month: 'short', day: 'numeric' }, locale);
    return `${startPart} – ${endPart}, ${end.getFullYear()}`;
  }

  const startPart = formatDatePart(
    start,
    { month: 'short', day: 'numeric', year: 'numeric' },
    locale
  );
  const endPart = formatDatePart(
    end,
    { month: 'short', day: 'numeric', year: 'numeric' },
    locale
  );
  return `${startPart} – ${endPart}`;
}

export function formatSelectedDayHeading(date: Date, locale?: string): string {
  return formatDatePart(date, { weekday: 'long', month: 'short', day: 'numeric' }, locale);
}

export function parseTimeMinutes(time: string): number | null {
  if (!time) return null;
  const match = /^(\d{2}):(\d{2})$/.exec(time);
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (
    !Number.isInteger(hours) ||
    !Number.isInteger(minutes) ||
    hours < 0 ||
    hours > 23 ||
    minutes < 0 ||
    minutes > 59
  ) {
    return null;
  }
  return hours * 60 + minutes;
}

export function formatMinutes24(totalMinutes: number): string {
  const clamped = Math.max(0, Math.min(1439, Math.floor(totalMinutes)));
  const hours = Math.floor(clamped / 60);
  const minutes = clamped % 60;
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
}

export function formatTime12(time: string): string {
  const totalMinutes = parseTimeMinutes(time);
  if (totalMinutes === null) return '';
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  const period = hours >= 12 ? 'PM' : 'AM';
  const hour12 = hours % 12 || 12;
  return `${hour12}:${String(minutes).padStart(2, '0')} ${period}`;
}

export function formatHourLabel(hour24: number): string {
  const normalized = ((hour24 % 24) + 24) % 24;
  return `${normalized % 12 || 12} ${normalized >= 12 ? 'PM' : 'AM'}`;
}

export function formatTimeRange(timeStart: string, timeEnd: string): string {
  const startLabel = formatTime12(timeStart);
  if (!startLabel) return '';
  const endLabel = formatTime12(timeEnd);
  return endLabel ? `${startLabel} – ${endLabel}` : startLabel;
}

export const HALF_HOUR_SLOTS: readonly TimeSlotOption[] = Array.from(
  { length: 48 },
  (_, index) => {
    const minutes = index * HALF_HOUR_MINUTES;
    const value = formatMinutes24(minutes);
    return {
      value,
      label: formatTime12(value),
      minutes,
    };
  }
);

export function addThirtyMinutes(time: string): string {
  const minutes = parseTimeMinutes(time);
  if (minutes === null) return '';
  const next = minutes + HALF_HOUR_MINUTES;
  return next < 1440 ? formatMinutes24(next) : '';
}

export function validateTimeRange(timeStart: string, timeEnd: string): string | null {
  if (!timeStart && timeEnd) {
    return 'Choose a start time before setting an end time.';
  }
  if (timeStart && timeEnd) {
    const startMin = parseTimeMinutes(timeStart);
    const endMin = parseTimeMinutes(timeEnd);
    if (startMin === null || endMin === null) {
      return 'Enter a valid time range.';
    }
    if (endMin <= startMin) {
      return 'End time must be after start time.';
    }
  }
  return null;
}

export function rankOf(task: RoutineTask): number {
  if (typeof task.rank === 'number' && Number.isFinite(task.rank)) {
    return task.rank;
  }
  const parsed = Date.parse(task.createdAt);
  return Number.isFinite(parsed) ? parsed : 0;
}

export function sortDayTasks(tasks: readonly RoutineTask[], dayKey: string): RoutineTask[] {
  return tasks
    .filter((task) => task.date === dayKey)
    .sort(
      (a, b) =>
        rankOf(a) - rankOf(b) ||
        a.createdAt.localeCompare(b.createdAt) ||
        a.id.localeCompare(b.id)
    );
}

/**
 * Computes updated rank values for moving a task within a single day's ordered list.
 * Uses midpoint ranking like the prototype and falls back to clean spacing on precision ties.
 */
export function computeReorderedRanks(
  orderedDayTasks: readonly RoutineTask[],
  taskId: string,
  direction: -1 | 1
): Map<string, number> | null {
  const currentIndex = orderedDayTasks.findIndex((item) => item.id === taskId);
  const targetIndex = currentIndex + direction;
  if (currentIndex < 0 || targetIndex < 0 || targetIndex >= orderedDayTasks.length) {
    return null;
  }

  const withoutTarget = orderedDayTasks.filter((item) => item.id !== taskId);
  const before = withoutTarget[targetIndex - 1];
  const after = withoutTarget[targetIndex];
  const lower = before ? rankOf(before) : null;
  const upper = after ? rankOf(after) : null;

  const candidateRank =
    lower === null && upper !== null
      ? upper - 86_400_000
      : upper === null && lower !== null
        ? lower + 86_400_000
        : lower !== null && upper !== null
          ? (lower + upper) / 2
          : Date.now();

  if (
    (lower === null || candidateRank > lower) &&
    (upper === null || candidateRank < upper)
  ) {
    return new Map([[taskId, candidateRank]]);
  }

  const moved = [...withoutTarget];
  moved.splice(targetIndex, 0, orderedDayTasks[currentIndex]);
  return new Map(moved.map((item, idx) => [item.id, (idx + 1) * 1000]));
}

interface RawInterval {
  task: RoutineTask;
  startMin: number;
  endMin: number;
  laneIndex: number;
}

/** Builds positioned blocks for one 8-hour column, assigning side-by-side lanes for overlaps. */
export function buildTimelineBlocks(
  dayTasks: readonly RoutineTask[],
  period: TimelinePeriod
): TimelineBlock[] {
  const periodStart = period.startHour * 60;
  const periodEnd = period.endHour * 60;

  const intervals: RawInterval[] = [];
  for (const task of dayTasks) {
    const parsedStart = parseTimeMinutes(task.timeStart);
    if (parsedStart === null) continue;

    const parsedEnd = parseTimeMinutes(task.timeEnd);
    const defaultEnd = parsedStart + DEFAULT_TASK_DURATION_MINUTES;
    const rawEnd = parsedEnd !== null ? parsedEnd : defaultEnd;
    const effectiveEnd = Math.min(
      1440,
      Math.max(parsedStart + MIN_TIMELINE_BLOCK_MINUTES, rawEnd)
    );

    const clippedStart = Math.max(parsedStart, periodStart);
    const clippedEnd = Math.min(effectiveEnd, periodEnd);
    if (clippedStart >= clippedEnd) continue;

    intervals.push({
      task,
      startMin: clippedStart,
      endMin: clippedEnd,
      laneIndex: 0,
    });
  }

  intervals.sort(
    (a, b) =>
      a.startMin - b.startMin ||
      a.endMin - b.endMin ||
      rankOf(a.task) - rankOf(b.task)
  );

  // Assign lanes inside connected overlap groups so overlapping blocks do not cover each other.
  const blocks: TimelineBlock[] = [];
  let groupStartIdx = 0;

  while (groupStartIdx < intervals.length) {
    let groupMaxEnd = intervals[groupStartIdx].endMin;
    let groupEndIdx = groupStartIdx + 1;

    while (groupEndIdx < intervals.length && intervals[groupEndIdx].startMin < groupMaxEnd) {
      groupMaxEnd = Math.max(groupMaxEnd, intervals[groupEndIdx].endMin);
      groupEndIdx++;
    }

    const laneEndTimes: number[] = [];
    for (let i = groupStartIdx; i < groupEndIdx; i++) {
      const item = intervals[i];
      let assignedLane = laneEndTimes.findIndex((laneEnd) => laneEnd <= item.startMin);
      if (assignedLane === -1) {
        assignedLane = laneEndTimes.length;
        laneEndTimes.push(item.endMin);
      } else {
        laneEndTimes[assignedLane] = item.endMin;
      }
      item.laneIndex = assignedLane;
    }

    const laneCount = Math.max(1, laneEndTimes.length);
    for (let i = groupStartIdx; i < groupEndIdx; i++) {
      const item = intervals[i];
      blocks.push({
        task: item.task,
        topMinutes: item.startMin - periodStart,
        durationMinutes: item.endMin - item.startMin,
        timeLabel: formatTimeRange(item.task.timeStart, item.task.timeEnd),
        laneIndex: item.laneIndex,
        laneCount,
      });
    }

    groupStartIdx = groupEndIdx;
  }

  return blocks;
}
