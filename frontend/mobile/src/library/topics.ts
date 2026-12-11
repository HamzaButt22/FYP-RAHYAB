// The topic map (FR-114, RFC-0006 section 7): what each path teaches, with the labs and courses for each
// topic. Pure functions over the bundled concepts.json, so they can be tested without React Native.

export interface Topic {
  id: string;
  title: string;
  summary: string;
  paths: string[];
  grade: number;
  source: string;
  source_url: string | null;
  slo: string[];
  verification: 'checked' | 'reported';
  check_with?: string;
  courses: string[];
  labs: string[];
}

export interface TopicMap {
  topics: Topic[];
}

export const topicsForPath = (map: TopicMap, pathId: string): Topic[] => map.topics.filter((t) => t.paths.includes(pathId));

/** Lab ids for the student's paths, in topic-map order, once each. */
export function labsForPaths(map: TopicMap, paths: string[]): string[] {
  const out: string[] = [];
  for (const t of map.topics) {
    if (!t.paths.some((p) => paths.includes(p))) continue;
    for (const lab of t.labs) if (!out.includes(lab)) out.push(lab);
  }
  return out;
}

/** Topics that have a learning check in any pack. */
export const checkTopics = (packs: { items: { topic: string }[] }[]): Set<string> =>
  new Set(packs.flatMap((p) => p.items.map((i) => i.topic)));
