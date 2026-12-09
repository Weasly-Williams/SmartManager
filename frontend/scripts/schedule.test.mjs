import { prepareAssistantChanges, scheduleContext, undoAssistantChanges } from '../src/utils/assistantChanges.ts';
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import {
  EMPTY_TIME_PARTS,
  FULL_DAY_PERIOD,
  CALENDAR_HOUR_HEIGHTS,
  calendarSlotsFrom,
  calendarHourHeight,
  sleepDurationMinutes,
  sleepSpansForDay,
  HALF_HOUR_SLOTS,
  addDays,
  addThirtyMinutes,
  buildTimelineBlocks,
  computeReorderedRanks,
  dateKey,
  formatRangeLabel,
  formatTime12,
  formatTimeRange,
  fromTimeParts,
  getUpcomingDays,
  hasTimeConflict,
  normalizeNoon,
  parseFlexibleTimeInput,
  sanitizeHourSegment,
  sanitizeMinuteSegment,
  sortDayTasks,
  toTimeParts,
  validateTimeRange,
} from '../src/utils/schedule.ts';

describe('7-day upcoming view & half-hour schedule utilities', () => {
  test('getUpcomingDays returns 7 consecutive days starting from weekStart', () => {
    const start = normalizeNoon(new Date(2026, 11, 5)); // Dec 5, 2026
    const days = getUpcomingDays(start);

    assert.equal(days.length, 7);
    assert.equal(dateKey(days[0]), '2026-12-05');
    assert.equal(dateKey(days[6]), '2026-12-11');
  });

  test('formatRangeLabel formats same-month, cross-month, and cross-year windows', () => {
    const sameMonth = normalizeNoon(new Date(2026, 11, 5));
    assert.equal(formatRangeLabel(sameMonth, 'en-US'), 'December 5–11, 2026');

    const crossMonth = normalizeNoon(new Date(2026, 10, 29));
    assert.equal(formatRangeLabel(crossMonth, 'en-US'), 'Nov 29 – Dec 5, 2026');

    const crossYear = normalizeNoon(new Date(2026, 11, 28));
    assert.equal(formatRangeLabel(crossYear, 'en-US'), 'Dec 28, 2026 – Jan 3, 2027');
  });

  test('HALF_HOUR_SLOTS contains 48 half-hour increments covering 24 hours', () => {
    assert.equal(HALF_HOUR_SLOTS.length, 48);
    assert.deepEqual(HALF_HOUR_SLOTS[0], { value: '00:00', label: '12:00 AM', minutes: 0 });
    assert.deepEqual(HALF_HOUR_SLOTS[19], { value: '09:30', label: '9:30 AM', minutes: 570 });
    assert.deepEqual(HALF_HOUR_SLOTS[47], { value: '23:30', label: '11:30 PM', minutes: 1410 });
  });

  test('time formatting and validation enforce valid half-hour and ordered ranges', () => {
    assert.equal(formatTime12('00:00'), '12:00 AM');
    assert.equal(formatTime12('12:30'), '12:30 PM');
    assert.equal(formatTimeRange('09:00', '10:30'), '9:00 AM – 10:30 AM');
    assert.equal(formatTimeRange('09:00', ''), '9:00 AM');
    assert.equal(addThirtyMinutes('09:30'), '10:00');
    assert.equal(addThirtyMinutes('23:30'), '');

    assert.equal(validateTimeRange('', ''), null);
    assert.equal(validateTimeRange('09:00', ''), null);
    assert.equal(validateTimeRange('09:00', '09:30'), null);
    assert.ok(validateTimeRange('', '09:30'));
    assert.ok(validateTimeRange('10:00', '09:30'));
    assert.ok(validateTimeRange('10:00', '10:00'));
  });

  test('hasTimeConflict blocks overlapping active tasks on the same day', () => {
    const tasks = [
      { id: 'existing', date: '2026-12-05', timeStart: '09:00', timeEnd: '10:00', completed: false },
      { id: 'next-day', date: '2026-12-06', timeStart: '09:00', timeEnd: '10:00', completed: false },
      { id: 'done', date: '2026-12-05', timeStart: '10:00', timeEnd: '11:00', completed: true },
      { id: 'archived', date: '2026-12-05', timeStart: '10:00', timeEnd: '11:00', completed: false, archived: true },
    ];

    assert.equal(hasTimeConflict(tasks, { date: '2026-12-05', timeStart: '09:59', timeEnd: '10:30' }), true);
    assert.equal(hasTimeConflict(tasks, { date: '2026-12-05', timeStart: '10:00', timeEnd: '10:30' }), false);
    assert.equal(hasTimeConflict(tasks, { date: '2026-12-05', timeStart: '09:30', timeEnd: '10:00' }), true);
    assert.equal(hasTimeConflict(tasks, { date: '2026-12-06', timeStart: '10:00', timeEnd: '10:30' }), false);
    assert.equal(hasTimeConflict(tasks, { date: '2026-12-05', timeStart: '10:30', timeEnd: '' }), false);
  });

  test('sortDayTasks and computeReorderedRanks order and swap tasks cleanly', () => {
    const tasks = [
      {
        id: 'b',
        title: 'Second',
        date: '2026-12-05',
        completed: false,
        createdAt: '2026-12-05T10:00:00.000Z',
        rank: 2000,
        timeStart: '',
        timeEnd: '',
      },
      {
        id: 'a',
        title: 'First',
        date: '2026-12-05',
        completed: false,
        createdAt: '2026-12-05T09:00:00.000Z',
        rank: 1000,
        timeStart: '09:00',
        timeEnd: '09:30',
      },
      {
        id: 'other',
        title: 'Next day',
        date: '2026-12-06',
        completed: false,
        createdAt: '2026-12-05T09:00:00.000Z',
        rank: 500,
        timeStart: '',
        timeEnd: '',
      },
    ];

    const ordered = sortDayTasks(tasks, '2026-12-05');
    assert.deepEqual(ordered.map((t) => t.id), ['a', 'b']);

    const updates = computeReorderedRanks(ordered, 'b', -1);
    assert.ok(updates);
    const updatedTasks = ordered.map((t) =>
      updates.has(t.id) ? { ...t, rank: updates.get(t.id) } : t
    );
    assert.deepEqual(sortDayTasks(updatedTasks, '2026-12-05').map((t) => t.id), ['b', 'a']);
  });

  test('buildTimelineBlocks lays out a single 24-hour column, defaults to 30m, and assigns overlap lanes', () => {
    const tasks = [
      {
        id: 'cross',
        title: 'Morning Run',
        date: '2026-12-05',
        completed: false,
        createdAt: '2026-12-05T07:00:00.000Z',
        rank: 1,
        timeStart: '07:30',
        timeEnd: '08:30',
      },
      {
        id: 'overlap',
        title: 'Coffee',
        date: '2026-12-05',
        completed: true,
        createdAt: '2026-12-05T08:00:00.000Z',
        rank: 2,
        timeStart: '08:00',
        timeEnd: '',
      },
    ];

    const blocks = buildTimelineBlocks(tasks, FULL_DAY_PERIOD);
    assert.equal(blocks.length, 2);
    assert.equal(blocks[0].topMinutes, 450);
    assert.equal(blocks[0].durationMinutes, 60);
    assert.equal(blocks[1].topMinutes, 480);
    assert.equal(blocks[1].durationMinutes, 30);
    assert.equal(blocks[0].laneCount, 2);
    assert.equal(blocks[1].laneCount, 2);
    assert.notEqual(blocks[0].laneIndex, blocks[1].laneIndex);
  });

  test('parseFlexibleTimeInput parses 12h, 24h, and compact typed times', () => {
    assert.equal(parseFlexibleTimeInput(''), '');
    assert.equal(parseFlexibleTimeInput('   '), '');
    assert.equal(parseFlexibleTimeInput('9:00 AM'), '09:00');
    assert.equal(parseFlexibleTimeInput('9:30am'), '09:30');
    assert.equal(parseFlexibleTimeInput('9pm'), '21:00');
    assert.equal(parseFlexibleTimeInput('12:00 am'), '00:00');
    assert.equal(parseFlexibleTimeInput('12:30 pm'), '12:30');
    assert.equal(parseFlexibleTimeInput('14:30'), '14:30');
    assert.equal(parseFlexibleTimeInput('930'), '09:30');
    assert.equal(parseFlexibleTimeInput('930pm'), '21:30');
    assert.equal(parseFlexibleTimeInput('9'), '09:00');
    assert.equal(parseFlexibleTimeInput('13:00 pm'), null);
    assert.equal(parseFlexibleTimeInput('9:75'), null);
    assert.equal(parseFlexibleTimeInput('abc'), null);
  });

  test('segmented time helpers convert, constrain, and validate HH:MM AM/PM parts', () => {
    assert.deepEqual(toTimeParts(''), EMPTY_TIME_PARTS);
    assert.deepEqual(toTimeParts('00:00'), { hour: '12', minute: '00', meridiem: 'AM' });
    assert.deepEqual(toTimeParts('14:30'), { hour: '2', minute: '30', meridiem: 'PM' });

    assert.deepEqual(fromTimeParts(EMPTY_TIME_PARTS), { value: '', complete: true });
    assert.deepEqual(fromTimeParts({ hour: '12', minute: '30', meridiem: 'PM' }), {
      value: '12:30',
      complete: true,
    });
    assert.deepEqual(fromTimeParts({ hour: '12', minute: '00', meridiem: 'AM' }), {
      value: '00:00',
      complete: true,
    });
    assert.equal(fromTimeParts({ hour: '9', minute: '30', meridiem: '' }).complete, false);

    assert.deepEqual(sanitizeHourSegment('1'), { hour: '1', advance: false });
    assert.deepEqual(sanitizeHourSegment('12'), { hour: '12', advance: true });
    assert.deepEqual(sanitizeHourSegment('9'), { hour: '9', advance: true });
    assert.deepEqual(sanitizeHourSegment('125'), { hour: '5', advance: true });
    assert.deepEqual(sanitizeHourSegment('ab9'), { hour: '9', advance: true });

    assert.deepEqual(sanitizeMinuteSegment('3'), { minute: '3', advance: false });
    assert.deepEqual(sanitizeMinuteSegment('30'), { minute: '30', advance: true });
    assert.deepEqual(sanitizeMinuteSegment('7'), { minute: '07', advance: true });
    assert.deepEqual(sanitizeMinuteSegment('305'), { minute: '5', advance: false });
    assert.deepEqual(sanitizeMinuteSegment('309'), { minute: '09', advance: true });
  });

  test('addDays handles month boundaries accurately', () => {
    const jan30 = normalizeNoon(new Date(2026, 0, 30));
    assert.equal(dateKey(addDays(jan30, 7)), '2026-02-06');
  });
});

