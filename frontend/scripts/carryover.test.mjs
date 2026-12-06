import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { planCarryover, yesterdayLeftovers } from '../src/utils/carryover.ts';

const today = new Date(2026, 11, 7, 9, 2);
const sleep = { bedtime: '23:00', wakeTime: '07:00' };
const task = (id, date = '2026-12-06', extra = {}) => ({
  id, title: id, date, completed: false, rank: 0, createdAt: today.toISOString(),
  timeStart: '08:00', timeEnd: '08:30', ...extra,
});

describe('yesterday’s leftover tasks', () => {
  test('works across a month and year boundary and excludes done, archived, and older tasks', () => {
    const tasks = [task('ready', '2026-12-31'), task('done', '2026-12-31', { completed: true }),
      task('archived', '2026-12-31', { archived: true }), task('older', '2026-12-30'), task('today', '2027-01-01')];
    assert.deepEqual(yesterdayLeftovers(tasks, new Date(2027, 0, 1, 0, 5)).map((t) => t.id), ['ready']);
  });

  test('moves only selected tasks and keeps explicit priority ahead of the AI order', () => {
    const tasks = [
      task('low', undefined, { priority: 'low' }),
      task('a', undefined, { priority: 'medium' }),
      task('b', undefined, { priority: 'medium', timeEnd: '' }),
      task('high', undefined, { priority: 'high', timeEnd: '09:00' }),
      task('unchecked'), task('done', undefined, { completed: true }),
      task('fixed', '2026-12-07', { timeStart: '09:00', timeEnd: '10:00' }),
    ];
    const result = planCarryover(tasks, ['low', 'a', 'b', 'high', 'done', 'fixed'], today, sleep, ['low', 'b', 'a', 'high']);
    assert.equal(result.moved, 4);
    assert.equal(result.noSlot, 0);
    assert.deepEqual(result.next.slice(0, 4).map((t) => [t.date, t.timeStart, t.timeEnd]), [
      ['2026-12-07', '12:00', '12:30'], ['2026-12-07', '11:30', '12:00'],
      ['2026-12-07', '11:00', ''], ['2026-12-07', '10:00', '11:00'],
    ]);
    assert.deepEqual(result.next.slice(4), tasks.slice(4));
    assert.equal(tasks[0].date, '2026-12-06');
  });

  test('keeps untimed tasks untimed and puts an unfit timed task into today without an overlap', () => {
    const tasks = [task('timed'), task('untimed', undefined, { timeStart: '', timeEnd: '' })];
    const result = planCarryover(tasks, ['timed', 'untimed'], new Date(2026, 11, 7, 22, 45), sleep);
    assert.equal(result.noSlot, 1);
    assert.deepEqual(result.next.map((t) => [t.date, t.timeStart, t.timeEnd]), Array(2).fill(['2026-12-07', '', '']));
  });

  test('waits until the configured daytime sleep ends and handles missing AI order', () => {
    const tasks = [task('later', undefined, { rank: 1 }), task('first')];
    const result = planCarryover(tasks, ['later', 'first'], today, { bedtime: '09:00', wakeTime: '16:00' });
    assert.deepEqual(result.next.map((t) => t.timeStart), ['16:30', '16:00']);
  });
});
