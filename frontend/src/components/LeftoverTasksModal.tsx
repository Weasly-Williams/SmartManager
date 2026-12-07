import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useThemeStyles } from '../theme/ThemeContext';
import type { ThemeColors } from '../theme/colors';
import type { RoutineTask } from '../types/routine';
import { formatTimeRange } from '../utils/schedule';

export function LeftoverTasksModal({ tasks, visible, selected, busy, error, onToggle, onKeep, onMove }: {
  tasks: readonly RoutineTask[];
  visible: boolean;
  selected: ReadonlySet<string>;
  busy: boolean;
  error: string | null;
  onToggle: (id: string) => void;
  onKeep: () => void;
  onMove: () => void;
}) {
  const styles = useThemeStyles(createStyles);
  const count = tasks.filter((task) => selected.has(task.id)).length;
  return (
    <Modal transparent visible={visible} animationType="fade" onRequestClose={onKeep}>
      <View style={styles.overlay}>
        <View style={styles.card} accessibilityViewIsModal onAccessibilityEscape={onKeep}>
          <Text style={styles.title} accessibilityRole="header">You have leftover tasks</Text>
          <Text style={styles.desc}>Select what to move from yesterday. Unchecked tasks stay there.</Text>
          <ScrollView style={styles.list} contentContainerStyle={styles.rows}>
            {tasks.map((task) => {
              const checked = selected.has(task.id);
              const time = formatTimeRange(task.timeStart, task.timeEnd) || 'No set time';
              return (
                <Pressable key={task.id} accessibilityRole="checkbox" accessibilityLabel={task.title + ', ' + time}
                  accessibilityState={{ checked, disabled: busy }} disabled={busy}
                  style={[styles.row, checked && styles.checked]} onPress={() => onToggle(task.id)}>
                  <View style={[styles.box, checked && styles.boxChecked]}><Text style={styles.tick}>{checked ? '✓' : ''}</Text></View>
                  <View style={styles.label}>
                    <Text style={styles.task}>{task.title}</Text>
                    <Text style={styles.desc}>{time}</Text>
                  </View>
                </Pressable>
              );
            })}
          </ScrollView>
          <Text style={styles.desc}>The Assistant may send selected task titles and priorities to OpenAI to order them. If a timed task doesn’t fit, it moves to today without a time.</Text>
          {error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
          <View style={styles.actions}>
            <Pressable style={styles.secondary} accessibilityRole="button" disabled={busy} onPress={onKeep}>
              <Text style={styles.secondaryLabel}>Keep all as-is</Text>
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityState={{ disabled: !count || busy, busy }}
              disabled={!count || busy} onPress={onMove} style={[styles.primary, (!count || busy) && styles.disabled]}>
              <Text style={styles.primaryLabel}>{busy ? 'Organizing…' : count ? 'Move to today (' + count + ')' : 'Move to today'}</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  overlay: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.overlay, padding: 16 },
  card: { width: '100%', maxWidth: 420, maxHeight: '85%', borderRadius: 20, padding: 16, gap: 12, backgroundColor: colors.surface },
  title: { fontSize: 20, fontWeight: '800', color: colors.ink },
  desc: { fontSize: 13, color: colors.statusText },
  list: { flexGrow: 0, flexShrink: 1 },
  rows: { gap: 6 },
  row: { flexDirection: 'row', alignItems: 'center', padding: 10, minHeight: 48, gap: 10, borderRadius: 9, borderWidth: 1, borderColor: colors.line },
  checked: { backgroundColor: colors.accentTint, borderColor: colors.accentBorder },
  box: { width: 22, height: 22, borderWidth: 1, borderColor: colors.muted, borderRadius: 5, alignItems: 'center', justifyContent: 'center' },
  boxChecked: { borderColor: colors.accent, backgroundColor: colors.accent },
  tick: { color: colors.white, fontWeight: '800' },
  label: { flex: 1 },
  task: { color: colors.ink, fontSize: 15, fontWeight: '600' },
  actions: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  secondary: { flexGrow: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8 },
  secondaryLabel: { color: colors.ink, fontSize: 13, fontWeight: '700' },
  primary: { flexGrow: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 10, backgroundColor: colors.accent, borderRadius: 9 },
  primaryLabel: { color: colors.white, fontSize: 13, fontWeight: '700' },
  disabled: { opacity: 0.5 },
  error: { color: colors.error, fontSize: 13 },
});
