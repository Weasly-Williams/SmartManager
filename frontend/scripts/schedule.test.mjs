import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import {
  HALF_HOUR_SLOTS,
  TIMELINE_PERIODS,
  addDays,
  addThirtyMinutes,
  buildTimelineBlocks,
  computeReorderedRanks,
  dateKey,
  formatRangeLabel,
  formatTime12,
  formatTimeRange,
  getUpcomingDays,
  normalizeNoon,
  sortDayTasks,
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

  test('buildTimelineBlocks clips across 8-hour columns, defaults to 30m, and assigns overlap lanes', () => {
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

    const earlyBlocks = buildTimelineBlocks(tasks, TIMELINE_PERIODS[0]);
    assert.equal(earlyBlocks.length, 1);
    assert.equal(earlyBlocks[0].topMinutes, 450);
    assert.equal(earlyBlocks[0].durationMinutes, 30);

    const dayBlocks = buildTimelineBlocks(tasks, TIMELINE_PERIODS[1]);
    assert.equal(dayBlocks.length, 2);
    assert.equal(dayBlocks[0].topMinutes, 0);
    assert.equal(dayBlocks[0].durationMinutes, 30);
    assert.equal(dayBlocks[0].laneCount, 2);
    assert.equal(dayBlocks[1].laneCount, 2);
    assert.notEqual(dayBlocks[0].laneIndex, dayBlocks[1].laneIndex);
  });

  test('addDays handles month boundaries accurately', () => {
    const jan30 = normalizeNoon(new Date(2026, 0, 30));
    assert.equal(dateKey(addDays(jan30, 7)), '2026-02-06');
  });
});
