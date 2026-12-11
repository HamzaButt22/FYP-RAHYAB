// Courses from your school (FR-115): courses the student's school added on the dashboard (D-14). Shown in their
// own "From your school" section, never mixed into the ranked list (FR-110 never uses school data). The list
// from GET /v1/me/school-courses is cached on the phone (kv `school_courses:<studentId>`) so it shows offline.

export interface SchoolCourse {
  id: string;
  source: 'school';
  title: string;
  provider: string;
  summary: string;
  url: string | null;
  mode: 'online' | 'physical' | 'both';
  cost: 'free' | 'school_paid' | 'paid';
  paths: string[];
  min_class: number | null;
  topics: string[];
}

export const schoolCoursesKey = (studentId: string) => `school_courses:${studentId}`;

/** The school's courses for one path that the student's class may start. */
export const forPath = (list: SchoolCourse[], pathId: string, grade: number): SchoolCourse[] =>
  list.filter((c) => c.paths.includes(pathId) && (c.min_class === null || grade >= c.min_class));
