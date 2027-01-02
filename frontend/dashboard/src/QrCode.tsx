// A QR code drawn in the page. The sign-in key is inside it, so it is never sent to a QR website or put in a URL.

import { toQR } from 'toqr';

const QUIET = 4; // the empty border a scanner needs, in squares

/** One SVG path with a square for every dark module, and the width of the code with its border. */
export function qrPath(text: string): { path: string; size: number } {
  const cells = toQR(text);
  const width = Math.sqrt(cells.length);
  let path = '';
  cells.forEach((dark, i) => {
    if (dark) path += `M${(i % width) + QUIET} ${Math.floor(i / width) + QUIET}h1v1h-1z`;
  });
  return { path, size: width + QUIET * 2 };
}

/** Always black on white, whatever the theme: some phones can't scan a code with the colours swapped. */
export function QrCode({ text, label }: { text: string; label: string }) {
  const { path, size } = qrPath(text);
  return (
    <svg className="qr" viewBox={`0 0 ${size} ${size}`} role="img" aria-label={label} shapeRendering="crispEdges">
      <rect width={size} height={size} fill="#fff" />
      <path d={path} fill="#000" />
    </svg>
  );
}
