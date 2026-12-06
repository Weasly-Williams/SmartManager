import { useRef, useState, type ComponentRef, type RefObject } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useTheme, useThemeStyles } from '../theme/ThemeContext';
import type { ThemeColors } from '../theme/colors';
import {
  sanitizeHourSegment,
  sanitizeMinuteSegment,
  type TimeParts,
} from '../utils/schedule';

interface SegmentedTimeInputProps {
  label: string;
  parts: TimeParts;
  onChange: (next: TimeParts) => void;
  hourRef?: RefObject<ComponentRef<typeof TextInput> | null>;
  onSubmit?: () => void;
  accessibilityPrefix: string;
}

export function SegmentedTimeInput({
  label,
  parts,
  onChange,
  hourRef,
  onSubmit,
  accessibilityPrefix,
}: SegmentedTimeInputProps) {
  const { colors } = useTheme();
  const styles = useThemeStyles(createStyles);
  const minuteInputRef = useRef<ComponentRef<typeof TextInput>>(null);
  const [focusedSegment, setFocusedSegment] = useState<'hour' | 'minute' | null>(null);

  function handleHourChange(raw: string) {
    const { hour, advance } = sanitizeHourSegment(raw);
    if (!hour && !parts.minute) {
      onChange({ hour: '', minute: '', meridiem: '' });
      return;
    }

    onChange({
      hour,
      minute: parts.minute || (hour && hour !== '0' ? '00' : ''),
      meridiem: parts.meridiem || (hour && hour !== '0' ? 'AM' : ''),
    });

    if (advance) {
      minuteInputRef.current?.focus();
    }
  }

  function handleHourBlur() {
    setFocusedSegment((curr) => (curr === 'hour' ? null : curr));
    if (parts.hour === '0') {
      if (!parts.minute || parts.minute === '00') {
        onChange({ hour: '', minute: '', meridiem: '' });
      } else {
        onChange({ ...parts, hour: '12', meridiem: parts.meridiem || 'AM' });
      }
    }
  }

  function handleMinuteChange(raw: string) {
    const { minute } = sanitizeMinuteSegment(raw);
    if (!minute && !parts.hour) {
      onChange({ hour: '', minute: '', meridiem: '' });
      return;
    }

    onChange({
      hour: parts.hour || (minute ? '12' : ''),
      minute,
      meridiem: parts.meridiem || (minute ? 'AM' : ''),
    });
  }

  function handleMinuteBlur() {
    setFocusedSegment((curr) => (curr === 'minute' ? null : curr));
    if (parts.minute.length === 1) {
      onChange({ ...parts, minute: parts.minute.padStart(2, '0') });
    }
  }

  function handleToggleMeridiem() {
    const nextMeridiem: 'AM' | 'PM' = parts.meridiem === 'PM' ? 'AM' : 'PM';
    onChange({
      hour: parts.hour || '12',
      minute: parts.minute || '00',
      meridiem: nextMeridiem,
    });
  }

  const hasMeridiem = Boolean(parts.meridiem);

  return (
    <View style={styles.container}>
      <Text style={styles.label}>{label}</Text>

      <View style={styles.segments}>
        <TextInput
          ref={hourRef}
          value={parts.hour}
          onChangeText={handleHourChange}
          onFocus={() => setFocusedSegment('hour')}
          onBlur={handleHourBlur}
          placeholder="12"
          placeholderTextColor={colors.placeholder}
          keyboardType="number-pad"
          maxLength={3}
          selectTextOnFocus
          returnKeyType="next"
          onSubmitEditing={() => minuteInputRef.current?.focus()}
          accessibilityLabel={`${accessibilityPrefix} hour`}
          style={[
            styles.segmentInput,
            focusedSegment === 'hour' && styles.segmentFocused,
          ]}
        />

        <Text style={styles.colon}>:</Text>

        <TextInput
          ref={minuteInputRef}
          value={parts.minute}
          onChangeText={handleMinuteChange}
          onFocus={() => setFocusedSegment('minute')}
          onBlur={handleMinuteBlur}
          placeholder="30"
          placeholderTextColor={colors.placeholder}
          keyboardType="number-pad"
          maxLength={3}
          selectTextOnFocus
          returnKeyType="done"
          onSubmitEditing={onSubmit}
          accessibilityLabel={`${accessibilityPrefix} minute`}
          style={[
            styles.segmentInput,
            focusedSegment === 'minute' && styles.segmentFocused,
          ]}
        />

        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${accessibilityPrefix} AM or PM, currently ${parts.meridiem || 'unset'}`}
          style={({ pressed }) => [
            styles.meridiemBtn,
            hasMeridiem && styles.meridiemBtnActive,
            pressed && styles.pressed,
          ]}
          onPress={handleToggleMeridiem}
        >
          <Text style={[styles.meridiemText, !hasMeridiem && styles.placeholderText]}>
            {parts.meridiem || 'PM'}
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  container: {
    flex: 1,
    minWidth: 0,
    height: '100%',
    paddingHorizontal: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 4,
  },
  label: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.muted,
  },
  segments: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 1,
  },
  segmentInput: {
    width: 24,
    height: 28,
    borderRadius: 5,
    textAlign: 'center',
    fontSize: 13,
    fontWeight: '600',
    color: colors.ink,
    paddingHorizontal: 0,
    paddingVertical: 0,
  },
  segmentFocused: {
    backgroundColor: colors.accentTint,
    color: colors.accent,
  },
  colon: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.ink,
    marginHorizontal: 1,
  },
  meridiemBtn: {
    height: 28,
    paddingHorizontal: 5,
    borderRadius: 5,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 2,
  },
  meridiemBtnActive: {
    backgroundColor: colors.surfaceMuted,
  },
  meridiemText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.ink,
  },
  placeholderText: {
    color: colors.placeholder,
    fontWeight: '500',
  },
  pressed: {
    opacity: 0.72,
  },
});
