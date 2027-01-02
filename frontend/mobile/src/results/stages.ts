// What each class is shown: the TypeScript copy of backend/scoring stages.py, for the result this phone works
// out offline (FR-49). Same ids and codes as the server; scorer.test.ts checks 200 golden profiles. Left out, as
// the server result replaces this one after sync: how the student moved on since earlier classes (`progress`
// needs earlier results) and the stream check (FR-99). Change the Python first, then this file, then re-run
// `uv run python tools/golden_profiles.py` in backend/scoring.

import type { Course, CoursesData } from '../library/courses.ts';
import type { RiasecCode } from '../game/picks.ts';
import { recommend, type Card, type Context, type LocalResult, type Path, type ScoringData, type StreamsData } from './scorer.ts';

export interface StageArea {
  id: string;
  name: string;
  about: string;
  members: string[];
  streams: string[];
  subjects: string[];
  activities: string[];
  learn: string[];
}
export interface StagesData {
  version: string;
  areas: StageArea[];
  bridges: { areas: string[]; fields: { id: string; name: string; about: string }[]; learn: string[] }[];
  topics: { id: string; name: string; level: 'beginner' | 'intermediate'; courses: string[] }[];
}

export type StageName = 'explore' | 'subjects' | 'stream' | 'continue' | 'summary';
export type Kind = 'area' | 'group' | 'stream' | 'field';
export interface Academic {
  state: 'current' | 'open' | 'verify' | 'change_needed' | 'not_practical';
  code: string;
}
export interface Continuity {
  code: string;
  verified: boolean;
}
export type StageCard = Card & { kind: Kind; academic: Academic; continuity?: Continuity };
export type StageReason = { code: string; types?: RiasecCode[]; families?: string[]; areas?: string[] };
export interface StageItem {
  stream_id: string;
  kind: Kind;
  fit_band: Card['fit_band'];
  reasons: StageReason[];
  academic: Academic;
  continuity?: Continuity;
}
export interface TopicPick {
  topic: string;
  level: 'beginner' | 'intermediate';
  area: string;
  courses: { id: string; when: 'now' | 'later' }[];
}
export interface Progress {
  from_grade: number | null;
  previous_group: string | null;
  suggested: string[];
  chosen: string | null;
  match: 'suggested' | 'different' | 'unknown';
  interests_before: RiasecCode[];
  interests_new: RiasecCode[];
}
export interface Guidance {
  stage: StageName;
  grade: number;
  related: StageItem[];
  courses: TopicPick[];
  alternatives: StageItem[];
  /** Only the server knows earlier results. */
  progress?: Progress | null;
  missing: string[];
}
export interface StageResult extends LocalResult {
  ranked: StageCard[];
  guidance: Guidance;
}

/** The name of an interest area or a mixed field; null for anything else (a path is named by pathName). */
export function stageName(data: StagesData, id: string): string | null {
  const all = [...data.areas, ...data.bridges.flatMap((b) => b.fields)];
  return all.find((x) => x.id === id)?.name ?? null;
}

const STAGE_FOR: Record<number, StageName> = { 8: 'explore', 9: 'subjects', 10: 'stream', 11: 'continue', 12: 'summary' };
const MODE_FOR: Record<number, string> = { 8: 'explore', 9: 'matric', 10: 'inter', 11: 'continue', 12: 'summary' };
const TOPICS_PER_AREA: Record<number, number> = { 8: 2, 9: 2, 10: 3, 11: 3, 12: 4 };
const MAX_TOPICS: Record<number, number> = { 8: 4, 9: 4, 10: 6, 11: 6, 12: 8 };
const MAX_FIELDS = 4;
const COURSES_PER_TOPIC = 1;
const SCIENCE_NEEDED = 'Matric in a Science group';
const IMPRACTICAL = new Set(['needs_biology', 'science_expected']);

/** stages.py _area_result: the ranking of every class 11-12 path, read as interest areas. An area stands where
 * its best-ranked path stands, with that path's fit and reasons; it has no score of its own. */
function areaResult(ranking: LocalResult, stages: StagesData): LocalResult {
  const areaOf = new Map(stages.areas.flatMap((a) => a.members.map((m) => [m, a.id] as const)));
  const cards = new Map<string, Card>();
  for (const card of ranking.ranked) {
    const area = areaOf.get(card.stream_id);
    if (area === undefined || cards.has(area)) continue;
    const reasons = card.reasons.filter((r) => r.code !== 'keeps_doors_open');
    cards.set(area, { ...card, stream_id: area, reasons, doors: [], plan_b: [] });
  }
  return { ...ranking, ranked: [...cards.values()].slice(0, 3) };
}

const bridge = (stages: StagesData, a: string, b: string) => stages.bridges.find((x) => x.areas.includes(a) && x.areas.includes(b))!;

function toCard(card: Card, kind: Kind, state: Academic['state'], code: string, continuity?: Continuity): StageCard {
  return { ...card, kind, academic: { state, code }, ...(kind === 'area' ? { plan_b: [] } : {}), ...(continuity ? { continuity } : {}) };
}

