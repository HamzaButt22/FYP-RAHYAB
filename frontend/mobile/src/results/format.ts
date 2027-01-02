// The top-3 result as the API sends it (docs/api/openapi.yaml Recommendation, PathCard, Door, Reason),
// and how each part is worded. The server sends codes, never text: this file turns them into translation
// keys with parameters, so all wording stays in en.json. Pure functions, tested with `pnpm test`.

import type { Academic, Continuity, Guidance, Kind, Progress } from './stages.ts';

export type InterestType = 'R' | 'I' | 'A' | 'S' | 'E' | 'C';
export type Band = 'strong' | 'good' | 'worth_a_look';
export type Confidence = 'high' | 'medium' | 'low';

export type AbilityFamily = 'spatial' | 'abstract' | 'numerical' | 'logic' | 'planning' | 'verbal';
const FAMILIES = new Set<string>(['spatial', 'abstract', 'numerical', 'logic', 'planning', 'verbal']);

export interface Reason {
  code: 'interest_match' | 'ability_support' | 'marks_support' | 'keeps_doors_open' | 'path_strength' | 'joins';
  types?: InterestType[];
  doors?: string[];
  /** ability_support: the path's puzzle families that went well (scoring/recommend.py). */
  families?: AbilityFamily[];
  /** joins: the two interest areas a mixed field brings together (stages.ts). */
  areas?: string[];
}

export interface Door {
  to: string;
  label_key: string;
  state: 'open' | 'extra_step' | 'closed';
  gates: string[];
  verification: 'primary' | 'reported' | 'unverified';
  sources: string[];
  check_with_board: boolean;
  route?: string;
  note?: string;
}

export interface PathCard {
  stream_id: string;
  fit_band: Band;
  reasons: Reason[];
  doors: Door[];
  plan_b: string[];
  /** The class stage (stages.py); missing on results stored before January 2027. */
  kind?: Kind;
  academic?: Academic;
  continuity?: Continuity;
}

export interface Recommendation {
  id: string;
  mode: string;
  provisional: boolean;
  confidence: Confidence;
  ranked: PathCard[];
  /** "Is your group right for you?" (FR-99, S-10c); null for class 8 or an unknown group. */
  current_fit?: CurrentFit | null;
  /** The "My situation" choice this result used (FR-104), shown as a short note. */
  situation?: string | null;
  created_at: string;
  /** Worked out on this phone while offline (FR-49, results/local.ts); the server result replaces it. */
  local?: boolean;
  /** Weeks of play used, for the Blueprint header (FR-52). Missing on results stored before 7 Dec 2026. */
  weeks_played?: number;
  /** The two strongest interest types, strongest first; an order, never a score. */
  top_interests?: InterestType[];
  /** Work values picked every time in the value moments (FR-92): words only, never part of the fit. */
  values?: string[];
  /** What the student's class is shown besides the cards; null on results stored before January 2027. */
  guidance?: Guidance | null;
}

export type RouteId =
  | 'stay'
  | 'switch_group_window'
  | 'retake_class_9'
  | 'additional_subject'
  | 'switch_stream_window'
  | 'alternative_route';
const ROUTES = new Set<string>([
  'stay', 'switch_group_window', 'retake_class_9', 'additional_subject', 'switch_stream_window', 'alternative_route',
]);
const DECIDERS = new Set<string>(['family', 'school', 'board', 'college']);

export interface Route {
  id: RouteId;
  label_key: string;
  cost: { extra_years: number; extra_exams: number };
  who_decides: string[];
  verified: boolean;
  source_url: string | null;
  last_verified: string | null;
}

export interface CurrentFit {
  current_id: string;
  fit_band: Band;
  open_paths: { stream_id: string; fit_band: Band }[];
  closed_path_id: string | null;
  check_path_id?: string | null;
  show_routes: 'auto' | 'on_request';
  board: string | null;
  routes: Route[];
}

export interface RuleSource {
  id: string;
  source: string;
  verification: 'primary' | 'reported' | 'unverified';
  last_verified?: string | null;
}

export interface EvidencePath {
  stream_id: string;
  contributions: { feature: string; weight: number; contribution: number }[];
  path_types?: InterestType[];
  rules?: RuleSource[];
}

export interface Evidence {
  result_id: string;
  confidence: Confidence;
  evidence: {
    choices: number;
    coverage: number;
    weeks_played: number;
    top_interest_types: InterestType[];
    /** Every type, strongest first; chosen/offered are missing on results stored before 17 Nov 2026. */
    interest_profile?: { type: InterestType; chosen?: number; offered?: number }[];
  };
  paths?: EvidencePath[];
}

/** "Why this?" for one card (FR-56), kept short: how often the student picked their top interest types,
 * and which types the path suits. The server sends codes and numbers; the wording is in en.json. */
