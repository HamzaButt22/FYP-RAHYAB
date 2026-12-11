// Reads the student's school courses (FR-115) and keeps the last list on the phone. Offline, the cached list
// is used; a signed-out or individual-path student simply has none.
import { getJson } from '../api/client';
import { getAccessToken } from '../state/session';
import { type SchoolCourse, schoolCoursesKey } from './schoolCourses';

type Kv = { get<T>(key: string): T | null; set(key: string, value: unknown): void };

export const cachedSchoolCourses = (kv: Kv, studentId: string): SchoolCourse[] =>
  kv.get<SchoolCourse[]>(schoolCoursesKey(studentId)) ?? [];

export async function refreshSchoolCourses(kv: Kv, studentId: string): Promise<SchoolCourse[]> {
  const access = await getAccessToken();
  if (!access.ok) return cachedSchoolCourses(kv, studentId);
  const r = await getJson<SchoolCourse[]>('/me/school-courses', { accessToken: access.token });
  if (!r.ok) return cachedSchoolCourses(kv, studentId);
  kv.set(schoolCoursesKey(studentId), r.data);
  return r.data;
}
