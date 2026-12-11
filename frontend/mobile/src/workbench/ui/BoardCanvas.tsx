// The breadboard you build on: one finger drags the board around (or a part, if you start on one), two fingers
// pinch to zoom, a tap picks a hole or a part. React Native's own PanResponder, so no new native code.
import { useEffect, useRef, useState } from 'react';
import { PanResponder, StyleSheet, View, type GestureResponderEvent, type LayoutChangeEvent } from 'react-native';
import Svg, { G } from 'react-native-svg';

import { BOARD_HEX } from '@/labs/kit/theme';
import { nearestHole } from '@/workbench/sim/breadboard';
import type { Bench, SimResult } from '@/workbench/sim/simulate';

import { BOARD, BoardDrawing, HoleMarks, Leads, PartDrawing, WireDrawing, partAtPoint } from './drawings';

export interface Tap {
  hole: string | null;
  /** The part whose body was tapped, if any. */
  partId: string | null;
}

interface View2 {
  scale: number; // screen points per hole pitch
  x: number; // board units at the left edge
  y: number; // board units at the top edge
}

const SLOP = 8;
const BOARD_W = BOARD.x1 - BOARD.x0;
const BOARD_H = BOARD.y1 - BOARD.y0;

export function BoardCanvas({
  bench,
  sim,
  picked,
  joined,
  selected,
  canDrag,
  onTap,
  onMovePart,
  label,
}: {
  bench: Bench;
  sim: SimResult;
  /** Holes the student has picked for the part or wire in hand. */
  picked: readonly string[];
  /** Holes joined to the last hole tapped. */
  joined: readonly string[];
  selected: string | null;
  canDrag: boolean;
  onTap: (t: Tap) => void;
  onMovePart: (id: string, dx: number, dy: number) => void;
  label: string;
}) {
  const [view, setView] = useState<View2>({ scale: 0, x: 0, y: 0 });
  const [drag, setDrag] = useState<{ id: string; dx: number; dy: number } | null>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const sizeRef = useRef(size);
  const origin = useRef({ x: 0, y: 0 });
  const viewRef = useRef(view);
  const props = useRef({ bench, canDrag, onTap, onMovePart });
  useEffect(() => {
    viewRef.current = view;
    sizeRef.current = size;
    props.current = { bench, canDrag, onTap, onMovePart };
  });

  const fit = (w: number, h: number): View2 => {
    const scale = Math.min(w / BOARD_W, h / BOARD_H);
    return { scale, x: BOARD.x0 - (w / scale - BOARD_W) / 2, y: BOARD.y0 - (h / scale - BOARD_H) / 2 };
  };
  const onLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    sizeRef.current = { w: width, h: height };
    setSize({ w: width, h: height });
    setView(fit(width, height));
  };

  const pan = useRef<{
    start: View2;
    x0: number;
    y0: number;
    moved: boolean;
    pinch: { dist: number; mid: { x: number; y: number }; start: View2 } | null;
    part: string | null;
  } | null>(null);

  const local = (e: GestureResponderEvent, i = 0) => {
    const t = e.nativeEvent.touches[i] ?? e.nativeEvent;
    return { x: t.pageX - origin.current.x, y: t.pageY - origin.current.y };
  };
  const toBoard = (p: { x: number; y: number }, v: View2) => ({ x: v.x + p.x / v.scale, y: v.y + p.y / v.scale });
  const clamp = (v: View2): View2 => {
    const { w, h } = sizeRef.current;
    const min = fit(w, h).scale;
    const scale = Math.min(min * 5, Math.max(min, v.scale));
    const [vw, vh] = [w / scale, h / scale];
    const x = Math.min(BOARD.x1 - vw / 4, Math.max(BOARD.x0 - (vw * 3) / 4, v.x));
    const y = Math.min(BOARD.y1 - vh / 4, Math.max(BOARD.y0 - (vh * 3) / 4, v.y));
    return { scale, x, y };
  };

  // Refs are read only inside gesture callbacks, never during render (lint false positive, as in MiniGameStage).
  // eslint-disable-next-line react-hooks/refs
  const [responder] = useState(() =>
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (e) => {
        // The board is the touch target (the Svg ignores touches), so pageX - locationX is where it sits on screen.
        const n = e.nativeEvent;
        origin.current = { x: n.pageX - n.locationX, y: n.pageY - n.locationY };
        const p = local(e);
        const v = viewRef.current;
        const b = toBoard(p, v);
        const { bench: bn, canDrag: drags } = props.current;
        pan.current = { start: v, x0: p.x, y0: p.y, moved: false, pinch: null, part: drags ? (partAtPoint(bn, b.x, b.y)?.id ?? null) : null };
      },
      onPanResponderMove: (e, g) => {
        const s = pan.current;
        if (!s) return;
        if (Math.hypot(g.dx, g.dy) > SLOP) s.moved = true;
        if (e.nativeEvent.touches.length >= 2) {
          const [a, c] = [local(e, 0), local(e, 1)];
          const dist = Math.hypot(a.x - c.x, a.y - c.y);
          const mid = { x: (a.x + c.x) / 2, y: (a.y + c.y) / 2 };
          if (!s.pinch) s.pinch = { dist, mid, start: viewRef.current };
          s.part = null;
          setDrag(null);
          const p0 = s.pinch;
          const scale = p0.start.scale * (dist / (p0.dist || 1));
          const anchor = toBoard(p0.mid, p0.start); // keep the point between the fingers under them
          setView(clamp({ scale, x: anchor.x - mid.x / scale, y: anchor.y - mid.y / scale }));
          return;
        }
        if (s.pinch) return; // one finger left after a pinch: wait for release
        if (s.part) {
          const v = s.start;
          setDrag({ id: s.part, dx: Math.round(g.dx / v.scale), dy: Math.round(g.dy / v.scale) });
          return;
        }
        setView(clamp({ ...s.start, x: s.start.x - g.dx / s.start.scale, y: s.start.y - g.dy / s.start.scale }));
      },
      onPanResponderRelease: (_e, g) => {
        const s = pan.current;
        pan.current = null;
        setDrag(null);
        if (!s || s.pinch) return;
        if (s.part && s.moved) {
          const [dx, dy] = [Math.round(g.dx / s.start.scale), Math.round(g.dy / s.start.scale)];
          if (dx || dy) props.current.onMovePart(s.part, dx, dy);
          return;
        }
        if (s.moved) return;
        const b = toBoard({ x: s.x0, y: s.y0 }, s.start);
        props.current.onTap({ hole: nearestHole(b.x, b.y), partId: partAtPoint(props.current.bench, b.x, b.y)?.id ?? null });
      },
      onPanResponderTerminate: () => {
        pan.current = null;
        setDrag(null);
      },
    }),
  );

  const { w, h } = size;
  const ready = view.scale > 0 && w > 0;
  return (
    <View
      style={styles.fill}
      onLayout={onLayout}
      accessible
      accessibilityRole="image"
      accessibilityLabel={label}
      {...responder.panHandlers}
    >
      {ready ? (
        <Svg width={w} height={h} viewBox={`${view.x} ${view.y} ${w / view.scale} ${h / view.scale}`} pointerEvents="none">
          <BoardDrawing />
          <G>
            {bench.wires.map((wire, i) => (
              <WireDrawing key={`w${i}`} a={wire.a} b={wire.b} colour={wire.colour} selected={selected === `wire:${i}`} />
            ))}
            {bench.parts.map((p) => (
              <PartDrawing key={p.id} p={p} sim={sim} selected={selected === `part:${p.id}`} faded={drag?.id === p.id} />
            ))}
            {drag ? <PartDrawing p={bench.parts.find((p) => p.id === drag.id)!} dx={drag.dx} dy={drag.dy} sim={sim} selected /> : null}
            <Leads bench={bench} selected={selected} />
          </G>
          <HoleMarks holes={joined} colour={BOARD_HEX.joined} />
          <HoleMarks holes={picked} colour={BOARD_HEX.picked} />
        </Svg>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({ fill: { flex: 1, overflow: 'hidden' } });
