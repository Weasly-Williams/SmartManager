
/**
 * A task's scheduled interval. Start and end values must use the same numeric
 * time scale (for example, minutes since midnight); this type does not include
 * a date, so callers should only compare tasks scheduled for the same day.
 */
export interface Task {
    startTime: number;
    endTime: number;
}

/**
 * Returns whether any two valid task intervals overlap.
 *
 * Intervals are treated as half-open ranges: a task ending exactly when
 * another starts is not a conflict. Tasks with non-finite times or an end
 * time that is not after the start are ignored. Each valid pair is checked
 * once, so the comparison takes O(n^2) time and does not change the input list.
 */
export function timeConflict(taskList: Task[]): boolean {
    for (let i = 0; i < taskList.length; i++) {
        const task1 = taskList[i];
        // Ignore invalid intervals so they cannot create false conflicts.
        if (!Number.isFinite(task1.startTime) || !Number.isFinite(task1.endTime) ||
            task1.endTime <= task1.startTime) continue;

        for (let j = i + 1; j < taskList.length; j++) {
            const task2 = taskList[j];

            // The same validation applies to the other interval in this pair.
            if (!Number.isFinite(task2.startTime) || !Number.isFinite(task2.endTime) ||
                task2.endTime <= task2.startTime) continue;

            // Each interval must start before the other interval ends.
            if (
                task1.startTime < task2.endTime &&
                task2.startTime < task1.endTime
            ) {
                return true;
            }
        }
    }

    return false;
}