export interface Why {
  /** Top three types with counts; null on results stored before the counts existed (then `top` only). */
  counts: { type: InterestType; chosen: number; offered: number }[] | null;
  top: InterestType[];
  pathTypes: InterestType[];
}

export function whyFor(e: Evidence, streamId: string): Why {
  const profile: { type: InterestType; chosen?: number; offered?: number }[] =
    e.evidence.interest_profile ?? e.evidence.top_interest_types.map((type) => ({ type }));
  const top = profile.slice(0, 3);
  const counted = top.length > 0 && top.every((p) => p.chosen !== undefined && !!p.offered);
  return {
    counts: counted ? top.map((p) => ({ type: p.type, chosen: p.chosen ?? 0, offered: p.offered ?? 0 })) : null,
    top: top.map((p) => p.type),
    pathTypes: e.paths?.find((p) => p.stream_id === streamId)?.path_types ?? [],
  };
}

/** A translation key and its parameters; list parameters are joined by the caller in the right language.
 * `lists` holds translation keys; `paths` holds path ids, which the caller names from streams.json, the same
 * names the parent page uses (TC-SHARE-13). */
export interface Phrase {
  key: string;
  params?: Record<string, string>;
  lists?: Record<string, string[]>;
  paths?: Record<string, string[]>;
}

const KNOWN_REASONS = new Set(['interest_match', 'ability_support', 'marks_support', 'keeps_doors_open', 'path_strength', 'joins']);
const AREA_REASONS = new Set(['interest_match', 'path_strength']); // worded "this area", not "this path"

export function reasonPhrase(reason: Reason, kind?: Kind): Phrase | null {
  if (!KNOWN_REASONS.has(reason.code)) return null; // a code from a newer server: skip it, never show raw text
  const lists: Record<string, string[]> = {};
  if (reason.types?.length) lists.types = reason.types.map((t) => `results.type.${t}`);
  if (reason.code === 'ability_support') {
    const families = (reason.families ?? []).filter((f) => FAMILIES.has(f));
    if (!families.length) return null;
    lists.families = families.map((f) => `results.family.${f}`);
  }
  if (reason.code === 'joins') return reason.areas?.length ? { key: 'stage.joins', paths: { areas: [...reason.areas] } } : null;
  const area = kind === 'area' && AREA_REASONS.has(reason.code);
  const phrase: Phrase = { key: area ? `stage.reason.${reason.code}` : `results.reason.${reason.code}`, lists };
  if (reason.doors?.length) phrase.paths = { doors: [...reason.doors] }; // a door is a class 11-12 path
  return phrase;
}

export const ACADEMIC_CODES = [
  'explore', 'ask_school', 'current_group', 'group_change', 'entry_met', 'entry_check', 'science_expected', 'needs_biology',
  'group_unknown', 'o_level', 'current_stream', 'in_stream', 'alongside', 'stream_unknown', 'interest_only',
];
/** `no_change` has no line of its own: the academic line already says it. */
export const CONTINUITY_CODES = ['same_path', 'next_step', 'group_change', 'repeat_year', 'stream_change'];

/** How a suggestion sits with the student's studies: academic fit, then what following it would change. */
export function stagePhrases(card: { academic?: Academic; continuity?: Continuity }): Phrase[] {
  const out: Phrase[] = [];
  if (card.academic && ACADEMIC_CODES.includes(card.academic.code)) out.push({ key: `stage.academic.${card.academic.code}` });
  if (card.continuity && CONTINUITY_CODES.includes(card.continuity.code)) out.push({ key: `stage.continuity.${card.continuity.code}` });
  return out;
}

/** Since earlier classes: what was suggested, and what the student really chose. Never the one for the other. */
export function progressPhrases(p: Progress): Phrase[] {
  const out: Phrase[] = [];
  if (p.previous_group) out.push({ key: 'stage.progress.studied', paths: { group: [p.previous_group] } });
  if (p.suggested.length) {
    out.push({ key: 'stage.progress.suggested', paths: { paths: p.suggested } });
    out.push(p.chosen ? { key: 'stage.progress.chosen', paths: { path: [p.chosen] } } : { key: 'stage.progress.unknown' });
  }
  if (p.interests_new.length) out.push({ key: 'stage.progress.new', lists: { types: p.interests_new.map((t) => `results.type.${t}`) } });
  return out;
}

/** What to say about a door: its state, then any note, route or "check with your board". */
export function doorPhrases(door: Door): Phrase[] {
  const out: Phrase[] = [{ key: `results.doorState.${door.state}` }];
  if (door.check_with_board) out.push({ key: 'results.checkWithBoard' });
  if (door.note) out.push({ key: `results.doorNote.${door.note}` });
  if (door.route) out.push({ key: `results.route.${door.route}` });
  return out;
}

