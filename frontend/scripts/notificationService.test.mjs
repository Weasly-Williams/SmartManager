import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeReminderDate,
  didReminderScheduleChange,
  isReminderEligible,
  isValidReminderOffset,
} from '../src/utils/notificationHelpers.ts';

test('isValidReminderOffset accepts 0 to 1440 integer minutes and rejects out-of-range values', () => {
  assert.equal(isValidReminderOffset(0), true);
  assert.equal(isValidReminderOffset(15), true);
  assert.equal(isValidReminderOffset(60), true);
  assert.equal(isValidReminderOffset(1440), true);

  assert.equal(isValidReminderOffset(-1), false);
  assert.equal(isValidReminderOffset(1441), false);
  assert.equal(isValidReminderOffset(15.5), false);
  assert.equal(isValidReminderOffset(Number.NaN), false);
});

test('computeReminderDate calculates exact trigger timestamps including midnight rollovers', () => {
  const atStart = computeReminderDate('2026-12-07', '14:30', 0);
  assert.ok(atStart);
  assert.equal(atStart.getFullYear(), 2026);
  assert.equal(atStart.getMonth(), 11);
  assert.equal(atStart.getDate(), 7);
  assert.equal(atStart.getHours(), 14);
  assert.equal(atStart.getMinutes(), 30);

  const fifteenBefore = computeReminderDate('2026-12-07', '14:30', 15);
  assert.ok(fifteenBefore);
  assert.equal(fifteenBefore.getHours(), 14);
  assert.equal(fifteenBefore.getMinutes(), 15);

  // 60 minutes before 00:30 rolls back cleanly to 23:30 the previous day
  const crossMidnight = computeReminderDate('2026-12-07', '00:30', 60);
  assert.ok(crossMidnight);
  assert.equal(crossMidnight.getDate(), 6);
  assert.equal(crossMidnight.getHours(), 23);
  assert.equal(crossMidnight.getMinutes(), 30);

  // 1440 minutes (1 day) before rolls back exactly 24 hours
  const oneDayBefore = computeReminderDate('2026-12-07', '09:00', 1440);
  assert.ok(oneDayBefore);
  assert.equal(oneDayBefore.getDate(), 6);
  assert.equal(oneDayBefore.getHours(), 9);
  assert.equal(oneDayBefore.getMinutes(), 0);
});

test('computeReminderDate returns null for missing or invalid inputs', () => {
  assert.equal(computeReminderDate('', '09:00', 15), null);
  assert.equal(computeReminderDate('2026-12-07', '', 15), null);
  assert.equal(computeReminderDate('2026-12-07', '25:99', 15), null);
  assert.equal(computeReminderDate('2026-12-07', '09:00', -5), null);
  assert.equal(computeReminderDate('2026-12-07', '09:00', 2000), null);
});

test('isReminderEligible only allows active timed tasks with valid offsets', () => {
  const baseTask = {
    completed: false,
    archived: false,
    reminderOffset: 15,
    timeStart: '10:00',
  };

  assert.equal(isReminderEligible(baseTask), true);
  assert.equal(isReminderEligible({ ...baseTask, completed: true }), false);
  assert.equal(isReminderEligible({ ...baseTask, archived: true }), false);
  assert.equal(isReminderEligible({ ...baseTask, timeStart: '' }), false);
  assert.equal(isReminderEligible({ ...baseTask, reminderOffset: undefined }), false);
});

test('didReminderScheduleChange detects AI reschedules, edits, and status toggles', () => {
  const original = {
    date: '2026-12-07',
    timeStart: '10:00',
    title: 'Study OS',
    reminderOffset: 15,
    completed: false,
    archived: false,
  };

  assert.equal(didReminderScheduleChange(original, { ...original }), false);
  assert.equal(didReminderScheduleChange(original, { ...original, timeStart: '11:00' }), true);
  assert.equal(didReminderScheduleChange(original, { ...original, date: '2026-12-08' }), true);
  assert.equal(didReminderScheduleChange(original, { ...original, reminderOffset: 30 }), true);
  assert.equal(didReminderScheduleChange(original, { ...original, completed: true }), true);
});