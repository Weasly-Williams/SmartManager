import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { COLORS } from '../theme/colors';
import { HALF_HOUR_SLOTS } from '../utils/schedule';

interface TimeSlotPickerModalProps {
  visible: boolean;
  title: string;
  selectedValue: string;
  minMinutes?: number | null;
  onSelect: (value: string) => void;
  onClose: () => void;
}

export function TimeSlotPickerModal({
  visible,
  title,
  selectedValue,
  minMinutes = null,
  onSelect,
  onClose,
}: TimeSlotPickerModalProps) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable style={styles.sheet} onPress={() => {}}>
          <View style={styles.header}>
            <View>
              <Text style={styles.title}>{title}</Text>
              <Text style={styles.subtitle}>30-minute increments</Text>
            </View>
            <View style={styles.headerActions}>
              {selectedValue ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Clear selected time"
                  style={({ pressed }) => [styles.clearBtn, pressed && styles.pressed]}
                  onPress={() => {
                    onSelect('');
                    onClose();
                  }}
                >
                  <Text style={styles.clearBtnText}>Clear</Text>
                </Pressable>
              ) : null}
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Close time picker"
                style={({ pressed }) => [styles.closeBtn, pressed && styles.pressed]}
                onPress={onClose}
              >
                <Text style={styles.closeBtnText}>Done</Text>
              </Pressable>
            </View>
          </View>

          <ScrollView contentContainerStyle={styles.grid} showsVerticalScrollIndicator>
            {HALF_HOUR_SLOTS.map((slot) => {
              const disabled = minMinutes !== null && slot.minutes <= minMinutes;
              const isSelected = slot.value === selectedValue;

              return (
                <Pressable
                  key={slot.value}
                  disabled={disabled}
                  accessibilityRole="button"
                  accessibilityState={{ selected: isSelected, disabled }}
                  style={({ pressed }) => [
                    styles.slotButton,
                    isSelected && styles.slotButtonSelected,
                    disabled && styles.slotButtonDisabled,
                    pressed && !disabled && styles.pressed,
                  ]}
                  onPress={() => {
                    onSelect(slot.value);
                    onClose();
                  }}
                >
                  <Text
                    style={[
                      styles.slotText,
                      isSelected && styles.slotTextSelected,
                      disabled && styles.slotTextDisabled,
                    ]}
                  >
                    {slot.label}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(32, 36, 31, 0.35)',
    justifyContent: 'center',
    padding: 20,
  },
  sheet: {
    backgroundColor: COLORS.surface,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: COLORS.cardBorder,
    maxHeight: '78%',
    padding: 18,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.line,
  },
  title: {
    fontSize: 16,
    fontWeight: '700',
    color: COLORS.ink,
  },
  subtitle: {
    fontSize: 12,
    color: COLORS.muted,
    marginTop: 2,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  clearBtn: {
    borderWidth: 1,
    borderColor: COLORS.line,
    borderRadius: 9,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  clearBtnText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.error,
  },
  closeBtn: {
    backgroundColor: COLORS.accent,
    borderRadius: 9,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  closeBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.white,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    paddingTop: 14,
  },
  slotButton: {
    width: '31.5%',
    borderWidth: 1,
    borderColor: COLORS.line,
    borderRadius: 10,
    paddingVertical: 10,
    alignItems: 'center',
    backgroundColor: COLORS.surfaceMuted,
  },
  slotButtonSelected: {
    backgroundColor: COLORS.accent,
    borderColor: COLORS.accent,
  },
  slotButtonDisabled: {
    opacity: 0.35,
  },
  slotText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.ink,
  },
  slotTextSelected: {
    color: COLORS.white,
  },
  slotTextDisabled: {
    color: COLORS.muted,
  },
  pressed: {
    opacity: 0.78,
  },
});
