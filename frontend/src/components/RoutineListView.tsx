import { useRef, useState, type ComponentRef } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useTheme, useThemeStyles } from '../theme/ThemeContext';
import type { ThemeColors } from '../theme/colors';
import type { RoutineTask } from '../types/routine';
import { isValidReminderOffset } from '../utils/notificationService';
import {
  EMPTY_TIME_PARTS,
  MAX_TITLE_LENGTH,
  formatTimeRange,
  fromTimeParts,
  toTimeParts,
  validateTimeRange,
  type TimeParts,
} from '../utils/schedule';
import {
  BellIcon,
  CheckIcon,
  ChevronDownIcon,
  ChevronUpIcon,
  PencilIcon,
  TrashIcon,
} from './Icons';
import { SegmentedTimeInput } from './SegmentedTimeInput';

interface RoutineListViewProps {
  tasks: readonly RoutineTask[];
  onToggle: (id: string) => void;
  onEditTask: (
    id: string,
    title: string,
    priority: RoutineTask['priority'],
    timeStart: string,
    timeEnd: string,
    reminderOffset?: number
  ) => void;
  onMove: (id: string, direction: -1 | 1) => void;
  onDelete: (id: string) => void;
}

function formatReminderLabel(offset: number): string {
  if (offset === 0) return 'At start';
  if (offset === 60) return '1h before';
  if (offset === 1440) return '1d before';
  return `${offset}m before`;
}