// Sleep settings use wall-clock minutes, not dates, so they wrap through midnight.
test('sleep spans and duration support overnight, midnight and daytime schedules', () => {
  const overnight = { bedtime: '23:15', wakeTime: '07:45' };
  assert.equal(sleepDurationMinutes(overnight), 510);
  assert.deepEqual(sleepSpansForDay(overnight), [{ start: 0, end: 465 }, { start: 1395, end: 1440 }]);
  assert.equal(sleepDurationMinutes({ bedtime: '22:00', wakeTime: '00:00' }), 120);
  assert.equal(sleepDurationMinutes({ bedtime: '07:00', wakeTime: '07:00' }), null);
  assert.deepEqual(sleepSpansForDay({ bedtime: '08:00', wakeTime: '15:15' }), [{ start: 480, end: 915 }]);
});

test('timeline starts at exact wake time without losing the regular half-hour grid', () => {
  const slots = calendarSlotsFrom(435);
  assert.deepEqual(slots.slice(0, 2), [{ start: 435, end: 450 }, { start: 450, end: 480 }]);
  assert.deepEqual(slots.at(-1), { start: 1410, end: 1440 });
  assert.equal(calendarSlotsFrom(0).length, 48);
  assert.ok(CALENDAR_HOUR_HEIGHTS.Compact < CALENDAR_HOUR_HEIGHTS.Standard);
  assert.ok(CALENDAR_HOUR_HEIGHTS.Standard < CALENDAR_HOUR_HEIGHTS.Expanded);
});

