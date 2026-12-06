import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { GestureDetector, useNativeGesture, usePinchGesture } from 'react-native-gesture-handler';
import {
  DEFAULT_CALENDAR_PREFERENCES,
  loadCalendarHourHeight,
  saveCalendarHourHeight,
  loadCalendarPreferences,
  saveCalendarPreferences,
  type CalendarPreferences,
} from '../storage/calendarPreferences';
import { useThemeStyles } from '../theme/ThemeContext';
import type { ThemeColors } from '../theme/colors';
import type { RoutineTask } from '../types/routine';
import {
  CALENDAR_HOUR_HEIGHTS,
  FULL_DAY_PERIOD,
  buildTimelineBlocks,
  calendarHourHeight,
  calendarSlotsFrom,
  formatHourLabel,
  formatMinutes24,
  formatTime12,
  fromTimeParts,
  parseTimeMinutes,
  sleepDurationMinutes,
  sleepSpansForDay,
  toTimeParts,
} from '../utils/schedule';
import { SegmentedTimeInput } from './SegmentedTimeInput';

const LABEL_WIDTH = 50;

interface TimelineViewProps {
  dayKey: string;
  tasks: readonly RoutineTask[];
  onToggleTask: (id: string) => void;
  onSelectHalfHourSlot: (timeStart: string, timeEnd: string) => void;
}

