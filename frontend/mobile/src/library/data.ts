// The bundled copies of streams.json (offline, FR-65) and careers.json (FR-61), typed for the library.
import careers from './careers.json';
import streams from './streams.json';
import type { CareersData, StreamsData } from './library';

export const STREAMS = streams as unknown as StreamsData;
export const CAREERS = careers as unknown as CareersData;
