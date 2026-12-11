// Drawings for the Electronics bench, in breadboard units (1 = one hole pitch, 0.1 inch). Parts are drawn like
// the real thing: a white board with red and blue rail lines, black DIP chips with a notch and their number,
// banded resistors, LEDs that glow with their current, blue slide switches, coloured jumper wires.
import { memo, type ReactNode } from 'react';
import { Circle, G, Line, Path, Rect, Text as SvgText } from 'react-native-svg';

import { bands } from '@/labs/engine/circuits';
import { BAND_HEX, BOARD_HEX as H, WIRE_HEX, type WireColour } from '@/labs/kit/theme';
import { COLS, HOLES, holeXY } from '@/workbench/sim/breadboard';
import { CHIPS } from '@/workbench/sim/parts';
import { labelOf } from '@/workbench/sim/sheets';
import type { Bench, Placed, SimResult, Terminal } from '@/workbench/sim/simulate';

export const BOARD = { x0: -0.6, y0: -1.6, x1: COLS + 1.6, y1: 18.6 };
const HOLE = 0.42;

/** The board, its holes, rail lines, row letters and column numbers. Drawn once. */
export const BoardDrawing = memo(function BoardDrawing() {
  return (
    <G>
      <Rect x={BOARD.x0} y={BOARD.y0} width={BOARD.x1 - BOARD.x0} height={BOARD.y1 - BOARD.y0} rx={0.6} fill={H.board} stroke={H.boardEdge} strokeWidth={0.12} />
      <Rect x={BOARD.x0} y={8.1} width={BOARD.x1 - BOARD.x0} height={0.8} fill={H.boardEdge} />
      {[
        [-0.75, H.railMinus], [1.75, H.railPlus], [15.25, H.railMinus], [17.75, H.railPlus],
      ].map(([y, c]) => (
        <Line key={String(y)} x1={2} x2={COLS - 1} y1={y as number} y2={y as number} stroke={c as string} strokeWidth={0.12} />
      ))}
      {[
        [0, '−', H.railMinus], [1, '+', H.railPlus], [16, '−', H.railMinus], [17, '+', H.railPlus],
      ].map(([y, s, c]) => (
        <G key={String(y)}>
          <SvgText x={0.9} y={(y as number) + 0.28} fontSize={0.9} fontWeight="bold" fill={c as string} textAnchor="middle">{s as string}</SvgText>
          <SvgText x={COLS + 0.4} y={(y as number) + 0.28} fontSize={0.9} fontWeight="bold" fill={c as string} textAnchor="middle">{s as string}</SvgText>
        </G>
      ))}
      {'abcdefghij'.split('').map((r) => {
        const y = holeXY(`${r}1`).y + 0.22;
        return (
          <G key={r}>
            <SvgText x={-0.1} y={y} fontSize={0.6} fill={H.print} textAnchor="middle">{r}</SvgText>
            <SvgText x={COLS + 1.1} y={y} fontSize={0.6} fill={H.print} textAnchor="middle">{r}</SvgText>
          </G>
        );
      })}
      {Array.from({ length: 13 }, (_, i) => (i === 0 ? 1 : i * 5)).map((c) => (
        <G key={c}>
          <SvgText x={c} y={2.35} fontSize={0.55} fill={H.print} textAnchor="middle">{c}</SvgText>
          <SvgText x={c} y={15.05} fontSize={0.55} fill={H.print} textAnchor="middle">{c}</SvgText>
        </G>
      ))}
      {HOLES.map((h) => {
        const { x, y } = holeXY(h);
        return <Rect key={h} x={x - HOLE / 2} y={y - HOLE / 2} width={HOLE} height={HOLE} rx={0.06} fill={H.hole} />;
      })}
    </G>
  );
});

/** Holes picked or joined to the one tapped, drawn over the board. */
export function HoleMarks({ holes, colour }: { holes: readonly string[]; colour: string }) {
  return (
    <G>
      {holes.map((h) => {
        const { x, y } = holeXY(h);
        return <Rect key={h} x={x - 0.36} y={y - 0.36} width={0.72} height={0.72} rx={0.12} fill="none" stroke={colour} strokeWidth={0.16} />;
      })}
    </G>
  );
}

const LED_HEX = { red: H.ledRed, yellow: H.ledYellow, green: H.ledGreen, blue: H.ledBlue } as const;

