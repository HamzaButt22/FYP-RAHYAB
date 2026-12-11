// Sends waiting My courses changes and reads the server's list (FR-111). Offline or before consent nothing is
// lost: the changes stay marked on the phone and go next time.
import { deleteJson, getJson, putJson } from '../api/client';
import { getAccessToken } from '../state/session';
import { type MyCourses, type Op, type ServerCourse, applySync, mergeServer, myCoursesKey, pending } from './myCourses';

type Kv = { get<T>(key: string): T | null; set(key: string, value: unknown): void };

export const loadMyCourses = (kv: Kv, studentId: string): MyCourses => kv.get<MyCourses>(myCoursesKey(studentId)) ?? {};
export const saveMyCourses = (kv: Kv, studentId: string, list: MyCourses) => kv.set(myCoursesKey(studentId), list);

export async function syncMyCourses(kv: Kv, studentId: string): Promise<MyCourses> {
  let list = loadMyCourses(kv, studentId);
  const access = await getAccessToken();
  if (!access.ok) return list;
  const auth = { accessToken: access.token };
  const done: Op[] = [];
  for (const op of pending(list)) {
    const path = `/me/courses/${encodeURIComponent(op.id)}`;
    const r = op.op === 'put' ? await putJson(path, { status: op.status }, auth) : await deleteJson(path, auth);
    if (r.ok || (!r.ok && r.kind === 'problem' && r.status === 422)) done.push(op); // 422: a course no longer listed
    else break; // offline, or consent_required: try again later
  }
  list = applySync(list, done);
  const r = await getJson<ServerCourse[]>('/me/courses', auth);
  if (r.ok) list = mergeServer(list, r.data);
  saveMyCourses(kv, studentId, list);
  return list;
}
