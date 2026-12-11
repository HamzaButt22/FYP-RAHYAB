// Bench colours for Skill Labs v2: a lab notebook (paper, grid, ink) and instrument faces (dark readouts).
// Follows the app's light / dark / high-contrast mode (FR-97). UI colours come from the app theme; these are
// only for drawings. Resistor band colours are the standard colour code, so they never change with the mode.
import type { BandColour } from '../engine/circuits.ts';

export type BenchScheme = 'light' | 'dark' | 'contrast';

export const benchColors = {
  light: {
    paper: '#FBF8F2', grid: '#E9E1D3', ink: '#1F2326', inkMuted: '#5A5650', wire: '#2B3A42', live: '#B54A2F',
    face: '#1C2628', faceText: '#BFEBD2', faceMuted: '#7E9C90', body: '#E2CBA4', plot: '#17696A', fit: '#B54A2F',
    fault: '#B42318',
  },
  dark: {
    paper: '#16201F', grid: '#25312F', ink: '#F3ECE1', inkMuted: '#A9B3AE', wire: '#C9D4CF', live: '#F0957A',
    face: '#0B1112', faceText: '#BFEBD2', faceMuted: '#7E9C90', body: '#C9AE82', plot: '#6FCBC5', fit: '#F0957A',
    fault: '#FF8A80',
  },
  contrast: {
    paper: '#FFFFFF', grid: '#BDBDBD', ink: '#000000', inkMuted: '#2B2B2B', wire: '#000000', live: '#8A2A12',
    face: '#000000', faceText: '#FFFFFF', faceMuted: '#D0D0D0', body: '#E2CBA4', plot: '#0A4D4D', fit: '#8A2A12',
    fault: '#8A1A10',
  },
} as const satisfies Record<BenchScheme, Record<string, string>>;

export type BenchColors = Record<keyof (typeof benchColors)['light'], string>;

export const BAND_HEX: Record<BandColour, string> = {
  black: '#111111', brown: '#7B3F1D', red: '#C62828', orange: '#EF6C00', yellow: '#F9D71C', green: '#2E7D32',
  blue: '#1565C0', violet: '#7B1FA2', grey: '#8A8A8A', white: '#F5F5F5', gold: '#C9A227',
};

/** Real objects on the Electronics bench keep their real colours in every mode, like resistor bands. */
export const BOARD_HEX = {
  board: '#F3F0E8', boardEdge: '#CFC8B8', hole: '#3B3B3B', railPlus: '#C62828', railMinus: '#1565C0', print: '#6B665C',
  joined: '#2E9E5B', picked: '#F2B33D', chip: '#1E1E1E', chipEdge: '#000000', chipText: '#D6D6D6', pin: '#B9BCC0',
  lead: '#9EA3A8', resistorBody: '#D9C39A', burnt: '#3E2F22', slideBody: '#2C4F86', slideKnob: '#ECECEC',
  ledRed: '#C62828', ledYellow: '#F2C200', ledGreen: '#2E9E5B', ledBlue: '#1E6FD9', ledOff: '#7A7A7A',
  probeRed: '#D32F2F', probeBlack: '#222222', clipPlus: '#C62828', clipVar: '#E07B00', clipCom: '#222222',
  dmmBody: '#F2C200', dmmFace: '#2A2A2A', lcd: '#C7D3B5', lcdText: '#111111', psuBody: '#D5D8DB', psuFace: '#101418',
  psuDigits: '#FF5A3C', psuAmps: '#6CFF8A', knob: '#303438', knobMark: '#FFFFFF', socket: '#2E7D32',
} as const;

/** Jumper wire colours: red for +, black for 0 V, the rest for signals, as in a school lab. */
export const WIRE_HEX = { red: '#D32F2F', black: '#212121', blue: '#1E63C4', green: '#2E8B3E', yellow: '#E6B800', orange: '#E07B00', white: '#E8E8E8' } as const;
export type WireColour = keyof typeof WIRE_HEX;
