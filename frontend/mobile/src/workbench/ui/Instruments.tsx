// The bench instruments: a bench power supply (fixed 5 V and a 0–15 V channel with a current limit), two digital
// multimeters with a rotary dial, jacks and probes, and an IC tester. They look and behave like school lab kit.
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { AppText } from '@/components/AppText';
import { ChoiceRow } from '@/components/ChoiceRow';
import { MONO } from '@/labs/kit/Bench';
import { BOARD_HEX as H } from '@/labs/kit/theme';
import { t } from '@/labs/t';
import { radius, space, touchMin } from '@/theme/tokens';
import { testChip } from '@/workbench/sim/parts';
import type { Bench, DmmMode, Placed, SimResult, Terminal } from '@/workbench/sim/simulate';

import { Dial, Knob } from './Knob';

/** A small physical button on an instrument face. */
export function FaceButton({ label, onPress, active, a11y }: { label: string; onPress: () => void; active?: boolean; a11y?: string }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={a11y ?? label}
      accessibilityState={{ selected: !!active }}
      onPress={onPress}
      style={[styles.faceButton, { borderColor: active ? H.picked : H.chipEdge, backgroundColor: active ? H.picked : H.knob }]}
    >
      <AppText variant="label" style={{ color: active ? H.chipEdge : H.knobMark }}>
        {label}
      </AppText>
    </Pressable>
  );
}

function Lcd({ text, unit, flags, colour = H.lcdText, bg = H.lcd, label }: { text: string; unit: string; flags?: string; colour?: string; bg?: string; label: string }) {
  return (
    <View accessible accessibilityLabel={label} style={[styles.lcd, { backgroundColor: bg }]}>
      <AppText style={[styles.lcdText, { color: colour }]}>{text || ' '}</AppText>
      <AppText variant="label" style={{ color: colour, fontFamily: MONO }}>
        {unit}
      </AppText>
      {flags ? (
        <AppText variant="caption" style={[styles.lcdFlag, { color: colour }]}>
          {flags}
        </AppText>
      ) : null}
    </View>
  );
}

