// Copies design/game/frameworks/streams.json into the app (src/library/streams.json), so the stream library
// works offline (FR-65); careers.json (src/library) for the career pages (FR-61); courses.json (src/library) for course suggestions
// (FR-109, FR-110); concepts.json (src/library) for the topic map (FR-114); checks/*.json (src/checks) for the learning
// checks (FR-112); scoring.json (src/results)
// and stages.json (src/results) for the class stages and the provisional result (FR-49); and work_values.json (src/game) for the value moments (FR-92).
// Run `pnpm streams` after any of them changes; library, scorer and values tests fail until you do.

import { copyFileSync, mkdirSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = fileURLToPath(new URL('.', import.meta.url));
const frameworks = join(here, '..', '..', '..', 'design', 'game', 'frameworks');
for (const [name, folder] of [['streams.json', 'library'], ['careers.json', 'library'], ['courses.json', 'library'], ['concepts.json', 'library'], ['scoring.json', 'results'], ['stages.json', 'results'], ['work_values.json', 'game']]) {
  const target = join(here, '..', 'src', folder, name);
  copyFileSync(join(frameworks, name), target);
  console.log(`copied ${name} -> ${target}`);
}
mkdirSync(join(here, '..', 'src', 'checks', 'packs'), { recursive: true });
for (const name of readdirSync(join(frameworks, 'checks')).filter((n) => n.endsWith('.json'))) {
  copyFileSync(join(frameworks, 'checks', name), join(here, '..', 'src', 'checks', 'packs', name));
  console.log(`copied checks/${name}`);
}