test('tasks crossing wake time are clipped, not lost; earlier tasks remain in full day', () => {
  const makeTask = (id, timeStart, timeEnd) => ({ id, title: id, timeStart, timeEnd, date: '2026-12-06', completed: false, createdAt: '2026-12-06T00:00:00Z', rank: 0 });
  const tasks = [makeTask('early', '05:30', '06:00'), makeTask('overlap', '07:00', '08:00')];
  const blocks = buildTimelineBlocks(tasks, { ...FULL_DAY_PERIOD, startHour: 437 / 60 });
  assert.deepEqual(blocks.map(({task, topMinutes, durationMinutes}) => [task.id, topMinutes, durationMinutes]), [['overlap', 0, 43]]);
  assert.equal(buildTimelineBlocks(tasks).length, 2);
});

test('pinch spacing is continuous, bounded, and ignores invalid input', () => {
  assert.equal(calendarHourHeight(60, 1.28), 77);
  assert.equal(calendarHourHeight(90, 0.8), 72);
  assert.equal(calendarHourHeight(60, 0.1), 36);
  assert.equal(calendarHourHeight(90, 3), 140);
  assert.equal(calendarHourHeight(NaN, NaN), 60);
});

const assistantWindow = { firstDay: '2026-12-06', lastDay: '2026-12-12', bedtime: '23:00', wakeTime: '07:00' };
const testRoutine = (id, start, end, priority) => ({ id, title: id, date: assistantWindow.firstDay,
  timeStart: start, timeEnd: end, priority, completed: false, createdAt: '2026-12-06T12:00:00Z', rank: 1 });
