import { describe, expect, it } from 'vitest';

import { qrPath } from './QrCode';

const URI = 'otpauth://totp/Rahyaab:teacher%40school.example?secret=ABCDEFGHIJKLMNOPQRSTUVWXYZ234567&issuer=Rahyaab&algorithm=SHA1&digits=6&period=30';

describe('the sign-in QR code', () => {
  const { path, size } = qrPath(URI);
  const dark = new Set([...path.matchAll(/M(\d+) (\d+)h/g)].map((m) => `${m[1]},${m[2]}`));

  it('has the empty border and the three corner squares a scanner looks for', () => {
    expect((size - 8 - 17) % 4).toBe(0); // a real QR size: 21, 25, 29…
    for (const cell of dark) for (const n of cell.split(',').map(Number)) expect(n >= 4 && n < size - 4).toBe(true);
    for (const [x, y] of [[4, 4], [size - 11, 4], [4, size - 11]] as const) {
      for (let i = 0; i < 7; i++) {
        expect(dark.has(`${x + i},${y}`) && dark.has(`${x},${y + i}`) && dark.has(`${x + i},${y + 6}`)).toBe(true);
      }
      expect(dark.has(`${x + 1},${y + 1}`)).toBe(false);
      expect(dark.has(`${x + 3},${y + 3}`)).toBe(true);
    }
  });

  it('changes with the key', () => {
    expect(qrPath(URI.replace('ABCD', 'BBCD')).path).not.toBe(path);
  });
});
