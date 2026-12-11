// The side panels of the Electronics bench: the box of parts for this practical (each chip with its datasheet
// pinout), and the lab sheet: aim, method, the notebook for readings, and "Check my circuit".
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Svg, { G, Rect, Text as SvgText } from 'react-native-svg';

import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { ChoiceRow } from '@/components/ChoiceRow';
import { bands } from '@/labs/engine/circuits';
import { Graph, NumberField, ResultsTable, Verdict } from '@/labs/kit/Bench';
import { fitLine } from '@/labs/kit/science';
import { BOARD_HEX as H } from '@/labs/kit/theme';
import { t } from '@/labs/t';
import { useTheme } from '@/theme/ThemeProvider';
import { radius, space, touchMin } from '@/theme/tokens';
import { holeXY } from '@/workbench/sim/breadboard';
import { footprint } from '@/workbench/sim/edit';
import { CHIPS, pinNames, type Bit } from '@/workbench/sim/parts';
import { GATES, PAIR_LABELS, gateInputs, labelOf, type CheckResult, type Notebook, type Sheet } from '@/workbench/sim/sheets';
import type { Placed } from '@/workbench/sim/simulate';

import { PartDrawing } from './drawings';

/** What a part is called, as a student would say it. Resistors are not labelled: read the bands. */
export function partName(p: Placed): string {
  if (CHIPS[p.kind]) return `${p.kind} (${p.id})`;
  if (p.kind === 'resistor') return t('bench.parts.resistor', { id: p.id });
  if (p.kind === 'led') return t('bench.parts.led', { colour: t(`bench.colours.${p.colour ?? 'red'}`), name: labelOf(p.id) });
  if (p.kind === 'slide') return t('bench.parts.slide', { name: labelOf(p.id) });
  return p.id;
}
export function partSpoken(p: Placed): string {
  if (p.kind === 'resistor') return `${partName(p)}, ${t('bench.parts.bands', { bands: bands(p.nominal ?? p.ohms ?? 1000).map((b) => t(`bench.bandNames.${b}`)).join(', ') })}`;
  if (CHIPS[p.kind]) return `${partName(p)}, ${CHIPS[p.kind].title}`;
  return partName(p);
}

const PREVIEW: Record<string, string[]> = { slide: ['a2'], resistor: ['a2', 'a6'], led: ['a2', 'a4'] };

function Mini({ p }: { p: Placed }) {
  const pins = footprint(p.kind, CHIPS[p.kind] ? ['f2'] : PREVIEW[p.kind] ?? ['a2', 'a5']) ?? [];
  const pts = pins.map(holeXY);
  const [x0, x1] = [Math.min(...pts.map((q) => q.x)) - 1.2, Math.max(...pts.map((q) => q.x)) + 1.2];
  const [y0, y1] = [Math.min(...pts.map((q) => q.y)) - 1.4, Math.max(...pts.map((q) => q.y)) + 1.2];
  return (
    <Svg width={84} height={40} viewBox={`${x0} ${y0} ${x1 - x0} ${y1 - y0}`}>
      <PartDrawing p={{ ...p, pins }} />
    </Svg>
  );
}

/** Top view of a DIP chip with its pin names, as in the datasheet. */
function Pinout({ kind }: { kind: string }) {
  const names = pinNames(kind);
  const half = names.length / 2;
  const w = half * 38 + 20;
  return (
    <Svg width={w} height={120} accessibilityLabel={t('bench.parts.pinoutA11y', { kind, pins: names.map((n, i) => `${i + 1} ${n}`).join(', ') })}>
      <Rect x={10} y={30} width={w - 20} height={60} rx={4} fill={H.chip} />
      <Rect x={4} y={52} width={12} height={16} rx={6} fill={H.board} />
      <SvgText x={w / 2} y={66} fontSize={13} fill={H.chipText} textAnchor="middle" fontWeight="bold">{kind}</SvgText>
      {names.map((n, i) => {
        const bottom = i < half;
        const col = bottom ? i : names.length - 1 - i;
        const x = 29 + col * 38;
        return (
          <G key={i}>
            <Rect x={x - 6} y={bottom ? 90 : 18} width={12} height={12} fill={H.pin} />
            <SvgText x={x} y={bottom ? 116 : 12} fontSize={11} fill={H.print} textAnchor="middle">{`${i + 1}`}</SvgText>
            <SvgText x={x} y={bottom ? 84 : 44} fontSize={10} fill={H.chipText} textAnchor="middle">{n}</SvgText>
          </G>
        );
      })}
    </Svg>
  );
}

