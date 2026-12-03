// The Valley Explorer banner for Home's Play card: a wide valley drawn for a short, wide box. The trail starts at
// the bottom edge and ends at a hut on the hill; the river starts at the foot of a mountain and runs off the
// bottom edge, so neither floats at any width. Anchored to the bottom (xMidYMax slice): a wider box trims sky,
// a narrower one trims the sides. Colours are the game's own palette.

import Svg, { Circle, Path, Rect } from 'react-native-svg';

import { colors as valley } from '@/game/valley/ui/theme';

export function ValleyBanner() {
  return (
    <Svg width="100%" height="100%" viewBox="0 0 400 160" preserveAspectRatio="xMidYMax slice">
      <Rect x={0} y={0} width={400} height={160} fill={valley.sky} />
      <Circle cx={334} cy={34} r={16} fill={valley.accentSoft} />
      <Path d="M0 96 L46 58 L82 84 L130 34 L176 80 L214 56 L250 80 L300 44 L350 82 L400 62 V160 H0Z" fill={valley.mountain} />
      <Path d="M120 44 L130 34 L141 45 L135 43 L130 48 L125 43Z" fill={valley.surface} opacity={0.9} />
      <Path d="M291 53 L300 44 L310 54 L305 52 L300 57 L295 52Z" fill={valley.surface} opacity={0.9} />
      {/* two hills, then the river on top of them, from the mountain's foot to the bottom edge */}
      <Path d="M0 108 C70 88 130 92 200 104 S330 96 400 100 V160 H0Z" fill={valley.hill} />
      <Path d="M0 134 C80 118 150 122 230 134 S350 130 400 126 V160 H0Z" fill={valley.hillDark} />
      <Path
        d="M297 100 C290 114 318 122 302 134 C290 144 300 152 290 160 L332 160 C332 151 316 143 328 133 C340 121 306 113 303 100Z"
        fill={valley.river}
      />
      {/* the trail, from the bottom edge up to the hut */}
      <Path
        d="M66 160 C86 146 150 148 140 133 C131 120 166 116 178 104"
        stroke={valley.path}
        strokeWidth={6}
        strokeDasharray="1 9"
        strokeLinecap="round"
        fill="none"
      />
      <Rect x={170} y={93} width={16} height={11} fill={valley.surface} />
      <Path d="M166 94 L178 84 L190 94Z" fill={valley.accent} />
      <Rect x={176} y={98} width={4} height={6} fill={valley.ink} />
      {/* trees standing on the hills */}
      <Rect x={39} y={122} width={3} height={10} fill={valley.primaryDark} />
      <Circle cx={40.5} cy={118} r={8} fill={valley.primary} />
      <Rect x={366} y={116} width={3} height={10} fill={valley.primaryDark} />
      <Circle cx={367.5} cy={112} r={7} fill={valley.primary} />
      <Rect x={236} y={97} width={2} height={6} fill={valley.primaryDark} />
      <Circle cx={237} cy={95} r={4.5} fill={valley.primary} />
    </Svg>
  );
}
