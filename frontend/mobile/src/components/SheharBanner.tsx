// The Naya Shehar banner for Home's Play card: the town's six districts as one street of buildings, each roof or
// awning in its district's own colour, all standing on the same ground line above the road. Drawn like
// ValleyBanner: anchored to the bottom (xMidYMax slice), so a wider box trims sky and a narrower one the sides.
// Colours come from the game's palette and districts (src/game/shehar).

import Svg, { Circle, G, Path, Rect } from 'react-native-svg';

import { districtById, type DistrictId } from '@/game/shehar/game/world/districts';
import { palette } from '@/game/shehar/ui/tokens';

const GROUND = 126; // every building, tree and pole stands on this line
type Shape = 'dome' | 'awning' | 'pillars' | 'sawtooth' | 'pitched';
const STREET: { id: DistrictId; x: number; w: number; h: number; shape: Shape }[] = [
  { id: 'science_corner', x: 18, w: 54, h: 50, shape: 'dome' },
  { id: 'rang_bazaar', x: 84, w: 46, h: 38, shape: 'awning' },
  { id: 'records_house', x: 140, w: 62, h: 56, shape: 'pillars' },
  { id: 'workshop_lane', x: 214, w: 50, h: 42, shape: 'sawtooth' },
  { id: 'community_square', x: 274, w: 60, h: 52, shape: 'pitched' },
  { id: 'market_road', x: 344, w: 44, h: 36, shape: 'awning' },
];

function Building({ id, x, w, h, shape }: (typeof STREET)[number]) {
  const accent = districtById(id).accent;
  const top = GROUND - h;
  const mid = x + w / 2;
  return (
    <>
      {shape === 'dome' ? <Path d={`M${mid - 14} ${top} A14 14 0 0 1 ${mid + 14} ${top}Z`} fill={accent} /> : null}
      {shape === 'pitched' ? <Path d={`M${x - 4} ${top} L${mid} ${top - 18} L${x + w + 4} ${top}Z`} fill={accent} /> : null}
      {shape === 'pillars' ? <Path d={`M${x - 3} ${top} L${mid} ${top - 14} L${x + w + 3} ${top}Z`} fill={accent} /> : null}
      {shape === 'sawtooth' ? (
        <Path d={`M${x} ${top} L${x} ${top - 12} L${x + w / 3} ${top} L${x + w / 3} ${top - 12} L${x + (2 * w) / 3} ${top} L${x + (2 * w) / 3} ${top - 12} L${x + w} ${top}Z`} fill={accent} />
      ) : null}
      {/* the walls, with a shaded right side */}
      <Rect x={x} y={top} width={w} height={h} fill={palette.paper} />
      <Rect x={x + w - 5} y={top} width={5} height={h} fill={palette.cream} />
      {shape === 'awning' ? <Rect x={x - 3} y={top + h * 0.45} width={w + 6} height={8} fill={accent} /> : null}
      {shape === 'pillars'
        ? [0.18, 0.4, 0.6, 0.82].map((f) => <Rect key={f} x={x + w * f - 2} y={top + 6} width={4} height={h - 6} fill={accent} opacity={0.35} />)
        : null}
      {/* two windows and a door that reaches the ground */}
      <Rect x={x + 7} y={top + 8} width={9} height={9} fill={palette.sky} />
      <Rect x={x + w - 18} y={top + 8} width={9} height={9} fill={palette.sky} />
      <Rect x={mid - 5} y={GROUND - 16} width={10} height={16} fill={palette.ink} />
      <Rect x={x} y={top} width={w} height={3} fill={accent} />
    </>
  );
}

export function SheharBanner() {
  return (
    <Svg width="100%" height="100%" viewBox="0 0 400 160" preserveAspectRatio="xMidYMax slice">
      <Rect x={0} y={0} width={400} height={160} fill={palette.sky} />
      <Circle cx={360} cy={30} r={15} fill={palette.sun} />
      {/* a flagpole on Community Square, standing on the ground */}
      <Rect x={338} y={GROUND - 74} width={2} height={74} fill={palette.inkSoft} />
      <Path d={`M340 ${GROUND - 74} L356 ${GROUND - 68} L340 ${GROUND - 62}Z`} fill={palette.saffron} />
      {STREET.map((b) => (
        <G key={b.id}>
          <Building {...b} />
        </G>
      ))}
      {/* trees between districts */}
      {[78, 208, 268].map((x) => (
        <G key={x}>
          <Rect x={x - 1.5} y={GROUND - 12} width={3} height={12} fill={palette.inkSoft} />
          <Circle cx={x} cy={GROUND - 16} r={7} fill={palette.leaf} />
        </G>
      ))}
      {/* grass, then the road with its middle line, down to the bottom edge */}
      <Rect x={0} y={GROUND} width={400} height={10} fill={palette.leaf} />
      <Rect x={0} y={GROUND + 10} width={400} height={160 - GROUND - 10} fill={palette.cream} />
      <Path d={`M0 ${GROUND + 22} H400`} stroke={palette.saffron} strokeWidth={3} strokeDasharray="14 10" />
    </Svg>
  );
}