export function PartsBox({ box, holding, onPick }: { box: Placed[]; holding: string | null; onPick: (id: string) => void }) {
  const { colors } = useTheme();
  const [sheet, setSheet] = useState<string | null>(null);
  if (box.length === 0) return <AppText color="muted">{t('bench.parts.empty')}</AppText>;
  return (
    <View style={styles.list}>
      {box.map((p) => (
        <View key={p.id} style={[styles.boxItem, { borderColor: holding === p.id ? colors.primary : colors.border, backgroundColor: colors.surface }]}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('bench.parts.pickA11y', { part: partSpoken(p) })}
            accessibilityState={{ selected: holding === p.id }}
            onPress={() => onPick(p.id)}
            style={styles.boxRow}
          >
            <Mini p={p} />
            <AppText variant="label" style={styles.flex}>
              {partName(p)}
              {p.burnt ? ` · ${t('bench.parts.burnt')}` : ''}
            </AppText>
          </Pressable>
          {CHIPS[p.kind] ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('bench.parts.datasheetA11y', { kind: p.kind })}
              accessibilityState={{ expanded: sheet === p.id }}
              onPress={() => setSheet(sheet === p.id ? null : p.id)}
              style={styles.link}
            >
              <AppText variant="label" color="secondaryText">
                {sheet === p.id ? t('bench.parts.hideDatasheet') : t('bench.parts.datasheet')}
              </AppText>
            </Pressable>
          ) : null}
          {sheet === p.id ? (
            <View>
              <AppText variant="caption">{CHIPS[p.kind].title}</AppText>
              <Pinout kind={p.kind} />
            </View>
          ) : null}
        </View>
      ))}
    </View>
  );
}

const result = (r: CheckResult | null) => {
  if (!r) return null;
  const params = { ...r.params };
  if (params.should) params.should = t(`bench.${params.should}`);
  if (params.what) params.what = t(`bench.pair.${params.what}`);
  return <Verdict tone={r.ok ? 'ok' : 'fix'} text={t(`bench.result.${r.key}`, params)} />;
};

