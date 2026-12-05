import { Pressable, StyleSheet, Text, View } from 'react-native';
import { COLORS } from '../theme/colors';
import type { RoutineTask } from '../types/routine';
import {
  TIMELINE_PERIODS,
  addThirtyMinutes,
  buildTimelineBlocks,
  formatHourLabel,
  formatMinutes24,
} from '../utils/schedule';

const HOUR_HEIGHT = 60;
const HALF_HOUR_HEIGHT = HOUR_HEIGHT / 2;
const LABEL_WIDTH = 34;

interface TimelineViewProps {
  tasks: readonly RoutineTask[];
  onToggleTask: (id: string) => void;
  onSelectHalfHourSlot: (timeStart: string, timeEnd: string) => void;
}

export function TimelineView({
  tasks,
  onToggleTask,
  onSelectHalfHourSlot,
}: TimelineViewProps) {
  const scheduled = tasks.filter((task) => Boolean(task.timeStart));
  const unscheduled = tasks.filter((task) => !task.timeStart);

  return (
    <View style={styles.container}>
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

      <View style={styles.columns}>
        {TIMELINE_PERIODS.map((period) => {
          const blocks = buildTimelineBlocks(scheduled, period);
          const hours = Array.from(
            { length: period.endHour - period.startHour },
            (_, idx) => period.startHour + idx
          );

          return (
            <View key={period.id} style={styles.column}>
              <Text style={styles.columnHeading}>{period.label}</Text>
              <View style={styles.hoursContainer}>
                {hours.map((hour) => {
                  const topSlotStart = formatMinutes24(hour * 60);
                  const halfSlotStart = formatMinutes24(hour * 60 + 30);

                  return (
                    <View key={hour} style={styles.hourRow}>
                      <Text style={styles.hourLabel}>{formatHourLabel(hour)}</Text>
                      <View style={styles.hourTrack}>
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={`Schedule starting at ${formatHourLabel(hour)}`}
                          style={({ pressed }) => [
                            styles.halfHourSlot,
                            pressed && styles.halfHourPressed,
                          ]}
                          onPress={() =>
                            onSelectHalfHourSlot(topSlotStart, addThirtyMinutes(topSlotStart))
                          }
                        />
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={`Schedule starting at ${hour % 12 || 12}:30 ${hour >= 12 ? 'PM' : 'AM'}`}
                          style={({ pressed }) => [
                            styles.halfHourSlot,
                            styles.halfHourDivider,
                            pressed && styles.halfHourPressed,
                          ]}
                          onPress={() =>
                            onSelectHalfHourSlot(halfSlotStart, addThirtyMinutes(halfSlotStart))
                          }
                        />
                      </View>
                    </View>
                  );
                })}

                <View pointerEvents="box-none" style={styles.blocksOverlay}>
                  {blocks.map((block) => {
                    const leftPct = (block.laneIndex / block.laneCount) * 100;
                    const widthPct = 100 / block.laneCount;

                    return (
                      <View
                        key={`${period.id}-${block.task.id}`}
                        pointerEvents="box-none"
                        style={[
                          styles.blockWrapper,
                          {
                            top: block.topMinutes,
                            height: block.durationMinutes,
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
                            block.task.completed && styles.blockDone,
                          ]}
                        >
                          <Text
                            numberOfLines={1}
                            style={[
                              styles.blockTitle,
                              block.task.completed && styles.doneText,
                            ]}
                          >
                            {block.task.title}
                          </Text>
                          <Text numberOfLines={1} style={styles.blockTime}>
                            {block.timeLabel}
                          </Text>
                        </Pressable>
                      </View>
                    );
                  })}
                </View>
              </View>
            </View>
          );
        })}
      </View>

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
  unscheduledSection: {
    marginBottom: 14,
    paddingTop: 12,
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
  columns: {
    flexDirection: 'row',
    gap: 4,
  },
  column: {
    flex: 1,
    minWidth: 0,
    borderWidth: 1,
    borderColor: COLORS.line,
    borderRadius: 10,
    overflow: 'hidden',
    backgroundColor: COLORS.white,
  },
  columnHeading: {
    paddingVertical: 8,
    paddingHorizontal: 2,
    backgroundColor: COLORS.surfaceMuted,
    fontSize: 9,
    fontWeight: '800',
    color: COLORS.ink,
    textAlign: 'center',
    borderBottomWidth: 1,
    borderBottomColor: COLORS.line,
  },
  hoursContainer: {
    position: 'relative',
    height: HOUR_HEIGHT * 8,
  },
  hourRow: {
    height: HOUR_HEIGHT,
    flexDirection: 'row',
    borderTopWidth: 1,
    borderTopColor: COLORS.line,
  },
  hourLabel: {
    width: LABEL_WIDTH,
    fontSize: 9,
    fontWeight: '700',
    color: COLORS.muted,
    paddingTop: 3,
    paddingRight: 3,
    textAlign: 'right',
  },
  hourTrack: {
    flex: 1,
    height: HOUR_HEIGHT,
  },
  halfHourSlot: {
    height: HALF_HOUR_HEIGHT,
  },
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
    paddingHorizontal: 2,
  },
  block: {
    flex: 1,
    backgroundColor: COLORS.accentTint,
    borderLeftWidth: 3,
    borderLeftColor: COLORS.accent,
    borderTopRightRadius: 6,
    borderBottomRightRadius: 6,
    paddingHorizontal: 4,
    paddingVertical: 2,
    justifyContent: 'center',
    overflow: 'hidden',
  },
  blockDone: {
    opacity: 0.6,
    borderLeftColor: COLORS.muted,
    backgroundColor: COLORS.doneBg,
  },
  blockTitle: {
    fontSize: 10,
    fontWeight: '600',
    color: COLORS.ink,
  },
  blockTime: {
    fontSize: 8,
    fontWeight: '600',
    color: COLORS.muted,
  },
  empty: {
    color: COLORS.muted,
    fontSize: 12,
    marginTop: 12,
  },
});
