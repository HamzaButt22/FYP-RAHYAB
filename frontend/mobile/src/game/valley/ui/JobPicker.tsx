/** All the jobs at once, in a sheet: the player picks any of them, as often as they like. */
import { StyleSheet, Text, View } from 'react-native';
import type { TaskDef } from '../core/tasks';
import { Button, Sheet, Tap } from './components';
import { TaskGlyph } from './icons';
import { Say } from './Say';
import { colors, radius, space, type, useLandscape } from './theme';

export interface JobChoice { id: string; label: string; glyph: TaskDef['glyph']; tint: string; note?: string; full?: boolean }

export function JobPicker({ visible, jobs, onPick, onClose }: { visible: boolean; jobs: JobChoice[]; onPick: (id: string) => void; onClose: () => void }) {
  const landscape = useLandscape();
  return (
    <Sheet visible={visible} title="Which job would you like to do?" onClose={onClose}
      actions={(
        <View style={st.row}>
          <Button label="Not now" variant="secondary" onPress={onClose} style={{ flex: 1 }} testID="choose-close" />
          <Say text={`Which job would you like to do? ${jobs.filter((j) => !j.full).map((j) => j.label).join('. ')}.`} auto={false} />
        </View>
      )}>
      <View style={st.grid}>
        {jobs.map((j) => (
          <Tap key={j.id} disabled={j.full} onPress={() => onPick(j.id)} testID={`choose-${j.id}`}
            accessibilityLabel={`${j.label}${j.note ? `. ${j.note}` : ''}`} style={[st.job, { borderColor: j.tint, width: landscape ? '32%' : '48.5%' }, j.full && { opacity: 0.45 }]}>
            <TaskGlyph glyph={j.glyph} size={30} color={j.tint} />
            <View style={landscape ? { flex: 1 } : undefined}>
              <Text style={[st.jobText, !landscape && { textAlign: 'center' }]}>{j.label}</Text>
              {j.note ? <Text style={[type.small, !landscape && { textAlign: 'center' }]}>{j.note}</Text> : null}
            </View>
          </Tap>
        ))}
      </View>
    </Sheet>
  );
}

const st = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  job: { minHeight: 64, flexGrow: 1, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', alignContent: 'center', justifyContent: 'center', gap: space.sm, backgroundColor: colors.surface, borderWidth: 2, borderRadius: radius.md, padding: space.sm },
  jobText: { fontSize: 16, lineHeight: 20, fontWeight: '700', color: colors.ink },
});
