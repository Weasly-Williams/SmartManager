import { useRef, useState, type ComponentRef } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { loadCalendarPreferences } from '../storage/calendarPreferences';
import { COLORS } from '../theme/colors';
import type { RoutineTask } from '../types/routine';

export type ProposalChange = { action: 'move' | 'archive'; id: string; date: string | null; start: string | null; end: string | null; reason: string };
export type Proposal = {
  message: string; changes: ProposalChange[]; snapshot: string;
  firstDay: string; lastDay: string; bedtime: string; wakeTime: string;
};
type Turn = { role: 'user' | 'assistant'; text: string };
const API = process.env.EXPO_PUBLIC_API_URL?.replace(/\/+$/, '');

export function scheduleContext(tasks: readonly RoutineTask[], firstDay: string, lastDay: string) {
  return tasks.filter((t) => !t.archived && t.date >= firstDay && t.date <= lastDay).map((t) => ({
    id: t.id, title: t.title, date: t.date, completed: t.completed, priority: t.priority ?? 'unspecified',
    start: t.timeStart, end: t.timeEnd,
  }));
}

export function AssistantChat({ tasks, firstDay, lastDay, onApply }: {
  tasks: readonly RoutineTask[]; firstDay: string; lastDay: string;
  onApply: (proposal: Proposal) => Promise<void>;
}) {
  const [code, setCode] = useState('');
  const [connected, setConnected] = useState(false);
  const [draft, setDraft] = useState('');
  const [messages, setMessages] = useState<Turn[]>([]);
  const [pending, setPending] = useState<Proposal | null>(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const lock = useRef(false);
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);

  async function request(path: string, body?: object) {
    if (!API) throw new Error('Set the app’s API address first.');
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), body ? 55000 : 8000);
    try {
      const response = await fetch(API + '/api/assistant/' + path, {
        method: body ? 'POST' : 'GET',
        headers: { Authorization: 'Bearer ' + code.trim(), 'Content-Type': 'application/json' },
        body: body ? JSON.stringify(body) : undefined, signal: controller.signal,
      });
      const data = await response.json();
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
    if (!prompt || !connected || pending) return;
    void run(async () => {
      const context = scheduleContext(tasks, firstDay, lastDay);
      if (context.length > 120) throw new Error('This week has too many tasks to share at once.');
      const { sleep } = await loadCalendarPreferences();
      const payload = { prompt, history: messages.slice(-8), tasks: context, firstDay, lastDay, bedtime: sleep.bedtime, wakeTime: sleep.wakeTime };
      const response = await request('chat', payload);
      if (typeof response.message !== 'string' || !Array.isArray(response.changes)) throw new Error('Assistant returned an invalid reply.');
      setMessages((prev) => [...prev, { role: 'user', text: prompt }, { role: 'assistant', text: response.message }]);
      setDraft('');
      if (response.changes.length) {
        setPending({ ...response, snapshot: JSON.stringify(context), firstDay, lastDay, bedtime: sleep.bedtime, wakeTime: sleep.wakeTime });
      }
    });
  }

  return (
    <View style={styles.shell}>
      <View style={styles.header}>
        <Text accessibilityRole="header" style={styles.title}>Assistant</Text>
        <Text style={styles.note}>Schedule planning and support, not therapy.</Text>
      </View>
      <ScrollView ref={scroll} style={styles.thread} contentContainerStyle={styles.threadContent}
        keyboardShouldPersistTaps="handled" onContentSizeChange={() => scroll.current?.scrollToEnd()}>
        {messages.length === 0 && (
          <Text style={styles.note}>
            Ask for help planning your week or making it less overwhelming. Sending a message shares this week’s tasks and recent chat with OpenAI. Schedule changes only happen if you apply them.
          </Text>
        )}
        {messages.map((m, index) => (
          <Text key={index} accessibilityLiveRegion={m.role === 'assistant' ? 'polite' : 'none'}
            style={[styles.bubble, m.role === 'user' && styles.user]}>{m.text}</Text>
        ))}
        {pending && (
          <View style={styles.proposal}>
            <Text style={styles.title}>Review changes</Text>
            {pending.changes.map((c) => (
              <Text key={c.id} style={styles.note}>
                {c.action === 'archive' ? 'Archive ' : 'Move '}{tasks.find((t) => t.id === c.id)?.title ?? 'task'}
                {c.action === 'move' ? ' → ' + c.date + (c.start ? ' at ' + c.start + (c.end ? '–' + c.end : '') : ' (no time)') : ''}
                {'\n'}{c.reason}
              </Text>
            ))}
            <View style={styles.row}>
              <Pressable accessibilityRole="button" disabled={busy} style={styles.secondary} onPress={() => setPending(null)}>
                <Text style={styles.note}>Discard</Text>
              </Pressable>
              <Pressable accessibilityRole="button" disabled={busy} style={styles.button} onPress={() => void run(async () => {
                await onApply(pending);
                setPending(null);
                setStatus('Changes applied.');
              })}><Text style={styles.buttonText}>Apply changes</Text></Pressable>
            </View>
          </View>
        )}
      </ScrollView>
      {!!status && <Text accessibilityLiveRegion="polite" style={styles.status}>{status}</Text>}
      <View style={styles.row}>
        {!connected ? (
          <>
            <TextInput style={styles.input} secureTextEntry value={code} onChangeText={setCode} autoCapitalize="none"
              autoCorrect={false} accessibilityLabel="Assistant access code" placeholder="Assistant access code"
              onSubmitEditing={() => { if (code.trim().length >= 24) void run(async () => { await request('health'); setConnected(true); }); }}
            />
            <Pressable accessibilityRole="button" disabled={busy || code.trim().length < 24} style={[styles.button, (busy || code.trim().length < 24) && styles.disabled]}
              onPress={() => void run(async () => { await request('health'); setConnected(true); })}>
              <Text style={styles.buttonText}>Connect</Text>
            </Pressable>
          </>
        ) : (
          <>
            <TextInput style={styles.input} accessibilityLabel="Message Assistant" placeholder="Message Assistant"
              value={draft} onChangeText={setDraft} maxLength={1500} editable={!busy && !pending} onSubmitEditing={send} returnKeyType="send" />
            <Pressable accessibilityRole="button" disabled={busy || !draft.trim() || !!pending} style={[styles.button, (busy || !draft.trim() || !!pending) && styles.disabled]} onPress={send}>
              <Text style={styles.buttonText}>{busy ? 'Wait…' : 'Send'}</Text>
            </Pressable>
          </>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  shell: { flex: 1, width: '100%', maxWidth: 960, alignSelf: 'center', backgroundColor: COLORS.surface },
  header: { padding: 12, borderBottomWidth: 1, borderBottomColor: COLORS.line, gap: 4 },
  title: { fontSize: 17, fontWeight: '800', color: COLORS.ink },
  thread: { flex: 1 },
  threadContent: { padding: 12, gap: 10 },
  note: { color: COLORS.statusText, fontSize: 14, lineHeight: 20 },
  bubble: { alignSelf: 'flex-start', maxWidth: '92%', backgroundColor: COLORS.surfaceHover, color: COLORS.ink, borderRadius: 9, padding: 10, lineHeight: 20 },
  user: { alignSelf: 'flex-end', backgroundColor: COLORS.accentTint },
  proposal: { padding: 9, gap: 6, borderWidth: 1, borderColor: COLORS.accentBorder, borderRadius: 10 },
  row: { padding: 8, flexDirection: 'row', gap: 6, alignItems: 'center' },
  button: { minHeight: 44, paddingHorizontal: 12, justifyContent: 'center', borderRadius: 8, backgroundColor: COLORS.error },
  buttonText: { color: COLORS.white, fontWeight: '700' },
  secondary: { minHeight: 44, paddingHorizontal: 10, justifyContent: 'center' },
  disabled: { opacity: 0.5 },
  status: { paddingHorizontal: 10, color: COLORS.statusText },
  input: { flex: 1, minHeight: 44, paddingHorizontal: 10, borderColor: COLORS.line, borderWidth: 1, borderRadius: 8, color: COLORS.ink },
});
