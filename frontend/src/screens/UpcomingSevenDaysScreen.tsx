import { useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  CalendarIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  ListIcon,
  PlusIcon,
} from '../components/Icons';
import { AssistantChat } from '../components/AssistantChat';
import { RoutineListView } from '../components/RoutineListView';
import { SegmentedTimeInput } from '../components/SegmentedTimeInput';
import { TimelineView } from '../components/TimelineView';
import { loadRoutines, saveRoutines } from '../storage/routineStorage';
import { COLORS } from '../theme/colors';
import type { RoutineTask, ViewMode } from '../types/routine';
import {
  EMPTY_TIME_PARTS,
  MAX_ROUTINES,
  MAX_TITLE_LENGTH,
  WEEK_LENGTH,
  addDays,
  computeReorderedRanks,
  dateKey,
  formatDatePart,
  formatRangeLabel,
  formatSelectedDayHeading,
  fromTimeParts,
  getUpcomingDays,
  normalizeNoon,
  sameDay,
  sortDayTasks,
  toTimeParts,
  validateTimeRange,
  type TimeParts,
} from '../utils/schedule';

interface StatusFeedback {
  text: string;
  isError: boolean;
}

export function UpcomingSevenDaysScreen() {
  const [today] = useState<Date>(() => normalizeNoon(new Date()));
  const [weekStart, setWeekStart] = useState<Date>(() => normalizeNoon(new Date()));
  const [selectedDate, setSelectedDate] = useState<Date>(() => normalizeNoon(new Date()));
  const [routines, setRoutines] = useState<RoutineTask[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [viewMode, setViewMode] = useState<ViewMode>('calendar');
  const [isAddTaskOpen, setIsAddTaskOpen] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [titleInput, setTitleInput] = useState('');
  const [hasTime, setHasTime] = useState(false);
  const [timeStartParts, setTimeStartParts] = useState<TimeParts>(EMPTY_TIME_PARTS);
  const [timeEndParts, setTimeEndParts] = useState<TimeParts>(EMPTY_TIME_PARTS);
  const [feedback, setFeedback] = useState<StatusFeedback | null>({
    text: 'Loading tasks…',
    isError: false,
  });

  const titleInputRef = useRef<ComponentRef<typeof TextInput>>(null);
  const timeEndHourRef = useRef<ComponentRef<typeof TextInput>>(null);
  const writeQueueRef = useRef<Promise<void>>(Promise.resolve());

  useEffect(() => {
    let cancelled = false;

    loadRoutines()
      .then((items) => {
        if (cancelled) return;
        setRoutines(items);
        setLoaded(true);
        setFeedback(null);
      })
      .catch(() => {
        if (cancelled) return;
        setLoaded(true);
        setFeedback({
          text: 'Could not load saved tasks. Starting with a fresh list.',
          isError: true,
        });
      });

    return () => {
      cancelled = true;
    };
  }, []);

  function persistNextRoutines(updater: (current: RoutineTask[]) => RoutineTask[]) {
    setRoutines((prev) => {
      const next = updater(prev);
      writeQueueRef.current = writeQueueRef.current
        .then(() => saveRoutines(next))
        .catch(() => {
          setFeedback({
            text: 'Could not save changes locally.',
            isError: true,
          });
        });
      return next;
    });
  }

  const upcomingDays = useMemo(() => getUpcomingDays(weekStart, WEEK_LENGTH), [weekStart]);
  const selectedKey = dateKey(selectedDate);
  const dayTasks = useMemo(() => sortDayTasks(routines, selectedKey), [routines, selectedKey]);
  const isShowingTodayWindow = sameDay(weekStart, today) && sameDay(selectedDate, today);

  function handleAddTask() {
    if (!loaded) {
      setFormError('Wait for tasks to finish loading.');
      return;
    }
    if (routines.length >= MAX_ROUTINES) {
      setFormError(`The tracker is full (${MAX_ROUTINES} tasks). Delete one before adding another.`);
      return;
    }

    const trimmedTitle = titleInput.trim();
    if (!trimmedTitle) {
      setFormError('Enter a task title first.');
      return;
    }

    const startResult = fromTimeParts(hasTime ? timeStartParts : EMPTY_TIME_PARTS);
    if (!startResult.complete) {
      setFormError('Finish entering the From time (hour 1–12, minute 00–59, AM/PM).');
      return;
    }

    const endResult = fromTimeParts(hasTime ? timeEndParts : EMPTY_TIME_PARTS);
    if (!endResult.complete) {
      setFormError('Finish entering the To time (hour 1–12, minute 00–59, AM/PM).');
      return;
    }

    const timeValidationError = validateTimeRange(startResult.value, endResult.value);
    if (timeValidationError) {
      setFormError(timeValidationError);
      return;
    }

    const now = new Date();
    const newTask: RoutineTask = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      title: trimmedTitle,
      date: selectedKey,
      completed: false,
      createdAt: now.toISOString(),
      rank: now.getTime(),
      timeStart: startResult.value,
      timeEnd: endResult.value,
    };

    persistNextRoutines((current) => [...current, newTask]);
    closeAddTask();
    setFeedback({ text: 'Task added.', isError: false });
  }

  function handleToggleTask(id: string) {
    persistNextRoutines((current) =>
      current.map((task) =>
        task.id === id ? { ...task, completed: !task.completed } : task
      )
    );
    setFeedback((current) => current?.isError ? current : null);
  }

  function handleEditTitle(id: string, nextTitle: string) {
    persistNextRoutines((current) =>
      current.map((task) => (task.id === id ? { ...task, title: nextTitle } : task))
    );
    setFeedback({ text: 'Task saved.', isError: false });
  }

  function handleMoveTask(id: string, direction: -1 | 1) {
    const rankUpdates = computeReorderedRanks(dayTasks, id, direction);
    if (!rankUpdates) return;

    persistNextRoutines((current) =>
      current.map((task) => {
        const updatedRank = rankUpdates.get(task.id);
        return updatedRank !== undefined ? { ...task, rank: updatedRank } : task;
      })
    );
    setFeedback({ text: 'Task order saved.', isError: false });
  }

  function handleDeleteTask(id: string) {
    persistNextRoutines((current) => current.filter((task) => task.id !== id));
    setFeedback({ text: 'Task deleted.', isError: false });
  }

  function handleJumpToToday() {
    setWeekStart(today);
    setSelectedDate(today);
  }

  function handleShiftWeek(deltaDays: number) {
    const nextStart = addDays(weekStart, deltaDays);
    setWeekStart(nextStart);
    setSelectedDate(nextStart);
  }

  function handleClearTimes() {
    setTimeStartParts(EMPTY_TIME_PARTS);
    setTimeEndParts(EMPTY_TIME_PARTS);
  }

  function closeAddTask() {
    setIsAddTaskOpen(false);
    setTitleInput('');
    handleClearTimes();
    setHasTime(false);
    setFormError(null);
  }

  function handlePrefillSlot(slotStart: string, slotEnd: string) {
    setHasTime(true);
    setTimeStartParts(toTimeParts(slotStart));
    setTimeEndParts(slotEnd ? toTimeParts(slotEnd) : EMPTY_TIME_PARTS);
    setIsAddTaskOpen(true);
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        {viewMode !== 'assistant' && <View style={styles.calendarCard}>
          <View style={styles.toolbar}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Previous seven days"
              style={({ pressed }) => [styles.iconBtn, pressed && styles.pressed]}
              onPress={() => handleShiftWeek(-WEEK_LENGTH)}
            >
              <ChevronLeftIcon />
            </Pressable>

            <Text style={styles.rangeLabel}>{formatRangeLabel(weekStart)}</Text>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Next seven days"
              style={({ pressed }) => [styles.iconBtn, pressed && styles.pressed]}
              onPress={() => handleShiftWeek(WEEK_LENGTH)}
            >
              <ChevronRightIcon />
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Jump to today"
              disabled={isShowingTodayWindow}
              style={({ pressed }) => [
                styles.todayBtn,
                isShowingTodayWindow && styles.todayBtnActive,
                pressed && !isShowingTodayWindow && styles.pressed,
              ]}
              onPress={handleJumpToToday}
            >
              <Text
                style={[
                  styles.todayBtnText,
                  isShowingTodayWindow && styles.todayBtnTextActive,
                ]}
              >
                Today
              </Text>
            </Pressable>
          </View>

          <View style={styles.daysGrid}>
            {upcomingDays.map((day) => {
              const key = dateKey(day);
              const dayItems = routines.filter((item) => item.date === key);
              const doneCount = dayItems.filter((item) => item.completed).length;
              const allDone = dayItems.length > 0 && doneCount === dayItems.length;
              const isSelected = sameDay(day, selectedDate);
              const isToday = sameDay(day, today);
              const weekday = formatDatePart(day, { weekday: 'short' });

              return (
                <Pressable
                  key={key}
                  accessibilityRole="button"
                  accessibilityState={{ selected: isSelected }}
                  accessibilityLabel={`${formatDatePart(day, {
                    weekday: 'long',
                    month: 'long',
                    day: 'numeric',
                    year: 'numeric',
                  })}, ${doneCount} of ${dayItems.length} tasks complete${isToday ? ', today' : ''}`}
                  style={({ pressed }) => [
                    styles.dayCard,
                    isSelected && styles.dayCardSelected,
                    !isSelected && isToday && styles.dayCardTodayOutline,
                    allDone && styles.dayCardComplete,
                    allDone && isSelected && styles.dayCardCompleteSelected,
                    pressed && styles.pressed,
                  ]}
                  onPress={() => setSelectedDate(day)}
                >
                  <Text
                    numberOfLines={1}
                    style={[styles.weekday, allDone && styles.completeText, isSelected && styles.selectedTextSoft]}
                  >
                    {weekday}
                  </Text>
                  <Text style={[styles.dateNumber, allDone && styles.completeText, isSelected && styles.selectedText]}>
                    {day.getDate()}
                  </Text>
                  <Text
                    numberOfLines={1}
                    style={[styles.dayBottom, allDone && styles.completeText, isSelected && styles.selectedTextSoft]}
                  >
                    {dayItems.length ? doneCount + '/' + dayItems.length : ''}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <View style={styles.detailsCard}>
            {viewMode === 'list' ? (
              <View style={styles.listControls}>
                {viewMode === 'list' ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="New task"
                    accessibilityState={{ disabled: !loaded, expanded: isAddTaskOpen }}
                    disabled={!loaded}
                    onPress={() => setIsAddTaskOpen(true)}
                    style={({ pressed }) => [
                      styles.plusBtn,
                      !loaded && styles.addBtnDisabled,
                      pressed && styles.pressed,
                    ]}
                  >
                    <PlusIcon />
                  </Pressable>
                ) : null}
              </View>
            ) : null}

            {feedback ? (
              <Text
                accessibilityLiveRegion="polite"
                style={[styles.statusText, feedback.isError && styles.statusError]}
              >
                {feedback.text}
              </Text>
            ) : null}

            {viewMode === 'list' ? (
              <ScrollView style={styles.flex} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.listContent}>
                <RoutineListView
                  tasks={dayTasks}
                  onToggle={handleToggleTask}
                  onEditTitle={handleEditTitle}
                  onMove={handleMoveTask}
                  onDelete={handleDeleteTask}
                />
              </ScrollView>
            ) : (
              <TimelineView
                dayKey={selectedKey}
                tasks={dayTasks}
                onToggleTask={handleToggleTask}
                onSelectHalfHourSlot={handlePrefillSlot}
              />
            )}
          </View>
        </View>}
        {viewMode === 'assistant' && <AssistantChat />}
        <View style={styles.bottomNav}>
          {([['list', 'List'], ['calendar', 'Calendar'], ['assistant', 'Assistant']] as const).map(([mode, label]) => (
            <Pressable
              key={mode}
              accessibilityRole="tab"
              accessibilityState={{ selected: viewMode === mode }}
              onPress={() => setViewMode(mode)}
              style={({ pressed }) => [styles.navTab, viewMode === mode && styles.navTabSelected, pressed && styles.pressed]}
            >
              {mode === 'list' && <ListIcon />}
              {mode === 'calendar' && <CalendarIcon />}
              <Text style={[styles.navLabel, viewMode === mode && styles.navLabelSelected]}>{label}</Text>
            </Pressable>
          ))}
        </View>
      </KeyboardAvoidingView>

      <Modal
        animationType="fade"
        transparent
        visible={isAddTaskOpen}
        onRequestClose={closeAddTask}
        onShow={() => titleInputRef.current?.focus()}
      >
        <KeyboardAvoidingView
          style={styles.modalOverlay}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={closeAddTask}
            accessible={false}
            focusable={false}
          />
          <View style={styles.modalCard} accessibilityViewIsModal onAccessibilityEscape={closeAddTask}>
            <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.modalContent}>
              <View style={styles.modalHeader}>
                <View style={styles.detailsHeadText}>
                  <Text accessibilityRole="header" style={styles.detailsTitle}>Add task</Text>
                  <Text style={styles.countText}>{formatSelectedDayHeading(selectedDate)}</Text>
                </View>
                <Pressable
                  accessibilityRole="button"
                  onPress={closeAddTask}
                  style={({ pressed }) => [styles.cancelBtn, pressed && styles.pressed]}
                >
                  <Text style={styles.viewToggleText}>Cancel</Text>
                </Pressable>
              </View>
              <View style={styles.form}>
                <TextInput
                  ref={titleInputRef}
                  autoFocus={Platform.OS === 'web'}
                  value={titleInput}
                  onChangeText={setTitleInput}
                  maxLength={MAX_TITLE_LENGTH}
                  placeholder="Add a task for this day"
                  placeholderTextColor={COLORS.placeholder}
                  returnKeyType="done"
                  onSubmitEditing={handleAddTask}
                  accessibilityLabel="Task title"
                  style={styles.titleInput}
                />

                <View style={styles.timeGroup}>
                  <View style={styles.timeGroupHeader}>
                    <Text style={styles.timeGroupLabel}>{hasTime ? 'Time' : 'No time scheduled'}</Text>
                    <Pressable accessibilityRole="button" onPress={() => {
                      if (hasTime) handleClearTimes();
                      setHasTime(!hasTime);
                      setFormError(null);
                    }}>
                      <Text style={styles.clearTimeText}>{hasTime ? 'Remove time' : 'Add time'}</Text>
                    </Pressable>
                  </View>
                  {hasTime && <View style={styles.timeBar}>
                    <SegmentedTimeInput
                      label="From"
                      parts={timeStartParts}
                      onChange={setTimeStartParts}
                      onSubmit={() => timeEndHourRef.current?.focus()}
                      accessibilityPrefix="Start time"
                    />

                    <View style={styles.timeDivider} />

                    <SegmentedTimeInput
                      label="To"
                      parts={timeEndParts}
                      onChange={setTimeEndParts}
                      hourRef={timeEndHourRef}
                      onSubmit={handleAddTask}
                      accessibilityPrefix="End time"
                    />
                  </View>}
                </View>

                {formError ? (
                  <Text accessibilityRole="alert" style={[styles.statusText, styles.statusError]}>
                    {formError}
                  </Text>
                ) : null}

                <Pressable
                  accessibilityRole="button"
                  disabled={!loaded}
                  style={({ pressed }) => [
                    styles.addBtn,
                    !loaded && styles.addBtnDisabled,
                    pressed && styles.pressed,
                  ]}
                  onPress={handleAddTask}
                >
                  <Text style={styles.addBtnText}>Add Task</Text>
                </Pressable>
              </View>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: COLORS.bg,
  },
  flex: {
    flex: 1,
  },
  calendarCard: {
    flex: 1,
    minHeight: 0,
    width: '100%',
    maxWidth: 960,
    alignSelf: 'center',
    paddingHorizontal: 6,
    backgroundColor: COLORS.surface,
  },
  listContent: { paddingBottom: 12 },
  bottomNav: { flexDirection: 'row', borderTopWidth: 1, borderTopColor: COLORS.line, backgroundColor: COLORS.surface, paddingHorizontal: 8, paddingVertical: 4, gap: 4 },
  navTab: { flex: 1, minHeight: 44, flexDirection: 'row', gap: 5, justifyContent: 'center', alignItems: 'center', borderRadius: 9 },
  navTabSelected: { backgroundColor: COLORS.accentTint },
  navLabel: { color: COLORS.ink, fontSize: 13, fontWeight: '600' },
  navLabelSelected: { color: COLORS.error, fontWeight: '800' },
  toolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 4,
    marginBottom: 4,
  },
  iconBtn: {
    width: 36,
    height: 36,
    borderWidth: 1,
    borderColor: COLORS.line,
    borderRadius: 11,
    backgroundColor: COLORS.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rangeLabel: {
    flex: 1,
    textAlign: 'center',
    fontSize: 14,
    fontWeight: '800',
    color: COLORS.ink,
    letterSpacing: -0.4,
  },
  plusBtn: {
    width: 36,
    height: 36,
    borderRadius: 9,
    backgroundColor: COLORS.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  todayBtn: {
    borderWidth: 1,
    borderColor: COLORS.line,
    backgroundColor: COLORS.white,
    height: 36,
    borderRadius: 8,
    paddingHorizontal: 7,
    justifyContent: 'center',
    alignItems: 'center',
  },
  todayBtnActive: {
    backgroundColor: COLORS.surfaceMuted,
  },
  todayBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.ink,
  },
  todayBtnTextActive: {
    color: COLORS.muted,
  },
  daysGrid: {
    flexDirection: 'row',
    gap: 5,
  },
  dayCard: {
    flex: 1,
    minWidth: 0,
    borderWidth: 1,
    borderColor: COLORS.borderSoft,
    borderRadius: 12,
    backgroundColor: COLORS.surfaceMuted,
    paddingVertical: 3,
    paddingHorizontal: 1,
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 48,
  },
  dayCardSelected: {
    backgroundColor: COLORS.accent,
    borderColor: COLORS.accent,
    shadowColor: COLORS.accent,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.25,
    shadowRadius: 10,
    elevation: 3,
  },
  dayCardComplete: {
    backgroundColor: '#dff4e6',
    borderColor: '#8cc5a0',
  },
  dayCardCompleteSelected: {
    backgroundColor: '#237247',
    borderColor: '#237247',
    shadowColor: '#237247',
  },
  completeText: {
    color: '#215c39',
  },
  dayCardTodayOutline: {
    borderColor: COLORS.accentBorder,
  },
  weekday: {
    fontSize: 10,
    fontWeight: '700',
    color: COLORS.weekday,
  },
  dateNumber: {
    fontSize: 15,
    fontWeight: '700',
    color: COLORS.ink,
    marginVertical: 0,
  },
  dayBottom: {
    fontSize: 9,
    fontWeight: '700',
    color: COLORS.subMuted,
  },
  selectedText: {
    color: COLORS.white,
  },
  selectedTextSoft: {
    color: 'rgba(255, 255, 255, 0.88)',
  },
  detailsCard: {
    flex: 1,
    minHeight: 0,
    paddingTop: 4,
  },
  detailsHeadText: {
    flex: 1,
  },
  listControls: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    alignItems: 'center',
    gap: 6,
    marginBottom: 3,
  },
  detailsTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: COLORS.ink,
    letterSpacing: -0.3,
  },
  countText: {
    color: COLORS.muted,
    fontSize: 12,
    fontWeight: '700',
    marginTop: 2,
  },
  viewToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderColor: COLORS.line,
    backgroundColor: COLORS.white,
    height: 34,
    borderRadius: 8,
    paddingHorizontal: 7,
  },
  viewToggleText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.ink,
  },
  modalOverlay: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: 'rgba(32, 36, 31, 0.46)',
    padding: 16,
  },
  modalCard: {
    width: '100%',
    maxWidth: 420,
    maxHeight: '100%',
    borderRadius: 20,
    backgroundColor: COLORS.surface,
    overflow: 'hidden',
  },
  modalContent: {
    padding: 16,
    gap: 16,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  cancelBtn: {
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  form: {
    gap: 12,
  },
  titleInput: {
    height: 44,
    borderWidth: 1,
    borderColor: COLORS.line,
    borderRadius: 11,
    paddingHorizontal: 14,
    fontSize: 14,
    color: COLORS.ink,
    backgroundColor: COLORS.white,
  },
  timeGroup: {
    gap: 5,
  },
  timeGroupHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 2,
  },
  timeGroupLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.muted,
  },
  clearTimeText: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.accent,
  },
  timeBar: {
    height: 44,
    borderWidth: 1,
    borderColor: COLORS.line,
    borderRadius: 11,
    backgroundColor: COLORS.white,
    flexDirection: 'row',
    alignItems: 'center',
  },
  timeDivider: {
    width: 1,
    height: 22,
    backgroundColor: COLORS.line,
  },
  addBtn: {
    height: 44,
    borderRadius: 11,
    backgroundColor: COLORS.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addBtnDisabled: {
    opacity: 0.6,
  },
  addBtnText: {
    color: COLORS.white,
    fontSize: 13,
    fontWeight: '700',
  },
  statusText: {
    fontSize: 12,
    color: COLORS.statusText,
    marginBottom: 6,
  },
  statusError: {
    color: COLORS.error,
  },
  pressed: {
    opacity: 0.78,
  },
});
