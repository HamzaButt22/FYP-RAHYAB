// My courses (FR-111, RFC-0006 section 3): the student's own course list. Kept on the phone first (kv
// `my_courses:<studentId>`), so it works offline and before consent; changes are sent when the phone is online
// and the family has said OK. The server's copy carries the teacher's confirmation.

import type { SchoolCourse } from './schoolCourses';
import type { Topic, TopicMap } from './topics';

export type CourseStatus = 'saved' | 'started' | 'finished';

export interface ServerCourse {
  course_id: string;
  title: string;
  status: CourseStatus;
  updated_at: string;
  confirmed_status: 'started' | 'finished' | null;
  confirmed_at: string | null;
}

export interface MyCourse extends Omit<ServerCourse, 'title'> {
  /** Kept for school courses (FR-115), which are not in the bundled list. */
  title?: string;
  /** Changed on the phone and not yet accepted by the server. */
  dirty?: boolean;
  /** Taken off the list; the delete is still to be sent. */
  removed?: boolean;
}

export type MyCourses = Record<string, MyCourse>;
export type Op = { id: string; op: 'put'; status: CourseStatus } | { id: string; op: 'delete' };

export const myCoursesKey = (studentId: string) => `my_courses:${studentId}`;

export function setStatus(list: MyCourses, id: string, status: CourseStatus, now: string, title?: string): MyCourses {
  const old = list[id] ?? { course_id: id, confirmed_status: null, confirmed_at: null };
  return { ...list, [id]: { ...old, ...(title ? { title } : {}), status, updated_at: now, dirty: true, removed: false } };
}

export const removeCourse = (list: MyCourses, id: string): MyCourses =>
  list[id] ? { ...list, [id]: { ...list[id], removed: true, dirty: true } } : list;

export const pending = (list: MyCourses): Op[] =>
  Object.values(list)
    .filter((c) => c.dirty)
    .map((c) => (c.removed ? { id: c.course_id, op: 'delete' } : { id: c.course_id, op: 'put', status: c.status }));

/** Marks the sent changes as done; a sent delete forgets the course. */
export function applySync(list: MyCourses, done: Op[]): MyCourses {
  const out = { ...list };
  for (const d of done) {
    if (d.op === 'delete') delete out[d.id];
    else if (out[d.id]) out[d.id] = { ...out[d.id], dirty: false };
  }
  return out;
}

/** The server's list is the truth, except for changes still waiting on the phone (they keep the server's
 * confirmation fields, so a teacher's tick shows at once). */
export function mergeServer(local: MyCourses, server: ServerCourse[]): MyCourses {
  const out: MyCourses = {};
  for (const s of server) {
    const mine = local[s.course_id];
    out[s.course_id] = mine?.dirty ? { ...mine, confirmed_status: s.confirmed_status, confirmed_at: s.confirmed_at } : s;
  }
  for (const c of Object.values(local)) if (c.dirty && !out[c.course_id]) out[c.course_id] = c;
  return out;
}

/** Topics this course covers that have a learning check: offered as the "after" check when it is finished.
 * A school course (FR-115) lists its own topics; a bundled course is listed in the topic map. */
export function checkTopicsFor(map: TopicMap, courseId: string, withChecks: Set<string>, school: SchoolCourse[] = []): Topic[] {
  const own = school.find((c) => c.id === courseId)?.topics;
  return map.topics.filter((t) => (own ? own.includes(t.id) : t.courses.includes(courseId)) && withChecks.has(t.id));
}
