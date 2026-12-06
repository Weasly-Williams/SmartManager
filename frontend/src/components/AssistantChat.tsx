import { StyleSheet, Text, TextInput, View } from 'react-native';
import { COLORS } from '../theme/colors';

export function AssistantChat() {
  return (
    <View style={styles.shell}>
      <View style={styles.header}>
        <Text accessibilityRole="header" style={styles.title}>Assistant</Text>
      </View>
      <View style={styles.empty}>
        <Text style={styles.status}>Chat isn’t connected yet.</Text>
      </View>
      <View style={styles.composer}>
        <TextInput
          accessibilityLabel="Message Assistant (unavailable)"
          accessibilityState={{ disabled: true }}
          editable={false}
          placeholder="Message Assistant"
          placeholderTextColor={COLORS.statusText}
          style={styles.input}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  shell: { flex: 1, width: '100%', maxWidth: 960, alignSelf: 'center', backgroundColor: COLORS.surface },
  header: { padding: 12, borderBottomWidth: 1, borderBottomColor: COLORS.line },
  title: { fontSize: 18, fontWeight: '800', color: COLORS.ink },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 12 },
  status: { color: COLORS.statusText, fontSize: 14 },
  composer: { padding: 10 },
  input: { minHeight: 44, paddingHorizontal: 10, borderColor: COLORS.line, borderWidth: 1, borderRadius: 9, backgroundColor: COLORS.surfaceMuted },
});
