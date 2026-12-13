// S-37a Electronics bench (Skill Labs v3, FR-113): a working breadboard bench in landscape. The student takes
// parts from the box, pushes them into the board, lays jumper wires, clips on the supply, measures with two
// multimeters, and asks for a check that tests what the circuit does. The physics is in workbench/sim (tested).
import { router, type Href } from 'expo-router';
import { ArrowLeft, Cable, ClipboardList, Gauge, Lightbulb, Package, ShieldCheck } from 'lucide-react-native';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Animated, Pressable, ScrollView, StyleSheet, Vibration, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppText } from '@/components/AppText';
import { useGameOrientation } from '@/game/valley/game/orientation';
import { WIRE_HEX, type WireColour } from '@/labs/kit/theme';
import { useLabs } from '@/labs/state/LabStore';
import { t } from '@/labs/t';
import { useTheme } from '@/theme/ThemeProvider';
import { radius, space, touchMin } from '@/theme/tokens';
import { HOLES } from '@/workbench/sim/breadboard';
import { footprint, itemAt, moveProblem, placeProblem, tapsFor, wireProblem } from '@/workbench/sim/edit';
import { tariqHint } from '@/workbench/sim/mentor';
import { CHIPS } from '@/workbench/sim/parts';
import { SHEETS, emptyNotebook, record, type CheckResult, type Notebook, type Sheet } from '@/workbench/sim/sheets';
import { emptyBench, simulate, type Bench, type Terminal } from '@/workbench/sim/simulate';

import { BoardCanvas, type Tap } from './BoardCanvas';
import { TERMINAL_TEXT } from './drawings';
import { MeterPanel, SupplyPanel, TesterPanel } from './Instruments';
import { PartsBox, SheetPanel, partName } from './Panels';

const LAB = 'circuits' as const;

type Hold =
  | { kind: 'part'; id: string; taps: string[] }
  | { kind: 'wire'; from: string | null }
  | { kind: 'probe'; meter: number; side: 'red' | 'black' }
  | { kind: 'lead'; terminal: Terminal }
  | null;
type Panel = 'box' | 'meters' | 'sheet' | null;

function Drawer({
  side,
  open,
  children,
  reduceMotion,
  width,
}: {
  side: 'left' | 'right';
  open: boolean;
  children: ReactNode;
  reduceMotion: boolean;
  width: number;
}) {
  const { colors } = useTheme();
  const [x] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (!open) return;
    x.setValue(reduceMotion ? 0 : side === 'left' ? -width : width);
    Animated.timing(x, {
      toValue: 0,
      duration: reduceMotion ? 0 : 180,
      useNativeDriver: true,
    }).start();
  }, [open, reduceMotion, side, width, x]);
  if (!open) return null;
  return (
    <Animated.View
      style={[
        styles.drawer,
        {
          [side]: 0,
          width,
          backgroundColor: colors.bg,
          borderColor: colors.border,
          transform: [{ translateX: x }],
        },
      ]}
    >
      <ScrollView contentContainerStyle={styles.drawerBody}>{children}</ScrollView>
    </Animated.View>
  );
}

function BarButton({
  label,
  icon,
  active,
  onPress,
  a11y,
}: {
  label: string;
  icon?: ReactNode;
  active?: boolean;
  onPress: () => void;
  a11y?: string;
}) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={a11y ?? label}
      accessibilityState={{ selected: !!active }}
      onPress={onPress}
      style={[
        styles.barButton,
        {
          backgroundColor: active ? colors.secondary : colors.surface,
          borderColor: colors.border,
        },
      ]}
    >
      {icon}
      <AppText variant="label" style={{ color: active ? colors.onSecondary : colors.text }}>
        {label}
      </AppText>
    </Pressable>
  );
}