const assistantTasks = [testRoutine('reading', '09:00', '10:00', 'medium'), testRoutine('optional', '11:00', '12:00', 'low')];
const moveReading = { action: 'move', id: 'reading', date: assistantWindow.firstDay, start: '11:00', end: '12:00', reason: 'Move reading to a later hour.' };
const archiveOptional = { action: 'archive', id: 'optional', date: null, start: null, end: null, reason: 'Explicitly marked low priority.' };
const review = (changes, tasks = assistantTasks) => ({ ...assistantWindow, message: 'Review first.', changes,
  snapshot: JSON.stringify(scheduleContext(tasks, assistantWindow.firstDay, assistantWindow.lastDay)) });

describe('Assistant review, apply, and undo', () => {
  test('applies only selected changes and blocks a move that depends on an unselected archive', () => {
    const { next } = prepareAssistantChanges(assistantTasks, review([archiveOptional]), assistantWindow);
    assert.equal(next[0], assistantTasks[0]);
    assert.equal(next[1].archived, true);
    assert.equal(assistantTasks[1].archived, undefined);
    assert.throws(() => prepareAssistantChanges(assistantTasks, review([moveReading]), assistantWindow), /overlap/);
  });
  test('applies a safe combined batch and rolls back only its schedule fields', () => {
    const { next, undo } = prepareAssistantChanges(assistantTasks, review([moveReading, archiveOptional]), assistantWindow);
    assert.equal(next[0].timeStart, '11:00');
    assert.equal(next[1].archived, true);
    const withLaterEdit = [{ ...next[0], title: 'Renamed reading' }, next[1], testRoutine('new', '', '', 'high')];
    const restored = undoAssistantChanges(withLaterEdit, undo);
    assert.equal(restored[0].timeStart, '09:00');
    assert.equal(restored[0].title, 'Renamed reading');
    assert.equal(restored[1].archived, false);
    assert.equal(restored[2], withLaterEdit[2]);
    assert.throws(() => undoAssistantChanges([{ ...next[0], timeStart: '16:00', timeEnd: '17:00' }, next[1]], undo), /newer change/);
  });
  test('does not apply stale, high-priority, malformed, or sleep-overlapping proposals', () => {
    const changed = [{ ...assistantTasks[0], priority: 'high' }, assistantTasks[1]];
    assert.throws(() => prepareAssistantChanges(changed, review([moveReading]), assistantWindow), /schedule changed/);
    assert.throws(() => prepareAssistantChanges(changed, review([moveReading], changed), assistantWindow), /protected/);
    assert.throws(() => prepareAssistantChanges(assistantTasks, review([{ ...archiveOptional, id: 'reading' }]), assistantWindow), /protected/);
    assert.throws(() => prepareAssistantChanges(assistantTasks, review([{ ...moveReading, start: '12:00', end: '12:15' }]), assistantWindow), /duration/);
    assert.throws(() => prepareAssistantChanges(assistantTasks, review([{ ...moveReading, start: '06:30', end: '07:30' }]), assistantWindow), /overlap/);
    assert.throws(() => prepareAssistantChanges(assistantTasks, review([{ ...moveReading, start: 'bad', end: '' }]), assistantWindow), /invalid/);
  });
});

test('the seven day cards roll forward when today advances at midnight', () => {
  const before = getUpcomingDays(new Date(2026, 11, 31, 23, 59)).map(dateKey);
  const after = getUpcomingDays(new Date(2027, 0, 1, 0, 1)).map(dateKey);
  assert.deepEqual(after.slice(0, 6), before.slice(1));
  assert.equal(after.length, 7);
  assert.equal(after.at(-1), '2027-01-07');
});

test('untimed tasks stay out of the timeline and retain their day-list entry', () => {
  const untimed = testRoutine('day-only', '', '', 'low');
  const timed = testRoutine('timed', '09:00', '09:30', 'medium');
  assert.deepEqual(buildTimelineBlocks([untimed, timed]).map(({ task }) => task.id), ['timed']);
  assert.ok(sortDayTasks([untimed, timed], assistantWindow.firstDay).includes(untimed));
});

test('changing the sleep schedule invalidates an outstanding proposal', () => {
  const newSettings = { ...assistantWindow, wakeTime: '08:00' };
  assert.throws(() => prepareAssistantChanges(assistantTasks, review([archiveOptional]), newSettings), /schedule changed/);
});