export function TimelineView({
  dayKey,
  tasks,
  onToggleTask,
  onSelectHalfHourSlot,
}: TimelineViewProps) {
  const styles = useThemeStyles(createStyles);
  const [isPinching, setIsPinching] = useState(false);
  const scrollGesture = useNativeGesture({ enabled: !isPinching });
  const timelineScroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const [preferences, setPreferences] = useState(DEFAULT_CALENDAR_PREFERENCES);
  const [hourHeight, setHourHeight] = useState(CALENDAR_HOUR_HEIGHTS.Standard);
  const hourHeightRef = useRef(CALENDAR_HOUR_HEIGHTS.Standard);
  const pinchStart = useRef<number | null>(null);
  const [ready, setReady] = useState(false);
  const [editing, setEditing] = useState(false);
  const [bedtimeDraft, setBedtimeDraft] = useState(() => toTimeParts(preferences.sleep.bedtime));
  const [wakeDraft, setWakeDraft] = useState(() => toTimeParts(preferences.sleep.wakeTime));
  const [message, setMessage] = useState('');
  const saving = useRef(false);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    let active = true;
    loadCalendarPreferences()
      .then(async (saved) => {
        if (!active) return;
        setPreferences(saved);
        const height = await loadCalendarHourHeight(saved.density);
        if (!active) return;
        hourHeightRef.current = height;
        setHourHeight(height);
      })
      .catch(() => { if (active) setMessage('Could not load your calendar settings.'); })
      .finally(() => { if (active) setReady(true); });
    return () => { active = false; };
  }, []);

  async function updatePreferences(next: CalendarPreferences): Promise<boolean> {
    if (saving.current) return false;
    saving.current = true;
    setIsSaving(true);
    setMessage('');
    try {
      await saveCalendarPreferences(next);
      setPreferences(next);
      return true;
    } catch {
      setMessage('Could not save your calendar settings. Try again.');
      return false;
    } finally {
      saving.current = false;
      setIsSaving(false);
    }
  }

  function editSleep() {
    setBedtimeDraft(toTimeParts(preferences.sleep.bedtime));
    setWakeDraft(toTimeParts(preferences.sleep.wakeTime));
    setMessage('');
    setEditing(true);
  }

  function closeSleep() {
    if (saving.current) return;
    setEditing(false);
    setMessage('');
  }

  async function saveSleep() {
    const bedtime = fromTimeParts(bedtimeDraft).value;
    const wakeTime = fromTimeParts(wakeDraft).value;
    const next = { bedtime, wakeTime };
    if (sleepDurationMinutes(next) === null) {
      setMessage('Enter a valid bedtime and a different wake-up time.');
      return;
    }
    if (await updatePreferences({ ...preferences, sleep: next })) {
      setEditing(false);
    }
  }

  function changeZoom(base: number, scale: number) {
    const height = calendarHourHeight(base, scale);
    if (height !== hourHeightRef.current) {
      hourHeightRef.current = height;
      setHourHeight(height);
    }
  }

  function saveZoom() {
    void saveCalendarHourHeight(hourHeightRef.current).catch(() => {
      setMessage('Could not save your calendar spacing.');
    });
  }

  const pinchGesture = usePinchGesture({
    enabled: ready,
    simultaneousWith: scrollGesture,
    onActivate: () => {
      pinchStart.current = hourHeightRef.current;
      setIsPinching(true);
    },
    onUpdate: ({ scale }) => {
      if (pinchStart.current !== null) changeZoom(pinchStart.current, scale);
    },
    onFinalize: () => {
      if (pinchStart.current === null) return;
      pinchStart.current = null;
      setIsPinching(false);
      saveZoom();
    },
  });

  const { sleep } = preferences;
  const duration = sleepDurationMinutes(sleep) ?? 0;
  const durationLabel = [Math.floor(duration / 60) ? Math.floor(duration / 60) + 'h' : '', duration % 60 ? duration % 60 + 'm' : ''].filter(Boolean).join(' ');
  const startMinute = parseTimeMinutes(sleep.wakeTime) ?? 0;
  useEffect(() => {
    timelineScroll.current?.scrollTo({ y: 0, animated: false });
  }, [dayKey, startMinute]);

  const pixelsPerMinute = hourHeight / 60;
  const scheduled = tasks.filter((task) => Boolean(task.timeStart));
  const unscheduled = tasks.filter((task) => !task.timeStart);
  const blocks = buildTimelineBlocks(scheduled, { ...FULL_DAY_PERIOD, startHour: startMinute / 60 });
  const slots = calendarSlotsFrom(startMinute);

  return (
    <View style={styles.container}>
      {!!message && !editing && <Text accessibilityLiveRegion="polite" style={styles.settingsError}>{message}</Text>}
      <GestureDetector gesture={scrollGesture} touchAction="pan-y">
        <ScrollView
          ref={timelineScroll}
          testID="calendar-timeline"
          style={styles.timelineScroll}
          contentContainerStyle={styles.timelineScrollContent}
          scrollEnabled={!isPinching}
          keyboardShouldPersistTaps="handled"
          bounces={false}
          overScrollMode="never"
        >
          {unscheduled.length > 0 ? (
            <View style={styles.unscheduledSection}>
              <Text style={styles.unscheduledLabel}>No time scheduled</Text>
              {unscheduled.map((task) => (
                <Pressable
                  key={task.id}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: task.completed }}
                  style={styles.unscheduledItem}
                  onPress={() => onToggleTask(task.id)}
                >
                  <View style={[styles.dot, task.completed && styles.dotDone]} />
                  <Text style={[styles.unscheduledTitle, task.completed && styles.doneText]}>
                    {task.title}
                  </Text>
                </Pressable>
              ))}
            </View>
          ) : null}

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Edit sleep schedule"
            accessibilityState={{ disabled: !ready || isSaving }}
            disabled={!ready || isSaving}
            onPress={editSleep}
            style={styles.sleepStartBlock}
          >
            <Text style={styles.sleepBandText}>Sleep</Text>
            <Text style={styles.sleepBandText}>{formatTime12(sleep.bedtime)} to {formatTime12(sleep.wakeTime)}</Text>
          </Pressable>
          <GestureDetector gesture={pinchGesture} touchAction="pan-y">
          <View style={styles.column}>
            <View style={[styles.hoursContainer, { height: (1440 - startMinute) * pixelsPerMinute }]}>
              {slots.map((slot, index) => {
                const timeStart = formatMinutes24(slot.start);
                const label = slot.start % 60 === 0 ? formatHourLabel(slot.start / 60) : formatTime12(timeStart);
                const labelVisible = index === 0 || slot.start % 60 === 0;

                return (
                  <View
                    key={slot.start}
                    style={[styles.hourRow, { height: (slot.end - slot.start) * pixelsPerMinute }]}
                  >
                    <View style={styles.hourLabelWidth}>
                      {labelVisible && (
                        <Text
                          numberOfLines={1}
                          style={styles.hourLabel}
                          accessible={index === 0 ? true : undefined}
                          accessibilityRole={index === 0 ? 'adjustable' : undefined}
                          accessibilityLabel={index === 0 ? label + ', calendar spacing' : undefined}
                          accessibilityHint={index === 0 ? 'Swipe up or down to adjust spacing' : undefined}
                          accessibilityActions={index === 0 ? [{ name: 'increment' }, { name: 'decrement' }] : undefined}
                          onAccessibilityAction={index === 0 ? ({ nativeEvent }) => {
                            if (!ready) return;
                            if (nativeEvent.actionName !== 'increment' && nativeEvent.actionName !== 'decrement') return;
                            changeZoom(hourHeightRef.current, nativeEvent.actionName === 'increment' ? 1.2 : 1 / 1.2);
                            saveZoom();
                          } : undefined}
                        >
                          {label}
                        </Text>
                      )}
                    </View>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={'Schedule starting at ' + label}
                      style={({ pressed }) => [
                        styles.halfHourSlot,
                        index > 0 && (labelVisible ? styles.hourDivider : styles.halfHourDivider),
                        pressed && styles.halfHourPressed,
                      ]}
                      onPress={() => {
                        if (pinchStart.current === null) {
                          onSelectHalfHourSlot(timeStart, slot.end < 1440 ? formatMinutes24(slot.end) : '');
                        }
                      }}
                    />
                  </View>
                );
              })}
              <View pointerEvents="box-none" style={styles.sleepOverlay}>
                {sleepSpansForDay(sleep).filter((span) => span.end > startMinute).map((span) => {
                  const visibleStart = Math.max(span.start, startMinute);
                  const height = (span.end - visibleStart) * pixelsPerMinute;
                  return (
                    <Pressable key={span.start} accessibilityRole="button" accessibilityLabel="Edit sleep schedule" disabled={!ready || isSaving} onPress={editSleep} style={[styles.sleepBand, { top: (visibleStart - startMinute) * pixelsPerMinute, height }]}>
                      {height >= 22 && <Text style={styles.sleepBandText}>Sleep</Text>}
                    </Pressable>
                  );
                })}
              </View>
              <View pointerEvents="box-none" style={styles.blocksOverlay}>
                {blocks.map((block) => {
                  const leftPct = (block.laneIndex / block.laneCount) * 100;
                  const widthPct = 100 / block.laneCount;
                  const blockHeight = block.durationMinutes * pixelsPerMinute;
                  const isCompactRow = blockHeight < 45 && block.laneCount === 1;

                  return (
                    <View
                      key={block.task.id}
                      pointerEvents="box-none"
                      style={[
                        styles.blockWrapper,
                        {
                          top: block.topMinutes * pixelsPerMinute,
                          height: blockHeight,
                          left: `${leftPct}%`,
                          width: `${widthPct}%`,
                        },
                      ]}
                    >
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`${block.task.title}, ${block.timeLabel}`}
                        onPress={() => { if (pinchStart.current === null) onToggleTask(block.task.id); }}
                        style={[
                          styles.block,
                          isCompactRow && styles.blockCompactRow,
                          blockHeight < 26 && styles.tinyBlock,
                          block.task.completed && styles.blockDone,
                        ]}
                      >
                        <Text
                          numberOfLines={1}
                          style={[
                            styles.blockTitle,
                            isCompactRow && styles.blockTitleCompact,
                            block.task.completed && styles.doneText,
                          ]}
                        >
                          {block.task.title}
                        </Text>
                        {blockHeight >= 26 && <Text numberOfLines={1} style={styles.blockTime}>
                          {block.timeLabel}
                        </Text>}
                      </Pressable>
                    </View>
                  );
                })}
              </View>
            </View>
          </View>
          </GestureDetector>

          {tasks.length === 0 ? (
            <Text style={styles.empty}>
              No tasks for this day. Tap any 30-min slot to prefill a time.
            </Text>
          ) : null}
        </ScrollView>
      </GestureDetector>
      <Modal transparent animationType="fade" visible={editing} onRequestClose={closeSleep}>
        <KeyboardAvoidingView style={styles.modalOverlay} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <Pressable accessible={false} focusable={false} style={StyleSheet.absoluteFill} onPress={closeSleep} />
          <View style={styles.sleepCard} accessibilityViewIsModal onAccessibilityEscape={closeSleep}>
            <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.sleepForm}>
              <Text accessibilityRole="header" style={styles.sleepTitle}>Nightly sleep</Text>
              <Text style={styles.sleepRange}>{formatTime12(sleep.bedtime)} to {formatTime12(sleep.wakeTime)} · {durationLabel}</Text>
              <View style={styles.sleepInput}><SegmentedTimeInput label="Bedtime" parts={bedtimeDraft} onChange={setBedtimeDraft} accessibilityPrefix="Bedtime" /></View>
              <View style={styles.sleepInput}><SegmentedTimeInput label="Wake-up" parts={wakeDraft} onChange={setWakeDraft} accessibilityPrefix="Wake-up time" onSubmit={saveSleep} /></View>
              {!!message && <Text accessibilityLiveRegion="polite" style={styles.settingsError}>{message}</Text>}
              <View style={styles.editActions}>
                <Pressable accessibilityRole="button" disabled={isSaving} style={styles.sleepButton} onPress={closeSleep}>
                  <Text style={styles.sleepButtonText}>Cancel</Text>
                </Pressable>
                <Pressable accessibilityRole="button" disabled={isSaving} style={[styles.sleepButton, styles.saveButton]} onPress={saveSleep}>
                  <Text style={[styles.sleepButtonText, styles.saveButtonText]}>Save sleep</Text>
                </Pressable>
              </View>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  container: { flex: 1, minHeight: 0 },
  timelineScroll: { flex: 1, minHeight: 0 },
  timelineScrollContent: { paddingBottom: 8 },
  modalOverlay: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 16, backgroundColor: colors.overlay },
  sleepCard: { width: '100%', maxWidth: 420, maxHeight: '100%', borderRadius: 16, backgroundColor: colors.surface, overflow: 'hidden' },
  sleepForm: { padding: 14, gap: 5 },
  sleepTitle: { fontSize: 16, fontWeight: '800', color: colors.sleepTitle },
  sleepRange: { fontSize: 13, fontWeight: '700', color: colors.sleepText },
  sleepButton: {
    minHeight: 44, paddingHorizontal: 10, borderRadius: 8, justifyContent: 'center',
    alignItems: 'center', backgroundColor: colors.surface,
  },
  sleepButtonText: { color: colors.sleepText, fontWeight: '700', fontSize: 12 },
  sleepInput: { height: 44, backgroundColor: colors.surface, borderRadius: 8, marginTop: 8, overflow: 'hidden' },
  editActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8, marginTop: 8 },
  saveButton: { backgroundColor: colors.accent },
  saveButtonText: { color: colors.white },
  settingsError: { marginTop: 8, color: colors.error, fontSize: 12 },
  sleepOverlay: { position: 'absolute', top: 0, bottom: 0, left: LABEL_WIDTH, right: 0, zIndex: 1 },
  sleepStartBlock: { minHeight: 36, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 8, marginBottom: 4, borderRadius: 7, borderLeftWidth: 3, borderLeftColor: colors.sleepBorder, backgroundColor: colors.sleepTint },
  sleepBand: {
    position: 'absolute', left: 0, right: 0, paddingHorizontal: 8,
    backgroundColor: colors.sleepOverlay, borderLeftWidth: 3, borderLeftColor: colors.sleepBorder,
    justifyContent: 'center',
  },
  sleepBandText: { fontSize: 11, fontWeight: '700', color: colors.sleepText },
  column: {
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 12,
    overflow: 'hidden',
    backgroundColor: colors.surface,
  },
  hoursContainer: { position: 'relative' },
  hourRow: { flexDirection: 'row' },
  hourLabelWidth: { width: LABEL_WIDTH },
  hourLabel: {
    fontSize: 10, fontWeight: '700', color: colors.muted,
    paddingTop: 2, paddingRight: 5, textAlign: 'right',
  },
  halfHourSlot: { flex: 1 },
  hourDivider: { borderTopWidth: 1, borderTopColor: colors.line },
  tinyBlock: { paddingVertical: 0, paddingHorizontal: 5 },
  halfHourDivider: {
    borderTopWidth: 1,
    borderTopColor: colors.halfHourLine,
  },
  halfHourPressed: {
    backgroundColor: colors.accentTint,
  },
  blocksOverlay: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: LABEL_WIDTH,
    right: 0,
    zIndex: 2,
  },
  blockWrapper: {
    position: 'absolute',
    paddingHorizontal: 4,
    paddingVertical: 1,
  },
  block: {
    flex: 1,
    backgroundColor: colors.accentTint,
    borderLeftWidth: 3,
    borderLeftColor: colors.accent,
    borderTopRightRadius: 8,
    borderBottomRightRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 4,
    justifyContent: 'center',
    overflow: 'hidden',
  },
  blockCompactRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingVertical: 2,
  },
  blockDone: {
    opacity: 0.6,
    borderLeftColor: colors.muted,
    backgroundColor: colors.doneBg,
  },
  blockTitle: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.ink,
  },
  blockTitleCompact: {
    flex: 1,
  },
  blockTime: {
    fontSize: 10,
    fontWeight: '600',
    color: colors.muted,
  },
  unscheduledSection: {
    marginBottom: 6,
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 8,
  },
  unscheduledLabel: {
    fontSize: 11,
    fontWeight: '800',
    color: colors.kicker,
    letterSpacing: 1.1,
    textTransform: 'uppercase',
    marginBottom: 8,
  },
  unscheduledItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 5,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.accent,
  },
  dotDone: {
    backgroundColor: colors.line,
  },
  unscheduledTitle: {
    fontSize: 13,
    color: colors.ink,
    flex: 1,
  },
  doneText: {
    color: colors.muted,
    textDecorationLine: 'line-through',
  },
  empty: {
    color: colors.muted,
    fontSize: 12,
    marginTop: 12,
  },
});
