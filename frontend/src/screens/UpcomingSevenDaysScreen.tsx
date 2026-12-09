import { useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import {
  AppState,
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
  AssistantIcon,
  CalendarIcon,
  ListIcon,
  PersonIcon,
  PlusIcon,
} from '../components/Icons';
import { AssistantChat } from '../components/AssistantChat';
import { LeftoverTasksModal } from '../components/LeftoverTasksModal';
import { loadLeftoverReview, saveLeftoverReview } from '../storage/carryoverStorage';
import { API_URL } from '../services/apiUrl';
import { getCarryoverOrder } from '../utils/carryoverOrder';
import { planCarryover, yesterdayLeftovers } from '../utils/carryover';
import { prepareAssistantChanges, undoAssistantChanges, type AssistantUndo, type Proposal } from '../utils/assistantChanges';
import { loadCalendarPreferences } from '../storage/calendarPreferences';
import { RoutineListView } from '../components/RoutineListView';
import { SegmentedTimeInput } from '../components/SegmentedTimeInput';
import { TimelineView } from '../components/TimelineView';
import { loadRoutines, saveRoutines } from '../storage/routineStorage';
import { routineStorageScopeFor } from '../storage/routineStorageKey';
import type { AppSession } from '../storage/authSession';
import { useTheme, useThemeStyles, type ThemeMode } from '../theme/ThemeContext';
import type { ThemeColors } from '../theme/colors';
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
  formatSelectedDayHeading,
  fromTimeParts,
  getUpcomingDays,
  hasTimeConflict,
  normalizeNoon,
  sameDay,
  sortDayTasks,
  toTimeParts,
  validateTimeRange,
  type TimeParts,
} from '../utils/schedule';

import {
  cancelTaskNotification,
   isValidReminderOffset,
  scheduleTaskNotification,
  syncTaskNotifications,
} from '../utils/notificationService';


interface StatusFeedback {
  text: string;
  isError: boolean;
}



