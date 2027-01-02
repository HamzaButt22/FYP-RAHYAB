import { ABILITY_FAMILIES, type AbilityFamily, type Level, type Riasec, type Week } from '../../assessment/types.ts';
import { type StudentContext } from '../../assessment/recommendations/engine.ts';
import { STARTING_LEVEL } from '../../assessment/abilities/staircase.ts';
import { type Avatar } from '../avatar.ts';
import { type TownState, initialTown } from '../progression/town.ts';
import { type ScheduleState, initialSchedule } from '../../services/scheduling.ts';

export interface Settings {
  sound: boolean;
  haptics: boolean;
  /** 'system' follows the phone's accessibility setting. */
  reducedMotion: 'system' | 'on' | 'off';
  readAloudAuto: boolean;
  speechRate: number;
  /** Accessible task mode: play normally, sessions are recorded as NOT measured. */
  accessibleMode: boolean;
  textScale: 1 | 1.15 | 1.3;
  theme: 'system' | 'light' | 'dark';
  /** Development builds only — shortens the week gap to 2 minutes. */
  devFastWeeks: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  sound: true, haptics: true, reducedMotion: 'system', readAloudAuto: false, speechRate: 0.95,
  accessibleMode: false, textScale: 1, theme: 'system', devFastWeeks: false,
};

export interface Session {
  week: Week;
  sessionId: string;
  stepIndex: number;
  measured: boolean;
  /** Planner result for this week, most preferred first. */
  ranked: Riasec[] | null;
  /** Progress inside the current step, so a resumed step never records twice. */
  stepState?: { chosen?: Riasec; reacted?: boolean; done?: boolean; line?: number };
}

export interface StairState { level: Level; seen: string[] }

export interface HistoryItem { week: Week; kind: 'choice' | 'planned' | 'puzzle' | 'build' | 'fund'; label: string }

/** Link to a teacher's class on the results dashboard. No names are stored. */
export interface ClassLink { classCode: string; roll: number; linkedAt: number; className?: string }

export interface SyncState {
  /** Highest event seq the server has confirmed. */
  ackSeq: number;
  lastSentAt?: number;
  lastError?: string;
  /** Secret issued by the server on first upload; proves later uploads come from this phone. */
  token?: string;
}

export interface SaveGame {
  introSeen: boolean;
  /** Random id for this installation (not linked to the phone or the person). */
  deviceId: string;
  link: ClassLink | null;
  /** True once the player has seen the join-class screen (joined or skipped). */
  joinAsked: boolean;
  sync: SyncState;
  avatar: Avatar | null;
  settings: Settings;
  schedule: ScheduleState;
  town: TownState;
  session: Session | null;
  stairs: Record<AbilityFamily, StairState>;
  student: StudentContext | null;
  history: HistoryItem[];
  /** Weeks played in accessible mode (not measured). */
  unmeasuredWeeks: Week[];
  /** Sessions switched to accessible mode part-way: ALL their events are excluded. */
  unmeasuredSessions: string[];
}

export const KEYS = ['introSeen', 'deviceId', 'link', 'joinAsked', 'sync', 'avatar', 'settings', 'schedule', 'town', 'session', 'stairs', 'student', 'history', 'unmeasuredWeeks', 'unmeasuredSessions'] as const;
export type SaveKey = (typeof KEYS)[number];

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** A loaded save with every part the game reads: what an older version or a damaged record is missing comes from a
 * new save, so no screen meets an undefined value. */
export function fitSave(loaded: Partial<Record<SaveKey, unknown>>): SaveGame {
  const base = newSave();
  const merge = <T extends object>(part: T, v: unknown): T => (isRecord(v) ? { ...part, ...v } : part);
  const list = <T,>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);
  const town = merge(base.town, loaded.town);
  const stairs = merge(base.stairs, loaded.stairs);
  const schedule = merge(base.schedule, loaded.schedule);
  const s = loaded.session;
  const sessionOk = isRecord(s) && Number.isInteger(s.week) && (s.week as number) >= 0 && (s.week as number) <= 4 && typeof s.sessionId === 'string';
  return {
    ...base,
    introSeen: loaded.introSeen === true,
    deviceId: typeof loaded.deviceId === 'string' ? loaded.deviceId : '',
    link: isRecord(loaded.link) ? (loaded.link as unknown as ClassLink) : null,
    joinAsked: loaded.joinAsked === true,
    sync: merge(base.sync, loaded.sync),
    avatar: isRecord(loaded.avatar) ? (loaded.avatar as unknown as Avatar) : null,
    settings: merge(base.settings, loaded.settings),
    schedule: { ...schedule, completedAt: merge({}, schedule.completedAt), startedAt: merge({}, schedule.startedAt) },
    town: { ...town, progress: merge(base.town.progress, town.progress) },
    session: sessionOk ? { ...(s as unknown as Session), stepIndex: Math.max(0, Math.trunc(Number(s.stepIndex)) || 0) } : null,
    stairs: Object.fromEntries(ABILITY_FAMILIES.map((f) => {
      const st = merge(base.stairs[f], stairs[f]);
      return [f, { ...st, seen: list<string>(st.seen) }];
    })) as unknown as Record<AbilityFamily, StairState>,
    student: isRecord(loaded.student) ? (loaded.student as unknown as StudentContext) : null,
    history: list(loaded.history),
    unmeasuredWeeks: list(loaded.unmeasuredWeeks),
    unmeasuredSessions: list(loaded.unmeasuredSessions),
  };
}

export function newSave(): SaveGame {
  return {
    introSeen: false,
    deviceId: '',
    link: null,
    joinAsked: false,
    sync: { ackSeq: 0 },
    avatar: null,
    settings: DEFAULT_SETTINGS,
    schedule: initialSchedule(),
    town: initialTown(),
    session: null,
    stairs: Object.fromEntries(ABILITY_FAMILIES.map((f) => [f, { level: STARTING_LEVEL, seen: [] }])) as unknown as Record<AbilityFamily, StairState>,
    student: null,
    history: [],
    unmeasuredWeeks: [],
    unmeasuredSessions: [],
  };
}
