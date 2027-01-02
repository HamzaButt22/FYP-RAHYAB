// The windows open over an Apna Mela screen. Each is open at most once: a double tap on a tent used to open the stall
// picker twice, and the copy left behind covered the game with a "Let's go!" that did nothing.

interface Open {
  name: string;
  title?: string;
}

/** `open` with `next` on top, or unchanged when that window is already open (a question counts by its title). */
export function withOverlay<T extends Open>(open: T[], next: T): T[] {
  return open.some((o) => o.name === next.name && o.title === next.title) ? open : [...open, next];
}
