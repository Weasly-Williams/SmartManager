import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import {
  DEFAULT_CALENDAR_PREFERENCES,
  loadCalendarPreferences,
  saveCalendarPreferences,
  type CalendarPreferences,
} from '../storage/calendarPreferences';
import { COLORS } from '../theme/colors';
import type { RoutineTask } from '../types/routine';
import {
  CALENDAR_DENSITIES,
  CALENDAR_HOUR_HEIGHTS,
  FULL_DAY_PERIOD,
  buildTimelineBlocks,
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

const LABEL_WIDTH = 60;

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
  const [preferences, setPreferences] = useState(DEFAULT_CALENDAR_PREFERENCES);
  const [ready, setReady] = useState(false);
  const [editing, setEditing] = useState(false);
  const [bedtimeDraft, setBedtimeDraft] = useState(() => toTimeParts(preferences.sleep.bedtime));
  const [wakeDraft, setWakeDraft] = useState(() => toTimeParts(preferences.sleep.wakeTime));
  const [message, setMessage] = useState('');
  const [fullDayKey, setFullDayKey] = useState<string | null>(null);
  const saving = useRef(false);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    let active = true;
    loadCalendarPreferences()
      .then((saved) => { if (active) setPreferences(saved); })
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

  async function saveSleep() {
    const bedtime = fromTimeParts(bedtimeDraft).value;
    const wakeTime = fromTimeParts(wakeDraft).value;
    const next = { bedtime, wakeTime };
    if (sleepDurationMinutes(next) === null) {
      setMessage('Enter a valid bedtime and a different wake-up time.');
      return;
    }
    if (await updatePreferences({ ...preferences, sleep: next })) {
      setFullDayKey(null);
      setEditing(false);
    }
  }

  const { sleep, density } = preferences;
  const duration = sleepDurationMinutes(sleep) ?? 0;
  const durationLabel = [Math.floor(duration / 60) ? Math.floor(duration / 60) + 'h' : '', duration % 60 ? duration % 60 + 'm' : ''].filter(Boolean).join(' ');
  const wakeMinute = parseTimeMinutes(sleep.wakeTime) ?? 0;
  const fullDay = fullDayKey === dayKey;
  const startMinute = fullDay ? 0 : wakeMinute;
  const pixelsPerMinute = CALENDAR_HOUR_HEIGHTS[density] / 60;
  const scheduled = tasks.filter((task) => Boolean(task.timeStart));
  const unscheduled = tasks.filter((task) => !task.timeStart);
  const earlierCount = scheduled.filter((task) => (parseTimeMinutes(task.timeStart) ?? 1440) < wakeMinute).length;
  const blocks = buildTimelineBlocks(scheduled, { ...FULL_DAY_PERIOD, startHour: startMinute / 60 });
  const slots = calendarSlotsFrom(startMinute);

  return (
    <View style={styles.container}>
      <View style={styles.sleepCard}>
        <View style={styles.settingsRow}>
          <View style={styles.sleepDetails}>
            <Text style={styles.sleepTitle}>Nightly sleep</Text>
            <Text style={styles.sleepRange}>{formatTime12(sleep.bedtime)} to {formatTime12(sleep.wakeTime)} · {durationLabel}</Text>
            <Text style={styles.sleepCaption}>Timeline starts at {formatTime12(sleep.wakeTime)}</Text>
          </View>
          {!editing && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Edit sleep schedule"
              disabled={!ready || isSaving}
              style={styles.sleepButton}
              onPress={editSleep}
            >
              <Text style={styles.sleepButtonText}>Edit</Text>
            </Pressable>
          )}
        </View>
        {editing && (
          <>
            <View style={styles.sleepInput}><SegmentedTimeInput label="Bedtime" parts={bedtimeDraft} onChange={setBedtimeDraft} accessibilityPrefix="Bedtime" /></View>
            <View style={styles.sleepInput}><SegmentedTimeInput label="Wake-up" parts={wakeDraft} onChange={setWakeDraft} accessibilityPrefix="Wake-up time" onSubmit={saveSleep} /></View>
            <View style={styles.editActions}>
              <Pressable accessibilityRole="button" disabled={isSaving} style={styles.sleepButton} onPress={() => { setMessage(''); setEditing(false); }}>
                <Text style={styles.sleepButtonText}>Cancel</Text>
              </Pressable>
              <Pressable accessibilityRole="button" disabled={isSaving} style={[styles.sleepButton, styles.saveButton]} onPress={saveSleep}>
                <Text style={[styles.sleepButtonText, styles.saveButtonText]}>Save sleep</Text>
              </Pressable>
            </View>
          </>
        )}
        {!!message && <Text accessibilityLiveRegion="polite" style={styles.settingsError}>{message}</Text>}
      </View>

      <Text style={styles.densityLabel}>Calendar spacing</Text>
      <View style={styles.densityGroup}>
        {CALENDAR_DENSITIES.map((option) => (
          <Pressable
            key={option}
            accessibilityRole="button"
            accessibilityState={{ selected: density === option, disabled: !ready || isSaving }}
            disabled={!ready || isSaving}
            style={[styles.densityButton, density === option && styles.densityButtonSelected]}
            onPress={() => { if (density !== option) void updatePreferences({ ...preferences, density: option }); }}
          >
            <Text style={[styles.densityButtonText, density === option && styles.densityTextSelected]}>{option}</Text>
          </Pressable>
        ))}
      </View>
      {wakeMinute > 0 && (
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded: fullDay }}
          style={styles.earlierButton}
          onPress={() => setFullDayKey(fullDay ? null : dayKey)}
        >
          <Text style={styles.sleepButtonText}>{fullDay ? 'Start at wake-up again' : earlierCount > 0 ? 'Show earlier hours (' + earlierCount + (earlierCount === 1 ? ' task)' : ' tasks)') : 'Show earlier hours'}</Text>
        </Pressable>
      )}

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
                  {labelVisible && <Text numberOfLines={1} style={styles.hourLabel}>{label}</Text>}
                </View>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={'Schedule starting at ' + label}
                  style={({ pressed }) => [
                    styles.halfHourSlot,
                    index > 0 && (labelVisible ? styles.hourDivider : styles.halfHourDivider),
                    pressed && styles.halfHourPressed,
                  ]}
                  onPress={() => onSelectHalfHourSlot(timeStart, slot.end < 1440 ? formatMinutes24(slot.end) : '')}
                />
              </View>
            );
          })}
          <View pointerEvents="none" style={styles.sleepOverlay}>
            {sleepSpansForDay(sleep).filter((span) => span.end > startMinute).map((span) => {
              const visibleStart = Math.max(span.start, startMinute);
              const height = (span.end - visibleStart) * pixelsPerMinute;
              return (
                <View key={span.start} style={[styles.sleepBand, { top: (visibleStart - startMinute) * pixelsPerMinute, height }]}>
                  {height >= 22 && <Text style={styles.sleepBandText}>Sleep</Text>}
                </View>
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
                    onPress={() => onToggleTask(block.task.id)}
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

      {unscheduled.length > 0 ? (
        <View style={styles.unscheduledSection}>
          <Text style={styles.unscheduledLabel}>Unscheduled</Text>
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

      {tasks.length === 0 ? (
        <Text style={styles.empty}>
          No tasks for this day. Tap any 30-min slot to prefill a time.
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    marginTop: 14,
  },

  sleepCard: {
    marginBottom: 12, padding: 12, borderRadius: 12,
    backgroundColor: '#eef1fa', borderWidth: 1, borderColor: '#dce3f4',
  },
  settingsRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  sleepDetails: { flex: 1 },
  sleepTitle: { fontSize: 13, fontWeight: '800', color: '#283457' },
  sleepRange: { marginTop: 3, fontSize: 13, fontWeight: '700', color: '#35456e' },
  sleepCaption: { marginTop: 3, fontSize: 11, color: '#4d5a7b' },
  sleepButton: {
    minHeight: 44, paddingHorizontal: 10, borderRadius: 8, justifyContent: 'center',
    alignItems: 'center', backgroundColor: '#ffffff',
  },
  sleepButtonText: { color: '#35456e', fontWeight: '700', fontSize: 12 },
  sleepInput: { height: 44, backgroundColor: '#ffffff', borderRadius: 8, marginTop: 8, overflow: 'hidden' },
  editActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8, marginTop: 8 },
  saveButton: { backgroundColor: '#35456e' },
  saveButtonText: { color: COLORS.white },
  settingsError: { marginTop: 8, color: COLORS.error, fontSize: 12 },
  densityLabel: { marginBottom: 5, fontSize: 12, fontWeight: '700', color: COLORS.ink },
  densityGroup: {
    flexDirection: 'row', gap: 3, borderRadius: 10, padding: 3, marginBottom: 8,
    backgroundColor: COLORS.surfaceHover,
  },
  densityButton: { flex: 1, minHeight: 44, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  densityButtonSelected: { backgroundColor: '#35456e' },
  densityButtonText: { color: '#35456e', fontSize: 12, fontWeight: '700' },
  densityTextSelected: { color: COLORS.white },
  earlierButton: { alignSelf: 'flex-start', minHeight: 44, justifyContent: 'center', marginBottom: 2 },
  sleepOverlay: { position: 'absolute', top: 0, bottom: 0, left: LABEL_WIDTH, right: 0, zIndex: 1 },
  sleepBand: {
    position: 'absolute', left: 0, right: 0, paddingHorizontal: 8,
    backgroundColor: 'rgba(180, 194, 231, 0.37)', borderLeftWidth: 3, borderLeftColor: '#8999c3',
    justifyContent: 'center',
  },
  sleepBandText: { fontSize: 11, fontWeight: '700', color: '#35456e' },
  column: {
    borderWidth: 1,
    borderColor: COLORS.line,
    borderRadius: 12,
    overflow: 'hidden',
    backgroundColor: COLORS.white,
  },
  hoursContainer: { position: 'relative' },
  hourRow: { flexDirection: 'row' },
  hourLabelWidth: { width: LABEL_WIDTH },
  hourLabel: {
    fontSize: 10, fontWeight: '700', color: COLORS.muted,
    paddingTop: 2, paddingRight: 5, textAlign: 'right',
  },
  halfHourSlot: { flex: 1 },
  hourDivider: { borderTopWidth: 1, borderTopColor: COLORS.line },
  tinyBlock: { paddingVertical: 0, paddingHorizontal: 5 },
  halfHourDivider: {
    borderTopWidth: 1,
    borderTopColor: COLORS.halfHourLine,
  },
  halfHourPressed: {
    backgroundColor: COLORS.accentTint,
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
    backgroundColor: COLORS.accentTint,
    borderLeftWidth: 3,
    borderLeftColor: COLORS.accent,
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
    borderLeftColor: COLORS.muted,
    backgroundColor: COLORS.doneBg,
  },
  blockTitle: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.ink,
  },
  blockTitleCompact: {
    flex: 1,
  },
  blockTime: {
    fontSize: 10,
    fontWeight: '600',
    color: COLORS.muted,
  },
  unscheduledSection: {
    marginTop: 16,
    paddingTop: 14,
    borderTopWidth: 1,
    borderTopColor: COLORS.line,
  },
  unscheduledLabel: {
    fontSize: 11,
    fontWeight: '800',
    color: COLORS.kicker,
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
    backgroundColor: COLORS.accent,
  },
  dotDone: {
    backgroundColor: COLORS.line,
  },
  unscheduledTitle: {
    fontSize: 13,
    color: COLORS.ink,
    flex: 1,
  },
  doneText: {
    color: COLORS.muted,
    textDecorationLine: 'line-through',
  },
  empty: {
    color: COLORS.muted,
    fontSize: 12,
    marginTop: 12,
  },
});
