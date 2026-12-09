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

export const FULL_DAY_PERIOD: TimelinePeriod = {
  id: 'full-day',
  label: 'Daily Schedule',
  startHour: 0,
  endHour: 24,
};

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

/**
 * Parses a user-typed time string (e.g. "9:00 AM", "9am", "9:30pm", "14:30", "930")
 * into normalized 24-hour "HH:MM". Returns "" when blank, or null if invalid.
 */
export function parseFlexibleTimeInput(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return '';

  const colonMatch = /^(\d{1,2})(?::(\d{2}))?\s*(am?|pm?)?$/i.exec(trimmed);
  const compactMatch = !colonMatch
    ? /^(\d{3,4})\s*(am?|pm?)?$/i.exec(trimmed)
    : null;

  let hours: number;
  let minutes: number;
  let meridiem: string | undefined;

  if (colonMatch) {
    hours = Number(colonMatch[1]);
    minutes = colonMatch[2] ? Number(colonMatch[2]) : 0;
    meridiem = colonMatch[3]?.toLowerCase();
  } else if (compactMatch) {
    const digits = compactMatch[1];
    const splitAt = digits.length === 3 ? 1 : 2;
    hours = Number(digits.slice(0, splitAt));
    minutes = Number(digits.slice(splitAt));
    meridiem = compactMatch[2]?.toLowerCase();
  } else {
    return null;
  }

  if (!Number.isInteger(hours) || !Number.isInteger(minutes) || minutes < 0 || minutes > 59) {
    return null;
  }

  if (meridiem) {
    if (hours < 1 || hours > 12) return null;
    const isPm = meridiem.startsWith('p');
    if (hours === 12) {
      hours = isPm ? 12 : 0;
    } else if (isPm) {
      hours += 12;
    }
  } else if (hours < 0 || hours > 23) {
    return null;
  }

  return formatMinutes24(hours * 60 + minutes);
}

export interface TimeParts {
  hour: string;
  minute: string;
  meridiem: 'AM' | 'PM' | '';
}

export const EMPTY_TIME_PARTS: TimeParts = { hour: '', minute: '', meridiem: '' };

export function toTimeParts(time24: string): TimeParts {
  const totalMinutes = parseTimeMinutes(time24);
  if (totalMinutes === null) return EMPTY_TIME_PARTS;
  const h24 = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  const meridiem: 'AM' | 'PM' = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 || 12;
  return {
    hour: String(h12),
    minute: String(m).padStart(2, '0'),
    meridiem,
  };
}

export function fromTimeParts(parts: TimeParts): { value: string; complete: boolean } {
  const hasAny = Boolean(parts.hour || parts.minute || parts.meridiem);
  if (!hasAny) return { value: '', complete: true };

  const h12 = Number(parts.hour);
  const m = parts.minute === '' ? 0 : Number(parts.minute);
  if (
    !parts.hour ||
    !Number.isInteger(h12) ||
    h12 < 1 ||
    h12 > 12 ||
    !Number.isInteger(m) ||
    m < 0 ||
    m > 59 ||
    !parts.meridiem
  ) {
    return { value: '', complete: false };
  }

  const h24 =
    parts.meridiem === 'AM'
      ? h12 === 12
        ? 0
        : h12
      : h12 === 12
        ? 12
        : h12 + 12;
  return { value: formatMinutes24(h24 * 60 + m), complete: true };
}

export function sanitizeHourSegment(raw: string): { hour: string; advance: boolean } {
  const digits = raw.replace(/\D/g, '');
  if (!digits) return { hour: '', advance: false };

  if (digits.length === 1) {
    if (digits === '0') return { hour: '0', advance: false };
    return { hour: digits, advance: Number(digits) >= 2 };
  }

  if (digits.length === 2) {
    const val = Number(digits);
    if (val >= 1 && val <= 12) {
      return { hour: String(val), advance: true };
    }
    if (val === 0) return { hour: '0', advance: false };
  }

  const last = digits.slice(-1);
  if (last === '0') return { hour: '0', advance: false };
  return { hour: last, advance: Number(last) >= 2 };
}

