import { useEffect, useMemo, useRef, useState } from 'react';
import {
  KeyboardAvoidingView,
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
} from '../components/Icons';
import { RoutineListView } from '../components/RoutineListView';
import { TimeSlotPickerModal } from '../components/TimeSlotPickerModal';
import { TimelineView } from '../components/TimelineView';
import { loadRoutines, saveRoutines } from '../storage/routineStorage';
import { COLORS } from '../theme/colors';
import type { RoutineTask, ViewMode } from '../types/routine';
import {
  MAX_ROUTINES,
  MAX_TITLE_LENGTH,
  WEEK_LENGTH,
  addDays,
  computeReorderedRanks,
  dateKey,
  formatDatePart,
  formatRangeLabel,
  formatSelectedDayHeading,
  formatTime12,
  getUpcomingDays,
  normalizeNoon,
  parseTimeMinutes,
  sameDay,
  sortDayTasks,
  validateTimeRange,
} from '../utils/schedule';

const apiUrl = (process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:3000').replace(
  /\/$/,
  ''
);

interface StatusFeedback {
  text: string;
  isError: boolean;
}

type ActiveTimeField = 'start' | 'end' | null;

export function UpcomingSevenDaysScreen() {
  const [today] = useState<Date>(() => normalizeNoon(new Date()));
  const [weekStart, setWeekStart] = useState<Date>(() => normalizeNoon(new Date()));
  const [selectedDate, setSelectedDate] = useState<Date>(() => normalizeNoon(new Date()));
  const [routines, setRoutines] = useState<RoutineTask[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [viewMode, setViewMode] = useState<ViewMode>('list');

  const [titleInput, setTitleInput] = useState('');
  const [timeStart, setTimeStart] = useState('');
  const [timeEnd, setTimeEnd] = useState('');
  const [activeTimeField, setActiveTimeField] = useState<ActiveTimeField>(null);
  const [feedback, setFeedback] = useState<StatusFeedback | null>({
    text: 'Loading tasks…',
    isError: false,
  });

  const [apiStatus, setApiStatus] = useState<string | null>(null);
  const [checkingApi, setCheckingApi] = useState(false);

  const titleInputRef = useRef<TextInput>(null);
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
  const completedCount = useMemo(
    () => dayTasks.filter((task) => task.completed).length,
    [dayTasks]
  );
  const isShowingTodayWindow = sameDay(weekStart, today) && sameDay(selectedDate, today);

  async function handleCheckApi() {
    setCheckingApi(true);
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);
    try {
      const apiRes = await fetch(`${apiUrl}/api/health`, { signal: controller.signal });
      if (!apiRes.ok) throw new Error('API health failed');
      const dbRes = await fetch(`${apiUrl}/api/health/db`, { signal: controller.signal });
      setApiStatus(
        dbRes.ok
          ? 'API & MySQL connected'
          : 'API online (MySQL unavailable)'
      );
    } catch {
      setApiStatus(`API unreachable (${apiUrl})`);
    } finally {
      clearTimeout(timeout);
      setCheckingApi(false);
    }
  }

  function handleAddTask() {
    if (!loaded) {
      setFeedback({ text: 'Wait for tasks to finish loading.', isError: true });
      return;
    }
    if (routines.length >= MAX_ROUTINES) {
      setFeedback({
        text: `The tracker is full (${MAX_ROUTINES} tasks). Delete one before adding another.`,
        isError: true,
      });
      return;
    }

    const trimmedTitle = titleInput.trim();
    if (!trimmedTitle) {
      setFeedback({ text: 'Enter a task title first.', isError: true });
      return;
    }

    const timeValidationError = validateTimeRange(timeStart, timeEnd);
    if (timeValidationError) {
      setFeedback({ text: timeValidationError, isError: true });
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
      timeStart,
      timeEnd,
    };

    persistNextRoutines((current) => [...current, newTask]);
    setTitleInput('');
    setTimeStart('');
    setTimeEnd('');
    setFeedback({ text: 'Task added.', isError: false });
  }

  function handleToggleTask(id: string) {
    persistNextRoutines((current) =>
      current.map((task) =>
        task.id === id ? { ...task, completed: !task.completed } : task
      )
    );
    setFeedback({ text: 'Task updated.', isError: false });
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

  function handleSelectTimeValue(value: string) {
    if (activeTimeField === 'start') {
      setTimeStart(value);
      // Clear an end time that is no longer after the newly selected start time.
      const startMin = parseTimeMinutes(value);
      const endMin = parseTimeMinutes(timeEnd);
      if (startMin === null || (endMin !== null && endMin <= startMin)) {
        setTimeEnd('');
      }
    } else if (activeTimeField === 'end') {
      setTimeEnd(value);
    }
  }

  function handlePrefillSlot(slotStart: string, slotEnd: string) {
    setTimeStart(slotStart);
    setTimeEnd(slotEnd);
    setFeedback({
      text: `Prefilled ${formatTime12(slotStart)}${slotEnd ? ` – ${formatTime12(slotEnd)}` : ''}. Enter a task title to add.`,
      isError: false,
    });
    titleInputRef.current?.focus();
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.topMetaRow}>
            <Text style={styles.brandLabel}>Smart Manager</Text>
            <Pressable
              accessibilityRole="button"
              disabled={checkingApi}
              style={({ pressed }) => [styles.apiPill, pressed && styles.pressed]}
              onPress={handleCheckApi}
            >
              <Text style={styles.apiPillText}>
                {checkingApi ? 'Checking API…' : apiStatus ?? 'Check API'}
              </Text>
            </Pressable>
          </View>

          <View style={styles.calendarCard}>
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
            </View>

            <View style={styles.todayRow}>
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
                      pressed && styles.pressed,
                    ]}
                    onPress={() => setSelectedDate(day)}
                  >
                    <Text
                      numberOfLines={1}
                      style={[styles.weekday, isSelected && styles.selectedTextSoft]}
                    >
                      {weekday}
                    </Text>
                    <Text style={[styles.dateNumber, isSelected && styles.selectedText]}>
                      {day.getDate()}
                    </Text>
                    <Text
                      numberOfLines={1}
                      style={[styles.dayBottom, isSelected && styles.selectedTextSoft]}
                    >
                      {doneCount}/{dayItems.length}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <View style={styles.detailsCard}>
              <View style={styles.detailsHead}>
                <View style={styles.detailsHeadText}>
                  <Text style={styles.detailsKicker}>
                    {sameDay(selectedDate, today) ? 'Today' : 'Selected Day'}
                  </Text>
                  <Text style={styles.detailsTitle}>
                    {formatSelectedDayHeading(selectedDate)}
                  </Text>
                  <Text style={styles.countText}>
                    {completedCount}/{dayTasks.length} completed
                  </Text>
                </View>

                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={
                    viewMode === 'list' ? 'Switch to calendar view' : 'Switch to list view'
                  }
                  style={({ pressed }) => [styles.viewToggle, pressed && styles.pressed]}
                  onPress={() =>
                    setViewMode((prev) => (prev === 'list' ? 'calendar' : 'list'))
                  }
                >
                  {viewMode === 'list' ? <CalendarIcon /> : <ListIcon />}
                  <Text style={styles.viewToggleText}>
                    {viewMode === 'list' ? 'Calendar' : 'List'}
                  </Text>
                </Pressable>
              </View>

              <View style={styles.form}>
                <TextInput
                  ref={titleInputRef}
                  value={titleInput}
                  onChangeText={setTitleInput}
                  maxLength={MAX_TITLE_LENGTH}
                  placeholder="Add a task for this day"
                  placeholderTextColor={COLORS.placeholder}
                  returnKeyType="done"
                  onSubmitEditing={handleAddTask}
                  accessibilityLabel="New task"
                  style={styles.titleInput}
                />

                <View style={styles.timeRow}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Select start time"
                    style={({ pressed }) => [styles.timeField, pressed && styles.pressed]}
                    onPress={() => setActiveTimeField('start')}
                  >
                    <Text style={styles.timeFieldLabel}>From</Text>
                    <Text style={[styles.timeFieldValue, !timeStart && styles.timeFieldEmpty]}>
                      {timeStart ? formatTime12(timeStart) : '30-min slot'}
                    </Text>
                  </Pressable>

                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Select end time"
                    style={({ pressed }) => [styles.timeField, pressed && styles.pressed]}
                    onPress={() => setActiveTimeField('end')}
                  >
                    <Text style={styles.timeFieldLabel}>To</Text>
                    <Text style={[styles.timeFieldValue, !timeEnd && styles.timeFieldEmpty]}>
                      {timeEnd ? formatTime12(timeEnd) : 'Optional'}
                    </Text>
                  </Pressable>
                </View>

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

              {feedback ? (
                <Text
                  accessibilityLiveRegion="polite"
                  style={[styles.statusText, feedback.isError && styles.statusError]}
                >
                  {feedback.text}
                </Text>
              ) : null}

              {viewMode === 'list' ? (
                <RoutineListView
                  tasks={dayTasks}
                  onToggle={handleToggleTask}
                  onEditTitle={handleEditTitle}
                  onMove={handleMoveTask}
                  onDelete={handleDeleteTask}
                />
              ) : (
                <TimelineView
                  tasks={dayTasks}
                  onToggleTask={handleToggleTask}
                  onSelectHalfHourSlot={handlePrefillSlot}
                />
              )}
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>

      <TimeSlotPickerModal
        visible={activeTimeField !== null}
        title={activeTimeField === 'end' ? 'Select End Time' : 'Select Start Time'}
        selectedValue={activeTimeField === 'end' ? timeEnd : timeStart}
        minMinutes={activeTimeField === 'end' ? parseTimeMinutes(timeStart) : null}
        onSelect={handleSelectTimeValue}
        onClose={() => setActiveTimeField(null)}
      />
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
  scrollContent: {
    paddingHorizontal: 14,
    paddingTop: 10,
    paddingBottom: 32,
    maxWidth: 960,
    width: '100%',
    alignSelf: 'center',
  },
  topMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
    paddingHorizontal: 4,
  },
  brandLabel: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.muted,
    letterSpacing: 0.4,
  },
  apiPill: {
    borderWidth: 1,
    borderColor: COLORS.line,
    backgroundColor: COLORS.white,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  apiPillText: {
    fontSize: 11,
    fontWeight: '600',
    color: COLORS.statusText,
  },
  calendarCard: {
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.cardBorder,
    borderRadius: 22,
    padding: 16,
    shadowColor: '#1f261c',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.05,
    shadowRadius: 20,
    elevation: 2,
  },
  toolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    marginBottom: 10,
  },
  iconBtn: {
    width: 38,
    height: 38,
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
    fontSize: 18,
    fontWeight: '800',
    color: COLORS.ink,
    letterSpacing: -0.4,
  },
  todayRow: {
    alignItems: 'center',
    marginBottom: 14,
  },
  todayBtn: {
    borderWidth: 1,
    borderColor: COLORS.line,
    backgroundColor: COLORS.white,
    height: 32,
    borderRadius: 10,
    paddingHorizontal: 14,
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
    paddingVertical: 10,
    paddingHorizontal: 2,
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 74,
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
  dayCardTodayOutline: {
    borderColor: COLORS.accentBorder,
  },
  weekday: {
    fontSize: 10,
    fontWeight: '700',
    color: COLORS.weekday,
  },
  dateNumber: {
    fontSize: 18,
    fontWeight: '700',
    color: COLORS.ink,
    marginVertical: 2,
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
    marginTop: 18,
    borderWidth: 1,
    borderColor: COLORS.line,
    borderRadius: 16,
    padding: 16,
    backgroundColor: COLORS.surface,
  },
  detailsHead: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 12,
  },
  detailsHeadText: {
    flex: 1,
  },
  detailsKicker: {
    color: COLORS.kicker,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1.2,
    textTransform: 'uppercase',
    marginBottom: 4,
  },
  detailsTitle: {
    fontSize: 19,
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
    height: 36,
    borderRadius: 10,
    paddingHorizontal: 12,
  },
  viewToggleText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.ink,
  },
  form: {
    marginTop: 16,
    marginBottom: 10,
    gap: 10,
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
  timeRow: {
    flexDirection: 'row',
    gap: 8,
  },
  timeField: {
    flex: 1,
    height: 38,
    borderWidth: 1,
    borderColor: COLORS.line,
    borderRadius: 9,
    paddingHorizontal: 10,
    backgroundColor: COLORS.white,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  timeFieldLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.muted,
  },
  timeFieldValue: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.ink,
  },
  timeFieldEmpty: {
    color: COLORS.placeholder,
    fontWeight: '500',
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