export function UpcomingSevenDaysScreen({ session, onSignOut, themeMode, onThemeModeChange }: {
  session: AppSession;
  onSignOut: () => Promise<void>;
  themeMode: ThemeMode;
  onThemeModeChange: (mode: ThemeMode) => Promise<void>;
}) {
  const [reminderOffset, setReminderOffset] = useState<number | undefined>(undefined);
  const [reminderInput, setReminderInput] = useState('');
  const { colors } = useTheme();
  const styles = useThemeStyles(createStyles);
  const routineScope = routineStorageScopeFor(session);
  const accountToken = session.kind === 'account' ? session.token : undefined;
  const [today, setToday] = useState<Date>(() => normalizeNoon(new Date()));
  const [requestedDate, setSelectedDate] = useState<Date>(() => normalizeNoon(new Date()));
  const [reviewedDay, setReviewedDay] = useState<string | null>();
  const [leftoverSelection, setLeftoverSelection] = useState<Set<string>>(() => new Set());
  const [leftoverBusy, setLeftoverBusy] = useState(false);
  const [leftoverError, setLeftoverError] = useState<string | null>(null);
  const rolloverLock = useRef(false);
  const [routines, setRoutines] = useState<RoutineTask[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [viewMode, setViewMode] = useState<ViewMode>('calendar');
  const [isAddTaskOpen, setIsAddTaskOpen] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [titleInput, setTitleInput] = useState('');
  const [priority, setPriority] = useState<RoutineTask['priority']>();
  const [hasOpenedAssistant, setHasOpenedAssistant] = useState(false);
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
  const routinesRef = useRef<RoutineTask[]>([]);
  const [lastAssistantUndo, setLastAssistantUndo] = useState<AssistantUndo | null>(null);
  const [accountError, setAccountError] = useState<string | null>(null);
  const [customizationOpen, setCustomizationOpen] = useState(false);
  const [themeError, setThemeError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    loadRoutines(routineScope)
      .then((items) => {
        if (cancelled) return;
        routinesRef.current = items;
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
  }, [routineScope]);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    function refreshDay() {
      clearTimeout(timer);
      const now = new Date();
      const localToday = normalizeNoon(now);
      setToday((previous) => sameDay(previous, localToday) ? previous : localToday);
      const midnight = addDays(localToday, 1);
      midnight.setHours(0, 0, 0, 0);
      timer = setTimeout(refreshDay, Math.max(1, midnight.getTime() - now.getTime() + 50));
    }
    let active = true;
    void loadLeftoverReview().catch(() => null).then((day) => { if (active) setReviewedDay(day); });
    const subscription = AppState.addEventListener('change', (state) => { if (state === 'active') refreshDay(); });
    refreshDay();
    return () => {
      active = false;
      subscription.remove();
      clearTimeout(timer);
    };
  }, []);

  function persistNextRoutines(updater: (current: RoutineTask[]) => RoutineTask[]) {
    const next = updater(routinesRef.current);
    routinesRef.current = next;
    setRoutines(next);
    const save = writeQueueRef.current.then(() => saveRoutines(next, routineScope));
    writeQueueRef.current = save.catch(() => {
      setFeedback({ text: 'Could not save changes locally.', isError: true });
    });
    return save;
  }

  const upcomingDays = useMemo(() => getUpcomingDays(today, WEEK_LENGTH), [today]);
  const selectedDate = upcomingDays.find((day) => sameDay(day, requestedDate)) ?? today;
  const selectedKey = dateKey(selectedDate);
  const todayKey = dateKey(today);
  const leftovers = useMemo(() => yesterdayLeftovers(routines, today), [routines, today]);
  const showLeftovers = loaded && reviewedDay !== undefined && reviewedDay !== todayKey && leftovers.length > 0 && !isAddTaskOpen;
  const activeRoutines = useMemo(() => routines.filter((t) => !t.archived), [routines]);
  const dayTasks = useMemo(() => sortDayTasks(activeRoutines, selectedKey), [activeRoutines, selectedKey]);
  const archivedDay = routines.filter((t) => t.archived && t.date === selectedKey);
  const assistantStart = todayKey;
  const assistantEnd = dateKey(upcomingDays[upcomingDays.length - 1]);

  async function saveAssistantTasks(before: RoutineTask[], next: RoutineTask[]) {
    try { await persistNextRoutines(() => next); }
    catch {
      if (routinesRef.current === next) { routinesRef.current = before; setRoutines(before); }
      throw new Error('Could not save the changes locally.');
    }
  }

  function finishLeftoverReview() {
    setReviewedDay(todayKey);
    setLeftoverSelection(new Set());
    setLeftoverError(null);
    void saveLeftoverReview(todayKey).catch(() => {
      setFeedback({ text: 'Could not save today’s leftover review preference.', isError: true });
    });
  }

  async function moveLeftovers() {
    if (rolloverLock.current) return;
    const picked = leftovers.filter((task) => leftoverSelection.has(task.id));
    if (!picked.length) return;
    rolloverLock.current = true;
    setLeftoverBusy(true);
    setLeftoverError(null);
    try {
      const [{ sleep }, preferredOrder] = await Promise.all([
        loadCalendarPreferences(),
        getCarryoverOrder(picked.filter((task) => task.timeStart), API_URL, fetch, accountToken),
      ]);
      const now = new Date();
      if (dateKey(now) !== todayKey) {
        setToday(normalizeNoon(now));
        setLeftoverSelection(new Set());
        throw new Error('The date changed. Review the new day’s leftovers before moving them.');
      }
      const before = routinesRef.current;
      const { next, moved, noSlot } = planCarryover(before, picked.map((task) => task.id), now, sleep, preferredOrder);
      if (!moved) throw new Error('The selected tasks are no longer available to move.');
      await saveAssistantTasks(before, next);
      finishLeftoverReview();
      setSelectedDate(today);
      if (viewMode === 'assistant') setViewMode('calendar');
      const summary = 'Moved ' + moved + (moved === 1 ? ' task' : ' tasks') + ' to today.';
      setFeedback({ text: summary + (noSlot ? ' No open time for ' + noSlot + (noSlot === 1 ? ' task; it was added' : ' tasks; they were added') + ' without a time.' : ''), isError: false });
    } catch (error) {
      setLeftoverError(error instanceof Error ? error.message : 'Could not move the selected tasks.');
    } finally {
      rolloverLock.current = false;
      setLeftoverBusy(false);
    }
  }

  async function applyAssistantProposal(proposal: Proposal) {
  const { sleep } = await loadCalendarPreferences();
  const before = routinesRef.current;
  const { next, undo } = prepareAssistantChanges(before, proposal, {
    firstDay: assistantStart,
    lastDay: assistantEnd,
    bedtime: sleep.bedtime,
    wakeTime: sleep.wakeTime,
  });
  const syncedNext = await syncTaskNotifications(before, next);
  await saveAssistantTasks(before, syncedNext);
  setLastAssistantUndo(undo);

  const movedTask = syncedNext.find((task) => {
    const prev = before.find((item) => item.id === task.id);
    return prev && (prev.date !== task.date || prev.timeStart !== task.timeStart);
  });
  if (movedTask) {
    setSelectedDate(normalizeNoon(new Date(`${movedTask.date}T12:00:00`)));
    setFeedback({ text: `Rescheduled "${movedTask.title}".`, isError: false });
  }
}

async function handleUndoAssistant() {
  if (!lastAssistantUndo) return;
  const before = routinesRef.current;
  const restored = undoAssistantChanges(before, lastAssistantUndo);
  const syncedRestored = await syncTaskNotifications(before, restored);
  await saveAssistantTasks(before, syncedRestored);
  setLastAssistantUndo(null);
}

  async function handleAddTask() {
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
  if (hasTimeConflict(routinesRef.current, {
    date: selectedKey,
    timeStart: startResult.value,
    timeEnd: endResult.value,
  })) {
    setFormError('Unable to create task due to time conflict');
    return;
  }
  if (hasTime && reminderInput.trim() !== '') {
    const parsedOffset = Number(reminderInput.trim());
    if (!isValidReminderOffset(parsedOffset)) {
      setFormError('Reminder must be a whole number between 0 and 1440 minutes.');
      return;
    }
  }

  const activeReminder = startResult.value ? reminderOffset : undefined;
  const now = new Date();
  const newTask: RoutineTask = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    title: trimmedTitle,
    date: selectedKey,
    completed: false,
    createdAt: now.toISOString(),
    rank: now.getTime(),
    priority,
    timeStart: startResult.value,
    timeEnd: endResult.value,
    reminderOffset: activeReminder,
  };

  let reminderStatus = '';
  if (activeReminder !== undefined) {
    const scheduled = await scheduleTaskNotification(newTask);
    newTask.notificationId = scheduled.id;
    reminderStatus = scheduled.id
      ? ' Reminder scheduled.'
      : scheduled.reason
        ? ` (No reminder: ${scheduled.reason})`
        : '';
  }

  persistNextRoutines((current) => [...current, newTask]);
  closeAddTask();
  setFeedback({
    text: `Task added.${reminderStatus}`,
    isError: false,
  });
}

