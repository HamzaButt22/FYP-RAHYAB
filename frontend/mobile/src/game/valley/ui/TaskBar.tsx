/**
 * The white bar under the title in every walking scene. It always answers the two questions a player has:
 * what do I do now, and what is left. "Take me there" walks to the next place, so nobody has to find the way.
 */
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Button, Sheet, Tap } from './components';
import { CheckIcon } from './icons';
import { JobPicker, type JobChoice } from './JobPicker';
import { Say } from './Say';
import { colors, radius, space, type, useLandscape } from './theme';

export interface TodoItem { label: string; note?: string; state: 'done' | 'now' | 'later' }
export interface Task {
  /** what to do now, as one short instruction */
  now: string;
  /** what is left, in a few words */
  left: string;
  /** the button that does the walking; left out when there is no single next place */
  go?: string;
  list: TodoItem[];
  /** when the player may choose: every job at once, so none is missed because it is off the screen; the id is the object to walk to */
  jobs?: JobChoice[];
}

export function TaskBar({ task, onGo, onPick }: { task: Task; onGo?: () => void; onPick?: (id: string) => void }) {
  const landscape = useLandscape();
  const [open, setOpen] = useState(false);
  const [choosing, setChoosing] = useState(false);
  const jobs = task.jobs ?? [];
  const buttons = (
    <View style={st.row}>
      {jobs.length && onPick ? <Tap onPress={() => setChoosing(true)} style={[st.btn, st.go]} accessibilityLabel="Choose a job" testID="task-choose"><Text style={st.goText}>Choose a job ▸</Text></Tap> : null}
      {task.go && onGo ? <Tap onPress={onGo} style={[st.btn, jobs.length ? st.list : st.go]} accessibilityLabel={task.go} testID="task-go"><Text style={jobs.length ? st.listText : st.goText}>{task.go} ▸</Text></Tap> : null}
      <Tap onPress={() => setOpen(true)} style={[st.btn, st.list]} accessibilityLabel="See what is left" testID="task-list"><Text style={st.listText}>What is left</Text></Tap>
      <Say text={`${task.now}. ${task.left}.`} auto={false} size={40} />
    </View>
  );
  return (
    <View style={[st.bar, landscape && st.wide]} testID="task-bar">
      <View style={landscape ? { flex: 1 } : undefined} accessibilityLiveRegion="polite">
        <Text style={st.now} numberOfLines={2}>👉 {task.now}</Text>
        <Text style={type.small} numberOfLines={1}>{task.left}</Text>
      </View>
      {buttons}
      <JobPicker visible={choosing} jobs={jobs} onPick={(id) => { setChoosing(false); onPick?.(id); }} onClose={() => setChoosing(false)} />
      <Sheet visible={open} title="What is left" onClose={() => setOpen(false)} actions={<Button label="OK" onPress={() => setOpen(false)} testID="task-list-ok" />}>
        <Text style={[type.body, { marginBottom: space.sm }]}>Now: {task.now}.</Text>
        {task.list.map((i) => (
          <View key={i.label} style={[st.item, i.state === 'now' && st.itemNow]} accessible accessibilityLabel={`${i.label}. ${i.note ?? WORD[i.state]}`}>
            <View style={[st.dot, i.state === 'done' && { backgroundColor: colors.success, borderColor: colors.success }, i.state === 'now' && { borderColor: colors.accent }]}>
              {i.state === 'done' ? <CheckIcon size={16} color="#FFFFFF" /> : null}
            </View>
            <Text style={[type.body, { flex: 1 }, i.state === 'now' && { fontWeight: '700' }]}>{i.label}</Text>
            <Text style={type.small}>{i.note ?? WORD[i.state]}</Text>
          </View>
        ))}
      </Sheet>
    </View>
  );
}

const WORD: Record<TodoItem['state'], string> = { done: 'Done', now: 'Do this now', later: 'Later' };

const st = StyleSheet.create({
  bar: { backgroundColor: colors.surface, paddingHorizontal: space.md, paddingVertical: space.sm, gap: space.sm, borderBottomWidth: 3, borderBottomColor: colors.accent },
  wide: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: 4 },
  now: { fontSize: 16, lineHeight: 21, fontWeight: '800', color: colors.ink },
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.sm },
  btn: { minHeight: 42, justifyContent: 'center', borderRadius: radius.pill, paddingHorizontal: space.md, borderWidth: 2 },
  go: { backgroundColor: colors.accent, borderColor: colors.accent },
  goText: { color: '#2B1A08', fontWeight: '800', fontSize: 15 },
  list: { backgroundColor: colors.surface, borderColor: colors.primary },
  listText: { color: colors.primaryDark, fontWeight: '800', fontSize: 15 },
  item: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 44, paddingHorizontal: space.sm, borderRadius: radius.sm },
  itemNow: { backgroundColor: colors.accentSoft },
  dot: { width: 24, height: 24, borderRadius: 12, borderWidth: 2, borderColor: colors.locked, alignItems: 'center', justifyContent: 'center' },
});