/** The fit-check section (FR-99, S-10c): what to say about the current group or stream, and each route with
 * its cost, who decides, and its board rule's date and source (or "check with your board"). Routes a newer
 * server adds are skipped; `auto` says whether the routes open by themselves (anti-push, EDGE_CASES 3.3). */
export function fitView(fit: CurrentFit): {
  summary: Phrase[];
  routes: { id: RouteId; phrases: Phrase[] }[];
  auto: boolean;
} {
  const summary: Phrase[] = [
    { key: 'fit.current', paths: { current: [fit.current_id] }, lists: { band: [`results.band.${fit.fit_band}`] } },
  ];
  if (fit.open_paths.length) summary.push({ key: 'fit.open', paths: { paths: fit.open_paths.map((p) => p.stream_id) } });
  if (fit.closed_path_id) summary.push({ key: 'fit.closed', paths: { path: [fit.closed_path_id] } });
  if (fit.check_path_id) summary.push({ key: 'fit.check', paths: { path: [fit.check_path_id] } });
  const routes = fit.routes
    .filter((r) => ROUTES.has(r.id))
    .map((r) => {
      const phrases: Phrase[] = [{ key: `route.${r.id}` }];
      const { extra_years: years, extra_exams: exams } = r.cost;
      if (years) phrases.push({ key: 'fit.years', params: { n: String(years) } });
      if (exams) phrases.push({ key: 'fit.exams', params: { n: String(exams) } });
      if (!years && !exams) phrases.push({ key: 'fit.noCost' });
      const who = r.who_decides.filter((w) => DECIDERS.has(w));
      if (who.length) phrases.push({ key: 'fit.who', lists: { who: who.map((w) => `fit.decider.${w}`) } });
      if (r.verified && r.source_url && r.last_verified) {
        phrases.push({ key: 'library.checked', params: { date: r.last_verified, source: siteOf(r.source_url) } });
      } else if (r.id !== 'stay') {
        phrases.push({ key: 'results.checkWithBoard' });
      }
      return { id: r.id, phrases };
    });
  return { summary, routes, auto: fit.show_routes === 'auto' };
}

/** "fbise.edu.pk" from a source link: short enough to read aloud. */
function siteOf(url: string): string {
  const host = url.replace(/^[a-z]+:\/\//i, '').split('/')[0];
  return host.replace(/^www\./, '');
}

/** Band words with a dot count, so the band never depends on colour alone (FR-53). */
export function bandDots(band: Band): number {
  return band === 'strong' ? 3 : band === 'good' ? 2 : 1;
}

/** The API's 409 reasons for "one more week" (FR-51); anything else is a plain error. */
export type ResultState =
  | { kind: 'ready'; result: Recommendation }
  | { kind: 'more_play'; reason: string }
  /** FR-119: not every game is finished. `waiting`: all are finished, but some answers are still to be sent. */
  | { kind: 'games_incomplete'; waiting: boolean }
  | { kind: 'consent' }
  | { kind: 'not_supported' }
  | { kind: 'offline' }
  | { kind: 'signed_out' }
  | { kind: 'error' };

export function stateFromProblem(status: number, code: string, firstErrorCode?: string, codes: readonly string[] = []): ResultState {
  if (status === 409 && code === 'games_incomplete') {
    return { kind: 'games_incomplete', waiting: codes.length > 0 && codes.every((c) => c === 'waiting_for_upload') };
  }
  if (status === 409 && code === 'insufficient_evidence') return { kind: 'more_play', reason: firstErrorCode ?? '' };
  if (status === 403 && code === 'consent_required') return { kind: 'consent' };
  if (status === 422 && code === 'mode_not_supported') return { kind: 'not_supported' };
  if (status === 401) return { kind: 'signed_out' };
  return { kind: 'error' };
}

/** The Blueprint slides (FR-52, S-10), shown once before the full report. */
export type Slide =
  | { kind: 'intro'; weeks: number | null; confidence: Confidence }
  | { kind: 'who'; types: InterestType[]; values: string[] }
  | { kind: 'paths'; ranked: PathCard[] }
  | { kind: 'plan_b'; ids: string[] }
  | { kind: 'courses'; paths: string[] }
  | { kind: 'next' };

export function blueprintSlides(r: Recommendation): Slide[] {
  const top = new Set(r.ranked.map((c) => c.stream_id));
  const planB = [...new Set(r.ranked.flatMap((c) => c.plan_b))].filter((id) => !top.has(id)).slice(0, 3);
  return [
    { kind: 'intro', weeks: r.weeks_played ?? null, confidence: r.confidence },
    ...(r.top_interests?.length ? [{ kind: 'who' as const, types: r.top_interests, values: r.values ?? [] }] : []),
    { kind: 'paths', ranked: r.ranked },
    ...(planB.length ? [{ kind: 'plan_b' as const, ids: planB }] : []),
    { kind: 'courses', paths: r.ranked.map((c) => c.stream_id) }, // FR-110
    { kind: 'next' },
  ];
}