export function PartDrawing({ p, sim, dx = 0, dy = 0, faded = false, selected = false }: {
  p: Placed;
  sim?: SimResult;
  dx?: number;
  dy?: number;
  faded?: boolean;
  selected?: boolean;
}) {
  const pts = p.pins.map((h) => {
    const { x, y } = holeXY(h);
    return { x: x + dx, y: y + dy };
  });
  const outline = selected ? H.picked : undefined;
  let body: ReactNode = null;

  const chip = CHIPS[p.kind];
  if (chip) {
    const half = chip.pins / 2;
    const [x0, x1] = [pts[0].x - 0.5, pts[half - 1].x + 0.5];
    const [y0, y1] = [pts[half].y + 0.45, pts[0].y - 0.45];
    body = (
      <G>
        {pts.map((q, i) => (
          <Rect key={i} x={q.x - 0.16} y={i < half ? y1 - 0.1 : q.y} width={0.32} height={i < half ? q.y - y1 + 0.1 : y0 - q.y + 0.1} fill={H.pin} />
        ))}
        <Rect x={x0} y={y0} width={x1 - x0} height={y1 - y0} rx={0.15} fill={p.burnt ? H.burnt : H.chip} stroke={outline ?? H.chipEdge} strokeWidth={selected ? 0.18 : 0.06} />
        <Path d={`M ${x0} ${(y0 + y1) / 2 - 0.35} A 0.35 0.35 0 0 1 ${x0} ${(y0 + y1) / 2 + 0.35}`} fill={H.chipEdge} stroke={H.chipText} strokeWidth={0.04} />
        <Circle cx={x0 + 0.45} cy={y1 - 0.4} r={0.13} fill={H.chipText} />
        <SvgText x={(x0 + x1) / 2} y={(y0 + y1) / 2 + 0.22} fontSize={0.62} fill={H.chipText} textAnchor="middle" fontWeight="bold">{p.kind}</SvgText>
        <SvgText x={x1 - 0.3} y={y0 + 0.55} fontSize={0.42} fill={H.chipText} textAnchor="end">{p.id}</SvgText>
      </G>
    );
  } else if (p.kind === 'slide') {
    const [a, , c] = pts;
    const on = !!p.closed;
    body = (
      <G>
        <Rect x={a.x - 0.55} y={a.y - 0.55} width={c.x - a.x + 1.1} height={1.1} rx={0.15} fill={H.slideBody} stroke={outline ?? H.chipEdge} strokeWidth={selected ? 0.18 : 0.05} />
        <Rect x={(on ? c.x - 0.9 : a.x - 0.35)} y={a.y - 0.35} width={1.25} height={0.7} rx={0.1} fill={H.slideKnob} />
        <SvgText x={(a.x + c.x) / 2} y={a.y - 0.75} fontSize={0.7} fontWeight="bold" fill={H.print} textAnchor="middle">{labelOf(p.id)}</SvgText>
      </G>
    );
  } else if (pts.length === 2) {
    const [a, b] = pts;
    const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const [ux, uy] = [(b.x - a.x) / len, (b.y - a.y) / len];
    const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    const angle = (Math.atan2(uy, ux) * 180) / Math.PI;
    const lead = <Line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={H.lead} strokeWidth={0.13} strokeLinecap="round" />;
    if (p.kind === 'resistor') {
      const w = Math.min(2.6, len - 0.4);
      const code = bands(p.nominal ?? p.ohms ?? 1000);
      body = (
        <G>
          {lead}
          <G transform={`translate(${mid.x} ${mid.y}) rotate(${angle})`}>
            <Rect x={-w / 2} y={-0.32} width={w} height={0.64} rx={0.3} fill={p.burnt ? H.burnt : H.resistorBody} stroke={outline ?? H.print} strokeWidth={selected ? 0.16 : 0.04} />
            {!p.burnt && code.map((c, i) => (
              <Rect key={i} x={-w / 2 + w * (0.18 + i * 0.16 + (i === 3 ? 0.1 : 0))} y={-0.32} width={w * 0.08} height={0.64} fill={BAND_HEX[c]} />
            ))}
          </G>
        </G>
      );
    } else if (p.kind === 'led') {
      const lit = sim?.leds[p.id]?.lit ?? 0;
      const colour = p.burnt ? H.burnt : lit > 0 ? LED_HEX[p.colour ?? 'red'] : H.ledOff;
      const tip = { x: mid.x + ux * 0.2, y: mid.y + uy * 0.2 };
      body = (
        <G>
          {lead}
          {lit > 0 ? <Circle cx={mid.x} cy={mid.y} r={1.4} fill={LED_HEX[p.colour ?? 'red']} opacity={0.15 + 0.45 * lit} /> : null}
          <Circle cx={mid.x} cy={mid.y} r={0.62} fill={colour} opacity={lit > 0 ? 1 : 0.75} stroke={outline ?? H.print} strokeWidth={selected ? 0.16 : 0.05} />
          <Circle cx={mid.x} cy={mid.y} r={0.62} fill={LED_HEX[p.colour ?? 'red']} opacity={p.burnt ? 0 : 0.35} />
          {/* the flat edge marks the cathode (the short leg) */}
          <Line x1={tip.x + ux * 0.45 - uy * 0.5} y1={tip.y + uy * 0.45 + ux * 0.5} x2={tip.x + ux * 0.45 + uy * 0.5} y2={tip.y + uy * 0.45 - ux * 0.5} stroke={H.print} strokeWidth={0.1} />
          {labelOf(p.id).length === 1 ? (
            <SvgText x={mid.x} y={mid.y - 0.85} fontSize={0.7} fontWeight="bold" fill={H.print} textAnchor="middle">{labelOf(p.id)}</SvgText>
          ) : null}
        </G>
      );
    } else {
      body = lead;
    }
  }
  return <G opacity={faded ? 0.55 : 1}>{body}</G>;
}