export function SupplyPanel({
  bench,
  sim,
  update,
  holding,
  onHoldLead,
}: {
  bench: Bench;
  sim: SimResult;
  update: (f: (b: Bench) => Bench) => void;
  holding: Terminal | null;
  onHoldLead: (t: Terminal) => void;
}) {
  const { psu } = bench;
  const v = sim.psu.variable;
  const f = sim.psu.fixed;
  const set = (patch: Partial<Bench['psu']>) => update((b) => ({ ...b, psu: { ...b.psu, ...patch } }));
  const terminals: [Terminal, string, string][] = [
    ['PSU5+', '+5 V', H.clipPlus],
    ['PSUV+', '+V', H.clipVar],
    ['PSU-', 'COM', H.clipCom],
  ];
  return (
    <View style={[styles.instrument, { backgroundColor: H.psuBody }]}>
      <View style={styles.row}>
        <AppText variant="label" style={[styles.flex, styles.ink]}>
          {t('bench.psu.title')}
        </AppText>
        <Pressable
          accessibilityRole="switch"
          accessibilityLabel={t('bench.psu.power')}
          accessibilityState={{ checked: psu.on }}
          onPress={() => set({ on: !psu.on })}
          style={[styles.rocker, { backgroundColor: psu.on ? H.socket : H.knob }]}
        >
          <AppText variant="label" style={{ color: H.knobMark }}>
            {psu.on ? t('bench.on') : t('bench.off')}
          </AppText>
        </Pressable>
      </View>
      <View style={styles.row}>
        <Lcd
          bg={H.psuFace}
          colour={H.psuDigits}
          text={psu.on ? v.v.toFixed(1) : ''}
          unit="V"
          label={t('bench.psu.varRead', { v: psu.on ? v.v.toFixed(1) : '0', a: psu.on ? v.i.toFixed(3) : '0' })}
        />
        <Lcd bg={H.psuFace} colour={H.psuAmps} text={psu.on ? v.i.toFixed(3) : ''} unit="A" flags={v.cc ? 'CC' : undefined} label={v.cc ? t('bench.psu.cc') : ' '} />
      </View>
      <View style={styles.row}>
        <Knob label={t('bench.psu.volts')} value={psu.varVolts} min={0} max={15} step={0.1} display={`${psu.varVolts.toFixed(1)} V`} onChange={(x) => set({ varVolts: x })} textColor={H.chipEdge} />
        <Knob label={t('bench.psu.limit')} value={psu.varLimit} min={0.01} max={1} step={0.01} display={`${psu.varLimit.toFixed(2)} A`} onChange={(x) => set({ varLimit: x })} textColor={H.chipEdge} />
        <View style={styles.flex}>
          <AppText variant="caption" style={styles.ink}>{t('bench.psu.fixed', { a: psu.on ? f.i.toFixed(3) : '0.000' })}</AppText>
          {f.cc ? <AppText variant="caption" style={styles.ink}>{t('bench.psu.cc')}</AppText> : null}
        </View>
      </View>
      <View style={styles.row}>
        {terminals.map(([term, text, colour]) => (
          <Pressable
            key={term}
            accessibilityRole="button"
            accessibilityLabel={t('bench.psu.leadA11y', { terminal: text })}
            accessibilityState={{ selected: holding === term }}
            onPress={() => onHoldLead(term)}
            style={styles.terminal}
          >
            <View style={[styles.post, { backgroundColor: colour, borderColor: holding === term ? H.picked : H.chipEdge }]} />
            <AppText variant="label" style={styles.ink}>{text}</AppText>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

const MODES: DmmMode[] = ['off', 'dcv', 'dca', 'ohm', 'continuity', 'diode'];
const MODE_TEXT: Record<DmmMode, string> = { off: 'OFF', dcv: 'V⎓', dca: 'mA', ohm: 'Ω', continuity: '•)))', diode: '→|' };

export function MeterPanel({
  index,
  bench,
  sim,
  update,
  holding,
  onHoldProbe,
}: {
  index: number;
  bench: Bench;
  sim: SimResult;
  update: (f: (b: Bench) => Bench) => void;
  holding: 'red' | 'black' | null;
  onHoldProbe: (side: 'red' | 'black') => void;
}) {
  const d = bench.dmms[index];
  const r = sim.dmms[index];
  const set = (patch: Partial<Bench['dmms'][number]>) =>
    update((b) => ({ ...b, dmms: b.dmms.map((m, i) => (i === index ? { ...m, ...patch } : m)) }));
  const flags = [r.warning === 'fuse' ? 'FUSE' : '', r.beep ? 'BEEP' : '', r.warning === 'live' ? t('bench.dmm.liveFlag') : ''].filter(Boolean).join(' ');
  const name = t('bench.dmm.name', { n: index + 1 });
  return (
    <View style={[styles.instrument, { backgroundColor: H.dmmBody }]}>
      <AppText variant="label" style={{ color: H.chipEdge }}>
        {name}
      </AppText>
      <Lcd
        text={d.mode === 'off' ? '' : r.display}
        unit={d.mode === 'off' ? '' : r.unit}
        flags={flags}
        label={d.mode === 'off' ? t('bench.dmm.offA11y', { name }) : t('bench.dmm.readA11y', { name, value: r.display, unit: r.unit, flags })}
      />
      <View style={[styles.row, styles.dmmFace, { backgroundColor: H.dmmFace }]}>
        <Dial
          label={t('bench.dmm.dial', { name })}
          options={MODES}
          value={d.mode}
          text={(m) => MODE_TEXT[m]}
          spoken={(m) => t(`bench.dmm.modes.${m}`)}
          onChange={(mode) => set({ mode })}
          textColor={H.knobMark}
        />
        <View style={styles.jacks}>
          {(['A', 'COM', 'V'] as const).map((jack) => {
            const plugged = jack === 'COM' || d.redJack === jack;
            const colour = jack === 'COM' ? H.probeBlack : H.probeRed;
            return (
              <Pressable
                key={jack}
                accessibilityRole="button"
                accessibilityLabel={jack === 'COM' ? t('bench.dmm.comJack') : t('bench.dmm.jackA11y', { jack: jack === 'A' ? 'A' : 'VΩ' })}
                accessibilityState={{ selected: plugged }}
                disabled={jack === 'COM'}
                onPress={() => set({ redJack: jack as 'A' | 'V' })}
                style={styles.jack}
              >
                <View style={[styles.post, { backgroundColor: plugged ? colour : H.chipEdge, borderColor: H.knobMark }]} />
                <AppText variant="caption" style={{ color: H.knobMark }}>
                  {jack === 'V' ? 'VΩ' : jack}
                </AppText>
              </Pressable>
            );
          })}
        </View>
      </View>
      <View style={styles.row}>
        <FaceButton label={t('bench.dmm.red')} active={holding === 'red'} onPress={() => onHoldProbe('red')} a11y={t('bench.dmm.redA11y', { name })} />
        <FaceButton label={t('bench.dmm.black')} active={holding === 'black'} onPress={() => onHoldProbe('black')} a11y={t('bench.dmm.blackA11y', { name })} />
        {d.red || d.black ? <FaceButton label={t('bench.dmm.lift')} onPress={() => set({ red: null, black: null })} a11y={t('bench.dmm.liftA11y', { name })} /> : null}
        {!d.fuse ? <FaceButton label={t('bench.dmm.fuse')} onPress={() => set({ fuse: true })} a11y={t('bench.dmm.fuseA11y', { name })} /> : null}
      </View>
    </View>
  );
}

/** Put a chip in the socket, press Test: every gate through every input, like a real IC tester. */
export function TesterPanel({ chips, marked, onMark }: { chips: Placed[]; marked?: string; onMark: (id: string) => void }) {
  const [chip, setChip] = useState<string | null>(null);
  const [result, setResult] = useState<string>('');
  const inSocket = chips.find((c) => c.id === chip);
  return (
    <View style={[styles.instrument, { backgroundColor: H.psuBody }]}>
      <AppText variant="label" style={styles.ink}>{t('bench.tester.title')}</AppText>
      {chips.length === 0 ? (
        <AppText variant="caption" style={styles.ink}>{t('bench.tester.noChips')}</AppText>
      ) : (
        <ChoiceRow
          options={chips.map((c) => c.id)}
          value={chip}
          onChange={(id) => {
            setChip(id);
            setResult('');
          }}
          optionLabel={(id) => t('bench.tester.put', { id })}
        />
      )}
      <Lcd text={result} unit="" label={result || t('bench.tester.ready')} bg={H.psuFace} colour={H.psuAmps} />
      <View style={styles.row}>
        <FaceButton
          label={t('bench.tester.test')}
          a11y={t('bench.tester.testA11y')}
          onPress={() => {
            if (!inSocket) return setResult(t('bench.tester.empty'));
            const r = testChip(inSocket.kind, inSocket.fault);
            setResult(r.pass ? `${inSocket.kind} PASS` : `${inSocket.kind} FAIL ${r.failedGates.map((g) => `G${g}`).join(' ')}`);
          }}
        />
        {inSocket ? (
          <FaceButton
            label={marked === inSocket.id ? t('bench.tester.marked') : t('bench.tester.mark')}
            active={marked === inSocket.id}
            a11y={t('bench.tester.markA11y', { id: inSocket.id })}
            onPress={() => onMark(inSocket.id)}
          />
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  // instrument faces keep their real colours in dark mode, so their text stays dark too
  ink: { color: H.chipEdge },
  instrument: { borderRadius: radius.md, padding: space[3], gap: space[2] },
  row: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: space[2] },
  flex: { flex: 1 },
  lcd: { flexDirection: 'row', alignItems: 'baseline', gap: space[1], paddingHorizontal: space[3], paddingVertical: space[2], borderRadius: radius.sm, minWidth: 120 },
  lcdText: { fontFamily: MONO, fontSize: 28, lineHeight: 34 },
  lcdFlag: { marginLeft: 'auto', fontFamily: MONO },
  rocker: { minHeight: touchMin, minWidth: touchMin * 1.4, borderRadius: radius.sm, alignItems: 'center', justifyContent: 'center' },
  terminal: { alignItems: 'center', minWidth: touchMin, minHeight: touchMin, justifyContent: 'center' },
  post: { width: 28, height: 28, borderRadius: 14, borderWidth: 3 },
  faceButton: { minHeight: touchMin, paddingHorizontal: space[3], borderRadius: radius.sm, borderWidth: 2, justifyContent: 'center' },
  dmmFace: { borderRadius: radius.sm, padding: space[2], justifyContent: 'space-between' },
  jacks: { gap: space[1] },
  jack: { alignItems: 'center', minWidth: touchMin, minHeight: touchMin },
});