export function BenchView({ sheet, seed }: { sheet: Sheet; seed: string }) {
  useGameOrientation('landscape');
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const { growth, clearLevel, reduceMotion } = useLabs();
  // shortcut: the build and notebook live only while the screen is open; saving them is stage D of the plan.
  const [bench, setBench] = useState<Bench>(() => ({
    ...emptyBench(),
    psu: { on: false, varVolts: 0, varLimit: 0.2 },
  }));
  const [box, setBox] = useState(() => sheet.box(seed));
  const [nb, setNbState] = useState<Notebook>(emptyNotebook);
  const [hold, setHold] = useState<Hold>(null);
  const [wireColour, setWireColour] = useState<WireColour>('red');
  const [selected, setSelected] = useState<string | null>(null);
  const [joined, setJoined] = useState<string[]>([]);
  const [status, setStatus] = useState(t('bench.status.start'));
  const [drawer, setDrawer] = useState<Panel>('sheet');
  const [verdict, setVerdict] = useState<CheckResult | null>(null);
  const [recordNote, setRecordNote] = useState<string | null>(null);

  const sim = useMemo(() => simulate(bench), [bench]);
  const setNb = (f: (n: Notebook) => Notebook) => setNbState((n) => f(n));
  /** Every change goes through the simulation once, so damage is real: a burnt LED or a blown fuse stays. */
  const update = (f: (b: Bench) => Bench) => {
    const r = simulate(f(bench));
    setBench(r.bench);
    const harm = r.events.find((e) => ['led_burnt', 'chip_burnt', 'resistor_burnt', 'dmm_fuse'].includes(e.kind));
    if (!harm) return;
    setStatus(t(`bench.events.${harm.kind}`, 'part' in harm ? { part: harm.part } : { meter: 'meter' in harm ? harm.meter + 1 : 1 }));
    Vibration.vibrate(120);
  };
  const beeping = sim.dmms.some((d) => d.beep);
  useEffect(() => {
    if (beeping) Vibration.vibrate(40);
  }, [beeping]);

  const holdPart = (id: string) => {
    const item = box.find((p) => p.id === id)!;
    setHold({ kind: 'part', id, taps: [] });
    setSelected(null);
    setDrawer(null);
    setStatus(
      CHIPS[item.kind]
        ? t('bench.status.placeChip', { part: partName(item) })
        : item.kind === 'slide'
          ? t('bench.status.placeSlide')
          : t(item.kind === 'led' ? 'bench.status.placeLed' : 'bench.status.placeLegs', { part: partName(item) }),
    );
  };

  const onTap = ({ hole, partId }: Tap) => {
    if (hold?.kind === 'part') {
      if (!hole) return setStatus(t('bench.status.offBoard'));
      const item = box.find((p) => p.id === hold.id)!;
      const taps = [...hold.taps, hole];
      if (taps.length < tapsFor(item.kind)) {
        setHold({ ...hold, taps });
        return setStatus(t(item.kind === 'led' ? 'bench.status.ledCathode' : 'bench.status.secondLeg'));
      }
      const pins = footprint(item.kind, taps);
      if (!pins) {
        setHold({ ...hold, taps: [] });
        return setStatus(
          t(CHIPS[item.kind] ? 'bench.status.chipRow' : item.kind === 'slide' ? 'bench.status.offBoard' : 'bench.status.tooFar'),
        );
      }
      const problem = placeProblem(bench, pins);
      if (problem) {
        setHold({ ...hold, taps: [] });
        return setStatus(t(`bench.status.${problem}`));
      }
      update((b) => ({ ...b, parts: [...b.parts, { ...item, pins }] }));
      setBox((bx) => bx.filter((p) => p.id !== item.id));
      setHold(null);
      return setStatus(t('bench.status.placed', { part: partName(item) }));
    }
    if (hold?.kind === 'wire') {
      if (!hole) return;
      if (!hold.from) {
        if (placeProblem(bench, [hole])) return setStatus(t('bench.status.taken'));
        setHold({ kind: 'wire', from: hole });
        return setStatus(t('bench.status.wireEnd', { hole }));
      }
      const problem = wireProblem(bench, hold.from, hole);
      if (problem) return setStatus(t(`bench.status.${problem}`));
      const from = hold.from;
      update((b) => ({
        ...b,
        wires: [...b.wires, { a: from, b: hole, colour: wireColour }],
      }));
      setHold({ kind: 'wire', from: null });
      return setStatus(t('bench.status.wired', { a: from, b: hole }));
    }
    if (hold?.kind === 'probe') {
      if (!hole) return;
      const { meter, side } = hold;
      update((b) => ({
        ...b,
        dmms: b.dmms.map((d, i) => (i === meter ? { ...d, [side]: hole } : d)),
      }));
      setHold(null);
      setDrawer('meters');
      return setStatus(t('bench.status.probed', { hole }));
    }
    if (hold?.kind === 'lead') {
      if (!hole) return;
      if (placeProblem(bench, [hole]) || bench.leads.some((l) => l.hole === hole)) return setStatus(t('bench.status.taken'));
      const { terminal } = hold;
      update((b) => ({ ...b, leads: [...b.leads, { terminal, hole }] }));
      setHold(null);
      return setStatus(t('bench.status.clipped', { terminal: TERMINAL_TEXT[terminal], hole }));
    }
    // Empty hand: flip a switch, pick something, or show which holes are joined.
    const part = partId ? bench.parts.find((p) => p.id === partId) : undefined;
    // The switch body covers its own pins, so any tap on it flips it (and selects it, so Put back is one tap away).
    const sw = part?.kind === 'slide' ? part : bench.parts.find((p) => p.kind === 'slide' && hole && p.pins.includes(hole));
    if (sw) {
      update((b) => ({ ...b, parts: b.parts.map((p) => (p.id === sw.id ? { ...p, closed: !p.closed } : p)) }));
      setJoined([]);
      return setSelected(`part:${sw.id}`);
    }
    const lead = hole ? bench.leads.findIndex((l) => l.hole === hole) : -1;
    const item = hole ? itemAt(bench, hole) : null;
    const pick =
      lead >= 0
        ? `lead:${lead}`
        : part
          ? `part:${part.id}`
          : item
            ? item.type === 'part'
              ? `part:${item.id}`
              : `wire:${item.index}`
            : null;
    if (pick) {
      setJoined([]);
      setSelected(pick === selected ? null : pick);
      return;
    }
    setSelected(null);
    if (!hole) return setJoined([]);
    const net = sim.netOf(hole);
    setJoined(HOLES.filter((h) => sim.netOf(h) === net));
    const v = sim.volts(hole);
    setStatus(t('bench.status.joined', { hole }) + (bench.psu.on && v !== null ? ` ${t('bench.status.voltsHint')}` : ''));
  };

  const onMovePart = (id: string, dx: number, dy: number) => {
    const r = moveProblem(bench, id, dx, dy);
    if ('error' in r) return setStatus(t(`bench.status.${r.error}`));
    update((b) => ({
      ...b,
      parts: b.parts.map((p) => (p.id === id ? { ...p, pins: r.pins } : p)),
    }));
    setStatus(t('bench.status.moved'));
  };

  const removeSelected = () => {
    if (!selected) return;
    const [kind, key] = selected.split(':');
    if (kind === 'part') {
      const p = bench.parts.find((x) => x.id === key);
      if (p) {
        update((b) => ({ ...b, parts: b.parts.filter((x) => x.id !== key) }));
        setBox((bx) => [...bx, { ...p, pins: [] }]);
      }
    } else if (kind === 'wire')
      update((b) => ({
        ...b,
        wires: b.wires.filter((_, i) => i !== Number(key)),
      }));
    else
      update((b) => ({
        ...b,
        leads: b.leads.filter((_, i) => i !== Number(key)),
      }));
    setSelected(null);
    setStatus(t('bench.status.removed'));
  };
  const selectedText = (() => {
    if (!selected) return '';
    const [kind, key] = selected.split(':');
    if (kind === 'part') {
      const p = bench.parts.find((x) => x.id === key);
      if (!p) return '';
      const where = `${p.pins[0]}${p.pins.length > 1 ? `–${p.pins[p.pins.length - 1]}` : ''}`;
      return p.kind === 'slide'
        ? t('bench.status.flipped', { part: `${partName(p)} (${where})`, state: t(p.closed ? 'bench.on' : 'bench.off') })
        : `${partName(p)}: ${where}`;
    }
    if (kind === 'wire') {
      const w = bench.wires[Number(key)];
      return w ? t('bench.status.wireSel', { a: w.a, b: w.b }) : '';
    }
    const l = bench.leads[Number(key)];
    return l
      ? t('bench.status.leadSel', {
          terminal: TERMINAL_TEXT[l.terminal],
          hole: l.hole,
        })
      : '';
  })();

  const check = () => {
    const r = sheet.check(bench, nb, seed);
    setVerdict(r);
    setDrawer('sheet');
    if (!r.ok) return;
    if (nb.gate) setNb((n) => ({ ...n, passed: [...new Set([...n.passed, n.gate!])] }));
    if (r.key === 'done') clearLevel(LAB, sheet.level, SHEETS.length, { concepts: 4 }, 'solar_grid');
  };
  const onRecord = (label?: string) => {
    const r = record(sheet, sim, nb, label);
    setRecordNote(r.problem ? t(`bench.recordProblem.${r.problem}`) : null);
    if (!r.problem) setNbState(r.notebook);
  };

  const toggle = (d: Panel) => setDrawer((cur) => (cur === d ? null : d));
  const done = (growth.completedLevels[LAB] ?? []).includes(sheet.level);
  const chipsInBox = box.filter((p) => CHIPS[p.kind]);
  const picked = hold?.kind === 'part' ? hold.taps : hold?.kind === 'wire' && hold.from ? [hold.from] : [];
  const iconColour = (on: boolean) => (on ? colors.onSecondary : colors.text);

  return (
    <View
      style={[
        styles.root,
        {
          backgroundColor: colors.bg,
          paddingLeft: insets.left,
          paddingRight: insets.right,
        },
      ]}
    >
      <View style={[styles.bar, { paddingTop: insets.top + space[1], borderColor: colors.border }]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('bench.back')}
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/labs/circuits' as Href))}
          style={styles.iconButton}
        >
          <ArrowLeft size={24} color={colors.text} />
        </Pressable>
        <AppText variant="title" numberOfLines={1} style={styles.title} accessibilityRole="header">
          {t(`bench.sheets.${sheet.id}.title`)}
          {done ? ' ✓' : ''}
        </AppText>
        <BarButton
          label={t('bench.bar.box')}
          icon={<Package size={18} color={iconColour(drawer === 'box')} />}
          active={drawer === 'box'}
          onPress={() => toggle('box')}
        />
        <BarButton
          label={t('bench.bar.wire')}
          icon={<Cable size={18} color={iconColour(hold?.kind === 'wire')} />}
          active={hold?.kind === 'wire'}
          onPress={() => {
            setSelected(null);
            setDrawer(null);
            if (hold?.kind === 'wire') {
              setHold(null);
              return setStatus(t('bench.status.wireOff'));
            }
            setHold({ kind: 'wire', from: null });
            setStatus(t('bench.status.wireStart'));
          }}
        />
        <BarButton
          label={t('bench.bar.meters')}
          icon={<Gauge size={18} color={iconColour(drawer === 'meters')} />}
          active={drawer === 'meters'}
          onPress={() => toggle('meters')}
        />
        <BarButton
          label={t('bench.bar.sheet')}
          icon={<ClipboardList size={18} color={iconColour(drawer === 'sheet')} />}
          active={drawer === 'sheet'}
          onPress={() => toggle('sheet')}
        />
        <BarButton label={t('bench.check')} icon={<ShieldCheck size={18} color={colors.text} />} onPress={check} />
        <BarButton
          label={t('bench.tariq.button')}
          icon={<Lightbulb size={18} color={colors.text} />}
          onPress={() => {
            // Ustad Tariq's Circuit Guide: a rule-based hint from the board itself, offline (TC-BENCH-15)
            setSelected(null);
            setStatus(t('bench.tariq.say', { hint: t(`bench.tariq.${tariqHint(bench)}`) }));
          }}
        />
      </View>

      <View style={styles.flex}>
        <View style={styles.flex}>
          <BoardCanvas
            bench={bench}
            sim={sim}
            picked={picked}
            joined={joined}
            selected={selected}
            canDrag={hold === null}
            onTap={onTap}
            onMovePart={onMovePart}
            label={t('bench.boardA11y', {
              parts: bench.parts.map(partName).join(', ') || t('bench.nothing'),
              wires: bench.wires.length,
            })}
          />
        </View>

        <View style={styles.footer}>
          <View accessibilityLiveRegion="polite" style={[styles.status, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <AppText variant="label" style={styles.flexText}>
              {selected ? selectedText : status}
            </AppText>
            {hold?.kind === 'wire' ? (
              <View style={styles.palette}>
                {(Object.keys(WIRE_HEX) as WireColour[]).map((c) => (
                  <Pressable
                    key={c}
                    accessibilityRole="button"
                    accessibilityLabel={t('bench.wireColour', {
                      colour: t(`bench.colours.${c}`),
                    })}
                    accessibilityState={{ selected: wireColour === c }}
                    onPress={() => setWireColour(c)}
                    style={[
                      styles.swatch,
                      {
                        backgroundColor: WIRE_HEX[c],
                        borderColor: wireColour === c ? colors.focus : colors.border,
                      },
                    ]}
                  />
                ))}
              </View>
            ) : null}
            {selected ? (
              <>
                <BarButton
                  label={t(
                    selected.startsWith('part') ? 'bench.putBack' : selected.startsWith('wire') ? 'bench.removeWire' : 'bench.unclip',
                  )}
                  onPress={removeSelected}
                />
                <BarButton label={t('bench.close')} onPress={() => setSelected(null)} />
              </>
            ) : hold ? (
              <BarButton
                label={t('bench.cancel')}
                onPress={() => {
                  setHold(null);
                  setStatus(t('bench.status.cancelled'));
                }}
              />
            ) : null}
          </View>
        </View>

        <Drawer side="left" open={drawer === 'box'} reduceMotion={reduceMotion} width={300}>
          <AppText variant="title" accessibilityRole="header">
            {t('bench.bar.box')}
          </AppText>
          <PartsBox box={box} holding={hold?.kind === 'part' ? hold.id : null} onPick={holdPart} />
        </Drawer>
        <Drawer side="right" open={drawer === 'meters'} reduceMotion={reduceMotion} width={380}>
          <SupplyPanel
            bench={bench}
            sim={sim}
            update={update}
            holding={hold?.kind === 'lead' ? hold.terminal : null}
            onHoldLead={(terminal) => {
              setHold({ kind: 'lead', terminal });
              setDrawer(null);
              setStatus(
                t('bench.status.clipWhere', {
                  terminal: TERMINAL_TEXT[terminal],
                }),
              );
            }}
          />
          {[0, 1].map((i) => (
            <MeterPanel
              key={i}
              index={i}
              bench={bench}
              sim={sim}
              update={update}
              holding={hold?.kind === 'probe' && hold.meter === i ? hold.side : null}
              onHoldProbe={(side) => {
                setHold({ kind: 'probe', meter: i, side });
                setDrawer(null);
                setStatus(
                  t('bench.status.probeWhere', {
                    side: t(`bench.dmm.${side}`),
                    n: i + 1,
                  }),
                );
              }}
            />
          ))}
          {sheet.notebook === 'tester' || chipsInBox.length ? (
            <TesterPanel chips={chipsInBox} marked={nb.faulty} onMark={(id) => setNb((n) => ({ ...n, faulty: id }))} />
          ) : null}
        </Drawer>
        <Drawer side="right" open={drawer === 'sheet'} reduceMotion={reduceMotion} width={380}>
          <AppText variant="title" accessibilityRole="header">
            {t(`bench.sheets.${sheet.id}.title`)}
          </AppText>
          <SheetPanel sheet={sheet} nb={nb} setNb={setNb} verdict={verdict} recordNote={recordNote} onRecord={onRecord} onCheck={check} />
        </Drawer>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[1],
    paddingHorizontal: space[2],
    paddingBottom: space[1],
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  title: { flex: 1 },
  iconButton: {
    width: touchMin,
    height: touchMin,
    alignItems: 'center',
    justifyContent: 'center',
  },
  barButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[1],
    minHeight: touchMin - 4,
    paddingHorizontal: space[2],
    borderRadius: radius.sm,
    borderWidth: 1,
  },
  flex: { flex: 1 },
  flexText: { flex: 1 },
  drawer: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    borderWidth: StyleSheet.hairlineWidth,
  },
  drawerBody: { padding: space[3], gap: space[3], paddingBottom: space[6] },
  footer: { paddingHorizontal: space[2], paddingBottom: space[2] },
  // fixed height, so the board never moves when a Cancel button appears
  status: {
    minHeight: touchMin + space[2] * 2,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[2],
    padding: space[2],
    borderRadius: radius.md,
    borderWidth: 1,
  },
  palette: { flexDirection: 'row', gap: space[1] },
  swatch: {
    width: touchMin - 8,
    height: touchMin - 8,
    borderRadius: radius.sm,
    borderWidth: 3,
  },
});