async function handleToggleTask(id: string) {
  const target = routinesRef.current.find((t) => t.id === id);
  if (!target) return;

  const nextCompleted = !target.completed;
  let nextNotificationId = target.notificationId;

  if (nextCompleted && target.notificationId) {
    await cancelTaskNotification(target.notificationId);
    nextNotificationId = undefined;
  } else if (!nextCompleted && target.reminderOffset !== undefined && target.timeStart) {
    const scheduled = await scheduleTaskNotification(target);
    nextNotificationId = scheduled.id;
  }

  persistNextRoutines((current) =>
    current.map((task) =>
      task.id === id
        ? { ...task, completed: nextCompleted, notificationId: nextNotificationId }
        : task
    )
  );
  setFeedback((current) => (current?.isError ? current : null));
}

async function handleEditTask(
  id: string,
  nextTitle: string,
  nextPriority: RoutineTask['priority'],
  nextTimeStart: string,
  nextTimeEnd: string,
  nextReminderOffset?: number
) {
  const target = routinesRef.current.find((t) => t.id === id);
  if (!target) return;

  if (target.notificationId) {
    await cancelTaskNotification(target.notificationId);
  }

  const updatedTask: RoutineTask = {
    ...target,
    title: nextTitle,
    priority: nextPriority,
    timeStart: nextTimeStart,
    timeEnd: nextTimeEnd,
    reminderOffset: nextTimeStart ? nextReminderOffset : undefined,
    notificationId: undefined,
  };

  let reminderStatus = '';
  if (
    !updatedTask.completed &&
    !updatedTask.archived &&
    updatedTask.reminderOffset !== undefined &&
    updatedTask.timeStart
  ) {
    const scheduled = await scheduleTaskNotification(updatedTask);
    updatedTask.notificationId = scheduled.id;
    reminderStatus = scheduled.id
      ? ' Reminder updated.'
      : scheduled.reason
        ? ` (No reminder: ${scheduled.reason})`
        : '';
  }

  persistNextRoutines((current) =>
    current.map((task) => (task.id === id ? updatedTask : task))
  );
  setFeedback({ text: `Task saved.${reminderStatus}`, isError: false });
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
  const target = routinesRef.current.find((t) => t.id === id);
  if (target?.notificationId) {
    void cancelTaskNotification(target.notificationId);
  }
  persistNextRoutines((current) => current.filter((task) => task.id !== id));
  setFeedback({ text: 'Task deleted.', isError: false });
}

  function handleClearTimes() {
    setTimeStartParts(EMPTY_TIME_PARTS);
    setTimeEndParts(EMPTY_TIME_PARTS);
  }

  function closeAddTask() {
    setIsAddTaskOpen(false);
    setTitleInput('');
    setPriority(undefined);
    setReminderOffset(undefined);
    setReminderInput('');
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

  async function handleSignOut() {
    setAccountError(null);
    try {
      await onSignOut();
    } catch {
      setAccountError('Could not update your sign-in status. Please try again.');
    }
  }

  async function handleThemeChange(mode: ThemeMode) {
    setThemeError(null);
    try {
      await onThemeModeChange(mode);
      setCustomizationOpen(false);
    } catch {
      setThemeError('Could not save your appearance preference. The theme is applied for now.');
    }
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        {(viewMode === 'list' || viewMode === 'calendar') && <View style={styles.calendarCard}>
          <View style={styles.daysGrid}>
            {upcomingDays.map((day) => {
              const key = dateKey(day);
              const dayItems = activeRoutines.filter((item) => item.date === key);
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
                  onEditTask={handleEditTask}
                  onMove={handleMoveTask}
                  onDelete={handleDeleteTask}
                />
                {archivedDay.map((task) => (
                  <Pressable key={task.id} accessibilityRole="button" style={styles.restoreButton}
                    onPress={() => void persistNextRoutines((current) => current.map((t) => t.id === task.id ? { ...t, archived: false } : t))}>
                    <Text style={styles.countText}>Restore archived task: {task.title}</Text>
                  </Pressable>
                ))}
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
        {hasOpenedAssistant && (
          <View style={[styles.flex, viewMode !== 'assistant' && styles.hidden]}>
            <AssistantChat tasks={activeRoutines} firstDay={assistantStart} lastDay={assistantEnd} accountToken={accountToken} onApply={applyAssistantProposal} onUndo={lastAssistantUndo ? handleUndoAssistant : undefined} />
          </View>
        )}
        <View style={[styles.flex, viewMode !== 'account' && styles.hidden]}>
          <View style={styles.accountContent}>
            <View style={styles.accountCard}>
              <View style={styles.accountAvatar}><PersonIcon size={28} color={colors.accent} /></View>
              <Text accessibilityRole="header" style={styles.accountTitle}>Account</Text>
              <Text style={styles.accountStatus}>
                {session.kind === 'account' ? 'Signed in' : 'Continuing as a guest'}
              </Text>
              {session.kind === 'account' ? (
                <>
                  <Text style={styles.accountName}>{session.user.name}</Text>
                  <Text style={styles.accountEmail}>{session.user.email}</Text>
                  {/* Appearance is account-specific; guest sessions keep the standard light theme. */}
                  <View style={styles.customization}>
                    <Text style={styles.customizationLabel}>Customization</Text>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityState={{ expanded: customizationOpen }}
                      onPress={() => setCustomizationOpen((open) => !open)}
                      style={({ pressed }) => [styles.themeDropdown, pressed && styles.pressed]}
                    >
                      <Text style={styles.themeDropdownText}>
                        {themeMode === 'dark' ? 'Dark mode' : 'Light mode'}
                      </Text>
                      <Text style={styles.themeDropdownArrow}>{customizationOpen ? '▴' : '▾'}</Text>
                    </Pressable>
                    {customizationOpen ? (
                      <View style={styles.themeOptions}>
                        {(['light', 'dark'] as const).map((mode) => (
                          <Pressable
                            key={mode}
                            accessibilityRole="button"
                            accessibilityState={{ selected: themeMode === mode }}
                            onPress={() => void handleThemeChange(mode)}
                            style={({ pressed }) => [
                              styles.themeOption,
                              themeMode === mode && styles.themeOptionSelected,
                              pressed && styles.pressed,
                            ]}
                          >
                            <Text style={[
                              styles.themeOptionText,
                              themeMode === mode && styles.themeOptionTextSelected,
                            ]}>
                              {mode === 'light' ? 'Light mode' : 'Dark mode'}
                            </Text>
                            {themeMode === mode ? <Text style={styles.themeCheck}>✓</Text> : null}
                          </Pressable>
                        ))}
                      </View>
                    ) : null}
                    {themeError ? <Text accessibilityRole="alert" style={styles.accountError}>{themeError}</Text> : null}
                  </View>
                </>
              ) : (
                <Text style={styles.accountDescription}>
                  Your tasks are saved on this device. Sign in or create an account to use an account.
                </Text>
              )}
              {accountError ? <Text accessibilityRole="alert" style={styles.accountError}>{accountError}</Text> : null}
              <Pressable
                accessibilityRole="button"
                onPress={() => void handleSignOut()}
                style={({ pressed }) => [styles.accountButton, pressed && styles.pressed]}
              >
                <Text style={styles.accountButtonText}>
                  {session.kind === 'account' ? 'Log out' : 'Sign in or create account'}
                </Text>
              </Pressable>
            </View>
          </View>
        </View>
        <View style={styles.bottomNav}>
          {([['list', 'List'], ['calendar', 'Calendar'], ['assistant', 'Assistant'], ['account', 'Account']] as const).map(([mode, label]) => (
            <Pressable
              key={mode}
              accessibilityRole="tab"
              accessibilityState={{ selected: viewMode === mode }}
              onPress={() => { if (mode === 'assistant') setHasOpenedAssistant(true); setViewMode(mode); }}
              style={({ pressed }) => [styles.navTab, viewMode === mode && styles.navTabSelected, pressed && styles.pressed]}
            >
              {mode === 'list' && <ListIcon color={viewMode === mode ? colors.accent : colors.ink} />}
              {mode === 'calendar' && <CalendarIcon color={viewMode === mode ? colors.accent : colors.ink} />}
              {mode === 'assistant' && <AssistantIcon color={viewMode === mode ? colors.accent : colors.ink} />}
              {mode === 'account' && <PersonIcon color={viewMode === mode ? colors.accent : colors.ink} />}
              <Text style={[styles.navLabel, viewMode === mode && styles.navLabelSelected]}>{label}</Text>
            </Pressable>
          ))}
        </View>
      </KeyboardAvoidingView>

      <LeftoverTasksModal tasks={leftovers} visible={showLeftovers} selected={leftoverSelection}
        busy={leftoverBusy} error={leftoverError}
        onToggle={(id) => setLeftoverSelection((current) => {
          const next = new Set(current);
          if (next.has(id)) next.delete(id); else next.add(id);
          return next;
        })}
        onKeep={() => { if (!rolloverLock.current) finishLeftoverReview(); }}
        onMove={() => void moveLeftovers()} />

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
                  placeholderTextColor={colors.placeholder}
                  returnKeyType="done"
                  onSubmitEditing={handleAddTask}
                  accessibilityLabel="Task title"
                  style={styles.titleInput}
                />

                <View style={styles.priorityRow}>
                  <Text style={styles.countText}>Priority</Text>
                  {(['low', 'medium', 'high'] as const).map((level) => (
                    <Pressable key={level} accessibilityRole="button" accessibilityState={{ selected: priority === level }}
                      style={[styles.priorityOption, priority === level && styles.navTabSelected]}
                      onPress={() => setPriority(priority === level ? undefined : level)}>
                      <Text style={styles.countText}>{level[0].toUpperCase() + level.slice(1)}</Text>
                    </Pressable>
                  ))}
                </View>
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
              {hasTime && (
                <View style={styles.timeGroup}>
                  <View style={styles.timeGroupHeader}>
                    <Text style={styles.timeGroupLabel}>Remind before start (0–1440 min)</Text>
                    {reminderOffset !== undefined && (
                      <Pressable
                        accessibilityRole="button"
                        onPress={() => {
                          setReminderOffset(undefined);
                          setReminderInput('');
                        }}
                      >
                        <Text style={styles.clearTimeText}>Clear</Text>
                      </Pressable>
                    )}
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
                        accessibilityState={{ selected: reminderOffset === mins }}
                        style={[
                          styles.priorityOption,
                          reminderOffset === mins && styles.navTabSelected,
                        ]}
                        onPress={() => {
                          if (reminderOffset === mins) {
                            setReminderOffset(undefined);
                            setReminderInput('');
                          } else {
                            setReminderOffset(mins);
                            setReminderInput(String(mins));
                          }
                        }}
                      >
                        <Text style={styles.countText}>{label}</Text>
                      </Pressable>
                    ))}

                    <TextInput
                      value={reminderInput}
                      onChangeText={(raw) => {
                        const digits = raw.replace(/\D/g, '');
                        setReminderInput(digits);
                        if (!digits) {
                          setReminderOffset(undefined);
                        } else {
                          const num = Number(digits);
                          setReminderOffset(isValidReminderOffset(num) ? num : undefined);
                        }
                      }}
                      keyboardType="number-pad"
                      maxLength={4}
                      placeholder="Custom min"
                      placeholderTextColor={colors.placeholder}
                      accessibilityLabel="Custom reminder minutes before task"
                      style={[styles.titleInput, { flex: 1, height: 36, paddingHorizontal: 10 }]}
                    />
                  </View>
                </View>
              )}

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

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.bg,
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
    backgroundColor: colors.surface,
  },
  listContent: { paddingBottom: 12 },
  hidden: { display: 'none' },
  restoreButton: { alignSelf: 'flex-start', padding: 8, marginTop: 4, backgroundColor: colors.surfaceMuted, borderRadius: 6 },
  priorityRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  priorityOption: { padding: 8, borderWidth: 1, borderColor: colors.line, borderRadius: 7 },
  bottomNav: { flexDirection: 'row', borderTopWidth: 1, borderTopColor: colors.line, backgroundColor: colors.surface, paddingHorizontal: 8, paddingVertical: 4, gap: 4 },
  navTab: { flex: 1, minHeight: 52, flexDirection: 'column', gap: 3, justifyContent: 'center', alignItems: 'center', borderRadius: 9 },
  navTabSelected: { backgroundColor: colors.accentTint },
  navLabel: { color: colors.ink, fontSize: 11, fontWeight: '600' },
  navLabelSelected: { color: colors.accent, fontWeight: '800' },
  accountContent: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 20 },
  accountCard: { width: '100%', maxWidth: 460, alignItems: 'center', padding: 24, gap: 12, borderWidth: 1, borderColor: colors.cardBorder, borderRadius: 20, backgroundColor: colors.surface },
  accountAvatar: { width: 58, height: 58, borderRadius: 29, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.accentTint },
  accountTitle: { color: colors.ink, fontSize: 22, fontWeight: '800' },
  accountStatus: { color: colors.muted, fontSize: 13, fontWeight: '700' },
  accountName: { color: colors.ink, fontSize: 17, fontWeight: '700', marginTop: 6 },
  accountEmail: { color: colors.muted, fontSize: 14 },
  accountDescription: { color: colors.muted, fontSize: 14, lineHeight: 21, textAlign: 'center', marginVertical: 4 },
  accountError: { color: colors.error, fontSize: 13, textAlign: 'center' },
  accountButton: { width: '100%', minHeight: 46, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 16, marginTop: 6, borderRadius: 11, backgroundColor: colors.accent },
  accountButtonText: { color: colors.white, fontWeight: '800', fontSize: 14 },
  customization: { width: '100%', gap: 8, marginTop: 10 },
  customizationLabel: { color: colors.muted, fontSize: 13, fontWeight: '700' },
  themeDropdown: { minHeight: 46, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 13, borderWidth: 1, borderColor: colors.line, borderRadius: 10, backgroundColor: colors.surfaceMuted },
  themeDropdownText: { color: colors.ink, fontSize: 14, fontWeight: '700' },
  themeDropdownArrow: { color: colors.muted, fontSize: 17, fontWeight: '700' },
  themeOptions: { borderWidth: 1, borderColor: colors.line, borderRadius: 10, overflow: 'hidden', backgroundColor: colors.surface },
  themeOption: { minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 13 },
  themeOptionSelected: { backgroundColor: colors.accentTint },
  themeOptionText: { color: colors.ink, fontSize: 14 },
  themeOptionTextSelected: { color: colors.accent, fontWeight: '800' },
  themeCheck: { color: colors.accent, fontWeight: '800' },
  plusBtn: {
    width: 36,
    height: 36,
    borderRadius: 9,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  daysGrid: {
    marginVertical: 12,
    flexDirection: 'row',
    gap: 5,
  },
  dayCard: {
    flex: 1,
    minWidth: 0,
    borderWidth: 1,
    borderColor: colors.borderSoft,
    borderRadius: 12,
    backgroundColor: colors.surfaceMuted,
    paddingVertical: 3,
    paddingHorizontal: 1,
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 48,
  },
  dayCardSelected: {
    backgroundColor: colors.accent,
    borderColor: colors.accent,
    shadowColor: colors.accent,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.25,
    shadowRadius: 10,
    elevation: 3,
  },
  dayCardComplete: {
    backgroundColor: colors.completeBg,
    borderColor: colors.completeBorder,
  },
  dayCardCompleteSelected: {
    backgroundColor: colors.completeSelected,
    borderColor: colors.completeSelected,
    shadowColor: colors.completeSelected,
  },
  completeText: {
    color: colors.completeText,
  },
  dayCardTodayOutline: {
    borderColor: colors.accentBorder,
  },
  weekday: {
    fontSize: 10,
    fontWeight: '700',
    color: colors.weekday,
  },
  dateNumber: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.ink,
    marginVertical: 0,
  },
  dayBottom: {
    fontSize: 9,
    fontWeight: '700',
    color: colors.subMuted,
  },
  selectedText: {
    color: colors.white,
  },
  selectedTextSoft: {
    color: colors.selectedTextSoft,
  },
  detailsCard: {
    flex: 1,
    minHeight: 0,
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
    color: colors.ink,
    letterSpacing: -0.3,
  },
  countText: {
    color: colors.muted,
    fontSize: 12,
    fontWeight: '700',
    marginTop: 2,
  },
  viewToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
    height: 34,
    borderRadius: 8,
    paddingHorizontal: 7,
  },
  viewToggleText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.ink,
  },
  modalOverlay: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: colors.overlay,
    padding: 16,
  },
  modalCard: {
    width: '100%',
    maxWidth: 420,
    maxHeight: '100%',
    borderRadius: 20,
    backgroundColor: colors.surface,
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
    borderColor: colors.line,
    borderRadius: 11,
    paddingHorizontal: 14,
    fontSize: 14,
    color: colors.ink,
    backgroundColor: colors.surface,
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
    color: colors.muted,
  },
  clearTimeText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.accent,
  },
  timeBar: {
    height: 44,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 11,
    backgroundColor: colors.surface,
    flexDirection: 'row',
    alignItems: 'center',
  },
  timeDivider: {
    width: 1,
    height: 22,
    backgroundColor: colors.line,
  },
  addBtn: {
    height: 44,
    borderRadius: 11,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addBtnDisabled: {
    opacity: 0.6,
  },
  addBtnText: {
    color: colors.white,
    fontSize: 13,
    fontWeight: '700',
  },
  statusText: {
    fontSize: 12,
    color: colors.statusText,
    marginBottom: 6,
  },
  statusError: {
    color: colors.error,
  },
  pressed: {
    opacity: 0.78,
  },
});
