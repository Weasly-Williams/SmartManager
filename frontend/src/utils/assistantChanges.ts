import type { RoutineTask } from '../types/routine';

export type ProposalChange = {
  action: 'move' | 'archive'; id: string; date: string | null;
  start: string | null; end: string | null; reason: string;
};
export type Proposal = {
  message: string; changes: ProposalChange[]; snapshot: string;
  firstDay: string; lastDay: string; bedtime: string; wakeTime: string;
};

type Schedule = Pick<RoutineTask, 'date' | 'timeStart' | 'timeEnd' | 'archived'>;
export type AssistantUndo = { id: string; before: Schedule; after: Schedule }[];

export function scheduleContext(tasks: readonly RoutineTask[], firstDay: string, lastDay: string) {
  return tasks.filter((t) => !t.archived && t.date >= firstDay && t.date <= lastDay).map((t) => ({
    id: t.id, title: t.title, date: t.date, completed: t.completed, priority: t.priority ?? 'unspecified',
    start: t.timeStart, end: t.timeEnd,
  }));
}

function schedule(t: RoutineTask): Schedule {
  return { date: t.date, timeStart: t.timeStart, timeEnd: t.timeEnd, archived: !!t.archived };
}

function minutes(t: string) {
  return /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(t) ? Number(t.slice(0, 2)) * 60 + Number(t.slice(3)) : NaN;
}

function interval(start: string, end: string) {
  const from = minutes(start), to = end ? minutes(end) : Math.min(1440, from + 30);
  return { from, to };
}

function isoDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const time = Date.parse(value);
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value;
}

export function prepareAssistantChanges(
  tasks: readonly RoutineTask[],
  proposal: Proposal,
  window: { firstDay: string; lastDay: string; bedtime: string; wakeTime: string },
) {
  if (proposal.firstDay !== window.firstDay || proposal.lastDay !== window.lastDay ||
      proposal.bedtime !== window.bedtime || proposal.wakeTime !== window.wakeTime ||
      proposal.snapshot !== JSON.stringify(scheduleContext(tasks, window.firstDay, window.lastDay))) {
    throw new Error('Your schedule changed. Discard this proposal and ask again.');
  }
  const changes = new Map(proposal.changes.map((change) => [change.id, change]));
  if (changes.size !== proposal.changes.length || changes.size < 1 || changes.size > 3) {
    throw new Error('Choose one to three valid changes.');
  }
  const moved = new Set<string>();
  const undo: AssistantUndo = [];
  const next = tasks.map((task) => {
    const change = changes.get(task.id);
    if (!change) return task;
    changes.delete(task.id);
    if (task.archived || task.completed || !change.reason?.trim() ||
        task.date < window.firstDay || task.date > window.lastDay) throw new Error('This task can no longer be changed.');
    let updated: RoutineTask;
    if (change.action === 'archive' && task.priority === 'low' &&
        change.date === null && change.start === null && change.end === null) {
      updated = { ...task, archived: true };
    } else if (change.action === 'move' && task.priority !== 'high' && typeof change.date === 'string' &&
        isoDate(change.date) && change.date >= window.firstDay && change.date <= window.lastDay &&
        typeof change.start === 'string' && typeof change.end === 'string') {
      const old = interval(task.timeStart, task.timeEnd);
      const slot = interval(change.start, change.end);
      if ((!change.start && (change.end || task.timeStart)) ||
          (change.start && (!(slot.to > slot.from) || (!change.end && slot.from + 30 > 1440))) ||
          (task.timeStart && old.to - old.from !== slot.to - slot.from) ||
          (task.date === change.date && task.timeStart === change.start && task.timeEnd === change.end)) {
        throw new Error('The proposed time is invalid or changes the task duration.');
      }
      updated = { ...task, date: change.date, timeStart: change.start, timeEnd: change.end };
      moved.add(task.id);
    } else {
      throw new Error('This task is protected from that change.');
    }
    undo.push({ id: task.id, before: schedule(task), after: schedule(updated) });
    return updated;
  });
  if (changes.size) throw new Error('A proposed task no longer exists.');
  const bed = minutes(window.bedtime), wake = minutes(window.wakeTime);
  if (!Number.isFinite(bed) || !Number.isFinite(wake) || bed === wake) throw new Error('Check your sleep settings first.');
  const sleep = bed < wake ? [{ from: bed, to: wake }] : [{ from: 0, to: wake }, { from: bed, to: 1440 }];
  for (const task of next) {
    if (!moved.has(task.id) || !task.timeStart) continue;
    const slot = interval(task.timeStart, task.timeEnd);
    const overlaps = (other: { from: number; to: number }) => other.from < other.to && slot.from < other.to && other.from < slot.to;
    if (sleep.some(overlaps) || next.some((other) => other.id !== task.id &&
      other.date === task.date && !other.archived && !other.completed && other.timeStart &&
      overlaps(interval(other.timeStart, other.timeEnd)))) {
      throw new Error('Those selected changes overlap with sleep or another task. Review your selection.');
    }
  }
  return { next, undo };
}

export function undoAssistantChanges(tasks: readonly RoutineTask[], undo: AssistantUndo) {
  const byId = new Map(tasks.map((task) => [task.id, task]));
  for (const change of undo) {
    const task = byId.get(change.id);
    if (!task || JSON.stringify(schedule(task)) !== JSON.stringify(change.after)) {
      throw new Error('A task was moved, restored, or deleted since then. Undo would overwrite a newer change.');
    }
  }
  const reverse = new Map(undo.map((change) => [change.id, change.before]));
  return tasks.map((task) => {
    const previous = reverse.get(task.id);
    return previous ? { ...task, ...previous } : task;
  });
}