export function WireDrawing({ a, b, colour, selected }: { a: string; b: string; colour?: string; selected?: boolean }) {
  const p = holeXY(a);
  const q = holeXY(b);
  const len = Math.hypot(q.x - p.x, q.y - p.y);
  const bow = Math.min(1.5, len * 0.12);
  const [mx, my] = [(p.x + q.x) / 2 - ((q.y - p.y) / (len || 1)) * bow, (p.y + q.y) / 2 + ((q.x - p.x) / (len || 1)) * bow];
  const hex = WIRE_HEX[(colour as WireColour) ?? 'blue'] ?? WIRE_HEX.blue;
  return (
    <G>
      {selected ? <Path d={`M ${p.x} ${p.y} Q ${mx} ${my} ${q.x} ${q.y}`} stroke={H.picked} strokeWidth={0.55} fill="none" strokeLinecap="round" /> : null}
      <Path d={`M ${p.x} ${p.y} Q ${mx} ${my} ${q.x} ${q.y}`} stroke={hex} strokeWidth={0.3} fill="none" strokeLinecap="round" />
      <Circle cx={p.x} cy={p.y} r={0.2} fill={H.pin} />
      <Circle cx={q.x} cy={q.y} r={0.2} fill={H.pin} />
    </G>
  );
}

const CLIP: Record<Terminal, string> = { 'PSU5+': H.clipPlus, 'PSUV+': H.clipVar, 'PSU-': H.clipCom };
export const TERMINAL_TEXT: Record<Terminal, string> = { 'PSU5+': '+5V', 'PSUV+': '+V', 'PSU-': 'COM' };

/** Supply leads come in from above the board, meter probes from below. */
export function Leads({ bench, selected }: { bench: Bench; selected?: string | null }) {
  return (
    <G>
      {bench.leads.map((l, i) => {
        const { x, y } = holeXY(l.hole);
        return (
          <G key={`l${i}`}>
            <Path d={`M ${x} ${y} C ${x} ${y - 2} ${x + 1} ${BOARD.y0 - 1} ${x + 1} ${BOARD.y0 - 4}`} stroke={CLIP[l.terminal]} strokeWidth={0.35} fill="none" />
            <Rect x={x - 0.4} y={y - 0.9} width={0.8} height={1.1} rx={0.2} fill={CLIP[l.terminal]} stroke={selected === `lead:${i}` ? H.picked : H.chipEdge} strokeWidth={selected === `lead:${i}` ? 0.2 : 0.05} />
            <SvgText x={x} y={y - 1.15} fontSize={0.55} fontWeight="bold" fill={H.print} textAnchor="middle">{TERMINAL_TEXT[l.terminal]}</SvgText>
          </G>
        );
      })}
      {bench.dmms.flatMap((d, m) =>
        (['red', 'black'] as const).map((side) => {
          const hole = d[side];
          if (!hole) return null;
          const { x, y } = holeXY(hole);
          const c = side === 'red' ? H.probeRed : H.probeBlack;
          return (
            <G key={`${m}${side}`}>
              <Path d={`M ${x} ${y} C ${x + 0.5} ${y + 2} ${x + 2} ${BOARD.y1} ${x + 2} ${BOARD.y1 + 4}`} stroke={c} strokeWidth={0.3} fill="none" />
              <Path d={`M ${x} ${y} L ${x + 0.35} ${y + 1.6} L ${x - 0.35} ${y + 1.6} Z`} fill={c} />
              <Circle cx={x} cy={y} r={0.16} fill={H.pin} />
              <SvgText x={x + 0.7} y={y + 1.5} fontSize={0.55} fontWeight="bold" fill={H.print}>{m + 1}</SvgText>
            </G>
          );
        }),
      )}
    </G>
  );
}

/** Which placed part is under a point (in board units), so a part can be picked up by its body. */
export function partAtPoint(bench: Bench, x: number, y: number): Placed | null {
  for (let i = bench.parts.length - 1; i >= 0; i--) {
    const p = bench.parts[i];
    const pts = p.pins.map(holeXY);
    const chip = CHIPS[p.kind];
    if (chip) {
      const half = chip.pins / 2;
      if (x >= pts[0].x - 0.6 && x <= pts[half - 1].x + 0.6 && y >= pts[half].y - 0.4 && y <= pts[0].y + 0.4) return p;
    } else if (p.kind === 'slide') {
      if (x >= pts[0].x - 0.6 && x <= pts[2].x + 0.6 && Math.abs(y - pts[0].y) <= 0.7) return p;
    } else if (pts.length === 2) {
      const [a, b] = pts;
      const len2 = (b.x - a.x) ** 2 + (b.y - a.y) ** 2 || 1;
      const t = Math.max(0, Math.min(1, ((x - a.x) * (b.x - a.x) + (y - a.y) * (b.y - a.y)) / len2));
      if (Math.hypot(x - (a.x + t * (b.x - a.x)), y - (a.y + t * (b.y - a.y))) <= 0.7) return p;
    }
  }
  return null;
}