function groupCard(card: Card, current: string | null, board: string | null, streams: StreamsData): StageCard {
  if (!current) return toCard(card, 'group', 'verify', 'ask_school');
  if (card.stream_id === current) return toCard(card, 'group', 'current', 'current_group', { code: 'same_path', verified: true });
  const rule = streams.routes?.items.find((r) => r.id === 'switch_group_window')?.by_board?.[board ?? ''];
  const verified = rule?.verification === 'primary' || rule?.verification === 'reported';
  return toCard(card, 'group', 'change_needed', 'group_change', { code: 'group_change', verified });
}

// fitcheck.py: the Matric groups a science stream accepts for sure, and the groups with Biology.
const SCIENCE_GROUPS = new Set(['matric_science_bio', 'matric_science_cs']);
const NO_BIOLOGY_GROUPS = new Set(['matric_science_cs', 'matric_humanities', 'matric_tech_fashion', 'matric_tech_computer', 'matric_tech_trade']);

/** Can a student with this Matric group enter this stream? stages.py entry_code with fitcheck.py door_states. */
export function entryCode(path: Path, group: string | null, streams: StreamsData): string {
  const own = streams.by_class['8'].paths.find((p) => p.id === group);
  if (!own) return group === 'o_level' ? 'o_level' : 'group_unknown';
  const needs = path.requires ?? [];
  const openToAny = needs.length > 0 && needs.every((n) => n === 'Matric in any group' || n === 'Matric');
  if (openToAny) return 'entry_met';
  if (needs.includes('Biology at Matric')) {
    if (NO_BIOLOGY_GROUPS.has(own.id)) return 'needs_biology';
    return own.id === 'matric_science_bio' ? 'entry_met' : 'entry_check';
  }
  if (!needs.includes(SCIENCE_NEEDED)) return 'entry_check';
  if (SCIENCE_GROUPS.has(own.id)) return 'entry_met';
  return own.opens?.includes(path.id) ? 'entry_check' : 'science_expected';
}

function streamCard(card: Card, code: string): StageCard {
  if (code === 'needs_biology') return toCard(card, 'stream', 'not_practical', code, { code: 'repeat_year', verified: false });
  if (code === 'entry_met') return toCard(card, 'stream', 'open', code, { code: 'next_step', verified: true });
  return toCard(card, 'stream', 'verify', code);
}

function toItem(c: StageCard): StageItem {
  return {
    stream_id: c.stream_id,
    kind: c.kind,
    fit_band: c.fit_band,
    reasons: c.reasons.filter((r) => r.code !== 'keeps_doors_open'),
    academic: c.academic,
    ...(c.continuity ? { continuity: c.continuity } : {}),
  };
}

function fieldsFor(stages: StagesData, homes: string[], tops: Card[]): StageItem[] {
  let pairs: [string, Card][] = homes.length ? tops.filter((a) => !homes.includes(a.stream_id)).map((a) => [homes[0], a]) : [];
  if (!pairs.length) pairs = [[tops[0].stream_id, tops[1]]];
  return pairs
    .flatMap(([home, area]) =>
      bridge(stages, home, area.stream_id).fields.map(
        (f): StageItem => ({
          stream_id: f.id,
          kind: 'field',
          fit_band: area.fit_band,
          reasons: [{ code: 'joins', areas: [home, area.stream_id] }],
          academic: { state: 'open', code: 'interest_only' },
        })
      )
    )
    .slice(0, MAX_FIELDS);
}

function topicCourses(ids: string[], grade: number, byId: Map<string, Course>): TopicPick['courses'] {
  const now: TopicPick['courses'] = [];
  const later: TopicPick['courses'] = [];
  for (const id of ids) {
    const c = byId.get(id)!;
    if (c.start === 'now' && (c.min_class ?? 0) <= grade && (c.min_age ?? 0) <= grade + 5) now.push({ id, when: 'now' });
    else if (grade >= 11) later.push({ id, when: 'later' });
  }
  return [...now, ...later].slice(0, COURSES_PER_TOPIC);
}

function coursesFor(stages: StagesData, courses: CoursesData, grade: number, homes: string[], tops: Card[]): TopicPick[] {
  const topics = new Map(stages.topics.map((t) => [t.id, t]));
  const areas = new Map(stages.areas.map((a) => [a.id, a]));
  const byId = new Map(courses.courses.map((c) => [c.id, c]));
  const out = new Map<string, TopicPick>();
  for (const { stream_id: area } of tops) {
    const joined = homes.length > 0 && !homes.includes(area);
    const ids = joined ? bridge(stages, homes[0], area).learn : areas.get(area)!.learn;
    for (const id of ids.filter((t) => grade >= 10 || topics.get(t)!.level === 'beginner').slice(0, TOPICS_PER_AREA[grade])) {
      const topic = topics.get(id)!;
      if (!out.has(id)) out.set(id, { topic: id, level: topic.level, area, courses: topicCourses(topic.courses, grade, byId) });
    }
  }
  return [...out.values()].slice(0, MAX_TOPICS[grade]);
}

