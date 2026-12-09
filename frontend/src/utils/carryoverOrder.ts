import type { RoutineTask } from '../types/routine';

export async function getCarryoverOrder(
  tasks: readonly RoutineTask[], api: string | undefined, request: typeof fetch = fetch, accountToken?: string,
): Promise<string[]> {
  if (!api || tasks.length < 2 || tasks.length > 50) return [];
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 7500);
  try {
    const response = await request(api + '/api/assistant/carryover-order', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(accountToken && api.startsWith('https:') ? { Authorization: `Bearer ${accountToken}` } : {}),
      },
      signal: controller.signal,
      body: JSON.stringify({ tasks: tasks.map(({ title, priority }) => ({ title, priority: priority ?? null })) }),
    });
    if (!response.ok) return [];
    const { order } = await response.json();
    if (!Array.isArray(order) || order.length !== tasks.length || new Set(order).size !== tasks.length ||
        !order.every((i) => Number.isInteger(i) && i >= 0 && i < tasks.length)) return [];
    return order.map((index) => tasks[index].id);
  } catch { return []; }
  finally { clearTimeout(timer); }
}
