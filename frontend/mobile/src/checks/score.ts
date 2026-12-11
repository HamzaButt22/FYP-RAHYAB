// Learning checks (FR-112, RFC-0006 section 4): about 9 questions per topic, 3 at each depth. The result is
// three bars and a sentence, never a grade; nothing here leaves the phone (kv `checks:<studentId>`).

export const DEPTHS = ['remember', 'understand', 'apply'] as const;
export type Depth = (typeof DEPTHS)[number];

export interface CheckItem {
  id: string;
  topic: string;
  depth: Depth;
  question: string;
  options: string[];
  answer: number;
  why: string;
}

export interface CheckPack {
  group: string;
  items: CheckItem[];
}

/** Share right per depth; null (no bar) when fewer than 2 items at that depth were answered (TC-CHECK-02). */
export type DepthScores = Record<Depth, number | null>;

export const MIN_ITEMS = 2;
const STRONG = 2 / 3;

export const itemsFor = (packs: CheckPack[], topic: string): CheckItem[] =>
  packs.flatMap((p) => p.items.filter((i) => i.topic === topic));

export function scoreCheck(items: CheckItem[], answers: Record<string, number>): DepthScores {
  const out = {} as DepthScores;
  for (const d of DEPTHS) {
    const answered = items.filter((i) => i.depth === d && answers[i.id] !== undefined);
    out[d] = answered.length < MIN_ITEMS ? null : answered.filter((i) => answers[i.id] === i.answer).length / answered.length;
  }
  return out;
}

export type Change = 'first' | 'canUse' | 'grew' | 'same' | 'review';

/** How the latest try compares with the first one, in words (en.json checks.change.*). */
export function changeLine(first: DepthScores | null, latest: DepthScores): Change {
  if (!first) return 'first';
  if ((latest.apply ?? 0) >= STRONG && (first.apply ?? 0) < STRONG) return 'canUse';
  const sum = (s: DepthScores) => DEPTHS.reduce((n, d) => n + (s[d] ?? 0), 0);
  const diff = sum(latest) - sum(first);
  if (Math.abs(diff) < 1e-9) return 'same';
  return diff > 0 ? 'grew' : 'review';
}

export interface Attempt {
  at: string;
  scores: DepthScores;
}

/** Per topic: the first try (the "before") and the latest one. */
export type CheckHistory = Record<string, { first: Attempt; last: Attempt }>;

export function recordAttempt(history: CheckHistory, topic: string, attempt: Attempt): CheckHistory {
  return { ...history, [topic]: { first: history[topic]?.first ?? attempt, last: attempt } };
}
