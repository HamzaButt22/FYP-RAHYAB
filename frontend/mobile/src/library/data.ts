// The bundled copies of streams.json (offline, FR-65), careers.json (FR-61), courses.json (FR-109) and the
// topic map concepts.json (FR-114), typed for the library.
import careers from './careers.json';
import concepts from './concepts.json';
import courses from './courses.json';
import streams from './streams.json';
import type { CoursesData } from './courses';
import type { CareersData, StreamsData } from './library';
import type { TopicMap } from './topics';

export const STREAMS = streams as unknown as StreamsData;
export const CAREERS = careers as unknown as CareersData;
export const COURSES = courses as unknown as CoursesData;
export const TOPIC_MAP = concepts as unknown as TopicMap;