export function sanitizeMinuteSegment(raw: string): { minute: string; advance: boolean } {
  const digits = raw.replace(/\D/g, '');
  if (!digits) return { minute: '', advance: false };

  if (digits.length === 1) {
    if (Number(digits) > 5) {
      return { minute: `0${digits}`, advance: true };
    }
    return { minute: digits, advance: false };
  }

  if (digits.length === 2) {
    const val = Number(digits);
    if (val <= 59) {
      return { minute: digits, advance: true };
    }
  }

  const last = digits.slice(-1);
  if (Number(last) > 5) {
    return { minute: `0${last}`, advance: true };
  }
  return { minute: last, advance: false };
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

export function hasTimeConflict(
  tasks: readonly RoutineTask[],
  candidate: Pick<RoutineTask, 'date' | 'timeStart' | 'timeEnd'>
): boolean {
  const start = parseTimeMinutes(candidate.timeStart);
  if (start === null) return false;
  const end = candidate.timeEnd
    ? parseTimeMinutes(candidate.timeEnd)
    : start + DEFAULT_TASK_DURATION_MINUTES;
  if (end === null || end <= start) return false;

  return tasks.some((task) => {
    if (task.date !== candidate.date || task.completed || task.archived || !task.timeStart) return false;
    const otherStart = parseTimeMinutes(task.timeStart);
    if (otherStart === null) return false;
    const otherEnd = task.timeEnd
      ? parseTimeMinutes(task.timeEnd)
      : otherStart + DEFAULT_TASK_DURATION_MINUTES;
    return otherEnd !== null && otherEnd > otherStart && start < otherEnd && otherStart < end;
  });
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

/** Builds positioned blocks for a timeline period, assigning side-by-side lanes for overlaps. */
export function buildTimelineBlocks(
  dayTasks: readonly RoutineTask[],
  period: TimelinePeriod = FULL_DAY_PERIOD
): TimelineBlock[] {
  const periodStart = Math.round(period.startHour * 60);
  const periodEnd = Math.round(period.endHour * 60);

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

export const MIN_CALENDAR_HOUR_HEIGHT = 36;
export const MAX_CALENDAR_HOUR_HEIGHT = 140;

export function calendarHourHeight(base: number, scale = 1): number {
  const height = Number.isFinite(base) ? base : CALENDAR_HOUR_HEIGHTS.Standard;
  const factor = Number.isFinite(scale) && scale > 0 ? scale : 1;
  return Math.round(Math.max(MIN_CALENDAR_HOUR_HEIGHT, Math.min(MAX_CALENDAR_HOUR_HEIGHT, height * factor)));
}

export interface SleepSchedule {
  bedtime: string;
  wakeTime: string;
}

export const DEFAULT_SLEEP_SCHEDULE: SleepSchedule = { bedtime: '23:00', wakeTime: '07:00' };
export const CALENDAR_DENSITIES = ['Compact', 'Standard', 'Expanded'] as const;
export type CalendarDensity = (typeof CALENDAR_DENSITIES)[number];

export const CALENDAR_HOUR_HEIGHTS: Record<CalendarDensity, number> = {
  Compact: 48,
  Standard: 60,
  Expanded: 90,
};

export function sleepDurationMinutes({ bedtime, wakeTime }: SleepSchedule): number | null {
  const start = parseTimeMinutes(bedtime);
  const end = parseTimeMinutes(wakeTime);
  if (start === null || end === null || start === end) return null;
  return (end - start + 1440) % 1440;
}

export function sleepSpansForDay(schedule: SleepSchedule): { start: number; end: number }[] {
  const start = parseTimeMinutes(schedule.bedtime);
  const end = parseTimeMinutes(schedule.wakeTime);
  if (start === null || end === null || start === end) return [];
  if (start < end) return [{ start, end }];
  return [...(end > 0 ? [{ start: 0, end }] : []), { start, end: 1440 }];
}

export function calendarSlotsFrom(start: number): { start: number; end: number }[] {
  const slots: { start: number; end: number }[] = [];
  for (let cursor = Math.max(0, Math.floor(start)); cursor < 1440;) {
    const end = Math.min(1440, (Math.floor(cursor / HALF_HOUR_MINUTES) + 1) * HALF_HOUR_MINUTES);
    slots.push({ start: cursor, end });
    cursor = end;
  }
  return slots;
}