export function SheetPanel({
  sheet,
  nb,
  setNb,
  verdict,
  recordNote,
  onRecord,
  onCheck,
}: {
  sheet: Sheet;
  nb: Notebook;
  setNb: (f: (n: Notebook) => Notebook) => void;
  verdict: CheckResult | null;
  recordNote: string | null;
  onRecord: (label?: string) => void;
  onCheck: () => void;
}) {
  const { colors } = useTheme();
  const [label, setLabel] = useState<string>('r1');
  const k = `bench.sheets.${sheet.id}`;
  const steps = t(`${k}.steps`).split('\n');
  const answer = (unit: string) => (
    <NumberField label={t(`${k}.answer`)} value={nb.answer} unit={unit} onChange={(answer) => setNb((n) => ({ ...n, answer }))} />
  );
  const gate = nb.gate;
  const ins = gate ? gateInputs(gate) : [];
  const tableKey = `${gate}:LY`;
  const table = nb.table[tableKey] ?? [];

  return (
    <View style={styles.list}>
      <AppText variant="caption" color="muted">
        {t('bench.draft')}
      </AppText>
      <AppText variant="label">{t('bench.aim')}</AppText>
      <AppText>{t(`${k}.aim`)}</AppText>
      <AppText variant="label">{t('bench.method')}</AppText>
      {steps.map((s, i) => (
        <AppText key={i}>{`${i + 1}. ${s}`}</AppText>
      ))}

      {sheet.notebook === 'ohm' ? (
        <>
          <Button label={t('bench.record')} onPress={() => onRecord()} accessibilityHint={t('bench.recordHint')} />
          {recordNote ? <Verdict tone="info" text={recordNote} /> : null}
          <ResultsTable headers={['V (V)', 'I (mA)']} rows={nb.rows.map((r) => [r.v.toFixed(2), r.ma.toFixed(2)])} empty={t('bench.noReadings')} />
          {nb.rows.length ? <Button kind="text" label={t('bench.removeLast')} onPress={() => setNb((n) => ({ ...n, rows: n.rows.slice(0, -1) }))} /> : null}
          {nb.rows.length >= 2 ? (
            <Graph
              points={nb.rows.map((r) => ({ x: r.ma, y: r.v }))}
              xLabel="I (mA)"
              yLabel="V (V)"
              label={t('bench.graphA11y', { n: nb.rows.length })}
              fit={fitLine(nb.rows.map((r) => ({ x: r.ma, y: r.v })))}
            />
          ) : null}
          {answer('Ω')}
        </>
      ) : null}

      {sheet.notebook === 'pair' ? (
        <>
          <ChoiceRow options={PAIR_LABELS} value={label} onChange={setLabel} optionLabel={(l) => t(`bench.pair.${l}`)} />
          <Button label={t('bench.recordAs', { what: t(`bench.pair.${label}`) })} onPress={() => onRecord(label)} />
          {recordNote ? <Verdict tone="info" text={recordNote} /> : null}
          <ResultsTable
            headers={[t('bench.pair.what'), 'R (Ω)']}
            rows={PAIR_LABELS.filter((l) => nb.readings[l] !== undefined).map((l) => [t(`bench.pair.${l}`), String(nb.readings[l])])}
            empty={t('bench.noReadings')}
          />
          {answer('Ω')}
        </>
      ) : null}

      {sheet.notebook === 'answer' ? answer('Ω') : null}

      {sheet.notebook === 'tester' ? (
        <AppText>{nb.faulty ? t('bench.tester.youSaid', { id: nb.faulty }) : t('bench.tester.notYet')}</AppText>
      ) : null}

      {sheet.notebook === 'gates' ? (
        <>
          <AppText variant="label">{t('bench.gates.pick')}</AppText>
          <ChoiceRow
            options={GATES}
            value={gate ?? null}
            onChange={(g) => setNb((n) => ({ ...n, gate: g }))}
            optionLabel={(g) => `${g}${nb.passed.includes(g) ? `, ${t('bench.done')}` : ''}`}
            display={(g) => (nb.passed.includes(g) ? `${g} ✓` : g)}
          />
          {gate ? (
            <View style={[styles.truth, { borderColor: colors.border }]}>
              <View style={styles.truthRow}>
                {[...ins.map(labelOf), 'Y'].map((h) => (
                  <AppText key={h} variant="label" style={styles.truthCell}>
                    {h}
                  </AppText>
                ))}
              </View>
              {Array.from({ length: 1 << ins.length }, (_, n) => {
                const bits = ins.map((_, i) => (n >> (ins.length - 1 - i)) & 1);
                const y = table[n] ?? null;
                return (
                  <View key={n} style={styles.truthRow}>
                    {bits.map((b, i) => (
                      <AppText key={i} style={styles.truthCell}>
                        {b}
                      </AppText>
                    ))}
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={t('bench.gates.cellA11y', { ins: bits.join(' '), y: y === null ? t('bench.gates.blank') : y })}
                      onPress={() =>
                        setNb((nn) => {
                          const next = [...(nn.table[tableKey] ?? Array(1 << ins.length).fill(null))] as (Bit | null)[];
                          next[n] = next[n] === null ? 0 : next[n] === 0 ? 1 : null;
                          return { ...nn, table: { ...nn.table, [tableKey]: next } };
                        })
                      }
                      style={[styles.truthCell, styles.truthInput, { borderColor: colors.primary }]}
                    >
                      <AppText variant="label">{y === null ? '?' : y}</AppText>
                    </Pressable>
                  </View>
                );
              })}
            </View>
          ) : null}
        </>
      ) : null}

      <Button label={t('bench.check')} onPress={onCheck} />
      {result(verdict)}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: space[2] },
  flex: { flex: 1 },
  boxItem: { borderWidth: 2, borderRadius: radius.sm, padding: space[2], gap: space[1] },
  boxRow: { flexDirection: 'row', alignItems: 'center', gap: space[2], minHeight: touchMin },
  link: { minHeight: touchMin, justifyContent: 'center' },
  truth: { borderWidth: 1, borderRadius: radius.sm, padding: space[2], alignSelf: 'flex-start' },
  truthRow: { flexDirection: 'row', alignItems: 'center' },
  truthCell: { width: touchMin, minHeight: touchMin, textAlign: 'center', textAlignVertical: 'center', alignItems: 'center', justifyContent: 'center' },
  truthInput: { borderWidth: 2, borderRadius: radius.sm },
});