export function RoutineListView({
  tasks,
  onToggle,
  onEditTask,
  onMove,
  onDelete,
}: RoutineListViewProps) {
  const styles = useThemeStyles(createStyles);
  const { colors } = useTheme();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState('');
  const [draftPriority, setDraftPriority] = useState<RoutineTask['priority']>();
  const [draftHasTime, setDraftHasTime] = useState(false);
  const [draftStartParts, setDraftStartParts] = useState<TimeParts>(EMPTY_TIME_PARTS);
  const [draftEndParts, setDraftEndParts] = useState<TimeParts>(EMPTY_TIME_PARTS);
  const [draftReminderOffset, setDraftReminderOffset] = useState<number | undefined>();
  const [draftReminderInput, setDraftReminderInput] = useState('');
  const [editError, setEditError] = useState<string | null>(null);

  const editEndHourRef = useRef<ComponentRef<typeof TextInput>>(null);

  if (tasks.length === 0) {
    return <Text style={styles.empty}>No tasks for this day.</Text>;
  }

  function startEditing(task: RoutineTask) {
    const hasScheduledTime = Boolean(task.timeStart || task.timeEnd);
    setEditingId(task.id);
    setDraftTitle(task.title);
    setDraftPriority(task.priority);
    setDraftHasTime(hasScheduledTime);
    setDraftStartParts(task.timeStart ? toTimeParts(task.timeStart) : EMPTY_TIME_PARTS);
    setDraftEndParts(task.timeEnd ? toTimeParts(task.timeEnd) : EMPTY_TIME_PARTS);
    setDraftReminderOffset(task.reminderOffset);
    setDraftReminderInput(
      task.reminderOffset !== undefined ? String(task.reminderOffset) : ''
    );
    setEditError(null);
  }

  function cancelEditing() {
    setEditingId(null);
    setDraftTitle('');
    setDraftHasTime(false);
    setDraftStartParts(EMPTY_TIME_PARTS);
    setDraftEndParts(EMPTY_TIME_PARTS);
    setDraftReminderOffset(undefined);
    setDraftReminderInput('');
    setEditError(null);
  }

  function submitEdit(task: RoutineTask) {
    const trimmed = draftTitle.trim();
    if (!trimmed) {
      setEditError('Enter a task title.');
      return;
    }

    const startResult = fromTimeParts(draftHasTime ? draftStartParts : EMPTY_TIME_PARTS);
    if (!startResult.complete) {
      setEditError('Finish entering the From time (hour 1–12, minute 00–59, AM/PM).');
      return;
    }

    const endResult = fromTimeParts(draftHasTime ? draftEndParts : EMPTY_TIME_PARTS);
    if (!endResult.complete) {
      setEditError('Finish entering the To time (hour 1–12, minute 00–59, AM/PM).');
      return;
    }

    const timeValidationError = validateTimeRange(startResult.value, endResult.value);
    if (timeValidationError) {
      setEditError(timeValidationError);
      return;
    }

    if (startResult.value && draftReminderInput.trim() !== '') {
      const parsed = Number(draftReminderInput.trim());
      if (!isValidReminderOffset(parsed)) {
        setEditError('Reminder must be 0–1440 minutes.');
        return;
      }
    }

    const nextReminder = startResult.value ? draftReminderOffset : undefined;
    onEditTask(
      task.id,
      trimmed,
      draftPriority,
      startResult.value,
      endResult.value,
      nextReminder
    );
    cancelEditing();
  }

  return (
    <View style={styles.list}>
      {tasks.map((task, index) => {
        const isEditing = editingId === task.id;
        const timeRange = formatTimeRange(task.timeStart, task.timeEnd);
        const hasReminder =
          Boolean(task.timeStart) && task.reminderOffset !== undefined;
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
                  onSubmitEditing={() => submitEdit(task)}
                  accessibilityLabel={`Edit ${task.title}`}
                  style={styles.editInput}
                />

                <View style={styles.priorityRow}>
                  {([undefined, 'low', 'medium', 'high'] as const).map((priority) => (
                    <Pressable
                      key={priority ?? 'unset'}
                      accessibilityRole="button"
                      accessibilityLabel={priority ? priority + ' priority' : 'No priority'}
                      accessibilityState={{ selected: priority === draftPriority }}
                      onPress={() => setDraftPriority(priority)}
                      style={[
                        styles.priorityButton,
                        priority === draftPriority && styles.prioritySelected,
                      ]}
                    >
                      <Text style={styles.timeBadgeText}>
                        {priority ? priority[0].toUpperCase() + priority.slice(1) : 'None'}
                      </Text>
                    </Pressable>
                  ))}
                </View>

                <View style={styles.reminderEditGroup}>
                  <View style={styles.reminderHeader}>
                    <Text style={styles.reminderLabel}>
                      {draftHasTime ? 'Time' : 'No time scheduled'}
                    </Text>
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => {
                        if (draftHasTime) {
                          setDraftStartParts(EMPTY_TIME_PARTS);
                          setDraftEndParts(EMPTY_TIME_PARTS);
                          setDraftReminderOffset(undefined);
                          setDraftReminderInput('');
                        }
                        setDraftHasTime(!draftHasTime);
                        setEditError(null);
                      }}
                    >
                      <Text style={styles.clearReminderText}>
                        {draftHasTime ? 'Remove time' : 'Add time'}
                      </Text>
                    </Pressable>
                  </View>

                  {draftHasTime ? (
                    <View style={styles.timeBar}>
                      <SegmentedTimeInput
                        label="From"
                        parts={draftStartParts}
                        onChange={(parts) => {
                          setDraftStartParts(parts);
                          setEditError(null);
                        }}
                        onSubmit={() => editEndHourRef.current?.focus()}
                        accessibilityPrefix="Edit start time"
                      />
                      <View style={styles.timeDivider} />
                      <SegmentedTimeInput
                        label="To"
                        parts={draftEndParts}
                        onChange={(parts) => {
                          setDraftEndParts(parts);
                          setEditError(null);
                        }}
                        hourRef={editEndHourRef}
                        onSubmit={() => submitEdit(task)}
                        accessibilityPrefix="Edit end time"
                      />
                    </View>
                  ) : null}
                </View>

                {draftHasTime ? (
                  <View style={styles.reminderEditGroup}>
                    <View style={styles.reminderHeader}>
                      <Text style={styles.reminderLabel}>Remind (0–1440 min)</Text>
                      {draftReminderOffset !== undefined ? (
                        <Pressable
                          accessibilityRole="button"
                          onPress={() => {
                            setDraftReminderOffset(undefined);
                            setDraftReminderInput('');
                            setEditError(null);
                          }}
                        >
                          <Text style={styles.clearReminderText}>Clear</Text>
                        </Pressable>
                      ) : null}
                    </View>
                    <View style={styles.priorityRow}>
                      {([
                        [0, 'At start'],
                        [15, '15m'],
                        [60, '1h'],
                        [1440, '1d'],
                      ] as const).map(([mins, label]) => (
                        <Pressable
                          key={mins}
                          accessibilityRole="button"
                          accessibilityState={{ selected: draftReminderOffset === mins }}
                          onPress={() => {
                            if (draftReminderOffset === mins) {
                              setDraftReminderOffset(undefined);
                              setDraftReminderInput('');
                            } else {
                              setDraftReminderOffset(mins);
                              setDraftReminderInput(String(mins));
                            }
                            setEditError(null);
                          }}
                          style={[
                            styles.priorityButton,
                            draftReminderOffset === mins && styles.prioritySelected,
                          ]}
                        >
                          <Text style={styles.timeBadgeText}>{label}</Text>
                        </Pressable>
                      ))}
                      <TextInput
                        value={draftReminderInput}
                        onChangeText={(raw) => {
                          const digits = raw.replace(/\D/g, '');
                          setDraftReminderInput(digits);
                          setEditError(null);
                          if (!digits) {
                            setDraftReminderOffset(undefined);
                          } else {
                            const num = Number(digits);
                            setDraftReminderOffset(
                              isValidReminderOffset(num) ? num : undefined
                            );
                          }
                        }}
                        keyboardType="number-pad"
                        maxLength={4}
                        placeholder="Min"
                        placeholderTextColor={colors.placeholder}
                        accessibilityLabel="Custom reminder minutes"
                        style={styles.reminderInput}
                      />
                    </View>
                  </View>
                ) : null}

                {editError ? <Text style={styles.errorText}>{editError}</Text> : null}

                <View style={styles.editActions}>
                  <Pressable
                    accessibilityRole="button"
                    style={styles.saveBtn}
                    onPress={() => submitEdit(task)}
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
                    {task.priority && (
                      <Text style={styles.timeBadgeText}>
                        {task.priority[0].toUpperCase() + task.priority.slice(1)} priority
                      </Text>
                    )}
                    {timeRange || hasReminder ? (
                      <View style={styles.badgeRow}>
                        {timeRange ? (
                          <View style={styles.timeBadge}>
                            <Text style={styles.timeBadgeText}>{timeRange}</Text>
                          </View>
                        ) : null}
                        {hasReminder && task.reminderOffset !== undefined ? (
                          <View style={styles.reminderBadge}>
                            <BellIcon size={11} color={colors.accent} />
                            <Text style={styles.timeBadgeText}>
                              {formatReminderLabel(task.reminderOffset)}
                            </Text>
                          </View>
                        ) : null}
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
  priorityRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 4 },
  priorityButton: { minHeight: 36, justifyContent: 'center', paddingHorizontal: 7, backgroundColor: colors.surfaceMuted, borderWidth: 1, borderColor: colors.line, borderRadius: 6 },
  prioritySelected: { backgroundColor: colors.accentTint, borderColor: colors.accentBorder },
  reminderEditGroup: { gap: 4 },
  reminderHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  reminderLabel: { fontSize: 11, fontWeight: '700', color: colors.muted },
  clearReminderText: { fontSize: 11, fontWeight: '700', color: colors.accent },
  timeBar: {
    height: 44,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 9,
    backgroundColor: colors.surface,
    flexDirection: 'row',
    alignItems: 'center',
  },
  timeDivider: {
    width: 1,
    height: 22,
    backgroundColor: colors.line,
  },
  reminderInput: {
    minWidth: 56,
    height: 36,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 6,
    paddingHorizontal: 8,
    fontSize: 12,
    color: colors.ink,
    backgroundColor: colors.surface,
  },
  errorText: { fontSize: 11, color: colors.error, fontWeight: '600' },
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
  badgeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
  },
  timeBadge: {
    alignSelf: 'flex-start',
    backgroundColor: colors.accentTint,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  reminderBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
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