/** One student's result for their class. Throws like recommend() (InsufficientEvidence, NotSupported). */
export function guide(
  choices: readonly { pair: string; picked: RiasecCode }[],
  context: Context,
  ability: Record<string, number>,
  streams: StreamsData,
  scoring: ScoringData,
  stages: StagesData,
  courses: CoursesData,
  previousGroup: string | null = null
): StageResult {
  const { grade, board, current_group: current } = context;
  const run = (opts: { pool?: Path[]; show?: Set<string>; limit?: number } = {}, ctx = context) => recommend(choices, ctx, ability, streams, scoring, opts);
  const offered = (p: Path) => !p.boards?.length || (board !== null && p.boards.includes(board));
  const oLevel = grade <= 10 && (context.situation === 'o_a_level' || current === 'o_level');
  const groups = streams.by_class['8'].paths.filter(offered);
  const inter = streams.by_class['9-10'].paths;
  const fields = streams.by_class['11-12'].paths.filter(offered);
  const areas = areaResult(run({ pool: fields, limit: fields.length }), stages);
  const explore = areas.ranked.map((c) => toCard(c, 'area', 'open', 'explore'));

  let base = areas;
  let mode = MODE_FOR[grade];
  let ranked = explore;
  let related: StageItem[] = [];
  let alternatives: StageItem[] = [];
  let homes: string[] = [];
  let tops: Card[] = areas.ranked.slice(0, 2);
  if (grade === 8) {
    if (!oLevel) related = run({ pool: groups }).ranked.map((c) => toItem(groupCard(c, null, board, streams)));
  } else if (grade <= 10) {
    related = areas.ranked.slice(0, 2).map((c) => toItem(toCard(c, 'area', 'open', 'interest_only')));
    if (oLevel) {
      base = run();
      mode = 'alevel';
      ranked = base.ranked.map((c) => toCard(c, 'stream', 'verify', 'o_level'));
    } else if (grade === 9) {
      base = run({ pool: groups });
      ranked = base.ranked.map((c) => groupCard(c, current, board, streams));
    } else {
      const codes = new Map(inter.map((p) => [p.id, entryCode(p, current, streams)]));
      const ids = (impractical: boolean) => new Set([...codes].filter(([, code]) => IMPRACTICAL.has(code) === impractical).map(([id]) => id));
      base = run({ show: ids(false) });
      ranked = base.ranked.map((c) => streamCard(c, codes.get(c.stream_id)!));
      const last = base.ranked[base.ranked.length - 1].fit;
      alternatives = run({ show: ids(true) })
        .ranked.filter((c) => c.fit > last)
        .map((c) => toItem(streamCard(c, codes.get(c.stream_id)!)));
    }
  } else {
    const stream = inter.find((p) => p.id === current);
    homes = stages.areas.filter((a) => current !== null && a.streams.includes(current)).map((a) => a.id);
    const beside = areas.ranked.map((c) =>
      stream
        ? toCard(c, 'area', 'open', homes.includes(c.stream_id) ? 'in_stream' : 'alongside', { code: 'no_change', verified: true })
        : toCard(c, 'area', 'verify', 'stream_unknown')
    );
    ranked = beside;
    if (grade === 12) tops = areas.ranked;
    else if (stream) {
      const bundle = (stream.situations ?? []).includes('o_a_level') || stream.id === 'a_level';
      const mine = run({ pool: [stream] }).ranked[0];
      const own: Card = { ...mine, doors: [], plan_b: [], reasons: mine.reasons.filter((r) => r.code !== 'keeps_doors_open') };
      ranked = [toCard(own, 'stream', 'current', 'current_stream', { code: 'same_path', verified: true }), ...beside.slice(0, 2)];
      const pool = inter.filter((p) => {
        const isBundle = (p.situations ?? []).includes('o_a_level');
        const forStudent = bundle ? isBundle : !isBundle && !(p.requires ?? []).some((r) => r.startsWith('O Level'));
        return p.id !== stream.id && offered(p) && forStudent;
      });
      alternatives = run({ pool }, { ...context, current_group: null })
        .ranked.filter((c) => c.fit > own.fit)
        .slice(0, 2)
        .map((c) => {
          const code = bundle ? 'o_level' : entryCode(inter.find((p) => p.id === c.stream_id)!, previousGroup, streams);
          return toItem(toCard(c, 'stream', 'change_needed', code, { code: 'stream_change', verified: false }));
        });
    }
    related = fieldsFor(stages, homes, tops);
  }

  const missing = [
    ...(board ? [] : ['board']),
    ...(grade >= 9 && !current ? ['current_group'] : []),
    ...(grade >= 11 && !previousGroup ? ['previous_group'] : []),
  ];
  return {
    mode,
    confidence: base.confidence,
    ranked,
    guidance: { stage: STAGE_FOR[grade], grade, related, courses: coursesFor(stages, courses, grade, homes, tops), alternatives, missing },
  };
}
