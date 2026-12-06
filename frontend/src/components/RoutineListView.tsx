import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useThemeStyles } from '../theme/ThemeContext';
import type { ThemeColors } from '../theme/colors';
import type { RoutineTask } from '../types/routine';
import { MAX_TITLE_LENGTH, formatTimeRange } from '../utils/schedule';
import {
  CheckIcon,
  ChevronDownIcon,
  ChevronUpIcon,
  PencilIcon,
  TrashIcon,
} from './Icons';

interface RoutineListViewProps {
  tasks: readonly RoutineTask[];
  onToggle: (id: string) => void;
  onEditTask: (id: string, title: string, priority: RoutineTask['priority']) => void;
  onMove: (id: string, direction: -1 | 1) => void;
  onDelete: (id: string) => void;
}

export function RoutineListView({
  tasks,
  onToggle,
  onEditTask,
  onMove,
  onDelete,
}: RoutineListViewProps) {
  const styles = useThemeStyles(createStyles);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState('');
  const [draftPriority, setDraftPriority] = useState<RoutineTask['priority']>();

  if (tasks.length === 0) {
    return <Text style={styles.empty}>No tasks for this day.</Text>;
  }

  function startEditing(task: RoutineTask) {
    setEditingId(task.id);
    setDraftTitle(task.title);
    setDraftPriority(task.priority);
  }

  function cancelEditing() {
    setEditingId(null);
    setDraftTitle('');
  }

  function submitEdit(taskId: string) {
    const trimmed = draftTitle.trim();
    if (!trimmed) return;
    onEditTask(taskId, trimmed, draftPriority);
    setEditingId(null);
    setDraftTitle('');
  }

  return (
    <View style={styles.list}>
      {tasks.map((task, index) => {
        const isEditing = editingId === task.id;
        const timeRange = formatTimeRange(task.timeStart, task.timeEnd);
        const isFirst = index === 0;
        const isLast = index === tasks.length - 1;

        return (
          <View
            key={task.id}
            style={[styles.item, index === 0 && styles.itemFirst]}
          >
            <Text style={styles.number}>{index + 1}.</Text>

            {isEditing ? (
              <View style={styles.editContainer}>
                <TextInput
                  value={draftTitle}
                  onChangeText={setDraftTitle}
                  maxLength={MAX_TITLE_LENGTH}
                  autoFocus
                  returnKeyType="done"
                  onSubmitEditing={() => submitEdit(task.id)}
                  accessibilityLabel={`Edit ${task.title}`}
                  style={styles.editInput}
                />
                <View style={styles.priorityRow}>
                  {([undefined, 'low', 'medium', 'high'] as const).map((priority) => (
                    <Pressable key={priority ?? 'unset'} accessibilityRole="button"
                      accessibilityLabel={priority ? priority + ' priority' : 'No priority'}
                      accessibilityState={{ selected: priority === draftPriority }}
                      onPress={() => setDraftPriority(priority)}
                      style={[styles.priorityButton, priority === draftPriority && styles.prioritySelected]}>
                      <Text style={styles.timeBadgeText}>{priority ? priority[0].toUpperCase() + priority.slice(1) : 'None'}</Text>
                    </Pressable>
                  ))}
                </View>
                <View style={styles.editActions}>
                  <Pressable
                    accessibilityRole="button"
                    style={styles.saveBtn}
                    onPress={() => submitEdit(task.id)}
                  >
                    <Text style={styles.saveBtnText}>Save</Text>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    style={styles.cancelBtn}
                    onPress={cancelEditing}
                  >
                    <Text style={styles.cancelBtnText}>Cancel</Text>
                  </Pressable>
                </View>
              </View>
            ) : (
              <>
                <Pressable
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: task.completed }}
                  accessibilityLabel={`Toggle ${task.title}`}
                  style={styles.mainTouchable}
                  onPress={() => onToggle(task.id)}
                >
                  <View style={[styles.checkbox, task.completed && styles.checkboxChecked]}>
                    {task.completed ? <CheckIcon /> : null}
                  </View>
                  <View style={styles.textWrap}>
                    <Text style={[styles.title, task.completed && styles.titleDone]}>
                      {task.title}
                    </Text>
                    {task.priority && <Text style={styles.timeBadgeText}>{task.priority[0].toUpperCase() + task.priority.slice(1)} priority</Text>}
                    {timeRange ? (
                      <View style={styles.timeBadge}>
                        <Text style={styles.timeBadgeText}>{timeRange}</Text>
                      </View>
                    ) : null}
                  </View>
                </Pressable>

                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Edit ${task.title}`}
                  style={({ pressed }) => [styles.iconActionBtn, pressed && styles.iconPressed]}
                  onPress={() => startEditing(task)}
                >
                  <PencilIcon />
                </Pressable>

                <View style={styles.rankActions}>
                  <Pressable
                    disabled={isFirst}
                    accessibilityRole="button"
                    accessibilityLabel={`Move ${task.title} up`}
                    style={[styles.rankBtn, isFirst && styles.rankBtnDisabled]}
                    onPress={() => onMove(task.id, -1)}
                  >
                    <ChevronUpIcon />
                  </Pressable>
                  <Pressable
                    disabled={isLast}
                    accessibilityRole="button"
                    accessibilityLabel={`Move ${task.title} down`}
                    style={[styles.rankBtn, isLast && styles.rankBtnDisabled]}
                    onPress={() => onMove(task.id, 1)}
                  >
                    <ChevronDownIcon />
                  </Pressable>
                </View>

                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Delete ${task.title}`}
                  style={({ pressed }) => [styles.deleteBtn, pressed && styles.deletePressed]}
                  onPress={() => onDelete(task.id)}
                >
                  <TrashIcon />
                </Pressable>
              </>
            )}
          </View>
        );
      })}
    </View>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  priorityRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 4 },
  priorityButton: { minHeight: 36, justifyContent: 'center', paddingHorizontal: 7, backgroundColor: colors.surfaceMuted, borderWidth: 1, borderColor: colors.line, borderRadius: 6 },
  prioritySelected: { backgroundColor: colors.accentTint, borderColor: colors.accentBorder },
  list: {
    marginTop: 4,
  },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 12,
    borderTopWidth: 1,
    borderTopColor: colors.line,
  },
  itemFirst: {
    borderTopWidth: 0,
  },
  number: {
    width: 24,
    textAlign: 'center',
    color: colors.muted,
    fontSize: 13,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  mainTouchable: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minWidth: 0,
  },
  checkbox: {
    width: 20,
    height: 20,
    borderRadius: 5,
    borderWidth: 1.5,
    borderColor: colors.muted,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface,
  },
  checkboxChecked: {
    backgroundColor: colors.accent,
    borderColor: colors.accent,
  },
  textWrap: {
    flex: 1,
    gap: 4,
    minWidth: 0,
  },
  title: {
    fontSize: 14,
    color: colors.ink,
    lineHeight: 19,
  },
  titleDone: {
    color: colors.muted,
    textDecorationLine: 'line-through',
  },
  timeBadge: {
    alignSelf: 'flex-start',
    backgroundColor: colors.accentTint,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  timeBadgeText: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.accent,
  },
  editContainer: {
    flex: 1,
    gap: 8,
  },
  editInput: {
    height: 38,
    borderWidth: 1,
    borderColor: colors.accent,
    borderRadius: 8,
    paddingHorizontal: 10,
    fontSize: 14,
    color: colors.ink,
    backgroundColor: colors.surface,
  },
  editActions: {
    flexDirection: 'row',
    gap: 6,
  },
  saveBtn: {
    backgroundColor: colors.accent,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  saveBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.white,
  },
  cancelBtn: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  cancelBtnText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.ink,
  },
  iconActionBtn: {
    width: 30,
    height: 30,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconPressed: {
    backgroundColor: colors.surfaceHover,
  },
  rankActions: {
    gap: 2,
  },
  rankBtn: {
    width: 28,
    height: 24,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 7,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rankBtnDisabled: {
    opacity: 0.35,
  },
  deleteBtn: {
    width: 32,
    height: 32,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  deletePressed: {
    backgroundColor: colors.errorTint,
  },
  empty: {
    color: colors.muted,
    fontSize: 13,
    marginTop: 12,
  },
});
