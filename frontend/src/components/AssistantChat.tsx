import { useRef, useState, type ComponentRef } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { API_URL } from '../services/apiUrl';
import { loadCalendarPreferences } from '../storage/calendarPreferences';
import { useThemeStyles } from '../theme/ThemeContext';
import type { ThemeColors } from '../theme/colors';
import type { RoutineTask } from '../types/routine';
import { scheduleContext, type Proposal } from '../utils/assistantChanges';
import { dateKey, formatMinutes24, formatTimeRange } from '../utils/schedule';

type Turn = { role: 'user' | 'assistant'; text: string };

export function AssistantChat({ tasks, firstDay, lastDay, onApply, onUndo, accountToken }: {
  tasks: readonly RoutineTask[]; firstDay: string; lastDay: string;
  onApply: (proposal: Proposal) => Promise<void>;
  onUndo?: () => Promise<void>;
  accountToken?: string;
}) {
  const styles = useThemeStyles(createStyles);
  const [showPrivacy, setShowPrivacy] = useState(false);
  const [draft, setDraft] = useState('');
  const [messages, setMessages] = useState<Turn[]>([]);
  const [pending, setPending] = useState<Proposal | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const lock = useRef(false);
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);

  async function request(body: object) {
    if (!API_URL) throw new Error('Set the app’s API address first.');
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 65000);
    try {
      const response = await fetch(API_URL + '/api/assistant/chat', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(accountToken && API_URL?.startsWith('https:') ? { Authorization: `Bearer ${accountToken}` } : {}),
        },
        body: JSON.stringify(body), signal: controller.signal,
      }).catch((error: unknown) => {
        if (controller.signal.aborted) throw new Error('The Assistant took too long. Your message is still here; tap Send to try again.');
        if (error instanceof Error && /abort|cancel/i.test(error.name + ' ' + error.message)) {
          throw new Error('The connection was interrupted. Your message is still here; tap Send to try again.');
        }
        throw new Error('Can’t reach the Assistant. Check that your phone and PC are on the same Wi-Fi, then tap Send again.');
      });
      const data = await response.json().catch(() => { throw new Error('The server sent an unreadable reply. Your message is still here; tap Send to try again.'); });
      if (!response.ok) throw new Error(typeof data.error === 'string' ? data.error : 'Assistant is unavailable.');
      return data;
    } finally { clearTimeout(timer); }
  }

  async function run(work: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setStatus('');
    try { await work(); }
    catch (error) { setStatus(error instanceof Error ? error.message : 'Assistant is unavailable.'); }
    finally { lock.current = false; setBusy(false); }
  }

  function send() {
    const prompt = draft.trim();
    if (!prompt || pending) return;
    void run(async () => {
      const context = scheduleContext(tasks, firstDay, lastDay);
      if (context.length > 120) throw new Error('This week has too many tasks to share at once.');
      const { sleep } = await loadCalendarPreferences();
      const now = new Date();
      const payload = { prompt, history: messages.slice(-8), tasks: context, firstDay, lastDay,
        bedtime: sleep.bedtime, wakeTime: sleep.wakeTime, localDay: dateKey(now),
        localTime: formatMinutes24(now.getHours() * 60 + now.getMinutes()) };
      const response = await request(payload);
      if (typeof response.message !== 'string' || !Array.isArray(response.changes)) throw new Error('Assistant returned an invalid reply.');
      setMessages((prev) => [...prev, { role: 'user', text: prompt }, { role: 'assistant', text: response.message }]);
      setDraft('');
      if (response.changes.length) {
        setSelected([]);
        setPending({ ...response, snapshot: JSON.stringify(context), firstDay, lastDay, bedtime: sleep.bedtime, wakeTime: sleep.wakeTime });
      }
    });
  }

  return (
    <View style={styles.shell}>
      <View style={styles.header}>
        <View style={styles.headingRow}>
          <Text accessibilityRole="header" style={styles.title}>Assistant</Text>
          <Pressable accessibilityRole="button" accessibilityState={{ expanded: showPrivacy }} onPress={() => setShowPrivacy(!showPrivacy)}>
            <Text style={styles.privacy}>Privacy</Text>
          </Pressable>
        </View>
        <Text style={styles.note}>Get help planning your week and deciding what can wait.</Text>
        {showPrivacy && <Text style={styles.note}>Messages share this week’s tasks, sleep times, and recent chat with OpenAI. Changes require your approval. This isn’t therapy or emergency support.</Text>}
      </View>
      <ScrollView ref={scroll} style={styles.thread} contentContainerStyle={styles.threadContent}
        keyboardShouldPersistTaps="handled" onContentSizeChange={() => scroll.current?.scrollToEnd()}>
        {messages.map((m, index) => (
          <Text key={index} accessibilityLiveRegion={m.role === 'assistant' ? 'polite' : 'none'}
            style={[styles.bubble, m.role === 'user' && styles.user]}>{m.text}</Text>
        ))}
        {pending && (
          <View style={styles.proposal}>
            <Text style={styles.title}>Review changes</Text>
            <Text style={styles.note}>Select the changes you want to apply.</Text>
            {pending.changes.map((c) => {
              const isSelected = selected.includes(c.id);
              const taskTitle = tasks.find((t) => t.id === c.id)?.title ?? 'task';
              const description = (c.action === 'archive' ? 'Archive ' : 'Move ') + taskTitle;
              return (
                <Pressable key={c.id} accessibilityRole="checkbox" accessibilityLabel={description}
                  accessibilityState={{ checked: isSelected, disabled: busy }} disabled={busy}
                  style={[styles.option, isSelected && styles.optionSelected]}
                  onPress={() => setSelected((previous) => previous.includes(c.id) ? previous.filter((id) => id !== c.id) : [...previous, c.id])}>
                  <Text style={styles.optionTitle}>{isSelected ? '✓ ' : '○ '}{description}</Text>
                  {c.action === 'move' && <Text style={styles.note}>{c.date} · {formatTimeRange(c.start ?? '', c.end ?? '') || 'No set time'}</Text>}
                  <Text style={styles.note}>{c.reason}</Text>
                </Pressable>
              );
            })}
            <View style={styles.row}>
              <Pressable accessibilityRole="button" disabled={busy} style={styles.secondary} onPress={() => setPending(null)}>
                <Text style={styles.note}>Discard</Text>
              </Pressable>
              <Pressable accessibilityRole="button" disabled={busy || !selected.length}
                style={[styles.button, (busy || !selected.length) && styles.disabled]} onPress={() => void run(async () => {
                await onApply({ ...pending, changes: pending.changes.filter((change) => selected.includes(change.id)) });
                setPending(null);
                setSelected([]);
                setStatus('Changes applied.');
              })}><Text style={styles.buttonText}>Apply {selected.length || ''} {selected.length === 1 ? 'change' : 'changes'}</Text></Pressable>
            </View>
          </View>
        )}
      </ScrollView>
      {!!status && <Text accessibilityLiveRegion="polite" style={styles.status}>{status}</Text>}
      {onUndo && !pending && (
        <Pressable accessibilityRole="button" disabled={busy} style={styles.secondary} onPress={() => void run(async () => {
          await onUndo();
          setStatus('Last Assistant changes undone.');
        })}><Text style={styles.privacy}>Undo last Assistant changes</Text></Pressable>
      )}
      <View style={styles.row}>
            <TextInput style={styles.input} accessibilityLabel="Message Assistant" placeholder="Message Assistant"
              value={draft} onChangeText={setDraft} maxLength={1500} editable={!busy && !pending} onSubmitEditing={send} returnKeyType="send" />
            <Pressable accessibilityRole="button" disabled={busy || !draft.trim() || !!pending} style={[styles.button, (busy || !draft.trim() || !!pending) && styles.disabled]} onPress={send}>
              <Text style={styles.buttonText}>{busy ? 'Wait…' : 'Send'}</Text>
            </Pressable>
      </View>
    </View>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  shell: { flex: 1, width: '100%', maxWidth: 960, alignSelf: 'center', backgroundColor: colors.surface },
  header: { padding: 12, borderBottomWidth: 1, borderBottomColor: colors.line, gap: 4 },
  headingRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  privacy: { fontSize: 13, color: colors.accent, padding: 5 },
  title: { fontSize: 17, fontWeight: '800', color: colors.ink },
  thread: { flex: 1 },
  threadContent: { padding: 12, gap: 10 },
  note: { color: colors.statusText, fontSize: 14, lineHeight: 20 },
  bubble: { alignSelf: 'flex-start', maxWidth: '92%', backgroundColor: colors.surfaceHover, color: colors.ink, borderRadius: 9, padding: 10, lineHeight: 20 },
  user: { alignSelf: 'flex-end', backgroundColor: colors.accentTint },
  option: { borderWidth: 1, borderColor: colors.line, borderRadius: 8, padding: 8, gap: 3 },
  optionSelected: { borderColor: colors.accentBorder, backgroundColor: colors.accentTint },
  optionTitle: { fontSize: 14, fontWeight: '700', color: colors.ink },
  proposal: { padding: 9, gap: 6, borderWidth: 1, borderColor: colors.accentBorder, borderRadius: 10 },
  row: { padding: 8, flexDirection: 'row', gap: 6, alignItems: 'center' },
  button: { minHeight: 44, paddingHorizontal: 12, justifyContent: 'center', borderRadius: 8, backgroundColor: colors.accent },
  buttonText: { color: colors.white, fontWeight: '700' },
  secondary: { minHeight: 44, paddingHorizontal: 10, justifyContent: 'center' },
  disabled: { opacity: 0.5 },
  status: { paddingHorizontal: 10, color: colors.statusText },
  input: { flex: 1, minHeight: 44, paddingHorizontal: 10, borderColor: colors.line, borderWidth: 1, borderRadius: 8, color: colors.ink },
});
