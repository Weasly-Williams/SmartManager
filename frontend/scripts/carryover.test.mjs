import { getCarryoverOrder } from '../src/utils/carryoverOrder.ts';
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

test('a confirmed carryover moves each chosen ID only once and never moves an older task', () => {
  const tasks = [task('selected'), task('older', '2026-12-05'), task('already-today', '2026-12-07')];
  const result = planCarryover(tasks, ['selected', 'selected', 'older', 'already-today'], today, sleep);
  assert.equal(result.moved, 1);
  assert.equal(result.next[0].date, '2026-12-07');
  assert.equal(result.next[1], tasks[1]);
  assert.equal(result.next[2], tasks[2]);
});

test('archived tasks do not reserve time for carryover', () => {
  const tasks = [task('move'), task('archived', '2026-12-07', { archived: true, timeStart: '09:15', timeEnd: '10:15' })];
  assert.equal(planCarryover(tasks, ['move'], today, sleep).next[0].timeStart, '09:15');
});

test('ordering sends only titles and priority and maps model indexes back to selected IDs', async () => {
  const selected = [task('a'), task('b', undefined, { priority: 'high' })];
  const request = async (url, init) => {
    assert.equal(url, 'http://test.invalid/api/assistant/carryover-order');
    assert.equal(init.method, 'POST');
    assert.deepEqual(JSON.parse(init.body), { tasks: [{ title: 'a', priority: null }, { title: 'b', priority: 'high' }] });
    return Response.json({ order: [1, 0] });
  };
  assert.deepEqual(await getCarryoverOrder(selected, 'http://test.invalid', request), ['b', 'a']);
});

test('invalid AI order and a network error both fall back to local ordering', async () => {
  const selected = [task('a'), task('b')];
  for (const order of [[0, 0], [0, 2], [0], ['0', 1]]) {
    assert.deepEqual(await getCarryoverOrder(selected, 'http://test.invalid', async () => Response.json({ order })), []);
  }
  assert.deepEqual(await getCarryoverOrder(selected, 'http://test.invalid', async () => { throw new Error('offline'); }), []);
});

test('carryover sends an account token only to an HTTPS backend', async () => {
  const selected = [task('a'), task('b')];
  for (const [url, expected] of [['https://test.invalid', 'Bearer test-token'], ['http://localhost:3000', null]]) {
    const request = async (_url, init) => {
      assert.equal(new Headers(init.headers).get('Authorization'), expected);
      return Response.json({ order: [0, 1] });
    };
    assert.deepEqual(await getCarryoverOrder(selected, url, request, 'test-token'), ['a', 'b']);
  }
});

test('a single timed leftover or an unset URL does not call the provider', async () => {
  let calls = 0;
  const request = async () => { calls++; return Response.json({ order: [] }); };
  assert.deepEqual(await getCarryoverOrder([task('a')], 'http://test.invalid', request), []);
  assert.deepEqual(await getCarryoverOrder([task('a'), task('b')], '', request), []);
  assert.equal(calls, 0);
});
